import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

const MAX_BYTES = 100 * 1024 * 1024;
const MAX_JSON = 2 * 1024 * 1024;
const REFERER = 'https://www.bilibili.com/';
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const PAGE_HOSTS = new Set(['bilibili.com', 'www.bilibili.com', 'm.bilibili.com']);
const AUDIO_IDS = new Set([30216, 30232, 30280]);
const errorMessages = {
  source_invalid: '音源未通过单曲或媒体地址检查。',
  source_not_found: '这个视频暂不可见或没有可用音轨。',
  source_login_required: '这个音源需要登录、付费或访问权限。',
  source_access_blocked: '平台暂未允许获取这个音源。',
  source_region_unavailable: '当前地区暂不能访问这个音源。',
  source_download_failed: '完整音源获取失败。',
  source_cancelled: '音源获取已取消。',
};
const fail = reason => Object.assign(new Error(errorMessages[reason]), {reason});
const activeFlag = value => value === true || value === 1 || value === '1' || value === 'true';
const positiveId = value => (typeof value === 'number' || typeof value === 'string' && /^\d+$/u.test(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
const finiteDuration = value => typeof value === 'number' && Number.isFinite(value) && value >= 60 && value <= 900;

function parseUrl(value) {
  if (typeof value !== 'string' || value.length > 8192 || /[\s\\\x00-\x1f\x7f]/u.test(value)) throw fail('source_invalid');
  let url;
  try { url = new URL(value); } catch { throw fail('source_invalid'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) throw fail('source_invalid');
  return url;
}

function pageInfo(candidate) {
  const value = typeof candidate === 'string' ? {url: candidate} : candidate;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail('source_invalid');
  const url = parseUrl(value.url);
  const bvid = url.pathname.match(/^\/video\/(BV[a-zA-Z0-9]{10})\/?$/u)?.[1];
  if (!PAGE_HOSTS.has(url.hostname) || !bvid || value.provider && value.provider !== 'bilibili' || value.id !== undefined && value.id !== bvid || value.bvid !== undefined && value.bvid !== bvid) throw fail('source_invalid');
  if (url.searchParams.has('p') && (url.searchParams.getAll('p').length !== 1 || url.searchParams.get('p') !== '1')) throw fail('source_invalid');
  if (value.cid !== undefined && !positiveId(value.cid)) throw fail('source_invalid');
  return {bvid, cid: value.cid === undefined ? null : Number(value.cid), url: `https://www.bilibili.com/video/${bvid}/`};
}

function mediaUrl(value, cid) {
  const url = parseUrl(value);
  // These are media hosts returned by Bilibili's normal anonymous player API.
  // Do not permit the whole shared Akamai domain or arbitrary metadata hosts.
  if (!/^[a-z0-9-]+\.bilivideo\.(?:com|cn)$/u.test(url.hostname) && url.hostname !== 'upos-hz-mirrorakam.akamaized.net') throw fail('source_invalid');
  // Older uploads name the file `<cid>_nb3-1-30280.m4s` (an encoder tag after the cid); 2026-11-10 those were all dropped as 「没有可用音轨」.
  const parts = url.pathname.match(/^\/upgcxcode\/\d+\/\d+\/(\d+)\/(\d+)(?:_[a-zA-Z0-9]+)?-[a-zA-Z0-9-]+\.m4s$/u);
  if (!parts || Number(parts[1]) !== cid || Number(parts[2]) !== cid) throw fail('source_invalid');
  return url;
}

function discard(body) {
  try { Promise.resolve(body?.cancel()).catch(() => {}); } catch {}
}

function lifetime(callerSignal, timeoutMs) {
  if (callerSignal !== undefined && !(callerSignal instanceof AbortSignal)) throw fail('source_invalid');
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs), ...(callerSignal ? [callerSignal] : [])]);
  const aborted = () => fail(callerSignal?.aborted ? 'source_cancelled' : 'source_download_failed');
  const check = () => { if (signal.aborted) throw aborted(); };
  const wait = action => new Promise((resolve, reject) => {
    const finish = (callback, value) => { signal.removeEventListener('abort', onAbort); callback(value); };
    const onAbort = () => finish(reject, aborted());
    if (signal.aborted) { onAbort(); return; }
    signal.addEventListener('abort', onAbort, {once: true});
    Promise.resolve().then(() => { check(); return action(); }).then(value => finish(resolve, value), error => finish(reject, error));
  });
  return {signal, check, wait, close: () => controller.abort()};
}

function responseError(response) {
  if ([401].includes(response.status)) throw fail('source_login_required');
  if ([412, 429].includes(response.status)) throw Object.assign(fail('source_access_blocked'), {scope: 'provider'});
  if ([403, 567].includes(response.status)) throw fail('source_access_blocked');
  if (response.status === 451) throw fail('source_region_unavailable');
  if (response.status === 404) throw fail('source_not_found');
  if (response.status !== 200) throw fail('source_download_failed');
}

async function readJson(response, task) {
  const length = response.headers?.get('content-length');
  if (length !== null && length !== undefined && (!/^\d+$/u.test(length) || Number(length) > MAX_JSON)) throw fail('source_invalid');
  if (typeof response.body?.getReader !== 'function') throw fail('source_invalid');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await task.wait(() => reader.read());
      task.check();
      if (done) break;
      if (!(value instanceof Uint8Array) || (size += value.length) > MAX_JSON) throw fail('source_invalid');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    try { Promise.resolve(reader.cancel()).catch(() => {}); } catch {}
    try { reader.releaseLock(); } catch {}
  }
}

async function apiJson(endpoint, params, fetchImpl, task) {
  task.check();
  const url = new URL(endpoint, 'https://api.bilibili.com');
  url.search = new URLSearchParams(params).toString();
  const response = await task.wait(() => fetchImpl(url.href, {
    method: 'GET', credentials: 'omit', redirect: 'error', signal: task.signal,
    headers: {Accept: 'application/json', Referer: REFERER},
  }));
  task.check();
  try { responseError(response); } catch (error) { discard(response.body); throw error; }
  const result = await readJson(response, task);
  task.check();
  if (result?.code === -101) throw fail('source_login_required');
  if ([-352, -412, -509].includes(result?.code)) throw Object.assign(fail('source_access_blocked'), {scope: 'provider'});
  if ([62002, -404].includes(result?.code)) throw fail('source_not_found');
  if (result?.code !== 0 || !result.data || typeof result.data !== 'object' || Array.isArray(result.data)) throw fail('source_download_failed');
  return result.data;
}

function restricted(value) {
  if (!value || typeof value !== 'object') return false;
  return ['pay', 'ugc_pay', 'arc_pay', 'ugc_pay_preview', 'is_preview', 'isPreview', 'is_trial', 'need_login', 'needs_login', 'login_required', 'has_drm', 'is_drm'].some(key => activeFlag(value[key])) ||
    Boolean(value.drm_tech_type && value.drm_tech_type !== '0') || Boolean(value.drmInfo || value.drm_info || value.license_url || value.widevine_pssh);
}

/** Resolve one ordinary public video to its anonymous AAC audio track. It does
 * not infer a singer from the uploader; callers must match the actual title. */
export async function getBilibiliAudio(candidate, {fetchImpl = fetch, signal} = {}) {
  let task;
  try {
    if (typeof fetchImpl !== 'function') throw fail('source_invalid');
    const page = pageInfo(candidate);
    task = lifetime(signal, 30_000);
    const view = await apiJson('/x/web-interface/view', {bvid: page.bvid}, fetchImpl, task);
    if (view.bvid !== page.bvid || !positiveId(view.cid) || page.cid !== null && page.cid !== Number(view.cid)) throw fail('source_invalid');
    if (restricted(view) || restricted(view.rights)) throw fail('source_login_required');
    if (Number(view.state) < 0) throw fail('source_not_found');
    if (activeFlag(view.is_live) || activeFlag(view.live_status) || Number(view.videos) > 1 || !Array.isArray(view.pages) || view.pages.length !== 1) throw fail('source_invalid');
    const part = view.pages[0], cid = Number(view.cid);
    if (!positiveId(part?.cid) || Number(part.cid) !== cid || !finiteDuration(view.duration) || !finiteDuration(part.duration) || Math.abs(view.duration - part.duration) > 2) throw fail('source_invalid');
    if (typeof view.title !== 'string' || !view.title.trim() || view.title.length > 1000 || /[\x00-\x1f\x7f]/u.test(view.title)) throw fail('source_invalid');
    const play = await apiJson('/x/player/playurl', {bvid: page.bvid, cid: String(cid), qn: '16', fnval: '16', fourk: '0'}, fetchImpl, task);
    if (play.cid !== undefined && Number(play.cid) !== cid || play.bvid !== undefined && play.bvid !== page.bvid) throw fail('source_invalid');
    if (restricted(play) || restricted(play.view_info) || restricted(play.view_info?.trial_info)) throw fail('source_login_required');
    const duration = play.timelength / 1000;
    if (!finiteDuration(duration) || Math.abs(duration - view.duration) > Math.max(2, view.duration * .015) || !play.dash || !Array.isArray(play.dash.audio)) throw fail('source_invalid');
    if (play.dash.duration !== undefined && (!finiteDuration(play.dash.duration) || Math.abs(play.dash.duration - duration) > 2)) throw fail('source_invalid');
    const tracks = [];
    for (const track of play.dash.audio.slice(0, 20)) {
      if (!track || restricted(track) || !AUDIO_IDS.has(track.id) || (track.mimeType || track.mime_type) !== 'audio/mp4' || !/^mp4a\.40\.(?:2|5|29)$/u.test(track.codecs || '') || Number(track.width) > 0 || Number(track.height) > 0) continue;
      try { tracks.push({track, url: mediaUrl(track.baseUrl || track.base_url, cid)}); } catch {}
    }
    tracks.sort((a, b) => (Number(b.track.bandwidth) || 0) - (Number(a.track.bandwidth) || 0));
    if (!tracks.length) throw fail('source_not_found');
    const chosen = tracks[0];
    const audioUrls = [chosen.url.href];
    const backups = chosen.track.backupUrl || chosen.track.backup_url;
    for (const value of Array.isArray(backups) ? backups.slice(0, 5) : []) {
      try {
        const backup = mediaUrl(value, cid).href;
        if (!audioUrls.includes(backup)) audioUrls.push(backup);
      } catch {}
      if (audioUrls.length === 3) break;
    }
    task.check();
    return {
      provider: 'bilibili', acquisition: 'bilibili-public-api', id: page.bvid, bvid: page.bvid, cid,
      url: page.url, title: view.title.trim(), artist: '', duration, availability: 'public',
      audioUrl: chosen.url.href, audioUrls, extension: 'm4a', format: 'm4a', mime: 'audio/mp4', formatId: chosen.track.id,
    };
  } catch (error) {
    if (signal?.aborted) throw fail('source_cancelled');
    throw error?.reason && Object.hasOwn(errorMessages, error.reason) ? error : fail('source_download_failed');
  } finally { task?.close(); }
}

async function safeOutput(outputPath) {
  if (typeof outputPath !== 'string' || !path.isAbsolute(outputPath) || /^(?:\\\\|\/\/)/u.test(outputPath) || outputPath.includes('\0') || /[:\x00-\x1f\x7f]/u.test(path.basename(outputPath)) || path.extname(outputPath).toLowerCase() !== '.m4a') throw fail('source_invalid');
  const absolute = path.resolve(outputPath), directory = path.dirname(absolute), root = path.parse(directory).root;
  let current = root;
  for (const segment of ['', ...path.relative(root, directory).split(path.sep).filter(Boolean)]) {
    if (segment) current = path.join(current, segment);
    const info = await fs.lstat(current);
    if (!info.isDirectory() || info.isSymbolicLink()) throw fail('source_invalid');
  }
  return absolute;
}

/** Request complete streams only. A 206 response must cover the entire
 * resource from byte zero; fragments are never stitched. Only API-supplied
 * mirrors share the same deadline. Callers still have to decode and probe. */
export async function downloadBilibiliAudio(info, absoluteOutput, {fetchImpl = fetch, signal} = {}) {
  let task, handle, reader, output, created = false, complete = false;
  try {
    const page = pageInfo(info);
    if (info?.provider !== 'bilibili' || info?.acquisition !== 'bilibili-public-api' || !positiveId(info.cid) || page.cid !== Number(info.cid) || !AUDIO_IDS.has(info.formatId) || info.format !== 'm4a' || info.availability !== 'public' || !finiteDuration(info.duration) || typeof fetchImpl !== 'function') throw fail('source_invalid');
    const primaryUrl = mediaUrl(info.audioUrl, Number(info.cid));
    if (info.audioUrls !== undefined && (!Array.isArray(info.audioUrls) || info.audioUrls.length > 3)) throw fail('source_invalid');
    const urls = [...new Set([primaryUrl.href, ...(info.audioUrls || []).map(value => mediaUrl(value, Number(info.cid)).href)])];
    if (urls.length > 3) throw fail('source_invalid');
    task = lifetime(signal, 90_000);
    task.check();
    output = await safeOutput(absoluteOutput);
    task.check();
    handle = await fs.open(output, 'wx', 0o600);
    created = true;
    task.check();
    let lastError;
    for (const initialUrl of urls) {
      let response, url = new URL(initialUrl);
      try {
        // Every mirror is provided by the same public API response. Reset partial
        // bytes between mirrors; do not combine responses or extend the deadline.
        await handle.truncate(0);
        task.check();
        for (let hops = 0; ; hops++) {
          response = await task.wait(() => fetchImpl(url.href, {
            method: 'GET', credentials: 'omit', redirect: 'manual', signal: task.signal,
            headers: {Accept: 'audio/mp4,video/mp4,application/octet-stream;q=0.9', Referer: REFERER, 'Accept-Encoding': 'identity', Range: 'bytes=0-'},
          }));
          task.check();
          if (!REDIRECTS.has(response.status)) break;
          const location = response.headers?.get('location');
          discard(response.body);
          if (!location || hops >= 4) throw fail('source_download_failed');
          let next;
          try { next = new URL(location, url).href; } catch { throw fail('source_invalid'); }
          url = mediaUrl(next, Number(info.cid));
        }
        try { if (response.status !== 206) responseError(response); } catch (error) { discard(response.body); throw error; }
        const lengthText = response.headers?.get('content-length');
        let expected = lengthText === null || lengthText === undefined ? null : Number(lengthText);
        if (expected !== null && (!/^\d+$/u.test(lengthText) || !Number.isSafeInteger(expected) || expected <= 0 || expected > MAX_BYTES)) { discard(response.body); throw fail('source_invalid'); }
        const contentRange = response.headers?.get('content-range');
        if (response.status === 206) {
          const match = contentRange?.match(/^bytes 0-(\d+)\/(\d+)$/u);
          const total = Number(match?.[2]);
          if (!match || !Number.isSafeInteger(total) || total <= 0 || total > MAX_BYTES || Number(match[1]) !== total - 1 || expected !== null && expected !== total) { discard(response.body); throw fail('source_invalid'); }
          expected = total;
        } else if (contentRange) { discard(response.body); throw fail('source_invalid'); }
        const contentType = response.headers?.get('content-type')?.split(';')[0].trim().toLowerCase();
        if (contentType && !['audio/mp4', 'video/mp4', 'application/octet-stream', 'binary/octet-stream'].includes(contentType)) { discard(response.body); throw fail('source_invalid'); }
        if (typeof response.body?.getReader !== 'function') throw fail('source_download_failed');
        reader = response.body.getReader();
        const hash = createHash('sha256');
        let bytes = 0;
        for (;;) {
          const {done, value} = await task.wait(() => reader.read());
          task.check();
          if (done) break;
          if (!(value instanceof Uint8Array) || bytes + value.byteLength > MAX_BYTES || expected !== null && bytes + value.byteLength > expected) throw fail('source_invalid');
          const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
          let offset = 0;
          while (offset < chunk.length) {
            task.check();
            const {bytesWritten} = await handle.write(chunk, offset, chunk.length - offset, bytes + offset);
            if (!bytesWritten) throw fail('source_download_failed');
            offset += bytesWritten;
          }
          bytes += chunk.length;
          hash.update(chunk);
        }
        if (!bytes || expected !== null && bytes !== expected) throw fail('source_invalid');
        task.check();
        complete = true;
        return {path: output, byteSize: bytes, bytes, sha256: hash.digest('hex')};
      } catch (error) {
        task.check();
        if (error?.scope === 'provider' || error?.reason === 'source_login_required') throw error;
        lastError = error;
      } finally {
        if (reader) { try { Promise.resolve(reader.cancel()).catch(() => {}); } catch {} try { reader.releaseLock(); } catch {} reader = null; }
        else discard(response?.body);
      }
    }
    throw lastError || fail('source_download_failed');
  } catch (error) {
    if (signal?.aborted) throw fail('source_cancelled');
    throw error?.reason && Object.hasOwn(errorMessages, error.reason) ? error : fail('source_download_failed');
  } finally {
    task?.close();
    if (reader) { try { Promise.resolve(reader.cancel()).catch(() => {}); } catch {} try { reader.releaseLock(); } catch {} }
    if (handle) await handle.close().catch(() => {});
    if (created && !complete) await fs.unlink(output).catch(() => {});
  }
}

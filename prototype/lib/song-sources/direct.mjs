import {createHash} from 'node:crypto';
import {rankSongCandidates, parseSongRequest} from '../song-source-rank.mjs';

// Anonymous, public search of the platforms the downloader already supports. No login, no cookie.
// Each source has its own timeout: one stuck source never eats the shared find budget.
export const SOURCE_TIMEOUT_MS = Object.freeze({youtube: 15000, bilibili: 12000, netease: 10000});
const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const strip = value => String(value ?? '').replace(/<[^>]+>/g, '').replace(/&(?:amp|quot|#39|lt|gt);/g, match => ({'&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>'}[match])).trim();
const within = (signal, ms) => AbortSignal.any([signal, AbortSignal.timeout(ms)].filter(Boolean));

async function json(response, limit = 2 * 1024 * 1024) {
  const text = await response.text();
  if (text.length > limit) throw new Error('response too large');
  return JSON.parse(text);
}

/** YouTube: the downloader's own search gives title, uploader, duration and view count in one call. */
export async function searchYoutube(query, {run, ytdlp, args = [], signal}) {
  const {stdout} = await run(ytdlp, [...args, '--flat-playlist', '-j', `ytsearch10:${query}`], {windowsHide: true, encoding: 'utf8', timeout: SOURCE_TIMEOUT_MS.youtube, maxBuffer: 4 * 1024 * 1024, signal});
  const out = [];
  for (const line of String(stdout).split('\n')) {
    let item;
    try { item = JSON.parse(line); } catch { continue; }
    if (!/^[\w-]{11}$/.test(item?.id ?? '')) continue;
    out.push({provider: 'youtube', id: item.id, url: `https://www.youtube.com/watch?v=${item.id}`, title: strip(item.title), uploader: strip(item.channel || item.uploader), duration: item.duration, views: item.view_count, verified: item.channel_is_verified === true, live: item.live_status === 'is_live'});
  }
  return out.filter(item => !item.live);
}

// Bilibili's search endpoint wants a signature derived from two public key names (wbi); the nav call that
// supplies them is anonymous. Without it the endpoint answers 「被降级过滤的请求」 after a few calls.
const MIXIN = [46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52];
let wbiKey = null;
async function wbiMixinKey(fetchImpl, signal, fresh) {
  if (wbiKey && !fresh && Date.now() - wbiKey.at < 3600e3) return wbiKey.value;
  const response = await fetchImpl('https://api.bilibili.com/x/web-interface/nav', {headers: {'User-Agent': BROWSER, Referer: 'https://www.bilibili.com/'}, credentials: 'omit', redirect: 'error', signal});
  const nav = await json(response);
  const name = url => String(url ?? '').split('/').pop().split('.')[0];
  const raw = name(nav?.data?.wbi_img?.img_url) + name(nav?.data?.wbi_img?.sub_url);
  if (raw.length < 64) throw new Error('bilibili signing keys unavailable');
  wbiKey = {value: MIXIN.map(index => raw[index]).join('').slice(0, 32), at: Date.now()};
  return wbiKey.value;
}
export function resetBilibiliSigning() { wbiKey = null; }

export async function searchBilibili(query, {fetchImpl, signal}) {
  let reply;
  for (let attempt = 0; attempt < 2; attempt++) {
    const mixin = await wbiMixinKey(fetchImpl, signal, attempt > 0);
    const params = {keyword: query, page: '1', search_type: 'video', wts: String(Math.floor(Date.now() / 1000))};
    const text = Object.keys(params).sort().map(name => `${name}=${encodeURIComponent(params[name]).replace(/[!'()*]/g, '')}`).join('&');
    const sign = createHash('md5').update(text + mixin).digest('hex');
    const response = await fetchImpl(`https://api.bilibili.com/x/web-interface/wbi/search/type?${text}&w_rid=${sign}`, {headers: {'User-Agent': BROWSER, Referer: 'https://www.bilibili.com/'}, credentials: 'omit', redirect: 'error', signal});
    reply = await json(response);
    if (reply?.code === 0) break;
  }
  if (reply?.code !== 0) throw new Error(`bilibili search code ${reply?.code} ${reply?.message ?? ''}`);
  return (reply.data?.result ?? []).filter(item => /^BV[a-zA-Z0-9]{10}$/.test(item?.bvid ?? '')).map(item => ({
    provider: 'bilibili', id: item.bvid, url: `https://www.bilibili.com/video/${item.bvid}/`, title: strip(item.title), uploader: strip(item.author), duration: item.duration, views: Number(item.play), tags: String(item.tag ?? ''),
  }));
}

/** Netease: public song search. fee 0 (free) and 8 (free in standard quality) give the full track; VIP songs only a 30-45 s trial. */
export async function searchNetease(query, {fetchImpl, signal}) {
  const response = await fetchImpl(`https://music.163.com/api/search/get?s=${encodeURIComponent(query)}&type=1&limit=10&offset=0`, {headers: {'User-Agent': BROWSER, Referer: 'https://music.163.com/'}, credentials: 'omit', redirect: 'error', signal});
  const reply = await json(response);
  if (reply?.code !== 200) throw new Error(`netease search code ${reply?.code}`);
  return (reply.result?.songs ?? []).filter(song => Number.isSafeInteger(song?.id)).map(song => ({
    provider: 'netease', id: String(song.id), url: `https://music.163.com/song?id=${song.id}`, title: strip(song.name), artist: (song.artists ?? []).map(artist => strip(artist.name)).join(' / '), duration: Math.round(Number(song.duration) / 1000), fee: song.fee,
  }));
}

export const IDENTIFY_TIMEOUT_MS = 6000;
const plain = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Search every source at once; a failing or slow source only costs its own entry.
 * `identify(query, evidence)` (optional) names the original artist when the viewer gave only a title. */
export async function findDirect(query, {sources, signal, now = Date.now, identify = null, artistHint: knownArtist = ''}) {
  const report = {};
  const settled = await Promise.all(sources.map(async source => {
    const started = now();
    try {
      const candidates = await source.search(query, {signal: within(signal, source.timeoutMs)});
      report[source.name] = {ms: now() - started, count: candidates.length};
      return candidates;
    } catch (error) {
      report[source.name] = {ms: now() - started, count: 0, error: String(error?.message ?? error).slice(0, 200)};
      return [];
    }
  }));
  const all = settled.flat();
  // 2026-11-20 晚场: 「点歌Dancing With Your Ghost」 got No Resolve's song, not Sasha Alex Sloan's. The performer was only looked
  // for when the title had no space at all — so never for an English title. Now: skipped only when the viewer named the
  // performer (「歌名 - 歌手」「晴天 周杰伦」, as parseSongRequest reads it); the music catalogue's own top performer, when the caller has one, is used as it is.
  let artistHint = String(knownArtist || '').trim().slice(0, 80);
  if (artistHint) report.identify = {ms: 0, artist: artistHint, from: 'catalogue'};
  else if (identify && parseSongRequest(query).segments.length === 1) {
    const started = now();
    try {
      const first = rankSongCandidates(query, all).slice(0, 3).map(item => ({title: item.title + ' / ' + (item.uploader || item.artist || ''), snippet: ''}));
      const catalogue = all.filter(item => item.provider === 'netease' && plain(item.title) === plain(query)).slice(0, 3).map(item => ({title: `${item.title} - ${item.artist}`, snippet: ''}));
      const found = await identify(query, [...catalogue, ...first], {signal: within(signal, IDENTIFY_TIMEOUT_MS)});
      artistHint = found?.artist ?? '';
      report.identify = {ms: now() - started, artist: artistHint};
    } catch (error) { report.identify = {ms: now() - started, error: String(error?.message ?? error).slice(0, 120)}; }
  }
  return {ranked: rankSongCandidates(query, all, {artistHint}), report, artistHint};
}

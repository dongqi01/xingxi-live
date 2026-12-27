import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';

export const CREATIVE_WATCH_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIRECTORY = 'research/creative-watch';
const PUBLIC_FILE = 'prototype/public/creative-watch-data.json';
const EVIDENCE = ['link-only', 'metadata', 'frames-reviewed', 'video-reviewed'];
const STAGES = ['candidate', 'planned', 'in-production', 'review'];
const METRICS = ['views', 'likes', 'reposts', 'replies', 'quotes', 'bookmarks'];
const SCORES = ['fit', 'hook', 'interaction', 'feasibility'];
// Manual research: material found anywhere on the web by a person or an agent,
// kept beside the monitored X accounts so it can be compared and picked later.
const MANUAL = 'manual';
const PLATFORMS = ['x', 'bilibili', 'youtube', 'douyin', 'xiaohongshu', 'web'];
const MANUAL_STAGES = [...STAGES, 'rejected'];
const RESEARCH_METRICS = ['views', 'likes', 'comments', 'shares', 'favorites'];
const MANUAL_KEY = /^(?:x:[1-9][0-9]{0,24}|bilibili:BV[1-9A-HJ-NP-Za-km-z]{10}|youtube:[A-Za-z0-9_-]{11}|douyin:(?:[1-9][0-9]{7,23}|s-[A-Za-z0-9_-]{4,24})|xiaohongshu:(?:[0-9a-f]{24}|s-(?:a-)?[A-Za-z0-9]{4,24})|web:[0-9a-f]{24})$/;
const MANUAL_BATCH_FIELDS = ['kind', 'foundBy', 'observedAt', 'note', 'items'];
const MANUAL_ITEM_FIELDS = ['url', 'platform', 'author', 'title', 'publishedAt', 'durationSeconds', 'metrics', 'mediaType', 'evidence', 'evidencePaths', 'evidenceNote',
  'summary', 'adaptation', 'score', 'tags', 'licence', 'foundBy', 'productionStatus', 'rejectReason', 'relatedUrls'];
const own = (value, key) => Object.hasOwn(value, key);
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clone = (value) => structuredClone(value);
const inside = (root, file) => { const relative = path.relative(root, file); return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`)); };
const maxTime = (a, b) => !a || (b && b > a) ? b : a;

export class CreativeWatchError extends Error {
  constructor(code, message) { super(message); this.name = 'CreativeWatchError'; this.code = code; }
}
const fail = (code, message) => { throw new CreativeWatchError(code, message); };
function text(value, limit, field, fallback = '') {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string' || value.length > limit) fail('INVALID_BATCH', `${field} 必须是长度不超过 ${limit} 的文本。`);
  return value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
}
function date(value, field, upper, nullable = false) {
  if (nullable && (value === undefined || value === null || value === '')) return null;
  const milliseconds = typeof value === 'number' && Number.isSafeInteger(value) ? value :
    typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(value) ? Date.parse(value) : NaN;
  if (!Number.isFinite(milliseconds) || milliseconds < 0 || milliseconds > upper) fail('INVALID_DATE', `${field} 需要有效 UTC 时间，不能来自未来。`);
  const normalized = new Date(milliseconds).toISOString();
  if (typeof value === 'string' && normalized.slice(0, 19) !== value.slice(0, 19)) fail('INVALID_DATE', `${field} 的日历时间无效。`);
  return normalized;
}
function enumeration(value, allowed, field, fallback) {
  const selected = value ?? fallback;
  if (!allowed.includes(selected)) fail('INVALID_BATCH', `${field} 不在允许的枚举中。`);
  return selected;
}

export function canonicalizePostUrl(value, source) {
  if (typeof value !== 'string' || value.length > 2048) fail('INVALID_URL', '帖子链接必须来自配置的 X 账号。');
  let url;
  try { url = new URL(value); } catch { fail('INVALID_URL', '帖子链接无效。'); }
  const match = /^\/([A-Za-z0-9_]{1,15})\/status\/([1-9][0-9]{0,24})\/?$/.exec(url.pathname);
  if (url.protocol !== 'https:' || !['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(url.hostname.toLowerCase()) || url.username || url.password || url.port ||
    !match || match[1].toLowerCase() !== source.handle.toLowerCase()) fail('INVALID_URL', '帖子域名、作者或数字 ID 与配置不符。');
  return { id: match[2], url: `https://x.com/${source.handle.toLowerCase()}/status/${match[2]}` };
}

const PLATFORM_HOSTS = new Map([
  ['x.com', 'x'], ['www.x.com', 'x'], ['mobile.x.com', 'x'], ['twitter.com', 'x'], ['www.twitter.com', 'x'], ['mobile.twitter.com', 'x'],
  ['bilibili.com', 'bilibili'], ['www.bilibili.com', 'bilibili'], ['m.bilibili.com', 'bilibili'],
  ['youtube.com', 'youtube'], ['www.youtube.com', 'youtube'], ['m.youtube.com', 'youtube'], ['youtu.be', 'youtube'],
  ['douyin.com', 'douyin'], ['www.douyin.com', 'douyin'], ['m.douyin.com', 'douyin'], ['v.douyin.com', 'douyin'], ['www.iesdouyin.com', 'douyin'],
  ['xiaohongshu.com', 'xiaohongshu'], ['www.xiaohongshu.com', 'xiaohongshu'], ['xhslink.com', 'xiaohongshu'],
]);
const PLATFORM_DOMAINS = ['x.com', 'twitter.com', 'bilibili.com', 'b23.tv', 'youtube.com', 'youtu.be', 'douyin.com', 'iesdouyin.com', 'xiaohongshu.com', 'xhslink.com'];
const TRACKING = /^(?:utm_[a-z0-9_]+|fbclid|gclid|msclkid|igshid|spm|spm_id_from|share_source|share_medium|share_from|ref_src)$/i;
function platformUrl(platform, url, host) {
  const route = url.pathname, bad = (hint) => fail('INVALID_URL', hint);
  if (platform === 'x') {
    const match = /^\/([A-Za-z0-9_]{1,15})\/status\/([1-9][0-9]{0,24})\/?$/.exec(route);
    if (!match || match[1].toLowerCase() === 'i') bad('X 链接需要写成 x.com/<作者>/status/<数字 ID>。');
    const handle = match[1].toLowerCase();
    return { id: match[2], url: `https://x.com/${handle}/status/${match[2]}`, handle };
  }
  if (platform === 'bilibili') {
    const match = /^\/video\/(BV[1-9A-HJ-NP-Za-km-z]{10})\/?$/.exec(route);
    if (!match) bad('B 站链接需要写成 bilibili.com/video/BV…（BV 号区分大小写）。');
    return { id: match[1], url: `https://www.bilibili.com/video/${match[1]}/` };
  }
  if (platform === 'youtube') {
    const id = host === 'youtu.be' ? /^\/([A-Za-z0-9_-]{11})\/?$/.exec(route)?.[1]
      : route === '/watch' ? url.searchParams.get('v') : /^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})\/?$/.exec(route)?.[1];
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(id)) bad('YouTube 链接需要带 11 位视频 ID（watch?v=、youtu.be/、shorts/）。');
    return { id, url: `https://www.youtube.com/watch?v=${id}` };
  }
  if (platform === 'douyin') {
    if (host === 'v.douyin.com') {
      // Short links are stored as given. Resolving one would mean visiting Douyin.
      const code = /^\/([A-Za-z0-9_-]{4,24})\/?$/.exec(route)?.[1];
      if (!code) bad('抖音短链需要写成 v.douyin.com/<短码>/。');
      return { id: `s-${code}`, url: `https://v.douyin.com/${code}/` };
    }
    const modal = host === 'www.iesdouyin.com' ? null : url.searchParams.get('modal_id');
    const id = /^\/(?:share\/)?video\/([1-9][0-9]{7,23})\/?$/.exec(route)?.[1] ?? (modal && /^[1-9][0-9]{7,23}$/.test(modal) ? modal : null);
    if (!id) bad('抖音链接需要写成 douyin.com/video/<数字 ID>，或 v.douyin.com 短链。');
    return { id, url: `https://www.douyin.com/video/${id}` };
  }
  if (host === 'xhslink.com') {
    const short = /^\/(a\/)?([A-Za-z0-9]{4,24})\/?$/.exec(route);
    if (!short) bad('小红书短链需要写成 xhslink.com/<短码>。');
    return { id: `s-${short[1] ? 'a-' : ''}${short[2]}`, url: `https://xhslink.com/${short[1] ?? ''}${short[2]}` };
  }
  const id = (/^\/(?:explore|discovery\/item)\/([0-9a-f]{24})\/?$/.exec(route) ?? /^\/user\/profile\/[0-9a-f]{24}\/([0-9a-f]{24})\/?$/.exec(route))?.[1];
  if (!id) bad('小红书链接需要写成 xiaohongshu.com/explore/<24 位笔记 ID>，或 xhslink.com 短链。');
  return { id, url: `https://www.xiaohongshu.com/explore/${id}` };
}
function webUrl(url, host) {
  if (PLATFORM_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`))) fail('INVALID_URL', '这个域名属于已支持的平台，但不是能识别的视频或帖子地址（例如 b23.tv 短链要先换成 bilibili.com/video/BV…）。');
  if (host.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(host) || /\.(?:local|localhost|internal|lan|home|corp)$/.test(host)) fail('INVALID_URL', '网页链接需要公开域名，不能是 IP、localhost 或内网地址。');
  const query = new URLSearchParams([...url.searchParams].filter(([name]) => !TRACKING.test(name))).toString();
  const canonical = `https://${host}${url.pathname}${query ? `?${query}` : ''}`;
  if (canonical.length > 1024) fail('INVALID_URL', '网页链接去掉追踪参数后仍超过 1024 字符。');
  return { id: createHash('sha256').update(canonical).digest('hex').slice(0, 24), url: canonical };
}
/** One material = one key. Query strings, share parameters, host aliases and
 * mobile/short forms of the same video all collapse to the same canonical link. */
export function canonicalizeResearchUrl(value, declared) {
  if (typeof value !== 'string' || !value || value.length > 2048 || /[\s\\\u0000-\u001f\u007f]/.test(value)) fail('INVALID_URL', '链接必须是不含空白和反斜杠、不超过 2048 字符的 https 地址。');
  let url;
  try { url = new URL(value); } catch { fail('INVALID_URL', '链接无法解析。'); }
  if (url.protocol !== 'https:') fail('INVALID_URL', '只接受 https 链接。');
  if (url.username || url.password || url.port) fail('INVALID_URL', '链接不能带账号、密码或端口。');
  const host = url.hostname.toLowerCase(), platform = PLATFORM_HOSTS.get(host) ?? 'web';
  if (declared !== undefined && declared !== null && declared !== platform) fail('INVALID_URL', PLATFORMS.includes(declared)
    ? `链接域名对应的平台是 ${platform}，和填写的 platform（${declared}）不一致。` : `platform 只能是 ${PLATFORMS.join(' / ')}。`);
  const parsed = platform === 'web' ? webUrl(url, host) : platformUrl(platform, url, host);
  return { platform, key: `${platform}:${parsed.id}`, ...parsed };
}

function normalizeConfig(raw) {
  if (!object(raw) || raw.version !== 1 || !Array.isArray(raw.sources) || raw.sources.length < 1 || raw.sources.length > 32) fail('INVALID_CONFIG', '创意监控配置需要 version:1 和 1–32 个账号。');
  const ids = new Set(), handles = new Set();
  return { version: 1, sources: raw.sources.map((source) => {
    if (!object(source) || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(source.id) || source.platform !== 'x' || !/^[A-Za-z0-9_]{1,15}$/.test(source.handle)) fail('INVALID_CONFIG', '账号配置的 id、platform 或 handle 无效。');
    const handle = source.handle.toLowerCase();
    if (ids.has(source.id) || handles.has(handle)) fail('INVALID_CONFIG', '账号配置不能重复。');
    ids.add(source.id); handles.add(handle);
    let url; try { url = new URL(source.url); } catch { fail('INVALID_CONFIG', '账号主页链接无效。'); }
    if (url.protocol !== 'https:' || !['x.com', 'twitter.com', 'www.x.com', 'www.twitter.com'].includes(url.hostname.toLowerCase()) || url.username || url.password || url.port || url.search || url.hash || url.pathname.replace(/\/$/, '').toLowerCase() !== `/${handle}`) fail('INVALID_CONFIG', '账号主页链接不匹配。');
    return { id: source.id, platform: 'x', handle, url: `https://x.com/${handle}`, priority: source.priority === 'primary' ? 'primary' : 'secondary' };
  }) };
}
function stringList(value, count, limit, name) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > count) fail('INVALID_BATCH', `${name} 列表过长或格式不正确。`);
  return value.map((entry) => text(entry, limit, name)).filter(Boolean);
}
function adaptation(value) {
  if (value === undefined || value === null) return null;
  if (!object(value)) fail('INVALID_BATCH', 'adaptation 必须是创意对象。');
  return { title: text(value.title, 160, 'adaptation.title'), category: text(value.category, 64, 'adaptation.category'),
    hook: text(value.hook, 800, 'adaptation.hook'), beats: stringList(value.beats, 16, 600, 'adaptation.beats'),
    audienceCommand: text(value.audienceCommand, 160, 'adaptation.audienceCommand'), interaction: text(value.interaction, 800, 'adaptation.interaction'),
    feasibility: enumeration(value.feasibility, ['high', 'medium', 'low'], 'adaptation.feasibility', 'medium'),
    qualityChecks: stringList(value.qualityChecks, 20, 300, 'adaptation.qualityChecks') };
}
function score(value) {
  if (value === undefined || value === null) return null;
  if (!object(value)) fail('INVALID_BATCH', 'score 必须是四项 0–5 分。');
  const result = {};
  for (const name of SCORES) {
    if (typeof value[name] !== 'number' || !Number.isFinite(value[name]) || value[name] < 0 || value[name] > 5) fail('INVALID_BATCH', 'score 必须是四项有限的 0–5 分。');
    result[name] = value[name];
  }
  return result;
}
function metrics(value) {
  const result = {};
  if (value === undefined || value === null) return result;
  if (!object(value)) fail('INVALID_BATCH', 'metrics 必须是对象。');
  for (const name of METRICS) if (own(value, name)) {
    if (!Number.isSafeInteger(value[name]) || value[name] < 0) fail('INVALID_BATCH', 'metrics 只接受非负安全整数。');
    result[name] = value[name];
  }
  return result;
}
function emptySource(id) {
  return { id, lastAttemptAt: null, lastSuccessfulFetchAt: null, lastCompleteScanAt: null, coverage: 'unavailable', fetchStatus: 'never',
    newCount: 0, updatedCount: 0, outcome: 'never', maxSeenStatusId: null, latestPublishedAt: null, checkHistory: [] };
}
function emptyState(at) { return { version: 1, revision: 0, createdAt: at, updatedAt: at, sources: {}, items: {}, editorialHistory: [] }; }

/** Public text is display-only. Links live only in the verified url fields;
 * local paths, provider credentials and remote media links never go public. */
function publicText(value) {
  return String(value ?? '').replace(/<[^>]*>/g, '')
    .replace(/https?:\/\/[^\s<>"']+/gi, '〔外部链接已省略〕')
    .replace(/\b[A-Za-z]:[\\/][^\s<>"']+/g, '〔本地路径已省略〕')
    .replace(/\\\\[^\s<>"']+/g, '〔本地路径已省略〕')
    .replace(/\/(?:Users|home|tmp|private|mnt|var|etc|data|projects)\/[^\s<>"']+/g, '〔本地路径已省略〕')
    .replace(/\bBearer\s+[^\s,;]+/gi, '〔凭据已省略〕')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, '〔凭据已省略〕')
    .replace(/\b(?:api[_ -]?key|access[_ -]?token|secret|password|authorization)\s*[:=]\s*["']?[^\s,;"']+/gi, '〔凭据已省略〕')
    .replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
}
function publicAdaptation(value) {
  if (!value) return null;
  return { title: publicText(value.title), category: publicText(value.category), hook: publicText(value.hook),
    beats: (value.beats ?? []).slice(0, 16).map(publicText), audienceCommand: publicText(value.audienceCommand),
    interaction: publicText(value.interaction), feasibility: ['high', 'medium', 'low'].includes(value.feasibility) ? value.feasibility : 'medium',
    qualityChecks: (value.qualityChecks ?? []).slice(0, 20).map(publicText) };
}
function publicResearch(value) {
  if (!object(value)) fail('INVALID_STATE', '调研记录格式无效，已停止导出；不会重置历史。');
  const words = (list, count) => (Array.isArray(list) ? list : []).slice(0, count).map(publicText).filter(Boolean), numbers = {};
  for (const name of RESEARCH_METRICS) if (Number.isSafeInteger(value.metrics?.[name]) && value.metrics[name] >= 0) numbers[name] = value.metrics[name];
  return { author: publicText(value.author), durationSeconds: typeof value.durationSeconds === 'number' && Number.isFinite(value.durationSeconds) && value.durationSeconds > 0 ? value.durationSeconds : null,
    metrics: numbers, tags: words(value.tags, 12), licence: publicText(value.licence), foundBy: words(value.foundBy, 8),
    evidenceNote: publicText(value.evidenceNote), rejectReason: publicText(value.rejectReason),
    relatedUrls: (Array.isArray(value.relatedUrls) ? value.relatedUrls : []).slice(0, 4).map((link) => { const post = canonicalizeResearchUrl(link); return { platform: post.platform, url: post.url }; }) };
}
function storedDate(value, nullable = false) {
  if (nullable && value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) || !Number.isFinite(Date.parse(value))) fail('INVALID_STATE', '历史时间字段无效，已停止导出；不会重置历史。');
  return value;
}

export function projectCreativeWatch(config, state, generatedAt) {
  const byId = new Map(config.sources.map((source) => [source.id, source]));
  const monitored = Object.values(state.items).filter((item) => byId.has(item.sourceId)).map((item) => {
    const source = byId.get(item.sourceId), canonical = canonicalizePostUrl(item.url, source);
    if (canonical.id !== item.id || !EVIDENCE.includes(item.evidence) || !MANUAL_STAGES.includes(item.productionStatus) || !['video', 'image', 'unknown'].includes(item.mediaType)) fail('INVALID_STATE', '已有条目身份或状态无效，请修复历史文件，不会自动重置。');
    const result = { id: item.id, sourceId: item.sourceId, url: canonical.url, title: publicText(item.title), publishedAt: storedDate(item.publishedAt, true),
      firstSeenAt: storedDate(item.firstSeenAt), lastSeenAt: storedDate(item.lastSeenAt), mediaType: item.mediaType, evidence: item.evidence,
      summary: publicText(item.summary), adaptation: publicAdaptation(item.adaptation), productionStatus: item.productionStatus };
    if (item.score) result.score = score(item.score);
    if (item.research) result.research = publicResearch(item.research);
    return result;
  });
  const manual = Object.entries(state.manual ?? {}).map(([key, item]) => {
    if (!object(item) || item.id !== key || item.sourceId !== MANUAL) fail('INVALID_STATE', '手动调研条目身份无效，请修复历史文件，不会自动重置。');
    const post = canonicalizeResearchUrl(item.url, item.platform);
    if (post.key !== key || post.url !== item.url || !EVIDENCE.includes(item.evidence) || !MANUAL_STAGES.includes(item.productionStatus) || !['video', 'image', 'unknown'].includes(item.mediaType)) fail('INVALID_STATE', '手动调研条目链接或状态无效，请修复历史文件，不会自动重置。');
    const result = { id: key, sourceId: MANUAL, platform: post.platform, url: post.url, title: publicText(item.title), publishedAt: storedDate(item.publishedAt, true),
      firstSeenAt: storedDate(item.firstSeenAt), lastSeenAt: storedDate(item.lastSeenAt), mediaType: item.mediaType, evidence: item.evidence,
      summary: publicText(item.summary), adaptation: publicAdaptation(item.adaptation), productionStatus: item.productionStatus };
    if (item.score) result.score = score(item.score);
    result.research = publicResearch(item.research);
    return result;
  });
  const numeric = (id) => /^[1-9][0-9]{0,24}$/.test(id);
  const items = [...monitored, ...manual].sort((a, b) => (b.publishedAt ?? b.firstSeenAt).localeCompare(a.publishedAt ?? a.firstSeenAt) ||
    (numeric(a.id) && numeric(b.id) ? (BigInt(a.id) > BigInt(b.id) ? -1 : 1) : numeric(a.id) ? -1 : numeric(b.id) ? 1 : a.id < b.id ? -1 : 1));
  const sources = config.sources.map((configSource) => {
    const source = state.sources[configSource.id] ?? emptySource(configSource.id);
    if (!['never', 'ok', 'degraded', 'blocked', 'failed'].includes(source.fetchStatus) || !['unavailable', 'partial', 'complete'].includes(source.coverage) ||
      !['never', 'new-items', 'updated-items', 'no-change-complete', 'partial-no-change', 'unavailable'].includes(source.outcome) ||
      !Number.isSafeInteger(source.newCount) || source.newCount < 0 || !Number.isSafeInteger(source.updatedCount) || source.updatedCount < 0) fail('INVALID_STATE', '历史抓取状态格式无效，已停止导出。');
    return { ...configSource, status: source.fetchStatus, coverage: source.coverage,
      lastAttemptAt: storedDate(source.lastAttemptAt, true), lastSuccessfulFetchAt: storedDate(source.lastSuccessfulFetchAt, true), lastCompleteScanAt: storedDate(source.lastCompleteScanAt, true),
      newCount: source.newCount, updatedCount: source.updatedCount, outcome: source.outcome };
  });
  return { schemaVersion: 1, generatedAt, sources, items, summary: { totalItems: items.length,
    candidateCount: items.filter((item) => item.productionStatus === 'candidate').length, plannedCount: items.filter((item) => item.productionStatus === 'planned').length,
    inProductionCount: items.filter((item) => item.productionStatus === 'in-production').length, reviewCount: items.filter((item) => item.productionStatus === 'review').length, readyCount: 0,
    rejectedCount: items.filter((item) => item.productionStatus === 'rejected').length, manualCount: manual.length, researchCount: items.filter((item) => item.research).length } };
}

export function createCreativeWatch({ root = CREATIVE_WATCH_ROOT, now = Date.now } = {}) {
  const configuredRoot = path.resolve(root);
  let resolvedRoot;
  async function base() {
    if (!resolvedRoot) resolvedRoot = await fs.realpath(configuredRoot).catch(() => fail('ROOT_MISSING', '项目根目录不存在。'));
    return resolvedRoot;
  }
  async function fixed(relative, createParents = false) {
    const rootPath = await base(); let cursor = rootPath;
    const parts = relative.split('/');
    for (let index = 0; index < parts.length; index += 1) {
      cursor = path.join(cursor, parts[index]); let stat;
      try { stat = await fs.lstat(cursor); } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        if (index < parts.length - 1 && createParents) { await fs.mkdir(cursor); stat = await fs.lstat(cursor); }
        else if (index < parts.length - 1) return cursor + path.sep + parts.slice(index + 1).join(path.sep);
      }
      if (stat?.isSymbolicLink()) fail('UNSAFE_PATH', '固定目录含符号链接或 junction，已拒绝越界读写。');
      if (index < parts.length - 1 && stat && !stat.isDirectory()) fail('UNSAFE_PATH', '固定目录不是文件夹。');
    }
    return cursor;
  }
  async function json(relative, maximum, missing = undefined) {
    const filename = await fixed(relative);
    let contents;
    for (let attempt = 0; ; attempt += 1) {
      try {
        const stat = await fs.stat(filename); if (!stat.isFile() || stat.size > maximum) fail('INVALID_FILE', '本地 JSON 文件类型或大小不合法。');
        contents = await fs.readFile(filename, 'utf8'); break;
      } catch (error) {
        if (error.code === 'ENOENT' && missing !== undefined) return missing;
        if (process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error.code) && attempt < 12) {
          await new Promise((resolve) => setTimeout(resolve, 4 * (attempt + 1))); continue;
        }
        throw error;
      }
    }
    try { return JSON.parse(contents); } catch { fail('INVALID_JSON', '本地 JSON 已损坏；不会清空或覆盖历史。'); }
  }
  async function atomic(relative, value) {
    const destination = await fixed(relative, true), temporary = path.join(path.dirname(destination), `.${path.basename(destination)}-${process.pid}-${randomUUID()}.tmp`);
    let handle;
    try {
      handle = await fs.open(temporary, 'wx', 0o600); await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8'); await handle.sync(); await handle.close(); handle = null;
      // Windows readers/antivirus can briefly hold a destination without delete
      // sharing. Retry that rename with jitter; never unlink the old canonical file.
      const delays = [1, 3, 7, 15, 25, 40, 60, 85, 115, 150, 190, 240, 280, 320];
      for (let attempt = 0; ; attempt += 1) {
        try { await fs.rename(temporary, destination); break; }
        catch (error) {
          const sharing = process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error.code);
          const regularDestination = sharing && await fs.stat(destination).then((stat) => stat.isFile(), () => false);
          if (!sharing || !regularDestination || attempt >= 36) throw error;
          const baseDelay = delays[Math.min(attempt, delays.length - 1)];
          await new Promise((resolve) => setTimeout(resolve, baseDelay + (attempt % 5) * 3));
        }
      }
    } finally {
      await handle?.close().catch(() => {});
      for (let attempt = 0; ; attempt += 1) {
        try { await fs.unlink(temporary); break; }
        catch (error) {
          if (error.code === 'ENOENT') break;
          if (process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(error.code) && attempt < 8) {
            await new Promise((resolve) => setTimeout(resolve, 6 * (attempt + 1))); continue;
          }
          throw error;
        }
      }
    }
  }
  async function locked(operation) {
    const lock = await fixed(`${DIRECTORY}/.creative-watch.lock`, true), token = randomUUID(); let handle;
    try { handle = await fs.open(lock, 'wx', 0o600); }
    catch (error) {
      if (error.code === 'EEXIST') fail('LOCKED', '创意监控锁已存在。请等待正在运行的进程；若它已结束，人工核实后处理 .creative-watch.lock，工具不会自动删除旧锁。');
      throw error;
    }
    try {
      await handle.writeFile(JSON.stringify({ version: 1, pid: process.pid, createdAt: new Date(now()).toISOString(), token })); await handle.sync();
      return await operation();
    } finally {
      await handle.close();
      try { const owner = JSON.parse(await fs.readFile(lock, 'utf8')); if (owner.token === token) await fs.unlink(lock); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
  async function load() {
    const config = normalizeConfig(await json(`${DIRECTORY}/config.json`, 65536));
    const at = date(now(), 'now', Number.MAX_SAFE_INTEGER);
    const state = await json(`${DIRECTORY}/state.json`, 32 * 1024 * 1024, emptyState(at));
    if (!object(state) || state.version !== 1 || !Number.isSafeInteger(state.revision) || state.revision < 0 || !object(state.items) || !object(state.sources) || !Array.isArray(state.editorialHistory) || Object.keys(state.items).length > 10000) fail('INVALID_STATE', '历史文件结构无效；不会自动重置。');
    for (const [id, item] of Object.entries(state.items)) if (!/^[1-9][0-9]{0,24}$/.test(id) || !object(item) || item.id !== id || typeof item.sourceId !== 'string') fail('INVALID_STATE', '历史条目身份无效；不会自动重置。');
    state.manual ??= {}; state.manualHistory ??= [];
    if (!object(state.manual) || !Array.isArray(state.manualHistory) || Object.keys(state.manual).length > 10000) fail('INVALID_STATE', '手动调研历史结构无效；不会自动重置。');
    for (const [key, item] of Object.entries(state.manual)) if (!MANUAL_KEY.test(key) || !object(item) || item.id !== key || item.sourceId !== MANUAL || item.platform !== key.slice(0, key.indexOf(':'))) fail('INVALID_STATE', '手动调研条目身份无效；不会自动重置。');
    return { config, state, at };
  }
  async function evidencePaths(raw) {
    const rootPath = await base(), result = [];
    for (const value of stringList(raw, 16, 1024, 'evidencePaths')) {
      const requested = path.isAbsolute(value) ? path.resolve(value) : path.resolve(rootPath, value);
      const relative = path.relative(rootPath, requested).split(path.sep).join('/');
      if (!inside(rootPath, requested) || !/^(research|output)\//.test(relative) || relative.split('/').includes('..')) fail('INVALID_EVIDENCE', '审阅证据只能使用项目 research/output 内的本地文件。');
      const filename = await fixed(relative); let stat, real;
      try { stat = await fs.stat(filename); real = await fs.realpath(filename); } catch { fail('INVALID_EVIDENCE', '审阅证据文件不存在。'); }
      if (!stat.isFile() || !inside(rootPath, real)) fail('INVALID_EVIDENCE', '审阅证据不是安全的本地文件。');
      result.push(relative);
    }
    return [...new Set(result)];
  }
  async function normalizeBatch(raw, source, at) {
    if (!object(raw) || raw.sourceId !== source.id || !Array.isArray(raw.items) || raw.items.length > 200 || !Array.isArray(raw.discoveredUrls) || raw.discoveredUrls.length > 500) fail('INVALID_BATCH', '批次需要 sourceId、discoveredUrls 和最多 200 条 items。');
    const observedAt = date(raw.observedAt, 'observedAt', Date.parse(at) + 300000);
    const coverage = enumeration(raw.coverage, ['partial', 'complete', 'unavailable'], 'coverage');
    const fetchStatus = enumeration(raw.fetchStatus, ['ok', 'degraded', 'blocked', 'failed'], 'fetchStatus');
    if ((coverage === 'complete' && fetchStatus !== 'ok') || (['blocked', 'failed'].includes(fetchStatus) && coverage !== 'unavailable')) fail('INVALID_BATCH', '受阻或失败的抓取不能声称完整或部分成功。');
    const discovered = new Map(raw.discoveredUrls.map((url) => { const post = canonicalizePostUrl(url, source); return [post.id, post]; }));
    const items = [];
    for (const input of raw.items) {
      if (!object(input)) fail('INVALID_BATCH', 'items 只接受帖子对象。');
      if (input.productionStatus === 'ready') fail('READY_NOT_ALLOWED', '采集或创意整理不能证明成片 ready；须走独立的实际片库验收。');
      const post = canonicalizePostUrl(input.url, source), evidence = enumeration(input.evidence, EVIDENCE, 'evidence', 'link-only');
      const paths = await evidencePaths(input.evidencePaths);
      if (EVIDENCE.indexOf(evidence) >= 2 && paths.length === 0) fail('INVALID_EVIDENCE', '视觉审阅等级需要至少一个实际存在的本地证据文件。');
      discovered.set(post.id, post);
      items.push({ ...post, title: text(input.title, 500, 'title'), publishedAt: date(input.publishedAt, 'publishedAt', Date.parse(observedAt) + 300000, true),
        mediaType: enumeration(input.mediaType, ['video', 'image', 'unknown'], 'mediaType', 'unknown'), evidence, evidencePaths: paths,
        summary: text(input.summary, 2400, 'summary'), adaptation: adaptation(input.adaptation),
        productionStatus: enumeration(input.productionStatus, STAGES, 'productionStatus', 'candidate'),
        stageProvided: own(input, 'productionStatus'), adaptationProvided: own(input, 'adaptation'), scoreProvided: own(input, 'score'),
        textProvided: (own(input, 'title') && Boolean(input.title)) || (own(input, 'summary') && Boolean(input.summary)),
        score: score(input.score), metrics: metrics(input.metrics) });
    }
    const supplied = new Set(items.map((item) => item.id));
    for (const post of discovered.values()) if (!supplied.has(post.id)) items.push({ ...post, title: '', publishedAt: null, mediaType: 'unknown', evidence: 'link-only', evidencePaths: [], summary: '', adaptation: null, score: null, metrics: {}, productionStatus: 'candidate' });
    return { sourceId: source.id, observedAt, coverage, fetchStatus, discoveredUrls: [...discovered.values()].map((post) => post.url), items };
  }
  function content(item) {
    return { sourceId: item.sourceId, url: item.url, title: item.title, publishedAt: item.publishedAt, mediaType: item.mediaType,
      evidence: item.evidence, evidencePaths: item.evidencePaths, summary: item.summary, adaptation: item.adaptation,
      productionStatus: item.productionStatus, score: item.score, metrics: item.metrics, editorialTextLocked: item.editorialTextLocked === true,
      ...(item.platform ? { platform: item.platform } : {}), ...(item.research ? { research: item.research } : {}) };
  }
  function merge(previous, incoming, batch, at, editorial) {
    if (!previous) return { ...content({ ...incoming, sourceId: batch.sourceId }), id: incoming.id,
      productionStatus: editorial ? incoming.productionStatus : 'candidate', firstSeenAt: batch.observedAt, lastSeenAt: batch.observedAt,
      editorialTextLocked: Boolean(editorial && incoming.textProvided),
      metadataObservedAt: batch.observedAt, metricsObservedAt: batch.observedAt, evidenceObservedAt: batch.observedAt,
      updatedAt: at, changes: [] };
    if (previous.sourceId !== batch.sourceId) fail('IDENTITY_CONFLICT', '相同帖子 ID 已属于另一个账号，拒绝合并。');
    const item = clone(previous), rank = EVIDENCE.indexOf(incoming.evidence), oldRank = EVIDENCE.indexOf(item.evidence);
    const timely = batch.observedAt >= item.metadataObservedAt;
    const higher = rank > oldRank, equal = rank === oldRank;
    if (higher || (equal && (editorial || (rank <= 1 && timely && !item.editorialTextLocked)))) {
      if (incoming.title) item.title = incoming.title;
      if (incoming.summary) item.summary = incoming.summary;
      if (incoming.mediaType !== 'unknown') item.mediaType = incoming.mediaType;
      item.metadataObservedAt = maxTime(item.metadataObservedAt, batch.observedAt);
    }
    if (editorial && incoming.textProvided && rank >= oldRank) item.editorialTextLocked = true;
    if (higher || (equal && rank >= 2)) {
      item.evidence = incoming.evidence;
      item.evidencePaths = [...new Set([...item.evidencePaths, ...incoming.evidencePaths])].slice(-32);
      item.evidenceObservedAt = maxTime(item.evidenceObservedAt, batch.observedAt);
    }
    if (!item.publishedAt && incoming.publishedAt) item.publishedAt = incoming.publishedAt;
    if (batch.observedAt >= item.metricsObservedAt) { item.metrics = { ...item.metrics, ...incoming.metrics }; item.metricsObservedAt = batch.observedAt; }
    if ((editorial && incoming.adaptationProvided) || (!item.adaptation && incoming.adaptation)) item.adaptation = clone(incoming.adaptation);
    if ((editorial && incoming.scoreProvided) || (!item.score && incoming.score)) item.score = clone(incoming.score);
    if (editorial && incoming.stageProvided) item.productionStatus = incoming.productionStatus;
    item.firstSeenAt = item.firstSeenAt < batch.observedAt ? item.firstSeenAt : batch.observedAt;
    item.lastSeenAt = maxTime(item.lastSeenAt, batch.observedAt);
    return item;
  }
  async function located(index, field, read) {
    try { return await read(); }
    catch (error) {
      if (!(error instanceof CreativeWatchError)) throw error;
      throw new CreativeWatchError(error.code, `第 ${index + 1} 条（items[${index}]）的 ${field}：${error.message}`);
    }
  }
  function manualTime(value) {
    // Researchers think in Beijing time; +08:00 is accepted next to UTC "Z".
    if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?\+08:00$/.test(value)) return value;
    const local = Date.parse(`${value.slice(0, -6)}Z`);
    if (!Number.isFinite(local) || new Date(local).toISOString().slice(0, 19) !== value.slice(0, 19)) fail('INVALID_DATE', 'observedAt 的日历时间无效。');
    return local - 8 * 3600000;
  }
  async function manualItem(input, index, batchFoundBy, observedAt) {
    const field = (name, read) => located(index, name, read), stop = (code, name, message) => fail(code, `第 ${index + 1} 条（items[${index}]）的 ${name}：${message}`);
    if (!object(input)) fail('INVALID_BATCH', `第 ${index + 1} 条（items[${index}]）必须是素材对象。`);
    const unknown = Object.keys(input).find((name) => !MANUAL_ITEM_FIELDS.includes(name));
    if (unknown !== undefined) stop('INVALID_BATCH', JSON.stringify(unknown.slice(0, 40)), `不是认识的字段。可用字段：${MANUAL_ITEM_FIELDS.join('、')}。`);
    const post = await field('url', () => canonicalizeResearchUrl(input.url, input.platform));
    if (input.productionStatus === 'ready') stop('READY_NOT_ALLOWED', 'productionStatus', '调研入库不能证明成片 ready；须走独立的实际片库验收。');
    const productionStatus = await field('productionStatus', () => enumeration(input.productionStatus, MANUAL_STAGES, 'productionStatus', 'candidate'));
    const rejectReason = await field('rejectReason', () => text(input.rejectReason, 300, 'rejectReason'));
    if (productionStatus === 'rejected' && !rejectReason) stop('INVALID_BATCH', 'rejectReason', '标成不采用（rejected）必须写原因。');
    if (productionStatus !== 'rejected' && rejectReason) stop('INVALID_BATCH', 'rejectReason', '只在 productionStatus 为 rejected 时填写。');
    const evidence = await field('evidence', () => enumeration(input.evidence, EVIDENCE, 'evidence', 'link-only'));
    const paths = await field('evidencePaths', () => evidencePaths(input.evidencePaths));
    const evidenceNote = await field('evidenceNote', () => text(input.evidenceNote, 300, 'evidenceNote'));
    if (EVIDENCE.indexOf(evidence) >= 2 && paths.length === 0 && !evidenceNote) stop('INVALID_EVIDENCE', 'evidence', '看过画面的等级需要本地证据文件（evidencePaths），或者用 evidenceNote 写一句当时是怎么看的。');
    const duration = input.durationSeconds ?? null;
    if (duration !== null && (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0 || duration > 86400)) stop('INVALID_BATCH', 'durationSeconds', '时长是 0–86400 之间的秒数，可以带小数；不知道就不填。');
    const numbers = {};
    if (input.metrics !== undefined && input.metrics !== null) {
      if (!object(input.metrics)) stop('INVALID_BATCH', 'metrics', '必须是对象。');
      for (const [name, amount] of Object.entries(input.metrics)) {
        if (!RESEARCH_METRICS.includes(name)) stop('INVALID_BATCH', 'metrics', `只接受 ${RESEARCH_METRICS.join(' / ')}。`);
        if (!Number.isSafeInteger(amount) || amount < 0) stop('INVALID_BATCH', `metrics.${name}`, '只接受非负整数（78.5 万写 785000）。');
        numbers[name] = amount;
      }
    }
    if (input.tags !== undefined && (!Array.isArray(input.tags) || input.tags.length > 12)) stop('INVALID_BATCH', 'tags', '是最多 12 个标签的列表。');
    const tags = await field('tags', () => [...new Set((input.tags ?? []).map((entry) => text(entry, 24, 'tags', null)?.replace(/^#+/, '').trim()))]);
    if (tags.some((entry) => !entry)) stop('INVALID_BATCH', 'tags', '标签不能是空的。');
    if (input.relatedUrls !== undefined && (!Array.isArray(input.relatedUrls) || input.relatedUrls.length > 4)) stop('INVALID_BATCH', 'relatedUrls', '是最多 4 个链接的列表。');
    const related = [];
    for (const [position, link] of (input.relatedUrls ?? []).entries()) {
      const other = await field(`relatedUrls[${position}]`, () => canonicalizeResearchUrl(link));
      if (other.key === post.key) stop('INVALID_BATCH', `relatedUrls[${position}]`, '和这一条自己的 url 是同一个素材。');
      if (!related.includes(other.url)) related.push(other.url);
    }
    const title = await field('title', () => text(input.title, 500, 'title')), summary = await field('summary', () => text(input.summary, 2400, 'summary'));
    const foundBy = await field('foundBy', () => text(input.foundBy, 120, 'foundBy')) || batchFoundBy;
    if (!foundBy) stop('INVALID_BATCH', 'foundBy', '要写明是哪次调研找到的（可以只在批次顶层写一次）。');
    return { key: post.key, platform: post.platform, postId: post.id, handle: post.handle ?? null, url: post.url, title,
      publishedAt: await field('publishedAt', () => date(input.publishedAt, 'publishedAt', Date.parse(observedAt) + 300000, true)),
      mediaType: await field('mediaType', () => enumeration(input.mediaType, ['video', 'image', 'unknown'], 'mediaType', 'unknown')), evidence, evidencePaths: paths, summary,
      adaptation: await field('adaptation', () => adaptation(input.adaptation)), productionStatus,
      stageProvided: own(input, 'productionStatus'), adaptationProvided: own(input, 'adaptation'), scoreProvided: own(input, 'score'), textProvided: Boolean(title || summary),
      score: await field('score', () => score(input.score)), metrics: {},
      research: { author: await field('author', () => text(input.author, 80, 'author')), durationSeconds: duration, metrics: numbers, tags, tagsProvided: own(input, 'tags'),
        licence: await field('licence', () => text(input.licence, 300, 'licence')), foundBy, evidenceNote, rejectReason, relatedUrls: related, relatedProvided: own(input, 'relatedUrls') } };
  }
  async function normalizeManualBatch(raw, at) {
    const unknown = Object.keys(raw).find((name) => !MANUAL_BATCH_FIELDS.includes(name));
    if (unknown !== undefined) fail('INVALID_BATCH', `批次顶层有不认识的字段 ${JSON.stringify(unknown.slice(0, 40))}。可用字段：${MANUAL_BATCH_FIELDS.join('、')}。`);
    if (!Array.isArray(raw.items) || raw.items.length < 1 || raw.items.length > 200) fail('INVALID_BATCH', '手动调研批次的 items 需要 1–200 条素材。');
    const observedAt = date(manualTime(raw.observedAt), 'observedAt', Date.parse(at) + 300000), foundBy = text(raw.foundBy, 120, 'foundBy');
    text(raw.note, 2000, 'note');
    const items = [];
    for (const [index, input] of raw.items.entries()) items.push(await manualItem(input, index, foundBy, observedAt));
    return { kind: 'manual-research', observedAt, foundBy, items };
  }
  function mergeResearch(previous, incoming, stage) {
    const result = previous ? clone(previous) : { author: '', durationSeconds: null, metrics: {}, tags: [], licence: '', foundBy: [], evidenceNote: '', rejectReason: '', relatedUrls: [] };
    for (const name of ['author', 'licence', 'evidenceNote']) if (incoming[name]) result[name] = incoming[name];
    if (incoming.durationSeconds !== null) result.durationSeconds = incoming.durationSeconds;
    result.metrics = { ...result.metrics, ...incoming.metrics };
    if (incoming.tagsProvided) result.tags = incoming.tags;
    if (incoming.relatedProvided) result.relatedUrls = incoming.relatedUrls;
    result.foundBy = [...new Set([...result.foundBy, incoming.foundBy])].slice(-8);
    result.rejectReason = stage === 'rejected' ? incoming.rejectReason || result.rejectReason : '';
    return result;
  }
  /** A post first saved by hand belongs to its account's record once that
   * account is monitored: one post, one record. */
  function adopt(state, id, source, url) {
    const key = `x:${id}`, record = state.manual[key];
    if (!record || state.items[id]) return;
    const { platform, ...rest } = record;
    state.items[id] = { ...rest, id, sourceId: source.id, url }; delete state.manual[key];
  }
  function stamp(item, previous, at, observedAt) {
    const hash = digest(content(item)), oldHash = previous ? digest(content(previous)) : null;
    item.contentHash = hash;
    if (hash === oldHash) { item.changes = previous.changes; return 'unchanged'; }
    const changedFields = Object.keys(content(item)).filter((name) => !previous || JSON.stringify(content(item)[name]) !== JSON.stringify(content(previous)[name]));
    item.updatedAt = at; item.changes = [...(previous?.changes ?? []), { at, observedAt, previousHash: oldHash, hash, fields: changedFields }].slice(-24);
    return previous ? 'updated' : 'new';
  }
  async function ingestManual(raw) {
    return locked(async () => {
      const { config, state, at } = await load();
      const batch = await normalizeManualBatch(raw, at), batchHash = digest(batch);
      if (state.manualHistory.some((entry) => entry.batchHash === batchHash)) {
        const exported = await exportPublic(config, state, at);
        return { ok: exported.exportWritten, committed: false, kind: 'manual-research', duplicate: true, batchHash, revision: state.revision, newCount: 0, updatedCount: 0, ...exported };
      }
      const touched = new Map();
      for (const [index, incoming] of batch.items.entries()) {
        const { key, platform, postId, handle, research, ...core } = incoming;
        const conflict = (message) => fail('IDENTITY_CONFLICT', `第 ${index + 1} 条（items[${index}]）的 url：${message}`);
        // A post by a monitored account is the same record the collector keeps.
        const source = platform === 'x' ? config.sources.find((entry) => entry.handle === handle) : null;
        if (platform === 'x' && !source && state.items[postId]) conflict('这个帖子 ID 已经记在监控账号名下，作者和链接里写的不一致。');
        if (source && state.manual[key]?.url === incoming.url) adopt(state, postId, source, incoming.url);
        const store = source ? state.items : state.manual, id = source ? postId : key, sourceId = source ? source.id : MANUAL, previous = store[id];
        if ((previous && previous.url !== incoming.url) || (source && state.manual[key])) conflict('同一个 ID 已经按另一个作者或链接入库。');
        if (!touched.has(key)) touched.set(key, { store, id, platform, monitored: Boolean(source), previous: previous ? clone(previous) : null });
        const merged = merge(previous, { ...core, id }, { sourceId, observedAt: batch.observedAt }, at, true);
        if (!source) merged.platform = platform;
        merged.research = mergeResearch(previous?.research, research, merged.productionStatus);
        store[id] = merged;
      }
      if (Object.keys(state.items).length + Object.keys(state.manual).length > 10000) fail('CATALOGUE_FULL', '本地创意目录超过 10000 条，需先人工归档。');
      const counts = { new: 0, updated: 0, unchanged: 0 }, platforms = {};
      for (const entry of touched.values()) {
        counts[stamp(entry.store[entry.id], entry.previous, at, batch.observedAt)] += 1;
        platforms[entry.platform] = (platforms[entry.platform] ?? 0) + 1;
      }
      state.manualHistory = [...state.manualHistory, { observedAt: batch.observedAt, appliedAt: at, batchHash, foundBy: batch.foundBy, itemCount: touched.size,
        newCount: counts.new, updatedCount: counts.updated, unchangedCount: counts.unchanged, kind: 'manual-research' }].slice(-80);
      state.updatedAt = at; state.revision += 1;
      projectCreativeWatch(config, state, at);
      await atomic(`${DIRECTORY}/state.json`, state);
      const exported = await exportPublic(config, state, at);
      return { ok: exported.exportWritten, committed: true, kind: 'manual-research', duplicate: false, batchHash, revision: state.revision,
        newCount: counts.new, updatedCount: counts.updated, unchangedCount: counts.unchanged, duplicateItemCount: batch.items.length - touched.size, platforms,
        mergedIntoMonitoredCount: [...touched.values()].filter((entry) => entry.monitored).length,
        manualItems: Object.keys(state.manual).length, totalItems: Object.keys(state.items).length + Object.keys(state.manual).length, ...exported };
    });
  }
  async function exportPublic(config, state, at) {
    const projection = projectCreativeWatch(config, state, at);
    try { await atomic(PUBLIC_FILE, projection); return { exportWritten: true }; }
    catch { return { exportWritten: false, errorCode: 'PUBLIC_EXPORT_FAILED', recovery: '修复公共目录后运行 report；已提交的私有历史仍保留。' }; }
  }

  async function ingest(raw, { editorialUpdate = false, editorialOnly = false } = {}) {
    if (object(raw) && raw.kind === 'manual-research') return ingestManual(raw);
    return locked(async () => {
      const { config, state, at } = await load();
      const source = config.sources.find((entry) => entry.id === raw?.sourceId);
      if (!source) fail('UNKNOWN_SOURCE', '批次账号不在本地配置中。');
      const batch = await normalizeBatch(raw, source, at), editorial = editorialUpdate || editorialOnly;
      const batchHash = digest({ ...batch, editorialUpdate: editorial, editorialOnly });
      const current = state.sources[source.id] ?? emptySource(source.id);
      const history = editorialOnly ? state.editorialHistory : current.checkHistory;
      const duplicate = history.some((entry) => entry.batchHash === batchHash);
      if (duplicate) {
        const exported = await exportPublic(config, state, at);
        return { ok: exported.exportWritten, committed: false, kind: editorialOnly ? 'editorial' : 'scan', duplicate: true, batchHash, sourceId: source.id, revision: state.revision, newCount: 0, updatedCount: 0, ...exported };
      }
      let newCount = 0, updatedCount = 0, unchangedCount = 0;
      const successful = ['ok', 'degraded'].includes(batch.fetchStatus) && batch.coverage !== 'unavailable';
      const accepted = editorialOnly || successful;
      const initial = new Map();
      if (accepted) for (const incoming of batch.items) {
        adopt(state, incoming.id, source, incoming.url);
        if (!initial.has(incoming.id)) initial.set(incoming.id, state.items[incoming.id] ? clone(state.items[incoming.id]) : null);
        state.items[incoming.id] = merge(state.items[incoming.id], incoming, batch, at, editorial);
      }
      if (Object.keys(state.items).length + Object.keys(state.manual).length > 10000) fail('CATALOGUE_FULL', '本地创意目录超过 10000 条，需先人工归档。');
      for (const [id, previous] of initial) {
        const change = stamp(state.items[id], previous, at, batch.observedAt);
        if (change === 'new') newCount += 1; else if (change === 'updated') updatedCount += 1; else unchangedCount += 1;
      }
      const outcome = !successful ? 'unavailable' : newCount ? 'new-items' : updatedCount ? 'updated-items' : batch.coverage === 'complete' ? 'no-change-complete' : 'partial-no-change';
      const outOfOrder = Boolean(current.lastAttemptAt && batch.observedAt < current.lastAttemptAt);
      const entry = { observedAt: batch.observedAt, appliedAt: at, batchHash, fetchStatus: batch.fetchStatus, coverage: batch.coverage, newCount, updatedCount, unchangedCount, outcome, outOfOrder };
      if (editorialOnly) state.editorialHistory = [...state.editorialHistory, { ...entry, sourceId: source.id, kind: 'editorial' }].slice(-80);
      else {
        if (!outOfOrder) Object.assign(current, { lastAttemptAt: batch.observedAt, coverage: batch.coverage, fetchStatus: batch.fetchStatus, newCount, updatedCount, outcome });
        if (successful) {
          current.lastSuccessfulFetchAt = maxTime(current.lastSuccessfulFetchAt, batch.observedAt);
          if (batch.coverage === 'complete') current.lastCompleteScanAt = maxTime(current.lastCompleteScanAt, batch.observedAt);
          for (const id of initial.keys()) {
            if (!current.maxSeenStatusId || BigInt(id) > BigInt(current.maxSeenStatusId)) current.maxSeenStatusId = id;
            current.latestPublishedAt = maxTime(current.latestPublishedAt, state.items[id].publishedAt);
          }
        }
        current.checkHistory = [...current.checkHistory, entry].slice(-80); state.sources[source.id] = current;
      }
      state.updatedAt = at; state.revision += 1;
      // Build/validate the narrow projection before committing canonical state.
      projectCreativeWatch(config, state, at);
      await atomic(`${DIRECTORY}/state.json`, state);
      const exported = await exportPublic(config, state, at);
      return { ok: exported.exportWritten, committed: true, kind: editorialOnly ? 'editorial' : 'scan', duplicate: false,
        sourceId: source.id, batchHash, revision: state.revision, newCount, updatedCount, unchangedCount,
        duplicateItemCount: batch.items.length - new Set(batch.items.map((item) => item.id)).size,
        ignoredItemCount: accepted ? 0 : batch.items.length, totalItems: Object.keys(state.items).length,
        fetchStatus: batch.fetchStatus, coverage: batch.coverage, outcome: editorialOnly ? 'editorial-update' : outcome, outOfOrder, ...exported };
    });
  }
  async function report() {
    return locked(async () => {
      const { config, state, at } = await load(), projection = projectCreativeWatch(config, state, at);
      const exported = await exportPublic(config, state, at);
      return { ok: exported.exportWritten, revision: state.revision, generatedAt: at, sources: projection.sources, summary: projection.summary, ...exported };
    });
  }
  return { ingest, report };
}

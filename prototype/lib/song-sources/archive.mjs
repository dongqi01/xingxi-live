import OpenCC from 'opencc-js';

const simplify = OpenCC.Converter({from: 'tw', to: 'cn'});
const clean = value => typeof value === 'string' ? value.trim() : '';
const key = value => simplify(clean(value).normalize('NFKC')).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const MAX_BYTES = 100 * 1024 * 1024;
const MAX_ITEMS = 8;
const priority = {mp3: 0, flac: 1, wav: 2};
const blockedKeys = ['private', 'restricted', 'access-restricted', 'access-restricted-item', 'is_dark', 'is_restricted', 'nodownload', 'no_download'];

function cancelled(signal) {
  if (signal?.aborted) throw Object.assign(new Error('Archive search cancelled.'), {name: 'AbortError', reason: 'source_cancelled'});
}

function enabled(value) {
  if (Array.isArray(value)) return value.some(enabled);
  if (typeof value === 'string') return !['', '0', 'false', 'no', 'off', 'null'].includes(value.trim().toLowerCase());
  return Boolean(value);
}

function restricted(value) {
  return value && blockedKeys.some(field => enabled(value[field]));
}

function textList(value) {
  return (Array.isArray(value) ? value : [value]).filter(item => typeof item === 'string').map(clean).filter(Boolean).join(' / ');
}

function leafFile(value) {
  if (typeof value !== 'string' || !value || value !== value.trim() || value.length > 250) return false;
  if (/[\\/:\x00-\x1f\x7f]/u.test(value) || /%(?:2f|5c|00|2e)/iu.test(value) || value.startsWith('.')) return false;
  return /\.(?:mp3|flac|wav)$/iu.test(value);
}

/** Only public Archive item pages; metadata never supplies a fetch host. */
export function archiveSongPage(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !['archive.org', 'www.archive.org'].includes(url.hostname)) return null;
  const match = url.pathname.match(/^\/details\/([A-Za-z0-9][A-Za-z0-9._-]{0,199})(?:\/([^/]+))?\/?$/u);
  if (!match || ['.', '..'].includes(match[1])) return null;
  if (match[2]) {
    let filename;
    try { filename = decodeURIComponent(match[2]); } catch { return null; }
    if (!leafFile(filename)) return null;
  }
  return {provider: 'archive', id: match[1], url: `https://archive.org/details/${match[1]}`};
}

function durationSeconds(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value !== 'string') return NaN;
  const text = value.trim();
  if (/^\d+(?:\.\d+)?$/u.test(text)) return Number(text);
  if (!/^\d+(?::\d{1,2}){1,2}(?:\.\d+)?$/u.test(text)) return NaN;
  const parts = text.split(':').map(Number);
  if (parts.at(-1) >= 60 || parts.length === 3 && parts[1] >= 60) return NaN;
  return parts.reduce((seconds, part) => seconds * 60 + part, 0);
}

function filenameTitle(filename) {
  return filename.replace(/\.(?:mp3|flac|wav)$/iu, '').replace(/^(?:\[\d{1,3}\]|\d{1,3}(?:[.)_-]|\s+))\s*/u, '').trim();
}

function requestedSong(query) {
  const [title, ...artists] = clean(query).split(/\s+[-—–]\s+/u);
  return {title, artist: artists.join(' - ')};
}

function exactSong(query, title, artist) {
  const requested = requestedSong(query);
  if (!key(requested.title) || key(requested.title) !== key(title)) return false;
  if (!requested.artist) return true;
  // A publisher account or an album title cannot override an explicit file artist.
  return artist.split(/\s*(?:\/|;|、|,|，|&|\bfeat\.?\b|\bft\.?\b)\s*/iu).some(value => key(value) === key(requested.artist)) || key(artist) === key(requested.artist);
}

async function readJson(response, maxBytes = 2 * 1024 * 1024) {
  if (Number(response.headers?.get?.('content-length')) > maxBytes) throw new Error('Archive metadata too large.');
  if (!response.body) {
    const value = await response.json();
    if (Buffer.byteLength(JSON.stringify(value)) > maxBytes) throw new Error('Archive metadata too large.');
    return value;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > maxBytes) throw new Error('Archive metadata too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function fetchJson(url, {fetchImpl, signal}) {
  cancelled(signal);
  try {
    const response = await fetchImpl(url, {
      method: 'GET', headers: {Accept: 'application/json'}, credentials: 'omit', redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)].filter(Boolean)),
    });
    cancelled(signal);
    if (!response.ok) return null;
    const value = await readJson(response);
    cancelled(signal);
    return value;
  } catch (error) {
    cancelled(signal);
    if (error?.name === 'AbortError' && error?.reason === 'source_cancelled') throw error;
    return null;
  }
}

function itemCandidates(query, itemId, data, matches) {
  if (!data || restricted(data) || restricted(data.metadata) || !Array.isArray(data.files)) return [];
  const meta = data.metadata || {};
  if (meta.identifier && meta.identifier !== itemId) return [];
  const candidates = new Map();
  for (const file of data.files) {
    if (!file || restricted(file) || !leafFile(file.name)) continue;
    if (['link', 'symlink', 'is_link', 'is_symlink', 'linkname', 'symlink_target', 'target', 'url', 'href'].some(field => enabled(file[field])) || /(?:symbolic\s+)?link/iu.test(`${clean(file.type)} ${clean(file.format)}`)) continue;
    if (file.original && !leafFile(file.original)) continue;
    const duration = durationSeconds(file.length);
    const byteSize = typeof file.size === 'number' ? file.size : /^\d+$/u.test(clean(file.size)) ? Number(file.size) : NaN;
    if (!Number.isFinite(duration) || duration < 60 || duration > 900 || !Number.isSafeInteger(byteSize) || byteSize <= 0 || byteSize > MAX_BYTES) continue;
    const title = textList(file.title) || filenameTitle(file.name);
    const artist = textList(file.artist) || textList(file.creator) || textList(meta.creator);
    if (!exactSong(query, title, artist) || matches && !matches(query, title, artist)) continue;
    const filename = file.name;
    const candidate = {
      provider: 'archive', id: `${itemId}/${filename}`, itemId, filename, format: filename.split('.').at(-1).toLowerCase(),
      url: `https://archive.org/details/${itemId}/${encodeURIComponent(filename)}`,
      title, artist, duration, byteSize,
      audioUrl: `https://archive.org/download/${itemId}/${encodeURIComponent(filename)}`,
      album: textList(file.album) || textList(meta.title),
      license: textList(file.licenseurl) || textList(meta.licenseurl),
    };
    if (/^[a-f\d]{40}$/iu.test(clean(file.sha1))) candidate.sha1 = file.sha1.toLowerCase();
    if (/^[a-f\d]{32}$/iu.test(clean(file.md5))) candidate.md5 = file.md5.toLowerCase();
    const source = (file.original || filename).replace(/\.(?:mp3|flac|wav)$/iu, '');
    const dedupe = `${key(source)}\0${key(title)}\0${key(artist)}`;
    const previous = candidates.get(dedupe);
    if (!previous || priority[filename.split('.').at(-1).toLowerCase()] < priority[previous.id.split('.').at(-1).toLowerCase()]) candidates.set(dedupe, candidate);
  }
  return [...candidates.values()];
}

/** Discover exact public songs, never albums or bytes. Downloading remains the caller's job. */
export async function discoverArchiveSongs(query, {fetchImpl = fetch, signal, items = [], searchTerms = [], matches} = {}) {
  cancelled(signal);
  query = clean(query);
  if (!query || query.length > 160 || /[\x00-\x1f\x7f]|https?:\/\//iu.test(query)) return [];
  const pages = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    const page = archiveSongPage(typeof item === 'string' ? item : item?.url);
    if (page && pages.size < MAX_ITEMS) pages.set(page.id, page);
  }
  const visited = new Set();
  async function pageCandidates() {
    const candidates = [], pending = [...pages.values()].filter(page => !visited.has(page.id));
    // Bound both requests and response sizes; one inaccessible item does not hide others.
    for (let index = 0; index < pending.length; index += 4) {
      const batch = pending.slice(index, index + 4);
      const results = await Promise.all(batch.map(async page => {
        visited.add(page.id);
        const data = await fetchJson(`https://archive.org/metadata/${page.id}`, {fetchImpl, signal});
        return itemCandidates(query, page.id, data, matches);
      }));
      cancelled(signal);
      candidates.push(...results.flat());
    }
    return candidates;
  }
  const suppliedCandidates = await pageCandidates();
  cancelled(signal);
  if (suppliedCandidates.length) return suppliedCandidates;
  if (pages.size < MAX_ITEMS) {
    const termMap = new Map();
    // Artist collections often contain the exact track while title search mostly
    // finds unrelated items. Reserve the first six item slots for the artist,
    // then keep the remaining search for the song rather than a second artist.
    const titleTerm = requestedSong(query).title;
    const artistTerms = (Array.isArray(searchTerms) ? searchTerms : []).filter(term => key(term) !== key(titleTerm));
    for (const raw of [...artistTerms.slice(0, 1), titleTerm]) {
      const term = clean(raw), normalized = key(term);
      if (normalized && term.length <= 100 && !/[\x00-\x1f\x7f]|https?:\/\//iu.test(term) && !termMap.has(normalized)) termMap.set(normalized, term);
      if (termMap.size === 2) break;
    }
    const terms = [...termMap.values()];
    for (const term of terms) {
      const url = new URL('https://archive.org/advancedsearch.php');
      const literal = term.replace(/([+\-!(){}\[\]^"~*?:\\/&|])/gu, '\\$1');
      url.searchParams.set('q', `mediatype:audio AND ${literal}`);
      url.searchParams.set('fl[]', 'identifier');
      url.searchParams.set('rows', '6');
      url.searchParams.set('output', 'json');
      const result = await fetchJson(url.href, {fetchImpl, signal});
      for (const doc of Array.isArray(result?.response?.docs) ? result.response.docs.slice(0, 6) : []) {
        if (typeof doc?.identifier !== 'string') continue;
        const page = archiveSongPage(`https://archive.org/details/${doc.identifier}`);
        if (page && page.id === doc.identifier && pages.size < MAX_ITEMS) pages.set(page.id, page);
      }
    }
  }
  const candidates = await pageCandidates();
  cancelled(signal);
  return candidates;
}

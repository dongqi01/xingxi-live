import OpenCC from 'opencc-js';

const simplify = OpenCC.Converter({from: 'tw', to: 'cn'});
const ENDPOINT = 'https://c.y.qq.com/soso/fcgi-bin/client_search_cp';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_RESULTS = 20;
const text = value => typeof value === 'string' ? value.trim() : '';
const key = value => simplify(text(value).normalize('NFKC')).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const variants = /伴奏|纯音乐|純音樂|翻唱|弹唱|彈唱|串烧|串燒|剪辑|剪輯|铃声|鈴聲|教程|教学|教學|现场|現場|片段|试听|試聽|短版|爆改|加速|慢速|变速|變速|重混|电音|電音|dj|remix|cover|live|karaoke|instrumental|tutorial|reaction|preview|snippet/iu;

function cancelled(signal) {
  if (signal?.aborted) throw Object.assign(new Error('QQ Music search cancelled.'), {name: 'AbortError', reason: 'source_cancelled'});
}

function requestedSong(query) {
  // Preserve hyphenated English titles; Chinese title-artist shorthand is unambiguous here.
  const [title, ...artists] = query.split(/\s+[-—–]\s+|(?<=\p{Script=Han})[-—–](?=\p{Script=Han})/u);
  return {title, artist: artists.join(' - ')};
}

function publicText(value) {
  const result = text(value);
  return result.length <= 200 && !/[<>\x00-\x1f\x7f]/u.test(result) ? result : '';
}

async function readJson(response, signal) {
  if (!response.body) return null;
  if (Number(response.headers?.get?.('content-length')) > MAX_BYTES) {
    await response.body.cancel().catch(() => {});
    return null;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    cancelled(signal);
    length += chunk.byteLength;
    if (length > MAX_BYTES) throw new Error('QQ Music metadata too large.');
    chunks.push(chunk);
  }
  cancelled(signal);
  return JSON.parse(Buffer.concat(chunks, length).toString('utf8'));
}

/** Official anonymous catalogue search. Only explicit free-play AND free-download entries qualify. */
export async function discoverQqSongs(query, {fetchImpl = fetch, signal, matches} = {}) {
  cancelled(signal);
  const phrase = text(query);
  if (!phrase || Array.from(phrase).length > 128 || /[\x00-\x1f\x7f]/u.test(phrase)) return [];
  const requested = requestedSong(phrase);
  if (!key(requested.title)) return [];
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({format: 'json', w: phrase, p: '1', n: String(MAX_RESULTS)});
  let data;
  try {
    const response = await fetchImpl(url.href, {
      method: 'GET', headers: {Accept: 'application/json'}, credentials: 'omit', redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)].filter(Boolean)),
    });
    cancelled(signal);
    if (!response.ok) return [];
    data = await readJson(response, signal);
  } catch {
    cancelled(signal);
    return [];
  }
  cancelled(signal);
  if (data?.code !== 0 || !Array.isArray(data?.data?.song?.list)) return [];
  const candidates = [];
  const seen = new Set();
  for (const song of data.data.song.list.slice(0, MAX_RESULTS)) {
    if (!song || song.pay?.payplay !== 0 || song.pay?.paydownload !== 0) continue;
    const id = text(song.songmid);
    if (!/^[A-Za-z0-9]{14}$/u.test(id) || seen.has(id)) continue;
    const duration = song.interval;
    if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 60 || duration > 900) continue;
    const title = publicText(song.songname);
    const artists = Array.isArray(song.singer) ? song.singer.map(singer => publicText(singer?.name)).filter(Boolean) : [];
    if (!title || !artists.length || key(title) !== key(requested.title)) continue;
    const artist = artists.join(' / ');
    if (requested.artist && !artists.some(value => key(value) === key(requested.artist)) && key(artist) !== key(requested.artist)) continue;
    if (!variants.test(phrase) && variants.test([title, text(song.subtitle), text(song.subTitle)].join(' '))) continue;
    if (matches && !matches(phrase, title, artist)) continue;
    seen.add(id);
    candidates.push({provider: 'qqmusic', id, url: `https://y.qq.com/n/ryqq/songDetail/${id}`, title, artist, duration, official: true, catalogue: true});
  }
  return candidates;
}

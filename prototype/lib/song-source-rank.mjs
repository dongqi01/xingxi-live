import OpenCC from 'opencc-js';

// Pure, explainable ranking of search results for a viewer's free-text song request.
// Every candidate gets {accept, score, reasons}; nothing here touches the network.
const simplify = OpenCC.Converter({from: 'tw', to: 'cn'});
const fold = value => simplify(String(value ?? '').normalize('NFKC')).toLowerCase();
const key = value => fold(value).replace(/[^\p{L}\p{N}]/gu, '');

export const DURATION_LIMITS = Object.freeze({min: 90, max: 540, idealMin: 150, idealMax: 330});
// Measured on 2026-11-10: studio-quality audio first, then the official MV platforms.
export const PROVIDER_PRIOR = Object.freeze({netease: 3, youtube: 2, bilibili: 0, qqmusic: 3});

// Versions a viewer who only gave a name did not ask for. Each entry is [label, pattern].
const UNWANTED = [
  ['翻唱', /翻唱|\bcover(?:ed)?\b|ai\s*翻唱|\bai\s*cover\b/u],
  ['伴奏/纯音乐', /伴奏|纯音乐|无人声|\b(?:instrumental|karaoke|off[ -]?vocal)\b/u],
  ['DJ/混音', /(?<![a-z0-9])dj(?![a-z])|混音|重混|\bremix\b|\bmashup\b|\bnightcore\b/u],
  ['现场', /现场|演唱会|(?<![a-z])live(?![a-z])|\bconcert\b|音乐节/u],
  ['合集/串烧', /合集|合辑|串烧|连播|\bmedley\b|\bplaylist\b|歌单|盘点|精选集|全专辑|[二两三四五六七八九十0-9]+首/u],
  ['教学/乐评', /教学|教程|\btutorial\b|\breaction\b|乐评|解析|鼓谱|吉他谱|谱子|扒带/u],
  ['循环', /循环|一小时|1\s*hour|\bhours?\b|\bloop\b/u],
  ['改编', /钢琴版|吉他版|童声|女声版|男声版|儿童版|儿歌|广场舞|变调|升调|降调|加速|降速|慢速|慢放|\b(?:sped|slowed|reverb|8d|3d)\b|环绕|爆改|改编|重编/u],
  // 2026-11-20: 【声生不息3】汪苏泷/周深《爱的供养》, the live duet removed on 11-17, came back on 11-19: the show name was not caught.
  ['综艺舞台', /舞台|综艺|我是歌手|歌手\d{4}|好声音|当打歌手|蒙面|演绎|走心演唱|开口跪|开口瞬间|惊艳全场|reaction|声生不息|天赐的声音|时光音乐会|闪光的乐队|披荆斩棘|乘风破浪|跨年|晚会|春晚/u],
  ['试听/片段', /试听|片段|预告|铃声|\b(?:preview|snippet|ringtone)\b|抖音|dou\s*yin|\btiktok\b/u],
];
// Decoration around a real song title that does not change which song it is.
const DECOR = /(?:official|music\s*video|video|audio|lyrics?|mv|hd|uhd|hi[ -]?res|lossless|flac|[248]k|\d{2,4}\s*(?:p|fps)|官方|正式|完整版?|高清|超清|无损|无水印|纯享|修复版?|重制|重现|动态歌词|歌词版?|歌词|字幕|原声|原唱|原版|首发|母带|音质|音乐|录音棚|百万|豪装|珍藏|极致|爷青回|首播|专辑|单曲|主题曲|插曲|片尾曲|片头曲|歌曲|新歌|热门|推荐|经典|试听|在线)/gu;
const OFFICIAL_TITLE = [
  [/official|官方|provided to youtube|\btopic\b/u, 'official'],
  [/(?<![a-z])mv(?![a-z])|music\s*video|音乐录影|音乐视频/u, 'MV'],
  [/hi[ -]?res|无损|lossless|flac|母带/u, 'lossless'],
  [/纯享|原声|原唱|原版/u, 'original'],
  [/(?<![a-z])audio(?![a-z])/u, 'audio'],
];

/** Split what the viewer typed into required segments: 「晴天 周杰伦」「周杰伦的晴天」「晴天 - 周杰伦」. */
export function parseSongRequest(query) {
  const raw = String(query ?? '').normalize('NFKC').trim();
  const wished = new Set(UNWANTED.filter(([, pattern]) => pattern.test(fold(raw))).map(([label]) => label));
  const wishOnly = value => UNWANTED.some(([, pattern]) => pattern.test(fold(value))) && !key(fold(value).replace(new RegExp(UNWANTED.map(([, pattern]) => pattern.source).join('|'), 'gu'), ' '));
  // 2026-11-20 晚场: 「Dancing With Your Ghost」 was split into four words, so every recording "matched the singer too" and the
  // catalogue's performer was never used. A space splits 「晴天 周杰伦」; consecutive words of a Latin title stay together
  // (「Shape of You - Ed Sheeran」 → Shape of You / Ed Sheeran). The word-by-word reading stays as a fallback (「Ed Sheeran Shape of You」).
  const CJK = /[\u3400-\u9fff\uf900-\ufaff]/u;
  const segments = raw.split(/\s+[-—–]\s+|[,，、/|｜]+/u).flatMap(part => {
    const out = [];
    for (const token of part.split(/\s+/u).filter(Boolean)) {
      if (!CJK.test(token) && out.length && !CJK.test(out.at(-1))) out[out.length - 1] += ' ' + token;
      else out.push(token);
    }
    return out;
  }).map(value => value.trim()).filter(value => key(value) && !wishOnly(value));
  // 「周杰伦的晴天」: a Chinese 「的」 may join artist and title, or be part of the title.
  const alternatives = segments.map(segment => {
    const options = [[segment]];
    const words = !CJK.test(segment) ? segment.split(/\s+/u).filter(word => key(word) && !wishOnly(word)) : [];
    if (words.length > 1) { options.push(words); return options; }
    const at = segment.indexOf('的');
    if (at > 0 && at < segment.length - 1 && segment.length >= 3) options.push([segment.slice(0, at), segment.slice(at + 1)]);
    return options;
  });
  return {raw, segments, alternatives, wished};
}

function bracketNames(title) {
  return [...title.matchAll(/[《〈「『]([^》〉」』]+)[》〉」』]/gu)].map(match => match[1]);
}

/** Does this title name exactly the requested song (and not a longer one such as 后来的我们)? */
function titleNamesSong(segment, title, extras, wished = new Set()) {
  const wanted = key(segment);
  const tidy = value => {
    let text = fold(value).replace(DECOR, ' ');
    for (const [label, pattern] of UNWANTED) if (wished.has(label)) text = text.replace(new RegExp(pattern.source, 'gu'), ' ').replace(/版/gu, ' ');
    for (const extra of extras) if (key(extra)) text = text.split(fold(extra)).join(' ');
    return key(text.replace(/[a-z0-9]+/gu, ' '));
  };
  const quoted = bracketNames(title);
  if (quoted.length) return quoted.some(name => key(name) === wanted || tidy(name) === wanted) ? 'exact' : null;
  const pieces = fold(title).split(/[\s\-—–|｜_/／【】\[\]()（）]+/u).filter(piece => key(piece));
  for (const piece of [title, ...pieces]) {
    if (key(piece) === wanted || tidy(piece) === wanted) return 'exact';
  }
  return null;
}

function parseDuration(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const parts = String(value).split(':').map(Number);
  if (!parts.length || parts.some(part => !Number.isFinite(part))) return null;
  return parts.reduce((total, part) => total * 60 + part, 0);
}
export {parseDuration};

/**
 * candidate: {provider, title, uploader?, artist?, duration (s or "m:ss"), views?, fee?, verified?}
 * Returns {accept, score, reasons}; `reasons` explains every point added or removed.
 */
export function scoreSongCandidate(query, candidate, {artistHint = ''} = {}) {
  const request = parseSongRequest(query);
  const reasons = [];
  let score = 0, accept = true;
  const reject = reason => { accept = false; reasons.push('排除：' + reason); };
  const title = String(candidate?.title ?? ''), uploader = String(candidate?.uploader ?? ''), artist = String(candidate?.artist ?? '');
  const provider = candidate?.provider;
  const duration = parseDuration(candidate?.duration);
  if (!request.segments.length || !title) { return {accept: false, score: 0, reasons: ['排除：没有可比对的歌名']}; }

  if (duration === null || duration < DURATION_LIMITS.min || duration > DURATION_LIMITS.max) reject(`时长 ${duration ?? '未知'} 秒不在 ${DURATION_LIMITS.min}-${DURATION_LIMITS.max} 秒内`);
  else if (duration >= DURATION_LIMITS.idealMin && duration <= DURATION_LIMITS.idealMax) { score += 8; reasons.push('+8 时长在 2.5-5.5 分钟'); }
  else { score += 3; reasons.push('+3 时长在可接受范围'); }

  if (provider === 'netease' && ![0, 8].includes(Number(candidate.fee ?? 0))) reject('网易云 VIP/付费歌曲，只有试听片段');

  const haystack = key([title, uploader, artist].join(' '));
  const performers = [artist, uploader].filter(Boolean);
  // Pick the reading of the request (with or without splitting 「的」) that the candidate satisfies.
  let matched = null;
  for (let pick = 0; pick < 2 && !matched; pick++) {
    const parts = request.alternatives.flatMap(options => options[Math.min(pick, options.length - 1)]);
    const found = parts.map(part => {
      const exact = titleNamesSong(part, title, [...performers, ...parts.filter(other => other !== part)], request.wished);
      return {part, exact, anywhere: haystack.includes(key(part))};
    });
    if (found.every(item => item.anywhere) && found.some(item => item.exact)) matched = found;
  }
  if (!matched) {
    const anywhere = request.segments.every(segment => haystack.includes(key(segment)));
    reject(anywhere ? '标题里的歌名和请求不是同一首（可能是更长的另一首歌）' : '标题、歌手里找不到请求的歌名或歌手');
  } else {
    score += 30; reasons.push('+30 标题就是这首歌');
    // Only when the viewer named a singer: the word-by-word fallback of a Latin title is not a singer (2026-11-20).
    if (matched.length > 1 && request.segments.length > 1) { score += 6; reasons.push('+6 请求里的歌手也对上了'); }
  }

  const folded = fold([title, artist].join(' '));
  for (const [label, pattern] of UNWANTED) {
    if (request.wished.has(label)) continue;
    if (pattern.test(folded)) reject(`${label}版本`);
  }
  // 「晴天 (原唱 周杰伦)」 from an account that is not that artist is a cover.
  const credited = /原唱[:：\s]*([^\s)）\]】》]+)/u.exec(fold(title));
  if (credited && provider === 'netease' && !key(artist).includes(key(credited[1]))) reject('标注「原唱」但演唱者不是原唱歌手');
  if (/ktv|字幕伴唱|卡拉/u.test(folded) && !request.wished.has('伴奏/纯音乐')) { score -= 10; reasons.push('-10 KTV/卡拉OK 版'); }
  if (/重制|重现|修复/u.test(folded)) { score -= 2; reasons.push('-2 重制/修复版（画面修复，音频一般不变）'); }

  const seen = new Set();
  for (const [pattern, label] of OFFICIAL_TITLE) {
    if (label === 'original' && /舞台|综艺|卫视/u.test(folded)) continue;
    if (pattern.test(folded) && !seen.has(label)) { seen.add(label); score += 6; reasons.push(`+6 标题含「${label}」`); }
  }
  if (provider === 'netease') { score += 8; reasons.push('+8 网易云收录条目（有歌手信息）'); }
  if (candidate?.verified || /official|官方|\btopic\b|vevo/u.test(fold(uploader))) { score += 8; reasons.push('+8 官方/认证频道'); }
  else if (request.segments.slice(1).some(segment => key(uploader).includes(key(segment)))) { score += 5; reasons.push('+5 上传者就是请求里的歌手'); }

  if (/卫视|芒果|优酷|youku|cctv|湖南|浙江|综艺|tv/u.test(fold(uploader))) { score -= 15; reasons.push('-15 电视台/综艺频道，多是节目现场版'); }
  if (key(artistHint) && request.segments.length === 1) {
    if (haystack.includes(key(artistHint))) { score += 15; reasons.push(`+15 是原唱歌手 ${artistHint}`); }
    else { score -= 8; reasons.push(`-8 看不出是原唱歌手 ${artistHint}`); }
  }
  const views = Number(candidate?.views);
  if (Number.isFinite(views) && views > 0) {
    const bonus = Math.round(Math.min(20, Math.max(0, (Math.log10(views + 1) - 3) * 5)));
    if (bonus) { score += bonus; reasons.push(`+${bonus} 播放量 ${views}`); }
  }
  const prior = PROVIDER_PRIOR[provider] ?? 0;
  if (prior) { score += prior; reasons.push(`+${prior} 来源 ${provider} 实测更稳`); }
  return {accept, score, reasons};
}

/** Accepted candidates first, best score first; the same page is kept once (highest score). */
export function rankSongCandidates(query, candidates, options = {}) {
  const best = new Map();
  for (const candidate of candidates) {
    const verdict = scoreSongCandidate(query, candidate, options);
    if (!verdict.accept) continue;
    const id = `${candidate.provider}:${candidate.id ?? candidate.url}`;
    const current = best.get(id);
    if (!current || verdict.score > current.score) best.set(id, {...candidate, ...verdict, ranked: true});
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

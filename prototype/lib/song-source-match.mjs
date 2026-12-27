import OpenCC from 'opencc-js';

const simplify = OpenCC.Converter({from: 'tw', to: 'cn'});
const normalize = value => simplify(value.normalize('NFKC')).toLowerCase().replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ').trim();
const words = value => value.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/gu, ' ');
const key = value => words(value).replace(/ /gu, '');
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const boundary = value => new RegExp(`(?<![\\p{L}\\p{N}])${escape(words(value)).replace(/ /gu, '\\s+')}(?![\\p{L}\\p{N}])`, 'u');

const variants = [
  ['instrumental', /纯?伴奏|纯音乐|无人声|无主唱|\b(?:instrumental|karaoke)\b|\boff[ -]?vocal\b/u],
  ['cover', /翻唱|\bcover(?:ed)?\b/u],
  ['acoustic', /弹唱|\bacoustic\b/u],
  ['dj', /(?<![a-z0-9])dj(?=$|[^\p{L}\p{N}]|\p{Script=Han})/u],
  ['remix', /混音|重混|\bremix\b/u],
  ['rework', /爆改|改编|重编/u],
  ['sped-up', /加速|快放|变速|\b(?:sped[ -]?up|speed[ -]?up|nightcore)\b/u],
  ['slowed', /慢速|降速|慢放|\bslow(?:ed)?\b/u],
  ['reverb', /混响|\breverb\b/u],
  ['live', /现场|演唱会|\b(?:live|concert)\b/u],
  ['mashup', /串烧|串联|\b(?:mash[ -]?up|medley)\b/u],
  ['clip', /剪辑|片段|试听|短版|铃声|\b(?:preview|snippet|ringtone)\b|\bshort\s+(?:version|edit)\b/u],
  ['tutorial', /教程|教学|\btutorial\b/u],
  ['reaction', /乐评|\breaction\b/u],
  ['rerecorded', /重制|重新录制|重唱|新版|\bre[ -]?recorded\b/u],
];
const variantTypes = text => new Set(variants.filter(([, pattern]) => pattern.test(text)).map(([type]) => type));
const suffix = /(?<![a-z0-9])(?:dj[\p{L}\p{N}._-]{0,24}|纯伴奏|伴奏|纯音乐|无人声|无主唱|翻唱|弹唱|爆改|改编|重编|混音|重混|加速|快放|变速|慢速|降速|慢放|混响|现场|演唱会|串烧|串联|剪辑|片段|试听|短版|铃声|教程|教学|乐评|重制|重新录制|重唱|新版|instrumental|karaoke|off[ -]?vocal|cover|acoustic|remix|sped[ -]?up|speed[ -]?up|nightcore|slowed|slow|reverb|live|concert|mash[ -]?up|medley|preview|snippet|ringtone|tutorial|reaction|re[ -]?recorded)(?:\s*(?:版|version|edit))?\s*$/u;

function versionWords(text, keepTypes = false) {
  for (const [type, pattern] of variants) text = text.replace(new RegExp(pattern.source, 'gu'), keepTypes ? ` ${type} ` : ' ');
  return words(text.replace(/(?:版|\bversion\b|\bedit\b)/gu, ' '));
}

function requestedVersion(text) {
  let base = text;
  const labels = [];
  for (let count = 0; count < 8; count++) {
    const bracket = /^(.*?)[(\[【]([^()[\]【】]+)[)\]】]\s*$/u.exec(base);
    if (bracket && words(bracket[1]) && variantTypes(bracket[2]).size) {
      labels.push(bracket[2]); base = bracket[1].trim(); continue;
    }
    const match = suffix.exec(base);
    if (!match || !words(base.slice(0, match.index))) break;
    labels.push(match[0]); base = base.slice(0, match.index).trim();
  }
  const textLabels = labels.join(' '), types = variantTypes(textLabels);
  // Named mixes remain specific: asking for DJ小帽版 does not allow DJ默涵版.
  const specificLabels = labels.filter(label => versionWords(label)).map(label => versionWords(label, true));
  return {base: words(base), types, specificLabels, labels};
}

function presentation(text) {
  // ASCII boundaries allow the common Chinese-title suffix “预谋MV” without
  // weakening the song-name boundary (后来 must never match 后来的我们).
  return text
    .replace(/(?<![a-z0-9])(?:official\s+(?:music\s+video|video|audio)|music\s+video|m\/?v|hd|uhd|[248]k|\d{3,4}p|lyric(?:s|\s+video)?)(?![a-z0-9])/gu, ' ')
    .replace(/(?:官方)?(?:音乐录像带|音乐视频|完整音乐|完整版|完整版本)|官方(?:正式)?(?:mv|音频|视频)|动态歌词|歌词(?:视频|版)|高清(?:版)?|超清(?:版)?/gu, ' ');
}

function sameArtist(actual, wanted) {
  if (key(actual) === key(wanted)) return true;
  return actual.split(/\s*(?:[\/&,，;；、]|\bfeat\.?\b|\bft\.?\b)\s*/u).some(part => key(part) === key(wanted));
}

function multipleSongs(source, wanted, performers) {
  // A single video page may contain several songs. Album attribution is not
  // a compilation claim, and performer separators must not become song joins.
  const phrase = value => new RegExp(`(?<![\\p{L}\\p{N}])${words(value).split(' ').map(escape).join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`, 'gu');
  const marker = '\u0001';
  let text = source
    .replace(/(?:专辑|album)\s*[:：]?\s*(?:《[^》]*》|「[^」]*」|"[^"]*"|'[^']*'|\[[^\]]*\])/gu, ' ')
    .replace(/(?:专辑|album)\s*[:：]\s*[^|,，;；()[\]【】]+/gu, ' ')
    .replace(/(?:《[^》]*》|「[^」]*」|"[^"]*"|'[^']*')\s*(?:专辑|album)/gu, ' ')
    .replace(phrase(wanted.title), marker)
    .replace(phrase(wanted.base), marker);
  if (!text.includes(marker)) return false;
  for (const performer of performers) if (words(performer)) text = text.replace(phrase(performer), ' ');
  if (/合集|合辑|连播|连续播放|连放|轮播|精选[集辑]|全专|整张专辑|多首|[二两三四五六七八九十百0-9]+首|\b(?:compilation|playlist|full\s+album|non[ -]?stop)\b/u.test(text)) return true;
  const quoted = [...text.matchAll(/《([^》]+)》/gu)].map(match => match[1]);
  if (quoted.some(value => value.includes(marker)) && quoted.some(value => !value.includes(marker) && words(value))) return true;

  const hasPerformer = performers.some(value => words(value));
  text = text.replace(/(?:无损|高品质|高音质|高保真)(?:音频|音质|版本)?|(?:原版|原声)音质|\b(?:lossless|hi[ -]?res|flac|hq)\b/gu, ' ');
  const parts = text.split(/([+/])/u);
  const punctuation = /^[^\p{L}\p{N}\u0001]*$/u;
  const credited = value => /^\s*(?:feat\.?|ft\.?|featuring|singer|artist|by|演唱|歌手|合唱)\s*[:：.\s]/u.test(value);
  for (let index = 1; index < parts.length; index += 2) {
    const left = parts[index - 1], right = parts[index + 1];
    // Without any artist evidence, bare "Song / Name" is ambiguous. Distinct
    // book-titled songs and explicit multi-song labels were already rejected.
    if (parts[index] === '/' && !hasPerformer) continue;
    const atLeft = left.lastIndexOf(marker), atRight = right.indexOf(marker);
    if (atLeft >= 0 && punctuation.test(left.slice(atLeft + marker.length)) && !credited(right) && (words(right) || right.includes(marker))) return true;
    if (atRight >= 0 && punctuation.test(right.slice(0, atRight)) && !credited(left) && (words(left) || left.includes(marker))) return true;
  }
  return false;
}

function requestedSong(query) {
  if (typeof query !== 'string' || query.length > 200) return null;
  const normalizedQuery = normalize(query);
  if (/\s+[-—–]\s*$/u.test(normalizedQuery)) return null;
  const parts = normalizedQuery.split(/\s+[-—–]\s+/u);
  if (parts.length > 2) return null;
  const version = requestedVersion(parts[0]), artist = parts[1] || '';
  if (!version.base || artist && !key(artist)) return null;
  return {...version, artist, title: parts[0]};
}

/** Track tags often omit the version which the full media title already
 * proved. An explicit tag version must still agree with the requested one.
 */
export function songSourceTrackMatches(query, track) {
  const wanted = requestedSong(query);
  if (!wanted || typeof track !== 'string' || track.length > 500) return false;
  const text = normalize(track), actual = requestedVersion(text);
  if (!actual.base || key(actual.base) !== key(wanted.base)) return false;
  return actual.types.size === 0 || songSourceMatches(wanted.title, text);
}

/** Match a song, its performer and only the version explicitly requested.
 * `artist` is trusted platform artist metadata, never a channel/uploader name.
 */
export function songSourceMatches(query, title, artist = '') {
  if (typeof title !== 'string' || typeof artist !== 'string' || title.length > 2000 || artist.length > 300) return false;
  const wanted = requestedSong(query);
  if (!wanted) return false;
  const requestedArtist = wanted.artist, actualArtist = normalize(artist);
  if (requestedArtist && actualArtist && !sameArtist(actualArtist, requestedArtist)) return false;

  const creditArtists = [];
  const source = presentation(normalize(title)).replace(/(?:原唱|original\s+artist|originally\s+by)\s*[:：]?\s*([^|()[\]【】《》;；,，]+)/gu, (_credit, name) => {
    creditArtists.push(name.trim()); return ' ';
  });
  let text = words(source);
  const songPattern = boundary(wanted.base);
  let match = songPattern.exec(text);
  if (!match) {
    // A recognized trailing version may touch a Chinese title, just like MV.
    // Separate only complete suffix labels, never an arbitrary longer title.
    const versioned = requestedVersion(text);
    if (versioned.types.size) {
      text = words(versioned.base + ' ' + versioned.labels.join(' '));
      match = songPattern.exec(text);
    }
  }
  if (!match) return false;
  // Original-performer credits are not evidence that a cover's performer is
  // the requested artist. Explicit metadata also overrides promotional text.
  if (requestedArtist && !actualArtist && !boundary(requestedArtist).test(text)) return false;
  if (multipleSongs(source, wanted, [actualArtist, requestedArtist])) return false;

  let remainder = text.slice(0, match.index) + ' ' + text.slice(match.index + match[0].length);
  for (const performer of [actualArtist, requestedArtist]) if (words(performer)) remainder = remainder.replace(boundary(performer), ' ');
  const actualTypes = variantTypes(remainder);
  if (creditArtists.some(original => !(actualArtist ? sameArtist(actualArtist, original) : boundary(original).test(text)))) actualTypes.add('cover');
  if (wanted.types.size !== actualTypes.size || [...wanted.types].some(type => !actualTypes.has(type))) return false;
  const versionText = versionWords(remainder, true);
  return wanted.specificLabels.every(label => boundary(label).test(versionText));
}

// Spoken text and restrained prosody for the local Edge neural voice bridge.
// These are rate/pitch presets, not model-supported emotional SSML styles.
import { pinyin } from 'pinyin-pro';
import {normalizeSpokenText} from '../public/spoken-text.js';
import {VOICE_CATALOG,DEFAULT_VOICE,DOUBAO_VOICE,DEEPSEEK_FALLBACK_VOICE,getVoice,isDoubaoVoice,isDeepseekVoice} from '../public/voice-catalog.js';
export {normalizeSpokenText,numberToChinese} from '../public/spoken-text.js';
export { sampleMouthCue } from '../public/viseme-sampler.js';
export {DEFAULT_VOICE,DOUBAO_VOICE,DEEPSEEK_FALLBACK_VOICE};
export const SPEECH_VERSION = 5;
export const SPEECH_STYLES = Object.freeze({
  // 2026-11-05：傲娇腹黑基调，语速再上一档；loudness 单独控制音量（whisper 压到最低）。
  gentle: Object.freeze({ rate: 6, loudness: 0, pitch: 0 }),
  lively: Object.freeze({ rate: 12, loudness: 4, pitch: 0 }),
  serious: Object.freeze({ rate: 3, loudness: 0, pitch: 0 }),
  shy: Object.freeze({ rate: -8, loudness: -8, pitch: 0 }),
  // V27: the inner aside said under her breath after the reply; never chosen by the model.
  whisper: Object.freeze({ rate: 10, loudness: -22, pitch: 0 }),
  // V32: keeping a sad or worn-out viewer company; slower and softer than gentle, never smug.
  warm: Object.freeze({ rate: -4, loudness: -3, pitch: 0 }),
  // V32 换腔挑战 (public/voice-bit.js): voices a viewer asks for, never chosen by the model.
  anchor: Object.freeze({ rate: 0, loudness: 2, pitch: 0 }),
  boss: Object.freeze({ rate: -10, loudness: 0, pitch: 0 }),
  cutesy: Object.freeze({ rate: 2, loudness: 0, pitch: 0 }),
  hawker: Object.freeze({ rate: 18, loudness: 8, pitch: 0 }),
  commentator: Object.freeze({ rate: 16, loudness: 6, pitch: 0 }),
  bedtime: Object.freeze({ rate: -14, loudness: -10, pitch: 0 }),
  // 房东催租严厉人设声线：语速略沉稳、音量饱满压场，不给模型自由调用。
  strict: Object.freeze({ rate: -2, loudness: 6, pitch: 0 }),
  // V27: the fixed line for a viewer in crisis; slow and sincere, never chosen by the model.
  care: Object.freeze({ rate: -12, loudness: -4, pitch: 0 }),
  // 2026-11-19 才艺短片配音（tools/stage-clips/dub.mjs）：一句台词一种情绪，演出来而不是念出来。只由台词文件指定，
  // 模型选不到（lib/engine.mjs 的 VOICE_STYLES 只放日常五种）。前六种给阿鲸，sly / smug 给搭档橘姐。
  teasing: Object.freeze({ rate: 8, loudness: 4, pitch: 0 }),
  grumble: Object.freeze({ rate: -2, loudness: -6, pitch: 0 }),
  firm: Object.freeze({ rate: 0, loudness: 8, pitch: 0 }),
  hopeful: Object.freeze({ rate: 6, loudness: 4, pitch: 0 }),
  indignant: Object.freeze({ rate: 16, loudness: 14, pitch: 0 }),
  excited: Object.freeze({ rate: 12, loudness: 12, pitch: 0 }),
  pouty: Object.freeze({ rate: 2, loudness: 2, pitch: 0 }),
  sheepish: Object.freeze({ rate: -8, loudness: -8, pitch: 0 }),
  sly: Object.freeze({ rate: -4, loudness: 0, pitch: 0 }),
  smug: Object.freeze({ rate: -8, loudness: 4, pitch: 0 }),
});
const VOICES = new Set(VOICE_CATALOG.map(voice=>voice.id));
export const VOICE_PROFILES = Object.freeze(['ajing-soft-v1', 'ajing-talk-v2', 'ajing-natural-v3', 'clean']);
function boundedSetting(value, fallback, min, max, suffix, label) {
  if (value === undefined || value === null) return fallback;
  const source = typeof value === 'number' ? String(value) : String(value).trim();
  const pattern = suffix === '%' ? /^[+-]?\d{1,2}%?$/ : /^[+-]?\d{1,2}(?:Hz)?$/;
  if (!pattern.test(source)) throw new RangeError(`${label}格式不正确`);
  const result = Number(source.replace(suffix, ''));
  if (!Number.isInteger(result) || result < min || result > max) throw new RangeError(`${label}超出范围`);
  return result;
}

export function planSpeech(text, options = {}) {
  const style = options.style ?? options.voiceStyle ?? 'gentle';
  const preset = SPEECH_STYLES[style];
  if (!Object.hasOwn(SPEECH_STYLES, style)) throw new RangeError('不支持的朗读风格');
  const voice = options.voice ?? DEFAULT_VOICE;
  if (!VOICES.has(voice)) throw new RangeError('不支持的音色');
  const doubao=isDoubaoVoice(voice),deepseek=isDeepseekVoice(voice),definition=getVoice(voice);
  const profile = options.profile ?? definition.profile;
  if (!VOICE_PROFILES.includes(profile)) throw new RangeError('不支持的声音处理');
  if ((doubao||deepseek) && profile !== 'clean') throw new RangeError(doubao?'豆包角色音色保留原声':'DeepSeek 音色保留原声');
  if ((doubao||deepseek) && options.pitch != null && Number(String(options.pitch).replace('Hz','')) !== 0) throw new RangeError(doubao?'豆包角色音色使用原始音高':'DeepSeek 音色使用原始音高');
  if (['ajing-talk-v2','ajing-natural-v3'].includes(profile) && options.pitch != null && Number(String(options.pitch).replace('Hz','')) !== 0) throw new RangeError('分句演绎使用原始音高，请将音高设为0');
  return {
    spokenText: normalizeSpokenText(text), voice, style,
    provider: definition.provider,...(doubao?{resourceId:definition.resourceId}:{}), profile, processingVersion: profile === 'ajing-natural-v3' ? 4 : profile === 'ajing-talk-v2' ? 3 : profile === 'ajing-soft-v1' ? 2 : 0,
    rate: boundedSetting(options.rate, preset.rate, -20, 20, '%', '语速'),
    loudness: boundedSetting(options.loudness, preset.loudness ?? 0, -50, 50, '%', '音量'),
    pitch: boundedSetting(options.pitch, preset.pitch, -12, 12, 'Hz', '音高'),
    version: SPEECH_VERSION,
  };
}

// Pinyin estimates articulation within a real WordBoundary interval. These are
// NOT phoneme timestamps or forced alignment. Only the server needs the dictionary.
// Audio cache version stays unchanged: cached word timestamps are replanned on read.
export const MOUTH_CUE_VERSION = 3;
const POSE_KEYS = ['open', 'round', 'smile', 'closure'];
const CLOSED = Object.freeze({ open: 0, round: 0, smile: 0, closure: 1 });
const VOWELS = Object.freeze({
  a: Object.freeze({ open: 0.86, round: 0.04, smile: 0.12, closure: 0 }),
  o: Object.freeze({ open: 0.52, round: 0.9, smile: 0, closure: 0 }),
  u: Object.freeze({ open: 0.32, round: 1, smile: 0, closure: 0 }),
  v: Object.freeze({ open: 0.28, round: 0.95, smile: 0.16, closure: 0 }),
  i: Object.freeze({ open: 0.27, round: 0.02, smile: 0.88, closure: 0 }),
  e: Object.freeze({ open: 0.4, round: 0.08, smile: 0.57, closure: 0 }),
});
const NEUTRAL_VOWEL = Object.freeze({ open: 0.46, round: 0.12, smile: 0.2, closure: 0 });

const mixPose = (a, b, amount) => Object.fromEntries(POSE_KEYS.map(key => [key, a[key] + (b[key] - a[key]) * amount]));
const frame = (at, pose) => ({ ...pose, at });
const plainPinyin = value => String(value ?? '').toLowerCase().replace(/ü/g, 'v');
const vowelPose = vowel => VOWELS[plainPinyin(vowel)] ?? NEUTRAL_VOWEL;
const shapeOf = pose => pose.round > 0.55 ? 'round' : pose.smile > 0.5 ? 'wide' : 'open';

function onsetPose(initial, vowel) {
  if (/^[bpm]$/.test(initial)) return { open: 0, round: vowel.round * 0.2, smile: 0, closure: 1 };
  if (initial === 'f') return { open: 0.12, round: 0, smile: 0.12, closure: 0.58 };
  if (/^(j|q|x|z|c|s)$/.test(initial)) return { open: 0.12, round: vowel.round * 0.2, smile: 0.56, closure: 0.08 };
  if (/^(zh|ch|sh|r)$/.test(initial)) return { open: 0.18, round: 0.32, smile: 0.08, closure: 0.04 };
  return { ...vowel, open: vowel.open * 0.42, closure: 0.03 };
}

function tailPose(unit, body) {
  if (/^[aiouve]$/.test(unit.tail)) return vowelPose(unit.tail);
  if (/^[bpm]$/.test(unit.tail)) return { ...CLOSED };
  if (/^(n|ng)$/.test(unit.tail)) return { ...body, open: body.open * 0.6, closure: 0.04 };
  return { ...body, open: body.open * 0.8 };
}

// English names/acronyms use spelling-based vowel groups, not an English G2P
// claim. Other scripts receive a restrained neutral motion instead of failing.
function latinUnits(token) {
  const chunks = token.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g) ?? [token];
  return chunks.flatMap(chunk => {
    const lower = chunk.toLowerCase();
    const groups = [...lower.matchAll(/[aeiouy]+/g)];
    if (!groups.length) return [{ char: chunk, syllable: lower, initial: lower[0], body: '', head: '', tail: '', final: '', approximation: 'spelling' }];
    let previousEnd = 0;
    return groups.map((group, index) => {
      const end = group.index + group[0].length;
      const onset = lower.slice(previousEnd, group.index);
      const char = chunk.slice(previousEnd, index === groups.length - 1 ? chunk.length : end);
      previousEnd = end;
      const sound = /^(ee|ea)$/.test(group[0]) ? 'i' : group[0] === 'oo' ? 'u' : group[0][0] === 'y' ? 'i' : group[0][0];
      const tail = index === groups.length - 1 ? lower.slice(end) : '';
      return { char, syllable: char.toLowerCase(), initial: onset.at(-1) ?? '', body: sound, head: '',
        tail: /^(m|n|ng|p|b)$/.test(tail) ? tail : '', final: group[0], approximation: 'spelling' };
    });
  });
}

function syllables(text) {
  const tokens = String(text ?? '').slice(0, 500).match(/[\p{Script=Han}]+|[A-Za-z]+|[\p{L}\p{N}]/gu) ?? [];
  return tokens.flatMap(token => {
    if (/^[\p{Script=Han}]+$/u.test(token)) {
      return pinyin(token, { type: 'all', toneType: 'none', v: true }).map(part => ({
        char: part.origin, syllable: plainPinyin(part.pinyin), initial: plainPinyin(part.initial),
        final: plainPinyin(part.final), head: plainPinyin(part.finalHead),
        body: plainPinyin(part.finalBody), tail: plainPinyin(part.finalTail),
        approximation: part.isZh ? 'pinyin' : 'neutral',
      }));
    }
    if (/^[A-Za-z]+$/.test(token)) return latinUnits(token);
    return [{ char: token, syllable: '', initial: '', final: '', head: '', body: '', tail: '', approximation: 'neutral' }];
  });
}

export function mouthHint(text) {
  const first = syllables(text)[0];
  return first ? shapeOf(vowelPose(first.body)) : 'closed';
}

function makeCue(unit, start, end, wordIndex) {
  const body = vowelPose(unit.body);
  const head = unit.head ? vowelPose(unit.head) : body;
  const onset = onsetPose(unit.initial, head);
  const tail = tailPose(unit, body);
  return {
    version: MOUTH_CUE_VERSION, start, end, char: unit.char, wordIndex,
    syllable: unit.syllable, initial: unit.initial, final: unit.final,
    approximation: unit.approximation, shape: shapeOf(body), strength: body.open,
    keyframes: [frame(0, onset), frame(0.12, onset), frame(0.32, head),
      frame(0.55, body), frame(0.8, tail), frame(1, tail)],
  };
}

function number(value) {
  return (typeof value === 'number' || typeof value === 'string' && value.trim()) && Number.isFinite(Number(value)) ? Number(value) : NaN;
}

export function buildMouthCues(words = []) {
  if (!Array.isArray(words)) return [];
  const validWords = words.slice(0, 1000).flatMap((word, wordIndex) => {
    if (!word || typeof word.text !== 'string') return [];
    const start = number(word.start);
    const end = word.end == null ? start + number(word.duration) : number(word.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || !Number.isFinite(end - start)) return [];
    return [{ text: word.text, start, end, wordIndex }];
  }).sort((a, b) => a.start - b.start || a.end - b.end || a.wordIndex - b.wordIndex);
  const cues = [];
  let previousEnd = 0;
  for (const word of validWords) {
    // Clip malformed overlapping boundaries deterministically; never schedule
    // two mouths at once or manufacture negative/zero-duration syllables.
    const start = Math.max(word.start, previousEnd);
    if (word.end <= start) continue;
    const units = syllables(word.text);
    if (!units.length) continue;
    const step = (word.end - start) / units.length;
    units.forEach((unit, index) => {
      const cueStart = start + index * step;
      const cueEnd = index === units.length - 1 ? word.end : start + (index + 1) * step;
      if (cueEnd > cueStart) cues.push(makeCue(unit, cueStart, cueEnd, word.wordIndex));
    });
    previousEnd = word.end;
  }
  for (let index = 0; index < cues.length; index++) {
    const cue = cues[index], previous = cues[index - 1], next = cues[index + 1];
    const joinsPrevious = previous && Math.abs(previous.end - cue.start) < 0.0001;
    const joinsNext = next && Math.abs(cue.end - next.start) < 0.0001;
    if (!joinsPrevious) cue.keyframes[0] = frame(0, CLOSED);
    if (joinsNext) {
      const upcoming = next.keyframes[1];
      // Anticipate the next consonant while preserving explicit bilabial closure.
      const shared = upcoming.closure >= 0.85 ? upcoming : mixPose(cue.keyframes.at(-2), upcoming, 0.65);
      cue.keyframes[cue.keyframes.length - 1] = frame(1, shared);
      next.keyframes[0] = frame(0, shared);
    } else cue.keyframes[cue.keyframes.length - 1] = frame(1, CLOSED);
  }
  return cues;
}

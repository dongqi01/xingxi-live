import test from 'node:test';
import assert from 'node:assert/strict';
import { planSpeech, normalizeSpokenText, numberToChinese, buildMouthCues, sampleMouthCue, MOUTH_CUE_VERSION, mouthHint } from '../lib/speech-planner.mjs';
import { sampleMouthCue as browserSample } from '../public/viseme-sampler.js';

test('math, markdown and percentages become speakable Chinese without changing the answer', () => {
  assert.equal(normalizeSpokenText('## 答案\n**12 * 7 = 84**，正确率100%。🐳'), '答案，十二乘以七等于八十四，正确率百分之一百。');
  assert.equal(normalizeSpokenText('`-3.5 + 2 = -1.5`'), '负三点五加二等于负一点五');
  assert.equal(normalizeSpokenText('2*(3+4)=14'), '二乘以左括号三加四右括号等于十四');
  assert.equal(normalizeSpokenText('[看说明](https://example.com/doc)\n2026-11-01见。'), '看说明，二零二六年十一月一日见。');
  assert.equal(numberToChinese('10001'), '一万零一');
  assert.equal(numberToChinese('10010'), '一万零一十');
  assert.equal(numberToChinese('001'), '零零一');
  assert.equal(normalizeSpokenText('答案是 **84**。'), '答案是八十四。');
  assert.throws(() => normalizeSpokenText('🐳！'), RangeError);
});

test('presets are restrained and explicit settings override defaults', () => {
  const calm = planSpeech('慢慢说，我听着呢。');
  // 2026-11-05：语调转向傲娇腹黑，语速再上一档（gentle 6，lively 12），音量按风格区分。
  assert.deepEqual([calm.voice, calm.style, calm.rate, calm.pitch, calm.version], ['zh-CN-XiaoyiNeural', 'gentle', 6, 0, 5]);
  assert.equal(calm.profile,'ajing-talk-v2');assert.equal(calm.processingVersion,3);
  const lively = planSpeech('算对啦！', { style: 'lively' });
  assert.deepEqual([lively.rate, lively.pitch], [12, 0]);
  const aside = planSpeech('小声嘀咕', { style: 'whisper' });
  assert.ok(aside.loudness <= -20, '内心嘀咕必须明显压低音量');
  const override = planSpeech('你好', { style: 'shy', rate: '+0%', pitch: '-3Hz', profile:'ajing-soft-v1' });
  assert.deepEqual([override.rate, override.pitch], [0, -3]);
  for (const options of [{ pitch: 13 }, { pitch:1 }, {pitch:'-3Hz',profile:'ajing-talk-v2'}, { rate: -21 }, { rate: '' }, { style: 'toString' }, { voice: 'arbitrary' }]) {
    assert.throws(() => planSpeech('你好', options), RangeError);
  }
});

test('only exact unquoted stage-direction labels are removed from spoken dialogue', () => {
  assert.equal(normalizeSpokenText('【轻声】欢迎回来。（轻笑）今天也辛苦啦。'), '欢迎回来。今天也辛苦啦。');
  assert.equal(normalizeSpokenText('[ 短暂停顿 ] 我想想。【点头】行。'), '我想想。行。');
  assert.equal(normalizeSpokenText('【低声】你好（微笑），谢谢。'), '你好，谢谢。');
  assert.equal(normalizeSpokenText('Hello（轻笑）friend'), 'Hello friend');
  assert.equal(normalizeSpokenText('“【轻声】”是舞台提示。'), '“【轻声】”是舞台提示。');
  assert.equal(normalizeSpokenText('请解释「（轻笑）」的意思。'), '请解释「(轻笑)」的意思。');
  for (const content of ['这是轻声朗读的定义', '轻声地删除记录', '轻笑一下再加钱', '含税', '不是舞台提示']) {
    assert.equal(normalizeSpokenText(`说明（${content}）保留。`), `说明(${content})保留。`);
  }
  assert.equal(normalizeSpokenText('预算（含税20元），(2+3)*4=20。'), '预算(含税二十元)，左括号二加三右括号乘以四等于二十。');
  assert.equal(normalizeSpokenText('【轻声)没有闭合。'), '【轻声)没有闭合。');
  assert.throws(()=>normalizeSpokenText('【轻声】（轻笑）'), RangeError);
});

test('valid 24-hour clocks use hours and minutes, including full-width and zero padding', () => {
  for (const [source, expected] of [
    ['今晚 20:30 开始。','今晚二十点三十分开始。'],
    ['20:30','二十点三十分'],
    ['20:30。','二十点三十分。'],
    ['时间：20:30。','时间:二十点三十分。'],
    ['闹钟：08:05。','闹钟:八点零五分。'],
    ['闹钟０８：０５响。','闹钟八点零五分响。'],
    ['明天 0:00 出发。','明天零点整出发。'],
    ['今天 23:59 结束。','今天二十三点五十九分结束。'],
    ['预约 08:01。','预约八点零一分。'],
    ['2026-11-01 20:30 开播。','二零二六年十一月一日二十点三十分开播。'],
    ['【轻声】今晚20:30再聊。（轻笑）','今晚二十点三十分再聊。'],
  ]) assert.equal(normalizeSpokenText(source),expected,source);
});

test('scores, ratios, durations, identifiers, out-of-range and arithmetic colon notation stay non-clock', () => {
  for (const source of ['比分20:30','比赛比分 20:30 结束。','比例20:30','今天配比20:30。',
    '视频时长20:30','倒计时20:30','用时20:30','时间戳20:30','经文3:16',
    '今晚24:00开始','今晚20:60开始','今晚120:30开始','今晚-20:30开始','今晚- 20:30开始',
    '今晚20:30:45开始','今晚20:08:30开始','今晚20:30.5开始','标识A20:30','20:30=2:3','(20:30)+1','20:30/2','20:30-2','时间(20:30)+1',
    '未知含义甲20:30乙','2:3', '今晚20:3开始']) {
    const result=normalizeSpokenText(source);
    assert.ok(result.includes(':'), `${source} lost its original colon notation: ${result}`);
    assert.ok(!/点[^:]*分|点整/.test(result), `${source} was misread as a clock: ${result}`);
  }
  assert.equal(normalizeSpokenText('比分20:30，今晚20:30开播。'), '比分二十:三十，今晚二十点三十分开播。');
  assert.equal(normalizeSpokenText('2*(3+4)=14'), '二乘以左括号三加四右括号等于十四');
});

test('spoken-text fixes change only affected cache plans and do not change the voice profile', () => {
  const plain=planSpeech('欢迎回来。今晚二十点三十分开始。');
  const cleaned=planSpeech('【轻声】欢迎回来。今晚20:30开始。');
  assert.deepEqual(cleaned,plain);
  assert.equal(cleaned.version,5);
  assert.equal(cleaned.profile,'ajing-talk-v2');
  assert.equal(cleaned.pitch,0);
  assert.equal(planSpeech('预算（含税）不变。').spokenText,'预算(含税)不变。');
});

test('mouth cues follow real word timestamps and close during silence', () => {
  const cues = buildMouthCues([
    { text: '你好', start: 0.1, duration: 0.4 },
    { text: '我', start: 1, end: 1.4 },
    { text: '。', start: 1.4, duration: 0.1 },
    { text: '坏', start: -1, duration: 1 },
  ]);
  assert.equal(cues.length, 3);
  assert.deepEqual(cues.map(c => c.shape), ['wide', 'open', 'round']);
  assert.equal(cues[0].start, 0.1);
  assert.equal(cues[1].end, 0.5);
  assert.equal(cues[2].start, 1);
  assert.equal(cues[2].version, MOUTH_CUE_VERSION);
  assert.equal(sampleMouthCue(cues, 0.2, 0).openness, 0);
  assert.equal(sampleMouthCue(cues, 0.8, 0.6).shape, 'closed');
  assert.equal(sampleMouthCue(cues, 1.2, 0.6).shape, 'round');
  assert.ok(sampleMouthCue(cues, 1.2, 0.6).openness > 0);
  assert.deepEqual(buildMouthCues(null), []);
});

const fields = ['open', 'openness', 'round', 'smile', 'closure', 'energy', 'emphasis'];
const at = (cue, phase, level = 1) => sampleMouthCue([cue], cue.start + (cue.end - cue.start) * phase, level);
function bounded(result) {
  for (const key of fields) assert.ok(Number.isFinite(result[key]) && result[key] >= 0 && result[key] <= 1, `${key}: ${result[key]}`);
  assert.equal(result.open, result.openness);
}

test('bilabials close first, f lightly closes, then their own vowel opens', () => {
  for (const char of ['妈', '爸', '胖']) {
    const [cue] = buildMouthCues([{ text: char, start: 0, end: 0.6 }]);
    assert.match(cue.initial, /^[bpm]$/);
    const consonant = at(cue, 0.1), vowel = at(cue, 0.55);
    assert.equal(consonant.closure, 1);
    assert.equal(consonant.open, 0);
    assert.equal(consonant.shape, 'closed');
    assert.ok(vowel.open > 0.8, `${char} should release into a`);
  }
  const [cue] = buildMouthCues([{ text: '风', start: 0, end: 0.6 }]);
  const consonant = at(cue, 0.12);
  assert.equal(cue.initial, 'f');
  assert.ok(consonant.closure > 0.4 && consonant.closure < 0.8);
  assert.ok(consonant.open > 0 && consonant.open < 0.1);
  assert.ok(at(cue, 0.55).open > consonant.open);
});

test('vowels have different jaw, rounding and widening instead of identical flaps', () => {
  const cues = buildMouthCues([{ text: '阿哦乌衣鹅绿', start: 0, end: 6 }]);
  const [a, o, u, i, e, v] = cues.map(cue => at(cue, 0.55));
  assert.ok(a.open > 0.8 && a.round < 0.1);
  assert.ok(o.round > 0.8 && u.round > 0.9);
  assert.ok(a.open > o.open && o.open > u.open);
  assert.ok(i.smile > 0.8 && i.round < 0.1 && e.smile > 0.5);
  assert.ok(v.round > 0.9 && v.open < 0.35);
  assert.equal(mouthHint('鲸'), 'wide');
  assert.equal(mouthHint('喔'), 'round');
  assert.equal(mouthHint('！🐳'), 'closed');
  for (const result of [a, o, u, i, e, v]) bounded(result);
});

test('glides and diphthongs change shape inside one real word boundary', () => {
  const [hua] = buildMouthCues([{ text: '话', start: 3, end: 4 }]);
  assert.equal(hua.syllable, 'hua');
  assert.ok(at(hua, 0.32).round > 0.9);
  assert.ok(at(hua, 0.55).open > at(hua, 0.32).open + 0.4);
  assert.ok(at(hua, 0.55).round < 0.1);
  const [ai] = buildMouthCues([{ text: '爱', start: 3, end: 4 }]);
  assert.ok(at(ai, 0.55).open > at(ai, 0.8).open);
  assert.ok(at(ai, 0.8).smile > 0.8);
  assert.equal(hua.start, 3);
  assert.equal(hua.end, 4);
});

test('touching syllables coarticulate continuously without a forced close per character', () => {
  const cues = buildMouthCues([{ text: '阿你', start: 0, end: 1 }]);
  const boundary = cues[0].end;
  const before = sampleMouthCue(cues, boundary - 0.000001, 0.7);
  const after = sampleMouthCue(cues, boundary + 0.000001, 0.7);
  assert.ok(before.open > 0.1 && after.open > 0.1);
  for (const field of ['open', 'round', 'smile', 'closure']) assert.ok(Math.abs(before[field] - after[field]) < 0.0001, field);
  const closing = buildMouthCues([{ text: '阿妈', start: 0, end: 1 }]);
  const lipSeal = sampleMouthCue(closing, closing[1].start, 1);
  assert.equal(lipSeal.open, 0);
  assert.equal(lipSeal.closure, 1);
  assert.ok(at(closing[1], 0.55).open > 0.8);
});

test('zero or invalid audio closes every viseme and actual gaps never invent speech', () => {
  const cues = buildMouthCues([{ text: '乌', start: 1, end: 2 }, { text: '阿', start: 3, end: 4 }]);
  for (const [time, level] of [[1.5, 0], [1.5, -1], [1.5, NaN], [1.5, Infinity], [NaN, 1], [2.5, 1], [4, 1]]) {
    const result = sampleMouthCue(cues, time, level);
    assert.equal(result.shape, 'closed');
    assert.equal(result.open, 0);
    assert.equal(result.round, 0);
    assert.equal(result.smile, 0);
    assert.equal(result.closure, 1);
    assert.equal(result.energy, 0);
    assert.equal(result.wordIndex, -1);
    bounded(result);
  }
  assert.ok(sampleMouthCue(cues, 1.55, 1).open > sampleMouthCue(cues, 1.55, 0.15).open);
});

test('overlapping, unordered, duplicate and invalid word boundaries stay finite and monotonic', () => {
  const cues = buildMouthCues([
    { text: '你好', start: 0.3, end: 0.7 },
    { text: '妈', start: 0.1, end: 0.5 },
    { text: '爸', start: 0.2, end: 0.4 },
    { text: '妈', start: 0.1, end: 0.5 },
    null, undefined, { text: '坏', start: null, end: 1 },
    { text: '坏', start: '', end: 1 }, { text: '坏', start: -1, end: 1 },
    { text: '坏', start: 1, end: 1 }, { text: '坏', start: 1, duration: -1 },
    { text: '坏', start: 1, end: Infinity }, { text: '坏', start: NaN, end: 2 },
    { text: '。🐳', start: 0.7, end: 0.8 }, { text: '啊', start: '1', duration: '0.2' },
  ]);
  assert.deepEqual(cues.map(cue => cue.char), ['妈', '你', '好', '啊']);
  assert.deepEqual(cues.map(cue => cue.wordIndex), [1, 0, 0, 14]);
  assert.equal(cues[1].start, 0.5);
  for (let index = 0; index < cues.length; index++) {
    const cue = cues[index];
    assert.ok(cue.end > cue.start);
    if (index) assert.ok(cue.start >= cues[index - 1].end);
    for (const phase of [0, 0.1, 0.32, 0.55, 0.8, 0.99]) bounded(at(cue, phase));
    assert.equal(cue.keyframes[0].at, 0);
    assert.equal(cue.keyframes.at(-1).at, 1);
  }
});

test('mixed text uses dictionary or explicit spelling/neutral fallback and ignores punctuation', () => {
  const cues = buildMouthCues([{ text: '阿鲸说Hello, DeepSeek AI 2026，谢谢Ω！🐳', start: 0.1, end: 4.9 }]);
  assert.equal(cues[0].start, 0.1);
  assert.equal(cues.at(-1).end, 4.9);
  assert.ok(cues.some(cue => cue.approximation === 'pinyin'));
  assert.ok(cues.some(cue => cue.approximation === 'spelling'));
  assert.ok(cues.some(cue => cue.approximation === 'neutral'));
  assert.ok(cues.filter(cue => cue.approximation === 'spelling').length < 'HelloDeepSeekAI'.length);
  assert.ok(cues.every(cue => !/[，,！🐳]/u.test(cue.char)));
  for (const cue of cues) bounded(at(cue, 0.55));
  assert.doesNotThrow(() => JSON.stringify(cues));
});

test('browser and server use one sampler, support legacy cues, and tolerate malformed metadata', () => {
  assert.equal(browserSample, sampleMouthCue);
  const legacy = [{ start: 0, end: 1, shape: 'round', strength: 0.78, wordIndex: 2 }];
  assert.equal(browserSample(legacy, 0.5, 1).shape, 'round');
  assert.equal(browserSample(legacy, 0.5, 1).wordIndex, 2);
  const malformed = [null, { start: 0, end: 0 }, { start: -1, end: 2 },
    { start: 0, end: 2, keyframes: [null, { at: NaN }, { at: 0, open: Infinity }, { at: 0.5, open: 2, round: -1 }, { at: 0.5, open: 0.4 }, { at: 1, open: NaN }] },
    { start: 1, end: 2, shape: 'wide', strength: NaN, wordIndex: 3 }];
  for (const time of [0, 0.2, 0.5, 1, 1.5, 1.99, 2]) bounded(browserSample(malformed, time, 10));
  assert.equal(browserSample(malformed, 1.5, 1).wordIndex, 3);
  assert.equal(browserSample(null, 1, 1).shape, 'closed');
  const original = JSON.stringify(malformed);
  browserSample(malformed, 0.7, 0.7);
  assert.equal(JSON.stringify(malformed), original);
});

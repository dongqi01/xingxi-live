import {splitSpeechByLanguage} from './speech-language.js';
// Pure spoken-text preparation shared by browser and server.
// No dictionary, DOM, Node APIs, network calls or voice configuration.
const DIGITS = '零一二三四五六七八九';
// Exact authored directions only. Never drop arbitrary parenthetical content.
const STAGE_DIRECTIONS = new Set(['轻声', '小声', '低声', '压低声音', '轻笑', '微笑', '浅笑',
  '轻咳', '清嗓', '清嗓子', '叹气', '叹息', '停顿', '短暂停顿', '点头', '摇头', '眨眼', '歪头', '摊手']);

function removeStageDirections(text) {
  return text.replace(/【([^【】\n]{1,16})】|\(([^()\n]{1,16})\)|\[([^\[\]\n]{1,16})\]/gu,
    (match, square, round, ascii, offset, source) => {
      if (!STAGE_DIRECTIONS.has((square ?? round ?? ascii).trim())) return match;
      // Quoted labels can be the subject of an explanation, not a performance.
      const before=source[offset-1]??'', after=source[offset+match.length]??'';
      if ('“「『\"\''.includes(before) && before && '”」』\"\''.includes(after) && after) return match;
      return /[A-Za-z0-9]/.test(before) && /[A-Za-z0-9]/.test(after) ? ' ' : '';
    });
}

function readClockTimes(text) {
  // HH:MM is ambiguous in prose. Require a clock cue (or a stand-alone clock),
  // and preserve explicit scores, ratios, durations, chapters and arithmetic.
  const nonClock = /比分|比值|比率|比例|配比|赔率|宽高比|时长|耗时|用时|计时|倒计时|配速|进度|时间戳|章节|章句|经文/;
  const clockCue = /时间|时刻|时钟|闹钟|凌晨|清晨|早晨|早上|上午|中午|午后|下午|傍晚|晚上|今晚|明晚|今早|明早|今天|明天|今日|每日|每天|开播|开始|结束|出发|集合|再聊|下班|上班|截止|预约|到达|到场|发车|起飞|登机|开门|关门|[年月日]/;
  return text.replace(/(?<![A-Za-z0-9.+\-/])(\d{1,2}):(\d{2})(?![A-Za-z0-9:.\/])/g,
    (match, hour, minute, offset, source) => {
      if (Number(hour)>23 || Number(minute)>59) return match;
      const before=source.slice(0,offset).split(/[，,。！？!?；;\n]/u).at(-1);
      const after=source.slice(offset+match.length).split(/[，,。！？!?；;\n]/u)[0];
      const clause=before+match+after;
      if (nonClock.test(clause) || /[=+*×÷/<>≤≥]/u.test(clause) || /[-−]\s*$|\d\s*:\s*$/u.test(before) || /^\s*[-−]/u.test(after)) return match;
      if (!clockCue.test(clause) && source.trim().replace(/[。！？!?]+$/u,'')!==match) return match;
      const minutes=Number(minute);
      return numberToChinese(String(Number(hour)))+'点'+(minutes===0?'整':(minutes<10?'零':'')+numberToChinese(String(minutes))+'分');
    });
}

function readInteger(raw) {
  if (raw.length > 8 || (raw.length > 1 && raw[0] === '0')) return [...raw].map(d => DIGITS[Number(d)]).join('');
  const number = Number(raw);
  if (number === 0) return '零';
  if (number >= 10000) {
    const remainder = number % 10000;
    const tail = remainder >= 10 && remainder < 20 ? '一' + readInteger(String(remainder)) : readInteger(String(remainder));
    return readInteger(String(Math.floor(number / 10000))) + '万' +
      (remainder ? (remainder < 1000 ? '零' : '') + tail : '');
  }
  let result = '', pendingZero = false;
  for (const [divisor, unit] of [[1000, '千'], [100, '百'], [10, '十'], [1, '']]) {
    const digit = Math.floor(number / divisor) % 10;
    if (!digit) { if (result) pendingZero = true; continue; }
    if (pendingZero) result += '零';
    result += DIGITS[digit] + unit;
    pendingZero = false;
  }
  return result.replace(/^一十/, '十');
}

export function numberToChinese(value) {
  const match = String(value).match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!match) return String(value);
  return (match[1] ? '负' : '') + readInteger(match[2]) +
    (match[3] ? '点' + [...match[3]].map(d => DIGITS[Number(d)]).join('') : '');
}

export function normalizeSpokenText(value) {
  if (typeof value !== 'string') throw new TypeError('朗读文本必须是字符串');
  let text = value.normalize('NFKC')
    .replace(/```[^\n]*\n([\s\S]*?)```/g, '$1')
    .replace(/```/g, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/[^\s<>，。！？]+/gi, '链接')
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/gm, '')
    .replace(/\*\*|__/g, '')
    .replace(/(?<![\p{L}\p{N}])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![\p{L}\p{N}])|_([^_\n]+)_/gu, (_, a, b) => a ?? b)
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[\p{Extended_Pictographic}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]/gu, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  text = removeStageDirections(text);
  // 2026-11-18: a stretch in another language is voiced by that language's own reader (public/speech-language.js),
  // which reads its digits and punctuation itself: 「25 years old」 must not become 「二十五 years old」.
  const runs = splitSpeechByLanguage(text);
  if (runs.some(run => run.language)) {
    text = '';
    for (const run of runs) {
      const part = run.language ? run.text.replace(/\*/g, '').replace(/\s*\n+\s*/g, ' ').replace(/[ \t]+/g, ' ').trim() : chineseSpoken(run.text);
      if (!part) continue;
      // Two stretches meet at a space, as sentences do, unless a Chinese stop or a bracket stands between them.
      text += (text && /[\p{L}\p{N}.!?,;:]$/u.test(text) && /^[\p{L}\p{N}]/u.test(part) ? ' ' : '') + part;
    }
  } else text = chineseSpoken(text);
  if (!/[\p{L}\p{N}]/u.test(text) || text.length > 250) throw new RangeError('清洗后的朗读文本需为1至250个可朗读字符');
  return text;
}

// Chinese reading of dates, numbers, operators and punctuation.
function chineseSpoken(text) {
  // Protect dates before interpreting operator symbols as arithmetic.
  text = text.replace(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?!\d)/g,
    (_, year, month, day) => [...year].map(d => DIGITS[Number(d)]).join('') + '年' + numberToChinese(String(Number(month))) + '月' + numberToChinese(String(Number(day))) + '日');
  text = readClockTimes(text);
  // Hotlines and phone numbers are read digit by digit, 1 as 幺: "热线12356"
  // is 幺二三五六, not 一万二千三百五十六.
  text = text.replace(/(热线|电话|拨打|号码|拨)\s*(\d{3,11})(?!\d)/g,
    (_, lead, number) => lead + [...number].map(d => d === '1' ? '幺' : DIGITS[Number(d)]).join(''));
  text = text.replace(/(\d{4})年/g, (_, year) => [...year].map(d => DIGITS[Number(d)]).join('') + '年')
    .replace(/(-?\d+(?:\.\d+)?)%/g, (_, value) => '百分之' + numberToChinese(value))
    .replace(/(?<=[\d)])\s*(?:\*|×|x|X)\s*(?=[-\d(])/g, '乘以')
    .replace(/(?<=[\d)])\s*(?:\/|÷)\s*(?=[-\d(])/g, '除以')
    .replace(/(?<=[\d)])\s*\+\s*(?=[-\d(])/g, '加')
    .replace(/(?<=[\d)])\s*-\s*(?=[-\d(])/g, '减')
    .replace(/\s*(?:=|＝)\s*/g, '等于');
  // Preserve arithmetic grouping instead of silently dropping its operator.
  for (let depth = 0; depth < 10; depth++) {
    const grouped = text.replace(/\((?=[^()]*\d)([-\d\s.加减乘以除于等左右括号]+)\)/g, '左括号$1右括号');
    if (grouped === text) break;
    text = grouped;
  }
  // V31: chat slang is said digit by digit: 666 is 六六六 (a busy-room roll call said 六百六十六), so are
  // 888, 999, 2333, 520 and 1314; an amount (666元, 520块) keeps its value.
  text = text.replace(/(?<![\d.])(6{3,}|8{3,}|9{3,}|23{3,}|520|1314)(?![\d.])(?!\s*(?:元|块|TK|万|千|百|个|人|次|岁|斤|米|天))/g, digits => [...digits].map(d => DIGITS[Number(d)]).join(''));
  // Digits in a title are read one by one: 《9420》 is 九四二零, not 九千四百二十 (rehearsal 2026-11-05).
  text = text.replace(/《([^《》]{1,40})》/g, (_, title) => '《' + title.replace(/\d+/g, digits => [...digits].map(d => DIGITS[Number(d)]).join('')) + '》');
  // A count of two before a measure word is 两: "2个人" is 两个人, never 二个人
  // (birthday wall 2026-11-05). Ordinals and parts of larger numbers keep 二.
  text = text.replace(/(?<![\d.第周期拜])2(?![\d.])(?=\s*(?:个|位|首|支|只|次|遍|句|段|天|条|件|本|张|杯|块|种|对|双|份|岁|点|颗|朵|口|声|下|步|分钟|小时|周|年(?!级)|斤|米|层|台|部|集|场|轮|名|人))/gu, '两');
  // NFKC turned ； and ： into ASCII; on the captions they looked like code (V31 rehearsal). A ratio (3:2) keeps its colon.
  text = text.replace(/;/g, '；').replace(/(?<=[\p{Script=Han}」』》）])(?<![零一二三四五六七八九十百千万两])\s*:\s*(?![\d零一二三四五六七八九十百千万两])/gu, '：');
  text = text
    .replace(/-?\d+(?:\.\d+)?/g, numberToChinese)
    .replace(/\*/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/(?<=[\p{Script=Han}]) +(?=[\p{Script=Han}])/gu, '')
    .replace(/\s*\n+\s*/g, '，')
    .replace(/!+/g, '！').replace(/\?+/g, '？')
    .replace(/,/g, '，')
    .replace(/\.{3,}|…+/g, '……')
    .replace(/[，,]{2,}/g, '，')
    .replace(/([。！？；])\s*[，,]/g, '$1')
    .replace(/^[，,\s]+|[，,\s]+$/g, '')
    .trim();
  return text;
}


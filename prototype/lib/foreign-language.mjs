// 2026-11-18: a viewer who writes in Japanese, Korean, English, German… hears Ajing say it back in that
// language and answer in it (「观众用任何不是中文的语言提问，都要直接跟着念出来」). The voice side is in
// public/speech-language.js and lib/doubao-tts.mjs; this is the reply side: what the model is told for such a
// turn, how long such a reply may be, and the words she never repeats in any language.
import {detectSpeechLanguage, splitSpeechByLanguage, SPEECH_LANGUAGE_NAMES} from '../public/speech-language.js';

// A reply with another language in it may be this long: Latin scripts take two to three times the characters of
// Chinese for the same sentence, and it has to carry the viewer's words, an answer and a word of Chinese.
// The voice service takes 250 characters a line.
// 2026-11-19 播主：「多国语言回复时不用回复很多，如果人一多我们根本回复不过来」：240 → 90，外语只回一句短话。
export const FOREIGN_REPLY_MAX = 90;
// Words read back from a viewer are the risk here: nothing filthy, hateful or political is said in any language.
// Chinese is covered by SENSITIVE in reply-style.mjs; these are the common ones elsewhere, kept short and exact.
const LATIN_WORDS = [
  'fuck\\w*', 'motherfuck\\w*', 'shit\\w*', 'bitch\\w*', 'cunt\\w*', 'nigg(?:er|a)\\w*', 'fagg?ot\\w*', 'whore\\w*', 'slut\\w*', 'asshole\\w*', 'pussy', 'dick(?:head|s)?', 'cock(?:sucker)?', 'rape[sd]?', 'porn\\w*', 'blowjob\\w*', 'nazi\\w*', 'hitler', 'heil', 'sieg\\s+heil',
  'schei(?:ß|ss)e\\w*', 'arschloch\\w*', 'hurensohn\\w*', 'fotze\\w*', 'fick\\w*', 'wichser\\w*', 'schlampe\\w*',
  'putain', 'merde', 'salope\\w*', 'connard\\w*', 'encul[ée]\\w*', 'nique', 'pute[s]?',
  'puta[s]?', 'puto[s]?', 'mierda', 'coño', 'joder', 'cabr[oó]n\\w*', 'pendej[oa]\\w*', 'caralho', 'porra', 'foda\\w*',
  'xi\\s*jin\\s*ping', 'jinping', 'tian\\s*an\\s*men', 'falun\\w*', 'dalai', 'uyghur\\w*', 'free\\s+(?:tibet|hong\\s*kong|taiwan)', '(?:taiwan|tibet|hong\\s*kong|xinjiang)\\s+independen\\w+', 'ccp', 'communist\\s+party', 'mao\\s*ze\\s*dong',
];
const OTHER_WORDS = [
  '死ね', 'くたばれ', 'クソ野郎', 'くそ野郎', 'ちんこ', 'まんこ', 'セックス', 'ファック', '習近平', '天安門', '台湾独立', '法輪功', 'チベット独立',
  '씨발', '시발', '씨팔', '병신', '개새끼', '좆', '섹스', '시진핑', '천안문', '파룬궁',
  'сука', 'бля\\S*', 'хуй\\S*', 'пизд\\S*', 'еба\\S*', 'пидор\\S*', 'мудак\\S*', 'си\\s*цзиньпин', 'тяньаньмэнь',
];
export const FOREIGN_SENSITIVE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${LATIN_WORDS.join('|')})(?![\\p{L}\\p{N}])|${OTHER_WORDS.join('|')}`, 'iu');
// Never read back: a number long enough to be a contact, a link, an account.
const CONTACT = /\d{5,}|https?:|www\.|\.(?:com|cn|net|org)\b|@[\w.]{3,}|微信|vx|whats\s*app|telegram|line\s*id|kakao|instagram|facebook|tiktok\s*id/iu;

/** The foreign-language message of this turn: {language, name, text, readable}, or null when the turn is Chinese. */
export function foreignTurn(messages) {
  for (const message of Array.isArray(messages) ? messages : []) {
    const text = typeof message?.text === 'string' ? message.text.normalize('NFKC').trim() : '';
    if (!text) continue;
    let language = detectSpeechLanguage(text);
    if (!language) {
      // A few Chinese words around a foreign sentence (「主播 can you speak English?」) is still a foreign ask.
      const runs = splitSpeechByLanguage(text), foreign = runs.filter(run => run.language);
      const letters = value => (value.match(/[\p{L}\p{N}]/gu) || []).length;
      if (foreign.length && letters(foreign.map(run => run.text).join('')) * 2 >= letters(text)) language = foreign[0].language;
    }
    if (!language) continue;
    return {language, name: SPEECH_LANGUAGE_NAMES[language] || '外语', text, readable: !FOREIGN_SENSITIVE.test(text) && !CONTACT.test(text)};
  }
  return null;
}

// 2026-11-24 白天场复盘：意大利语、印尼语长句两次回坏格式——「念前十来个词 + 回十个词」光这两段就超过 FOREIGN_REPLY_MAX，
// 两次都被长度检查拒掉，观众没听到回复。原话长的，这里先截好要念的开头（拉丁字母按词截到 ECHO_LATIN_MAX 字符内，
// 不用空格分词的文字截 ECHO_DENSE_MAX 个字），连同更短的回话一起放进 90 个字符。
const ECHO_LATIN_MAX = 34, ECHO_DENSE_MAX = 16;
export function foreignEcho(text) {
  const clean = String(text ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim();
  const words = clean.split(' ');
  if (words.length > 1) {
    if (clean.length <= ECHO_LATIN_MAX) return {text: clean, cut: false};
    let out = '';
    for (const word of words) { const next = out ? out + ' ' + word : word; if (next.length > ECHO_LATIN_MAX) break; out = next; }
    return {text: (out || clean.slice(0, ECHO_LATIN_MAX)).replace(/[\s,，、;；:：]+$/u, ''), cut: true};
  }
  const chars = [...clean];
  return chars.length <= ECHO_DENSE_MAX ? {text: clean, cut: false} : {text: chars.slice(0, ECHO_DENSE_MAX).join(''), cut: true};
}

/** What the model is told on a turn where a viewer wrote in another language; '' on a Chinese turn. */
export function foreignLanguageContract(messages) {
  const turn = foreignTurn(messages);
  if (!turn) return '';
  const echo = foreignEcho(turn.text);
  if (!turn.readable) return `\n【外语弹幕】这位观众这句是用${turn.name}写的，但里面有不能念的内容（脏话、政治、联系方式或链接）：不要照着念，也不要翻译出来，用中文一句玩笑带过就行。`;
  return `\n【外语弹幕】这位观众这句是用${turn.name}写的，你会说${turn.name}。这一轮 text 这样写：先把他的原话照着念一遍：${echo.cut?`原话太长，只念开头这一段「${echo.text}……」，一字不改`:'原文照抄，不翻译、不改写'}；接着用${turn.name}回他一句短话（${echo.cut?8:10} 个词以内），把他问的事答了或把招呼接住，最后可以加半句中文让别的观众也听懂（可以不加）。${turn.name}的部分自己成句、句末带标点，不要夹在中文句子中间。这一轮 text 最多 ${FOREIGN_REPLY_MAX} 个字符、${turn.name}部分不超过 12 个词，别的字数规定这一轮不算；aside 照常用中文。人设不变：还是那个嘴硬的阿鲸，只是换了门语言说话。`;
}

// She speaks other languages whenever she is asked to, not only when written to in one.
export const FOREIGN_STYLE_CONTRACT = '\n【外语】观众让你用外语说话（「说句日语」「用韩语说我爱你」「英语怎么说」）时，直接用那门语言说出来，不说「我不会」：外语部分自己成句、句末带标点，再配半句中文。脏话、政治和联系方式用哪门语言都不说。';

/** Looks like a credential: a long unbroken run with digits or an underscore in it, or letters in random case. */
export function credentialLike(text) {
  for (const run of String(text).match(/[A-Za-z0-9_-]{28,}/g) || []) {
    // A long word (「Donaudampfschifffahrtsgesellschaft」) is letters in one case, at most a capital in front.
    if (/[0-9_]/.test(run) || (run.match(/[a-z][A-Z]/g) || []).length >= 3) return true;
  }
  return false;
}

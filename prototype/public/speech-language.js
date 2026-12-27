// Which language a line is to be spoken in. Shared by the browser and the server, so both clean and cut a
// line the same way.
//
// 2026-11-18: a viewer who writes in Japanese, Korean, English, German… is answered aloud in that language.
// Ajing's voice (Doubao, the cloned 「大肥鱼6」 included) reads a foreign sentence properly only when the request
// names the language (`explicit_language`); left to itself it spells the sentence out through the Chinese
// reader (measured: a German sentence took 8.2 s unnamed, 5.6 s named). So a line is cut into stretches of one
// language each, and every foreign stretch is voiced on its own with its language named.
//
// Chinese is `null` everywhere here: it is the default, and a Chinese line must come out exactly as before.

const HAN = /[㐀-䶿一-鿿]/gu;
const KANA = /[぀-ヿㇰ-ㇿｦ-ﾟ]/gu;
const SCRIPTS = Object.freeze({
  ko: /[ᄀ-ᇿ㄰-㆏가-힯]/gu,
  ru: /[Ѐ-ӿ]/gu,
  th: /[฀-๿]/gu,
  ar: /[؀-ۿݐ-ݿ]/gu,
  hi: /[ऀ-ॿ]/gu,
});
const LATIN_WORD = /[A-Za-zÀ-ɏḀ-ỿ][A-Za-zÀ-ɏḀ-ỿ'’-]*/gu;
const count = (text, pattern) => (text.match(pattern) || []).length;

// Latin-script languages are told apart by their own letters and their commonest words. English is the
// fallback: an unrecognised Latin sentence read by the English reader is still far closer than by the Chinese one.
const LATIN = Object.freeze({
  de: {letters: /[äöüß]/giu, words: 'der die das und ist nicht ich du wie was ein eine mit für auf zu hallo guten danke bitte bist sind wir ihr mein dein sehr auch aber oder wenn heute morgen abend nacht schön gut liebe dich mich kannst sprichst deutsch'},
  fr: {letters: /[àâçèéêëîïôùûœ]/giu, words: 'le la les des est je tu vous nous bonjour bonsoir merci oui non que qui pas un une et ou mais pour avec dans mon ton très bien comment ça va aime suis es salut français'},
  es: {letters: /[ñ¿¡áíóú]/giu, words: 'el los las es hola gracias que como por para una uno y muy estoy tengo eres soy tu mi bien buenos buenas días noches te quiero amo dónde cuándo qué cómo español señor'},
  pt: {letters: /[ãõâêôç]/giu, words: 'você voce obrigado obrigada não nao sim olá ola tudo bem está com uma um e muito eu te amo bom dia boa noite tarde como vai meu minha português'},
  it: {letters: /[àèìòù]/giu, words: 'ciao grazie sono che non il per come stai bene buongiorno buonasera sei io ti amo mi piace molto anche questo quella italiano prego'},
  id: {letters: /$^/gu, words: 'apa kabar terima kasih saya kamu aku selamat tidak yang dan di pagi malam siang bisa suka cinta dengan ini itu ada dari bahasa indonesia'},
  tr: {letters: /[şğıİ]/gu, words: 'merhaba teşekkür ederim nasılsın evet hayır ben sen bir ve çok güzel iyi seni seviyorum günaydın türkçe'},
  vi: {letters: /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/giu, words: 'xin chào cảm ơn tôi bạn không có là và của anh em yêu'},
  en: {letters: /$^/gu, words: 'the is are you i a to and of in it what how my your hello hi please thanks thank can do does this that love we they he she not have has was were will with for on me good morning night'},
});
const WORDS = Object.fromEntries(Object.entries(LATIN).map(([code, rule]) => [code, new Set(rule.words.split(' '))]));

function latinLanguage(text, words) {
  let best = 'en', top = 0;
  for (const [code, rule] of Object.entries(LATIN)) {
    // A language's own letters weigh more than its common words: 「ß」 or 「ñ」 settles it.
    const score = count(text, rule.letters) * 2 + words.filter(word => WORDS[code].has(word)).length;
    if (score > top || (score === top && code === 'en' && top > 0)) { best = code; top = score; }
  }
  return best;
}

// Words that are really words: 「yyds」「xswl」「nb」 have no vowel and are not.
const realWords = words => words.filter(word => word.length >= 2 && /[aeiouäöüàâèéêëîïôùûáíóúãõ]/u.test(word));

/** The language of one stretch of text, or null for Chinese (and for anything too slight to tell). */
export function detectSpeechLanguage(value) {
  if (typeof value !== 'string' || !value) return null;
  const text = value.normalize('NFKC'), han = count(text, HAN), kana = count(text, KANA);
  // Japanese is written with Chinese characters too; kana is what tells it apart.
  if (kana >= 2 && kana * 4 >= han) return 'ja';
  for (const [code, pattern] of Object.entries(SCRIPTS)) {
    const letters = count(text, pattern);
    if (letters >= 2 && letters >= han) return code;
  }
  const words = (text.match(LATIN_WORD) || []).map(word => word.toLowerCase());
  const letters = words.join('').length;
  if (!letters) return null;
  // Chat shorthand stays Chinese: 「yyds」「xswl」「nb」「ok」「hi」「lol」 are read by the Chinese reader as before.
  const real = realWords(words);
  // A Chinese sentence that names a product (「用 iPhone 16 Pro Max 拍的」) is still a Chinese sentence.
  if (han) return real.length >= 4 && letters >= han * 4 ? latinLanguage(text, words) : null;
  if (real.length >= 2 || (real.length === 1 && real[0].length >= 4)) return latinLanguage(text, words);
  return null;
}

// Where one sentence ends: Chinese stops, and Latin ones when a space, the end or a Chinese character follows.
const SENTENCE_END = /[。！？；…]+[”」』）"')\]]*|[!?]+[”」』）"')\]]*|\.+[”」』）"')\]]*(?=\s|$|[㐀-鿿])|\n+/gu;
function sentences(text) {
  const parts = [];
  let start = 0, match;
  SENTENCE_END.lastIndex = 0;
  while ((match = SENTENCE_END.exec(text))) {
    const end = match.index + match[0].length;
    if (end > start) { parts.push(text.slice(start, end)); start = end; }
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}

// A foreign phrase inside a Chinese sentence is lifted out when it is long enough to be worth its own voice
// request: quoted (「Guten Morgen」), four words or more, or a run in a script of its own (감사합니다).
const QUOTED = /(?<=[「『“"])[^「」『』“”"]{2,120}(?=[」』”"])/gu;
const LATIN_RUN = /[A-Za-zÀ-ɏḀ-ỿ][A-Za-zÀ-ɏḀ-ỿ'’-]*(?:[ ,]+[A-Za-zÀ-ɏḀ-ỿ0-9][A-Za-zÀ-ɏḀ-ỿ0-9'’-]*){3,}[.!?]*/gu;
const SCRIPT_RUN = /(?:[ᄀ-ᇿ㄰-㆏가-힯]|[Ѐ-ӿ]|[฀-๿]|[؀-ۿݐ-ݿ]|[ऀ-ॿ])(?:[ᄀ-ᇿ㄰-㆏가-힯Ѐ-ӿ฀-๿؀-ۿݐ-ݿऀ-ॿ\s,.!?'’-]*(?:[ᄀ-ᇿ㄰-㆏가-힯]|[Ѐ-ӿ]|[฀-๿]|[؀-ۿݐ-ݿ]|[ऀ-ॿ]))?[.!?]*/gu;
function lifted(sentence) {
  const spans = [];
  for (const pattern of [QUOTED, SCRIPT_RUN, LATIN_RUN]) {
    pattern.lastIndex = 0;
    for (const match of sentence.matchAll(pattern)) {
      const start = match.index, end = start + match[0].length;
      if (spans.some(span => start < span.end && end > span.start)) continue;
      const language = detectSpeechLanguage(match[0]);
      // An unquoted Latin run needs four real words: a product name with a number in it stays where it is.
      if (pattern === LATIN_RUN && realWords((match[0].match(LATIN_WORD) || []).map(word => word.toLowerCase())).length < 4) continue;
      if (language) spans.push({start, end, language});
    }
  }
  if (!spans.length) return [{text: sentence, language: null}];
  spans.sort((a, b) => a.start - b.start);
  const parts = [];
  let at = 0;
  for (const span of spans) {
    if (span.start > at) parts.push({text: sentence.slice(at, span.start), language: null});
    parts.push({text: sentence.slice(span.start, span.end), language: span.language});
    at = span.end;
  }
  if (at < sentence.length) parts.push({text: sentence.slice(at), language: null});
  return parts;
}

/**
 * Cut a line into stretches of one language: [{text, language}], language null for Chinese. The texts joined
 * give the line back exactly. A stretch with nothing to say (spaces, a lone bracket) joins its neighbour.
 */
export function splitSpeechByLanguage(value) {
  if (typeof value !== 'string' || !value) return [];
  const runs = [];
  for (const sentence of sentences(value)) {
    const language = detectSpeechLanguage(sentence);
    for (const part of language ? [{text: sentence, language}] : lifted(sentence)) {
      const last = runs.at(-1);
      if (last && (last.language === part.language || !/[\p{L}\p{N}]/u.test(part.text))) last.text += part.text;
      else if (last && !/[\p{L}\p{N}]/u.test(last.text)) { last.text += part.text; last.language = part.language; }
      else runs.push({...part});
    }
  }
  // A stretch with no Chinese in it that could not be told on its own (「Hi!」, 「2 Katzen.」, an unrecognised Latin
  // phrase taken for English) belongs to the foreign stretch beside it, not to the Chinese reader.
  const latin = language => Object.hasOwn(LATIN, language);
  const weak = run => !/[㐀-鿿぀-ヿ]/u.test(run.text) && (run.language === null
    || (run.language === 'en' && !(run.text.match(LATIN_WORD) || []).some(word => WORDS.en.has(word.toLowerCase()))));
  for (let i = 0; i < runs.length; i++) {
    if (!weak(runs[i])) continue;
    const beside = [runs[i - 1], runs[i + 1]].find(run => run && run.language && latin(run.language) && !weak(run));
    if (beside) runs[i].language = beside.language;
  }
  const joined = [];
  for (const run of runs) {
    if (joined.length && joined.at(-1).language === run.language) joined.at(-1).text += run.text;
    else joined.push(run);
  }
  return joined;
}

export const hasForeignSpeech = value => splitSpeechByLanguage(value).some(run => run.language);

// What the voice service calls each language (`explicit_language`). Measured 2026-11-18 on 「大肥鱼6」: every code
// here but `it` and `hi` clearly changed the reading; a code the service does not know is ignored, not refused.
const VOICE_LANGUAGE = Object.freeze({en: 'en', ja: 'ja', ko: 'ko', de: 'de', fr: 'fr', es: 'es-mx', ru: 'ru', th: 'th', pt: 'pt-br', id: 'id', vi: 'vi', ar: 'ar', tr: 'tr', it: 'it', hi: 'hi'});
export const voiceLanguageCode = language => Object.hasOwn(VOICE_LANGUAGE, language) ? VOICE_LANGUAGE[language] : null;
export const SPEECH_LANGUAGE_NAMES = Object.freeze({en: '英语', ja: '日语', ko: '韩语', de: '德语', fr: '法语', es: '西班牙语', ru: '俄语', th: '泰语', pt: '葡萄牙语', id: '印尼语', vi: '越南语', ar: '阿拉伯语', tr: '土耳其语', it: '意大利语', hi: '印地语'});

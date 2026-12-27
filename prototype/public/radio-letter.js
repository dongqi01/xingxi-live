// 深夜信箱电台 (2026-11-17, 复盘「才艺要贴观众本人」, Obsidian 03-全量优化执行清单 第 9 项: 「观众写一句心事，阿鲸像深夜电台
// 一样读出来，替他回一封短信」). A viewer writes 「信箱：……」 (or 电台 / 来信 / 写给阿鲸); she first reads it on air like a
// late-night radio host (「这里是深夜信箱电台，今晚第 3 封来信，来自小林……」) with a radio card on the stage, then the
// letter goes on to her ordinary reply, which the server asks to answer like a radio host (lib/reply-style.mjs
// RADIO_CONTRACT). A letter she must not read (a bad word, a contact, a link) is not read aloud, only answered; a crisis is
// never a radio segment (the caller sends it straight to the ordinary path). Nothing is written to disk.
import {isUnsafeName} from './speakable-name.js';

export const RADIO_GAP_MS = 90000;
// The viewer's own punctuation is kept for what is read and shown (no NFKC: it would turn ，into ,).
const norm = value => String(value ?? '').replace(/[\u0000-\u001f\u007f]/gu, '').replace(/\s+/gu, ' ').trim();
export const RADIO = /^(?:阿鲸|主播|鲸鲸|大肥鱼)?[，,\s]*(?:深夜)?(?:信箱|电台|来信|写给阿鲸|给阿鲸的信|点播心事)\s*[:：]\s*/u;
const CONTACT = /\d{5,}|https?:|www\.|\.com|微信|vx|v信|qq|加我|私信|联系方式|手机号/iu;

/** null when it is not a radio letter; {letter} with the words after the prefix (may be '' for a bare 「信箱：」). */
export function radioRequest(text) {
  const value = norm(text), hit = RADIO.exec(value);
  if (!hit) return null;
  return {letter: value.slice(hit[0].length).trim()};
}

/** 深夜 from 21:00 to 05:59 Beijing, otherwise just 信箱电台. */
export const radioTitle = beijingHour => (beijingHour >= 21 || beijingHour < 6) ? '深夜信箱电台' : '信箱电台';

/**
 * take({name, letter, hour}) → {text, card} for the opening read, or null when the last one was under RADIO_GAP_MS ago
 * (then the letter is answered as an ordinary one). Letters are numbered through the show.
 */
export function createRadio({now = () => Date.now(), gapMs = RADIO_GAP_MS} = {}) {
  let last = -Infinity, count = 0;
  return {
    take({name, letter = '', hour = 22} = {}) {
      const t = now(); if (t - last < gapMs) return null;
      last = t; count++;
      const who = String(name || '').trim() || '一位海友', title = radioTitle(hour);
      const clean = norm(letter), readable = clean && !isUnsafeName(clean) && !CONTACT.test(clean);
      const said = readable ? (clean.length > 60 ? clean.slice(0, 59) + '……' : clean) : '';
      const text = said
        ? `这里是${title}。今晚第${count}封来信，来自${who}。信上写着：「${said}」……本鲸收到了。`
        : `这里是${title}。今晚第${count}封来信，来自${who}。这封信本鲸就不念出来了，悄悄回你。`;
      return {text, card: {kind: 'radio', title, name: who.slice(0, 12), item: `第${count}封来信`, line: said ? (said.length > 28 ? said.slice(0, 27) + '…' : said) : '悄悄话来信', flash: count}};
    },
    count: () => count,
  };
}

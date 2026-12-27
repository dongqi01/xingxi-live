// 观众自定称呼（2026-11-20 晚场：「山阳县欧丽亚木门」说「待会别提我名字，把我叫成金小鱼就行」。模型那句回了「行，金小鱼」，
// 32 秒后欢迎语模板又念出了原昵称——模板只认平台昵称）。观众说「叫我 X」「把我叫成 X」，就记下「这位观众 → X」；
// 只说「别提我名字」就用「这位海友」。之后发给页面的每个事件（弹幕、礼物、进场、关注、点赞）都把昵称换成 X，模板、模型、
// 点名一律跟着叫 X。称呼存在 data/viewer-aliases.json，下一场、以后每场都记得；说「叫回我原名」就撤掉。
// 日志和观众档案仍记平台原昵称，方便对账。
import fs from 'node:fs';
import path from 'node:path';
import {nameInfo, isUnsafeName, FALLBACK_NAME} from '../public/speakable-name.js';

export const ALIAS_MAX_CHARS = 8;
// 整活和越界的称呼不接：亲属、恋人、主仆、上下级、主播本人。
const BLOCKED = /爸|爹|妈|娘|爷|奶|祖宗|祖师|老公|老婆|媳妇|相公|夫君|老板|主人|宝贝|宝宝|亲爱|哥哥|姐姐|弟弟|妹妹|儿子|女儿|孙子|孙女|大王|陛下|皇上|皇帝|女王|老师|领导|首长|主播|阿鲸|大肥鱼|鲸鱼|管理员|官方|房管/u;
// 「叫我」后面跟的是事，不是名字。
const NOT_A_NAME = /^(?:名字|一声|一下|起床|回来|过来|吃饭|睡觉|去|来|上|下|别|不|干|做|帮|陪|快|慢|一起|大家|你|他|她|它|我)/u;
const TAIL = /(?:就行了?|就好了?|就可以了?|就成|就得了|吧|呗|好了|好吗|可以吗|行吗|行不|好不好|哈|啦|呀|哦|噢|嘛|呢|～|~)+$/u;
const QUOTES = /^[「“"'『《]+|[」”"'』》]+$/gu;
const ASK_PATTERNS = [
  /把我(?:叫|喊|称呼)(?:成|做|为)(.+)$/u,
  /(?:^|[，,。.!！\s])(?:你|以后|之后|待会儿?|等会儿?|往后|今后)*(?:就)?(?:请)?(?:叫|喊)我(?:做|成)?(.+)$/u,
  /^(?:你|以后|之后|往后|今后)*(?:就)?(?:请)?(?:叫|喊)我(?:做|成)?(.+)$/u,
  /称呼我(?:为|做|成)?(.+)$/u,
];
const ANONYMOUS = /(?:别|不要|不用|不许|甭)(?:再)?(?:提|念|叫|喊|说|读)(?:我的?|出我的?)?(?:名字|昵称|网名|全名|id|ID)/u;
const CLEAR = /(?:叫回|改回|用回|换回|恢复)(?:我的?)?(?:原名|本名|原来的名字|名字|昵称)|(?:还是)?叫我(?:原名|本名|原来的名字)/u;

function cleanAlias(raw) {
  let value = String(raw ?? '').normalize('NFKC').trim().replace(TAIL, '').replace(/[。.!！?？,，、；;：:\s]+$/u, '').replace(QUOTES, '').trim();
  value = value.replace(TAIL, '').trim();
  if (!value || [...value].length > ALIAS_MAX_CHARS) return null;
  if (NOT_A_NAME.test(value) || BLOCKED.test(value) || isUnsafeName(value)) return null;
  const info = nameInfo(value);
  if (info.kind !== 'name' || !info.say) return null;
  return info.say;
}

/** A viewer's words → {alias} | {anonymous:true} | {clear:true} | null. */
export function parseAliasRequest(text) {
  if (typeof text !== 'string') return null;
  const flat = text.normalize('NFKC').trim();
  if (!flat || flat.length > 60) return null;
  if (CLEAR.test(flat)) return {clear: true};
  // Last sentence first: 「待会别提我名字.把我叫成金小鱼就行」 names the alias after the ask.
  const sentences = flat.split(/[。.!！?？\n]+/u).map(s => s.trim()).filter(Boolean).reverse();
  for (const sentence of sentences) {
    for (const pattern of ASK_PATTERNS) {
      const match = sentence.match(pattern);
      if (!match) continue;
      const alias = cleanAlias(match[1]);
      if (alias) return {alias};
    }
  }
  if (ANONYMOUS.test(flat)) return {anonymous: true};
  return null;
}

/** The alias book: viewerKey → {alias, setAt, nickname}. file null keeps it in memory only (tests, rehearsals). */
export function createViewerAliases({file = null, now = () => Date.now(), max = 20000} = {}) {
  const book = new Map();
  if (file) {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const [key, row] of Object.entries(data?.aliases || {})) if (typeof row?.alias === 'string' && row.alias) book.set(key, row);
    } catch {}
  }
  const save = () => {
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), {recursive: true});
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({version: 1, aliases: Object.fromEntries(book)}, null, 1) + '\n');
      fs.renameSync(tmp, file);
    } catch {}
  };
  const keyOf = event => (typeof event?.viewerKey === 'string' && event.viewerKey && event.user?.identityScope !== 'event' ? event.viewerKey : null);
  return {
    get: viewerKey => book.get(viewerKey)?.alias || null,
    get size() { return book.size; },
    /** Reads a comment; returns {action:'set'|'clear', alias?} when it changed the book. */
    noteComment(event) {
      const key = keyOf(event);
      if (!key || event?.type !== 'comment') return null;
      const ask = parseAliasRequest(event.comment?.text);
      if (!ask) return null;
      if (ask.clear) { if (!book.delete(key)) return null; save(); return {action: 'clear'}; }
      const alias = ask.alias || FALLBACK_NAME;
      if (book.get(key)?.alias === alias) return null;
      book.delete(key);
      book.set(key, {alias, setAt: new Date(now()).toISOString(), nickname: String(event.user?.nickname ?? '').slice(0, 40)});
      while (book.size > max) book.delete(book.keys().next().value);
      save();
      return {action: 'set', alias};
    },
    /** The event the page sees: nickname replaced by the viewer's alias. */
    apply(event) {
      const key = keyOf(event), alias = key ? book.get(key)?.alias : null;
      if (!alias || !event.user) return event;
      return {...event, user: {...event.user, nickname: alias}};
    },
  };
}

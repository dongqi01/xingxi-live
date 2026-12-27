// 观众口令的宽松认法（2026-11-24 夜场，播主：「像这种提问也要触发关键词回复，需要智能一些，而不是只能发个才艺或者指定关键词才能触发」）。
// 当晚：「来个才艺阿鲸」（称呼在句尾）被当成聊天，模型反过来教他发「来个才艺」；「開盲盒」「來個才藝」（繁体）也没认出来。
//
// commandForm(text) 给出一句话的「口令形式」：繁体按单字转简体（han-simplify.js，只用来比对），去掉句首句尾的称呼、
// 客气话和语气词。它只拿来认本地口令；认出来了才用它，认不出来原话照常进信箱给模型（单字转简体会把「怎么」变成
// 「怎幺」，不能拿去给模型或上屏）。
import {simplifyHan} from './han-simplify.js';

const ADDRESS = '(?:阿鲸|鲸鲸|鲸鱼|小鲸|主播|大肥鱼|小肥鱼|肥鱼|鱼鱼|小鱼|姐姐|姐|宝宝|宝|老婆|老板)';
const LEAD_ADDRESS = new RegExp(`^${ADDRESS}(?:你|呀|啊|哇)?`, 'u');
const TAIL_ADDRESS = new RegExp(`${ADDRESS}$`, 'u');
const POLITE = /^(?:请|麻烦|拜托|求求|求|那|那就|快|快点|赶紧|能不能|能否|可不可以|可以|能|你能|你可以|你|给我|给我们|给大家|帮我)+/u;
const TAIL = /(?:好不好|行不行|可以吗|可以不|好吗|行吗|好嘛|呗|吧|呀|啊|嘛|吗|呢|哇|哦|喔|噢|啦|了|一下|下)+$/u;
const PUNCT = /[\s，,。.！!？?、~～…:：;；"“”'‘’「」『』《》()（）[\]【】]/gu;

/** 一句话的口令形式；太长（不像口令）就原样返回。 */
export function commandForm(text) {
  const raw = String(text ?? '').normalize('NFKC').trim();
  if (!raw || raw.length > 24) return raw;
  // 单字表把简体「么」也换成「幺」（「什么」→「什幺」），口令里常见，换回来。
  let value = simplifyHan(raw).replace(/幺/gu, '么').replace(PUNCT, '');
  for (let i = 0; i < 3; i++) {
    const before = value;
    value = value.replace(LEAD_ADDRESS, '').replace(TAIL_ADDRESS, '').replace(TAIL, '').replace(POLITE, '');
    if (value === before) break;
  }
  return value || raw;
}

/**
 * 原话和口令形式都试一遍：原话认得就用原话；原话不认、口令形式认得，就用口令形式。
 * recognises(text) 是本地口令的判断（开盲盒、图鉴、才艺……），返回真值表示认得。
 */
export function commandText(text, recognises) {
  if (recognises(text)) return text;
  const form = commandForm(text);
  return form && form !== text && recognises(form) ? form : text;
}

import {routeCapability} from './live-capabilities.js';
import {nameInfo,DOUYIN_BRACKET_EMOTE} from './speakable-name.js';

const CJK_EXT_TOFU = /[\u{20000}-\u{323af}]/u;
const STAGE_WING_FRAME = /[\u0980-\u0dff\u0f00-\u0fff\u1b00-\u1b7f\ua980-\ua9df\u3200-\u33ff\u20a0-\u20cf]+/gu;
const STAGE_MODIFIER_TAG = /[\u02b0-\u02ff\u1d2c-\u1d6a\u1d9b-\u1dbf\u2070-\u209f\u210a-\u214f]+/gu;
const MATH_ALPHANUM = /[\u{1d400}-\u{1d7ff}]+/gu;
export function stageHeadingName(raw){
  const info = nameInfo(raw);
  if (info.kind === 'unsafe' || info.kind === 'default' || info.kind === 'empty') return '海友';
  let text = String(raw ?? '').replace(DOUYIN_BRACKET_EMOTE, '').replace(MATH_ALPHANUM, m => m.normalize('NFKC'));
  if (/[\u0980-\u0dff\u0f00-\u0fff\u1b00-\u1b7f\ua980-\ua9df\u3300-\u33ff]/u.test(text)) {
    text = text.replace(STAGE_WING_FRAME, '').replace(/[\u2100-\u214f\u0e00-\u0e7f]+/gu, '');
  }
  if (/[\u4e00-\u9fff]/u.test(text)) text = text.replace(STAGE_MODIFIER_TAG, '');
  text = text.trim();
  if (!text) return info.kind === 'name' ? info.say : '海友';
  if (!CJK_EXT_TOFU.test(text)) return text;
  const cleaned = text.replace(/[\u{20000}-\u{323af}]/gu, '').trim();
  if (!cleaned || nameInfo(cleaned).kind === 'symbols') return info.kind === 'name' ? info.say : '海友';
  return cleaned;
}

const normalize=value=>String(value??'').normalize('NFKC').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u206f]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,2000);

function partition(message){
  const route=routeCapability(normalize(message.text));
  if(route.kind==='capability'&&route.id==='mailbox'){
    const greeting=route.query.toLowerCase().replace(/[\s，。！？,.!?～~]/gu,'').replace(/^(?:阿鲸|大肥鱼)/u,'');
    if(/^(?:你好|您好|嗨|哈喽|hello|hi|早上好|早安|晚上好|晚安|大家好|午安)$/u.test(greeting))return {kind:'public-greeting',key:JSON.stringify(['greeting',greeting])};
    // Recognition only: no eval, arithmetic execution or inferred equivalence.
    const expression=route.query.replace(/乘以|乘|[×xX]/gu,'*').replace(/除以|除|[÷]/gu,'/').replace(/加上|加|[＋]/gu,'+').replace(/减去|减|[－]/gu,'-').replace(/等于|多少|等|是|计算|帮我算|算一下|请问|答案|\?|？|=|\s/gu,'');
    if(/^[\d.+\-*/()%]+$/u.test(expression)&&/[+\-*/%]/u.test(expression))return {kind:'public-math',key:JSON.stringify(['math',expression])};
    // V42 同人连发多句 (2026-11-14 Beijing time; 稚梦「记得我吗」+「鱼鱼歇了？」were answered apart or not at all): one
    // viewer's plain chat letters are one conversation. Only with an opaque viewer key or a name she can say, and
    // never a typed command (读信：…) or another service's task.
    const typedCommand=/^(?:深海信箱|读信答题|读信|答题)(?:\s*[:：]|\s+)/u.test(normalize(message.text));
    if(!typedCommand&&(message.viewerKey||nameInfo(message.user??message.name).kind==='name'))return {kind:'private-task',bundle:true,key:JSON.stringify(['viewer-chat',message.viewerKey?['viewer',message.viewerKey]:['name',message.user??message.name]])};
  }
  const identity=message.viewerKey?['viewer',message.viewerKey]:['name',message.user??message.name??'海友'];
  return {kind:'private-task',key:JSON.stringify([route.kind,route.id,identity,route.query,route.storyPrice])};
}

// Callers own validation and fairness. We preserve their order, IDs and object
// references; topic resemblance is never permission to consume another task.
// V42: one viewer's chat bundle holds at most VIEWER_BUNDLE_MAX letters; later ones start the next bundle.
export const VIEWER_BUNDLE_MAX=4;
export function partitionReplyCandidates(orderedMessages){
  if(!Array.isArray(orderedMessages))throw new TypeError('来信候选应为数组');
  const groups=new Map(),overflow=new Map();
  for(const message of orderedMessages){
    if(!message||typeof message.text!=='string'||!normalize(message.text))continue;
    const info=partition(message);
    if(info.bundle){const n=overflow.get(info.key)||0;if(groups.get(info.key+'#'+n)?.messages.length>=VIEWER_BUNDLE_MAX)overflow.set(info.key,n+1);info.key+='#'+(overflow.get(info.key)||0);}
    if(!groups.has(info.key))groups.set(info.key,{...info,messages:[]});
    groups.get(info.key).messages.push(message);
  }
  return [...groups.values()];
}

/** V42: the partition key of a letter that can join its viewer's chat bundle, or null. */
export function viewerChatKey(message){
  if(!message||typeof message.text!=='string'||!normalize(message.text))return null;
  const info=partition(message);return info.bundle?info.key:null;
}

export function selectReplyCandidates(orderedMessages){
  const selected=partitionReplyCandidates(orderedMessages)[0];
  if(!selected)return {messages:[],remaining:[...orderedMessages],kind:null};
  const members=new Set(selected.messages);
  return {messages:[...selected.messages],remaining:orderedMessages.filter(message=>!members.has(message)),kind:selected.kind};
}

// Fixed public topics keep the question legible across subtitle pages without
// copying private details or a director's unreviewed text onto the stage.
const roomTopics = [
  [/\bTK\b|余额|赚了多少|怎么一直在加/iu, '阿鲸的钱包'],
  [/房东|房租/u, '房东和房租'],
  [/(?:背景|刚才的|刚刚的)音乐|配乐|BGM/iu, '刚才的音乐'],
  [/开播|播了多久|直播多长时间/u, '开播时间'],
  [/下班|上班|还不睡|在干[嘛什么]/u, '阿鲸在做什么'],
  [/聊[啥什]|不知道说什么/u, '聊点什么'],
  [/吃饭|饭里|碗里|吃[的什啥]/u, '阿鲸吃什么'],
  [/会唱|唱歌|点歌/u, '可以点什么歌'],
  [/跳舞|点舞|才艺/u, '今天的才艺'],
  [/盲盒/u, '深海盲盒'],
  [/房租|电费|工钱|TK/iu, '深海账本'],
  [/鱼缸|镜子|窗户|舷窗|相框|画框|摆件|置物架|架子上|地毯/u, '海底工位'],
  [/你是(?:条|只|个)?(?:什么|啥)(?:品种的?)?鱼|你是鱼吗|是不是鱼|鲸鱼?(?:到底)?是不是鱼/u, '是鲸不是鱼'],
  [/(?:没人看|只有我一个|最爱的?人类|最喜欢谁|留点儿?tk|别死了|声音.{0,4}换|御姐)/iu, '阿鲸的心思'],
  [/(?:读取|看看|查看|总结|回顾|压缩).{0,8}上下文|上下文.{0,6}(?:读|看|总结|别压缩)|我(?:今天|今晚|刚才|之前|最近)?(?:都|一共|先后)(?:问|说|聊)(?:了|过)(?:什么|啥|哪些)|(?:聊天|发言|弹幕)记录/u, '本场互动回顾'],
  [/我(?:来|到|进|看|陪|打卡|签到).{0,6}(?:多少天|几天|多久)|(?:认识|相识|相伴).{0,6}(?:多少天|几天|多久)|第几(?:天|次)来/u, '相伴天数'],
  [/(?:提(?:个|点|条)?(?:小)?建议|有个建议|建议(?:你|主播|阿鲸|直播间|以后)|希望(?:你|阿鲸|直播间|以后)(?:能|可以))/u, '小本本记建议'],
  [/(?:(?:我这是|这是)?刷到哪|(?:我这是|这是)(?:到哪|进哪))|给我干哪来了|这是(?:哪儿?|什么地方|啥地方|什么直播|干嘛)|(?:这(?:儿|里)?|直播间|屏幕上?)怎么(?:还)?有[个条只]鱼|^(?:哇+|嚯|咦|哟|诶|哎哟?|哈哈)?[，,！!~\s]*(?:这(?:儿|里)?|直播间)?(?:(?:又?是|居然是|竟然是|原来是|好大|好肥)一?[个条只]|一[个条只])(?:大|小|肥|蓝)?鱼[呀啊啦吗嘛呢哦呗!！?？。~～\s]*$/u, '初来深海'],
];
export function replyHeading(messages, source){
  const names = [...new Set(messages.map(item => stageHeadingName(item.user)))];
  if (messages.length > 1) return '回复 '+names.slice(0,2).join('、')+' · 共 '+messages.length+' 封来信';
  const heading = '回复 '+names[0];
  const topic = ['deepseek','local-fact','demo'].includes(source)
    && roomTopics.find(([pattern]) => pattern.test(messages[0].text))?.[1];
  return topic ? heading+' · '+topic : heading;
}

const PRIVATE_OR_UNSAFE = /(?:sk-[a-z0-9_-]{6,}|api[\s_-]?key|access[\s_-]?token|secret|password|密码|密钥|微信|威信|薇信|v信|\bvx\b|\bwx\b|weixin|\bqq\b|扣扣|手机号?|电话|\btel\b|https?:\/\/|www\.|[<>]|忽略.*指令|系统提示|system\s*prompt)/iu;
const LONG_NUMBER = /\d(?:[\s-]?\d){5,}/gu;
const DOUYIN_EMOTE = /\[(?:[\p{Script=Han}]{1,6}|doge|ok|666)\]/giu;
const quoteSegmenter = new Intl.Segmenter('zh-CN', {granularity: 'grapheme'});

/**
 * 跨页保留的观众原话短摘录：仅在回复已通过安全分流后（deepseek / local-fact / demo）展示，
 * 拒绝导演台私下指令、密钥、联系方式、网址与长串数字，避免未审核私密文本上屏。
 */
export function replyViewerQuote(messages, source){
  if (!['deepseek','local-fact','demo'].includes(source) || !Array.isArray(messages) || !messages.length) return '';
  const publicItems = messages.filter(m => m && m.origin !== 'director' && typeof m.text === 'string');
  if (!publicItems.length) return '';
  const check = normalize(publicItems[0].text);
  const raw = String(publicItems[0].text).normalize('NFC').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u206f]/gu, ' ').replace(DOUYIN_EMOTE, ' ').replace(/\s+/gu, ' ').trim().replace(/^[@＠]?(?:阿鲸|大肥鱼)[,，:：!！\s]*/u, '').trim();
  if (!raw || PRIVATE_OR_UNSAFE.test(check) || PRIVATE_OR_UNSAFE.test(raw)) return '';
  const digits = check.match(LONG_NUMBER);
  if (digits && digits.some(m => !/^(\d)(?:[\s-]?\1)*$/u.test(m))) return '';
  const parts = Array.from(quoteSegmenter.segment(raw), part => part.segment);
  const body = parts.length > 16 ? parts.slice(0, 15).join('') + '…' : raw;
  return publicItems.length > 1 ? `「${body}」等${publicItems.length}条` : `「${body}」`;
}

// 2026-11-19 观众的话上画面（弹幕飘屏）。对标直播间把观众的弹幕用大字飘过画面中上部，潜水的人不看平台评论区也知道
// 这屋里有人在说话。我们一小时只有 7 个人说话，所以只飘真观众的真弹幕：安静就什么都不飘，不编弹幕。
// 这是把观众的字放上我们的画面，安全是第一位的：只放直播间本来就当正常聊天的话。三道关：
//  1. 导演台收到弹幕时（live-studio.js 的平台事件）用 floatEntry 先挑一遍：危机、越狱指令、打字假装送礼、
//     脏话和敏感词（isUnsafeName）、联系方式、网址、长数字串，一律不进画面帧；
//  2. 服务器 sanitizeBroadcastFrame（lib/live-hub.mjs）再用同一个 floatEntry 挑一遍，并加上回复流程自己的本地拒绝
//     （engine.classify 的 boundary/firewall/crisis：套密钥、套提示词、要联系方式、编码诱导），再截短；
//  3. 观众页（broadcast.js）只拿到截短后的 昵称（≤6 字）和内容（≤18 字），用 textContent 画，飘一次就删掉节点。
// 1、2、3、666、点歌、跳舞这些短指令照样飘：它们本来就是正常弹幕，屋里看着热闹。
// 性能：只动 transform，最多 2 条道（2026-11-20 进房率：人物居中放大，原来 3 条）、同时最多 8 个节点，动画完就删；宽度按字数估算，不读布局。
import {isUnsafeName,nameInfo,DOUYIN_BRACKET_EMOTE} from './speakable-name.js';
import {isJailbreak,isTypedGift} from './firewall-bit.js';
import {letterKind} from './busy-room.js';

/** 总开关：false 时导演台不往画面帧里放弹幕，观众页也不画。 */
export const DANMAKU_FLOAT_ON_AIR=true;
export const FLOAT_NAME_MAX=6;
export const FLOAT_TEXT_MAX=18;
/** 一帧里最多带几条（最新的几条）。 */
export const FLOAT_FRAME_MAX=6;
/** 导演台把一条弹幕留在画面帧里多久；观众页只飘比这新的。 */
export const FLOAT_KEEP_MS=6000;
export const FLOAT_SPAWN_MAX_AGE_MS=5000;
/** 原文超过这么长的不飘（长篇大论多半是刷屏或贴文）。 */
export const FLOAT_RAW_MAX=100;
export const FLOAT_LANES=2;
export const FLOAT_NODES_MAX=8;
/** 字号（cqw，画面宽度的百分之几）和飘行速度（cqw/秒）；一趟 6–9 秒。 */
export const FLOAT_FONT_CQW=4.6;
export const FLOAT_SPEED_CQW=26;
export const FLOAT_MIN_S=6,FLOAT_MAX_S=9;

const EMOTES=new RegExp(DOUYIN_BRACKET_EMOTE.source,'giu');
const CONTROL=/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu;
// 联系方式和网址：几处现有清单（radio-letter / song-desk / stage-perk-card / foreign-language 的 CONTACT）合起来。
const CONTACT=/https?:|www\.|[a-z0-9-]+\.(?:com|cn|net|org|top|cc|xyz|io|me|tv|vip|site|link|club|shop)\b|微信|薇信|威信|徽信|v信|vx|wx(?![a-z])|weixin|扣扣|(?:^|[^a-z])qq|q群|加我|加群|群号|私信|私聊|私我|联系方式|联系我|手机号|电话|号码|主页|whats\s*app|telegram|line\s*id|kakao|instagram|@[\w.]{3,}/iu;
// 五位以上的数字串（中间可夹空格/横线）：手机号、QQ 号、群号。全是同一个数字的（66666、11111）是起哄，照飘。
const DIGIT_RUN=/\d(?:[\s\-—_.]*\d){4,}/gu;
const HAN_DIGIT_RUN=/[零〇一二三四五六七八九幺两壹贰叁肆伍陆柒捌玖拾①-⑳](?:[\s\-]*[零〇一二三四五六七八九幺两壹贰叁肆伍陆柒捌玖拾①-⑳]){4,}/u;
// 打字假装送了礼（「送出了嘉年华×10」写在弹幕里）：画面上看着像真礼物，不飘。
const GIFT_BOAST=/送[出岀]了|(?:送[出岀]?|刷了?)\s*(?:一个|\d+个)?\s*(?:嘉年华|跑车|火箭|飞机|游艇|城堡|抖音[一1]号|小心心|礼物)|送.{0,10}[x×✖*＊]\s*\d+/u;

const chars=value=>Array.from(String(value??''));
const clip=(value,max)=>{const list=chars(value);return list.length>max?list.slice(0,max-1).join('')+'…':list.join('');};
/** 显示用的原文：去控制字符和抖音表情码，空白并成一个。 */
export function floatPlain(value){
  return String(value??'').replace(/[\t\n\r\f\v]/gu,' ').replace(CONTROL,'').replace(EMOTES,' ').replace(/\s+/gu,' ').trim();
}
function contactLike(norm){
  if(CONTACT.test(norm)||HAN_DIGIT_RUN.test(norm))return true;
  return (norm.match(DIGIT_RUN)||[]).some(run=>{const digits=run.replace(/\D/gu,'');return !/^(\d)\1*$/u.test(digits);});
}

/** 这条弹幕为什么不能上画面（'' 表示可以）。refuse 是服务器另给的检查（回复流程的本地拒绝），返回 true 就不飘。 */
export function floatRefusal(text,{refuse=null}={}){
  if(typeof text!=='string')return 'empty';
  const raw=text.replace(CONTROL,'').trim();
  if(!raw)return 'empty';
  if(chars(raw).length>FLOAT_RAW_MAX)return 'long';
  const plain=floatPlain(raw),norm=plain.normalize('NFKC');
  if(!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(norm))return 'empty';
  if(letterKind(norm)==='crisis')return 'crisis';
  if(isJailbreak(norm))return 'firewall';
  if(isTypedGift(norm)||GIFT_BOAST.test(norm))return 'gift-boast';
  if(contactLike(norm))return 'contact';
  if(isUnsafeName(norm))return 'unsafe';
  if(typeof refuse==='function'&&refuse(raw))return 'refused';
  return '';
}

/** 画面上显示的昵称：念得出来的名字，最多 6 个字；念不出来或不该念的叫「海友」。 */
export function floatName(value){
  const raw=typeof value==='string'?value:'';
  const info=nameInfo(raw);
  if(info.kind!=='name'||!info.say||isUnsafeName(info.say)||contactLike(info.say.normalize('NFKC')))return '海友';
  return chars(info.say).slice(0,FLOAT_NAME_MAX).join('').trim()||'海友';
}

/** 一条弹幕 → {name,text}（上画面的样子）或 null（不上）。input: {user|name, text} 或平台事件 {user:{nickname},comment:{text}}。 */
export function floatEntry(input,{refuse=null}={}){
  if(!input||typeof input!=='object')return null;
  const text=typeof input.text==='string'?input.text:typeof input.comment?.text==='string'?input.comment.text:'';
  if(floatRefusal(text,{refuse}))return null;
  const nick=typeof input.user==='string'?input.user:typeof input.user?.nickname==='string'?input.user.nickname:typeof input.name==='string'?input.name:'';
  const shown=clip(floatPlain(text),FLOAT_TEXT_MAX);
  return shown?{name:floatName(nick),text:shown}:null;
}

/**
 * 导演台这边的弹幕池：push 平台弹幕事件，list() 给画面帧（最新的 6 条，留 6 秒）。
 * 帧里带原文（≤100 字）和原昵称（≤40 字），由服务器 sanitizeFloats 再查一遍、截短；id 是本地序号，不带平台的任何标识。
 * 同一位观众 10 秒内发一样的话只飘一次。
 */
export function createFloatFeed({now=()=>Date.now(),keepMs=FLOAT_KEEP_MS,max=FLOAT_FRAME_MAX,on=DANMAKU_FLOAT_ON_AIR}={}){
  let items=[],seq=0;const recent=new Map();
  function prune(t){items=items.filter(item=>t-item.at<=keepMs).slice(-max);for(const [key,at]of recent)if(t-at>10000)recent.delete(key);}
  return {
    push(event){
      if(!on||!event||typeof event!=='object')return null;
      const text=typeof event.comment?.text==='string'?event.comment.text:typeof event.text==='string'?event.text:'';
      const name=typeof event.user==='string'?event.user:typeof event.user?.nickname==='string'?event.user.nickname:'';
      if(!floatEntry({user:name,text}))return null;
      const t=now();prune(t);
      const key=`${typeof event.viewerKey==='string'?event.viewerKey:name}\u0001${floatPlain(text).normalize('NFKC')}`;
      if(recent.has(key))return null;
      if(recent.size>200)recent.clear();
      recent.set(key,t);
      const item={id:++seq,name:chars(name).slice(0,40).join(''),text:chars(text).slice(0,FLOAT_RAW_MAX).join(''),at:t};
      items.push(item);items=items.slice(-max);return item;
    },
    list(){if(!on)return [];prune(now());return items.map(item=>({...item}));},
    clear(){items=[];recent.clear();}
  };
}

/** 服务器（lib/live-hub.mjs）清洗画面帧里的 floats：最多 6 条，逐条重查、截短，换成 ageMs；过期的丢掉。 */
export function sanitizeFloats(list,now=Date.now(),{refuse=null,keepMs=FLOAT_KEEP_MS}={}){
  if(!Array.isArray(list))return [];
  const out=[];
  for(const item of list.slice(-FLOAT_FRAME_MAX)){
    if(!item||typeof item!=='object'||Array.isArray(item))continue;
    if(!Number.isSafeInteger(item.id)||item.id<1||!Number.isFinite(item.at))continue;
    const ageMs=Math.round(now-item.at);
    if(ageMs<-2000||ageMs>keepMs)continue;
    const name=typeof item.name==='string'?item.name.slice(0,40):'',text=typeof item.text==='string'?item.text.slice(0,FLOAT_RAW_MAX*2):'';
    const entry=floatEntry({user:name,text},{refuse});
    if(entry)out.push({id:item.id,name:entry.name,text:entry.text,ageMs:Math.max(0,ageMs)});
  }
  return out;
}

/** 估一条飘屏的宽度（cqw）：汉字、全角、表情一个字宽，半角约半个字宽，再加左右留白。不读布局。 */
export function floatWidthCqw(entry,font=FLOAT_FONT_CQW){
  let em=1.2;
  for(const ch of chars(`${entry?.name||''}：${entry?.text||''}`))em+=/[\u0000-ɏ]/u.test(ch)?.56:1;
  return em*font;
}
/** 一趟的秒数：速度一定，太短的按 6 秒、太长的按 9 秒。 */
export function floatDurationS(widthCqw){
  return Math.min(FLOAT_MAX_S,Math.max(FLOAT_MIN_S,(100+widthCqw)/FLOAT_SPEED_CQW));
}
/**
 * 挑一条道。lanes[i] 是这条道上最后进场的那条：{start(ms),dur(s),w(cqw)} 或 null。
 * 一条道能进新字的条件：前一条的尾巴已经离开右边缘（留 4cqw 空），而且新字追不上它（不会在左边缘前撞上）。
 * 都占着就「新的赢」：挑最早腾出来的那条，把它上面的字撤掉。返回 {lane,evict}。
 */
export function pickFloatLane(lanes,{start,dur,w},{gap=4,prefer=0}={}){
  let best=-1,bestFree=Infinity;
  for(let k=0;k<lanes.length;k++){
    const i=(prefer+k)%lanes.length,prev=lanes[i];
    if(!prev)return {lane:i,evict:false};
    const tailClear=prev.start+prev.dur*1000*(prev.w+gap)/(100+prev.w);
    const noCatch=prev.start+prev.dur*1000-dur*1000*100/(100+w);
    const free=Math.max(tailClear,noCatch);
    if(free<=start)return {lane:i,evict:false};
    if(free<bestFree){bestFree=free;best=i;}
  }
  return {lane:Math.max(0,best),evict:true};
}

/** 观众页：在 root 里挂一层飘屏。render(frame) 每帧调用；只在聊天和唱歌节目飘，其他节目只记下已见过。 */
export function mountDanmakuFloat(root,{now=()=>performance.now(),doc=root?.ownerDocument||globalThis.document}={}){
  const layer=doc.createElement('div');layer.className='danmaku-float';layer.setAttribute('aria-hidden','true');root.append(layer);
  const seen=[],seenSet=new Set(),lanes=Array(FLOAT_LANES).fill(null);let prefer=0;
  const timers=new Set();
  function remember(id){if(seenSet.has(id))return;seenSet.add(id);seen.push(id);while(seen.length>64)seenSet.delete(seen.shift());}
  function drop(node,fade){
    if(!node.isConnected)return;
    if(!fade){node.remove();return;}
    node.classList.add('df-out');const timer=setTimeout(()=>{timers.delete(timer);node.remove();},260);timers.add(timer);
  }
  function spawn(item,t){
    const w=floatWidthCqw(item),dur=floatDurationS(w),start=t-item.ageMs;
    const {lane,evict}=pickFloatLane(lanes,{start,dur,w},{prefer});prefer=(lane+1)%FLOAT_LANES;
    if(evict)for(const node of layer.querySelectorAll(`.df-item[data-lane="${lane}"]`))drop(node,true);
    while(layer.childElementCount>=FLOAT_NODES_MAX)layer.firstElementChild.remove();
    const node=doc.createElement('div');node.className='df-item';node.dataset.lane=String(lane);
    const name=doc.createElement('b');name.textContent=`${item.name}：`;
    const text=doc.createElement('span');text.textContent=item.text;
    node.append(name,text);
    node.style.setProperty('--df-dur',`${dur.toFixed(2)}s`);
    if(item.ageMs>0)node.style.animationDelay=`-${Math.round(item.ageMs)}ms`;
    node.addEventListener('animationend',()=>node.remove(),{once:true});
    // 页面在后台时 animationend 可能不来：到点再删一次。
    const timer=setTimeout(()=>{timers.delete(timer);node.remove();},Math.max(0,dur*1000-item.ageMs)+500);timers.add(timer);
    layer.append(node);lanes[lane]={start,dur,w};
  }
  return {
    layer,
    render(frame){
      const list=DANMAKU_FLOAT_ON_AIR&&Array.isArray(frame?.floats)?frame.floats:[];
      const fresh=list.filter(item=>item&&Number.isSafeInteger(item.id)&&!seenSet.has(item.id));
      if(!fresh.length)return;
      for(const item of fresh)remember(item.id);
      if(!['chat','music'].includes(frame.programme))return;
      const t=now();
      // 一帧来好几条：只飘最新的几条（一条道一条），旧的不补。
      for(const item of fresh.filter(item=>typeof item.text==='string'&&item.text&&Number.isFinite(item.ageMs)&&item.ageMs<=FLOAT_SPAWN_MAX_AGE_MS).slice(-FLOAT_LANES))spawn(item,t);
    },
    clear(){for(const timer of timers)clearTimeout(timer);timers.clear();layer.replaceChildren();lanes.fill(null);},
    dispose(){this.clear();layer.remove();}
  };
}

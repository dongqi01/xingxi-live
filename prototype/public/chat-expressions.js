// 聊天循环片上的表情层（2026-11-18）。聊天画面是三条透明循环片加几个动作片段，3D 小人那一层被藏起来，
// 每句回复选好的表情（pose.expressionId，E01–E17）观众一直看不到：疑问、得意、慌张、害羞在画面上都是同一张笑脸。
// 这里按参考项目（Mesh Avatar Studio / AITuber OnAir，调研见 research/creative-watch/media/x-shinshin86/）的两个做法补上：
//   1. 表情叠在底层动作之上：循环片照常眨眼、张嘴，表情另起一层，淡入淡出，不换片、不跳。
//      这一层画的是漫画符号（问号、汗滴、爱心、星星、怒气、腮红……），位置按循环片里头部的实测范围摆（头顶 41%–42.5%，左右 29%–72%）。
//   2. 情绪带一下身体反应：整个人物以脚底为支点轻轻歪一下、弹一下、抖一下（只动人物，房间不动）。
// 触发：帧里表情换了，或者同一个表情又做了一个新动作（pose.actionSerial 变了）。打开页面的第一帧只记基线，不播。
// 同一种符号说话时 12 秒内、没人说话时 40 秒内只出一次；桌前干活（读信、按计算器）那几步在循环片里看不见，没在说话就不配符号。
// 不是聊天画面、循环片没上、加餐特写、盲盒变身、动作片段正在播或正在读文件准备播，都不出（动作片段自己就是表情），已经在播的立刻撤掉。
// 生气、委屈、害羞有专属动作片段（chat-gestures.js 的 expressions），片段能播就播片段；片段还在 45 秒间隔里时，才由这里的符号顶上。
// 2026-11-18 第三步 氛围特效：动作片段在播时符号层是藏起来的（头在动，贴不住）。片段本身只有人，没有漫画效果，
// 所以另起一层 #chat-loop-aura：按正在播的片段，在人物两侧和头顶上方（不贴脸、不贴头）飘爱心、闪星星、开小花、冒问号……片段一停就撤。
// 哪条片段配哪种：CLIP_AURAS；画在 AURA_ART（坐标是 180×320 的 9:16 画面：头发左右 52–130，头顶 131，脚底 290）。
import {isChatLoopFrame,isMouthMoving,isThinkingFrame} from './stage-loops.js';

// 总开关：关掉就整层不出（循环片、动作片段不受影响）。网址带 ?originals 的老画面本来就不出。
export const CHAT_MARKS_ON_AIR=true;
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
// mark：头边的符号；blush：两颊腮红；react：身体反应（chat-expressions.css 里的 cr-*）；ms：整段多长。
const PLANS=freeze({
  E02:{mark:'dots',blush:false,react:'',ms:3400},          // 无语
  E03:{mark:'anger',blush:false,react:'huff',ms:3200},     // 生气鼓脸
  E04:{mark:'sweat',blush:true,react:'sway',ms:3600},      // 害羞
  E05:{mark:'glint',blush:false,react:'proud',ms:2800},    // 得意
  E06:{mark:'sigh',blush:false,react:'droop',ms:3800},     // 累
  E07:{mark:'panic',blush:false,react:'startle',ms:3000},  // 慌张
  E08:{mark:'gloom',blush:false,react:'droop',ms:4000},    // 委屈
  E09:{mark:'flowers',blush:false,react:'bounce',ms:3400}, // 大笑
  E10:{mark:'sleep',blush:false,react:'',ms:4400},         // 打瞌睡
  E12:{mark:'',blush:true,react:'',ms:3800},               // 温柔
  E13:{mark:'question',blush:false,react:'tilt',ms:3400},  // 疑问
  E14:{mark:'flowers',blush:true,react:'bounce',ms:3400},  // 开心
  E15:{mark:'sparkle',blush:false,react:'perk',ms:3200},   // 眼睛一亮
  E16:{mark:'hearts',blush:true,react:'sway',ms:4000},     // 心动
  E17:{mark:'dizzy',blush:false,react:'wobble',ms:3800},   // 晕
});
export const EXPRESSION_MARKS=PLANS;
/** 这个表情配什么：返回 {mark,blush,react,ms}，平静脸（E01、E11）和不认识的编号返回 null。 */
export const expressionMarkFor=id=>typeof id==='string'&&Object.hasOwn(PLANS,id)?PLANS[id]:null;
export const MARK_SPEECH_GAP_MS=12000,MARK_QUIET_GAP_MS=40000;
/** 嘴停了、信读完了之后这么久以内还算「正在聊」。 */
export const MARK_CONTEXT_MS=8000;
/** 刚出来的符号至少露这么久，回复里一句一换脸时不闪。 */
export const MARK_MIN_SHOW_MS=1200;
const DESK_ACTIONS=new Set(['read_letter','calculator']);

const STAR='M0-10Q1.6-1.6 10 0 1.6 1.6 0 10-1.6 1.6-10 0-1.6-1.6 0-10Z';
const HEART='M0 7C-11-1-6-9 0-4 6-9 11-1 0 7Z';
const DROP='M0-9C5-1 8 3.5 8 8A8 8 0 1 1-8 8C-8 3.5-5-1 0-9Z';
const drop=`<path class="cm-halo" d="${DROP}"/><path class="cm-drop" d="${DROP}"/><path class="cm-shine" d="M-4 8.5A4 4 0 0 0-1 12.4"/>`;
const star=(x,y,scale,extra='')=>`<g transform="translate(${x} ${y}) scale(${scale})"><path class="cm-star ${extra}" d="${STAR}"/></g>`;
const heart=(x,y,scale,delay)=>`<g transform="translate(${x} ${y}) scale(${scale})"><path class="cm-heart cm-rise ${delay}" d="${HEART}"/></g>`;
const flower=(x,y,scale,tint,delay)=>`<g transform="translate(${x} ${y}) scale(${scale})"><g class="cm-spin ${delay}">${[0,72,144,216,288].map(a=>`<circle class="cm-petal ${tint}" r="3.5" cx="0" cy="-4.7" transform="rotate(${a})"/>`).join('')}<circle class="cm-pistil" r="2.6"/></g></g>`;
const fling=(x,y,turn,scale,delay)=>`<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})"><g class="cm-fling ${delay}">${drop}</g></g>`;
const orbit=begin=>`<g><animateMotion dur="1.5s" begin="${begin}" repeatCount="indefinite" path="M-28 0a28 8 0 1 0 56 0a28 8 0 1 0-56 0"/><path class="cm-star" d="${STAR}" transform="scale(.62)"/></g>`;
const svg=(kind,box,body)=>`<svg class="cm cm-${kind}" viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;
// 每种符号一小段写死的 SVG（没有脚本、没有外链、没有事件属性），位置和动画在 chat-expressions.css。
const ART=freeze({
  question:svg('question','0 0 60 84','<g class="cm-wob"><text class="cm-glyph cm-ask" x="30" y="68" text-anchor="middle">?</text></g>'),
  sparkle:svg('sparkle','0 0 150 44',star(16,29,1.45,'cm-tw')+star(34,10,.7,'cm-tw cm-d2')+star(128,24,1.15,'cm-tw cm-d1')+star(112,8,.6,'cm-tw cm-d3')),
  hearts:svg('hearts','0 0 44 56',heart(12,46,1.25,'')+heart(29,34,.95,'cm-d1')+heart(17,18,.75,'cm-d2')),
  sweat:svg('sweat','-11 -12 22 34',`<g class="cm-slide">${drop}</g>`),
  panic:svg('panic','0 0 150 46','<path class="cm-shock-halo" d="M30 31 25 17M20 35 9 25M15 43 2 39"/><path class="cm-shock" d="M30 31 25 17M20 35 9 25M15 43 2 39"/>'+fling(118,28,32,.82,'')+fling(134,14,50,.66,'cm-d1')+fling(141,36,74,.58,'cm-d2')),
  anger:svg('anger','0 0 28 28','<g class="cm-throb"><path class="cm-vein-halo" d="M10 3Q11.5 10.5 3 10M18 3Q16.5 10.5 25 10M10 25Q11.5 17.5 3 18M18 25Q16.5 17.5 25 18"/><path class="cm-vein" d="M10 3Q11.5 10.5 3 10M18 3Q16.5 10.5 25 10M10 25Q11.5 17.5 3 18M18 25Q16.5 17.5 25 18"/></g>'),
  gloom:svg('gloom','0 0 44 32',[[4,20,''],[13,28,'cm-d1'],[22,16,'cm-d2'],[31,24,'cm-d3'],[40,13,'cm-d4']].map(([x,y,delay])=>`<path class="cm-rain ${delay}" pathLength="1" d="M${x} 2V${y}"/>`).join('')),
  sleep:svg('sleep','0 0 48 60','<text class="cm-glyph cm-z cm-z1" x="9" y="56" text-anchor="middle">Z</text><text class="cm-glyph cm-z cm-z2 cm-d1" x="22" y="40" text-anchor="middle">Z</text><text class="cm-glyph cm-z cm-z3 cm-d2" x="35" y="22" text-anchor="middle">Z</text>'),
  dots:svg('dots','0 0 56 18','<circle class="cm-dot" cx="9" cy="9" r="5.5"/><circle class="cm-dot cm-d1" cx="28" cy="9" r="5.5"/><circle class="cm-dot cm-d2" cx="47" cy="9" r="5.5"/>'),
  sigh:svg('sigh','0 0 52 30','<g class="cm-drift"><path class="cm-puff" d="M12 24a8 8 0 0 1 1.5-15.8A11 11 0 0 1 34 7.5a8.6 8.6 0 0 1 6 16.5Z"/></g>'),
  glint:svg('glint','0 0 44 44',`<g transform="translate(20 25) scale(1.7)"><path class="cm-star cm-flash" d="${STAR}"/></g>`+star(36,9,.55,'cm-tw cm-d2')),
  flowers:svg('flowers','0 0 150 46',flower(15,31,1.3,'cm-pink','')+flower(37,12,.9,'cm-cream','cm-d1')+flower(117,11,1,'cm-pink','cm-d2')+flower(136,31,1.3,'cm-white','cm-d3')),
  dizzy:svg('dizzy','-36 -15 72 30',orbit('0s')+orbit('-0.5s')+orbit('-1s')),
  blush:svg('blush','0 0 110 22','<defs><radialGradient id="cm-blush-fill"><stop offset="0" stop-color="#ff7f9f" stop-opacity=".62"/><stop offset=".6" stop-color="#ff8fab" stop-opacity=".3"/><stop offset="1" stop-color="#ff9fb8" stop-opacity="0"/></radialGradient></defs><ellipse class="cm-cheek" cx="19" cy="11" rx="17" ry="10"/><ellipse class="cm-cheek" cx="91" cy="11" rx="17" ry="10"/><path class="cm-hatch" d="M12 14.5 16 8M18.5 15 22.5 8.5M25 14.5 29 8M82 14.5 86 8M88.5 15 92.5 8.5M95 14.5 99 8"/>'),
});
export const MARK_ART=ART;

// ---- 氛围特效：跟着动作片段出 ----
const at=(x,y,scale,body)=>`<g transform="translate(${x} ${y}) scale(${scale})">${body}</g>`;
const aHeart=(x,y,scale,delay='')=>at(x,y,scale,`<path class="cm-heart cm-rise ${delay}" d="${HEART}"/>`);
const aStar=(x,y,scale,delay='')=>at(x,y,scale,`<path class="cm-star cm-tw ${delay}" d="${STAR}"/>`);
const aFlower=(x,y,scale,tint,delay='')=>at(x,y,scale,`<g class="cm-spin ${delay}">${[0,72,144,216,288].map(a=>`<circle class="cm-petal ${tint}" r="3.5" cx="0" cy="-4.7" transform="rotate(${a})"/>`).join('')}<circle class="cm-pistil" r="2.6"/></g>`);
const aFling=(x,y,turn,scale,delay='')=>`<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})"><g class="cm-fling ${delay}">${drop}</g></g>`;
const aGlyph=(x,y,scale,cls,char)=>at(x,y,scale,`<g class="${cls}"><text class="cm-glyph cm-ask" x="0" y="26" text-anchor="middle">${char}</text></g>`);
const aOrb=(x,y,r,tint,delay='')=>at(x,y,1,`<circle class="ca-orb ${tint} cm-rise ${delay}" r="${r}"/>`);
const aPuff=(x,y,scale,delay='')=>at(x,y,scale,`<g class="cm-rise ${delay}"><path class="cm-puff" d="M-14 9a8 8 0 0 1 1.5-15.8A11 11 0 0 1 8-7.5a8.6 8.6 0 0 1 6 16.5Z"/></g>`);
const aura=(kind,body)=>`<svg class="ca ca-${kind}" viewBox="0 0 180 320" preserveAspectRatio="none" aria-hidden="true" focusable="false">${body}</svg>`;
const AURAS=freeze({
  hearts:aura('hearts',aHeart(30,190,.78)+aHeart(20,158,.56,'cm-d2')+aHeart(40,134,.46,'cm-d3')+aHeart(151,186,.72,'cm-d1')+aHeart(161,150,.54,'cm-d3')+aHeart(142,126,.44,'cm-d2')),
  flutter:aura('flutter',aHeart(150,150,.5)+aHeart(160,128,.38,'cm-d2')+aHeart(28,146,.42,'cm-d1')+aStar(36,122,.34,'cm-d3')+aStar(146,116,.3,'cm-d1')),
  sparkles:aura('sparkles',aStar(27,152,.92)+aStar(42,120,.5,'cm-d2')+aStar(19,188,.52,'cm-d3')+aStar(153,142,.86,'cm-d1')+aStar(139,113,.46,'cm-d3')+aStar(162,180,.6,'cm-d2')),
  glint:aura('glint',at(148,134,1.5,`<path class="cm-star cm-flash" d="${STAR}"/>`)+aStar(162,112,.42,'cm-d2')+aStar(30,140,.5,'cm-d3')),
  flowers:aura('flowers',aFlower(26,152,1.25,'cm-pink')+aFlower(42,123,.85,'cm-cream','cm-d1')+aFlower(18,186,.9,'cm-white','cm-d3')+aFlower(154,146,1.15,'cm-white','cm-d2')+aFlower(140,117,.85,'cm-pink','cm-d3')+aFlower(163,182,.95,'cm-cream','cm-d1')),
  question:aura('question',aGlyph(150,118,.42,'cm-wob','?')+aGlyph(31,138,.24,'cm-wob','?')),
  shock:aura('shock',aGlyph(150,116,.42,'cm-pop','!')+'<path class="cm-shock-halo" d="M44 150 31 143M41 163 26 163M44 176 31 183"/><path class="cm-shock" d="M44 150 31 143M41 163 26 163M44 176 31 183"/>'),
  panic:aura('panic','<path class="cm-shock-halo" d="M44 150 31 143M41 163 26 163M44 176 31 183"/><path class="cm-shock" d="M44 150 31 143M41 163 26 163M44 176 31 183"/>'+aFling(141,132,34,.74)+aFling(154,150,58,.6,'cm-d1')+aFling(150,174,80,.52,'cm-d2')+aFling(40,128,-36,.6,'cm-d1')),
  zzz:aura('zzz',at(132,96,.9,'<text class="cm-glyph cm-z cm-z1" x="9" y="56" text-anchor="middle">Z</text><text class="cm-glyph cm-z cm-z2 cm-d1" x="22" y="40" text-anchor="middle">Z</text><text class="cm-glyph cm-z cm-z3 cm-d2" x="35" y="22" text-anchor="middle">Z</text>')),
  dots:aura('dots',at(136,128,.6,'<circle class="cm-dot" cx="9" cy="9" r="5.5"/><circle class="cm-dot cm-d1" cx="28" cy="9" r="5.5"/><circle class="cm-dot cm-d2" cx="47" cy="9" r="5.5"/>')),
  anger:aura('anger',at(140,122,.86,'<g class="cm-throb"><path class="cm-vein-halo" d="M10 3Q11.5 10.5 3 10M18 3Q16.5 10.5 25 10M10 25Q11.5 17.5 3 18M18 25Q16.5 17.5 25 18"/><path class="cm-vein" d="M10 3Q11.5 10.5 3 10M18 3Q16.5 10.5 25 10M10 25Q11.5 17.5 3 18M18 25Q16.5 17.5 25 18"/></g>')+aPuff(44,126,.4)+aPuff(36,112,.28,'cm-d2')),
  gloom:aura('gloom',[[28,126,13,''],[33,126,19,'cm-d1'],[38,126,11,'cm-d2'],[43,126,16,'cm-d3'],[140,122,16,'cm-d3'],[145,122,10,'cm-d1'],[150,122,18,'cm-d2'],[155,122,12,'']].map(([x,y,len,delay])=>`<path class="cm-rain ${delay}" pathLength="1" d="M${x} ${y}v${len}"/>`).join('')),
  warm:aura('warm',aOrb(28,180,7,'ca-rose')+aOrb(40,146,4.5,'ca-gold','cm-d2')+aOrb(20,150,3.4,'ca-rose','cm-d3')+aOrb(152,176,6.4,'ca-gold','cm-d1')+aOrb(161,144,4.2,'ca-rose','cm-d3')+aOrb(142,124,3.2,'ca-gold','cm-d2')+aHeart(150,150,.4,'cm-d4')+aHeart(32,128,.34,'cm-d1')),
});
export const AURA_ART=AURAS;
// 动作片段的编号 → 氛围特效。没写的片段（挥手、鞠躬、点头、摊手、伸懒腰）不配。
const CLIP_AURA_TABLE=freeze({
  angry:'anger',sad:'gloom',shy:'flutter',bashful:'flutter',
  puzzled:'question',proud:'glint',wink:'glint',happy:'flowers',giggle:'flowers',yawn:'zzz',hug:'warm',panic:'panic',starry:'sparkles',swoon:'hearts',deadpan:'dots',
  heart:'hearts',cheer:'sparkles',clap:'flowers',surprise:'shock',
});
export const CLIP_AURAS=CLIP_AURA_TABLE;
/** 这条片段配的氛围特效的名字，没有就是 null。 */
export const auraFor=clipId=>typeof clipId==='string'&&Object.hasOwn(CLIP_AURA_TABLE,clipId)?CLIP_AURA_TABLE[clipId]:null;
/**
 * 观众页用：layer 是 #chat-loop-aura（在 #chat-loop 里，排在动作片段之后）。clipId() 返回正在播的片段编号或 null。
 * render() 每帧调一次，放在动作片段的 render 之后：片段开始播就出它的特效，片段停了（或换了一条）就撤。
 */
export function mountChatAura(root,layer,{onAir=CHAT_MARKS_ON_AIR,clipId=()=>null}={}){
  let shown=null;
  if(!onAir)layer=null;
  const set=id=>{shown=id;const kind=auraFor(id);layer.innerHTML=kind?AURAS[kind]:'';layer.dataset.aura=kind||'';};
  if(layer)set(null);
  function render(){
    if(!layer)return false;
    const id=root.dataset.chatGesture==='on'?clipId()??null:null;
    if(id!==shown)set(id);
    return layer.dataset.aura!=='';
  }
  return {render,stop:()=>{if(layer&&shown!==null)set(null);},showing:()=>layer?layer.dataset.aura||null:null};
}
/** 这个表情的整段画面：符号加腮红。 */
export const markMarkup=plan=>plan?(plan.mark?ART[plan.mark]||'':'')+(plan.blush?ART.blush:''):'';

/**
 * 观众页用：layer 是 #chat-loop-marks（在 #chat-loop 里，动作片段播的时候 live-show-layout.css 会连它一起藏）。
 * render(frame) 每帧调一次，放在聊天循环和动作片段的 render 之后。root.dataset.chatReact 是当前的身体反应，空串是没有。
 * busy() 返回 true 表示动作片段正在读文件、马上要播（这时先不出符号，免得闪一下又被片段盖掉）。
 */
export function mountChatExpressions(root,layer,{onAir=CHAT_MARKS_ON_AIR,busy=()=>false,now=()=>globalThis.performance?.now?.()??Date.now(),speechGapMs=MARK_SPEECH_GAP_MS,quietGapMs=MARK_QUIET_GAP_MS,contextMs=MARK_CONTEXT_MS,minShowMs=MARK_MIN_SHOW_MS}={}){
  let expression=null,serial=null,active=null,speechAt=-Infinity;const lastShown=new Map();
  const clear=()=>{if(!active)return;active=null;layer.innerHTML='';layer.dataset.mark='';root.dataset.chatReact='';};
  const show=(id,plan,t)=>{
    const kind=plan.mark||'blush';
    layer.style?.setProperty?.('--cm-ms',`${plan.ms}ms`);
    layer.innerHTML=markMarkup(plan);layer.dataset.mark=kind;root.dataset.chatReact=plan.react;
    active={id,at:t,until:t+plan.ms};lastShown.set(kind,t);
  };
  if(!onAir)layer=null;
  if(layer){layer.dataset.mark='';root.dataset.chatReact='';}
  function render(frame){
    if(!layer)return false;
    const t=now(),pose=frame?.pose;
    const eligible=root.dataset.chatLoop==='on'&&isChatLoopFrame(frame)&&root.dataset.mealFace!=='on'&&root.dataset.chatGesture!=='on'&&busy()!==true&&!root.classList?.contains?.('bbf-on');
    if(eligible&&(isMouthMoving(frame)||isThinkingFrame(frame)))speechAt=t;
    const id=typeof pose?.expressionId==='string'?pose.expressionId:null,next=Number.isFinite(pose?.actionSerial)?pose.actionSerial:null;
    const changed=expression!==null&&id!==null&&(id!==expression||next!==null&&serial!==null&&next!==serial);
    if(id!==null)expression=id;
    if(next!==null)serial=next;
    if(active&&(!eligible||t>=active.until))clear();
    if(!eligible||!changed)return Boolean(active);
    const plan=expressionMarkFor(id);
    // 回到平静脸：正在播的让它自己播完（都只有三四秒）。
    if(!plan)return Boolean(active);
    if(active&&(active.id===id||t-active.at<minShowMs))return true;
    const talking=t-speechAt<=contextMs;
    if(!talking&&DESK_ACTIONS.has(pose.actionId))return Boolean(active);
    if(t-(lastShown.get(plan.mark||'blush')??-Infinity)<(talking?speechGapMs:quietGapMs))return Boolean(active);
    show(id,plan,t);
    return true;
  }
  return {render,stop:clear,showing:()=>active?.id??null};
}

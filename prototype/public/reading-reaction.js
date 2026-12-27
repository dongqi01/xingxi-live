// V32 读信反应 (live-room review 2026-11-08, operator: 「依次都去做优化」). While the model writes an answer
// (about two seconds, longer for a long letter) the stage used to show only 「来信收到了，让本鲸认真想一想」.
// Now she picks the letter up (read_letter), makes a face at it and, now and then, a short sound the way a
// host reacts to a comment before answering: 「哼哼～」 at a compliment, 「哈？」 at a jab, a soft 「嗯……」
// for someone having a hard time. Lines are voiced by the normal TTS and cached; nothing is invented about
// the letter, so the sounds never answer it.
import {letterKind} from './busy-room.js';

const COMPLIMENT=/可爱|好看|漂亮|好萌|萌死|声音好听|好好听|喜欢你|爱你|最棒|真棒|好厉害|你厉害|好美|仙女|宝藏|夸夸你|好甜/u;
const TEASE=/笨|丑|胖|跑调|肥鱼|傻|菜鸡|难听|垃圾|骗人|装什么|不行啊|就这/u;
// About her, not a film or a dish: 「有没有什么好看的电影推荐」 is a question.
const toHer=text=>(text.length<=8||/你|阿鲸|主播|鲸鲸|姐姐/u.test(text))&&!/推荐|哪里|哪个|什么|怎么|电影|剧集|追剧|菜/u.test(text);

export const REACTIONS=Object.freeze({
  compliment:Object.freeze({expressionId:'E05',lines:Object.freeze([{text:'哼哼～',voiceStyle:'shy'},{text:'嘿嘿……',voiceStyle:'shy'},{text:'哦？',voiceStyle:'lively'}])}),
  tease:Object.freeze({expressionId:'E02',lines:Object.freeze([{text:'哈？',voiceStyle:'lively'},{text:'嗯？？',voiceStyle:'lively'},{text:'啧。',voiceStyle:'lively'}])}),
  sad:Object.freeze({expressionId:'E12',lines:Object.freeze([{text:'嗯……',voiceStyle:'warm'}])}),
  newcomer:Object.freeze({expressionId:'E15',lines:Object.freeze([{text:'哟，新面孔？',voiceStyle:'lively'}])}),
  task:Object.freeze({expressionId:'E11',lines:Object.freeze([{text:'我看看。',voiceStyle:'gentle'}])}),
  question:Object.freeze({expressionId:'E11',lines:Object.freeze([{text:'嗯……',voiceStyle:'gentle'},{text:'这个嘛……',voiceStyle:'gentle'},{text:'我想想。',voiceStyle:'gentle'}])}),
  hello:Object.freeze({expressionId:'E14',lines:Object.freeze([])}),
  chat:Object.freeze({expressionId:'E13',lines:Object.freeze([{text:'嗯？',voiceStyle:'gentle'},{text:'诶？',voiceStyle:'lively'}])}),
});
/** Every line she may say while reading, for warming the voice cache. */
export const REACTION_LINES=Object.freeze([...new Map(Object.values(REACTIONS).flatMap(r=>r.lines).map(line=>[`${line.text}|${line.voiceStyle}`,line])).values()]);
// V37 断线不冷场: while a letter is tried again after the model could not be reached, she covers the few seconds
// herself, in her own world (the sea, the mailbox); nothing about what she runs on. Voiced from the cache only,
// like the reactions; the director warms the cache after the first answer of a show.
export const STALL_LINES=Object.freeze([
  Object.freeze({text:'等等，海底信号被浪冲断了一下……本鲸去捞一下线，马上回你。',voiceStyle:'lively',expressionId:'E07',actionId:'face_cover'}),
  Object.freeze({text:'这封信被海水泡糊了，我凑近再看一遍，稍等一下下。',voiceStyle:'gentle',expressionId:'E13',actionId:'read_letter'}),
  Object.freeze({text:'信箱卡住了，我拍两下……好，再等我一会儿。',voiceStyle:'lively',expressionId:'E04',actionId:'desk_slap'}),
]);
/** The stall as a glance for the stage: a face, a move, the caption and, with sound on, the line to voice. */
export function stallReaction(seed=0,{sound=true}={}){
  const line=STALL_LINES[Math.abs(Math.trunc(Number(seed)||0))%STALL_LINES.length];
  return {kind:'stall',expressionId:line.expressionId,actionId:line.actionId,text:line.text,line:sound?{text:line.text,voiceStyle:line.voiceStyle}:null};
}

/** Seconds between two reaction sounds: every answer opening with a sound is a tic. */
export const REACTION_GAP_MS=25000;

/** What kind of letter, for her first look: a hard day first, then a compliment, a jab, a newcomer… */
export function readingKind(messages=[]){
  const texts=(Array.isArray(messages)?messages:[]).map(m=>String(m?.text??'')).filter(Boolean);
  if(!texts.length)return null;
  const kinds=texts.map(letterKind);
  if(kinds.includes('crisis'))return null;
  if(kinds.includes('sad'))return 'sad';
  if(texts.length===1&&COMPLIMENT.test(texts[0])&&!TEASE.test(texts[0])&&toHer(texts[0]))return 'compliment';
  if(texts.length===1&&TEASE.test(texts[0])&&toHer(texts[0]))return 'tease';
  if(kinds.includes('newcomer'))return 'newcomer';
  if(kinds.includes('task'))return 'task';
  if(texts.length>1||kinds.includes('question'))return 'question';
  return kinds.every(kind=>kind==='hello')?'hello':'chat';
}

/**
 * Her look while reading: {kind, expressionId, actionId:'read_letter', line|null}, or null for a crisis
 * (the caring line comes at once, with nothing performed before it).
 * `sound`: whether a sound is allowed now (the caller keeps REACTION_GAP_MS); `last`: the text of the
 * previous sound, never said twice in a row; `seed` picks among the kind's lines.
 */
export function readingReaction(messages=[],{seed=0,sound=true,last=''}={}){
  const kind=readingKind(messages);if(!kind)return null;
  const {expressionId,lines}=REACTIONS[kind],choices=lines.filter(line=>line.text!==last);
  const line=sound&&choices.length?choices[Math.abs(Math.trunc(seed))%choices.length]:null;
  return {kind,expressionId,actionId:'read_letter',line};
}

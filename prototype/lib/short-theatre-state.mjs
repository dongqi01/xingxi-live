import {getLiveShortTheatreClip} from './live-theatre-catalog.mjs';

// These are the player's states, not a second transport state machine.
export const SHORT_THEATRE_STATES=Object.freeze(['idle','loading','ready','playing','waiting','paused','ended','stopped','failed','blocked','stale']);
const states=new Set(SHORT_THEATRE_STATES);
const terminal=new Set(['idle','stopped','failed','blocked']);
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const clean=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\u0000-\u001f\u007f]/u.test(value);
const id=value=>typeof value==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(value);
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
function playbackId(value){
 if(typeof value!=='string'||!/^[a-zA-Z0-9-]{8,80}(?::[1-9][0-9]{0,15})?$/.test(value))return false;
 const suffix=value.split(':')[1];return suffix===undefined||Number.isSafeInteger(Number(suffix));
}
const messages=Object.freeze({
 MEDIA_ERROR:'影片解码或传输失败',CLIP_MISMATCH:'影片尺寸或时长与验收版本不一致',
 PLAYBACK_STALLED:'影片长时间没有播放进度',AUTOPLAY_BLOCKED:'请点击播放以开启影片声音',
 ABORTED:'影片播放已停止',BUSY:'当前节目尚未让出声音',SEEK_FAILED:'影片无法重新定位',
 NO_CLIP:'请先载入已验收片段',DISPOSED:'播放器已关闭',READ_ONLY:'画面输出页不能开启声音'
});
function safeError(value,state){
 if(state==='blocked')return {code:'AUTOPLAY_BLOCKED',message:messages.AUTOPLAY_BLOCKED};
 if(state==='stopped')return {code:'ABORTED',message:messages.ABORTED};
 if(state!=='failed')return null;
 const code=object(value)&&Object.hasOwn(messages,value.code)?value.code:'MEDIA_ERROR';
 return {code,message:messages[code]};
}

function safeQueue(value,getClip){
 if(!object(value))return null;
 // Keep public programme identity only. Private viewer/message IDs and supplied
 // titles never cross into the audience output.
 const items=[],seen=new Set();
 for(const entry of (Array.isArray(value.items)?value.items:[]).slice(0,8)){
  if(!object(entry)||seen.has(entry.id))continue;
  let clip;try{clip=sanitizeReadyTheatreClip(getClip(entry.id),entry.id);}catch{continue;}
  if(!clip)continue;seen.add(clip.id);items.push({id:clip.id,title:clip.title});
 }
 return {pendingCount:items.length,next:items[0]||null,items};
}

// Only trusted application catalogue data is eligible. A frame cannot supply
// verification, an asset path, a title, or a replacement lookup function.
export function sanitizeReadyTheatreClip(clip,expectedId){
 if(!object(clip)||!id(clip.id)||clip.id!==expectedId||clip.status!=='ready'||!clean(clip.title,100)||!clean(clip.source,80))return null;
 if(typeof clip.url!=='string'||!/^\/theatre\/[a-zA-Z0-9_-]+\.(?:mp4|webm)$/.test(clip.url))return null;
 const v=clip.verification;
 if(!object(v)||v.decoded!==true||v.visualReviewed!==true||v.audioReviewed!==true||!finite(v.duration)||v.duration<=0||v.duration>3600||
   !Number.isSafeInteger(v.width)||v.width<1||v.width>8192||!Number.isSafeInteger(v.height)||v.height<1||v.height>8192||
   typeof v.sha256!=='string'||!/^[a-f0-9]{64}$/.test(v.sha256))return null;
 return {id:clip.id,title:clip.title,source:clip.source,url:clip.url,verification:{decoded:true,visualReviewed:true,audioReviewed:true,duration:v.duration,width:v.width,height:v.height,sha256:v.sha256}};
}

export function sanitizeShortTheatreState(value,{getClip=getLiveShortTheatreClip}={}){
 if(!object(value)||!states.has(value.state)||value.role!=='director'||!integer(value.revision)||!integer(value.sequence))return null;
 if(value.playbackId!==null&&!playbackId(value.playbackId))return null;
 const error=safeError(value.error,value.state);
 // stop() clears the selected clip. Preserve only its finite cancellation
 // cursor so an output can stop immediately, without reopening any asset.
 if(value.id===null&&terminal.has(value.state))return {id:null,playbackId:value.playbackId,revision:value.revision,sequence:value.sequence,state:value.state,currentTime:0,duration:0,playbackRate:1,role:'director',title:null,source:null,url:null,verification:null,error};
 if(!id(value.id)||!playbackId(value.playbackId)||!finite(value.currentTime)||!finite(value.playbackRate)||value.playbackRate<.5||value.playbackRate>2)return null;
 if(value.duration!==null&&(!finite(value.duration)||value.duration<0))return null;
 let clip;try{clip=sanitizeReadyTheatreClip(getClip(value.id),value.id);}catch{return null;}
 if(!clip)return null;
 return {id:clip.id,playbackId:value.playbackId,revision:value.revision,sequence:value.sequence,state:value.state,
   currentTime:clamp(value.currentTime,0,clip.verification.duration),duration:clip.verification.duration,playbackRate:value.playbackRate,role:'director',
   title:clip.title,source:clip.source,url:clip.url,verification:clip.verification,error,...(object(value.queue)?{queue:safeQueue(value.queue,getClip)}:{}),...(typeof value.credit==='string'&&value.credit?{credit:value.credit.replace(/[\u0000-\u001f]/gu,'').slice(0,24)}:{})};
}

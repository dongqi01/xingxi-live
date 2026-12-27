// 手机遥控台的服务端部分：一张写死的白名单，指令进队列，导演页随画面请求取走，执行完回报结果。
// 服务仍然只监听本机；手机经 tools/preview/lan-viewer.mjs --remote 进来，转发带着启动时领的会话密钥。
// 这里只管：会话密钥、指令校验、限速、队列、去重、过期、结果和手机上的净化状态。
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {REMOTE_KINDS,REMOTE_ID,isRemoteKind,cleanSay,cleanMarkNote} from '../public/remote-kinds.js';
import {getLiveStageClip as getStageClip,getLiveShortTheatreClip as getShortTheatreClip} from './live-theatre-catalog.mjs';
import {AI_DANCE_CLIPS} from '../public/ai-dance-library.js';
import {stageLightScene} from '../public/stage-light-scenes.js';

export const REMOTE_LIMITS=Object.freeze({perMinute:30,queue:20,expireMs:15000,reportMs:20000,seenIds:300,recent:5,infoMs:6000});
const sha=value=>createHash('sha256').update(String(value)).digest();
const clip=(value,max)=>typeof value==='string'?[...value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/gu,'').trim()].slice(0,max).join(''):'';
const count=(value,max=99)=>Number.isFinite(value)?Math.max(0,Math.min(max,Math.floor(value))):0;
const IDLE_THEATRE=new Set(['idle','ended','stopped','error']);

export function createRemoteControl({now=Date.now,newKey=()=>randomBytes(24).toString('hex'),limits={}}={}){
  const cap={...REMOTE_LIMITS,...limits};
  const key=newKey();
  const entries=new Map(),ids=[],stamps=[];let recent=[],info=null,infoAt=-Infinity;
  const labelOf=kind=>REMOTE_KINDS[kind]||'未知';
  function remember(id){ids.push(id);while(ids.length>cap.seenIds)entries.delete(ids.shift());}
  function finish(entry,ok,reason){
    if(entry.done)return;
    entry.done=true;entry.ok=ok;entry.reason=ok?'':clip(reason,40)||'没执行';entry.doneAt=now();
    recent.push({label:entry.label,ok:entry.ok,reason:entry.reason,at:entry.doneAt});recent=recent.slice(-cap.recent);
  }
  function sweep(){
    const t=now();
    for(const entry of entries.values()){
      if(entry.done)continue;
      if(!entry.taken&&t-entry.at>=cap.expireMs)finish(entry,false,'电脑上的导演页没响应');
      else if(entry.taken&&t-entry.takenAt>=cap.reportMs)finish(entry,false,'导演页没回报');
    }
  }
  const api={
    /** 转发启动时领；每次返回同一个，服务重启才换。只在内存里。 */
    sessionKey:()=>key,
    keyOk:value=>typeof value==='string'&&value.length<=200&&timingSafeEqual(sha(value),sha(key)),
    submit({id,kind,value,live}){
      sweep();
      if(typeof id!=='string'||!REMOTE_ID.test(id))return {status:400,body:{accepted:false,reason:'指令编号无效'}};
      if(!isRemoteKind(kind))return {status:400,body:{accepted:false,reason:'这个操作遥控台不支持'}};
      let clean='';
      if(kind==='say'){clean=cleanSay(value);if(clean===null)return {status:400,body:{accepted:false,reason:'这句话要 1 到 60 个字，不能带换行'}};}
      else if(kind==='mark-clip'){clean=cleanMarkNote(value);if(clean===null)return {status:400,body:{accepted:false,reason:'备注最多 40 个字，不能带换行'}};}
      else if(kind==='act'){if(typeof value!=='string'||!getStageClip(value)||getStageClip(value).status!=='ready')return {status:400,body:{accepted:false,reason:'没有这个才艺片段'}};clean=value;}
      else if(kind==='dance'){if(typeof value!=='string'||!AI_DANCE_CLIPS.some(c=>c.id===value&&c.status==='ready'))return {status:400,body:{accepted:false,reason:'没有这支舞蹈'}};clean=value;}
      else if(kind==='stage-light'){if(typeof value!=='string'||(value!=='toggle'&&value!=='off'&&!stageLightScene(value)))return {status:400,body:{accepted:false,reason:'没有这个灯光效果'}};clean=value;}
      else if(value!==undefined&&value!==null&&value!=='')return {status:400,body:{accepted:false,reason:'这个操作不带内容'}};
      if(entries.has(id))return {status:200,body:{accepted:true,duplicate:true}};
      const t=now();while(stamps.length&&t-stamps[0]>=60000)stamps.shift();
      if(stamps.length>=cap.perMinute)return {status:429,body:{accepted:false,reason:'发得太快了，等一会儿再按'}};
      const waiting=[...entries.values()].filter(e=>!e.done&&!e.taken).length;
      if(waiting>=cap.queue)return {status:429,body:{accepted:false,reason:'前面还有太多没执行的'}};
      stamps.push(t);
      const entry={id,kind,value:clean,label:labelOf(kind),at:t,taken:false,done:false};
      entries.set(id,entry);remember(id);
      if(!live){finish(entry,false,'没在直播');return {status:200,body:{accepted:false,reason:'没在直播'}};}
      return {status:200,body:{accepted:true}};
    },
    /** 导演页随画面请求取走待执行的指令（一次最多 5 条）。 */
    take(){
      sweep();const out=[];
      for(const entry of entries.values()){if(out.length>=5)break;if(!entry.done&&!entry.taken){entry.taken=true;entry.takenAt=now();out.push({id:entry.id,kind:entry.kind,...(entry.value?{value:entry.value}:{})});}}
      return out;
    },
    /** 导演页回报：done，或 refused:原因。只认取走过的指令。 */
    report(id,result){
      sweep();const entry=entries.get(id);
      if(!entry||!entry.taken||entry.done)return false;
      if(result==='done')finish(entry,true,'');
      else if(typeof result==='string'&&result.startsWith('refused:'))finish(entry,false,result.slice(8));
      else return false;
      return true;
    },
    result(id){
      sweep();const entry=typeof id==='string'?entries.get(id):null;
      if(!entry)return {state:'unknown'};
      if(!entry.done)return {state:entry.taken?'running':'queued'};
      return entry.ok?{state:'done'}:{state:'refused',reason:entry.reason};
    },
    recent(){sweep();return recent.map(r=>({label:r.label,ok:r.ok,reason:r.reason,at:r.at}));},
    /** 导演页随帧带来的小状态：只收这几个字段。 */
    setInfo(value){
      if(!value||typeof value!=='object'||Array.isArray(value))return;
      const story=value.story&&typeof value.story==='object'&&clip(value.story.label,12)?{label:clip(value.story.label,12),inSec:Number.isFinite(value.story.etaMs)?Math.max(0,Math.min(86400,Math.round(value.story.etaMs/1000))):0}:null;
      info={songs:count(value.songs),dances:count(value.dances),readySongs:count(value.readySongs,999),ktvMix:clip(value.ktvMix,12),patrolDue:value.patrolDue===true,quietMin:count(value.quietMin,999),story};infoAt=now();
    },
    /** 手机看到的状态：字段逐个挑出来，不带密钥、提示词、观众名字和弹幕。frame 是 sanitizeBroadcastFrame 之后的最新帧。 */
    status(frame){
      sweep();
      const live=!!frame;let kind='聊天',title='';
      if(frame){
        const theatreClip=frame.theatre?.id&&!IDLE_THEATRE.has(frame.theatre.state)?getShortTheatreClip(frame.theatre.id):null;
        if(frame.dance?.id){kind='舞蹈成片';title=clip(frame.dance.showTitle||frame.dance.title,30);}
        else if(theatreClip){kind=theatreClip.kind==='stage-clip'?'才艺片段':theatreClip.kind==='dance-mv'?'舞蹈成片':'其他';title=clip(theatreClip.title,30);}
        else if(frame.programme==='music'&&frame.songRequests?.current){kind='唱歌';title=clip(frame.songRequests.current.title,30);}
        else if(frame.programme&&frame.programme!=='chat'){kind=frame.programme==='music'?'唱歌':'其他';}
      }
      const fresh=info&&now()-infoAt<cap.infoMs?info:null,t=now();
      return {live,programme:{kind,title},songs:fresh?fresh.songs:0,dances:fresh?fresh.dances:0,
        readySongs:fresh?fresh.readySongs:0,ktvMix:fresh?fresh.ktvMix:'',patrolDue:fresh?fresh.patrolDue:false,quietMin:fresh?fresh.quietMin:0,
        story:fresh?.story||null,recent:recent.map(r=>({label:r.label,ok:r.ok,reason:r.reason,agoSec:Math.max(0,Math.round((t-r.at)/1000))}))};
    },
    clear(){entries.clear();ids.length=0;stamps.length=0;recent=[];info=null;}
  };
  return api;
}

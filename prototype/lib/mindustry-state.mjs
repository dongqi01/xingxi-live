import {open} from 'node:fs/promises';

// Only server construction/tests may override this path. Never take a path from
// an HTTP query/body. The game mod writes here via a sibling temporary file.
export const MINDUSTRY_STATE_FILE='./data/mindustry-state.json';
export const MINDUSTRY_STATE_MAX_BYTES=64*1024;
export const MINDUSTRY_STATE_TTL_MS=5000;
const STATUS=new Set(['menu','playing','paused','game-over']);
const EVENTS=new Set(['world-loaded','wave','game-over','state-change','reset']);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const finite=(value,min,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
const integer=(value,min,max=Number.MAX_SAFE_INTEGER)=>finite(value,min,max)&&Number.isSafeInteger(value);
const team=value=>value===null||integer(value,0,255);
const publicText=value=>typeof value==='string'&&value.length<=160&&!/[\u0000-\u001f\u007f-\u009f]/.test(value);
const messages={connected:'已连接 Mindustry 实时战况。',waiting:'等待 Mindustry 游戏状态。请先启动游戏和本地状态模组。',stale:'Mindustry 战况已过期，等待游戏重新同步。',fault:'Mindustry 状态暂时无法读取或格式无效，等待下一次同步。'};
const disconnected=reason=>({connected:false,reason,message:messages[reason],state:null,updated:false});
const connected=(state,updated=false)=>({connected:true,reason:'connected',message:messages.connected,state,updated});

/** Validate and copy only the game mod's bounded public fields. No coercion. */
export function sanitizeMindustryState(raw,now=Date.now()){
  try{
    if(!object(raw)||raw.schemaVersion!==1||raw.source!=='mindustry-mod'||!integer(now,0)||
       typeof raw.sessionId!=='string'||!UUID.test(raw.sessionId)||!integer(raw.sequence,1)||
       !integer(raw.observedAt,0,now)||!STATUS.has(raw.status)||typeof raw.gameOver!=='boolean'||!team(raw.playerTeam))return disconnected('fault');
    if(raw.status==='game-over'?(raw.gameOver!==true||typeof raw.won!=='boolean'):(raw.gameOver!==false||raw.won!==null))return disconnected('fault');
    if(raw.mapName!==null&&!publicText(raw.mapName))return disconnected('fault');
    const menu=raw.status==='menu',mapName=raw.mapName===null?null:raw.mapName.trim()||null;
    if(menu&&mapName!==null||!menu&&mapName===null)return disconnected('fault');
    const noWave=raw.wave===null&&raw.waveTimeSeconds===null;
    if(!noWave&&(!integer(raw.wave,0,1000000)||!finite(raw.waveTimeSeconds,0,86400)))return disconnected('fault');
    if(menu&&(!noWave||raw.core!==null))return disconnected('fault');
    let core=null;
    if(!menu){
      if(!object(raw.core)||!integer(raw.core.count,0,1024)||!finite(raw.core.health,0,1e12)||!finite(raw.core.maxHealth,0,1e12)||raw.core.health>raw.core.maxHealth)return disconnected('fault');
      const {count,health,maxHealth,ratio}=raw.core;
      if(count===0){if(health!==0||maxHealth!==0||ratio!==null)return disconnected('fault');}
      else if(maxHealth===0||!finite(ratio,0,1)||Math.abs(ratio-health/maxHealth)>1e-4)return disconnected('fault');
      core={count,health,maxHealth,ratio};
    }
    const sessionId=raw.sessionId.toLowerCase();
    let lastEvent=null;
    if(raw.lastEvent!==null){
      const event=raw.lastEvent;
      if(!object(event)||typeof event.id!=='string'||event.id.length>54||!EVENTS.has(event.type)||!integer(event.observedAt,0,raw.observedAt))return disconnected('fault');
      const eventId=event.id.toLowerCase(),prefix=`${sessionId}-`,counter=eventId.slice(prefix.length);
      if(!eventId.startsWith(prefix)||!/^\d{1,16}$/.test(counter)||counter.startsWith('0')||!integer(Number(counter),1))return disconnected('fault');
      lastEvent={id:eventId,type:event.type,observedAt:event.observedAt};
      if(Object.hasOwn(event,'winnerTeam')){
        if(event.type!=='game-over'||!team(event.winnerTeam))return disconnected('fault');
        lastEvent.winnerTeam=event.winnerTeam;
        if(raw.gameOver&&event.winnerTeam!==null&&raw.playerTeam!==null&&raw.won!==(event.winnerTeam===raw.playerTeam))return disconnected('fault');
      }
    }
    if(now-raw.observedAt>=MINDUSTRY_STATE_TTL_MS)return disconnected('stale');
    return connected({schemaVersion:1,source:'mindustry-mod',sessionId,sequence:raw.sequence,observedAt:raw.observedAt,status:raw.status,mapName,wave:raw.wave,waveTimeSeconds:raw.waveTimeSeconds,gameOver:raw.gameOver,won:raw.won,playerTeam:menu?null:raw.playerTeam,core,lastEvent});
  }catch{return disconnected('fault');}
}

/** A bounded envelope for the live hub; never copy caller-provided messages,
 * paths, error stacks or arbitrary extras. Recompute freshness on replay. */
export function sanitizeMindustryTelemetry(value,now=Date.now()){
  if(!object(value))return disconnected('waiting');
  if(value.connected!==true){
    const reason=['waiting','stale','fault'].includes(value.reason)?value.reason:'fault';
    return disconnected(reason);
  }
  const result=sanitizeMindustryState(value.state,now);
  if(result.connected)result.updated=value.updated===true;
  return result;
}

// JSON.parse intentionally comes first for full syntax/number parsing. This
// second bounded walk rejects duplicate keys (including escaped aliases), which
// JSON.parse alone would silently replace with the last value.
function parseFileJSON(text){
  const result=JSON.parse(text);let cursor=0;
  const whitespace=()=>{while(/\s/.test(text[cursor]||'')&&cursor<text.length)cursor++;};
  function string(){
    const start=cursor++;
    while(cursor<text.length){if(text[cursor]==='\\'){cursor+=2;continue;}if(text[cursor++]==='"')return JSON.parse(text.slice(start,cursor));}
    throw Error('invalid JSON');
  }
  function value(depth){
    if(depth>32)throw Error('JSON nesting limit');
    whitespace();const type=text[cursor];
    if(type==='"'){string();return;}
    if(type==='{'){
      cursor++;whitespace();const keys=new Set();
      while(text[cursor]!=='}'){
        whitespace();const key=string();if(keys.has(key))throw Error('duplicate JSON key');keys.add(key);
        whitespace();cursor++;value(depth+1);whitespace();if(text[cursor]===',')cursor++;else break;
      }
      cursor++;return;
    }
    if(type==='['){
      cursor++;whitespace();while(text[cursor]!==']'){value(depth+1);whitespace();if(text[cursor]===',')cursor++;else break;}cursor++;return;
    }
    while(cursor<text.length&&!/[\s,\]}]/.test(text[cursor]))cursor++;
  }
  value(0);return result;
}

export function createMindustryStateReader({filePath=MINDUSTRY_STATE_FILE,now=Date.now}={}){
  let queue=Promise.resolve(),sessionId=null,sequence=0,observedAt=-1,fingerprint=null;
  const retiredSessions=new Set();
  async function readOnce(){
    let file;
    try{
      file=await open(filePath,'r');
      const info=await file.stat();
      if(!info.isFile()||info.size>MINDUSTRY_STATE_MAX_BYTES)return disconnected('fault');
      // Bound the actual read too, so a non-atomic writer cannot grow past stat.
      const buffer=Buffer.alloc(MINDUSTRY_STATE_MAX_BYTES+1);let length=0;
      while(length<buffer.length){
        const {bytesRead}=await file.read(buffer,length,buffer.length-length,null);
        if(bytesRead===0)break;length+=bytesRead;
      }
      if(length>MINDUSTRY_STATE_MAX_BYTES)return disconnected('fault');
      const text=new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,length));
      const result=sanitizeMindustryState(parseFileJSON(text),now());
      if(!result.connected)return result;
      const state=result.state,nextFingerprint=JSON.stringify(state);
      if(state.sessionId===sessionId){
        if(state.sequence<sequence||state.observedAt<observedAt)return disconnected('fault');
        if(state.sequence===sequence){
          if(nextFingerprint!==fingerprint)return disconnected('fault');
          return result; // A normal repeated poll is connected, but not new data.
        }
      }else{
        if(retiredSessions.has(state.sessionId)||state.observedAt<observedAt)return disconnected('fault');
        if(sessionId){retiredSessions.add(sessionId);if(retiredSessions.size>32)retiredSessions.delete(retiredSessions.values().next().value);}
      }
      sessionId=state.sessionId;sequence=state.sequence;observedAt=state.observedAt;fingerprint=nextFingerprint;
      result.updated=true;return result;
    }catch(error){return disconnected(error?.code==='ENOENT'?'waiting':'fault');}
    finally{if(file)await file.close().catch(()=>{});}
  }
  return {
    // Serialize overlapping HTTP/SSE polls, so an older I/O completion can never
    // advance/revert the sequence after a newer completion. No old state cache.
    read(){const next=queue.then(readOnce,readOnce);queue=next.then(()=>undefined,()=>undefined);return next;},
  };
}

import {getDanceById,isRecordedDance} from './dance-library.js';
import {referenceDanceCue} from './reference-dance-cue.js';
import {loadReferenceDance} from './reference-dance-player.js';

const abortError=()=>Object.assign(Error('舞蹈准备已取消'),{name:'AbortError'});
function awaitForCaller(promise,signal){
  if(!signal)return promise;
  if(signal.aborted)return Promise.reject(abortError());
  return new Promise((resolve,reject)=>{
    const abort=()=>{cleanup();reject(abortError());},cleanup=()=>signal.removeEventListener('abort',abort);
    signal.addEventListener('abort',abort,{once:true});
    promise.then(value=>{cleanup();signal.aborted?reject(abortError()):resolve(value);},error=>{cleanup();reject(error);});
  });
}

// Baked performances own their meshes. Starting/stopping cannot leave the
// conversational/singing actor with a changed sleeve, hand texture or leg.
// V30: the replicated dances (sourceType video-replica) are played by the 3D maid dancer
// through the same entry/player interface (replica-dance-player.js, loaded on first use).
export function createReferenceDanceStage({scene,onActive=()=>{},onError=()=>{},load=loadReferenceDance,loadReplica}={}){
  const cache=new Map(),failed=new Set(),controller=new AbortController();let active=null,disposed=false,dancer=null;
  async function replicaPlayer(dance,options){
    if(loadReplica)return loadReplica(dance,options);
    if(!dancer){const {createReplicaDancer}=await import('./replica-dance-player.js');if(disposed)throw abortError();dancer??=createReplicaDancer();}
    return dancer.load(dance,options);
  }
  function reset(){if(!active)return;active.player.reset();active=null;onActive(false);}
  async function prepareDance(input,{signal}={}){
    const dance=getDanceById(input?.id);
    if(disposed)throw abortError();
    if(!isRecordedDance(dance))throw Error('这支舞没有真人动作资源');
    let entry=cache.get(dance.id);
    if(!entry){
      entry={player:null,promise:null};cache.set(dance.id,entry);
      entry.promise=Promise.resolve().then(()=>dance.sourceType==='video-replica'?replicaPlayer(dance,{signal:controller.signal}):load(dance.motion.url,{signal:controller.signal})).then(player=>{
        if(disposed){player.dispose();throw abortError();}
        if(player.clipId!==dance.motion.clipId||Math.abs(player.duration-dance.duration)>1e-5||player.fps!==dance.motion.fps||player.frameCount!==dance.motion.frames){player.dispose();throw Error('舞蹈动作与节目时长不匹配');}
        player.reset();scene.add(player.group);entry.player=player;failed.delete(dance.id);return player;
      }).catch(error=>{if(cache.get(dance.id)===entry)cache.delete(dance.id);throw error;});
    }
    await awaitForCaller(entry.promise,signal);
    return {id:dance.id,duration:dance.duration,sample:(time,flags)=>referenceDanceCue(dance.id,time,flags)};
  }
  function renderPose(pose){
    const cue=pose?.referenceDance,dance=cue&&getDanceById(cue.id);
    if(disposed||!isRecordedDance(dance)||cue.clipId!==dance.motion.clipId){reset();return false;}
    const entry=cache.get(dance.id);
    if(!entry?.player){
      reset();
      if(!entry&&!failed.has(dance.id))void prepareDance(dance).catch(error=>{if(!disposed&&error.name!=='AbortError'){failed.add(dance.id);onError(error);}});
      return false;
    }
    if(active!==entry){reset();active=entry;onActive(true);}
    entry.player.apply(Math.max(0,Math.min(dance.duration,Number.isFinite(cue.time)?cue.time:0)));
    return true;
  }
  return {prepareDance,renderPose,reset,isActive:()=>!!active,
    dispose(){if(disposed)return;reset();disposed=true;controller.abort();for(const entry of cache.values())if(entry.player){entry.player.group.removeFromParent();entry.player.dispose();}cache.clear();failed.clear();dancer?.dispose();}};
}

import * as THREE from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {VRMAnimationLoaderPlugin,createVRMAnimationClip} from './vendor/three-vrm-animation.module.js';
import {REPLICA_DANCER} from './dance-library.js';

// V30 舞者登台: the 3D maid dancer playing a replicated Douyin dance (.vrma) on the shared
// music clock. One dancer actor per stage serves all replica dances; each dance gets a thin
// player with the same interface as the V25 baked reference player
// ({clipId,duration,fps,frameCount,group,apply,reset,dispose}), so reference-dance-stage.js
// hides Ajing, shows the dancer and clears up exactly as it does for the baked clips.
//
// apply(time) samples the clip at the absolute music time. Spring bones (hair, skirt, tail)
// step by the time that passed since the previous call: a pause holds them still, and a jump
// (seek, resume after a long gap, another dance) settles them from rest.

const fail=message=>{throw Error('复刻舞：'+message);};
const abortError=()=>new DOMException('复刻舞准备已取消。','AbortError');
async function sha256(bytes){
  if(!globalThis.crypto?.subtle)fail('浏览器缺少完整性校验能力。');
  const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
async function fetchVerified(url,{sha256:expected,bytes:size},{signal,fetchImpl}){
  if(typeof url!=='string'||!/^\/dances\/dancer\/[a-z0-9_.-]+\.glb$/u.test(url))fail('只加载本站舞者资源。');
  const response=await fetchImpl(url,{signal});if(!response.ok)fail(`资源读取失败：${response.status}`);
  const bytes=await response.arrayBuffer();if(signal?.aborted)throw abortError();
  if(bytes.byteLength!==size||await sha256(bytes)!==expected)fail('资源与登记版本不一致。');
  return bytes;
}

// Hips keep their starting spot horizontally (the replicas carry the performer's travel
// across the floor); the vertical bounce stays. Same rule as dancer-lab.
export function lockHipsTravel(clip){
  for(const track of clip.tracks){
    if(!track.name.endsWith('.position'))continue;
    const v=track.values,x0=v[0],z0=v[2];
    for(let i=0;i<v.length;i+=3){v[i]=x0;v[i+2]=z0;}
  }
  return clip;
}

// Physics step for a music-clock move from `last` to `time`: the seconds to simulate, or
// null when the move is a jump the springs should settle from (backwards by more than a
// frame's jitter, or forwards by more than a quarter second).
export function physicsStep(last,time){
  if(!Number.isFinite(last))return null;
  const dt=time-last;
  if(dt< -.12||dt>.25)return null;
  return Math.max(0,dt);
}

// Deterministic blinks every ~3.4 s, so the face is alive without a random generator.
export function dancerBlink(time){const phase=((time+.7)%3.4+3.4)%3.4;return phase<.14?Math.sin(phase/.14*Math.PI):0;}

export function createReplicaDancer({fetchImpl=(...args)=>globalThis.fetch(...args),loadVrm}={}){
  let actorPromise=null,actor=null,mixer=null,current=null,last=NaN,disposed=false,users=0;
  const controller=new AbortController(),group=new THREE.Group();group.name='replica-dancer';group.visible=false;
  const {scale,x,y,z}=REPLICA_DANCER.stage;group.scale.setScalar(scale);group.position.set(x,y,z);
  async function ensureActor(signal){
    if(!actorPromise)actorPromise=(async()=>{
      const bytes=await fetchVerified(REPLICA_DANCER.url,REPLICA_DANCER,{signal:controller.signal,fetchImpl});
      const load=loadVrm||(await import('./vrm-avatar.js')).loadVrmAvatar;
      const next=await load(new File([bytes],'dafeiyu-maid-dancer-v3.vrm',{type:'model/gltf-binary'}),{signal:controller.signal});
      if(disposed){next.dispose();throw abortError();}
      next.group.name='replica-dancer-actor';group.add(next.group);
      if(next.capabilities?.expressions?.includes('happy'))next.setExpression('happy',.3);
      next.setPhysics(true);actor=next;mixer=new THREE.AnimationMixer(next.vrm.scene);return next;
    })().catch(error=>{actorPromise=null;throw error;});
    const value=await actorPromise;if(signal?.aborted)throw abortError();return value;
  }
  async function load(dance,{signal}={}){
    if(disposed)throw abortError();
    if(dance?.sourceType!=='video-replica')fail('这支舞不是复刻舞。');
    const [vrm,bytes]=await Promise.all([ensureActor(signal),fetchVerified(dance.motion.url,dance.motion,{signal,fetchImpl})]);
    const loader=new GLTFLoader();loader.register(parser=>new VRMAnimationLoaderPlugin(parser));
    const gltf=await loader.parseAsync(bytes,'');if(signal?.aborted||disposed)throw abortError();
    const animation=gltf.userData.vrmAnimations?.[0];if(!animation)fail('文件里没有 VRM 动作。');
    const clip=lockHipsTravel(createVRMAnimationClip(animation,vrm.vrm));clip.name=dance.motion.clipId;
    const frameCount=dance.motion.frames,fps=dance.motion.fps,duration=(frameCount-1)/fps;
    if(Math.abs(clip.duration-duration)>1/fps)fail('动作时长与目录不一致。');
    const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;
    let released=false;users++;
    const player={clipId:dance.motion.clipId,duration,fps,frameCount,group,
      apply(value){
        if(released||disposed)fail('播放器已释放。');
        const time=Math.max(0,Math.min(duration,Number.isFinite(value)?value:0));
        if(current!==player){mixer.stopAllAction();action.reset().play();current=player;last=NaN;}
        action.time=time;mixer.update(0);
        const step=physicsStep(last,time);last=time;
        actor.setBlink(dancerBlink(time));
        // actor.update caps one physics step at 0.05 s: a slow frame is split, not clipped.
        if(step===null){actor.setPhysics(true);actor.update(0);}
        else if(step<1e-4)actor.update(0);
        else for(let left=step;left>1e-6;left-=.04)actor.update(Math.min(.04,left));
        group.visible=true;return {clipId:player.clipId,time,ended:time>=duration};
      },
      reset(){if(current===player){group.visible=false;current=null;last=NaN;mixer.stopAllAction();}},
      getState:()=>({clipId:player.clipId,visible:group.visible&&current===player,time:last}),
      dispose(){if(released)return;released=true;player.reset();mixer.uncacheClip(clip);if(--users<=0)dispose();},
    };
    return player;
  }
  function dispose(){if(disposed)return;disposed=true;controller.abort();group.removeFromParent();actor?.dispose();mixer?.stopAllAction();actor=null;group.clear();}
  return {group,load,dispose,isLoaded:()=>!!actor};
}

import * as THREE from './vendor/three.module.js';
import {getDanceById} from './dance-library.js';

// Only normalized humanoid nodes are animated. three-vrm copies them to the
// model's differently oriented raw bones on humanoid.update(). Rest poses are
// absolute local transforms, unlike setNormalizedPose's relative transforms.
// https://pixiv.github.io/three-vrm/docs/classes/three-vrm.VRMHumanoid.html
const clamp=(x,a=0,b=1)=>Number.isFinite(x)?Math.max(a,Math.min(b,x)):0;
const smooth=x=>{const t=clamp(x);return t*t*t*(t*(t*6-15)+10);};
const v3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const quat=(x=0,y=0,z=0)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z));
const SIDES=[['left','L',1],['right','R',-1]];
const required=['hips','spine','head',...SIDES.flatMap(([s])=>['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot'].map(n=>s+n))];
const channelNames=['body','chest','head','armL','armR','forearmL','forearmR','wristL','wristR'];
const snapshot=nodes=>new Map([...nodes].map(([n,b])=>[n,{position:b.position.clone(),quaternion:b.quaternion.clone(),scale:b.scale.clone()}]));
function restore(nodes,transforms){for(const[n,t]of transforms){const b=nodes.get(n);b.position.copy(t.position);b.quaternion.copy(t.quaternion);b.scale.copy(t.scale);}}
function copyPose(p){
 const result={dance:{id:p.dance.id,time:p.dance.time},time:p.time,beatOffset:p.beatOffset,playing:p.playing,actionPaused:p.actionPaused,actionId:p.actionId};
 for(const name of channelNames)result[name]=Object.fromEntries(['x','y','z','rx','ry','rz'].map(k=>[k,clamp(p[name]?.[k],-4,4)]));
 result.feet=Object.fromEntries(SIDES.map(([s])=>[s,{...Object.fromEntries(['x','y','z','pitch','yaw','weight'].map(k=>[k,clamp(p.feet?.[s]?.[k],-2,2)])),contact:p.feet?.[s]?.contact===true}]));
 result.fingers=Object.fromEntries(SIDES.map(([s])=>[s,Object.fromEntries(['index','middle','ring','pinky','thumb','thumbSpread'].map(k=>[k,clamp(p.fingers?.[s]?.[k],0,1)]))]));
 return result;
}

/** An original-dance adapter, not imported motion or an automatic retargeter.
 * group is the lab's placement parent; height is in group-local units. A
 * uniformly scaled/rotated stage is supported; no scene/root sway is applied.
 * apply() precedes actor.update(). Pause by retaining the same sampled pose.
 * stop()+update(dt) returns to the entry pose; reset() restores it immediately.
 */
export function createVrmDanceMotion(vrm,{group=vrm?.scene,height=3.3,releaseSeconds=.64}={}){
 const humanoid=vrm?.humanoid;
 if(!humanoid?.getNormalizedBoneNode||!group?.isObject3D||!Number.isFinite(height)||height<=0||height>100)throw new TypeError('A normalized VRM humanoid, placement group and finite height are required.');
 const nodes=new Map(Object.entries(humanoid.normalizedHumanBones??{}).map(([n,b])=>[n,b.node]).filter(([,b])=>b?.isObject3D));
 for(const name of required){const node=humanoid.getNormalizedBoneNode(name);if(!node)throw new TypeError('Missing normalized humanoid bone: '+name);nodes.set(name,node);}
 const entry=snapshot(nodes),rest=new Map(),legs={},arms={};
 const sync=()=>{humanoid.update();group.updateWorldMatrix(true,true);};
 const matrices=()=>group.updateWorldMatrix(true,true);
 const worldPosition=b=>b.getWorldPosition(v3());
 const toGroup=p=>group.worldToLocal(p.clone());
 const stageQ=()=>group.getWorldQuaternion(new THREE.Quaternion());
 const stageScale=()=>{const s=group.getWorldScale(v3());if(Math.min(s.x,s.y,s.z)<=0||Math.max(s.x,s.y,s.z)-Math.min(s.x,s.y,s.z)>1e-5*Math.max(s.x,s.y,s.z))throw new RangeError('Dance IK requires positive uniform stage scale.');return s.y;};
 let state={status:'idle',danceId:null,feet:{},clap:{active:false,verification:'not-reviewed'},pelvisCorrection:0},lastPose=null,exitElapsed=null,exitData=null,disposed=false;
 const release=Math.max(.12,Math.min(1,Number.isFinite(releaseSeconds)?releaseSeconds:.64));
 const directionToWorld=(v)=>v.clone().applyQuaternion(stageQ());
 function setWorldQuaternion(b,q){b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));matrices();}
 function translateWorld(b,delta){b.parent.updateWorldMatrix(true,false);const p=worldPosition(b).add(delta);b.position.copy(b.parent.worldToLocal(p));matrices();}
 function rigidVertices(side,foot){
  const raw=humanoid.getRawBoneNode?.(side+'Foot'),rawToes=humanoid.getRawBoneNode?.(side+'Toes'),owners=new Set();
  for(const node of [raw,rawToes])node?.traverse(b=>owners.add(b));
  const points=[];if(!owners.size)return points;
  vrm.scene.traverse(mesh=>{
   if(!mesh.isSkinnedMesh)return;
   const g=mesh.geometry,ix=g.attributes.skinIndex,w=g.attributes.skinWeight;if(!ix||!w)return;
   mesh.skeleton.update();
   for(let i=0;i<ix.count;i++){
    let sum=0;for(let k=0;k<4;k++)if(owners.has(mesh.skeleton.bones[ix.getComponent(i,k)]))sum+=w.getComponent(i,k);
    // Partially shin-weighted ankle vertices are not rigid shoe evidence.
    if(sum<.999)continue;
    const p=mesh.getVertexPosition(i,v3()).applyMatrix4(mesh.matrixWorld);if(!p.toArray().every(Number.isFinite))continue;
    points.push(foot.worldToLocal(p));
   }
  });return points;
 }
 function palmInnerExtent(side,hand){
  const raw=humanoid.getRawBoneNode?.(side+'Hand');if(!raw)return null;
  let min=Infinity,count=0;
  vrm.scene.traverse(mesh=>{
   if(!mesh.isSkinnedMesh)return;const g=mesh.geometry,ix=g.attributes.skinIndex,w=g.attributes.skinWeight;if(!ix||!w)return;mesh.skeleton.update();
   for(let i=0;i<ix.count;i++){
    let sum=0;for(let k=0;k<4;k++)if(mesh.skeleton.bones[ix.getComponent(i,k)]===raw)sum+=w.getComponent(i,k);if(sum<.999)continue;
    const p=hand.worldToLocal(mesh.getVertexPosition(i,v3()).applyMatrix4(mesh.matrixWorld));min=Math.min(min,p.y);count++;
   }
  });return count&&min<0?-min:null;
 }
 try{
  stageScale();humanoid.resetNormalizedPose();sync();
  const inverseGroupQ=stageQ().invert();
  for(const[n,b]of nodes)rest.set(n,{position:b.position.clone(),quaternion:b.quaternion.clone(),scale:b.scale.clone(),groupQ:inverseGroupQ.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion()))});
  for(const[side,,sign]of SIDES){
   const hip=nodes.get(side+'UpperLeg'),knee=nodes.get(side+'LowerLeg'),foot=nodes.get(side+'Foot');
   const upper=nodes.get(side+'UpperArm'),lower=nodes.get(side+'LowerArm'),hand=nodes.get(side+'Hand');
   const chain=(a,b,c)=>({a,b,c,lenA:worldPosition(a).distanceTo(worldPosition(b))/stageScale(),lenB:worldPosition(b).distanceTo(worldPosition(c))/stageScale(),axisA:b.position.clone(),axisB:c.position.clone()});
   legs[side]={...chain(hip,knee,foot),side,sign,vertices:rigidVertices(side,foot)};
   arms[side]={...chain(upper,lower,hand),side,sign,palmInner:palmInnerExtent(side,hand)};
   for(const c of [legs[side],arms[side]])if(c.lenA<height*1e-5||c.lenB<height*1e-5)throw new RangeError('Degenerate humanoid limb: '+side);
  }
 }finally{restore(nodes,entry);sync();}
 // Anchor the soles in the entry pose, outside the moving pelvis hierarchy.
 for(const leg of Object.values(legs)){
  const foot=leg.c,ankle=toGroup(worldPosition(foot));let bottom=Infinity;
  for(const p of leg.vertices)bottom=Math.min(bottom,toGroup(foot.localToWorld(p.clone())).y);
  leg.anchor=ankle.clone();if(Number.isFinite(bottom))leg.anchor.y=bottom;
  leg.entryFootQ=stageQ().invert().multiply(foot.getWorldQuaternion(new THREE.Quaternion()));
  leg.entryAnkle=ankle;leg.mode=leg.vertices.length?'mesh-sole':'ankle-anchor-only';
 }
 const rawNameByNode=new Map([...nodes].map(([n,b])=>[b,n]));
 function orient(b,axis,target){
  const base=stageQ().multiply(rest.get(rawNameByNode.get(b)).groupQ),from=axis.clone().applyQuaternion(base).normalize();
  setWorldQuaternion(b,new THREE.Quaternion().setFromUnitVectors(from,target.clone().normalize()).multiply(base));
 }
 function solve(chain,goal,pole){
  const start=worldPosition(chain.a),a=chain.lenA*stageScale(),b=chain.lenB*stageScale(),delta=goal.clone().sub(start);
  const epsilon=height*stageScale()*1e-8,d=clamp(delta.length(),Math.abs(a-b)+epsilon,a+b-epsilon),dir=delta.lengthSq()>epsilon*epsilon?delta.normalize():directionToWorld(v3(0,-1,0));
  const perpendicular=pole.clone().addScaledVector(dir,-pole.dot(dir));
  if(perpendicular.lengthSq()<1e-12)perpendicular.copy(directionToWorld(v3(1,0,0))).addScaledVector(dir,-directionToWorld(v3(1,0,0)).dot(dir));
  perpendicular.normalize();const along=(a*a-b*b+d*d)/(2*d),bend=Math.sqrt(Math.max(0,a*a-along*along));
  const joint=start.clone().addScaledVector(dir,along).addScaledVector(perpendicular,bend);
  orient(chain.a,chain.axisA,joint.clone().sub(start));orient(chain.b,chain.axisB,goal.clone().sub(worldPosition(chain.b)));
 }
 function anchoredGoal(leg,anchorLocal,relativeQ,contact,weight){
  const anchor=group.localToWorld(anchorLocal.clone()),q=stageQ().multiply(relativeQ);
  const restOffset=leg.entryAnkle.clone().sub(leg.anchor).applyQuaternion(relativeQ.clone().multiply(leg.entryFootQ.clone().invert()));
  const goal=anchor.clone().add(directionToWorld(restOffset).multiplyScalar(stageScale())),up=directionToWorld(v3(0,1,0));
  let bottom=Infinity;const footScale=leg.c.getWorldScale(v3());
  for(const p of leg.vertices)bottom=Math.min(bottom,p.clone().multiply(footScale).applyQuaternion(q).dot(up));
  if(Number.isFinite(bottom))goal.addScaledVector(up,anchor.dot(up)-goal.dot(up)-bottom);
  return {goal,q,anchor,contact,weight:clamp(weight),mode:leg.mode};
 }
 function footGoal(leg,foot,strength){
  const contact=foot.contact===true,offset=v3(clamp(foot.x,-.15,.15),contact?0:clamp(foot.y,0,.15),clamp(foot.z,-.15,.15)).multiplyScalar(height*strength);
  const relativeQ=quat(contact?0:clamp(foot.pitch,-.45,.45)*strength,clamp(foot.yaw,-1.2,1.2)*strength,0).multiply(leg.entryFootQ);
  return anchoredGoal(leg,leg.anchor.clone().add(offset),relativeQ,contact,foot.weight);
 }
 function solveLegs(feet,strength,overrides){
  matrices();const up=directionToWorld(v3(0,1,0)),targets={};let correction=0;
  for(const side of ['left','right']){
   const leg=legs[side],t=targets[side]=overrides?.[side]??footGoal(leg,feet[side],strength),delta=worldPosition(leg.a).sub(t.goal),vertical=delta.dot(up),horizontal=delta.clone().addScaledVector(up,-vertical).length();
   const reach=(leg.lenA+leg.lenB)*stageScale()-height*stageScale()*1e-8;
   correction=Math.max(correction,vertical-Math.sqrt(Math.max(0,reach*reach-horizontal*horizontal)));
  }
  if(correction>0)translateWorld(nodes.get('hips'),up.clone().multiplyScalar(-correction));
  const result={};
  for(const[side,,sign]of SIDES){
   const leg=legs[side],t=targets[side];solve(leg,t.goal,directionToWorld(v3(sign*.04,0,1)));setWorldQuaternion(leg.c,t.q);
   const error=worldPosition(leg.c).distanceTo(t.goal);
   let actual=Infinity;for(const p of leg.vertices)actual=Math.min(actual,toGroup(leg.c.localToWorld(p.clone())).y);
   result[side]={mode:t.mode,vertices:leg.vertices.length,contact:t.contact,weight:t.weight,target:toGroup(t.anchor).toArray(),ankleError:error/stageScale(),soleError:Number.isFinite(actual)?actual-toGroup(t.anchor).y:null};
  }
  return {feet:result,pelvisCorrection:correction/stageScale()};
 }
 function turn(name,p,strength=1){const b=nodes.get(name);if(!b)return;b.quaternion.copy(entry.get(name).quaternion).multiply(quat(clamp(p?.rx,-2.6,2.6)*strength,clamp(p?.ry,-2.6,2.6)*strength,clamp(p?.rz,-2.6,2.6)*strength));}
 function waveClearance(p,strength){
  if(p.dance.id!=='ajing-tidal-greeting')return;
  const dance=getDanceById(p.dance.id),beat=clamp(p.dance.time??p.time-p.beatOffset,0,dance.duration)*dance.bpm/60;
  for(const[side,,sign]of SIDES){
   const start=side==='left'?4:8,peak=side==='left'?6:10,end=side==='left'?8:11,finish=side==='left'?10:13.2;
   const weight=smooth((beat-start)/(peak-start))*(1-smooth((beat-end)/(finish-end)))*strength;if(weight<1e-8)continue;
   const arm=arms[side],saved=[arm.a.quaternion.clone(),arm.b.quaternion.clone()],handQ=arm.c.getWorldQuaternion(new THREE.Quaternion());
   const goal=worldPosition(arm.c).add(directionToWorld(v3(sign*.014,0,0).multiplyScalar(height*stageScale())));
   const pole=worldPosition(arm.b).sub(worldPosition(arm.a));solve(arm,goal,pole);
   const target=[arm.a.quaternion.clone(),arm.b.quaternion.clone()];
   arm.a.quaternion.copy(saved[0]).slerp(target[0],weight);arm.b.quaternion.copy(saved[1]).slerp(target[1],weight);matrices();
   setWorldQuaternion(arm.c,handQ);
  }
 }
 function clap(p,strength){
  const dance=getDanceById(p.dance.id),beat=clamp(p.dance.time??p.time-p.beatOffset,0,dance.duration)*dance.bpm/60;
  let weight=0;if(dance.id==='ajing-tidal-greeting')for(const[a,b,c,d]of [[13.2,14,14.35,15],[15,16,16.35,18]])weight=Math.max(weight,smooth((beat-a)/(b-a))*(1-smooth((beat-c)/(d-c))));
  weight*=strength;if(weight<=1e-8)return {active:false,verification:'anatomical-target-only'};
  const center=worldPosition(arms.left.a).add(worldPosition(arms.right.a)).multiplyScalar(.5).add(directionToWorld(v3(0,-.035,.12+.02*4*weight*(1-weight)).multiplyScalar(height*stageScale())));
  for(const[side,,sign]of SIDES){
   const arm=arms[side],saved=[arm.a.quaternion.clone(),arm.b.quaternion.clone()],handWorld=arm.c.getWorldQuaternion(new THREE.Quaternion());
   // Palm thickness and exact contact need a candidate-specific mesh review.
   // These are anatomical targets, never a claim of verified palm collision.
   const palmOffset=nodes.get(side+'MiddleProximal')?.position.clone().multiplyScalar(.55)??v3(sign*arm.axisB.length()*.16,0,0);
   // Standard normalized VRM palms face -Y in the T pose. Z is palm width,
   // not its surface normal. Align opposing -Y faces, with fingers upright.
   const x=directionToWorld(v3(0,sign,0)),y=directionToWorld(v3(sign,0,0)),z=x.clone().cross(y);
   const q=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
   const scale=arm.c.getWorldScale(v3()),halfGap=(arm.palmInner!==null?arm.palmInner*scale.y:height*stageScale()*.014)+height*stageScale()*.0002;
   const palm=center.clone().add(directionToWorld(v3(sign*halfGap,0,0))),goal=palm.sub(palmOffset.multiply(scale).applyQuaternion(q));
   solve(arm,goal,directionToWorld(v3(sign,-.6,.15)));
   const targets=[arm.a.quaternion.clone(),arm.b.quaternion.clone()];
   arm.a.quaternion.copy(saved[0]).slerp(targets[0],weight);arm.b.quaternion.copy(saved[1]).slerp(targets[1],weight);matrices();
   // Interpolate the physical palm orientation in one fixed space. Blending a
   // local FK wrist against a target under an independently turning forearm
   // crossed the quaternion half-turn branch on short real chibi arms.
   setWorldQuaternion(arm.c,handWorld.slerp(q,weight));
  }
  return {active:true,weight,verification:'anatomical-target-only'};
 }
 function applyInternal(p,strength=1){
  restore(nodes,entry);const dance=getDanceById(p.dance.id),local=clamp(p.dance.time??p.time-p.beatOffset,0,dance.duration);
  const envelope=smooth(local/.6)*smooth((dance.duration-local)/.6)*strength;
  // The short VRM arms lost most of the authored low swing inside the skirt
  // silhouette. Add at most ~5 degrees to a low upper arm during the four steps;
  // leave elbows, wrists, feet, the final gesture and all other dances intact.
  // Absolute beat envelopes keep pause/seek exact and both window edges C2.
  const beat=local*dance.bpm/60;
  const bubbleArmGain=p.dance.id==='ajing-bubble-step'?1+.18*smooth((beat-4)/2)*smooth((20-beat)/2):1;
  turn('hips',p.body,strength);matrices();translateWorld(nodes.get('hips'),directionToWorld(v3(p.body.x,p.body.y,p.body.z).multiplyScalar(height*stageScale()*strength)));
  const chestName=nodes.has('upperChest')?'upperChest':nodes.has('chest')?'chest':'spine';turn(chestName,p.chest,strength);
  matrices();translateWorld(nodes.get(chestName),directionToWorld(v3(p.chest.x,p.chest.y,p.chest.z).multiplyScalar(height*stageScale()*strength)));
  if(nodes.has('neck')){turn('neck',p.head,strength*.22);turn('head',p.head,strength*.78);}else turn('head',p.head,strength);
  for(const[side,suffix,sign]of SIDES){
   turn(side+'Shoulder',{rx:p['arm'+suffix].rx*.1,ry:0,rz:p['arm'+suffix].rz*.08},strength);
   for(const[bone,channel,gain]of [['UpperArm','arm',.92],['LowerArm','forearm',1],['Hand','wrist',1]]){
    const n=side+bone,b=nodes.get(n),input=p[channel+suffix],baseline=entry.get(n).quaternion.clone();
    // A T-pose fixture is a valid entry; blend into a standing arm baseline.
    if(entry.get(side+'UpperArm').quaternion.angleTo(rest.get(side+'UpperArm').quaternion)<.15){
     const stand=bone==='UpperArm'?quat(-.22,0,-sign*1.15):bone==='LowerArm'?quat(0,-sign*.40,-sign*.08):new THREE.Quaternion();
     baseline.slerp(rest.get(n).quaternion.clone().multiply(stand),envelope);
    }
    // V23's wider authored gestures already read clearly. Fade out the old
    // low-arm boost over .5.. .8 rad instead of multiplying every open pose.
    // This retains the original gain below .5, with C2 amplitude boundaries.
    const upperGain=bone==='UpperArm'?1+(bubbleArmGain-1)*(1-smooth((Math.abs(input.rz)-.5)/.3)):1;
    b.quaternion.copy(quat(input.rx*strength,input.ry*strength,input.rz*strength*gain*upperGain).multiply(baseline));
    // Inward painted gestures need depth on a volumetric torso. Turn the
    // folded forearm toward the front gradually, preserving every bone
    // length and the authored timing. The low step swing already clears the
    // dress; exact claps are solved afterwards at their unchanged targets.
    if(bone==='LowerArm'&&p.dance.id!=='ajing-bubble-step'){
     const fold=smooth((Math.abs(input.rz)-.15)/1.10);
     b.quaternion.multiply(quat(0,-sign*.50*fold*strength,0));
    }
   }
   for(const[finger,key]of [['Index','index'],['Middle','middle'],['Ring','ring'],['Little','pinky']])for(const[joint,amount]of [['Proximal',.9],['Intermediate',1.05],['Distal',.75]])turn(side+finger+joint,{ry:-sign*p.fingers[side][key]*amount},strength);
   for(const[joint,amount]of [['Metacarpal',.35],['Proximal',.65],['Distal',.7]])turn(side+'Thumb'+joint,{ry:-sign*p.fingers[side].thumb*amount,rz:sign*p.fingers[side].thumbSpread*.45},strength);
  }
  matrices();waveClearance(p,strength);const clapping=clap(p,strength),solved=solveLegs(p.feet,strength);sync();
  state={status:exitElapsed!==null?'releasing':p.actionPaused||p.playing===false?'paused':'dancing',danceId:p.dance.id,...solved,clap:clapping};return getState();
 }
 function reset(){if(disposed)return;restore(nodes,entry);sync();lastPose=null;exitElapsed=null;exitData=null;state={status:'idle',danceId:null,feet:{},clap:{active:false,verification:'not-reviewed'},pelvisCorrection:0};}
 function getState(){return structuredClone(state);}
 return {
  apply(pose){
   if(disposed)return {applied:false,reason:'disposed'};
   if(!getDanceById(pose?.dance?.id))return {applied:false,reason:'unknown-choreography'};
   stageScale();exitElapsed=null;exitData=null;
   if(!pose.feet?.left||!pose.feet?.right){reset();return {applied:true,...getState()};}
   lastPose=copyPose(pose);return {applied:true,...applyInternal(lastPose)};
  },
  stop(){
   if(disposed||!lastPose||exitElapsed!==null)return;
   exitElapsed=0;exitData={transforms:snapshot(nodes),clap:structuredClone(state.clap),feet:{}};
   for(const side of ['left','right'])exitData.feet[side]={anchor:new THREE.Vector3(...state.feet[side].target),q:stageQ().invert().multiply(legs[side].c.getWorldQuaternion(new THREE.Quaternion())),contact:state.feet[side].contact,weight:state.feet[side].weight};
   state={...state,status:'releasing'};
  },
  update(delta=0){
   if(disposed||exitElapsed===null)return getState();
   const dt=clamp(delta,0,.1);if(dt===0)return getState();exitElapsed+=dt;if(exitElapsed>=release){reset();return getState();}
   const t=smooth(exitElapsed/release);
   // Fixed quaternion endpoints avoid changing slerp branches when stopping
   // in a clap. Leg targets have their own fixed endpoints, so joint blending
   // never sweeps a planted or descending shoe through the floor.
   for(const[n,b]of nodes){const from=exitData.transforms.get(n),to=entry.get(n);b.position.copy(from.position).lerp(to.position,t);b.quaternion.copy(from.quaternion).slerp(to.quaternion,t);b.scale.copy(from.scale).lerp(to.scale,t);}
   matrices();const targets={};for(const side of ['left','right']){const leg=legs[side],from=exitData.feet[side];targets[side]=anchoredGoal(leg,from.anchor.clone().lerp(leg.anchor,t),from.q.clone().slerp(leg.entryFootQ,t),from.contact,THREE.MathUtils.lerp(from.weight,.5,t));}
   const solved=solveLegs(null,1,targets);sync();state={status:'releasing',danceId:lastPose.dance.id,...solved,clap:{...exitData.clap,weight:(exitData.clap.weight??0)*(1-t)}};return getState();
  },
  reset,getState,
  dispose(){if(disposed)return;reset();disposed=true;},
 };
}

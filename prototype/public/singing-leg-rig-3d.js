import * as THREE from './vendor/three.module.js';

const SOURCE_HEIGHT=3.7;
const smooth=value=>{const t=THREE.MathUtils.clamp(value,0,1);return t*t*(3-2*t);};
const finite=value=>Number.isFinite(value)?value:0;
const identity=new THREE.Quaternion();

export function canUpgradeSingingLegRig(model){
 if(model?.getObjectByName('Ajing_Rig')?.userData?.ajing_rig_version!=='07.0')return false;
 const required=['root','torso','head','upperArmL','upperArmR','forearmL','forearmR','handL','handR','legL','legR','rearHairL','rearHairR','tail'];
 const bones=required.map(name=>model.getObjectByName(name));if(bones.some(b=>!b?.isBone))return false;
 const meshes=[];model.traverse(n=>{if(n.isSkinnedMesh)meshes.push(n);});if(!meshes.length)return false;
 const names=new Set(meshes.map(m=>m.material?.name));if(!['Mary Jane shoes','Navy work dress','Porcelain skin'].every(n=>names.has(n)))return false;
 for(const mesh of meshes){
  const s=mesh.skeleton,g=mesh.geometry;if(!s||s.bones.length!==s.boneInverses?.length||!g?.attributes?.skinIndex||!g.attributes.skinWeight)return false;
  if(bones.some(b=>!s.bones.includes(b)))return false;
  if(s.boneInverses.some(m=>!m?.isMatrix4||!m.elements.every(Number.isFinite)))return false;
 }
 return true;
}

/** Add real deform joints to the owned v07 rig, without changing the GLB file.
 * All new joints have identity bind-relative transforms outside singing, so
 * original clips still produce the same vertices. Original buffers are cloned.
 */
export function installSingingLegRig(model){
 if(!canUpgradeSingingLegRig(model))return null;
 const torso=model.getObjectByName('torso');
 const meshes=[];model.traverse(n=>{if(n.isSkinnedMesh)meshes.push(n);});
 if(!torso||!meshes.length||!['legL','legR'].every(n=>model.getObjectByName(n)))return null;
 model.updateWorldMatrix(true,true);
 const sourceSkeleton=meshes[0].skeleton;
 const originalSourceMatrix=name=>sourceSkeleton.boneInverses[sourceSkeleton.bones.findIndex(b=>b.name===name)].clone().invert();
 const sourceMatrices=new Map(),newBones=[];
 function add(name,parent,position,sourceParent){
  const b=new THREE.Bone();b.name=name;b.position.copy(position);parent.add(b);b.updateMatrix();
  const source=sourceParent.clone().multiply(b.matrix);sourceMatrices.set(name,source);newBones.push(b);return b;
 }
 // Zero local transform preserves every existing head/arm animation track.
 const chest=add('singingChest',torso,new THREE.Vector3(),originalSourceMatrix('torso'));
 for(const name of ['head','upperArmL','upperArmR']){const child=model.getObjectByName(name);if(child?.parent===torso)chest.add(child);}
 const skirt=add('singingSkirt',torso,new THREE.Vector3(0,-.04,0),originalSourceMatrix('torso'));
 const legs={};
 for(const side of ['L','R']){
  const hip=model.getObjectByName('leg'+side),sign=side==='L'?1:-1,hipSource=originalSourceMatrix(hip.name);
  const kneeSourcePoint=new THREE.Vector3(sign*.25,.31,0);
  const knee=add('knee'+side,hip,kneeSourcePoint.clone().applyMatrix4(hipSource.clone().invert()),hipSource);
  const ankleSourcePoint=new THREE.Vector3(sign*.25,.14,.025);
  const ankle=add('ankle'+side,knee,ankleSourcePoint.clone().applyMatrix4(sourceMatrices.get(knee.name).clone().invert()),sourceMatrices.get(knee.name));
  const ankleSource=sourceMatrices.get(ankle.name),ankleQ=new THREE.Quaternion();ankleSource.decompose(new THREE.Vector3(),ankleQ,new THREE.Vector3());
  legs[side]={hip,knee,ankle,hipSource,kneeSource:sourceMatrices.get(knee.name),ankleSource,ankleSourceQ:ankleQ,
   sole:new THREE.Vector3(sign*.25,.025,.07),ankleSourcePoint,shoeVertices:[],
   a:knee.position.length(),b:ankle.position.length(),restHip:hip.quaternion.clone(),restKnee:knee.quaternion.clone(),restAnkle:ankle.quaternion.clone()};
 }
 const skeletons=new Map();
 for(const mesh of meshes){
  const old=mesh.skeleton;
  if(!skeletons.has(old))skeletons.set(old,new THREE.Skeleton([...old.bones,...newBones],[...old.boneInverses.map(m=>m.clone()),...newBones.map(b=>sourceMatrices.get(b.name).clone().invert())]));
  const replacement=skeletons.get(old),indexOf=name=>replacement.bones.findIndex(b=>b.name===name);
  const geometry=mesh.geometry.clone(),positions=geometry.attributes.position,indices=geometry.attributes.skinIndex,weights=geometry.attributes.skinWeight;
  const mappedIndices=new Uint16Array(indices.count*4),mappedWeights=new Float32Array(indices.count*4);
  const isShoe=/Mary Jane shoes/i.test(mesh.material.name||'');
  const rigidFootDetail=/Brushed antique gold|Navy work dress/i.test(mesh.material.name||'');
  for(let i=0;i<positions.count;i++){
   const y=positions.getY(i),point=new THREE.Vector3().fromBufferAttribute(positions,i),out=new Map();
   const put=(name,amount)=>{if(amount>1e-8){const ix=indexOf(name);out.set(ix,(out.get(ix)||0)+amount);}};
   for(let k=0;k<4;k++){
    const amount=weights.getComponent(i,k);if(amount<=1e-8)continue;
    const name=old.bones[indices.getComponent(i,k)].name;
    if(name==='torso'){
     const upper=smooth((y-1.10)/.30),lower=(1-upper)*(1-smooth((y-.95)/.20));
     put('singingChest',amount*upper);put('singingSkirt',amount*lower);put(name,amount*(1-upper-lower));
    }else if(name==='legL'||name==='legR'){
     const side=name.at(-1),leg=legs[side];
     if(isShoe){leg.shoeVertices.push(point.clone().applyMatrix4(leg.ankleSource.clone().invert()));}
     if(isShoe||(rigidFootDetail&&y<.235))put('ankle'+side,amount);
     else{
      const thigh=smooth((y-.28)/.10),ankle=(1-thigh)*(1-smooth((y-.16)/.08));
      put(name,amount*thigh);put('knee'+side,amount*(1-thigh-ankle));put('ankle'+side,amount*ankle);
     }
    }else put(name,amount);
   }
   const sorted=[...out].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=sorted.reduce((s,p)=>s+p[1],0)||1;
   for(let k=0;k<sorted.length;k++){mappedIndices[i*4+k]=sorted[k][0];mappedWeights[i*4+k]=sorted[k][1]/sum;}
  }
  geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(mappedIndices,4));geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(mappedWeights,4));
  mesh.geometry=geometry;mesh.skeleton=replacement;
 }
 // cloneSkeleton created these private skeletons; no source resource is changed.
 for(const old of skeletons.keys())old.dispose();
 const torsoRest={position:torso.position.clone(),quaternion:torso.quaternion.clone()};
 const hairRest=new Map(['rearHairL','rearHairR'].map(name=>{const bone=model.getObjectByName(name);return [name,{bone,quaternion:bone?.quaternion.clone()}];}));
 const sourceHipPivot=new THREE.Vector3(0,.50,-.01);
 model.updateWorldMatrix(true,true);
 return {model,torso,chest,skirt,legs,newBones,torsoRest,sourceHipPivot,hairRest,sourceHeight:SOURCE_HEIGHT,
  reset(){for(const b of newBones)b.quaternion.copy(identity);chest.position.set(0,0,0);for(const {bone,quaternion}of hairRest.values())if(bone)bone.quaternion.copy(quaternion);},
  // Cancelling a bent-leg dance interpolates back to the authored idle. Joint
  // slerp alone follows an arc below the floor; lift the pelvis only by the
  // measured rigid-shoe penetration during this short handoff. This does not
  // replace planted-foot IK while the programme is running.
  keepAboveFloor(floor){
   if(!Number.isFinite(floor))return 0;model.updateWorldMatrix(true,true);let bottom=Infinity;
   for(const leg of Object.values(legs))for(const p of leg.shoeVertices)bottom=Math.min(bottom,p.clone().applyMatrix4(leg.ankle.matrixWorld).y);
   const correction=Number.isFinite(bottom)?Math.max(0,floor-bottom):0;if(!correction)return 0;
   const parent=torso.parent,origin=parent.worldToLocal(new THREE.Vector3()),up=parent.worldToLocal(new THREE.Vector3(0,correction,0));torso.position.add(up.sub(origin));model.updateWorldMatrix(true,true);return correction;
  },
  diagnostics:{runtimeUpgrade:true,newBones:newBones.map(b=>b.name),sourceAssetUnmodified:true},
 };
}

/** Foot targets are relative to bind-pose sole anchors, in the common 3.7 unit
 * source rig. They never inherit pelvis translation or lateral audio sway. */
export function poseSingingLegRig(rig,pose){
 const dance=pose?.actionId==='dance'&&pose?.feet?.left&&pose?.feet?.right;
 if(!rig||(!['singing','comedy'].includes(pose?.actionId)&&!dance))return;
 const {model,torso,chest,skirt,legs}=rig;
 const chestPose=pose.chest||{},body=pose.body||{};
 // Existing torso is the pelvis/root channel. Rotate it about the hips in the
 // foot-target programmes, rather than bending legs around the chest origin.
 const bodyRotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(finite(body.rx),finite(body.ry),finite(body.rz)));
 const restOffset=rig.torsoRest.position.clone().sub(rig.sourceHipPivot);
 torso.position.add(restOffset.clone().applyQuaternion(bodyRotation).sub(restOffset));
 chest.position.set(finite(chestPose.x)*SOURCE_HEIGHT,finite(chestPose.y)*SOURCE_HEIGHT,finite(chestPose.z)*SOURCE_HEIGHT);
 chest.quaternion.setFromEuler(new THREE.Euler(finite(chestPose.rx),finite(chestPose.ry),finite(chestPose.rz)));
 skirt.quaternion.setFromAxisAngle(new THREE.Vector3(0,0,1),THREE.MathUtils.clamp(finite(pose.secondary?.skirt),-.12,.12));
 for(const [name,sign]of [['rearHairL',1],['rearHairR',.9]]){const hair=rig.hairRest.get(name);if(hair?.bone)hair.bone.quaternion.copy(hair.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,finite(pose.secondary?.hair)*sign)));}
 model.updateWorldMatrix(true,true);
 const modelQ=model.getWorldQuaternion(new THREE.Quaternion()),worldScale=model.getWorldScale(new THREE.Vector3()).y;
 const targets={};
 for(const [side,key]of [['L','left'],['R','right']]){
  const leg=legs[side],foot=pose.feet?.[key]||{},pitchLimit=dance?.45:.18,pitch=foot.contact===true?0:THREE.MathUtils.clamp(finite(foot.pitch),-pitchLimit,pitchLimit);
  const lift=foot.contact===true?0:Math.max(0,finite(foot.y)),sole=leg.sole.clone().add(new THREE.Vector3(finite(foot.x),lift,finite(foot.z)).multiplyScalar(SOURCE_HEIGHT));
  const sourcePitch=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),pitch),sourceYaw=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),dance?THREE.MathUtils.clamp(finite(foot.yaw),-1.2,1.2):0);
  const footRotation=sourceYaw.multiply(sourcePitch),q=modelQ.clone().multiply(footRotation).multiply(leg.ankleSourceQ);
  const offset=leg.ankleSourcePoint.clone().sub(leg.sole).applyQuaternion(footRotation);
  const goal=model.localToWorld(sole.clone().add(offset)),floor=model.localToWorld(sole).y;
  let bottom=Infinity;
  for(const p of leg.shoeVertices)bottom=Math.min(bottom,p.clone().multiplyScalar(worldScale).applyQuaternion(q).y);
  if(Number.isFinite(bottom))goal.y=floor-bottom;
  targets[side]={goal,q,floor,contact:foot.contact===true,weight:THREE.MathUtils.clamp(finite(foot.weight),0,1),a:leg.a*worldScale,b:leg.b*worldScale};
 }
 // Requested upper-body offsets cannot pull a planted shoe off the ground.
 // When near full extension lower the pelvis, keeping the sole targets fixed.
 let correction=0;
 for(const side of ['L','R']){
  const hip=legs[side].hip.getWorldPosition(new THREE.Vector3()),{goal,a,b}=targets[side];
  const horizontal=Math.hypot(hip.x-goal.x,hip.z-goal.z),reach=a+b-.00002;
  const allowed=Math.sqrt(Math.max(.000001,reach*reach-horizontal*horizontal));
  correction=Math.max(correction,hip.y-goal.y-allowed);
 }
 if(correction>0){
  const parent=torso.parent;parent.updateWorldMatrix(true,false);
  const origin=parent.worldToLocal(new THREE.Vector3()),lowered=parent.worldToLocal(new THREE.Vector3(0,-correction,0));torso.position.add(lowered.sub(origin));
  model.updateWorldMatrix(true,true);
 }
 for(const side of ['L','R']){
  const leg=legs[side],{goal,q,a,b}=targets[side],start=leg.hip.getWorldPosition(new THREE.Vector3());
  const delta=goal.clone().sub(start),d=THREE.MathUtils.clamp(delta.length(),Math.abs(a-b)+.00002,a+b-.00002),direction=delta.normalize();
  const pole=new THREE.Vector3(side==='L'?.025:-.025,0,1).applyQuaternion(modelQ);pole.addScaledVector(direction,-pole.dot(direction)).normalize();
  const along=(a*a-b*b+d*d)/(2*d),knee=start.clone().addScaledVector(direction,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
  function orient(node,sourceMatrix,restAxis,target){
   const restQ=new THREE.Quaternion();sourceMatrix.decompose(new THREE.Vector3(),restQ,new THREE.Vector3());
   const baseQ=modelQ.clone().multiply(restQ),axis=restAxis.clone().applyQuaternion(baseQ).normalize();
   const wanted=new THREE.Quaternion().setFromUnitVectors(axis,target.normalize()).multiply(baseQ);
   node.quaternion.copy(node.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wanted));model.updateWorldMatrix(true,true);
  }
  orient(leg.hip,leg.hipSource,leg.knee.position,knee.clone().sub(start));
  orient(leg.knee,leg.kneeSource,leg.ankle.position,goal.clone().sub(leg.knee.getWorldPosition(new THREE.Vector3())));
  leg.ankle.quaternion.copy(leg.ankle.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
  model.updateWorldMatrix(true,true);
 }
 rig.lastTargets=targets;rig.lastPelvisCorrection=correction;
}

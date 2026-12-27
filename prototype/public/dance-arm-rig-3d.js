import * as THREE from './vendor/three.module.js';
const ease=x=>{const t=THREE.MathUtils.clamp(x,0,1);return t*t*t*(t*(t*6-15)+10);};
// The 2D clap angles cannot put two volume palms in contact. Retarget only
// the two authored clap passages; preserve bone lengths and the shared timing.
export function poseDanceClap({group,bones,pose}){
 if(pose?.actionId!=='dance'||pose.dance?.id!=='ajing-tidal-greeting')return;
 const beat=pose.beat??pose.dance.time*112/60;
 const weight=Math.max(ease((beat-13.2)/.8)*ease((15-beat)/.65),ease((beat-15)/1)*ease((18-beat)/1.65));
 if(weight<1e-8)return;
 group.updateMatrixWorld(true);
 const chest=bones.get('singingChest')||bones.get('torso'),chestQ=chest.node.getWorldQuaternion(new THREE.Quaternion());
 for(const side of ['L','R']){
  const sign=side==='L'?1:-1,upper=bones.get('upperArm'+side),lower=bones.get('forearm'+side),hand=bones.get('hand'+side),scale=hand.node.getWorldScale(new THREE.Vector3()).y;
  const center=new THREE.Vector3(0,.115,0),palm=hand.node.localToWorld(center.clone());
  const end=chest.node.localToWorld(new THREE.Vector3(sign*.052,.37,.52));
  const q=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0,0,sign),new THREE.Vector3(0,1,0),new THREE.Vector3(-sign,0,0))).premultiply(chestQ);
  const handQ=hand.node.getWorldQuaternion(new THREE.Quaternion()).slerp(q,weight);
  const goal=palm.lerp(end,weight).sub(center.multiplyScalar(scale).applyQuaternion(handQ));
  const start=upper.node.getWorldPosition(new THREE.Vector3()),delta=goal.clone().sub(start),direction=delta.clone().normalize(),a=lower.position.length()*scale,b=hand.position.length()*scale;
  const distance=THREE.MathUtils.clamp(delta.length(),Math.abs(a-b)+.0001,a+b-.0001),pole=new THREE.Vector3(sign*.6,-.85,.10).applyQuaternion(chestQ);
  pole.addScaledVector(direction,-pole.dot(direction)).normalize();
  const along=(a*a-b*b+distance*distance)/(2*distance),elbow=start.clone().addScaledVector(direction,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
  const orient=(rest,toward)=>{const world=new THREE.Quaternion().setFromUnitVectors(rest.axisWorld,toward.normalize()).multiply(rest.world);rest.node.quaternion.copy(rest.node.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));group.updateMatrixWorld(true);};
  orient(upper,elbow.sub(start));orient(lower,start.addScaledVector(direction,distance).sub(lower.node.getWorldPosition(new THREE.Vector3())));
  hand.node.quaternion.copy(hand.node.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(handQ));
  // Keep thumbs behind the contact plane instead of intersecting each other.
  const thumb=bones.get('thumb'+side),relaxed=thumb.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.55,0,0)));
  thumb.node.quaternion.slerp(relaxed,weight);group.updateMatrixWorld(true);
 }
}

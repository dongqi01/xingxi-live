import * as THREE from './vendor/three.module.js';

const clamp=(v,a,b)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):0;
const smooth=v=>{const t=clamp(v,0,1);return t*t*t*(t*(t*6-15)+10);};
const down=new THREE.Vector3(0,-1,0);

// A bounded adapter for the existing painted body, not a new character/model.
// The sampler already provides chest, cloth and bind-relative foot targets.
// The singing adapter intentionally does not consume those channels in dance.
export function createDanceLayeredBody({group,parts,height:H}){
 group.updateMatrixWorld(true);
 const legs=new Map();
 for(const [side,key]of [['left','legL'],['right','legR']]){
  const part=parts.get(key);if(!part)continue;
  const g=part.mesh.geometry;g.computeBoundingBox();
  const sole=new THREE.Vector3(0,g.boundingBox.min.y,0),a=part.spec.size[1]*.38,b=part.spec.size[1]*.35;
  legs.set(side,{part,rest:new Float32Array(g.attributes.position.array),restSole:group.worldToLocal(part.mesh.localToWorld(sole.clone())),sole,a,b,ankleY:-(a+b)});
 }
 const active=pose=>pose.performanceKind==='dance'&&pose.feet?.left&&pose.feet?.right;
 const footTarget=(r,f)=>group.localToWorld(r.restSole.clone().add(new THREE.Vector3(clamp(f?.x,-.08,.08),clamp(f?.y,0,.05),clamp(f?.z,-.05,.05)).multiplyScalar(H)));
 function applyChest(pose){
  if(!active(pose))return;
  // The old flat-leg offsets cancelled parent motion. An articulated hip must
  // instead stay attached to the pelvis; IK owns the sole target exactly once.
  for(const r of legs.values())r.part.joint.position.set(...r.part.spec.position);
  group.updateMatrixWorld(true);
  const beat=pose.beat??0,reachMargin=.003*smooth(beat/4)*smooth((32-beat)/4);
  let lower=0;
  for(const [side,r]of legs){
   const ankle=footTarget(r,pose.feet[side]);ankle.y+=r.ankleY-r.sole.y;
   const hip=r.part.joint.getWorldPosition(new THREE.Vector3()),dx=hip.x-ankle.x,dz=hip.z-ankle.z;
   // A vanishing endpoint margin avoids the straight-knee singularity during
   // weight transfer while still returning to the exact painted rest pose.
   lower=Math.max(lower,hip.y-ankle.y-Math.sqrt(Math.max(.001,(r.a+r.b-reachMargin)**2-dx*dx-dz*dz)));
  }
  if(lower>0)parts.get('torso').joint.position.y-=Math.min(.08,lower);

  // Preserve the already audited full clap approach/contact/release window.
  // Smoothly enter/exit protection rather than switching chest motion on a beat.
  const protect=pose.dance?.id==='ajing-tidal-greeting'
   ?smooth((beat-12.5)/.7)*smooth((18.7-beat)/.7):0;
  const weight=1-protect,c=pose.chest??{};
  const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(clamp(c.rx,-.055,.055)*weight,clamp(c.ry,-.08,.08)*weight,clamp(c.rz,-.065,.065)*weight));
  const pivot=new THREE.Vector3(0,.10,0),shift=new THREE.Vector3(clamp(c.x,-.006,.006),clamp(c.y,-.006,.006),clamp(c.z,-.006,.006)).multiplyScalar(H*weight);
  const moved=p=>p.clone().sub(pivot).applyQuaternion(q).add(pivot).add(shift);
  for(const key of ['head','upperArmL','upperArmR']){
   const part=parts.get(key);if(!part)continue;
   part.joint.position.copy(moved(part.joint.position));part.joint.quaternion.premultiply(q);
  }
  const hair=parts.get('rearHair');if(hair)hair.joint.rotation.z+=clamp(pose.secondary?.hair,-.045,.045);
  const p=parts.get('torso').mesh.geometry.attributes.position,skirt=clamp(pose.secondary?.skirt,-.045,.045);
  for(let i=0;i<p.count;i++){
   const v=new THREE.Vector3().fromBufferAttribute(p,i),y=v.y;
   // Shoulder-height vertices and the shoulder joints receive the same mapping.
   // The painted waist stays fixed; the hem receives only a small lateral bend.
   if(y>0)v.lerp(moved(v),smooth((y-.025)/.40));
   else v.x+=skirt*y*y*1.6;
   p.setXYZ(i,v.x,v.y,v.z);
  }
  p.needsUpdate=true;group.updateMatrixWorld(true);
 }
 function applyFeet(pose){
  if(!active(pose))return; // The existing body adapter restores rest geometry.
  group.updateMatrixWorld(true);
  for(const [side,r]of legs){
   const f=pose.feet[side],target=footTarget(r,f),footQ=new THREE.Quaternion().setFromEuler(new THREE.Euler(clamp(f.pitch,-.18,.18),0,0));
   const ankle=target.clone().sub(new THREE.Vector3(0,r.sole.y-r.ankleY,0).applyQuaternion(footQ));
   const hip=r.part.joint.getWorldPosition(new THREE.Vector3()),delta=ankle.clone().sub(hip),d=clamp(delta.length(),Math.abs(r.a-r.b)+.00001,r.a+r.b),direction=delta.normalize();
   const pole=new THREE.Vector3(side==='left'?.22:-.22,0,.98).addScaledVector(direction,-(side==='left'?.22:-.22)*direction.x-.98*direction.z).normalize();
   const along=(r.a*r.a-r.b*r.b+d*d)/(2*d),knee=hip.clone().addScaledVector(direction,along).addScaledVector(pole,Math.sqrt(Math.max(0,r.a*r.a-along*along)));
   const upperQ=new THREE.Quaternion().setFromUnitVectors(down,knee.clone().sub(hip).normalize()),lowerQ=new THREE.Quaternion().setFromUnitVectors(down,ankle.clone().sub(knee).normalize());
   const inverse=r.part.mesh.matrixWorld.clone().invert(),attr=r.part.mesh.geometry.attributes.position;
   for(let i=0;i<attr.count;i++){
    const x=r.rest[i*3],y=r.rest[i*3+1],z=r.rest[i*3+2];
    const upper=new THREE.Vector3(x,y,z).applyQuaternion(upperQ).add(hip),shin=new THREE.Vector3(x,y+r.a,z).applyQuaternion(lowerQ).add(knee),shoe=new THREE.Vector3(x,y-r.ankleY,z).applyQuaternion(footQ).add(ankle);
    upper.lerp(shin,smooth((-y-r.a+.035)/.070)).lerp(shoe,smooth((-y+r.ankleY+.023)/.046)).applyMatrix4(inverse);
    attr.setXYZ(i,upper.x,upper.y,upper.z);
   }
   attr.needsUpdate=true;r.part.mesh.geometry.computeBoundingBox();
  }
 }
 return {applyChest,applyFeet};
}

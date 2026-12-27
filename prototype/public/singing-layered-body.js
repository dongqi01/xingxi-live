import * as THREE from './vendor/three.module.js';
const clamp=(v,a=0,b=1)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):a;
const smooth=v=>{const t=clamp(v);return t*t*(3-2*t);};
const n=v=>Number.isFinite(v)?v:0;
const down=new THREE.Vector3(0,-1,0);

// The source has one painted leg per side. A subdivided mesh projects a short
// thigh/shin chain while the shoe region stays rigid. This is finite 2D skinning,
// not newly painted side views, and the original texture/UVs remain untouched.
export function createSingingLayeredBody({group,parts,height:H}){
 group.updateMatrixWorld(true);
 const legs=new Map();
 for(const [side,key]of [['left','legL'],['right','legR']]){
  const part=parts.get(key);if(!part)continue;
  const g=part.mesh.geometry;g.computeBoundingBox();const sole=new THREE.Vector3(0,g.boundingBox.min.y,0);
  const restSole=group.worldToLocal(part.mesh.localToWorld(sole.clone()));
  const a=part.spec.size[1]*.38,b=part.spec.size[1]*.35;
  legs.set(side,{part,rest:new Float32Array(g.attributes.position.array),restSole,sole,a,b,ankleY:-(a+b)});
  g.attributes.position.setUsage(THREE.DynamicDrawUsage);
 }
 function targetFoot(side,record,pose){
  const f=pose.feet?.[side]||{};
  return group.localToWorld(record.restSole.clone().add(new THREE.Vector3(clamp(f.x,-.1,.1),clamp(f.y,0,.08),clamp(f.z,-.1,.1)).multiplyScalar(H)));
 }
 function ensureReach(pose){
  group.updateMatrixWorld(true);let lower=0;
  for(const [side,r]of legs){
   const ankle=targetFoot(side,r,pose);ankle.y+=r.ankleY-r.sole.y;
   const hip=r.part.joint.getWorldPosition(new THREE.Vector3()),dx=hip.x-ankle.x,dz=hip.z-ankle.z;
   const margin=.003*clamp(pose.props?.microphone?.hold);
   const vertical=Math.sqrt(Math.max(.001,(r.a+r.b-margin)**2-dx*dx-dz*dz));
   lower=Math.max(lower,hip.y-ankle.y-vertical);
  }
  if(lower>0){parts.get('torso').joint.position.y-=Math.min(.08,lower);group.updateMatrixWorld(true);}
 }
 function applyChest(pose){
  if(!['singing','comedy'].includes(pose.performanceKind)||!pose.feet||pose.props?.microphone?.visible!==true)return;
  ensureReach(pose);
  const c=pose.chest||{},q=new THREE.Quaternion().setFromEuler(new THREE.Euler(n(c.rx),n(c.ry),n(c.rz))),pivot=new THREE.Vector3(0,.10,0),shift=new THREE.Vector3(n(c.x),n(c.y),n(c.z)).multiplyScalar(H);
  const moved=p=>p.clone().sub(pivot).applyQuaternion(q).add(pivot).add(shift);
  for(const key of ['head','upperArmL','upperArmR']){
   const part=parts.get(key);if(!part)continue;
   part.joint.position.copy(moved(part.joint.position));part.joint.quaternion.premultiply(q);
   if(key.startsWith('upperArm'))part.singingBasePosition=part.joint.position.clone();
  }
  const hair=parts.get('rearHair');if(hair)hair.joint.rotation.z+=clamp(pose.secondary?.hair,-.3,.3);
  const p=parts.get('torso').mesh.geometry.attributes.position,skirt=clamp(pose.secondary?.skirt,-.3,.3);
  for(let i=0;i<p.count;i++){
   const v=new THREE.Vector3().fromBufferAttribute(p,i),restY=v.y;
   if(restY>0)v.lerp(moved(v),smooth((restY-.015)/.55));
   else {const weight=clamp(-restY/.69);v.x+=skirt*restY*restY*1.6;v.y+=skirt*.15*v.x*weight*weight;v.z+=Math.sin(v.x*3.8)*Math.abs(skirt)*weight*.07;}
   p.setXYZ(i,v.x,v.y,v.z);
  }
  p.needsUpdate=true;group.updateMatrixWorld(true);
 }
 function applyFeet(pose){
  const active=['singing','comedy'].includes(pose.performanceKind)&&pose.feet&&pose.props?.microphone?.visible===true;
  group.updateMatrixWorld(true);
  for(const [side,r]of legs){
   const attr=r.part.mesh.geometry.attributes.position;
   if(!active){attr.array.set(r.rest);attr.needsUpdate=true;r.part.mesh.geometry.computeBoundingBox();continue;}
   const target=targetFoot(side,r,pose),footQ=new THREE.Quaternion().setFromEuler(new THREE.Euler(clamp(pose.feet[side]?.pitch,-.3,.3),0,0));
   const ankle=target.clone().sub(new THREE.Vector3(0,r.sole.y-r.ankleY,0).applyQuaternion(footQ));
   const margin=.001*clamp(pose.props?.microphone?.hold);
   const hip=r.part.joint.getWorldPosition(new THREE.Vector3()),delta=ankle.clone().sub(hip),d=clamp(delta.length(),Math.abs(r.a-r.b)+.001,r.a+r.b-margin),direction=delta.normalize();
   const sign=side==='left'?1:-1,pole=new THREE.Vector3(sign*.32,0,.95);pole.addScaledVector(direction,-pole.dot(direction)).normalize();
   const along=(r.a*r.a-r.b*r.b+d*d)/(2*d),knee=hip.clone().addScaledVector(direction,along).addScaledVector(pole,Math.sqrt(Math.max(0,r.a*r.a-along*along)));
   const upperQ=new THREE.Quaternion().setFromUnitVectors(down,knee.clone().sub(hip).normalize()),lowerQ=new THREE.Quaternion().setFromUnitVectors(down,ankle.clone().sub(knee).normalize());
   const inverse=r.part.mesh.matrixWorld.clone().invert();
   for(let i=0;i<attr.count;i++){
    const x=r.rest[i*3],y=r.rest[i*3+1],z=r.rest[i*3+2];
    const upper=new THREE.Vector3(x,y,z).applyQuaternion(upperQ).add(hip);
    const lower=new THREE.Vector3(x,y+r.a,z).applyQuaternion(lowerQ).add(knee);
    const shoe=new THREE.Vector3(x,y-r.ankleY,z).applyQuaternion(footQ).add(ankle);
    const belowKnee=smooth((-y-r.a+.035)/.070),belowAnkle=smooth((-y+r.ankleY+.023)/.046);
    upper.lerp(lower,belowKnee).lerp(shoe,belowAnkle).applyMatrix4(inverse);attr.setXYZ(i,upper.x,upper.y,upper.z);
   }
   attr.needsUpdate=true;r.part.mesh.geometry.computeBoundingBox();
  }
 }
 return {applyChest,applyFeet};
}

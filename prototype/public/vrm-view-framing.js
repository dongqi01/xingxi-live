import * as THREE from './vendor/three.module.js';
/** Inspect sleeve/hand contact and garment surfaces at a useful scale. */
export function getVrmBodyView(actor,camera){
 if(!actor?.vrm?.humanoid)return null;
 actor.group.updateMatrixWorld(true);const h=actor.metadata.normalization.height;
 const points=['hips','chest','neck','leftHand','rightHand','leftLowerLeg','rightLowerLeg'].map(n=>actor.vrm.humanoid.getRawBoneNode(n)).filter(Boolean).map(b=>b.getWorldPosition(new THREE.Vector3()));
 if(points.length<3)return null;
 const bounds=new THREE.Box3().setFromPoints(points),size=bounds.getSize(new THREE.Vector3()),target=bounds.getCenter(new THREE.Vector3());
 const width=Math.max(size.x+h*.14,h*.48),viewHeight=Math.max(size.y+h*.12,h*.42),tan=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
 return {target,distance:Math.max(viewHeight,width/camera.aspect)/(2*tan)*1.08,width,viewHeight,source:'torso-and-hand-bones'};
}
/** Focus a local candidate, without changing any character or bone transform. */
export function getVrmFaceView(actor,camera){
 if(!actor?.vrm?.humanoid)return null;
 actor.group.updateMatrixWorld(true);const humanoid=actor.vrm.humanoid,head=humanoid.getRawBoneNode('head');if(!head)return null;
 const left=humanoid.getRawBoneNode('leftEye'),right=humanoid.getRawBoneNode('rightEye'),height=actor.metadata.normalization.height,target=new THREE.Vector3();let width,viewHeight,source;
 if(left&&right){const a=left.getWorldPosition(new THREE.Vector3()),b=right.getWorldPosition(new THREE.Vector3()),spacing=a.distanceTo(b);target.copy(a).add(b).multiplyScalar(.5);width=Math.max(spacing*3.9,height*.34);viewHeight=Math.max(spacing*4.0,height*.40);source='eye-bone-midpoint';}
 else{head.getWorldPosition(target);target.y+=height*.1;width=height*.45;viewHeight=height*.48;source='head-bone-fallback';}
 const tan=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));return {target,distance:Math.max(viewHeight,width/camera.aspect)/(2*tan)*1.08,width,viewHeight,source};
}

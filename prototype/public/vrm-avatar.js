import * as THREE from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {VRMLoaderPlugin} from './vendor/three-vrm.module.js';
import {createVrmPhysicsScale} from './vrm-physics-scale.js';
import {AvatarAssetError} from './avatar-asset.js';
import {inspectEmbeddedVrm,VRM_LIMITS} from './vrm-preflight.js';
export {inspectEmbeddedVrm,VRM_LIMITS};
const clamp=(v,a,b)=>Number.isFinite(v)?THREE.MathUtils.clamp(v,a,b):0;
const quaternion=(x=0,y=0,z=0)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z)).toArray();
export const VRM_TEST_MOTIONS=Object.freeze([{id:'stand',title:'自然站姿'},{id:'t-pose',title:'标准 T 姿势'},{id:'wave',title:'招手关节检查'},{id:'knees',title:'膝踝屈伸检查'},{id:'fingers',title:'指节开合检查'}]);
/** Small original joint diagnostics, not a full dance retarget or mocap. */
export function sampleVrmTestPose(kind,time=0){
 const t=clamp(time,0,3600),p={};if(kind==='t-pose')return p;
 const rot=(name,x,y,z)=>{p[name]={rotation:quaternion(x,y,z)};};
 // A flared skirt needs relaxed hands in front of its side panels. The old
 // straight coronal hang buried the actual K hand mesh in the skirt. Keep
 // limb lengths unchanged: a small shoulder reach and elbow flexion provide
 // clearance, instead of translating/scaling the hands or narrowing clothes.
 rot('leftUpperArm',-.22,0,-1.15);rot('rightUpperArm',-.22,0,1.15);rot('leftLowerArm',0,-.40,-.08);rot('rightLowerArm',0,.40,.08);
 if(kind==='wave'){
  rot('rightUpperArm',-.1,0,.15);rot('rightLowerArm',0,0,-1.72);rot('rightHand',.10*Math.sin(t*4),0,.17*Math.sin(t*4));rot('head',0,.07*Math.sin(t*1.3),.025*Math.sin(t*1.1));
 }else if(kind==='knees'){
  const bend=.13*(1-Math.cos(t*2));for(const s of ['left','right']){rot(s+'UpperLeg',-bend/2,0,0);rot(s+'LowerLeg',bend,0,0);rot(s+'Foot',-bend/2,0,0);}
 }else if(kind==='fingers'){
  rot('leftUpperArm',0,0,-.7);rot('rightUpperArm',0,0,.7);
  for(const side of ['left','right'])for(const finger of ['Index','Middle','Ring','Little'])for(const joint of ['Proximal','Intermediate','Distal'])rot(side+finger+joint,0,(side==='left'?-1:1)*.55*(1-Math.cos(t*2.4)),0);
 }
 return p;
}
function disposeScenes(scenes){
 const geometries=new Set(),materials=new Set(),textures=new Set(),skeletons=new Set(),images=new Set();
 for(const scene of scenes)scene?.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.skeleton)skeletons.add(o.skeleton);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[])materials.add(m);});
 for(const m of materials)for(const v of Object.values(m))if(v?.isTexture)textures.add(v);
 for(const t of textures){if(t.source?.data?.close)images.add(t.source.data);t.dispose();}for(const im of images)im.close();for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const s of skeletons)s.dispose();
}
export async function loadVrmAvatar(file,{signal,onProgress=()=>{}}={}){
 const aborted=()=>{if(signal?.aborted)throw new DOMException('VRM 载入已取消。','AbortError');};aborted();
 if(!file||typeof file.arrayBuffer!=='function'||!/^.+\.vrm$/i.test(file.name??'')||!Number.isSafeInteger(file.size)||file.size<=0||file.size>VRM_LIMITS.fileBytes)throw new AvatarAssetError('INVALID_FILE','请选择不超过 40 MB 的本地 .vrm 文件。');
 onProgress('正在读取本机文件');const buffer=await file.arrayBuffer();aborted();if(!(buffer instanceof ArrayBuffer)||buffer.byteLength!==file.size)throw new AvatarAssetError('INVALID_FILE','文件读取长度不一致。');
 onProgress('正在核查骨架、图片与资源预算');const report=inspectEmbeddedVrm(buffer);aborted();
 const manager=new THREE.LoadingManager(),urls=new Set();manager.setURLModifier(url=>{if(!url.startsWith('blob:'))throw new AvatarAssetError('EXTERNAL_RESOURCE','已阻止模型访问外部资源。');urls.add(url);return url;});
 let gltf,actor;
 try{
  onProgress('正在解析标准 VRM 与 MToon');const loader=new GLTFLoader(manager);loader.register(parser=>new VRMLoaderPlugin(parser));gltf=await loader.parseAsync(buffer,'');aborted();
  const vrm=gltf.userData.vrm;if(!vrm?.humanoid||vrm.meta?.metaVersion!=='1')throw new AvatarAssetError('INVALID_VRM','官方解析器未识别到 VRM 1.0 人形骨架。');
  const group=new THREE.Group();group.name='Independent_VRM_Lab';group.add(vrm.scene);group.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(vrm.scene),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  if(![size.x,size.y,size.z].every(Number.isFinite)||size.y<.01||size.y>100||size.x>100||size.z>100)throw new AvatarAssetError('INVALID_VRM','模型实际尺寸无效。');
  const placement=new THREE.Group(),scale=3.3/size.y;group.remove(vrm.scene);placement.add(vrm.scene);group.add(placement);placement.scale.setScalar(scale);placement.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);
  vrm.scene.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.castShadow=true;o.receiveShadow=true;}});if(vrm.lookAt)vrm.lookAt.autoUpdate=false;
  let disposed=false,selected='neutral',strength=1,blink=0,yaw=0,pitch=0,physics=false;const clipFace=new Map(),sentFace=new Map();
  const physicsUnits=createVrmPhysicsScale(vrm),displayScale=new THREE.Vector3();
  const syncPhysicsUnits=()=>{placement.updateWorldMatrix(true,true);placement.getWorldScale(displayScale);if(Math.max(displayScale.x,displayScale.y,displayScale.z)-Math.min(displayScale.x,displayScale.y,displayScale.z)>1e-6*Math.max(1,displayScale.x))throw new AvatarAssetError('INVALID_PHYSICS_SCALE','头发物理需要等比例缩放模型。');physicsUnits.sync(displayScale.x);};
  const capabilities={...report.capabilities,expressions:report.capabilities.expressions.filter(name=>!!vrm.expressionManager?.getExpression(name)),lookAt:report.capabilities.lookAt&&!!vrm.lookAt};
  actor={group,vrm,capabilities,metadata:{name:String(vrm.meta.name??'自有 VRM').slice(0,120),authors:(vrm.meta.authors??[]).map(a=>String(a).slice(0,120)),stats:report.stats,loader:'@pixiv/three-vrm 3.5.5 / Three r180',normalization:{scale,height:3.3}},
   setExpression(name,value=1){if(name!=='neutral'&&!capabilities.expressions.includes(name))return false;selected=name;strength=clamp(value,0,1);return true;},
   setBlink(value){blink=clamp(value,0,1);},setGaze(x,y){yaw=clamp(x,-35,35);pitch=clamp(y,-25,25);},
   setPhysics(value){physics=value===true;syncPhysicsUnits();vrm.humanoid.update();group.updateMatrixWorld(true);vrm.springBoneManager?.reset();},
   setTestPose(kind,time){vrm.humanoid.resetNormalizedPose();vrm.humanoid.setNormalizedPose(sampleVrmTestPose(kind,time));},
   update(delta=0){if(disposed)return;const dt=clamp(delta,0,.05);vrm.humanoid.update();
    // A .vrma's expression tracks write straight into the expression weights through the mixer, and
    // only when the value changes. Anything that differs from what this actor wrote last time is such
    // a clip value: keep it, and let the face settings add on top (largest wins) instead of wiping it.
    const face=vrm.expressionManager;
    if(face){
     for(const e of face.expressions)if(e.weight!==(sentFace.get(e.expressionName)??0))clipFace.set(e.expressionName,e.weight);
     const want=new Map(clipFace),put=(n,v)=>want.set(n,Math.max(want.get(n)??0,v));put(selected,strength);
     if(capabilities.expressions.includes('blink'))put('blink',blink);else for(const name of ['blinkLeft','blinkRight'])put(name,blink);
     for(const e of face.expressions)e.weight=want.get(e.expressionName)??0;
    }
if(vrm.lookAt){vrm.lookAt.yaw=yaw;vrm.lookAt.pitch=pitch;vrm.lookAt.update(0);}if(face){for(const e of face.expressions)sentFace.set(e.expressionName,e.weight);face.update();}group.updateMatrixWorld(true);
    vrm.nodeConstraintManager?.update();group.updateMatrixWorld(true);
    syncPhysicsUnits();physicsUnits.step(dt);if(physics&&dt>0)vrm.springBoneManager?.update(dt);for(const m of vrm.materials??[])m.update?.(dt);group.updateMatrixWorld(true);
   },
   dispose(){if(disposed)return;disposed=true;physicsUnits.dispose();group.removeFromParent();disposeScenes(gltf.scenes??[vrm.scene]);group.clear();}
  };actor.setTestPose('stand',0);actor.update(0);aborted();onProgress('模型已载入，等待人工画面验收');return actor;
 }catch(error){if(actor)actor.dispose();else if(gltf)disposeScenes(gltf.scenes??[gltf.scene]);if(error instanceof AvatarAssetError||error?.name==='AbortError')throw error;throw new AvatarAssetError('PARSE_FAILED','VRM 解析失败。请核查骨架、材质和嵌入图片；当前模型保留。');}
 finally{for(const url of urls)URL.revokeObjectURL(url);}
}

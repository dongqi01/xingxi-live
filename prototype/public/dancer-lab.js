// V30 dancer lab: plays VRM Animation (.vrma) clips on the generated dancer VRM.
// Local files only; nothing here is wired into the live room yet.
import * as THREE from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {loadVrmAvatar} from './vrm-avatar.js';
import {VRMAnimationLoaderPlugin,createVRMAnimationClip} from './vendor/three-vrm-animation.module.js';

const $=id=>document.getElementById(id),canvas=$('canvas'),status=text=>{$('status').textContent=text;};
const renderer=new THREE.WebGLRenderer({canvas,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
const scene=new THREE.Scene();scene.background=new THREE.Color('#dce9ec');
const camera=new THREE.PerspectiveCamera(30,1,.05,100);
scene.add(new THREE.HemisphereLight(0xf5fbff,0x7a9aa3,2.2));const sun=new THREE.DirectionalLight(0xffffff,2);sun.position.set(-2,4,3);scene.add(sun);
const floor=new THREE.Mesh(new THREE.CircleGeometry(3,64),new THREE.MeshStandardMaterial({color:0xc8dadd}));floor.rotation.x=-Math.PI/2;scene.add(floor);
const clay=new THREE.MeshStandardMaterial({color:0xd9d9d6,roughness:.85});
let actor=null,mixer=null,action=null,angle=0,paused=false,offline=false,clips=new Map(),originals=new Map(),distance=4.6,lift=.35;
const target=new THREE.Vector3(0,.85,0);
function place(){const d=distance;camera.position.set(target.x+Math.sin(angle)*d,target.y+lift,target.z+Math.cos(angle)*d);camera.lookAt(target);}
function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
addEventListener('resize',resize);resize();place();

$('vrm').addEventListener('change',async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    if(actor){scene.remove(actor.group);actor.dispose?.();}
    actor=await loadVrmAvatar(file,{onProgress:status});scene.add(actor.group);riseCache=null;
    originals.clear();actor.vrm.scene.traverse(o=>{if(o.isMesh)originals.set(o,o.material);});
    actor.group.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(actor.group),size=box.getSize(new THREE.Vector3());
    box.getCenter(target);distance=size.y/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))*1.35;place();
    actor.setPhysics($('physics').checked);
    mixer=new THREE.AnimationMixer(actor.vrm.scene);clips.clear();renderClips();
    status(`已载入 ${actor.metadata.name}，人形骨骼 ${actor.metadata.stats.humanoidBones}。再选动作文件。`);
  }catch(error){status('载入失败：'+error.message);}
});
$('vrma').addEventListener('change',async e=>{
  if(!actor){status('先载入舞者 VRM。');return;}
  const loader=new GLTFLoader();loader.register(parser=>new VRMAnimationLoaderPlugin(parser));
  for(const file of e.target.files){
    try{const gltf=await loader.parseAsync(await file.arrayBuffer(),'');const anim=gltf.userData.vrmAnimations?.[0];
      if(!anim)throw new Error('文件里没有 VRM 动作');clips.set(file.name.replace(/\.vrma$/,''),inPlace(createVRMAnimationClip(anim,actor.vrm)));}
    catch(error){status(`${file.name} 载入失败：${error.message}`);}
  }
  renderClips();status(`已载入 ${clips.size} 个动作。`);
});
// Dance clips may travel across the floor; on a fixed stage camera keep the hips over
// their starting spot horizontally (vertical bounce stays). Toggle with #travel.
function inPlace(clip){
  for(const track of clip.tracks){
    if(!track.name.endsWith('.position'))continue;
    const v=track.values,x0=v[0],z0=v[2];track.userData={original:v.slice()};
    if(!$('travel')?.checked)for(let i=0;i<v.length;i+=3){v[i]=x0;v[i+2]=z0;}
  }
  return clip;
}
function renderClips(){
  $('clips').replaceChildren(...[...clips.keys()].map(name=>{const b=document.createElement('button');b.textContent=name;b.dataset.clip=name;b.setAttribute('aria-pressed','false');b.onclick=()=>play(name);return b;}));
}
// Optional soundtrack and reference video, both restarted with the clip and kept on
// the clip's clock (re-synced when they drift more than 80 ms).
const media=()=>[$('bgmAudio'),$('refVideo')].filter(m=>m.src);
function loadMedia(input,el){input.addEventListener('change',()=>{const f=input.files[0];if(!f)return;if(el.src)URL.revokeObjectURL(el.src);el.src=URL.createObjectURL(f);el.hidden=el.tagName==='AUDIO';});}
loadMedia($('bgm'),$('bgmAudio'));loadMedia($('ref'),$('refVideo'));
function syncMedia(force=false){
  if(!action)return;
  for(const m of media()){
    if(paused||offline){m.pause();continue;}
    if(force||Math.abs(m.currentTime-action.time)>.08)m.currentTime=action.time;
    if(m.paused)m.play().catch(()=>{});
  }
}
function play(name){
  if(!mixer)return;action?.stop();action=mixer.clipAction(clips.get(name));action.reset().play();paused=false;actor.setPhysics($('physics').checked);$('pause').setAttribute('aria-pressed','false');syncMedia(true);
  for(const b of $('clips').children)b.setAttribute('aria-pressed',String(b.dataset.clip===name));
  status(`正在播放 ${name} · ${clips.get(name).duration.toFixed(1)} 秒`);
}
for(const b of document.querySelectorAll('[data-angle]'))b.onclick=()=>{angle=Number(b.dataset.angle);place();};
$('clay').onclick=()=>{const on=$('clay').getAttribute('aria-pressed')!=='true';$('clay').setAttribute('aria-pressed',String(on));for(const[mesh,material]of originals)mesh.material=on?clay:material;};
$('pause').onclick=()=>{paused=!paused;$('pause').setAttribute('aria-pressed',String(paused));syncMedia(true);};
// Ground-truth joints for the replica self-check: world position (three.js, metres of
// the display scale) and the projected [x,y] in 0..1 view coordinates.
const JOINTS=['head','neck','leftUpperArm','rightUpperArm','leftLowerArm','rightLowerArm','leftHand','rightHand','leftMiddleProximal','rightMiddleProximal','leftMiddleIntermediate','rightMiddleIntermediate','leftMiddleDistal','rightMiddleDistal','leftIndexProximal','leftIndexIntermediate','leftThumbProximal','leftThumbDistal','leftUpperLeg','rightUpperLeg','leftLowerLeg','rightLowerLeg','leftFoot','rightFoot','leftToes','rightToes'];
function jointPositions(){
  const v=new THREE.Vector3(),out={};
  for(const n of JOINTS){const node=actor?.vrm.humanoid.getRawBoneNode(n);if(!node)continue;node.getWorldPosition(v);const w=v.toArray();v.project(camera);out[n]={w,img:[(v.x+1)/2,(1-v.y)/2]};}
  return out;
}
// Skirt-region rise: every 3rd skinned vertex that hangs between mid-thigh and just above the
// hips in the bind pose and is not carried by a leg, foot, the tail or the hair/head. Returns how far the
// highest of them rose relative to the hips since the bind pose (model metres) and the bone
// that mostly carries it — a dress panel dragged up by a hand shows up here even when the
// skirt's own spring chains hang still.
let riseCache=null;
function skirtRise(){
  if(!actor)return null;const scale=actor.metadata.normalization.scale,hipsNode=actor.vrm.humanoid.getRawBoneNode('hips'),v=new THREE.Vector3();
  if(!riseCache){
    riseCache=[];
    actor.vrm.scene.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;const bones=mesh.skeleton.bones,hi=bones.indexOf(hipsNode);if(hi<0)return;
      const bind=new THREE.Matrix4().copy(mesh.skeleton.boneInverses[hi]).invert().premultiply(mesh.matrixWorld),hips0=new THREE.Vector3().setFromMatrixPosition(bind).y;
      const pos=mesh.geometry.attributes.position,si=mesh.geometry.attributes.skinIndex,sw=mesh.geometry.attributes.skinWeight,ids=[];
      for(let i=0;i<pos.count;i+=3){
        let leg=0,top=-1,topW=0;for(let k=0;k<4;k++){const b=bones[si.getComponent(i,k)],w=sw.getComponent(i,k);if(/UpperLeg|LowerLeg|Foot|Toe|Tail|Hair|Head|Neck/.test(b?.name))leg+=w;if(w>topW){topW=w;top=si.getComponent(i,k);}}
        if(leg>.3)continue;v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);const rel=(v.y-hips0)/scale;
        if(rel>-.42&&rel<.15)ids.push(i,rel,top);
      }
      riseCache.push({mesh,ids});
    });
  }
  const hipsY=hipsNode.getWorldPosition(v).y;let best=-Infinity,bone='';
  for(const {mesh,ids} of riseCache)for(let j=0;j<ids.length;j+=3){mesh.getVertexPosition(ids[j],v);mesh.localToWorld(v);const r=(v.y-hipsY)/scale-ids[j+1];if(r>best){best=r;bone=mesh.skeleton.bones[ids[j+2]]?.name;}}
  return {max:+best.toFixed(4),bone};
}
// Test hooks for scripted review (Playwright): play a clip, seek to a time, read state.
$('physics').onchange=()=>actor?.setPhysics($('physics').checked);
window.dancerLab={play,seek(t){if(action){action.time=t;mixer.update(0);actor.setPhysics($('physics').checked);actor.update(0);}},pause(v=true){paused=v;syncMedia(true);},get clips(){return [...clips.keys()];},get time(){return action?.time??0;},
  // Offline review: stop the realtime loop, then render exact clip times one by one.
  // Physics steps by dt between consecutive calls, so call in time order from 0.
  setOffline(v=true){offline=v;if(v&&action){action.time=0;mixer.update(0);actor.setPhysics($('physics').checked);}syncMedia(true);},
  get actor(){return actor;},
  stepAt(t,dt=0){if(!action)return false;action.time=t;mixer.update(0);actor.update(dt);return true;},
  renderAt(t,dt=0,{type='image/jpeg',quality=.92,joints=false}={}){
    if(!action)return null;action.time=t;mixer.update(0);actor.update(dt);renderer.render(scene,camera);const url=canvas.toDataURL(type,quality);
    return joints?{url,joints:jointPositions()}:url;},
  setClay(on){if(($('clay').getAttribute('aria-pressed')==='true')!==on)$('clay').click();},
  // Skirt review (V30 舞者登台): world positions of every skirt chain's waist joint and hem tip,
  // plus hips and thigh roots, in the display scale (metres × normalization scale).
  skirt(){
    if(!actor)return null;const v=new THREE.Vector3(),at=o=>o.getWorldPosition(v).toArray(),chains={};
    actor.vrm.scene.traverse(o=>{const m=/^J_Sec_Skirt_(\d+)_(0|\d_end)$/.exec(o.name);if(!m)return;(chains[m[1]]??={})[m[2]==='0'?'root':'tip']=at(o);});
    const bone=n=>at(actor.vrm.humanoid.getRawBoneNode(n));
    return {scale:actor.metadata.normalization.scale,hips:bone('hips'),thighs:[bone('leftUpperLeg'),bone('rightUpperLeg')],knees:[bone('leftLowerLeg'),bone('rightLowerLeg')],chains,rise:skirtRise()};
  },
  // Camera framing: fill = fraction of the view height the dancer occupies; aim = 0..1
  // height on the body the camera looks at; lift = camera height above that point.
  // shift: metres the dancer should sit right (+) / left (-) of the view centre, to match
  // where the performer stands in the source video at t=0.
  frame({fov=30,fill=.82,aim=.5,lift:l=.35,angle:a=0,shift=0}={}){
    if(!actor)return;camera.fov=fov;camera.updateProjectionMatrix();angle=a;lift=l;
    const box=new THREE.Box3().setFromObject(actor.group),size=box.getSize(new THREE.Vector3());
    target.set((box.min.x+box.max.x)/2-shift*actor.metadata.normalization.scale,box.min.y+size.y*aim,(box.min.z+box.max.z)/2);
    distance=size.y/fill/(2*Math.tan(THREE.MathUtils.degToRad(fov/2)));place();}};

const clock=new THREE.Clock();let frames=0,since=performance.now();
renderer.setAnimationLoop(()=>{
  if(offline)return;
  const dt=Math.min(clock.getDelta(),.1);syncMedia();
  // actor.update: humanoid normalized→raw, expressions, then spring bones scaled to the display size.
  if(mixer&&!paused)mixer.update(dt);actor?.update(paused?0:dt);
  renderer.render(scene,camera);frames++;
  const now=performance.now();if(now-since>1000){$('fps').textContent=`${Math.round(frames*1000/(now-since))} fps`;frames=0;since=now;}
});

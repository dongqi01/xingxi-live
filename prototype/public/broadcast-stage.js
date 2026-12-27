import * as THREE from './vendor/three.module.js';
import {AJING_RIG} from './ajing-rig-v07.js';
import {loadLayeredAvatar} from './layered-avatar.js';
import {createCharacterDirector} from './character-director.js';
import {validateAvatarRendering} from './avatar-render-check.js';
import {loadAvatarAsset} from './avatar-asset.js';
import {createStudioRoom,fitStudioCamera} from './studio-room.js';
import {createReferenceDanceStage} from './reference-dance-stage.js';
import {REFERENCE_DANCE_CATALOG,REPLICA_DANCE_CATALOG,REPLICAS_ON_AIR} from './dance-library.js';
import {landingLift} from './stage-landing.js';

// Output-only renderer. It never requests replies, voices, credentials or music.
export function createBroadcastStage(canvas,{onReady=()=>{},onFirstFrame=()=>{},onError=()=>{},floor=true}={}){
  const search=globalThis.location?.search||'',isPreview=/[?&]preview(?:[=&]|$)/u.test(search),useOriginals=/[?&]originals(?:[=&]|$)/u.test(search);
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:!isPreview,powerPreference:'low-power'});
  renderer.setPixelRatio(isPreview?1:Math.min(devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-2,2,2.2,-2.2,.1,30);
  camera.position.set(0,1.9,8);camera.lookAt(0,1.9,0);
  scene.add(new THREE.HemisphereLight('#f7f5ee','#718693',2.7));
  const keyLight=new THREE.DirectionalLight('#fff1df',3);keyLight.position.set(-3,6,5);scene.add(keyLight);
  const rimLight=new THREE.DirectionalLight('#c7e9ff',1.7);rimLight.position.set(3,3,-4);scene.add(rimLight);
  const director=createCharacterDirector(),controller=new AbortController();
  const room=createStudioRoom(scene,{onError});
  let programme='chat',landingAt=-Infinity;
  const referenceDances=createReferenceDanceStage({scene,onActive:active=>{if(actor)actor.group.visible=!active;},onError});
  let actor=null,illustration=null,blender=null,blenderPending=null,desiredMode='illustration',disposed=false,pose=null,received=0,frame=0,last=performance.now(),time=0,firstFrame=false;
  const actorPlacement=new WeakMap();
  function renderScene(){
    if(actor){
      const group=actor.group;
      if(!actorPlacement.has(group))actorPlacement.set(group,{position:group.position.clone(),scale:group.scale.clone()});
      const base=actorPlacement.get(group),onFloor=floor&&programme==='chat';
      group.position.copy(base.position);group.scale.copy(base.scale);
      if(onFloor){group.scale.multiplyScalar(1.2);group.position.y=base.position.y*1.2-2.08;}
    }
    renderer.render(scene,camera);if(actor&&!firstFrame){firstFrame=true;onFirstFrame();}
  }
  // A programme change refits the camera; the drawing buffer is reallocated only when the size
  // really changed. Resetting it on every change blocked the page for 2.7 s under software GL
  // (V29 acceptance trace), long enough with a busy machine to expire the output lease.
  let drawn=[0,0],coveredShrunk=false,coveredCache=null,styleObserver=null;
  const hasDom=Boolean(canvas?.ownerDocument&&typeof globalThis.MutationObserver==='function');
  const coveredByLoop=()=>{if(hasDom&&coveredCache!==null)return coveredCache;let hidden=false;try{hidden=typeof getComputedStyle==='function'&&getComputedStyle(canvas).visibility==='hidden';}catch{hidden=false;}if(hasDom)coveredCache=hidden;return hidden;};
  const isHidden=()=>programme==='theatre'||coveredByLoop();
  function wake(){if(disposed||frame||!hasDom||isHidden())return;last=performance.now();frame=requestAnimationFrame(animate);}
  // V30: resizing clears the canvas after this frame was drawn, so the size-change frame is drawn
  // again (the 0.5 s chat→music window transition showed an empty stage to OBS before).
  function resize(redraw=true){if(firstFrame&&coveredByLoop()){coveredShrunk=true;drawn=[1,1];renderer.setSize(1,1,false);return;}const rect=canvas.getBoundingClientRect(),w=Math.max(1,rect.width),h=Math.max(1,rect.height),resized=w!==drawn[0]||h!==drawn[1];if(resized){drawn=[w,h];renderer.setSize(w,h,false);}if(programme==='chat')fitStudioCamera(camera,w/h);else if(programme==='music')fitStudioCamera(camera,w/h,{performance:true});else{camera.left=-2.2*w/h;camera.right=2.2*w/h;camera.top=2.2;camera.bottom=-2.2;camera.position.set(0,1.9,8);camera.lookAt(0,1.9,0);camera.updateProjectionMatrix();}if(redraw!==false&&resized&&frame&&!disposed&&programme!=='theatre')renderScene();}
  const observer=new ResizeObserver(()=>{coveredCache=null;wake();resize(true);});observer.observe(canvas);resize(true);
  const ready=loadLayeredAvatar(AJING_RIG,{signal:controller.signal}).then(value=>{
    if(disposed){value.dispose();return;}
    try{validateAvatarRendering(renderer,value.group,camera,scene);illustration=value;scene.add(value.group);if(desiredMode==='illustration'){actor=value;value.group.visible=!referenceDances.isActive();}else value.group.visible=false;renderScene();onReady();}catch(error){if(actor===value)actor=null;if(illustration===value)illustration=null;value.dispose();onError(error);}
  }).catch(error=>{if(!disposed)onError(error);});
  // Eight-second clips cannot afford a cold output load after their music starts when ?originals is active.
  // In default 4K loop/MV mode, skip eager preloading of baked 3D dance packs + 9 MB replica GLB (renderPose still loads on demand).
  if(useOriginals){
    void ready.then(()=>{if(!disposed)return Promise.allSettled(REFERENCE_DANCE_CATALOG.map(dance=>referenceDances.prepareDance(dance)));}).then(()=>{if(!disposed&&REPLICAS_ON_AIR)return Promise.allSettled(REPLICA_DANCE_CATALOG.map(dance=>referenceDances.prepareDance(dance)));});
  }
  // A loop video fully covers this canvas when CSS hides the avatar window (visibility is inherited, so the canvas reports it).
  // Cache computed visibility via MutationObserver in real DOM so we do not force style calculation 60x/s; fall back directly in unit-test stubs.
  if(hasDom){
    styleObserver=new globalThis.MutationObserver(()=>{coveredCache=null;wake();});
    const host=canvas.ownerDocument.getElementById?.('broadcast');
    if(host)styleObserver.observe(host,{attributes:true,attributeFilter:['data-chat-loop','data-sing-loop','data-programme','class','style']});
    if(canvas.parentElement)styleObserver.observe(canvas.parentElement,{attributes:true,attributeFilter:['style','class','hidden']});
    styleObserver.observe(canvas,{attributes:true,attributeFilter:['style','class','hidden']});
  }
  function animate(now){if(disposed){frame=0;return;}const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;time+=dt;
    if(isHidden()){if(firstFrame&&!coveredShrunk){coveredShrunk=true;drawn=[1,1];renderer.setSize(1,1,false);}if(hasDom&&firstFrame){frame=0;return;}frame=requestAnimationFrame(animate);return;}
    frame=requestAnimationFrame(animate);
    if(coveredShrunk){coveredShrunk=false;resize(false);}
    const fresh=pose&&now-received<1500,bakedDance=referenceDances.renderPose(programme==='music'&&fresh?pose:null);
    if(actor&&!bakedDance){if(actor===blender){if(!fresh&&pose){actor.setPresentationPose(null);pose=null;}}else {const base=fresh&&!pose.referenceDance?pose:director.update(dt),lift=programme==='chat'?landingLift(now-landingAt):0,p=lift?{...base,body:{...(base.body||{}),y:(base.body?.y||0)+lift}}:base;p.atDesk=!floor&&programme==='chat';actor.setPose(p);}actor.update(dt,time);}room.update(time);renderScene();
  }frame=requestAnimationFrame(animate);
  function choose(mode){desiredMode=mode;const next=mode==='blender'?blender:illustration;if(!next)return;if(illustration)illustration.group.visible=next===illustration&&!referenceDances.isActive();if(blender)blender.group.visible=next===blender&&!referenceDances.isActive();actor=next;}
  function ensureBlender(){if(blenderPending)return blenderPending;blenderPending=(async()=>{const r=await fetch('/models/ajing-chibi-v07.glb',{signal:controller.signal});if(!r.ok)throw Error('三维模型未能载入');const next=await loadAvatarAsset(new File([await r.blob()],'ajing-chibi-v07.glb',{type:'model/gltf-binary'}),{signal:controller.signal});if(disposed){next.dispose();return;}try{validateAvatarRendering(renderer,next.group,camera,scene);}catch(e){next.dispose();throw e;}blender=next;scene.add(next.group);choose(desiredMode);if(actor===blender&&pose)blender.setPresentationPose(pose);renderScene();})().catch(e=>{blenderPending=null;if(!disposed)onError(e);});return blenderPending;}
  return {ready,isSleeping(){return frame===0;},setProgramme(value){const next=['chat','music','game','comedy','theatre'].includes(value)?value:'chat';if(programme!==next){if(next==='chat'&&firstFrame)landingAt=performance.now();programme=next;if(next!=='music')referenceDances.reset();room.group.visible=next==='chat';coveredCache=null;wake();resize(true);}},setPose(value,mode='illustration'){pose=value;received=performance.now();choose(value?.referenceDance?'illustration':mode==='blender'?'blender':'illustration');if(desiredMode==='blender'){if(blender)blender.setPresentationPose(value);else void ensureBlender();}wake();},clear(){pose=null;referenceDances.reset();blender?.setPresentationPose(null);},dispose(){disposed=true;styleObserver?.disconnect();referenceDances.dispose();controller.abort();if(frame){cancelAnimationFrame(frame);frame=0;}observer.disconnect();room.dispose();illustration?.dispose();blender?.dispose();renderer.dispose();}};
}

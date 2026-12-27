import * as THREE from './vendor/three.module.js';
import { createWhaleCharacter } from './model-utils.js';
import { createAvatarPerformance } from './avatar-performance.js';
import { createCharacterDirector } from './character-director.js';
import { ACTION_BY_ID, EMOTION_TO_EXPRESSION } from './character-catalog.js';
import { AJING_RIG } from './ajing-rig-v07.js';
import { validateAvatarRendering } from './avatar-render-check.js';
import {createStudioRoom,fitStudioCamera} from './studio-room.js';
import {createPresentationClock} from './presentation-clock.js';
import {createReferenceDanceStage} from './reference-dance-stage.js';
import {createHeldReply} from './held-reply.js';

// An articulated 2D host inside the editable three-dimensional studio.
// Audio supplies setMouth(); animation never invents a speech waveform.
export function createScene(canvas) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#16383f');
  scene.fog = new THREE.Fog('#16383f', 11, 22);
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:false, powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const camera = new THREE.OrthographicCamera(-2.5,2.5,40/9,-40/9,.1,40);
  const cameraPosition = new THREE.Vector3(0,2,8);
  const cameraTarget = new THREE.Vector3(0,2.0,0);
  camera.position.copy(cameraPosition);
  const resources = [];
  const mat = (color, opts={}) => {
    const m = new THREE.MeshStandardMaterial({color, roughness:.53, metalness:0, ...opts});
    resources.push(m); return m;
  };
  const skin=mat('#ffdcc8',{roughness:.65});
  const skinShadow=mat('#e8a18f',{roughness:.7});
  const blue=mat('#408da8',{roughness:.64});
  const blueDark=mat('#245c75',{roughness:.47});
  const blueLight=mat('#74cbd1',{roughness:.59});
  const hairHighlight=mat('#68afbd',{roughness:.65});
  const white=mat('#f9f3df',{roughness:.8});
  const navy=mat('#264b61',{roughness:.8});
  const coral=mat('#ed8d78',{roughness:.58});
  const gold=mat('#e9c68e',{metalness:.5,roughness:.4});
  const ink=mat('#173343',{roughness:.45});
  const wood=mat('#aa7760',{roughness:.76});
  const teal=mat('#416a68',{roughness:.65});
  const glass=mat('#c1ece5',{roughness:.1,metalness:.1,transparent:true,opacity:.24});

  function mesh(geo, material, parent=scene, pos=[0,0,0], scale=[1,1,1]) {
    resources.push(geo);
    const o=new THREE.Mesh(geo, material);
    o.position.set(...pos); o.scale.set(...scale); o.castShadow=true; o.receiveShadow=true;
    parent.add(o); return o;
  }
  function ell(parent,m,p,s){return mesh(new THREE.SphereGeometry(1,40,28),m,parent,p,s);}
  function box(parent,m,p,s,r=.05) {
    // Rounded edges through an extruded rounded rectangle, oriented along Z.
    const [w,h,d]=s, x=-w/2,y=-h/2;
    const rr=Math.min(r,w/2,h/2,d/2);
    const shape=new THREE.Shape();
    shape.moveTo(x+rr,y);shape.lineTo(x+w-rr,y);shape.quadraticCurveTo(x+w,y,x+w,y+rr);
    shape.lineTo(x+w,y+h-rr);shape.quadraticCurveTo(x+w,y+h,x+w-rr,y+h);
    shape.lineTo(x+rr,y+h);shape.quadraticCurveTo(x,y+h,x,y+h-rr);
    shape.lineTo(x,y+rr);shape.quadraticCurveTo(x,y,x+rr,y);
    const g=new THREE.ExtrudeGeometry(shape,{depth:Math.max(.002,d-rr*2),steps:1,bevelEnabled:true,bevelSegments:3,bevelSize:rr*.5,bevelThickness:rr,curveSegments:5});
    g.translate(0,0,-d/2+rr);return mesh(g,m,parent,p);
  }
  function tube(parent,material,points,r=.025,segments=24) {
    const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    return mesh(new THREE.TubeGeometry(curve,segments,r,8,false),material,parent);
  }
  function lock(parent, points, radius, material, flat=.65) {
    const c=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    const steps=32,sides=12,positions=[],normals=[],uv=[],idx=[];
    const frames=c.computeFrenetFrames(steps,false);
    for(let i=0;i<=steps;i++){
      const t=i/steps, p=c.getPointAt(t);
      const rad=radius*(.6+.6*Math.sin(Math.PI*t))*(1-Math.pow(t,4)*.98);
      for(let j=0;j<=sides;j++){
        const a=j/sides*Math.PI*2;
        const n=frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i],Math.sin(a)*flat);
        const q=p.clone().addScaledVector(n,rad);
        positions.push(q.x,q.y,q.z);n.normalize();normals.push(n.x,n.y,n.z);uv.push(j/sides,t);
        if(i<steps&&j<sides){const k=i*(sides+1)+j;idx.push(k,k+sides+1,k+1,k+1,k+sides+1,k+sides+2);}
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
    return mesh(g,material,parent);
  }
  function cylinder(parent,m,p,r1,r2,height){return mesh(new THREE.CylinderGeometry(r1,r2,height,40),m,parent,p);}
  function ring(parent,m,p,r,thick){return mesh(new THREE.TorusGeometry(r,thick,16,80),m,parent,p);}
  function textPlane(text, color, bg, width=1,height=.4,fontSize=70) {
    const c=document.createElement('canvas');c.width=1024;c.height=256;
    const ctx=c.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle=color;ctx.font=`600 ${fontSize}px "Microsoft YaHei", sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,512,130);
    const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;resources.push(texture);
    const material=new THREE.MeshBasicMaterial({map:texture});resources.push(material);
    return mesh(new THREE.PlaneGeometry(width,height),material);
  }

  // Warm soft key and cool underwater fill keep the face readable.
  scene.add(new THREE.HemisphereLight('#ecfbf2','#547676',1.8));
  const key=new THREE.DirectionalLight('#fff1d7',2.5);key.position.set(-3,6,5);key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);key.shadow.camera.left=-5;key.shadow.camera.right=5;key.shadow.camera.top=6;key.shadow.camera.bottom=-3;key.shadow.normalBias=.025;key.shadow.bias=-.0003;scene.add(key);
  const rim=new THREE.DirectionalLight('#9bc9df',1.7);rim.position.set(3,4,-4);scene.add(rim);
  const fill=new THREE.PointLight('#ffb98d',12,7,2);fill.position.set(-2,2.5,1);scene.add(fill);

  // Studio shell and panoramic porthole.
  const wall=mat('#193d43',{roughness:.95});
  box(scene,wall,[0,2.4,-2.25],[12,7,.35],.1);
  const floor=mesh(new THREE.PlaneGeometry(20,20),mat('#3c6967',{roughness:1}),scene,[0,-.18,0]);floor.rotation.x=-Math.PI/2;
  for(let i=-6;i<=6;i++)box(scene,teal,[i*.77,2,-2.02],[.018,6,.035],.005);
  const oceanMat=new THREE.ShaderMaterial({
    uniforms:{time:{value:0}},
    vertexShader:`varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader:`
      varying vec2 vUv; uniform float time;
      void main(){
        vec2 p=vUv;
        vec3 deep=vec3(.035,.16,.22), top=vec3(.18,.46,.49);
        vec3 c=mix(deep,top,smoothstep(.05,.95,p.y));
        float ray=pow(max(0.,sin(p.x*24.+p.y*4.+time*.08)),14.);
        c+=vec3(.12,.22,.19)*ray*.27*smoothstep(.1,.95,p.y);
        float radial=1.-smoothstep(.22,.72,distance(p,vec2(.36,.8)));
        c+=vec3(.05,.12,.1)*radial;
        gl_FragColor=vec4(c,1.);
      }`,
  });resources.push(oceanMat);
  const portal=mesh(new THREE.CircleGeometry(1.75,80),oceanMat,scene,[.35,2.5,-1.99]);
  ring(scene,navy,[.35,2.5,-1.91],1.76,.16);
  ring(scene,gold,[.35,2.5,-1.77],1.72,.035);
  ring(scene,teal,[.35,2.5,-1.81],1.89,.055);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;ell(scene,gold,[.35+Math.cos(a)*1.83,2.5+Math.sin(a)*1.83,-1.69],[.045,.045,.025]);
  }
  const bubbles=[];
  const bubbleMat=new THREE.MeshBasicMaterial({color:'#b9e4d9',transparent:true,opacity:.19});resources.push(bubbleMat);
  for(let i=0;i<18;i++){
    const bubble=ring(scene,bubbleMat,[0,0,-1.90],.016+(i%4)*.008,.002);
    bubble.castShadow=false; bubble.receiveShadow=false;
    bubbles.push({mesh:bubble,seed:i});
  }
  // Stylized seaweed silhouettes through the window.
  const distant=mat('#28666e',{roughness:1});
  for(let i=0;i<7;i++){
    let x=-.9+i*.38,y=1.12;
    const a=lock(scene,[[x,y,-1.94],[x+.12,y+.3,-1.94],[x-.05,y+.65+(i%3)*.2,-1.94]],.055,distant,.25);a.castShadow=false;
  }
  const fish=[];
  const fishMat=mat('#a5d4c8',{transparent:true,opacity:.4,roughness:1});
  for(let i=0;i<8;i++){
    const g=new THREE.Group();scene.add(g);
    ell(g,fishMat,[0,0,0],[.12,.045,.025]);
    const fin=mesh(new THREE.ConeGeometry(.055,.09,3),fishMat,g,[-.13,0,0]);fin.rotation.z=-Math.PI/2;
    fish.push({group:g,seed:i,baseY:1.55+(i%4)*.55});
  }
  // Wall shelves, objects and tiny sign.
  box(scene,wood,[-2.42,2.85,-1.5],[1.3,.12,.5],.035);
  for(let i=0;i<4;i++){
    const book=box(scene,[navy,coral,white,blue][i],[-2.83+i*.19,3.08,-1.53],[.15,.38+(i%2)*.07,.26],.012);book.rotation.z=i===3?-.13:0;
  }
  cylinder(scene,white,[-2.04,3.07,-1.5],.13,.1,.32);
  for(let i=0;i<4;i++)lock(scene,[[-2.04,3.2,-1.5],[-2.2+ i*.1,3.5,-1.5],[-2.25+i*.15,3.55,-1.5]],.06,teal,.5);
  const sign=textPlane('深 海 邮 局','#e6e9ca','#315355',1.45,.36,62);sign.position.set(-2.3,2.3,-1.97);
  box(scene,wood,[2.33,2.9,-1.5],[1.1,.12,.5],.03);
  const jar=cylinder(scene,glass,[2.3,3.15,-1.5],.2,.2,.43);cylinder(scene,gold,[2.3,3.39,-1.5],.21,.21,.045);
  for(let i=0;i<6;i++)ell(scene,gold,[2.3+Math.cos(i)*.1,3.04+(i%3)*.08,-1.48],[.08,.035,.07]);
  const lampGroup=new THREE.Group();lampGroup.position.set(0,.6581,-1);scene.add(lampGroup);
  // Lamps produce warmth without covering the character.
  cylinder(lampGroup,navy,[-1.5,.94,.35],.2,.22,.05);
  tube(lampGroup,navy,[[-1.5,.94,.35],[-1.6,1.7,.25],[-1.3,1.98,.25]],.035);
  const shade=mesh(new THREE.ConeGeometry(.32,.32,48,1,true),gold,lampGroup,[-1.29,1.93,.25]);shade.rotation.z=-.2;
  ell(lampGroup,mat('#fff1c8',{emissive:'#ffca72',emissiveIntensity:.65}),[-1.28,1.8,.25],[.2,.03,.2]);

  const legacyRoomNodes=scene.children.filter(node=>!node.isLight);
  const legacyRoot=new THREE.Group();legacyRoomNodes.forEach(node=>legacyRoot.add(node));scene.add(legacyRoot);
  const prototypeActor=createWhaleCharacter(scene,resources);
  prototypeActor.group.visible=false;
  const performanceController=createAvatarPerformance();
  const characterDirector=createCharacterDirector();
  let rehearsalView=false,motionGain=1,manualExpression=false,lastPose=null,programPose=null,interactionState='idle',actionOrigin='manual',illustrationError='';
  let actor=prototypeActor,importedActor=null,illustratedActor=null,illustrationPromise=null,assetController=null,assetRevision=0,desiredMode='illustration';
  const referenceDances=createReferenceDanceStage({scene,onActive:active=>{actor.group.visible=!active;}});
  const illustrationController=new AbortController();
  let currentMood='neutral',currentSpeaking=false,currentSpeech={};
  // A reply's action held back by a clip that carries its own line (V29, see playReplyPerformance).
  const heldReply=createHeldReply();
  function applyActorState(){actor.setMood(currentMood);actor.setSpeaking(currentSpeaking);actor.setSpeechFrame(currentSpeech);actor.setExpression?.(characterDirector.expression);}
  function releaseImported(){if(importedActor){importedActor.group.removeFromParent();importedActor.dispose();importedActor=null;}}
  function showActor(next){
    prototypeActor.group.visible=next===prototypeActor&&!referenceDances.isActive();
    if(illustratedActor)illustratedActor.group.visible=next===illustratedActor&&!referenceDances.isActive();
    if(importedActor)importedActor.group.visible=next===importedActor&&!referenceDances.isActive();
    actor=next;applyActorState();
  }
  async function ensureIllustration(){
    if(illustratedActor)return illustratedActor;
    if(!illustrationPromise)illustrationPromise=(async()=>{
      illustrationError='';
      const {loadLayeredAvatar}=await import('./layered-avatar.js');
      const next=await loadLayeredAvatar(AJING_RIG,{signal:illustrationController.signal});
      try{
        if(disposed)throw new Error('场景已关闭');
        validateAvatarRendering(renderer,next.group,camera,scene);
        next.group.visible=false;scene.add(next.group);illustratedActor=next;return next;
      }catch(error){next.dispose();throw error;}
    })().catch(error=>{illustrationPromise=null;illustrationError=error?.name==='AvatarRenderValidationError'?error.message:'分层角色图层未完整载入，已保留当前角色。请刷新重试。';throw error;});
    return illustrationPromise;
  }
  async function useIllustration(){
    desiredMode='illustration';++assetRevision;assetController?.abort();
    const next=await ensureIllustration();
    if(disposed||desiredMode!=='illustration')return;
    releaseImported();showActor(next);return next.metadata;
  }
  function usePrototype(){
    renderer.shadowMap.enabled=true;
    desiredMode='prototype';++assetRevision;assetController?.abort();releaseImported();showActor(prototypeActor);setRehearsalView(false);
  }
  async function loadAvatar(file,options={}){
    const revision=++assetRevision;assetController?.abort();const controller=new AbortController();assetController=controller;
    const {loadAvatarAsset}=await import('./avatar-asset.js');
    if(disposed||revision!==assetRevision)throw new Error('角色载入已取消');
    const next=await loadAvatarAsset(file,{...options,signal:controller.signal});
    if(disposed||revision!==assetRevision){next.dispose();throw new Error('角色载入已取消');}
    try{validateAvatarRendering(renderer,next.group,camera,scene);}catch(error){next.dispose();throw error;}
    // All validation and parsing succeeded before replacing the visible actor.
    releaseImported();importedActor=next;scene.add(next.group);desiredMode='imported';showActor(next);
    return {metadata:next.metadata,capabilities:next.capabilities,missingCapabilities:next.missingCapabilities,warnings:next.warnings};
  }
  function resetAvatar(){
    usePrototype();
  }
  async function useBlender(){
    desiredMode='blender';const revision=++assetRevision;assetController?.abort();const controller=new AbortController();assetController=controller;
    const response=await fetch('/models/ajing-chibi-v07.glb',{signal:controller.signal});if(!response.ok)throw Error('三维角色文件未能载入');
    const blob=await response.blob();if(disposed||revision!==assetRevision)throw Error('角色载入已取消');
    const result=await loadAvatar(new File([blob],'ajing-chibi-v07.glb',{type:'model/gltf-binary'}));desiredMode='blender';return result;
  }

  // Match the rig's 1.468 m tabletop. Its front edge is behind the 2D palms
  // (z≈.36–.42), so opaque studio geometry cannot swallow a resting/slapping hand.
  const desk=new THREE.Group();desk.position.set(0,.6581,-1);scene.add(desk);
  // Desk foreground gives scale, occlusion and a believable purpose.
  box(desk,wood,[0,.72,.67],[3.65,.18,1.3],.085);
  box(desk,gold,[0,.774,1.33],[3.48,.025,.035],.01);
  box(desk,navy,[-1.35,.21,.65],[.15,1.05,.18],.025);
  box(desk,navy,[1.35,.21,.65],[.15,1.05,.18],.025);
  box(desk,teal,[0,.825,.79],[1.25,.025,.52],.06);
  // Envelopes and wax seals.
  for(let i=0;i<3;i++){
    const letter=box(desk,white,[.72+i*.035,.85+i*.016,.95],[.48,.018,.3],.008);letter.rotation.y=-.13+i*.12;
  }
  const envelope=new THREE.Group();envelope.position.set(-.1,.85,.8);envelope.rotation.x=-Math.PI/2;envelope.rotation.z=-.15;desk.add(envelope);
  box(envelope,white,[0,0,0],[.48,.29,.018],.006);
  tube(envelope,gold,[[-.225,.13,.016],[0,-.015,.018],[.225,.13,.016]],.005,12);
  ell(envelope,coral,[0,-.016,.026],[.04,.04,.012]);
  // Ceramic whale mug, steam and pencil cup.
  cylinder(desk,blueLight,[1.13,1.0,.65],.16,.14,.3);
  cylinder(desk,ink,[1.13,1.154,.65],.134,.134,.012);
  const handle=ring(desk,blueLight,[1.32,1.02,.65],.1,.035);handle.rotation.y=Math.PI/2;
  ell(desk,ink,[1.085,1.05,.789],[.015,.02,.009]);ell(desk,ink,[1.17,1.05,.789],[.015,.02,.009]);
  tube(desk,ink,[[1.112,1.014,.792],[1.13,1.005,.795],[1.148,1.014,.792]],.004,10);
  const steam=[];const steamMat=mat('#c8e5d3',{transparent:true,opacity:.22});
  for(let i=0;i<2;i++)steam.push(tube(desk,steamMat,[[1.09+i*.08,1.2,.65],[1.06+i*.08,1.32,.65],[1.14+i*.08,1.45,.65],[1.1+i*.08,1.57,.65]],.008,20));
  cylinder(desk,coral,[-1.03,.99,.88],.095,.08,.27);
  for(let i=0;i<3;i++){
    const p=cylinder(desk,[white,blueLight,gold][i],[-1.07+i*.04,1.22,.88],.013,.013,.39);p.rotation.z=(i-1)*.12;
  }
  const nameTag=textPlane('阿 鲸   /   信 箱 营 业 中','#294c57','#f5e5c6',.88,.16,65);nameTag.position.set(-.8,.72,1.345);

  desk.add(nameTag);
  // Ambient particles; never obscure the face.
  const particleCount=55, pa=new Float32Array(particleCount*3), seeds=[];
  for(let i=0;i<particleCount;i++){
    const x=Math.sin(i*47.31)*4;pa[i*3]=x;pa[i*3+1]=(i*.37)%5;pa[i*3+2]=-1.5-Math.abs(Math.sin(i*7))*2;seeds.push(pa[i*3+1]);
  }
  const pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.BufferAttribute(pa,3));resources.push(pg);
  const pm=new THREE.PointsMaterial({color:'#c6f4df',size:.022,transparent:true,opacity:.52,sizeAttenuation:true});resources.push(pm);scene.add(new THREE.Points(pg,pm));
  let legacyDisposed=false;
  function disposeSubtree(rootNode){
    rootNode.traverse?.(node=>{node.geometry?.dispose?.();if(Array.isArray(node.material))node.material.forEach(m=>{m.map?.dispose?.();m.dispose?.();});else if(node.material){node.material.map?.dispose?.();node.material.dispose?.();}});
    rootNode.removeFromParent?.();
  }
  const paintedRoom=createStudioRoom(scene,{onReady(){legacyRoot.visible=false;desk.visible=false;lampGroup.visible=false;if(!legacyDisposed){legacyDisposed=true;disposeSubtree(legacyRoot);disposeSubtree(desk);disposeSubtree(lampGroup);}}});
  let disposed=false,elapsed=0,closeView=false,renderEnabled=true;
  const cameraViews={medium:[0,2.25,6.9],close:[0,2.55,5.9],wide:[0,2.2,8.2]};
  function setRehearsalView(value){
    rehearsalView=!!value;
    desk.visible=false;lampGroup.visible=false;paintedRoom.setRehearsal(rehearsalView);
    canvas.parentElement?.classList.toggle('rehearsal-view',rehearsalView);
    resize();
    return true;
  }
  function playAction(id,options={}){
    if(actor===importedActor&&actor.metadata.ajingRig){const ok=actor.gesture(id);if(ok)actionOrigin='manual';return ok;}
    if(actor!==illustratedActor||!illustratedActor)return false;
    if(!ACTION_BY_ID[id])return false;
    // Authored clips always keep their full pose range. Gentle mode only reduces
    // ambient gaze/breathing; it must never silently disable hands/head/body.
    const ok=characterDirector.playAction(id,{...options,hold:options.hold===true});if(ok)actionOrigin='manual';return ok;
  }
  function stopAction(){
    if(actor===importedActor&&actor.metadata.ajingRig){manualExpression=false;return actor.stopAction();}
    characterDirector.stop();manualExpression=false;actionOrigin='manual';heldReply.clear();
    characterDirector.setSpeaking(currentSpeaking);characterDirector.setSpeech(currentSpeech);
    return true;
  }
  let drawn=[0,0];
  function resize(){
    // Only a real size change reallocates the drawing buffer (see broadcast-stage.js).
    const rect=canvas.getBoundingClientRect(),w=Math.max(1,rect.width),h=Math.max(1,rect.height);
    if(renderEnabled&&(w!==drawn[0]||h!==drawn[1])){drawn=[w,h];renderer.setSize(w,h,false);}fitStudioCamera(camera,w/h,{rehearsal:rehearsalView,close:closeView});
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
  function animate(now,dt,{hidden}){
    if(disposed)return;
    elapsed+=dt;const t=elapsed;
    const attention=performanceController.update(dt);
    const bakedDance=referenceDances.renderPose(programPose);
    if(bakedDance){lastPose=programPose;}
    else if(actor===illustratedActor){
      // The action of a reply that began during such a clip plays once the clip is over, if she
      // is still saying it (V29 rehearsal: the coffee for the first letter after a dance was lost).
      const plan=heldReply.due({actionId:characterDirector.getState().actionId,speaking:currentSpeaking,showOnStage:!!programPose});
      if(plan&&playAction(plan.actionId||'nod')){actionOrigin='reply';characterDirector.setActionPaused(interactionState==='paused');}
      const pose=programPose&&!programPose.referenceDance?structuredClone(programPose):characterDirector.update(dt);
      // Authored poses lead; gaze and small conversational reactions add only
      // when no manual clip is running and never replace expression artwork.
      if(!programPose&&pose.actionId==='idle'&&!pose.sleeping){
        pose.head.ry+=attention.headYaw*motionGain;pose.head.rx+=attention.headPitch*motionGain;
        pose.head.rz+=attention.headRoll*motionGain;
        pose.head.x+=attention.headYaw*.025*motionGain;
        pose.head.y-=Math.max(0,attention.headPitch)*.025*motionGain;
        pose.body.y-=attention.bodyLean*.04*motionGain;
        if(pose.expressionId==='E01'){
          pose.eyes.gazeX+=attention.gazeX;pose.eyes.gazeY+=attention.gazeY;
        }
      }
      if(!programPose&&motionGain<1&&pose.actionId==='idle'){
        for(const name of ['body','tail','armL','armR'])for(const axis of ['x','y','z','rx','ry','rz'])pose[name][axis]*=motionGain;
      }
      pose.atDesk=!rehearsalView&&!programPose;
      // The coffee is fetched from behind the desk front and set down on it (V29).
      pose.props.desk.visible=rehearsalView&&['desk_rest','desk_slap','opening','serve_coffee'].includes(pose.actionId);
      pose.props.box.visible=pose.actionId==='kick_box';
      lastPose=pose;actor.setPose(pose);
    }else {actor.setPerformance?.(attention);actor.setPose?.(programPose);actor.setDeskPose?.(!rehearsalView&&!programPose);}
    if(!bakedDance)actor.update(dt,t);
    // The publisher still needs a fresh pose while the director is behind a
    // game/OBS window. Only GPU and decorative room work can be skipped.
    if(hidden||!renderEnabled)return;
    fish.forEach(({group,seed,baseY})=>{
      group.position.set((((t*.075+seed*.47)%2.8)-1.4)+.35,baseY+Math.sin(t*.7+seed)*.05,-1.88);
      group.scale.x=Math.sin(seed)*.3+.85;
      const dx=group.position.x-.35,dy=group.position.y-2.5;group.visible=dx*dx+dy*dy<2.5;
    });
    oceanMat.uniforms.time.value=t;
    bubbles.forEach(({mesh,seed})=>{
      const x=Math.sin(seed*3.71)*1.45+.35,y=1.04+((seed*.237+t*.055)%2.95);
      mesh.position.set(x+Math.sin(t*.4+seed)*.025,y,-1.9);mesh.visible=(x-.35)**2+(y-2.5)**2<2.7;
    });
    for(let i=0;i<particleCount;i++)pa[i*3+1]=(seeds[i]+t*.04)%5;
    pg.attributes.position.needsUpdate=true;
    steam.forEach((s,i)=>{s.rotation.y=Math.sin(t*.8+i)*.05;});
    paintedRoom.update(t);renderer.render(scene,camera);
  }
  const presentationClock=createPresentationClock(animate,{maxDelta:.05});presentationClock.start();
  const illustrationReady=useIllustration();
  return {
    setMood(value){currentMood=value;performanceController.setMood(value);actor.setMood(value);if(!manualExpression)characterDirector.setExpression(EMOTION_TO_EXPRESSION[value]||'E01');},
    setSpeaking(value){currentSpeaking=!!value;characterDirector.setSpeaking(value);actor.setSpeaking(value);},
    setMouth(value){currentSpeech={open:value,energy:value};actor.setMouth(value);},
    setSpeechFrame(value){currentSpeech={...value};performanceController.setSpeech(value);characterDirector.setSpeech(value);actor.setSpeechFrame(value);},
    setInteractionState(value){interactionState=value;performanceController.setState(value);characterDirector.setActionPaused(value==='paused'&&actionOrigin==='reply');actor.setActionPaused?.(value==='paused'&&actionOrigin==='reply');},
    setAttention:value=>performanceController.setAttention(value),
    setMotionEnabled(value){motionGain=value?1:.35;performanceController.setEnabled(true);},
    react:value=>performanceController.react(value),
    gesture(value){performanceController.react(value);const mapped={blush:'face_cover',celebrate:'wave'}[value]||value;return actor===illustratedActor?playAction(mapped):actor.gesture(value);},
    setExpression(id){if(!characterDirector.setExpression(id))return false;manualExpression=true;actor.setExpression?.(id);return true;},
    // Hand the face back to the current mood after a story beat held an expression.
    clearExpression(){manualExpression=false;const id=EMOTION_TO_EXPRESSION[currentMood]||'E01';characterDirector.setExpression(id);actor.setExpression?.(id);return true;},
    playAction,stopAction,setRehearsalView,
    prepareDance:(dance,options)=>referenceDances.prepareDance(dance,options),
    // A show takes the stage and the desk is off screen: that is when she clears her mug away (V29).
    setProgramPose(value){if(value&&typeof value==='object'&&!programPose){characterDirector.putAwayCoffee();heldReply.clear();}const previousReference=!!programPose?.referenceDance;programPose=value&&typeof value==='object'?value:null;if(!programPose?.referenceDance){referenceDances.reset();if(previousReference)lastPose=null;}paintedRoom.setRehearsal(rehearsalView||!!programPose);},
    getPresentationPose(){if(referenceDances.isActive())return lastPose?structuredClone(lastPose):null;if(actor===importedActor&&actor.metadata.ajingRig)return actor.getPresentationPose();return lastPose?structuredClone(lastPose):null;},
    playReplyPerformance(plan){
      if(actor===importedActor&&actor.metadata.ajingRig){manualExpression=false;actor.setExpression(plan.expressionId||'E01');const ok=actor.gesture(plan.actionId||'nod');if(ok){actionOrigin='reply';actor.setActionPaused(interactionState==='paused');}return ok;}
      manualExpression=false;characterDirector.setExpression(plan.expressionId||'E01');
      // A clip that carries its own line (catch_breath, play_dead) is never cut or restarted
      // by a narration starting over it; once it has ended, the line's action plays (V28).
      if(heldReply.offer(plan,characterDirector.getState().actionId))return true;
      const ok=playAction(plan.actionId||'nod');if(ok){actionOrigin='reply';characterDirector.setActionPaused(interactionState==='paused');}return ok;
    },
    // V29: the mug standing on her desk, for the quiet-room murmurs (none with the 3D actor).
    getCoffee:()=>actor===illustratedActor?characterDirector.coffeeState():null,
    getPerformanceState(){
      if(actor===importedActor&&actor.metadata.ajingRig){const state=actor.getState();return {ready:true,expression:state.expressionId,rehearsalView,action:state.action};}
      const active=characterDirector.active;
      return {ready:!!illustratedActor&&actor===illustratedActor,expression:characterDirector.expression,rehearsalView,
        reason:illustrationError||(illustratedActor&&actor!==illustratedActor?'当前形象未绑定这组动作，请切回“阿鲸 · 分层表演”。':'角色图层加载中，稍后即可试演。'),
        action:active?{id:active.id,elapsed:active.elapsed,duration:ACTION_BY_ID[active.id].durationSec,progress:lastPose?.actionProgress||0}:null};
    },
    loadAvatar,
    resetAvatar,
    useIllustration,
    usePrototype,
    useBlender,
    illustrationReady,
    getAvatarMode(){return referenceDances.isActive()?'illustration':actor===prototypeActor?'prototype':actor===illustratedActor?'illustration':desiredMode==='blender'?'blender':'custom';},
    setCamera(value){closeView=value==='close';resize();},
    setRenderEnabled(value){const next=value===true;if(renderEnabled===next)return;renderEnabled=next;if(!next){drawn=[1,1];renderer.setSize(1,1,false);}else resize();},
    resize,
    dispose(){disposed=true;referenceDances.dispose();presentationClock.dispose();++assetRevision;assetController?.abort();illustrationController.abort();releaseImported();illustratedActor?.dispose();paintedRoom.dispose();observer.disconnect();resources.forEach(r=>r.dispose?.());renderer.dispose();}
  };
}

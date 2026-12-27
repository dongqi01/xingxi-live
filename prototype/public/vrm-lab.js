import * as THREE from './vendor/three.module.js';
import {loadVrmAvatar,VRM_TEST_MOTIONS} from './vrm-avatar.js';
import {createVrmDanceMotion} from './vrm-dance-motion.js';
import {ORIGINAL_DANCE_CATALOG as DANCE_CATALOG,getDanceById} from './dance-library.js';
import {sampleDancePose} from './dance-choreography.js';
import {getVrmFaceView,getVrmBodyView} from './vrm-view-framing.js';
import {createVrmCanvasRecorder} from './vrm-canvas-recorder.js';
import {sampleVrmPerformanceExpression,sampleVrmFaceRelease,VRM_EXPRESSION_LABELS} from './vrm-performance-expression.js';
import {enhanceVrmPerformancePose} from './vrm-performance-phrasing.js';
const $=id=>document.getElementById(id),canvas=$('vrm-canvas'),status=$('vrm-status');
let renderer;try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false});}catch{status.textContent='当前浏览器无法创建 WebGL 预览。请开启硬件加速后重试。';throw new Error('WebGL unavailable');}
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();scene.background=new THREE.Color('#dbe9ed');const camera=new THREE.PerspectiveCamera(36,1,.05,100),target=new THREE.Vector3(0,1.65,0);
scene.add(new THREE.HemisphereLight(0xf3fbff,0x668d99,2));const light=new THREE.DirectionalLight(0xfff8e8,2.4);light.position.set(-3,5,4);light.castShadow=true;light.shadow.mapSize.set(1024,1024);light.shadow.camera.left=-3;light.shadow.camera.right=3;light.shadow.camera.top=4;light.shadow.camera.bottom=-2;light.shadow.bias=-.001;scene.add(light);
const floor=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshStandardMaterial({color:0xc9dce0,roughness:1}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;floor.position.y=-.008;scene.add(floor);
let actor=null,pending=null,generation=0,playing=false,time=0,angle=0,elevation=.1,distance=7,baseDistance=7,drag=null,last=performance.now(),raf=0,disposed=false,danceMotion=null,danceId=null,releasing=false,previousExpression='neutral',recordingStartedAt=0;
let facialPose=null,facialRelease=null,facialReleaseTime=0,performanceCue=null;
let recordingDanceId='ajing-bubble-step',recordingEnhanced=true;
for(const dance of DANCE_CATALOG){const option=document.createElement('option');option.value=dance.id;option.textContent= dance.title;$('record-style').append(option);}$('record-style').value=recordingDanceId;
function recordingState(state){
 const dance=getDanceById($('record-style').value),title=dance.title.replace('原创·','');
 $('record-dance').disabled=!state.supported||!actor||!danceMotion||!!pending||['recording','stopping','disposed'].includes(state.status);
 $('record-style').disabled=$('record-dance').disabled;$('record-dance').textContent=`录制${title}（${Number(dance.duration.toFixed(1))} 秒）`;
 const busy=['recording','stopping','disposed'].includes(state.status);
 $('performance-phrasing').disabled=!danceMotion||!!pending||busy;
 $('natural-face').disabled=!actor||!!pending||busy;
 $('physics').disabled=!actor?.capabilities.springBone||!!pending||busy;
 $('cancel-record').disabled=!['recording','stopping'].includes(state.status);
 if(state.status!=='ready'){$('record-download').hidden=true;$('record-download').removeAttribute('href');}
 $('record-status').textContent=!state.supported?'当前浏览器不支持本地 WebM 录制。':state.status==='recording'?'正在录制实际 WebGL 画布，演完后生成下载。':state.status==='stopping'?'正在封装实际视频帧，请稍候。':state.status==='ready'?'录制已完成，可下载本地试演视频。':state.status==='error'?state.error:`录制将从起势开始，完成整段${title}。`;
}
const recorder=createVrmCanvasRecorder(canvas,{onState:recordingState,onComplete:({url,blob})=>{$('record-download').href=url;$('record-download').download=`阿鲸_自有VRM_${getDanceById(recordingDanceId).title.replace('原创·','')}_${recordingEnhanced?'层次增强':'基础动作'}_试演.webm`;$('record-download').hidden=false;$('record-status').textContent=`录制已完成 · ${recordingEnhanced?'层次增强':'基础动作'} · ${(blob.size/1048576).toFixed(1)} MB · 仅本机下载。`;}});
recordingState(recorder.getState());
$('record-style').addEventListener('change',()=>recordingState(recorder.getState()));
function cancelRecording(){recordingStartedAt=0;recorder.cancel();}
const controls=['expression','expression-weight','blink','gaze-x','gaze-y','motion','play-motion','reset-pose','motion-time','physics','natural-face','performance-phrasing'];
for(const motion of VRM_TEST_MOTIONS){const option=document.createElement('option');option.value=motion.id;option.textContent=motion.title;$('motion').append(option);}
for(const dance of DANCE_CATALOG){const button=document.createElement('button');button.disabled=true;button.textContent=dance.title;button.dataset.dance= dance.id;button.setAttribute('aria-pressed','false');button.addEventListener('click',()=>startDance(dance.id));$('dance-buttons').append(button);}
function syncDanceSelection(){for(const button of $('dance-buttons').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.dance===danceId&&!releasing));}
const show=(text)=>{status.textContent=text;};
function cameraPosition(){camera.position.copy(target).add(new THREE.Vector3(Math.sin(angle)*distance,Math.sin(elevation)*distance,Math.cos(angle)*distance));camera.lookAt(target);}
function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();cameraPosition();}
function fit(){if(actor){actor.group.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(actor.group),size=box.getSize(new THREE.Vector3());box.getCenter(target);const tan=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));baseDistance=Math.max(size.y/(2*tan),size.x/(2*tan*camera.aspect))*1.3;distance=baseDistance;elevation=.08;}cameraPosition();}
function focusFace(){const view=getVrmFaceView(actor,camera);if(!view)return;target.copy(view.target);distance=baseDistance=view.distance;angle=0;elevation=0;cameraPosition();}
function focusBody(){const view=getVrmBodyView(actor,camera);if(!view)return;target.copy(view.target);distance=baseDistance=view.distance;angle=0;elevation=0;cameraPosition();}
function reset(){cancelRecording();playing=false;time=0;danceMotion?.reset();if(danceId)$('expression').value=previousExpression;danceId=null;releasing=false;syncExpression();syncDanceSelection();$('motion-time').value='0';$('motion-time').max='6';$('play-motion').textContent='播放检查';$('time-label').textContent='0.00 秒';$('stop-dance').disabled=true;actor?.setPhysics($('physics').checked);$('dance-status').textContent=actor?'已复位，选择一套原创舞开始试演。':'载入模型后，可检查四套原创舞。';}
function startDance(id){if(!actor||!danceMotion||pending)return;const dance=getDanceById(id);if(!dance)return;cancelRecording();if(!danceId)previousExpression=$('expression').value;danceMotion.reset();actor.setPhysics($('physics').checked);danceId=id;releasing=false;time=0;playing=true;syncDanceSelection();$('motion-time').max=String(dance.duration);$('motion-time').value='0';$('play-motion').textContent='暂停检查';$('stop-dance').disabled=false;if(actor.capabilities.expressions.includes('happy')){$('expression').value='happy';syncExpression();}$('dance-status').textContent=`正在试演 ${dance.title} · ${dance.duration.toFixed(1)} 秒。`;}
function stopDance({keepRecording=false}={}){if(!keepRecording)cancelRecording();if(!danceId||!danceMotion)return;playing=false;releasing=true;syncDanceSelection();facialRelease=facialPose;facialReleaseTime=0;danceMotion.stop();$('play-motion').textContent='播放检查';$('stop-dance').disabled=true;$('dance-status').textContent='正在收势，恢复载入时的站姿。';}
function applyFace(pose){facialPose=pose;actor?.setExpression(pose.expression,pose.strength);actor?.setBlink(pose.blink);actor?.setGaze(pose.gazeX,pose.gazeY);}
function rehearsalPose(){const pose=enhanceVrmPerformancePose(sampleDancePose({style:danceId,time,playing:true}),{enabled:$('performance-phrasing').checked});pose.playing=playing;pose.actionPaused=!playing;return pose;}
function syncExpression(){performanceCue=danceId&&!releasing?rehearsalPose().performance??null:null;applyFace(sampleVrmPerformanceExpression({expression:$('expression').value,strength:Number($('expression-weight').value),blink:Number($('blink').value),gazeX:Number($('gaze-x').value),gazeY:Number($('gaze-y').value),time,duration:getDanceById(danceId)?.duration,active:!!danceId&&!releasing,enabled:$('natural-face').checked,performance:performanceCue}));}
function facts(){
 $('model-name').textContent=actor?.metadata.name??'尚未载入';$('model-author').textContent=actor?'作者：'+actor.metadata.authors.join(' / '):'';$('model-facts').replaceChildren();
 if(actor)for(const[label,value]of [['人形骨骼',actor.metadata.stats.humanoidBones],['顶点',actor.metadata.stats.vertices.toLocaleString()],['MToon 材质',actor.metadata.stats.mtoonCount],['内嵌图片',actor.metadata.stats.images]]){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(value);$('model-facts').append(dt,dd);}
 $('expression').replaceChildren();for(const id of ['neutral',...(actor?.capabilities.expressions??[]).filter(x=>x!=='neutral')]){const o=document.createElement('option');o.value=id;o.textContent=VRM_EXPRESSION_LABELS[id]??id;$('expression').append(o);}
 for(const id of controls)$(id).disabled=!actor;
 const blink=actor?.capabilities.expressions.some(x=>['blink','blinkLeft','blinkRight'].includes(x));$('blink').disabled=!blink;
 $('gaze-x').disabled=$('gaze-y').disabled=!actor?.capabilities.lookAt;$('physics').disabled=!actor?.capabilities.springBone;
 $('gaze-capability').textContent=!actor?'等待视线映射检查':actor.capabilities.lookAt?'已读取实际视线映射；请观察虹膜，确认形变与角度。':'此模型缺少可用视线驱动，相关控制已禁用。';
 $('capabilities').textContent=actor?`映射骨骼：${actor.capabilities.bones.join('、')}。实际表情：${actor.capabilities.expressions.join('、')||'无'}。`:'载入后显示模型真实映射，不以按钮数量代替能力。';
 for(const button of $('dance-buttons').querySelectorAll('button'))button.disabled=!danceMotion;
 if(danceMotion)$('dance-status').textContent='已就绪，选择一套原创舞开始试演。';else if(!actor)$('dance-status').textContent='载入模型后，可检查四套原创舞。';
 recordingState(recorder.getState());
}
$('vrm-file').addEventListener('change',async event=>{
 const file=event.target.files?.[0];if(!file)return;const ticket=++generation;pending?.abort();const abort=new AbortController();pending=abort;reset();
 try{const next=await loadVrmAvatar(file,{signal:abort.signal,onProgress:text=>{if(ticket===generation)show(text);}});if(ticket!==generation||disposed){next.dispose();return;}danceMotion?.dispose();danceMotion=null;actor?.dispose();actor=next;scene.add(actor.group);for(const id of ['blink','gaze-x','gaze-y'])$(id).value='0';$('physics').checked=false;$('motion').value='stand';actor.setTestPose('stand',0);actor.update(0);try{danceMotion=createVrmDanceMotion(actor.vrm,{group:actor.group,height:actor.metadata.normalization.height});}catch{$('dance-status').textContent='此模型暂不能进入标准骨架试舞，其它检查仍可使用。';}facts();syncExpression();fit();canvas.dataset.actorLoaded='true';}
 catch(error){if(ticket===generation&&error.name!=='AbortError')show(error.message||'模型载入失败；原模型保持。');}
 finally{if(ticket===generation){pending=null;recordingState(recorder.getState());}}
});
$('clear-model').addEventListener('click',()=>{generation++;pending?.abort();pending=null;reset();danceMotion?.dispose();danceMotion=null;actor?.dispose();actor=null;$('vrm-file').value='';canvas.dataset.actorLoaded='false';facts();show('模型已卸下，未更改主直播间。');});
for(const id of ['expression','expression-weight','blink','gaze-x','gaze-y'])$(id).addEventListener('input',syncExpression);
$('natural-face').addEventListener('change',syncExpression);
$('performance-phrasing').addEventListener('change',()=>{if(danceId&&!releasing){playing=false;actor?.setPhysics($('physics').checked);$('play-motion').textContent='继续检查';syncExpression();}});
$('motion').addEventListener('change',reset);$('reset-pose').addEventListener('click',()=>{$('motion').value='stand';reset();});
$('stop-dance').addEventListener('click',stopDance);
$('play-motion').addEventListener('click',()=>{if(releasing)return;if(recorder.getState().status==='recording')cancelRecording();if(!playing&&time>=Number($('motion-time').max))time=0;playing=!playing;$('play-motion').textContent=playing?'暂停检查':'继续检查';});
$('motion-time').addEventListener('input',()=>{if(recorder.getState().status==='recording')cancelRecording();playing=false;releasing=false;syncDanceSelection();time=Number($('motion-time').value);$('play-motion').textContent='继续检查';if(danceId)$('stop-dance').disabled=false;actor?.setPhysics($('physics').checked);});
$('record-dance').addEventListener('click',()=>{if(!actor||!danceMotion||pending)return;recordingDanceId=$('record-style').value;recordingEnhanced=$('performance-phrasing').checked;startDance(recordingDanceId);actor.setTestPose('stand',0);actor.update(0);angle=0;fit();renderer.render(scene,camera);recordingStartedAt=performance.now();if(!recorder.start()){playing=false;$('play-motion').textContent='继续检查';}});
$('cancel-record').addEventListener('click',()=>{cancelRecording();stopDance();$('record-status').textContent='录制已取消，片段未保存。';});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&recorder.getState().status==='recording'){cancelRecording();stopDance();$('record-status').textContent='页面离开前台，已取消录制，避免保存停帧片段。';}});
$('physics').addEventListener('change',()=>actor?.setPhysics($('physics').checked));
for(const button of document.querySelectorAll('[data-angle]'))button.addEventListener('click',()=>{angle=Number(button.dataset.angle);cameraPosition();});$('fit-view').addEventListener('click',fit);$('face-view').addEventListener('click',focusFace);$('body-view').addEventListener('click',focusBody);
canvas.addEventListener('pointerdown',event=>{drag={x:event.clientX,y:event.clientY,angle,elevation};canvas.setPointerCapture(event.pointerId);});canvas.addEventListener('pointermove',event=>{if(!drag)return;angle=drag.angle+(event.clientX-drag.x)*.007;elevation=THREE.MathUtils.clamp(drag.elevation+(event.clientY-drag.y)*.003,-.2,.5);cameraPosition();});for(const e of ['pointerup','pointercancel'])canvas.addEventListener(e,()=>{drag=null;});canvas.addEventListener('wheel',event=>{event.preventDefault();distance=THREE.MathUtils.clamp(distance*Math.exp(event.deltaY*.001),baseDistance*.55,baseDistance*2);cameraPosition();},{passive:false});
const observer=new ResizeObserver(resize);observer.observe(canvas);resize();cameraPosition();
function frame(now){if(disposed)return;const dt=Math.min(.05,(now-last)/1000);last=now;let finishRecording=false;if(playing){time=recorder.getState().status==='recording'?Math.max(0,(now-recordingStartedAt)/1000):time+dt;const duration=Number($('motion-time').max);if(time>=duration){time=duration;playing=false;finishRecording=recorder.getState().status==='recording';if(danceId)stopDance({keepRecording:true});else $('play-motion').textContent='播放检查';}$('motion-time').value=String(time);}
 if(actor){
  if(releasing){facialReleaseTime+=dt;if(facialRelease)applyFace(sampleVrmFaceRelease(facialRelease,facialReleaseTime));if(danceMotion.update(dt).status==='idle'){danceId=null;releasing=false;$('motion-time').max='6';time=0;$('motion-time').value='0';$('motion').value='stand';$('expression').value=previousExpression;syncExpression();$('dance-status').textContent='试舞已收势。骨架检查不代表该模型美术和所有接触已通过。';}}
  else if(danceId){const pose=rehearsalPose();const result=danceMotion.apply(pose),feet=result.feet;const soles=feet?.left?.mode==='mesh-sole'&&feet?.right?.mode==='mesh-sole';const phase={prepare:'预备',lead:'眼神先行',gesture:'展开动作',hold:'保持姿势',recover:'收势'}[pose.performance?.phase];$('dance-status').textContent=`${getDanceById(danceId).title} · ${playing?'播放':'暂停'} · ${$('performance-phrasing').checked?'层次增强':'基础动作'}${phase?' · '+phase:''} · ${soles?'实际足部网格锚点':'足部锚点待模型校验'}${result.clap?.active?' · 双掌接触仍需候选画面核查':''}`;}
  else actor.setTestPose($('motion').value,time);
  if(danceId&&!releasing)syncExpression();actor.update(playing||releasing?dt:0);$('time-label').textContent=time.toFixed(2)+' 秒';
 }renderer.render(scene,camera);if(finishRecording)recorder.stop();raf=requestAnimationFrame(frame);}raf=requestAnimationFrame(frame);
addEventListener('pagehide',()=>{disposed=true;generation++;pending?.abort();cancelAnimationFrame(raf);observer.disconnect();recorder.dispose();danceMotion?.dispose();actor?.dispose();floor.geometry.dispose();floor.material.dispose();light.shadow.map?.dispose();renderer.dispose();},{once:true});

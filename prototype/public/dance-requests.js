import {DANCE_CATALOG,parseDanceRequest,lookupDance,isRecordedDance,replicasAllowed,originalsAllowed} from './dance-library.js';
import {sampleDancePose} from './dance-choreography.js';
import {AI_DANCE_CLIPS,aiDancesAllowed} from './ai-dance-library.js';
import {filmPerformerName,LIVE_FILM_RULES} from './dance-film-policy.js';
import {resolveShortTheatreCommand} from './short-theatre-library.js';
import {STAGE_LIGHT_SCENES} from './stage-light-scenes.js';

// A dedication ("献给海盐") reads as such in the feed, not "给 献给海盐 跳".
const forWhom=name=>/^献给/u.test(String(name))?`${name}，`:`给 ${name} `;
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SIGN_OFF_DANCE='ajing-office-off';
// A gift show is a cut of a routine under its own programme name.
const showName=entry=>entry.showTitle||entry.dance.title;
const isReplica=dance=>dance?.sourceType==='video-replica';
const originals=DANCE_CATALOG.filter(d=>d.sourceType==='original-choreography'),shorts=DANCE_CATALOG.filter(d=>d.shortDance);
const count=n=>['零','一','两','三','四','五','六','七','八','九','十'][n]??String(n);
const stageLightMarkup=()=>`<section class="stage-light-controls"><strong>舞台灯光</strong><small>只对透明舞台的舞蹈生效；自带场景的节目沿用片中灯光。</small><div class="show-buttons"><button class="outline-light" data-light-toggle aria-pressed="false">灯光：关（点这里打开）</button></div><div class="show-buttons stage-light-scenes">${STAGE_LIGHT_SCENES.map(scene=>`<button class="outline-light" data-light-scene="${scene.id}" aria-pressed="false" title="${escape(scene.note)}">${escape(scene.label)}</button>`).join('')}</div></section>`;
export function buildDanceRequestMarkup(allowed=replicasAllowed(),films=aiDancesAllowed()?AI_DANCE_CLIPS:[],originalsOn=originalsAllowed()){
  // Off air, the original routines and the short reference dances leave the cards too (operator 2026-11-10).
  const replicas=allowed?DANCE_CATALOG.filter(isReplica):[],cards=DANCE_CATALOG.filter(d=>isReplica(d)?allowed:originalsOn);
  return `<details class="show-section dance-requests"><summary>舞蹈与排队 <span data-ref="dance-film-state" role="status" hidden></span><span data-ref="dance-state">${originalsOn?`${count(originals.length)}套原创 · ${count(shorts.length)}支参考短舞`:'原创舞已下架'}${replicas.length?` · ${count(replicas.length)}支复刻舞`:''}${films.length?` · ${count(films.length)}支舞蹈 MV`:''}</span></summary><p>${originalsOn?`发送「跳 手势舞」即可点名，只说「跳个舞」阿鲸会自己挑一支。原创舞和参考短舞配原创采样配乐；${shorts.map(d=>d.title).join('、')}是 8 秒参考短舞。`:films.length?'五支舞蹈 MV 已升级为送礼专属舞台（不再免费随机轮播）：爱你哟（52钻）或心愿池满池优先表演阿鲸《小短腿舞》《肥鱼摇》，亲吻（99钻）触发阿鲸弹钢琴，520钻+ 压轴解锁汐姐三支热舞。':'舞蹈片库暂时没有可点播的节目。'}${replicas.length?`${replicas.map(d=>d.title).join('、')}是抖音热门舞的复刻，由汐姐登台、用原视频原声，阿鲸这时下台休息。`:''}${films.length?`点卡片可在导演台直接试播，每场礼物舞台最多放 ${LIVE_FILM_RULES.limit} 支。`:''}</p><p><a href="/dances/audio/CREDITS.html" target="_blank" rel="noreferrer">配乐署名与素材许可</a></p><p data-ref="dance-feedback" role="status" class="dance-feedback"></p><div class="dance-cards">${cards.map(d=>`<button class="outline-light" data-dance-id="${d.id}"><strong>${d.title}</strong><small>${Math.round(d.duration)} 秒${d.shortDance?'短舞':''}${Number.isFinite(d.bpm)?` · ${Math.round(d.bpm)} BPM`:''}</small>${d.replicaLabel?`<small>${escape(d.replicaLabel)} · 汐姐登台</small><small>口令：${escape(d.command)}</small>`:d.music?.title?`<small>配乐：${escape(d.music.title)}</small>`:''}<small>${d.description}</small></button>`).join('')}${films.map(f=>`<button class="outline-light" data-film-id="${escape(f.id)}"><strong>${escape(f.title)}</strong><small>${Math.round(f.verification.duration)} 秒 · ${f.reviewPending?'返修预览':'点舞 MV'}</small><small>口令：${escape(f.command)}</small><small>${f.performer?filmPerformerName(f)+'登台 · ':''}${f.layered?'可切换舞台灯光':'自带场景和灯光'}${f.release==='review'?' · 待运营打分':''}</small></button>`).join('')}</div>${films.length?stageLightMarkup():''}<details><summary>点舞测试</summary><div class="show-fields"><label>舞蹈名称<input data-ref="dance-command" placeholder="点舞 肥鱼摇 / 跳 小短腿舞" maxlength="100"></label><label>观众<input data-ref="dance-viewer" value="本地海友" maxlength="40"></label></div><div class="show-buttons"><button data-ref="dance-send" class="outline-light">发送点舞弹幕</button></div></details><div class="show-buttons"><button data-ref="dance-pause" class="outline-light" disabled>暂停舞蹈</button><button data-ref="dance-resume" class="outline-light" disabled>继续点舞队列</button><button data-ref="dance-stop" class="outline-light">停止并清空点舞</button></div><div data-ref="dance-queue" class="request-list"></div></details>`;
}
export const danceRequestMarkup=buildDanceRequestMarkup();

// A quiet, original 32-beat accompaniment. This is not a substitute recording
// for a requested song. Its time base is shared with the authored choreography.
// Since V27 it only plays when an original routine's recording is unavailable.
function accompaniment(context,dance,offset=0){
  const nodes=[],master=context.createGain(),start=context.currentTime+.04,beat=60/dance.bpm;
  master.gain.value=.055;master.connect(context.destination);
  function tone(relative,frequency,duration,volume,type='sine'){
    duration=Math.min(duration,dance.duration-relative);
    const remaining=relative+duration-offset;if(remaining<=0)return;
    const age=Math.max(0,offset-relative),attack=Math.min(.012,duration/3),at=start+Math.max(0,relative-offset);
    const envelopeAt=time=>time<attack?volume*time/attack:volume*Math.pow(.0001/volume,(time-attack)/(duration-attack));
    // Continue only the unplayed note tail. Re-attacking a partly played drum
    // at full volume would sound like a second beat even with a correct clock.
    const fade=age>0?Math.min(age<attack?attack-age:.006,remaining/3):attack;
    const peak=age>0?Math.max(.0001,envelopeAt(age+fade)):volume;
    duration=Math.min(duration,remaining);
    const oscillator=context.createOscillator(),gain=context.createGain();nodes.push(oscillator,gain);oscillator.type=type;oscillator.frequency.value=frequency;
    gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(peak,at+fade);gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    oscillator.connect(gain);gain.connect(master);oscillator.start(at);oscillator.stop(at+duration+.015);
  }
  const melody=[293.66,440,523.25,440,349.23,440,587.33,523.25];
  let stopped=false;const stop=()=>{if(stopped)return;stopped=true;for(const node of nodes){try{node.stop?.();}catch{}try{node.disconnect();}catch{}}master.disconnect();};
  try{for(let i=0;i<32;i++){tone(i*beat,i%4===0?73.42:146.83,.13,.8);tone(i*beat+beat*.5,melody[i%8],beat*.8,.30,'triangle');if(i%2)tone(i*beat,1174.66,.045,.13);}}
  catch(error){stop();throw error;}
  return {start,stop};
}

function recordedAccompaniment(context,dance,buffer,offset,onEnded){
  const start=context.currentTime+.04,source=context.createBufferSource(),gain=context.createGain();let stopped=false;
  source.buffer=buffer;gain.gain.value=dance.music.gain??.7;source.connect(gain);gain.connect(context.destination);
  const stop=()=>{if(stopped)return;stopped=true;source.onended=null;try{source.stop();}catch{}source.disconnect();gain.disconnect();};
  source.onended=()=>{if(!stopped)onEnded();};
  try{source.start(start,dance.music.offset+offset,dance.duration-offset);}catch(error){stop();throw error;}
  return {start,stop};
}

export function createDanceRequests({allowReplicas=replicasAllowed(),container,el,scene,getAudioContext,selectProgramme,routeTestMessage=null,isBusy=()=>false,onFinish=()=>{},onNotice=()=>{},report=()=>{},now=()=>performance.now(),prepareMotion,prepareAudio,fetcher=(...args)=>fetch(...args),decodeAudio=(context,bytes)=>context.decodeAudioData(bytes),cryptoObject=globalThis.crypto,random=Math.random}){
  const queued=[],missing=[],seen=new Set(),viewers=new Map(),recent=[];let active=null,frameId=0,disposed=false,paused=false,serial=0,sound=null;
  // "跳个舞" without a name: Ajing picks one, avoiding what was just danced or is waiting.
  // 准点下班 is the sign-off ritual: it is only danced by name, never as a random pick (V29
  // rehearsal: a gift dedication drew it, then the sign-off danced it again right after).
  function pickDance(){
    const pickable=DANCE_CATALOG.filter(d=>d.id!==SIGN_OFF_DANCE&&(allowReplicas||!isReplica(d)));
    const fresh=pickable.filter(d=>!recent.includes(d.id)&&active?.entry.dance.id!==d.id&&!queued.some(q=>q.dance.id===d.id)),pool=fresh.length?fresh:pickable;
    return pool[Math.min(pool.length-1,Math.floor(random()*pool.length))];
  }
  const decoded=new WeakMap();
  async function loadMusic(dance,context,{signal}){
    const music=dance.music;
    if(!music?.ready||!/^\/[a-zA-Z0-9/_.,-]+$/u.test(music.url)||!Number.isFinite(music.offset)||music.offset<0||music.duration!==dance.duration||!/^[a-f0-9]{64}$/iu.test(music.sha256||''))throw Error('舞蹈配乐尚未准备完整。');
    const key=`${music.url}:${music.sha256}`,cache=decoded.get(context);if(cache?.has(key))return cache.get(key);
    const response=await fetcher(music.url,{signal});if(!response.ok)throw Error(`舞蹈配乐读取失败：${response.status}`);
    const bytes=await response.arrayBuffer();if(signal.aborted)throw Error('Dance preparation cancelled');
    if(!cryptoObject?.subtle)throw Error('舞蹈配乐校验不可用。');
    const digest=await cryptoObject.subtle.digest('SHA-256',bytes),sha=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    if(sha!==music.sha256.toLowerCase())throw Error('舞蹈配乐与登记版本不一致。');
    const buffer=await decodeAudio(context,bytes);if(signal.aborted)throw Error('Dance preparation cancelled');
    if(!buffer||!Number.isFinite(buffer.duration)||buffer.duration+1e-4<music.offset+dance.duration)throw Error('舞蹈配乐不足完整动作时长。');
    if(!decoded.has(context))decoded.set(context,new Map());decoded.get(context).set(key,buffer);return buffer;
  }
  function currentOperation(reservation,operation){return !disposed&&!paused&&active===reservation&&operation===reservation.operation&&!reservation.abort.signal.aborted;}
  function clockPlaying(reservation){return !reservation.held&&!reservation.starting&&reservation.context?.state==='running'&&reservation.context.currentTime>=reservation.audioStart;}
  function notice(message){el('dance-feedback').textContent=message;onNotice(message);}
  function elapsed(reservation=active){return reservation?Math.min(reservation.entry.dance.duration,reservation.offset+(reservation.held||reservation.starting?0:Math.max(0,reservation.context.currentTime-reservation.audioStart))):0;}
  function presentation(){
    if(!active||!active.hasStarted)return null;
    const dance=active.entry.dance,time=elapsed(),section=dance.sections.find(s=>Number.isFinite(s.toTime)?time<s.toTime:time*dance.bpm/60<s.toBeat)||dance.sections.at(-1);
    return {id:dance.id,title:dance.title,...(active.entry.showTitle?{showTitle:active.entry.showTitle,cutFrom:active.entry.startOffset}:{}),sourceType:dance.sourceType,...(dance.stageLine?{stageLine:dance.stageLine}:{}),requester:active.entry.displayName,time,duration:dance.duration,bpm:dance.bpm,playing:clockPlaying(active),phase:section.id,phaseLabel:section.title,next:queued[0]?{id:queued[0].dance.id,title:queued[0].dance.title}:null};
  }
  function progress(){
    const value=presentation();el('dance-state').textContent=value?`${value.title} · ${value.playing?value.phaseLabel:'暂停中'} · ${Math.floor(value.time)} / ${Math.ceil(value.duration)} 秒`:active?'正在准备舞蹈':`${queued.length} 支待演 · ${missing.length} 支待备${paused?' · 队列已暂停':''}`;
  }
  function render(){
    progress();el('dance-pause').disabled=!active;el('dance-pause').textContent=active?.held?'继续舞蹈':'暂停舞蹈';el('dance-resume').disabled=!!active||!queued.length;el('dance-stop').disabled=!active&&!queued.length;
    el('dance-queue').innerHTML=[...(active?[{title:showName(active.entry),name:active.entry.displayName,status:active.held?'暂停中，保留当前位置':active.starting?'正在准备':'正在登台'}]:[]),...queued.map((e,i)=>({title:showName(e),name:e.displayName,status:`第 ${i+1} 位 · ${paused?'等待继续':'等待登台'}`})),...missing.map(e=>({title:e.query,name:e.displayName,status:'待备舞'}))].map(e=>`<article class="request-item"><div><strong>${escape(e.title)}</strong><small>${escape(e.name)} · ${e.status}</small></div></article>`).join('');
  }
  function stop({advance=false,notify=false,completed=null}={}){
    active?.abort?.abort();
    sound?.stop();sound=null;const hadActive=!!active;active=null;cancelAnimationFrame(frameId);scene.setProgramPose?.(null);render();
    // A routine danced to its end reports what it was and who asked for it.
    if(hadActive&&notify&&!disposed)onFinish(completed?{dance:completed.dance,displayName:completed.displayName,viewerKey:completed.viewerKey,excerpt:!!completed.showTitle}:undefined);if(advance&&!disposed)void maybeStart();
  }
  function finish(reservation){if(active!==reservation||disposed)return;notice(/^献给/u.test(reservation.entry.displayName)?`${showName(reservation.entry)}跳完啦，${reservation.entry.displayName}。`:`${showName(reservation.entry)}跳完啦，谢谢 ${reservation.entry.displayName} 的点舞。`);stop({advance:true,notify:true,completed:reservation.entry});}
  function frame(){
    if(!active||disposed)return;
    const reservation=active,time=elapsed(),playing=clockPlaying(active),reference=isRecordedDance(active.entry.dance);
    if(time>=active.entry.dance.duration){finish(active);return;}
    try{
      const pose=reference?active.motion.sample(time,{playing,actionPaused:!playing}):sampleDancePose({style:active.entry.dance.id,time,playing:true,energy:.65,fromBeat:active.entry.fromBeat});
      if(reference&&(!pose||typeof pose!=='object'||!pose.referenceDance))throw Error('参考舞蹈采样器没有返回真实动作标记。');
      if(!playing){pose.playing=false;pose.actionPaused=true;}
      scene.setProgramPose?.(pose);progress();
    }catch(error){if(active===reservation){paused=true;queued.unshift(reservation.entry);stop();notice('舞蹈播放中断，点舞已保留，请准备好动作后继续。');report(error);}return;}
    if(active!==reservation||disposed||active.held)return;
    frameId=requestAnimationFrame(frame);
  }
  async function launch(reservation){
    const entry=reservation.entry,operation=reservation.operation=(reservation.operation||0)+1;reservation.abort?.abort();reservation.abort=new AbortController();reservation.starting=true;reservation.held=false;render();
    try{
      const reference=isRecordedDance(entry.dance),recorded=entry.dance.music?.ready===true,options={signal:reservation.abort.signal};
      const contextPromise=Promise.resolve(getAudioContext());
      const motionPromise=reference?Promise.resolve().then(()=>{
        if(reservation.motion)return reservation.motion;
        const prepare=prepareMotion||scene.prepareDance?.bind(scene);if(!prepare)throw Error('当前舞台没有参考舞蹈播放器。');
        return prepare(entry.dance,options);
      }):Promise.resolve(null);
      // A reference dance has no other music and stays queued when its
      // recording fails; an original routine still dances on its quiet beat
      // and says so in the status line (a degraded show, not an interruption).
      const audioPromise=recorded?contextPromise.then(context=>Promise.resolve().then(()=>(prepareAudio||loadMusic)(entry.dance,context,options)).catch(error=>{if(reference||options.signal.aborted)throw error;return null;})):Promise.resolve(null);
      const [context,motion,buffer]=await Promise.all([contextPromise,motionPromise,audioPromise]);if(!currentOperation(reservation,operation))return;
      if(reference&&(motion?.id!==entry.dance.id||!Number.isFinite(motion.duration)||Math.abs(motion.duration-entry.dance.duration)>1e-6||typeof motion.sample!=='function'||!Number.isFinite(buffer?.duration)||buffer.duration+1e-4<entry.dance.music.offset+entry.dance.duration))throw Error('舞蹈动作或配乐与目录时长不一致。');
      if(reference)reservation.motion=motion;
      if(isBusy()){if(reservation.hasStarted){reservation.starting=false;reservation.held=true;paused=true;notice('舞蹈位置已保留，当前节目结束后可继续。');}else{queued.unshift(entry);active=null;}render();return;}
      if(context.state!=='running')throw Error('舞蹈声音尚未启用，请点击继续点舞队列重试。');
      selectProgramme('music');if(!currentOperation(reservation,operation))return;
      const playable=Number.isFinite(buffer?.duration)&&buffer.duration+1e-4>=entry.dance.music.offset+entry.dance.duration;
      sound?.stop();sound=playable?recordedAccompaniment(context,entry.dance,buffer,reservation.offset,()=>{if(currentOperation(reservation,operation)&&!reservation.held)finish(reservation);}):accompaniment(context,entry.dance,reservation.offset);reservation.context=context;reservation.audioStart=sound.start;reservation.starting=false;
      if(!reservation.hasStarted){recent.push(entry.dance.id);if(recent.length>3)recent.shift();}reservation.hasStarted=true;
      notice(reservation.offset>(entry.startOffset||0)?`接着${forWhom(entry.displayName)}跳，从 ${Math.floor(reservation.offset)} 秒继续。`:`${forWhom(entry.displayName)}跳一支${showName(entry)}。${recorded&&!playable?'配乐没加载出来，这次先用简易节拍。':''}`);render();frame();
    }catch(error){if(active===reservation&&operation===reservation.operation&&!reservation.abort.signal.aborted){paused=true;reservation.abort.abort();if(reservation.hasStarted){reservation.starting=false;reservation.held=true;render();notice('舞蹈位置已保留。动作或配乐准备失败，点击「继续舞蹈」重试。');}else{queued.unshift(entry);stop();notice('这条点舞已保留。动作或配乐准备失败，点击「继续点舞队列」重试。');}report(error);}}
  }
  async function maybeStart(){
    if(disposed||paused||active||!queued.length||isBusy())return;
    const entry=queued.shift(),reservation={entry,offset:entry.startOffset||0,starting:true,held:false,hasStarted:false};active=reservation;return launch(reservation);
  }
  function pause({silent=false}={}){
    if(disposed)return;paused=true;
    if(active?.starting&&!active.hasStarted){const entry=active.entry;stop();queued.unshift(entry);render();if(!silent)notice('点舞准备已暂停，继续队列后再登台。');return;}
    active?.abort?.abort();
    if(active?.starting){active.operation++;active.starting=false;active.held=true;}
    if(active){active.offset=elapsed();active.held=true;sound?.stop();sound=null;cancelAnimationFrame(frameId);frame();}
    render();if(!silent)notice(active?'舞蹈和节拍已暂停，继续时从当前位置衔接。':'点舞队列已暂停。');
  }
  function resume(){
    if(disposed)return;
    if(active?.held){if(isBusy()){notice('当前节目正在进行，舞蹈位置已保留。');return;}paused=false;return launch(active);}
    paused=false;return maybeStart();
  }
  function handleMessage(message,{manual=false,onAccepted=()=>{}}={}){
    if(disposed)return false;const request=parseDanceRequest(message?.text);if(!request)return false;
    const id=String(message.messageId||''),viewer=String(message.viewerKey||''),name=String(message.displayName||'海友').slice(0,60);
    if(!id||!viewer)return true;if(seen.has(id))return true;seen.add(id);if(seen.size>1000)seen.delete(seen.values().next().value);
    let found=request.requiresSelection?{status:'found',dance:pickDance(),picked:true}:lookupDance(request.query);
    if(found.status==='found'&&isReplica(found.dance)&&!allowReplicas)found={status:'missing'};
    if(found.status!=='found'){if(!missing.some(m=>m.query===request.query))missing.push({query:request.query,displayName:name});if(missing.length>20)missing.shift();
      // A viewer who names a dance she does not have still gets a dance: the name is kept for later and she picks one
      // of her own. It used to end here with a note only the director saw (first real show 2026-11-10).
      if(manual){notice(`《${request.query}》已经记入备舞清单，当前还没有对应动作。`);render();return true;}
      found={status:'found',dance:pickDance(),picked:true,instead:true};
    }
    if(!manual&&viewers.has(viewer)&&now()-viewers.get(viewer)<30000||queued.some(q=>q.viewerKey===viewer)||active?.entry.viewerKey===viewer){notice('你的点舞已经收到，等这支舞跳完再点下一支。');return true;}
    if(queued.length>=8){notice('点舞队列暂满，稍后再点。');return true;}
    viewers.set(viewer,now());if(viewers.size>1000)viewers.delete(viewers.keys().next().value);
    queued.push({dance:found.dance,displayName:name,viewerKey:viewer});onAccepted();notice(found.instead?`${name} 点的这支还不会，阿鲸先跳一支${found.dance.title}，已排队。`:found.picked?`${name} 没点名，阿鲸挑了${found.dance.title}，已排队。`:`${name} 点的${found.dance.title}已排队。`);render();if(manual)void resume();else void maybeStart();return true;
  }
  container.querySelectorAll('[data-dance-id]').forEach(button=>button.addEventListener('click',()=>handleMessage({messageId:`dance-local-${++serial}`,viewerKey:`host-preview-${serial}`,displayName:'本地试演',text:`跳 ${button.dataset.danceId}`},{manual:true})));
  el('dance-send').addEventListener('click',()=>{
    if(disposed)return;
    const name=el('dance-viewer').value.trim()||'本地海友';
    const input=el('dance-command').value.trim(),named=`跳 ${input}`;
    const text=routeTestMessage&&resolveShortTheatreCommand(named)?named:input;
    const message={messageId:`dance-comment-${++serial}`,viewerKey:`local:${name}`,displayName:name,text};
    if(!(routeTestMessage||handleMessage)(message))notice('试试「点舞 肥鱼摇」或「跳 小短腿舞」。');
  });
  el('dance-command').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();el('dance-send').click();}});
  el('dance-pause').addEventListener('click',()=>active?.held?void resume():pause());
  el('dance-resume').addEventListener('click',()=>void resume());
  el('dance-stop').addEventListener('click',()=>{if(disposed)return;paused=true;queued.length=0;stop();notice('舞蹈已停止。');});
  const timer=setInterval(()=>void maybeStart(),600);render();
  // V29 sign-off「立即下班」: drop the dance on stage and everything waiting, and leave the queue
  // open, so the sign-off dance queued right after can start.
  function clear(){if(disposed)return;queued.length=0;paused=false;stop();render();}
  // A gift show: a named cut of an original routine. It joins the stage queue and starts from fromBeat with its music.
  function queueExcerpt({danceId,showTitle,displayName,fromBeat}){
    const dance=DANCE_CATALOG.find(d=>d.id===danceId);if(disposed||dance?.sourceType!=='original-choreography')return false;
    queued.push({dance,showTitle,displayName,fromBeat,startOffset:fromBeat*60/dance.bpm,viewerKey:`local:礼物节目:${++serial}`});render();void maybeStart();return true;
  }
  return {handleMessage,queueExcerpt,maybeStart,resume,pause,clear,isDancing:()=>!!active,stop(){if(disposed)return;paused=true;stop();},getFrame:presentation,getState(){return {paused,current:presentation(),pending:queued.map(e=>({id:e.dance.id,title:e.dance.title,requester:e.displayName})),missing:missing.map(e=>({...e}))};},dispose(){if(disposed)return;disposed=true;clearInterval(timer);queued.length=0;stop();}};
}

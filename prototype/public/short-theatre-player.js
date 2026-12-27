// One verified local clip, one audible director. Output instances are always
// silent and resolve IDs against their own trusted catalogue, never frame URLs.
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const failure=(code,message)=>Object.assign(new Error(message),{code,name:code==='ABORTED'?'AbortError':'TheatrePlaybackError'});
const publicError=error=>error?{code:error.code||'MEDIA_ERROR',message:error.message}:null;
let instance=0;

// What the output page prints over the video. A passing hiccup on a phone (a play() the browser
// refused, a moment of buffering) must not print an error across a picture that is still there.
export function theatreWaitingView(state,hasPicture){
 if(['playing','paused','ended'].includes(state)||hasPicture&&['blocked','waiting','loading'].includes(state))return {hidden:true,text:''};
 return {hidden:false,text:['failed','blocked'].includes(state)?'节目未能载入，请回导演台检查。':state==='stale'?'画面暂停，等待导演台。':'正在准备这一幕。'};
}

export function validateTheatreClip(clip){
 if(!clip||typeof clip.id!=='string'||!clip.id||typeof clip.title!=='string')throw failure('INVALID_CLIP','片段资料无效');
 if(clip.status!=='ready')throw failure('CLIP_NOT_READY','片段尚未完成验收，不能播放');
 if(!/^\/theatre\/[a-zA-Z0-9_-]+\.(?:mp4|webm)$/.test(clip.url||''))throw failure('INVALID_URL','只能播放固定片库中的本地影片');
 const v=clip.verification;
 if(!v||v.decoded!==true||v.visualReviewed!==true||v.audioReviewed!==true||!finite(v.duration)||v.duration<=0||!Number.isSafeInteger(v.width)||v.width<1||!Number.isSafeInteger(v.height)||v.height<1||!/^[a-f0-9]{64}$/.test(v.sha256||''))throw failure('CLIP_NOT_VERIFIED','片段缺少真实解码、画面或音轨验收记录');
 return {id:clip.id,title:clip.title,url:clip.url,status:'ready',verification:{...v}};
}

export function createShortTheatrePlayer(video,{catalogue=[],role='director',cacheKey='',isActive=()=>true,canStart=()=>true,canContinue=()=>true,unlock=async()=>{},onAcquire=()=>{},onRelease=()=>{},onState=()=>{},clock={},stallTimeoutMs=20000,syncTimeoutMs=2500,driftTolerance=.12,softDriftTolerance=0}={}){
 if(!video?.addEventListener||typeof video.play!=='function'||!['director','output'].includes(role))throw new TypeError('Theatre needs a video element and valid role');
 const now=clock.now||(()=>performance.now()),every=clock.setInterval||globalThis.setInterval.bind(globalThis),clear=clock.clearInterval||globalThis.clearInterval.bind(globalThis);
 if(!finite(stallTimeoutMs)||stallTimeoutMs<1000||!finite(syncTimeoutMs)||syncTimeoutMs<500)throw new RangeError('Invalid theatre timeout');
 const entries=new Map((Array.isArray(catalogue)?catalogue:Object.values(catalogue)).map(c=>[c.id,structuredClone(c)]));
 const session=(globalThis.crypto?.randomUUID?.()||`${Date.now()}-${++instance}`);
 let disposed=false,disposing=false,clip=null,state='idle',error=null,revision=0,sequence=0,playbackId=null,metadataReady=false,active=null,expectedSrc='',lastProgress=now(),lastTime=0;
 let remote=null,remoteCursor=null,lastSync=0,outputAttempt=0,outputRequest=null,outputStarted=false,mediaRecoveries=0;
 const retiredRemote=new Set();
 const listeners=[];
 const call=(fn,...args)=>{try{return fn(...args);}catch{return undefined;}};
 const currentSource=()=>clip&&expectedSrc&&(video.currentSrc||video.src)===expectedSrc;
 const position=()=>finite(video.currentTime)?Math.max(0,video.currentTime):0;
 const length=()=>metadataReady&&finite(video.duration)?video.duration:clip?.verification.duration??null;
 const nearEnd=()=>{const len=length();return finite(len)&&len>0&&position()>=len-Math.min(1,Math.max(.35,len*.02));};
 function getState(){return {id:clip?.id??null,title:clip?.title??null,playbackId,revision,sequence:++sequence,state,currentTime:position(),duration:length(),playbackRate:finite(video.playbackRate)?video.playbackRate:1,role,error:publicError(error)};}
 function emit(value=state,cause=null){state=value;error=cause;call(onState,getState());}
 function quiet(){if(role==='output'){if(!video.muted)video.muted=true;if(video.volume!==0)video.volume=0;}video.loop=false;}
 function releaseMedia(){++outputAttempt;outputRequest=null;expectedSrc='';metadataReady=false;try{video.pause();video.removeAttribute('src');video.load();}catch{}}
 const valid=job=>active===job&&!job.settled&&!disposed;
 function release(job){if(job.owned){job.owned=false;call(onRelease,{id:job.clipId,playbackId:job.playbackId});}}
 function finish(job,cause=null){
  if(!valid(job))return;
  job.settled=true;active=null;job.signal?.removeEventListener('abort',job.abort);
  const end={status:'ended',id:job.clipId,playbackId:job.playbackId,currentTime:position(),duration:length()};
  if(cause)releaseMedia();
  // Settle ownership before callbacks; a late old play() cannot release a new job.
  release(job);if(playbackId===job.playbackId&&!active)emit(cause?(cause.code==='ABORTED'?'stopped':cause.code==='AUTOPLAY_BLOCKED'?'blocked':'failed'):'ended',cause);
  cause?job.reject(cause):job.resolve(end);
 }
 function fail(cause){if(active)finish(active,cause);else{releaseMedia();emit('failed',cause);}}
 function listen(type,fn){video.addEventListener(type,fn);listeners.push(()=>video.removeEventListener(type,fn));}
 function load(id){
  if(disposed||disposing)throw failure('DISPOSED','播放器已关闭');
  const next=validateTheatreClip(entries.get(id)); // Invalid requests do not interrupt a current valid clip.
  const before=revision;stop('切换片段');if(disposed||revision!==before+1)return false;
  clip=next;metadataReady=false;playbackId=`${session}:${++revision}`;sequence=0;lastProgress=now();lastTime=0;remote=null;outputStarted=false;mediaRecoveries=0;
  video.preload='auto';video.playsInline=true;video.loop=false;video.playbackRate=1;video.muted=role==='output';video.volume=role==='output'?0:1;
  const targetUrl=cacheKey?`${clip.url}?v=${clip.verification.sha256.slice(0,12)}&r=${encodeURIComponent(cacheKey)}`:clip.url;
  try{video.src=targetUrl;expectedSrc=video.src||targetUrl;video.load();emit('loading');}
  catch{fail(failure('MEDIA_ERROR','影片未能载入'));}
  return getState();
 }
 function playbackError(cause){return cause?.name==='NotAllowedError'?failure('AUTOPLAY_BLOCKED','请点击播放以开启影片声音'):failure('MEDIA_ERROR','影片未能播放，请检查片源');}
 function started(job){
  if(!valid(job)||!currentSource()||video.paused||video.ended||!metadataReady)return;
  if(!job.desired){video.pause();return;}
  if(!job.started){lastProgress=now();lastTime=position();}job.started=true;emit('playing');
 }
 function requestPlay(job){
  if(!valid(job)||!job.desired||!job.unlocked)return Promise.resolve(false);
  const attempt=++job.attempt;
  let pending;try{pending=video.play();}catch(cause){pending=Promise.reject(cause);}
  return Promise.resolve(pending).then(()=>{
   if(valid(job)&&job.attempt===attempt&&job.desired)started(job);
   return valid(job)&&job.desired;
  },cause=>{
   if(valid(job)&&job.attempt===attempt&&job.desired)finish(job,playbackError(cause));
   return false;
  });
 }
 function play({signal}={}){
  if(role!=='director')return Promise.reject(failure('READ_ONLY','画面输出页不能开启声音'));
  if(disposed||disposing)return Promise.reject(failure('DISPOSED','播放器已关闭'));
  if(signal?.aborted)return Promise.reject(failure('ABORTED','影片播放已取消'));
  if(active)return active.promise;
  if(!clip||!expectedSrc)return Promise.reject(failure('NO_CLIP','请先载入已验收片段'));
  if(!isActive()||!canStart())return Promise.reject(failure('BUSY','当前节目尚未让出声音'));
  if(state==='ended'){try{video.currentTime=0;}catch{return Promise.reject(failure('SEEK_FAILED','影片无法重新定位'));}}
  const job={clipId:clip.id,playbackId,desired:true,started:false,unlocked:false,owned:false,settled:false,attempt:0,signal};
  job.promise=new Promise((resolve,reject)=>{job.resolve=resolve;job.reject=reject;});active=job;
  job.abort=()=>{if(valid(job))finish(job,failure('ABORTED','影片播放已取消'));};signal?.addEventListener('abort',job.abort,{once:true});
  try{if(onAcquire({id:clip.id,playbackId})===false)throw failure('BUSY','当前节目尚未让出声音');job.owned=true;}
  catch(cause){finish(job,cause.code?cause:failure('BUSY','当前节目尚未让出声音'));return job.promise;}
  // Rejected admission never owned the voice. An accepted callback may itself
  // stop/dispose playback; release that late reservation exactly once.
  if(!valid(job)){release(job);return job.promise;}
  lastProgress=now();emit('loading');
  void Promise.resolve().then(()=>valid(job)?unlock():undefined).then(()=>{
   if(!valid(job))return;
   // canStart is admission-only: onAcquire may itself set the global busy flag.
   if(!isActive()||!canContinue()){finish(job,failure('ABORTED','已切换节目或声音仍被占用'));return;}
   job.unlocked=true;void requestPlay(job);
  },()=>{if(valid(job))finish(job,failure('AUTOPLAY_BLOCKED','请点击播放以开启影片声音'));});
  return job.promise;
 }
 function pause(){
  if(disposed||!clip)return false;
  if(active){active.desired=false;++active.attempt;}
  ++outputAttempt;outputRequest=null;try{video.pause();}catch{}
  if(!['ended','stopped','failed'].includes(state))emit('paused');return true;
 }
 function resume(){
  if(role!=='director'||!active||disposed)return Promise.resolve(false);
  if(!isActive()||!canContinue()){finish(active,failure('ABORTED','已切换节目或声音仍被占用'));return Promise.resolve(false);}
  active.desired=true;lastProgress=now();emit('loading');return requestPlay(active);
 }
 function seek(seconds){
  if(disposed||!clip||!metadataReady||!finite(seconds)||seconds<0||seconds>length())return false;
  try{video.currentTime=seconds;lastTime=seconds;lastProgress=now();emit();return true;}catch{return false;}
 }
 function stop(reason='影片已停止'){
  ++revision;remote=null;++outputAttempt;
  if(active)finish(active,failure('ABORTED',reason));else releaseMedia();
  // A view callback is allowed to load another clip; never clear that replacement.
  if(active||expectedSrc)return true;
  clip=null;emit('stopped');return true;
 }
 function applyRemote(){
  const frame=remote;if(!frame||!metadataReady||disposed||!currentSource())return;
  quiet();const target=Math.max(0,Math.min(length(),frame.currentTime));
  const pos=position(),drift=Math.abs(pos-target);
  // Repeated paused frames describe the same still. Seeking to that position again
  // would flush the decoder on every sync, including when holding the first frame.
  if(frame.state==='playing'){
   if(drift>driftTolerance){
    if(!video.seeking)seek(target);
    if(video.playbackRate!==frame.playbackRate)video.playbackRate=frame.playbackRate;
   }else if(softDriftTolerance>0&&drift>softDriftTolerance&&!video.paused){
    const nudged=Math.max(.5,Math.min(2,Math.round((frame.playbackRate+Math.max(-.06,Math.min(.06,(target-pos)*.25)))*1000)/1000));
    if(video.playbackRate!==nudged)video.playbackRate=nudged;
   }else if(video.playbackRate!==frame.playbackRate){
    video.playbackRate=frame.playbackRate;
   }
  }else{
   if(drift>.001)seek(target);
   if(video.playbackRate!==frame.playbackRate)video.playbackRate=frame.playbackRate;
  }
  if(frame.state==='playing'&&isActive()){
   if(!video.paused&&!video.ended){outputStarted=true;emit('playing');return;}
   if(outputRequest)return;
   const attempt=++outputAttempt;
   try{outputRequest=Promise.resolve(video.play()).then(()=>{if(attempt===outputAttempt)outputRequest=null;if(!disposed&&remote?.playbackId===frame.playbackId&&remote.state==='playing'&&attempt===outputAttempt&&!video.paused){outputStarted=true;emit('playing');}},()=>{if(attempt===outputAttempt)outputRequest=null;/* Once a picture is up a refused play() is a hiccup: the next frame retries. */if(!disposed&&remote?.playbackId===frame.playbackId&&attempt===outputAttempt&&!outputStarted)emit('blocked',failure('AUTOPLAY_BLOCKED','静音影片暂未开始'));});}catch{outputRequest=null;if(!outputStarted)emit('failed',failure('MEDIA_ERROR','静音影片未能播放'));}
  }else{++outputAttempt;outputRequest=null;if(!video.paused)video.pause();emit(frame.state==='ended'?'ended':frame.state==='paused'?'paused':'waiting');}
 }
 function sync(frame){
  if(role!=='output'||disposed||disposing||!frame||typeof frame!=='object')return false;
  if(frame.id===null&&!frame.playbackId&&['idle','stopped','failed','blocked'].includes(frame.state)){
   if(remoteCursor)retiredRemote.add(remoteCursor.playbackId);stop();return true;
  }
  if(typeof frame.playbackId!=='string'||!frame.playbackId||!Number.isSafeInteger(frame.sequence)||frame.sequence<0)return false;
  if(retiredRemote.has(frame.playbackId)||remoteCursor?.playbackId===frame.playbackId&&frame.sequence<=remoteCursor.sequence)return false;
  if(['idle','stopped','failed','blocked'].includes(frame.state)){
   if(remoteCursor&&remoteCursor.playbackId!==frame.playbackId)return false;
   remoteCursor={playbackId:frame.playbackId,sequence:frame.sequence};stop();return true;
  }
  if(typeof frame.id!=='string'||!finite(frame.currentTime)||frame.currentTime<0||!['ready','loading','playing','paused','waiting','ended','stale'].includes(frame.state))return false;
  const next={id:frame.id,playbackId:frame.playbackId,sequence:frame.sequence,state:['ready','stale'].includes(frame.state)?'paused':frame.state,currentTime:frame.currentTime,playbackRate:finite(frame.playbackRate)?Math.max(.5,Math.min(2,frame.playbackRate)):1};
  if(!clip||clip.id!==next.id||remote?.playbackId!==next.playbackId){try{if(!load(next.id))return false;}catch{return false;}}
  if(remoteCursor&&remoteCursor.playbackId!==next.playbackId){retiredRemote.add(remoteCursor.playbackId);if(retiredRemote.size>64)retiredRemote.delete(retiredRemote.values().next().value);}
  remoteCursor={playbackId:next.playbackId,sequence:next.sequence};
  remote=next;lastSync=now();applyRemote();return true;
 }
 listen('loadedmetadata',()=>{
  if(!currentSource())return;const v=clip.verification;
  if(!finite(video.duration)||Math.abs(video.duration-v.duration)>Math.max(.2,v.duration*.01)||video.videoWidth!==v.width||video.videoHeight!==v.height){fail(failure('CLIP_MISMATCH','影片尺寸或时长与验收版本不一致'));return;}
  metadataReady=true;lastProgress=now();if(role==='output')applyRemote();else if(active)started(active);else emit('ready');
 });
 listen('playing',()=>{if(role==='director'&&active)started(active);else if(role==='output'){quiet();if(!remote||remote.state!=='playing')video.pause();}});
 listen('pause',()=>{if(!currentSource()||!video.paused||video.ended)return;if(role==='director'&&active&&active.started){active.desired=false;++active.attempt;emit('paused');}});
 listen('waiting',()=>{if(currentSource()&&active?.desired)emit('waiting');});
 listen('timeupdate',()=>{if(!currentSource())return;if(position()>lastTime+.01)lastProgress=now();lastTime=position();if(active?.started&&active.desired&&!video.paused)emit('playing');});
 listen('ended',()=>{if(!currentSource()||!video.ended||!metadataReady||!nearEnd())return;if(role==='director'&&active?.started)finish(active);else if(role==='output')emit('ended');});
 listen('error',()=>{
  if(!currentSource()||!video.error)return;
  // A dropped connection mid-film on an output page: fetch the same file again and rejoin at the director's position.
  if(role==='output'&&outputStarted&&mediaRecoveries<2){mediaRecoveries++;metadataReady=false;try{video.load();return;}catch{}}
  fail(failure('MEDIA_ERROR','影片解码或传输失败'));
 });
 listen('volumechange',quiet);
 quiet();
 const timer=every(()=>{
  if(disposed)return;
  if(role==='output'){
   quiet();if(remote&&(!isActive()||now()-lastSync>syncTimeoutMs)){++outputAttempt;outputRequest=null;if(!video.paused)video.pause();if(state!=='stale')emit('stale');}
  }else if(active){
   if(!isActive()){finish(active,failure('ABORTED','已切换节目'));return;}
   if(!active.desired){lastProgress=now();return;}
   if(active.started&&video.ended&&metadataReady&&nearEnd()){finish(active);return;}
   if(position()>lastTime+.01)lastProgress=now();lastTime=position();
   if(now()-lastProgress>stallTimeoutMs)finish(active,failure('PLAYBACK_STALLED','影片长时间没有播放进度'));
  }
 },250);
 function dispose(){if(disposed||disposing)return;disposing=true;stop('播放器已关闭');disposed=true;clear(timer);for(const remove of listeners)remove();quiet();}
 return {load,play,pause,resume,seek,stop,getState,sync,dispose};
}

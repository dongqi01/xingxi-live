import {createPresentationClock} from './presentation-clock.js';
import {sampleSingingVocalMouth} from './singing-mouth.js';

const DEFAULT_MIX={instrumental:.75,original:.2,ai:.8};
const TRACKS=['instrumental','original','ai'];
const clamp=(value,min=0,max=1)=>Math.min(max,Math.max(min,value));
const fault=(code,message)=>Object.assign(new Error(message),{code,retryable:true});
const aborted=()=>Object.assign(fault('ABORTED','合唱播放已取消。'),{name:'AbortError'});
const closedMouth=()=>({open:0,openness:0,round:0,smile:0,closure:1,energy:0,emphasis:0,shape:'closed'});

/** Three decoded stems, one audio clock and one audible mix. No mixed master is loaded. */
export function createKtvPerformance(options={}){
 const {getAudioContext,beforePlay}=options;
 if(typeof getAudioContext!=='function')throw new TypeError('合唱需要共享音频上下文。');
 let disposed=false,context=null,graph=null,media=null,state='idle',error=null,revision=0;
 let position=0,session=null,loadJob=null,playJob=null,removeSignal=null,signalOwner=null,desired=false,ownsPlayback=false;
 let bpm=90,beatOffset=0,energy=0,vocalEnergy=0,motionEnergy=0,levels={...DEFAULT_MIX},trim=1;
 // V27 staging that rides along with every frame: singing style, the song's
 // stage map and an optional excerpt {start,end} ("唱一段") played with fades.
 let stage={};
 const duration=()=>media?.duration??null;
 const time=()=>media?Math.min(media.duration,position+(session?Math.max(0,context.currentTime-session.when):0)):0;
 const snapshot=()=>({state,loaded:!!media,fileName:media?.fileName||'',vocalFileName:media?.vocalFileName||'',originalVocalFileName:media?.originalVocalFileName||'',
  time:time(),currentTime:time(),duration:duration(),bpm,beatOffset,hasVocalTrack:true,...(stage.excerpt?{excerpt:{...stage.excerpt}}:{}),mouthMode:'vocal-envelope',mixMode:'ktv',mixLevels:{...levels},ownsPlayback,
  error:error?{code:error.code||'KTV_PLAYBACK_ERROR',message:error.message,retryable:error.retryable!==false}:null});
 function call(callback,value){try{callback?.(value);}catch(cause){try{options.onCallbackError?.(cause);}catch{}}}
 function setState(next,cause=null){state=next;error=cause;call(options.onState,snapshot());}
 function frame(active=state==='playing'&&desired&&!!session){
  const current=time(),beat=(current-beatOffset)*bpm/60;
  const result={playing:active,time:current,currentTime:current,duration:duration(),bpm,beatOffset,beat,beatIndex:Math.floor(beat),beatPhase:((beat%1)+1)%1,barPhase:((beat%4)+4)%4/4,
   energy:active?energy:0,vocalEnergy:active?vocalEnergy:0,motionEnergy,mouthMode:'vocal-envelope',mixMode:'ktv',mixLevels:{...levels},
   mouth:active&&vocalEnergy>0?sampleSingingVocalMouth(vocalEnergy):closedMouth(),...stage};
  call(options.onFrame,result);return result;
 }
 function quiet(){clock.stop();energy=vocalEnergy=0;frame(false);}
 function release(){if(ownsPlayback){ownsPlayback=false;call(options.onReleasePlayback,snapshot());}}
 function settle(job,cause,value){if(!job||job.settled)return;job.settled=true;if(playJob===job)playJob=null;if(loadJob===job)loadJob=null;cause?job.reject(cause):job.resolve(value);}
 function pending(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject,settled:false};}
 function invalidate(){revision++;settle(loadJob,aborted());settle(playJob,aborted());}
 function disconnectSources(){const prior=session;session=null;if(prior)for(const source of prior.sources){source.onended=null;try{source.stop();}catch{}try{source.disconnect();}catch{}}}
 function detachSignal(){removeSignal?.();removeSignal=null;signalOwner=null;}
 function finish(){if(!session||!desired||disposed)return;position=stage.excerpt?stage.excerpt.end:media.duration;desired=false;disconnectSources();if(media?.reloadStems)media.buffers=null;quiet();release();setState('ended');}
 function rms(node){node.analyser.getFloatTimeDomainData(node.samples);let sum=0;for(const value of node.samples)sum+=Number.isFinite(value)?value*value:0;return clamp((Math.sqrt(sum/node.samples.length)-.005)*5);}
 function tick(_timestamp,dt){
  if(!desired||!session||state!=='playing'||disposed){clock.stop();return;}
  if(time()>=media.duration||stage.excerpt&&time()>=stage.excerpt.end){finish();return;}
  const main=rms(graph.main),voice=rms(graph.vocal);
  energy+=(main-energy)*(1-Math.exp(-dt/(main>energy?.03:.08)));
  vocalEnergy+=(voice-vocalEnergy)*(1-Math.exp(-dt/(voice>vocalEnergy?.025:.06)));
  const movement=clamp(energy*.7+vocalEnergy*.3);motionEnergy+=(movement-motionEnergy)*(1-Math.exp(-dt/(movement>motionEnergy?.45:1)));
  frame();
 }
 const clock=createPresentationClock(tick,{now:options.now,visibilityTarget:options.visibilityTarget,requestAnimationFrame:options.requestAnimationFrame,cancelAnimationFrame:options.cancelAnimationFrame,
  setTimeout:options.setTimeout,clearTimeout:options.clearTimeout,hiddenFps:20,maxDelta:.1});
 function ensureGraph(){
  if(!context||context.state==='closed')throw fault('AUDIO_CONTEXT_UNAVAILABLE','共享音频上下文不可用。');
  if(graph)return;
  const nodes=[],make=method=>{const node=context[method]();nodes.push(node);return node;};
  try{
   const total=make('createGain'),vocalAnalyser=make('createAnalyser'),mainAnalyser=make('createAnalyser'),compressor=make('createDynamicsCompressor'),limiter=make('createWaveShaper');
   total.gain.value=trim;vocalAnalyser.fftSize=mainAnalyser.fftSize=1024;
   compressor.threshold.value=-3;compressor.knee.value=6;compressor.ratio.value=20;compressor.attack.value=.003;compressor.release.value=.12;
   // Compressor handles the musical dynamics; the final ceiling also bounds
   // a transient that arrives during its attack. Every audible route uses it.
   limiter.curve=Float32Array.from({length:8193},(_,i)=>{const value=i/4096-1,level=Math.abs(value);return Math.sign(value)*(level<=.75?level:.75+.15*Math.tanh((level-.75)/.15));});limiter.oversample='4x';
   const gains={};for(const kind of TRACKS){gains[kind]=make('createGain');gains[kind].gain.value=levels[kind];gains[kind].connect(kind==='instrumental'?total:vocalAnalyser);}
   vocalAnalyser.connect(total);total.connect(mainAnalyser);mainAnalyser.connect(compressor);compressor.connect(limiter);limiter.connect(context.destination);
   graph={nodes,gains,total,main:{analyser:mainAnalyser,samples:new Float32Array(1024)},vocal:{analyser:vocalAnalyser,samples:new Float32Array(1024)}};
  }catch(cause){for(const node of nodes)try{node.disconnect();}catch{}throw cause;}
 }
 function smooth(parameter,value){
  const at=context.currentTime;
  if(typeof parameter.cancelAndHoldAtTime==='function')parameter.cancelAndHoldAtTime(at);
  else {parameter.cancelScheduledValues(at);parameter.setValueAtTime(parameter.value,at);}
  parameter.linearRampToValueAtTime(value,at+.025);
 }
 function setMix(update={}){
  if(disposed)return snapshot();
  for(const kind of TRACKS)if(Number.isFinite(update?.[kind])){levels[kind]=clamp(update[kind]);if(graph)smooth(graph.gains[kind].gain,levels[kind]);}
  call(options.onState,snapshot());return snapshot();
 }
 function setTiming(value={}){if(Number.isFinite(value.bpm))bpm=clamp(value.bpm,40,240);if(Number.isFinite(value.beatOffset))beatOffset=clamp(value.beatOffset,-120,120);call(options.onState,snapshot());frame();return snapshot();}
 function fade(when,offset){
  // Full level is the song's loudness trim, so the fades end where the trim put the mix.
  const gain=graph.total.gain;gain.cancelScheduledValues(0);gain.setValueAtTime(trim,context.currentTime);
  const range=stage.excerpt;if(!range)return;
  // An excerpt starts and stops mid-song: fade in at its first second, fade out over its last 2.5 s.
  if(offset<range.start+.8){gain.setValueAtTime(.0001,when);gain.linearRampToValueAtTime(trim,when+range.start+.8-offset);}
  const out=when+Math.max(0,range.end-2.5-offset);gain.setValueAtTime(trim,out);gain.linearRampToValueAtTime(.0001,when+Math.max(.05,range.end-offset));
 }
 function startSources(offset){
  ensureGraph();const when=context.currentTime+.02,current={when,sources:[]};session=current;position=offset;fade(when,offset);
  try{
   for(const kind of TRACKS){const source=context.createBufferSource();source.buffer=media.buffers[kind];source.playbackRate.value=1;source.loop=false;source.connect(graph.gains[kind]);current.sources.push(source);}
   current.sources[0].onended=()=>{if(session===current)finish();};
   for(const source of current.sources)source.start(when,offset,media.duration-offset);
  }catch(cause){disconnectSources();throw cause;}
 }
 async function decodeStems(files,activeSignal,expected){
  const check=()=>{if(expected!==revision||disposed||activeSignal?.aborted)throw aborted();};
  let decoded;
  // Multi-megabyte WAV stems decode one by one so 3 raw ArrayBuffers + 3 native decode workspaces never peak together.
  if((files.instrumental?.size??0)>65536){
   decoded=[];
   for(const kind of TRACKS){
    let bytes=await files[kind].arrayBuffer();check();
    const buffer=await (options.decodeAudioData?options.decodeAudioData(bytes,context,kind):context.decodeAudioData(bytes));
    bytes=null;check();decoded.push(buffer);
   }
  }else{
   decoded=await Promise.all(TRACKS.map(async kind=>{const bytes=await files[kind].arrayBuffer();check();return options.decodeAudioData?options.decodeAudioData(bytes,context,kind):context.decodeAudioData(bytes);}));
  }
  check();
  const primary=decoded[0];
  if(!primary||!Number.isInteger(primary.length)||primary.length<1||!Number.isFinite(primary.sampleRate)||primary.sampleRate<=0||decoded.some(buffer=>!buffer||buffer.length!==primary.length||buffer.sampleRate!==primary.sampleRate||!Number.isFinite(buffer.duration)||Math.abs(buffer.duration-primary.length/primary.sampleRate)>=1/primary.sampleRate))throw fault('KTV_STEM_MISMATCH','三条音轨的采样率或长度不一致，无法同步合唱。');
  return {buffers:Object.fromEntries(TRACKS.map((kind,i)=>[kind,decoded[i]])),duration:primary.length/primary.sampleRate};
 }
 function fail(cause){desired=false;disconnectSources();if(media?.reloadStems)media.buffers=null;quiet();release();setState('error',cause);}
 function load({file,vocalFile,originalVocalFile,reloadStems=null,bpm:valueBpm=90,beatOffset:offset=0,mixDefaults,gainDb=0,signal,singingStyle,performance,excerpt}={}){
  if(disposed)return Promise.reject(fault('DISPOSED','合唱播放器已关闭。'));
  if(signal?.aborted)return Promise.reject(aborted());
  const files={instrumental:file,original:originalVocalFile,ai:vocalFile};
  if(TRACKS.some(kind=>typeof files[kind]?.arrayBuffer!=='function'))return Promise.reject(fault('KTV_STEMS_REQUIRED','合唱需要伴奏、原唱和 AI 人声三条独立音轨。'));
  detachSignal();invalidate();desired=false;disconnectSources();release();media=null;position=0;motionEnergy=0;quiet();
  bpm=Number.isFinite(valueBpm)?clamp(valueBpm,40,240):90;beatOffset=Number.isFinite(offset)?clamp(offset,-120,120):0;
  const range=excerpt&&Number.isFinite(excerpt.start)&&Number.isFinite(excerpt.end)&&excerpt.start>=0&&excerpt.end-excerpt.start>=5?{start:excerpt.start,end:excerpt.end}:null;
  stage={...(typeof singingStyle==='string'?{singingStyle}:{}),...(performance&&typeof performance==='object'?{performance}:{}),...(range?{excerpt:range}:{})};
  if(mixDefaults)for(const kind of TRACKS)if(Number.isFinite(mixDefaults[kind]))levels[kind]=clamp(mixDefaults[kind]);
  if(graph)for(const kind of TRACKS)smooth(graph.gains[kind].gain,levels[kind]);
  // Per-song loudness trim (songs measured from -27 to -9.4 LUFS): the whole mix moves
  // toward one level before the compressor and limiter, the stem balance stays.
  trim=10**(Math.max(-12,Math.min(12,Number.isFinite(gainDb)?gainDb:0))/20);if(graph)smooth(graph.total.gain,trim);
  const expected=revision,job=pending();loadJob=job;setState('loading');
  if(signal){const owner={signal};signalOwner=owner;const cancel=()=>{if(signalOwner!==owner)return;detachSignal();invalidate();desired=false;disconnectSources();media=null;position=0;quiet();release();setState('stopped');};signal.addEventListener('abort',cancel,{once:true});removeSignal=()=>signal.removeEventListener('abort',cancel);if(signal.aborted)cancel();}
  (async()=>{
   if(expected!==revision||disposed||signal?.aborted)return;
   const supplied=await getAudioContext();if(expected!==revision||disposed||signal?.aborted)return;
   if(context&&context!==supplied)throw fault('AUDIO_CONTEXT_CHANGED','合唱播放必须复用同一个音频上下文。');context=supplied;
   if(!context||context.state==='closed')throw fault('AUDIO_CONTEXT_UNAVAILABLE','共享音频上下文不可用。');
   const fileName=file.name||'合唱歌曲',vocalFileName=vocalFile.name||'AI 人声',originalVocalFileName=originalVocalFile.name||'原唱人声';
   const decoded=await decodeStems(files,signal,expected);
   files.instrumental=files.original=files.ai=null;file=vocalFile=originalVocalFile=null;
   media={...decoded,reloadStems:typeof reloadStems==='function'?reloadStems:null,fileName,vocalFileName,originalVocalFileName};
   setState('ready');frame(false);settle(job,null,snapshot());
  })().catch(cause=>{if(expected===revision&&!disposed){detachSignal();fail(cause);settle(job,cause);}});
  return job.promise;
 }
 function play(){
  if(disposed)return Promise.reject(fault('DISPOSED','合唱播放器已关闭。'));
  if(signalOwner?.signal.aborted)return Promise.reject(aborted());
  if(!media)return Promise.reject(fault('KTV_STEMS_REQUIRED','请先准备好三条合唱音轨。'));
  if(playJob)return playJob.promise;if(state==='playing'&&session)return Promise.resolve(snapshot());
  const expected=revision,job=pending();playJob=job;desired=true;setState('starting');
  (async()=>{
   if(expected!==revision||!desired||disposed)return;
   if(await beforePlay?.()===false)throw fault('PLAYBACK_BUSY','当前节目尚未让出声音。');
   if(expected!==revision||!desired||disposed)return;
   ownsPlayback=true;const supplied=await getAudioContext();if(expected!==revision||!desired||disposed)return;
   if(supplied!==context)throw fault('AUDIO_CONTEXT_CHANGED','合唱播放必须复用同一个音频上下文。');
   ensureGraph();await context.resume();if(expected!==revision||!desired||disposed)return;
   if(!media.buffers){
    if(typeof media.reloadStems!=='function')throw fault('KTV_STEMS_REQUIRED','请先准备好三条合唱音轨。');
    const reloadController=new AbortController(),prevRemove=removeSignal;
    removeSignal=()=>{prevRemove?.();reloadController.abort();};
    let freshFiles;
    try{freshFiles=await media.reloadStems(reloadController.signal);}finally{removeSignal=prevRemove;}
    if(expected!==revision||!desired||disposed)return;
    const reloaded=await decodeStems(freshFiles,reloadController.signal,expected);
    if(expected!==revision||!desired||disposed)return;
    media.buffers=reloaded.buffers;media.duration=reloaded.duration;
   }
   if(position>=media.duration)position=0;
   if(stage.excerpt&&(position<stage.excerpt.start-.01||position>=stage.excerpt.end))position=Math.min(stage.excerpt.start,media.duration);
   startSources(position);setState('playing');
   if(expected!==revision||!desired||disposed||!session)return;
   clock.start();frame();settle(job,null,snapshot());
  })().catch(cause=>{if(expected===revision&&!disposed){fail(cause);settle(job,cause);}});
  return job.promise;
 }
 function pause(){if(disposed)return false;const hadMedia=!!media;position=time();invalidate();desired=false;disconnectSources();quiet();release();setState('paused');return hadMedia;}
 function stop(){if(disposed)return false;const hadMedia=!!media;invalidate();desired=false;disconnectSources();if(media?.reloadStems)media.buffers=null;position=0;quiet();release();setState('stopped');return hadMedia;}
 function seek(seconds){
  if(disposed||!media)return false;const target=clamp(Number.isFinite(seconds)?seconds:0,0,media.duration),playing=desired&&state==='playing'&&!!session;
  disconnectSources();position=target;energy=vocalEnergy=0;
  let notified=false;
  if(playing){if(target===media.duration){desired=false;quiet();release();setState('ended');notified=true;}else{try{startSources(target);frame();}catch(cause){fail(cause);notified=true;}}}
  else{if(state==='ended'){setState('paused');notified=true;}frame(false);}
  if(!notified)call(options.onState,snapshot());return time();
 }
 function unload(){if(disposed)return;detachSignal();invalidate();desired=false;disconnectSources();media=null;position=0;motionEnergy=0;quiet();release();setState('idle');}
 function dispose(){if(disposed)return;unload();disposed=true;clock.dispose();if(graph)for(const node of graph.nodes)try{node.disconnect();}catch{}graph=null;setState('disposed');}
 return {load,play,pause,stop,seek,unload,dispose,getState:snapshot,setTiming,setMix};
}

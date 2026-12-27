// Original-script performance transport. No model, network, DOM, rewards, or
// estimated speech timers. onNarrate must resolve only after real audio ends.
const EMOTIONS=new Set(['neutral','happy','sad','angry','warm','surprised','thinking']);
const GESTURES=new Set(['nod','cheer','wave','shrug','think']);
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const copy=value=>JSON.parse(JSON.stringify(value));
const finite=(value,min,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
const identifier=value=>typeof value==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(value);
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\u0000-\u001f\u007f-\u009f]/.test(value)?value.trim():null;
const identity=value=>text(value,160);
const abortError=()=>Object.assign(Error('演出已停止'),{name:'AbortError'});
let nextId=0;
const newId=prefix=>`${prefix}-${++nextId}`;
const safe=fn=>{try{return fn();}catch{return undefined;}};

function script(value){
  if(!record(value)||!identifier(value.id)||!text(value.title,80)||value.source!=='original-script'||!Array.isArray(value.beats)||value.beats.length<1||value.beats.length>32)return null;
  const ids=new Set(),beats=[];
  for(const raw of value.beats){
    if(!record(raw)||!identifier(raw.id)||ids.has(raw.id)||!text(raw.text,120)||!EMOTIONS.has(raw.emotion)||!GESTURES.has(raw.gesture)||!finite(raw.pauseAfterMs,0,3000)||raw.delivery!==undefined&&!text(raw.delivery,160))return null;
    ids.add(raw.id);beats.push({id:raw.id,text:raw.text.trim(),emotion:raw.emotion,gesture:raw.gesture,pauseAfterMs:raw.pauseAfterMs,delivery:raw.delivery?.trim()||''});
  }
  if(beats.reduce((total,beat)=>total+beat.text.length,0)>2400)return null;
  return {id:value.id,title:value.title.trim(),beats};
}
function monotonicClock(now){
  let last=0;
  return ()=>{const value=now();if(!finite(value,0,Number.MAX_SAFE_INTEGER))throw TypeError('clock must return finite non-negative milliseconds');last=Math.max(last,value);return last;};
}
function untilAbort(operation,signal){
  const pending=Promise.resolve(operation);
  if(signal.aborted){pending.catch(()=>{});return Promise.reject(abortError());}
  return new Promise((resolve,reject)=>{
    const abort=()=>{signal.removeEventListener('abort',abort);reject(abortError());};
    signal.addEventListener('abort',abort,{once:true});
    pending.then(value=>{signal.removeEventListener('abort',abort);signal.aborted?reject(abortError()):resolve(value);},error=>{signal.removeEventListener('abort',abort);reject(error);});
  });
}

/**
 * onNarrate({id,text,emotion,gesture},{signal,runId,beatIndex}) returns the genuine
 * playback-completion Promise. It must reject on errors/cancel, never resolve on
 * pause. delivery is stage metadata and is deliberately excluded from narration.
 * cancelNarration must immediately stop this controller's owned audio/TTS job.
 * onPerform is a pose cue; null clears its pose. Root programme guards own media
 * arbitration. A stop('paused') ends this round; no resume-at-position is claimed.
 */
export function createComedyShow({onNarrate,cancelNarration=()=>{},onPerform=()=>{},onState=()=>{},shouldYield=()=>false,clock={}}={}){
  if(typeof onNarrate!=='function')throw TypeError('Comedy requires a real narration performer');
  const now=monotonicClock(typeof clock==='function'?clock:clock.now||Date.now);
  const schedule=clock.setTimeout||globalThis.setTimeout.bind(globalThis),unschedule=clock.clearTimeout||globalThis.clearTimeout.bind(globalThis);
  if(typeof schedule!=='function'||typeof unschedule!=='function')throw TypeError('Comedy clock requires timer functions');
  let active=null,disposed=false;
  let state={status:'idle',active:false,runId:null,bitId:null,title:'',beatIndex:-1,totalBeats:0,completedBeats:0,beat:null,holdRemainingMs:0,reason:null,error:null};
  const alive=run=>active===run&&!run.controller.signal.aborted&&!disposed;
  function getState(){const out=copy(state);if(active&&active.holdUntil!==null&&state.status==='holding')out.holdRemainingMs=Math.max(0,Math.ceil(active.holdUntil-now()));return out;}
  function emit(patch={}){state={...state,...patch};safe(()=>onState(getState()));}
  function cleanupPose(run){safe(()=>onPerform(null,{runId:run.id,beatIndex:state.beatIndex,phase:'clear'}));}
  function settle(run,status,reason=null,error=null){
    if(active!==run||run.ending)return false;
    run.ending=true;
    if(run.guardTimer!==null)unschedule(run.guardTimer);
    run.controller.abort();
    if(run.narrating)safe(()=>cancelNarration(reason||status,{runId:run.id}));
    cleanupPose(run);
    state={...state,status,active:false,holdRemainingMs:0,reason,error};active=null;
    run.resolve({status,reason,runId:run.id,completedBeats:state.completedBeats});
    emit();
    return true;
  }
  function stop(reason='host-stop'){
    if(!active)return false;
    return settle(active,'cancelled',identifier(reason)?reason:'cancelled');
  }
  function yieldRequested(){try{return shouldYield()===true;}catch{return true;}}
  function assertCurrent(run){
    if(!alive(run))throw abortError();
    if(yieldRequested()){settle(run,'cancelled','programme-change');throw abortError();}
  }
  function guard(run){
    if(!alive(run))return;
    if(yieldRequested()){settle(run,'cancelled','programme-change');return;}
    run.guardTimer=schedule(()=>guard(run),100);
  }
  function hold(run,ms){
    if(ms===0)return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const signal=run.controller.signal;let timer;
      const clear=()=>{unschedule(timer);signal.removeEventListener('abort',abort);};
      const abort=()=>{clear();reject(abortError());};
      if(signal.aborted){reject(abortError());return;}
      signal.addEventListener('abort',abort,{once:true});
      timer=schedule(()=>{clear();resolve();},ms);
    });
  }
  async function execute(run){
    try{
      for(let index=0;index<run.bit.beats.length;index++){
        assertCurrent(run);
        const beat=run.bit.beats[index],context={runId:run.id,beatIndex:index,signal:run.controller.signal,phase:'perform'};
        run.holdUntil=null;
        emit({status:'performing',beatIndex:index,beat:{id:beat.id,text:beat.text,emotion:beat.emotion,gesture:beat.gesture,delivery:beat.delivery},holdRemainingMs:0});
        assertCurrent(run);
        const poseResult=onPerform(copy(beat),context);
        Promise.resolve(poseResult).catch(()=>{if(alive(run))settle(run,'error','performance-failed',{code:'PERFORMANCE_FAILED',message:'这一拍的动作未能开始，演出已停止。'});});
        assertCurrent(run);
        run.narrating=true;
        let result;
        try{
          const narration=onNarrate({id:beat.id,text:beat.text,emotion:beat.emotion,gesture:beat.gesture},context);
          if(!narration||typeof narration.then!=='function')throw Object.assign(Error('Narration must return a playback Promise'),{code:'NARRATION_CONTRACT'});
          result=await untilAbort(narration,run.controller.signal);
        }finally{
          // A rejected performer may have refused admission because OTHER
          // speech owns the transport. Do not cancel that unrelated speech.
          run.narrating=false;
        }
        assertCurrent(run);
        if(result===false||result?.status&& !['ended','completed','played'].includes(result.status))throw Error('Narration did not complete');
        emit({completedBeats:index+1});
        assertCurrent(run);
        if(beat.pauseAfterMs>0){
          run.holdUntil=now()+beat.pauseAfterMs;
          emit({status:'holding',holdRemainingMs:beat.pauseAfterMs});
          await hold(run,beat.pauseAfterMs);assertCurrent(run);
        }
      }
      settle(run,'completed');
    }catch(error){
      if(active!==run)return;
      if(error?.name==='AbortError')settle(run,'cancelled','transport-cancelled');
      else settle(run,'error',error?.code==='NARRATION_CONTRACT'?'narration-contract':'narration-failed',{code:error?.code==='NARRATION_CONTRACT'?'NARRATION_CONTRACT':'NARRATION_FAILED',message:'这一拍尚未完整播完，演出已停止；请检查声音后重新开麦。'});
    }
  }
  function start(bit){
    if(disposed||active||yieldRequested())return Promise.resolve({status:'rejected',reason:disposed?'disposed':active?'busy':'programme-busy',runId:active?.id||null,completedBeats:0});
    let selected;try{selected=script(bit);}catch{selected=null;}
    if(!selected)return Promise.resolve({status:'rejected',reason:'invalid-script',runId:null,completedBeats:0});
    const run={id:newId('comedy-run'),bit:selected,controller:new AbortController(),guardTimer:null,holdUntil:null,narrating:false,resolve:null};
    const finished=new Promise(resolve=>{run.resolve=resolve;});active=run;
    state={status:'preparing',active:true,runId:run.id,bitId:selected.id,title:selected.title,beatIndex:-1,totalBeats:selected.beats.length,completedBeats:0,beat:null,holdRemainingMs:0,reason:null,error:null};
    emit();
    if(alive(run)){guard(run);void Promise.resolve().then(()=>execute(run));}
    return finished;
  }
  function dispose(){if(disposed)return;disposed=true;stop('disposed');}
  return {start,stop,dispose,isActive:()=>active!==null,getState};
}

/** Independent topic/rating poll: only accepted unique real submissions count.
 * There is no invented winner on a tie or no-vote result, and no host fallback
 * hidden in counts. The caller may explicitly label its own fallback choice. */
export function createComedyVote({type='topic',options,durationMs=type==='rating'?12000:20000,now=Date.now}={}){
  if(!['topic','rating'].includes(type)||!Array.isArray(options)||options.length<2||options.length>4||!finite(durationMs,1000,60000))throw TypeError('Invalid comedy vote configuration');
  const choices=options.map(option=>({id:option?.id,label:text(option?.label,40)}));
  if(choices.some(option=>!identifier(option.id)||['__proto__','constructor','prototype'].includes(option.id)||!option.label)||new Set(choices.map(option=>option.id)).size!==choices.length||new Set(choices.map(option=>option.label.normalize('NFKC'))).size!==choices.length)throw TypeError('Invalid comedy vote options');
  const clock=monotonicClock(now),MAX_VOTERS=2000;
  let voters=new Set(),messages=new Set();
  let state={id:null,type,status:'idle',options:choices,counts:Object.fromEntries(choices.map(option=>[option.id,0])),totalVoters:0,openedAt:null,endsAt:null,durationMs,remainingSeconds:0,result:null};
  function finish(){
    if(state.status!=='open')return false;
    const highest=Math.max(...Object.values(state.counts)),leaders=choices.filter(option=>state.counts[option.id]===highest);
    const outcome=state.totalVoters===0?'no-votes':leaders.length===1?'winner':'tie';
    state.status='closed';state.result={outcome,winnerId:outcome==='winner'?leaders[0].id:null,counts:{...state.counts},totalVoters:state.totalVoters};return true;
  }
  function snapshotAt(time){
    if(state.status==='open'&&time>=state.endsAt)finish();
    return {...copy(state),remainingSeconds:state.status==='open'?Math.ceil(Math.max(0,state.endsAt-time)/1000):0};
  }
  const response=(accepted,reason=null,time=clock())=>({accepted,...(reason?{reason}:{}),state:snapshotAt(time)});
  return {
    snapshot(){return snapshotAt(clock());},
    start(){
      const time=clock();snapshotAt(time);if(state.status==='open')return response(false,'already-open',time);
      voters=new Set();messages=new Set();state={...state,id:newId('comedy-vote'),status:'open',counts:Object.fromEntries(choices.map(option=>[option.id,0])),totalVoters:0,openedAt:time,endsAt:time+durationMs,result:null};
      return response(true,null,time);
    },
    castVote(value){
      const time=clock();snapshotAt(time);
      if(state.status!=='open')return response(false,'vote-closed',time);
      if(!record(value)||value.voteId!==state.id)return response(false,'stale-vote',time);
      const viewerKey=identity(value.viewerKey),messageId=identity(value.messageId);
      if(!viewerKey||!messageId||!choices.some(option=>option.id===value.optionId)||value.receivedAt!==undefined&&(!finite(value.receivedAt,state.openedAt,time)))return response(false,'invalid-vote',time);
      if(messages.has(messageId))return response(false,'duplicate-message',time);
      if(voters.has(viewerKey))return response(false,'already-voted',time);
      if(voters.size>=MAX_VOTERS)return response(false,'voter-capacity',time);
      voters.add(viewerKey);messages.add(messageId);state.counts[value.optionId]++;state.totalVoters=voters.size;
      return response(true,null,time);
    },
    close(){const time=clock();snapshotAt(time);const accepted=finish();return response(accepted,accepted?null:'vote-closed',time);},
    cancel(){const time=clock();snapshotAt(time);if(state.status!=='open')return response(false,'vote-closed',time);state.status='cancelled';state.result=null;return response(true,null,time);},
  };
}

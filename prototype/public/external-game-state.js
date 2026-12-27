/**
 * Director-authored external-game programme state. No capture, inference,
 * game input, network, timers, rewards, or model calls happen in this module.
 * Only the host's director controls may call markDirectorEvent/configure.
 * A live capture connection is not evidence of a particular game outcome.
 */
export const EXTERNAL_GAME_PHASES=Object.freeze(['准备','进行','危机','胜利','失败','局间']);
export const EXTERNAL_GAME_CONNECTIONS=Object.freeze(['waiting','live','ended']);
export const EXTERNAL_GAME_VOTE_MS=30_000;
const SOURCE='manual-director',SOURCE_LABEL='导演标记';
const MAX_VOTERS=2000,MAX_EVENTS=4096,MAX_VOTES=1024;
const clone=value=>JSON.parse(JSON.stringify(value));
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);

/** Plain text only; consumers must render with textContent, never innerHTML. */
export function cleanExternalGameText(value,{max=160,allowEmpty=false}={}){
  if(typeof value!=='string'||value.length>max*4)return null;
  const text=value.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f]/g,' ').replace(/\s+/gu,' ').trim();
  return text.length<=max&&(allowEmpty||text.length>0)?text:null;
}
const identifier=value=>cleanExternalGameText(value,{max:128});
function fields(value){
  if(!record(value))return null;
  const out={};
  for(const [key,max]of [['title',80],['objective',160],['score',80]]){
    if(value[key]===undefined)continue;
    const text=cleanExternalGameText(value[key],{max,allowEmpty:key!=='title'});
    if(text===null)return null;out[key]=text;
  }
  if(value.mode!==undefined){if(!['external','local'].includes(value.mode))return null;out.mode=value.mode;}
  return out;
}

/** Static validator: an explicitly non-director source is rejected, not relabelled. */
export function validateDirectorEvent(value){
  if(!record(value)||value.source!==undefined&&value.source!==SOURCE)return null;
  const id=identifier(value.id),text=cleanExternalGameText(value.text,{max:240});
  if(!id||!text||!EXTERNAL_GAME_PHASES.includes(value.phase))return null;
  const patch=fields(value);if(!patch)return null;
  return {id,phase:value.phase,text,source:SOURCE,sourceLabel:SOURCE_LABEL,...patch};
}

/** Only concise explicit choices, or an exact displayed tactic, become votes. */
export function parseExternalGameVote(value,options=[]){
  const text=cleanExternalGameText(value,{max:80});if(!text)return null;
  const normalized=text.normalize('NFKC').replace(/[!！。.]$/u,'').trim();
  const command=normalized.match(/^(?:(?:投|选|选择)\s*)?([12abAB])(?:\s*号)?$/u);
  if(command)return ['1','a','A'].includes(command[1])?'a':'b';
  const matches=options.filter(option=>record(option)&&['a','b'].includes(option.id)&&normalized===option.label?.normalize('NFKC'));
  return matches.length===1?matches[0].id:null;
}

/** Inject a clock for deterministic tests. Time is monotonic within a session. */
export function createExternalGameState({now=Date.now}={}){
  if(typeof now!=='function')throw new TypeError('external-game now must be a function');
  let lastTime=0,state,voters=new Map(),messageIds=new Set(),eventIds=new Set(),voteIds=new Set();
  function clock(){
    const value=now();if(!Number.isFinite(value)||value<0||value>Number.MAX_SAFE_INTEGER-EXTERNAL_GAME_VOTE_MS)throw new TypeError('external-game clock must return finite non-negative milliseconds');
    lastTime=Math.max(lastTime,value);return lastTime;
  }
  function initial(){return {schemaVersion:1,title:'阿鲸闯关夜',mode:'external',connection:'waiting',phase:'准备',objective:'',score:'',source:SOURCE,sourceLabel:SOURCE_LABEL,event:null,events:[],vote:null};}
  function finishVote(reason,time){
    const vote=state.vote;if(!vote||vote.status!=='open')return false;
    const {a,b}=vote.counts,total=a+b;
    vote.status='closed';vote.closedAt=time;vote.closeReason=reason;
    vote.result={outcome:!total?'no-votes':a===b?'tie':'winner',winnerId:total&&a!==b?(a>b?'a':'b'):null,counts:{a,b},totalVoters:total,applied:false};
    return true;
  }
  function advance(time){if(state.vote?.status==='open'&&time>=state.vote.endsAt)finishVote('deadline',state.vote.endsAt);}
  function snapshotAt(time){
    advance(time);const out=clone(state);
    if(out.vote)out.vote.remainingSeconds=out.vote.status==='open'?Math.max(0,Math.ceil((out.vote.endsAt-time)/1000)):0;
    return out;
  }
  const response=(accepted,reason,time=clock())=>({accepted,...(reason?{reason}:{}),state:snapshotAt(time)});
  state=initial();
  const api={
    snapshot(){return snapshotAt(clock());},
    tick(){return snapshotAt(clock());},
    configure(value){
      const patch=fields(value);if(!patch)return response(false,'invalid-config');
      Object.assign(state,patch);return response(true);
    },
    setConnection(connection){
      if(!EXTERNAL_GAME_CONNECTIONS.includes(connection))return response(false,'invalid-connection');
      const time=clock();advance(time);state.connection=connection;
      // Capture loss cannot be called a defeat and must not resolve a vote.
      // Close as cancelled: its current count remains visible, no winner imposed.
      if(connection==='ended'&&state.vote?.status==='open'){
        finishVote('connection-ended',time);state.vote.status='cancelled';state.vote.result=null;
      }
      return response(true,null,time);
    },
    markDirectorEvent(value){
      const event=validateDirectorEvent(value);if(!event)return response(false,'invalid-director-event');
      if(eventIds.has(event.id))return response(false,'duplicate-event');
      if(eventIds.size>=MAX_EVENTS)return response(false,'event-capacity');
      const time=clock();advance(time);eventIds.add(event.id);
      for(const key of ['title','mode','objective','score'])if(event[key]!==undefined)state[key]=event[key];
      const stored={id:event.id,phase:event.phase,text:event.text,source:SOURCE,sourceLabel:SOURCE_LABEL,createdAt:time};
      state.phase=event.phase;state.event=stored;state.events.push(stored);if(state.events.length>12)state.events.shift();
      if(['胜利','失败','局间'].includes(event.phase)&&state.vote?.status==='open'){
        finishVote('phase-ended',time);state.vote.status='cancelled';state.vote.result=null;
      }
      return response(true,null,time);
    },
    startVote(value){
      const time=clock();advance(time);
      if(state.vote?.status==='open')return response(false,'vote-already-open',time);
      if(!record(value))return response(false,'invalid-vote',time);
      const id=identifier(value.id),question=cleanExternalGameText(value.question,{max:120});
      const labels=Array.isArray(value.options)&&value.options.length===2?value.options.map(label=>cleanExternalGameText(label,{max:40})):null;
      if(!id||!question||!labels||labels.some(label=>!label)||labels[0].normalize('NFKC')===labels[1].normalize('NFKC'))return response(false,'invalid-vote',time);
      if(voteIds.has(id))return response(false,'duplicate-vote',time);
      if(voteIds.size>=MAX_VOTES)return response(false,'vote-capacity',time);
      if(state.connection==='ended')return response(false,'connection-ended',time);
      voteIds.add(id);voters=new Map();messageIds=new Set();
      state.vote={id,question,options:labels.map((label,i)=>({id:i?'b':'a',label})),counts:{a:0,b:0},totalVoters:0,status:'open',openedAt:time,endsAt:time+EXTERNAL_GAME_VOTE_MS,durationMs:EXTERNAL_GAME_VOTE_MS,source:'audience-advisory',sourceLabel:'观众战术建议',control:'advisory-only',result:null};
      return response(true,null,time);
    },
    castVote(value){
      const time=clock();advance(time);const vote=state.vote;
      if(!vote||vote.status!=='open')return response(false,'vote-closed',time);
      if(!record(value)||value.voteId!==vote.id)return response(false,'stale-vote',time);
      const userId=identifier(value.userId),messageId=value.messageId===undefined?null:identifier(value.messageId);
      if(!userId||value.messageId!==undefined&&!messageId||!['a','b'].includes(value.optionId))return response(false,'invalid-vote-input',time);
      if(messageId&&messageIds.has(messageId))return response(false,'duplicate-message',time);
      if(voters.has(userId))return response(false,'already-voted',time);
      if(voters.size>=MAX_VOTERS)return response(false,'voter-capacity',time);
      voters.set(userId,value.optionId);if(messageId)messageIds.add(messageId);
      vote.counts[value.optionId]++;vote.totalVoters=voters.size;
      return response(true,null,time);
    },
    closeVote(){
      const time=clock();advance(time);const accepted=finishVote('director-closed',time);return response(accepted,accepted?null:'vote-closed',time);
    },
    reset(){
      const time=clock();state=initial();voters=new Map();messageIds=new Set();eventIds=new Set();voteIds=new Set();return snapshotAt(time);
    },
  };
  return api;
}

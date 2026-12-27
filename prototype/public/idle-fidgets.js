// Small idle behaviour while nobody is talking to her: a glance around, chin on
// hand, a stretch, a little smile. Without it the chat desk shows one still
// face for minutes. Picks fit her state (tired, low, night) and never repeat
// back to back; the caller decides when she is truly idle.
const FIDGETS=Object.freeze({
  glance:Object.freeze({actionId:'listen',expressionId:'E11'}),
  ponder:Object.freeze({actionId:'ponder',expressionId:'E13'}),
  smile:Object.freeze({actionId:'nod',expressionId:'E14'}),
  smug:Object.freeze({actionId:'nod',expressionId:'E05'}),
  stretch:Object.freeze({actionId:'stretch',expressionId:'E06'}),
  rub:Object.freeze({actionId:'rub_eyes',expressionId:'E06'}),
  sulk:Object.freeze({actionId:'shrug',expressionId:'E08'}),
  // Stage 3.4: a question mark and a tilted head at a sound off screen; a sparkle when an idea comes.
  curious:Object.freeze({actionId:'listen',expressionId:'E13'}),
  idea:Object.freeze({actionId:'nod',expressionId:'E15'}),
});
// How long a fidget's face stays: 2.6 s was a flicker on a phone, the symbol over her head gone before it was seen.
export const FIDGET_HOLD_MS=4000;
export const IDLE_FIDGETS=FIDGETS;

/** Which fidgets suit her now: {energy,mood,hour,power,landlord} from the story ledger. */
export function fidgetPool({energy=100,mood=100,hour=12,power='on',landlord='away'}={}){
  if(power==='off'||landlord==='knocking')return ['sulk','glance'];
  // 2026-11-20 晚场复盘: rubbing her eyes reads as 「她困了」 on a phone; low energy is quieter, not sleepy.
  if(energy<35)return ['stretch','glance','ponder'];
  if(mood<35)return ['sulk','glance','ponder','curious'];
  const night=hour<5||hour>=23;
  return night?['stretch','glance','ponder','curious']:['glance','ponder','curious','smile','smug','stretch','idea'];
}

// Stage 3.4: every 15–25 s once the room has been quiet 10 s. At 28–46 s after 20 s, with a murmur resetting the
// clock, a quiet stretch showed only breathing for half a minute (browser check 2026-11-10).
// 桌前干活 (lucky 2026-11-10, first real show: 「待机应该要做点啥……不然就坐在那」): once the room has been quiet a few
// seconds she goes back to her letters, and a fidget is a pause in the work rather than the only movement. She reads
// a letter, reads on, works a sum on the calculator, reads another, thinks one over. Only actions the rig already
// has: a new writing or typing action changes the rig files, and the two short films are bound to those by checksum.
// Not in the dark, and not with the landlord at the door.
export const DESK_WORK=Object.freeze({afterMs:6000,steps:Object.freeze([
  Object.freeze({actionId:'read_letter',expressionId:'E11',ms:3500,hold:false}),
  Object.freeze({actionId:'read_letter',expressionId:'E13',ms:3500,hold:false}),
  Object.freeze({actionId:'calculator',expressionId:'E07',ms:5000,hold:true}),
  Object.freeze({actionId:'read_letter',expressionId:'E11',ms:3500,hold:false}),
  Object.freeze({actionId:'ponder',expressionId:'E13',ms:4000,hold:true}),
])});
/** next({quietMs,power,landlord}) → the step to start now, or null (not due, or the current step is still on); reset() when anything else takes the stage. */
export function createDeskWork({now=()=>Date.now()}={}){
  let index=0,until=-Infinity,on=false;
  return {
    next({quietMs=0,power='on',landlord='away'}={}){
      if(quietMs<DESK_WORK.afterMs||power==='off'||landlord==='knocking'){on=false;return null;}
      if(on&&now()<until)return null;
      const step=DESK_WORK.steps[index++%DESK_WORK.steps.length];on=true;until=now()+step.ms;return step;
    },
    reset(){on=false;until=-Infinity;},
    working:()=>on,
  };
}
export function createIdleFidgets({now=()=>Date.now(),random=Math.random,quietMs=10000,everyMs=[15000,25000]}={}){
  let lastActivity=now(),nextAt=0,lastKind=null;
  const schedule=()=>{nextAt=now()+everyMs[0]+random()*(everyMs[1]-everyMs[0]);};
  schedule();
  return {
    /** Anything that is not idle (a message, a reply, a beat, a show) resets the clock. */
    activity(){lastActivity=now();schedule();},
    /** How long nothing has happened. */
    quietFor(){return now()-lastActivity;},
    /** The fidget due now, or null. */
    next(state={}){
      const t=now();if(t-lastActivity<quietMs||t<nextAt)return null;
      const pool=fidgetPool(state).filter(kind=>kind!==lastKind);
      const kind=pool[Math.floor(random()*pool.length)]??pool[0];
      lastKind=kind;schedule();return {kind,...FIDGETS[kind]};
    },
  };
}

// V30 自动剧情 (operator feedback 2026-11-05「剧情是不是只有按它才有？能不能自动演绎，设置个时间」).
// While the stream output is on, the story plays itself on a timetable: meals at meal times,
// the monthly electricity bill, rent falling due, the landlord knocking again, the landlord's
// grace (lights back on) and a new month. Every beat waits for a quiet stage (never during a
// reply, a song, a dance, a show, a poll or a meal), two beats are always some minutes apart,
// each happens once per cycle, and every bad turn resolves by itself. The director buttons
// still work and count as the beat. Nothing here ever asks viewers for money.
export const STORY_TIMETABLE=Object.freeze({
  warmupMs:8*60000,      // nothing in the first minutes of output (opening, greetings)
  gapMs:12*60000,        // at least this long between two automatic beats
  monthMs:2.5*3600000,   // live (output) time per story month: one 2–3 hour stream holds a whole month
  electricityAt:.3,      // the electricity bill, as a share of the month
  rentAt:.55,            // rent falls due
  knockEveryMs:12*60000, // the landlord comes back while rent is unpaid…
  knockRepeats:1,        // …this many times
  graceMs:25*60000,      // then grants grace and the lights come back
  mealGapMs:80*60000,    // between two automatic meals (also one per meal slot a day)
  queuePatienceMs:3*60000,// letters waiting in the queue hold a beat back at most this long
});
// 值班工资 (2026-11-05): while the output is on she earns a small wage every ten minutes, so the
// balance moves both ways even when the room is quiet. Not tied to the story switch.
export const SHIFT_PAY=Object.freeze({everyMs:10*60000,amount:30});
// 直播 (lucky after the first real show, 2026-11-10: 「剧情得再紧凑点，现在没啥剧情」「房东来催得过一会就来，不然现在过好久」):
// a month in about 40 minutes, so someone who stays ten minutes sees a beat: the first after two minutes, then one every
// three or so, the electricity bill at 12 minutes, rent due at 22, the landlord back three minutes later. The
// director page starts on it when no pace was ever saved (app-v04.js); a page that already chose a pace keeps it.
export const STORY_PACES=Object.freeze({live:{label:'直播（约 40 分钟一个月，几分钟一段剧情）',scale:.27},normal:{label:'正常（约 2.5 小时一个月，一场一个月）',scale:1},brisk:{label:'紧凑（约 1.5 小时一个月）',scale:.6},rehearsal:{label:'排练快进（约 12 分钟一个月）',scale:.08}});
export const STORY_BEAT_LABELS=Object.freeze({meal:'开饭',electricity:'电费单',
  'rent-due':'房租到期',knock:'房东再来敲门',recover:'房东宽限 · 来电','new-month':'开始新的一月'});
const ORDER=['recover','knock','new-month','rent-due','electricity','meal'];
const ONCE=['electricity','rent-due'];
const beijingDay=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);
const defaults=()=>({enabled:true,pace:'normal',monthMs:0,shiftMs:0,done:{},knocks:0,meals:{day:null,slots:[]}});
function restore(saved){
  const out=defaults();if(!saved||typeof saved!=='object')return out;
  if(typeof saved.enabled==='boolean')out.enabled=saved.enabled;
  if(Object.hasOwn(STORY_PACES,saved.pace))out.pace=saved.pace;
  if(Number.isFinite(saved.monthMs)&&saved.monthMs>=0&&saved.monthMs<1e9)out.monthMs=saved.monthMs;
  if(Number.isFinite(saved.shiftMs)&&saved.shiftMs>=0&&saved.shiftMs<SHIFT_PAY.everyMs)out.shiftMs=saved.shiftMs;
  if(saved.done&&typeof saved.done==='object')for(const key of ONCE)if(saved.done[key]===true)out.done[key]=true;
  if(Number.isSafeInteger(saved.knocks)&&saved.knocks>=0&&saved.knocks<10)out.knocks=saved.knocks;
  if(saved.meals&&typeof saved.meals.day==='string'&&Array.isArray(saved.meals.slots))out.meals={day:saved.meals.day.slice(0,10),slots:saved.meals.slots.filter(s=>typeof s==='string').slice(0,8)};
  return out;
}

/**
 * perform(type) carries a beat out and returns whether it happened: 'meal', 'electricity',
 * 'rent-due', 'knock', 'recover', 'new-month' (plus any host-only action such as 'support').
 * mealSlot(hour) → {id,label,from,to}. Times are wall-clock ms; the month clock only runs live.
 */
export function createStoryAutopilot({perform=()=>false,mealSlot,hour=()=>20,now=()=>Date.now(),storage=null,timetable=STORY_TIMETABLE}={}){
  if(typeof mealSlot!=='function')throw new TypeError('story autopilot needs mealSlot(hour)');
  let saved=null;try{saved=storage?.load?.();}catch{}
  const state=restore(saved);
  let liveSince=null,lastTick=null,lastEventAt=-Infinity,lastMealAt=-Infinity,crisisSince=null,lastKnockAt=-Infinity,waitingSince=null,last=null;const snooze={};
  // V30 下班 (rehearsal 2026-11-05: 18 s after the diary she said 「新的一月，本鲸重新开张」): once she has
  // signed off, nothing here runs — no beats, no month clock, no wage — until the operator starts
  // the output again (a new session). Not saved: a reloaded page is a new session too.
  let signedOff=false,wasLive=false;
  const save=()=>{try{storage?.save?.({enabled:state.enabled,pace:state.pace,monthMs:state.monthMs,shiftMs:state.shiftMs,done:{...state.done},knocks:state.knocks,meals:{...state.meals,slots:[...state.meals.slots]}});}catch{}};
  const t=key=>timetable[key]*STORY_PACES[state.pace].scale;
  const fast=()=>state.pace==='rehearsal';
  function mealsToday(){const day=beijingDay(now());if(state.meals.day!==day)state.meals={day,slots:[]};return state.meals.slots;}
  // Time until the next meal slot opens (Beijing clock), in ms.
  function untilNextSlot(){
    const h=hour(),slot=mealSlot(h),end=slot.to%24,hoursLeft=((end-h)%24+24)%24||24;
    const d=new Date(now()),minutes=d.getUTCMinutes(),seconds=d.getUTCSeconds();
    return Math.max(60000,hoursLeft*3600000-(minutes*60+seconds)*1000);
  }
  /** Every beat that could come next, with how long until it may (ignoring busy). */
  function plan(world){
    const s=world||{},at=now(),crisis=s.rentStatus==='due'||s.power==='off',month=t('monthMs'),out=[];
    const liveLeft=ms=>Math.max(0,ms);
    if(crisis)out.push({type:'recover',eta:(crisisSince??at)+t('graceMs')-at});
    if(s.rentStatus==='due'&&s.landlord==='knocking'&&state.knocks<timetable.knockRepeats)out.push({type:'knock',eta:Math.max(lastKnockAt,crisisSince??at)+t('knockEveryMs')-at});
    if(!crisis)out.push({type:'new-month',eta:liveLeft(month-state.monthMs)});
    if(!state.done['rent-due']&&s.rentStatus!=='due')out.push({type:'rent-due',eta:liveLeft(month*timetable.rentAt-state.monthMs)});
    if(!state.done.electricity&&s.power!=='off')out.push({type:'electricity',eta:liveLeft(month*timetable.electricityAt-state.monthMs)});
    const slot=mealSlot(hour()),eaten=!fast()&&mealsToday().includes(slot.id);
    out.push({type:'meal',label:slot.label,eta:Math.max(lastMealAt+t('mealGapMs')-at,eaten?untilNextSlot():0)});
    const floor=Math.max((liveSince??at)+t('warmupMs')-at,lastEventAt+t('gapMs')-at,0);
    for(const item of out)item.eta=Math.max(item.eta,floor,(snooze[item.type]??-Infinity)-at);
    return out.sort((a,b)=>a.eta-b.eta||ORDER.indexOf(a.type)-ORDER.indexOf(b.type));
  }
  function record(type,{auto}){
    const at=now();last={type,at,auto};lastEventAt=at;
    if(ONCE.includes(type))state.done[type]=true;
    if(type==='meal'){lastMealAt=at;const slots=mealsToday(),id=mealSlot(hour()).id;if(!slots.includes(id))slots.push(id);}
    if(type==='knock'){state.knocks++;lastKnockAt=at;}
    if(type==='rent-due'){lastKnockAt=at;}
    if(type==='new-month'){state.monthMs=0;state.done={};state.knocks=0;}
    if(type==='recover'){crisisSince=null;state.knocks=0;}
    save();
  }
  function run(type,{auto=false,value}={}){
    let done=false;try{done=!!perform(type,value);}catch{done=false;}
    if(done&&Object.hasOwn(STORY_BEAT_LABELS,type))record(type,{auto});
    return done;
  }
  return {
    /** Called every half second. live: output on; busy: the stage is taken; queued: letters waiting. */
    tick({live=false,busy=false,queued=false,world=null}={}){
      const at=now(),dt=lastTick===null?0:Math.min(5000,Math.max(0,at-lastTick));lastTick=at;
      // Output switched on again after the sign-off: a new session, the story picks up.
      if(signedOff&&live&&!wasLive)signedOff=false;wasLive=!!live;
      if(signedOff){liveSince=null;waitingSince=null;return null;}
      const crisis=world&&(world.rentStatus==='due'||world.power==='off');
      if(crisis&&crisisSince===null)crisisSince=at;else if(!crisis)crisisSince=null;
      // The wage runs on output time alone (story switch on or off), scaled with the pace for rehearsals.
      if(live&&dt){state.shiftMs+=dt;const every=SHIFT_PAY.everyMs*STORY_PACES[state.pace].scale;if(state.shiftMs>=every){state.shiftMs-=every;perform('shift-pay',SHIFT_PAY.amount);save();}else if(Math.floor((state.shiftMs-dt)/30000)!==Math.floor(state.shiftMs/30000))save();}
      if(!live||!state.enabled){liveSince=null;waitingSince=null;return null;}
      liveSince??=at;state.monthMs+=dt;if(dt&&Math.floor((state.monthMs-dt)/30000)!==Math.floor(state.monthMs/30000))save();
      const next=plan(world)[0];if(!next||next.eta>0){waitingSince=null;return null;}
      // Ready: wait for a quiet stage. Waiting letters only hold it back for a while.
      waitingSince??=at;
      if(busy||queued&&at-waitingSince<t('queuePatienceMs'))return null;
      waitingSince=null;
      // The meal is the only beat that may not happen (already eating, nothing to cook):
      // put it off for one gap instead of trying again every tick.
      if(!run(next.type,{auto:true})){snooze[next.type]=at+t('gapMs');return null;}
      return next.type;
    },
    /** A director button. Story beats count as this cycle's beat, so the autopilot will not repeat it. */
    trigger(type,value){return run(type,{auto:false,value});},
    /** 下班: everything automatic stops (beats, month clock, wage) until the output is started again. */
    signOff(){signedOff=true;waitingSince=null;},
    signedOff:()=>signedOff,
    /** Skip the next automatic beat: once-a-month ones are marked done, a meal slot is marked eaten. */
    skip(world=null){
      const next=plan(world)[0];if(!next)return null;
      if(ONCE.includes(next.type))state.done[next.type]=true;
      else if(next.type==='meal'){lastMealAt=now();const slots=mealsToday(),id=mealSlot(hour()).id;if(!slots.includes(id))slots.push(id);}
      else snooze[next.type]=now()+Math.max(0,next.eta)+t('gapMs')*2;
      save();return next.type;
    },
    /** Play the next beat now, whatever the timetable says. */
    playNext(world=null){const next=plan(world)[0];return next&&run(next.type,{auto:false})?next.type:null;},
    setEnabled(value){state.enabled=value!==false;save();},
    setPace(value){if(!Object.hasOwn(STORY_PACES,value))return false;state.pace=value;save();return true;},
    snapshot(world=null){
      const items=plan(world),next=items[0]||null,month=t('monthMs');
      return {enabled:state.enabled,signedOff,pace:state.pace,live:liveSince!==null,next:next&&{type:next.type,label:next.type==='meal'?`${next.label}时间到`:STORY_BEAT_LABELS[next.type],etaMs:Math.round(next.eta)},
        upcoming:items.slice(1,4).map(item=>({type:item.type,label:item.type==='meal'?`${item.label}时间到`:STORY_BEAT_LABELS[item.type],etaMs:Math.round(item.eta)})),
        month:{elapsedMs:Math.round(state.monthMs),lengthMs:Math.round(month)},last:last&&{...last,label:STORY_BEAT_LABELS[last.type]},waiting:waitingSince!==null};
    },
  };
}

const clock=ms=>{const s=Math.max(0,Math.round(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h?`${h}:${String(m).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`:`${m}:${String(s%60).padStart(2,'0')}`;};
export function describeNext(snapshot){
  if(!snapshot.enabled)return '自动剧情已关闭，剧情只在按按钮时发生。';
  if(snapshot.signedOff)return '已下班：自动剧情和值班工资都停了，重新开始画面输出后再继续。';
  if(!snapshot.next)return '暂时没有要演的剧情。';
  const eta=snapshot.next.etaMs<=0?(snapshot.waiting?'等她忙完马上开始':'马上开始'):`约 ${clock(snapshot.next.etaMs)} 后`;
  return `下一个：${snapshot.next.label} · ${eta}${snapshot.live?'':'（开始画面输出后才计时）'}`;
}

/** Director panel: on/off, the next beat with a countdown, skip / play now and the pace. */
export function mountStoryAutopilotPanel(container,autopilot,{getWorld=()=>null,setInterval:every=globalThis.setInterval,clearInterval:stop=globalThis.clearInterval}={}){
  const doc=container.ownerDocument,root=doc.createElement('section');root.className='show-section story-auto';
  root.innerHTML='<div class="show-section-title"><h3>自动剧情</h3><span data-auto="state"></span></div>'+
    '<label class="show-check"><input type="checkbox" data-auto="on"> 开始画面输出后自动演：饭点开饭、电费单、房租到期、房东敲门、宽限来电、新的一月</label>'+
    '<p class="story-auto-next" data-auto="next" role="status"></p><p class="story-auto-more" data-auto="more"></p>'+
    '<div class="show-buttons"><button data-auto="skip" class="outline-light">跳过这一个</button><button data-auto="now" class="outline-light">现在就演</button></div>'+
    `<label>节奏<select data-auto="pace">${Object.entries(STORY_PACES).map(([id,p])=>`<option value="${id}">${p.label}</option>`).join('')}</select></label><p class="story-auto-feedback" data-auto="feedback"></p>`+
    '<p class="story-auto-rules">她说话、唱歌、跳舞、演小剧场、投票或吃饭时不插进来，排队等空档；两段剧情至少隔开一段时间；停电、欠租到时间会自己恢复；从不开口要礼物。按钮仍可手动触发，手动的也算这一轮。</p>';
  container.append(root);
  const q=key=>root.querySelector(`[data-auto="${key}"]`);
  function render(){
    const s=autopilot.snapshot(getWorld());q('on').checked=s.enabled;q('pace').value=s.pace;
    q('state').textContent=!s.enabled?'已关闭':s.signedOff?'已下班':s.live?'进行中':'等待画面输出';
    q('next').textContent=describeNext(s);
    q('more').textContent=s.enabled&&!s.signedOff?`之后：${s.upcoming.map(item=>`${item.label}（约 ${clock(item.etaMs)}）`).join(' · ')||'—'} ｜ 本月已过 ${clock(s.month.elapsedMs)} / ${clock(s.month.lengthMs)}${s.last?` ｜ 上一个：${s.last.label}${s.last.auto?'（自动）':'（手动）'}`:''}`:'';
    q('skip').disabled=q('now').disabled=!s.enabled||s.signedOff||!s.next;
  }
  q('on').addEventListener('change',()=>{autopilot.setEnabled(q('on').checked);render();});
  q('pace').addEventListener('change',()=>{autopilot.setPace(q('pace').value);render();});
  q('skip').addEventListener('click',()=>{const type=autopilot.skip(getWorld());q('feedback').textContent=type?`已跳过：${STORY_BEAT_LABELS[type]}`:'';render();});
  q('now').addEventListener('click',()=>{const type=autopilot.playNext(getWorld());q('feedback').textContent=type?`已开始：${STORY_BEAT_LABELS[type]}`:'现在演不了（可能正在吃饭或没有要演的）。';render();});
  render();const timer=every(render,1000);
  return {render,dispose(){stop(timer);root.remove();}};
}

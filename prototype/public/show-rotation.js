// Optional programme rotation while the stream output is on: every few minutes a
// small segment — a landlord poll, a short dance, a meal, a three-song vote
// (V29 「三选一点歌」, which replaced the spoken nudge to request a song) — so a long session keeps changing even when chat is slow (course 03 高密度;
// research 2026-11-05: comparable rooms ran polls and "work time" on a clock).
// The operator turns it on; nothing runs while she is busy or a show is playing.
// V32: 'shows' invites the room to the new shows (深海盲盒, 换腔挑战: viewers only find a show they hear about),
// and a segment comes every 10 minutes instead of 15 (live-room review 2026-11-08).
// 2026-11-10: 'verdict' is 阿鲸判案, a case from daily life the room votes on (live-poll.js VERDICT_CASES).
// 2026-11-15 (lucky): 跳舞只在送礼后触发，轮播不再有「跳舞」段，也不预告「下一个节目：跳舞」。
export const SEGMENTS=Object.freeze(['poll','verdict','song-poll','shows','meal']);
const POLLS=Object.freeze(['rent-or-meal','slack-off','happy-today','raise-rent','next-show']);
const CASES=Object.freeze(['case-overtime','case-lastbite','case-read','case-alarm','case-dishes','case-aircon','case-spoiler','case-queue']);

// 2026-11-10 (first real show): a segment every 5 minutes. Viewers stayed two to four minutes, so one every 10 was
// seen by few of them; a dance film still keeps its own five-minute gap and its limit for the show.
export function createShowRotation({now=()=>Date.now(),everyMs=5*60000,jitterMs=0,random=Math.random,canSongPoll=()=>true}={}){
  const span=()=>everyMs+(jitterMs>0?Math.floor(random()*(jitterMs+1)):0);
  let nextAt=now()+span(),index=0,pollIndex=Math.floor(random()*POLLS.length),caseIndex=Math.floor(random()*CASES.length),lastMealDay=null;
  const skip=(kind,day)=>(kind==='meal'&&day&&lastMealDay===day)||(kind==='song-poll'&&!canSongPoll());
  return {
    /** The segment due now: {kind,pollId?}, or null. `day` is today's date (one meal a day). */
    next({busy=false,day=null,force=false}={}){
      if(busy||(!force&&now()<nextAt))return null;
      let kind=SEGMENTS[index%SEGMENTS.length],guard=0;index++;
      while(guard++<SEGMENTS.length&&skip(kind,day)){kind=SEGMENTS[index%SEGMENTS.length];index++;}
      if(kind==='meal')lastMealDay=day;
      nextAt=now()+span();
      return kind==='poll'?{kind,pollId:POLLS[pollIndex++%POLLS.length]}:kind==='verdict'?{kind,pollId:CASES[caseIndex++%CASES.length]}:{kind};
    },
    postpone(ms=60000){nextAt=Math.max(nextAt,now()+ms);},
    /** Read-only: the segment next() would give, and how long until it is due: {kind,inMs}. Changes nothing. */
    peek({day=null}={}){
      let off=0,kind=SEGMENTS[(index+off)%SEGMENTS.length];
      while(off<SEGMENTS.length&&skip(kind,day)){off++;kind=SEGMENTS[(index+off)%SEGMENTS.length];}
      return {kind,inMs:Math.max(0,nextAt-now())};
    },
  };
}

// V39 节目预告 (2026-11-10, Beijing time; first real show: 「画面长时间只有聊天」). The stage says what comes next and
// roughly when, so a viewer has a reason to wait two minutes. Only segments that are a programme of their own; the
// spoken invitation ('shows') and the meal, which the story's timetable may hold back, are not announced.
// The director page puts {kind, minutes} in the frame; the words are these, never the frame's.
export const PREVIEW_LABELS=Object.freeze({poll:'全场投票',verdict:'判案','song-poll':'翻歌单'});
export const PREVIEW_WITHIN_MS=3*60000;
/** A peek as the frame carries it: {kind,minutes} when a programme is within three minutes, else null. */
export function upNextState(peek){
  if(!peek||!Object.hasOwn(PREVIEW_LABELS,peek.kind)||!Number.isFinite(peek.inMs)||peek.inMs<0||peek.inMs>PREVIEW_WITHIN_MS)return null;
  return {kind:peek.kind,minutes:Math.ceil(peek.inMs/60000)};
}
/** 「下一个节目：判案 · 约 2 分钟后」, or '' for anything that is not a known programme within three minutes. */
export function upNextLine(state){
  if(!state||typeof state!=='object'||!Object.hasOwn(PREVIEW_LABELS,state.kind)||!Number.isSafeInteger(state.minutes)||state.minutes<0||state.minutes>3)return '';
  return `下一个节目：${PREVIEW_LABELS[state.kind]} · ${state.minutes?`约 ${state.minutes} 分钟后`:'马上开始'}`;
}

// V39 提示条轮播 (lucky, first real show: 「进来的人又不知道聊啥」). The stage's hint line was one fixed sentence; now
// it turns every eight seconds through things a viewer can type right now, each a command that works as written.
// 2026-11-15: 「跳个舞」不再上提示条，跳舞是送礼解锁的节目（lucky）。
// The director page's clock picks the slot and the frame carries only that number (live-hub.mjs checks its range).
export const CHAT_HINTS=Object.freeze([
  '发一条问题或心事 · 等阿鲸点名回信',
  '发「开盲盒」· 看看你今天是哪种鱼',
  '发「判案：」加一件小事 · 让阿鲸评评理',
  '今天好累就直说 · 阿鲸认真回你',
  // 2026-11-17 播主：「这个需要去掉，我们现在只有一种大肥鱼声音」: no 换腔 hint any more.
  '发「来个才艺」· 看阿鲸表演一段',
  // 2026-11-21 早场播主定「聊天陪伴为主，唱歌降权」: the singing hint became a chat one (same slot count).
  '有啥想吐槽的直接发 · 阿鲸陪你骂两句',
  // 2026-11-16 许愿漂流瓶 (public/wish-bottle.js), added last so the earlier slots keep their hints.
  '发「许愿」加你的愿望 · 装进漂流瓶放进深海',
  '每晚十一点半 · 阿鲸讲深海连载故事',
  // 2026-11-17 深夜信箱电台 (public/radio-letter.js).
  '发「信箱：」加你的心事 · 电台念给你听',
  // 2026-11-20 深海星光墙 (public/star-wall.js): every viewer sees how to light up their seat.
  '发「星光墙」· 看深海星盘你在哪一圈',
]);
export const HINT_ROTATE_MS=8000,HINT_SLOTS=CHAT_HINTS.length*2;
/** The slot for a moment in time: 0 … HINT_SLOTS-1, a new one every HINT_ROTATE_MS. */
export const hintSlot=(now=Date.now())=>Number.isFinite(now)&&now>=0?Math.floor(now/HINT_ROTATE_MS)%HINT_SLOTS:0;
/** The hint for a slot. With a programme coming up, every other slot announces it. No valid slot: the first hint. */
export function hintLine(slot,upNext=null){
  if(!Number.isSafeInteger(slot)||slot<0||slot>=HINT_SLOTS)return CHAT_HINTS[0];
  const preview=upNextLine(upNext);
  if(preview&&slot%2===0)return preview;
  return CHAT_HINTS[(preview?slot>>1:slot)%CHAT_HINTS.length];
}

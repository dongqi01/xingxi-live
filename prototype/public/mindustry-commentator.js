// Observed Mindustry state -> a bounded, deduplicated narration queue. This
// module never captures, controls the game, invents viewers, or plays audio.
const NORMAL_COOLDOWN = 8000, EXPIRES_AFTER = 12000, STALE_AFTER = 5000;
const rank = {normal:1, crisis:2, outcome:3};
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_.-]{1,128}$/.test(value);
const statuses = new Set(['menu','playing','paused','game-over']);
const eventTypes = new Set(['world-loaded','wave','game-over','state-change','reset']);
function stateData(value) {
  if (!value || typeof value !== 'object' || !validId(value.sessionId) || !Number.isSafeInteger(value.sequence) || value.sequence < 1 ||
    !Number.isFinite(value.observedAt) || value.observedAt < 0 || !statuses.has(value.status)) return null;
  if (value.status === 'game-over' && value.gameOver !== true || value.gameOver === true && value.status !== 'game-over') return null;
  const event = value.lastEvent;
  return {sessionId:value.sessionId, sequence:value.sequence, observedAt:value.observedAt, status:value.status,
    wave:Number.isSafeInteger(value.wave) && value.wave >= 0 ? value.wave : null,
    gameOver:value.gameOver === true, won:typeof value.won === 'boolean' ? value.won : null,
    ratio:Number.isFinite(value.core?.ratio) && value.core.ratio >= 0 && value.core.ratio <= 1 ? value.core.ratio : null,
    event:validId(event?.id) && eventTypes.has(event.type) ? {id:event.id,type:event.type} : null};
}

/** now and observedAt use epoch milliseconds. next reserves one cue; call ack
 * after successful speech, defer after a busy rejection. observe.canSpeak=false
 * also tells the audio owner to cancel a narration that is already playing. */
export function createMindustryCommentator({now=Date.now}={}) {
  if (typeof now !== 'function') throw new TypeError('Mindustry commentator needs a clock');
  let sessionId=null, previous=null, sequence=0, introduced=false, baseline=true, queue=[], inFlight=null;
  let lastSpokenAt=-Infinity, clockValue=0, serial=0, generation=0, reason='disconnected';
  const seenEvents=new Set();
  function clock() {
    const value=now();if (!Number.isFinite(value) || value < 0) throw new TypeError('Mindustry clock must be finite epoch milliseconds');
    clockValue=Math.max(clockValue,value);return clockValue;
  }
  function clearPending() {queue=[];inFlight=null;}
  function resetSession(value=null) {
    sessionId=value;previous=null;sequence=0;introduced=false;baseline=true;clearPending();seenEvents.clear();lastSpokenAt=-Infinity;generation++;
  }
  function expire(time) {queue=queue.filter(cue=>cue.id===inFlight || time<cue.expiresAt);}
  function silence(value) {reason=value;baseline=true;clearPending();}
  function refresh(time) {
    if (previous && time-previous.observedAt>STALE_AFTER) silence('stale');
    expire(time);
  }
  function info() {return {canSpeak:reason==='ok',reason,pending:queue.filter(cue=>cue.id!==inFlight).length,inFlight,sessionId};}
  function enqueue(kind,text,phase,emotion,gesture,priority,time) {
    if (priority==='outcome') queue=queue.filter(cue=>cue.id===inFlight);
    else if (kind==='wave') queue=queue.filter(cue=>cue.id===inFlight || cue.priority!=='normal');
    const cue={id:`mindustry-${generation}-${++serial}`,text,phase,emotion,gesture,priority,source:'mindustry-state',createdAt:time,expiresAt:time+EXPIRES_AFTER};
    if (queue.length>=2) {
      const candidates=queue.filter(item=>item.id!==inFlight).sort((a,b)=>rank[a.priority]-rank[b.priority] || a.createdAt-b.createdAt);
      const replace=candidates[0];if (!replace || rank[replace.priority]>rank[priority]) return;
      queue=queue.filter(item=>item!==replace);
    }
    queue.push(cue);
  }
  function remember(event) {
    if (!event) return;
    seenEvents.add(event.id);if (seenEvents.size>256) seenEvents.delete(seenEvents.values().next().value);
  }
  return {
    observe(envelope) {
      const time=clock();refresh(time);
      if (envelope?.connected!==true) {silence(envelope?.reason==='stale'?'stale':'disconnected');return info();}
      if (envelope.reason==='stale') {silence('stale');return info();}
      const state=stateData(envelope.state);
      if (!state) {silence('invalid');return info();}
      // Ignore delayed reads from this same session before they can replace its
      // newer baseline, including a late file read with an older timestamp.
      if (state.sessionId===sessionId && state.sequence<=sequence) return info();
      if (time-state.observedAt>STALE_AFTER || state.observedAt-time>2000) {silence('stale');return info();}
      if (state.sessionId!==sessionId) resetSession(state.sessionId);
      const prior=previous, eventSeen=state.event && seenEvents.has(state.event.id);
      const newWorld=state.event && !eventSeen && ['world-loaded','reset'].includes(state.event.type);
      if (newWorld) {baseline=true;clearPending();}
      sequence=state.sequence;previous=state;
      if (state.status==='paused' || state.status==='menu') {
        remember(state.event);silence(state.status);return info();
      }
      reason='ok';
      if (state.status==='playing' && !introduced) {
        introduced=true;
        enqueue('intro',state.wave===null?'游戏画面接上啦，本鲸先认真看看眼前的战况，咱们慢慢稳住节奏。':`现在已经打到第 ${state.wave} 波啦，本鲸先盯紧防线，咱们稳稳接住这一波。`,'进行','warm','nod','normal',time);
      } else if (!baseline && prior) {
        if (!prior.gameOver && state.gameOver && !(state.event?.type==='game-over' && eventSeen)) {
          if (state.won===true) enqueue('result','这一局赢下来啦！本鲸终于敢松口气了，先看看还有哪里能做得更稳。','胜利','happy','cheer','outcome',time);
          else if (state.won===false) enqueue('result','这一局没守住，本鲸先缓口气。把刚才的过程记下，下次再认真试一遍。','失败','sad','nod','outcome',time);
          else enqueue('result','这一局已经结束啦，本鲸先缓一口气，等看清战况再聊下一步。','局间','warm','nod','outcome',time);
        } else if (state.status==='playing') {
          if (state.wave!==null && prior.wave!==null && state.wave>prior.wave && !(state.event?.type==='wave' && eventSeen)) {
            const lines=[`第 ${state.wave} 波来了，本鲸的小雷达拉满啦，先看看哪边最需要补防守。`,
              `新一波到第 ${state.wave} 波啦，本鲸先打起精神，守住眼前这一波再松口气。`,
              `第 ${state.wave} 波到啦，先别着急，本鲸盯着核心这边，咱们把节奏稳住。`];
            enqueue('wave',lines[state.wave%lines.length],'进行','warm','nod','normal',time);
          }
          if (prior.ratio!==null && prior.ratio>=.3 && state.ratio!==null && state.ratio<.3)
            enqueue('crisis','核心耐久掉到三成以下啦，本鲸有点紧张，先把核心附近的防守稳住！','危机','surprised','nod','crisis',time);
        }
      }
      baseline=false;remember(state.event);return info();
    },
    next() {
      const time=clock();refresh(time);if (reason!=='ok' || inFlight) return null;
      const cue=queue.filter(item=>item.priority!=='normal' || time-lastSpokenAt>=NORMAL_COOLDOWN)
        .sort((a,b)=>rank[b.priority]-rank[a.priority] || a.createdAt-b.createdAt)[0];
      if (!cue) return null;inFlight=cue.id;return {...cue};
    },
    ack(id) {
      const time=clock();if (!inFlight || id!==inFlight) return false;
      const cue=queue.find(item=>item.id===id);queue=queue.filter(item=>item.id!==id);inFlight=null;
      if (cue) lastSpokenAt=time;return true;
    },
    defer(id) {
      const time=clock();if (!inFlight || id!==inFlight) return false;
      inFlight=null;refresh(time);return true;
    },
    reset() {clock();resetSession();reason='disconnected';return info();},
  };
}

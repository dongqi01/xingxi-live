// V42 主动二次触达 (2026-11-14 Beijing time; live room: 「观众一进到直播间只会打一次招呼」「回一句就不回了」).
// Two moments where a real host speaks to someone a second time:
//  - after-reply: she answered a viewer by name and the room went quiet for AFTER_REPLY_MS without them answering
//    back: she picks the thread up once more (server.mjs makeFollowUp writes the line from their played thread);
//  - after-welcome: she welcomed a newcomer by name, they stayed AFTER_WELCOME_MS without a word and the room is
//    quiet: one light second line with a zero-pressure opening.
// At most one follow-up per answered turn and one second welcome per viewer per show; anything said in the room
// (by anyone) restarts the quiet clock, and the viewer speaking cancels theirs. The page decides "busy"; this module
// only keeps the clocks. No timers of its own: the page polls next().
// 2026-11-15 复盘: the same quiet-viewer line was said 52 times in 2.5 hours; on air a second hello waits 150 s.
export const AFTER_REPLY_MS=12000,AFTER_WELCOME_MS=15000,WELCOME_STAY_MS=120000,LIVE_WELCOME_GAP_MS=150000;
// Why she greeted them first (2026-11-15: a gifter was then asked 「挂着听声儿呢？」 as if they had done nothing).
export const FOLLOW_UP_REASONS=Object.freeze(['gift','follow','like']);
const key=viewer=>String(viewer?.viewerKey||viewer?.user||'');

export function createViewerFollowUp({now=()=>Date.now(),afterReplyMs=AFTER_REPLY_MS,afterWelcomeMs=AFTER_WELCOME_MS,welcomeGapMs=0,maxPending=24}={}){
  let quietSince=now(),lastWelcomeFollowUpAt=-Infinity;
  const pending=new Map(),welcomedOnce=new Set(),followedTurns=new Set();
  const trim=()=>{while(pending.size>maxPending)pending.delete(pending.keys().next().value);};
  const rank=item=>item.kind==='after-reply'?0:item.priority?1:2;
  return {
    /** Anything said in the room (a viewer's letter, a vote, a gift line) restarts the quiet clock. */
    chatter(at=now()){quietSince=Math.max(quietSince,at);},
    /** The viewer spoke: no follow-up is owed to them now (their letter will be answered instead). */
    spoke(viewer,at=now()){const id=key(viewer);if(id)pending.delete(id);quietSince=Math.max(quietSince,at);},
    /**
     * She finished answering one named viewer (turn = speechId or token, so the same turn is never chased twice).
     * `user` is the display name, `viewerKey` the opaque bridge id when there is one.
     */
    replied({user,viewerKey,turn,sayable=true}={},at=now()){
      const id=key({user,viewerKey});if(!id||!sayable)return false;
      quietSince=Math.max(quietSince,at);
      if(turn&&followedTurns.has(turn))return false;
      pending.delete(id);pending.set(id,{kind:'after-reply',user,viewerKey,turn:turn??null,at});trim();return true;
    },
    /** She welcomed newcomers (or thanked silent followers/likers/gifters) by name; each may get one second line this show. */
    welcomed(viewers=[],at=now(),{priority=false,reason=null,gift=null}={}){
      const why=FOLLOW_UP_REASONS.includes(reason)?reason:null,what=why==='gift'&&typeof gift==='string'&&gift.trim()?gift.trim().slice(0,12):null;
      let added=0;
      for(const viewer of Array.isArray(viewers)?viewers:[]){
        const id=key(viewer);if(!id||welcomedOnce.has(id)||viewer?.sayable===false)continue;
        const existing=pending.get(id);
        if(existing){if(existing.kind==='after-welcome'){if(priority&&!existing.priority)existing.priority=true;if(why==='gift'||why&&!existing.reason){existing.reason=why;existing.gift=what;}}continue;}
        pending.set(id,{kind:'after-welcome',user:viewer.user,viewerKey:viewer.viewerKey,priority:priority===true,reason:why,gift:what,at});added++;
      }
      trim();return added;
    },
    /** A viewer who left the room (when the page knows) is not spoken to. */
    left(viewer){const id=key(viewer);if(id)pending.delete(id);},
    /** The follow-up that is due now, marked as used; null while busy or before the room has been quiet long enough. */
    next({busy=false,present=null}={},at=now()){
      if(busy||!pending.size)return null;
      const entries=[...pending.entries()].sort((a,b)=>rank(a[1])-rank(b[1]));
      for(const [id,item] of entries){
        const wait=item.kind==='after-reply'?afterReplyMs:afterWelcomeMs;
        if(item.kind==='after-welcome'&&at-item.at>WELCOME_STAY_MS){pending.delete(id);welcomedOnce.add(id);continue;}
        if(at-Math.max(item.at,quietSince)<wait)continue;
        if(item.kind==='after-welcome'&&welcomeGapMs>0){
          const gap=item.priority?Math.min(welcomeGapMs,25000):welcomeGapMs;
          if(at-lastWelcomeFollowUpAt<gap)continue;
        }
        if(item.kind==='after-welcome'&&typeof present==='function'&&!present(item)){pending.delete(id);welcomedOnce.add(id);continue;}
        pending.delete(id);
        if(item.kind==='after-welcome'){welcomedOnce.add(id);lastWelcomeFollowUpAt=at;}else if(item.turn)followedTurns.add(item.turn);
        while(followedTurns.size>200)followedTurns.delete(followedTurns.values().next().value);
        return {kind:item.kind,user:item.user,...(item.viewerKey?{viewerKey:item.viewerKey}:{}),...(item.reason?{reason:item.reason}:{}),...(item.gift?{gift:item.gift}:{})};
      }
      return null;
    },
    pending(){return pending.size;},
    clear(){pending.clear();},
  };
}

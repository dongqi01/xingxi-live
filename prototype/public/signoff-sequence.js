// V30 下班的顺序 (merged rehearsal 2026-11-05). Two things went out of order on stage:
// an 爱你哟 thank-you that queued during a dance was said before that dance's own thanks,
// and the 「准点下班」 thanks came after the payslip was already up. The story queue now
// keeps a few lines at the front ("lead" beats), and the sign-off is a small sequence:
// waiting (shows and thanks still owed) → dance → its thanks → payslip → diary.

/** Lead ranks: lower goes first; beats without a lead keep their arrival order behind them. */
export const LEAD=Object.freeze({danceThanks:1,payslip:2});
const isLead=beat=>Number.isFinite(beat?.lead);

/** Put a beat into the story queue: a lead beat goes in front of every plain beat (and behind
 * lead beats of the same or a lower rank); a plain beat goes to the back. Returns its index. */
export function insertBeat(queue,beat){
  if(!isLead(beat)){queue.push(beat);return queue.length-1;}
  let index=0;while(index<queue.length&&isLead(queue[index])&&queue[index].lead<=beat.lead)index++;
  queue.splice(index,0,beat);return index;
}

// Shows still pending hold the sign-off at most this long (V29), thank-yous still owed
// (a dance's breath line, a gift thanks) at most this long once the stage is clear.
export const SIGNOFF_WAIT_MAX_MS=600000,SIGNOFF_THANKS_WAIT_MS=40000;
// After the dance, its thanks hands over to the payslip; should it never come, the payslip still does.
export const SIGNOFF_THANKS_MAX_MS=15000;

/**
 * The sign-off as phases: null → 'waiting' → 'dance' → 'thanks' → 'payslip' → 'diary' → null.
 * Without the dance it goes straight from waiting to the payslip.
 */
export function createSignOffSequence({now=()=>Date.now(),waitMaxMs=SIGNOFF_WAIT_MAX_MS,thanksWaitMs=SIGNOFF_THANKS_WAIT_MS}={}){
  let phase=null,waiting=null,clearSince=null;
  return {
    phase:()=>phase,
    /** The ritual itself is on (from the dance to the end of the diary): no new gift shows. */
    ritual:()=>phase!==null&&phase!=='waiting',
    /** 下班 pressed while shows or thanks are still owed. */
    wait({dance=false}={}){phase='waiting';waiting={dance:!!dance,since:now()};clearSince=null;},
    /** While waiting: {dance} once the shows are done and their thanks said (or waited out), else null. */
    due({showsPending=false,thanksPending=false}={}){
      if(phase!=='waiting'||!waiting)return null;
      const at=now();let ready;
      if(showsPending){clearSince=null;ready=at-waiting.since>=waitMaxMs;}
      else if(thanksPending){clearSince??=at;ready=at-clearSince>=thanksWaitMs||at-waiting.since>=waitMaxMs;}
      else ready=true;
      if(!ready)return null;
      const {dance}=waiting;waiting=null;return {dance};
    },
    /** The second press: stop waiting now. Returns what the first press asked for. */
    takeWaiting(){const value=waiting;waiting=null;if(phase==='waiting')phase=null;return value;},
    /** The ritual starts: with the dance, or straight to the payslip. */
    begin({dance=false}={}){waiting=null;phase=dance?'dance':'thanks';},
    /** The stage is idle after the sign-off dance: its thanks comes next. */
    danceEnded(){if(phase!=='dance')return false;phase='thanks';return true;},
    /** Hand out the payslip, once per ritual. */
    toPayslip(){if(phase!=='dance'&&phase!=='thanks')return false;phase='payslip';return true;},
    toDiary(){if(phase!=='payslip')return false;phase='diary';return true;},
    finish(){phase=null;waiting=null;clearSince=null;},
    /** From the dance until the payslip line, only lead beats (the dance's thanks, the payslip line) speak. */
    holds(beat){return (phase==='dance'||phase==='thanks')&&!isLead(beat);},
  };
}

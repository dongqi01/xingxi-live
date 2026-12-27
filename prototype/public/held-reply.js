// A reply that starts while a clip with its own line is still playing (catch_breath after a
// dance, play_dead after 「砰」) must not cut that clip. Its action waits and plays once the
// clip is over, but only if she is still saying that reply; a show taking the stage drops it.
// V29 rehearsal: the coffee (serve_coffee) for 「我在加班」 right after a dance was lost.
import {ACTION_BY_ID} from './character-catalog.js';

const holdsSpeech=id=>ACTION_BY_ID[id]?.throughSpeech===true;

export function createHeldReply({throughSpeech=holdsSpeech}={}){
  let held=null;
  return {
    /** A reply plan arrives while `currentActionId` plays: true when it is held (or already playing). */
    offer(plan,currentActionId){
      held=null;
      if(!throughSpeech(currentActionId))return false;
      // The breath line itself asks for catch_breath again: it is already playing, never restart it.
      if(plan?.actionId!==currentActionId)held=plan;
      return true;
    },
    /** Each frame: the held plan to play now, or null. A plan whose line is over is dropped. */
    due({actionId,speaking,showOnStage=false}){
      if(!held)return null;
      if(showOnStage){held=null;return null;}
      if(throughSpeech(actionId))return null;
      const plan=held;held=null;
      return speaking?plan:null;
    },
    clear(){held=null;},
    peek:()=>held,
  };
}

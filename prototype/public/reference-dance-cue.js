import {getDanceById,isRecordedDance} from './dance-library.js';

// Only a catalogue ID and the shared audio time cross the live connection.
// The actual, verified mesh animation is loaded independently by each renderer.
export function referenceDanceCue(id,time,{playing=true,actionPaused=false}={}){
  const dance=getDanceById(id);
  if(!isRecordedDance(dance))return null;
  const sampleTime=Math.max(0,Math.min(dance.duration,Number.isFinite(time)?time:0));
  return {actionId:dance.actionId,performanceKind:'dance',time:sampleTime,playing:playing===true&&actionPaused!==true,actionPaused:playing!==true||actionPaused===true,atDesk:false,
    referenceDance:{id:dance.id,clipId:dance.motion.clipId,time:sampleTime},
    dance:{id:dance.id,title:dance.title,time:sampleTime,duration:dance.duration},
    speaking:false,expressionId:'E01',eyes:{openL:.94,openR:.94,blink:0},mouth:{open:0,energy:0,closure:1,shape:'closed'},
    props:{desk:{visible:false},box:{visible:false},microphone:{visible:false}}};
}

import {getDanceById,REFERENCE_DANCE_CATALOG,REPLICA_DANCE_CATALOG} from './dance-library.js';

const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function validDance(value){
  if(!object(value))return false;
  const dance=getDanceById(value.id);
  return !!dance&&value.title===dance.title&&value.duration===dance.duration&&value.bpm===dance.bpm&&
    Number.isFinite(value.time)&&value.time>=0&&value.time<=dance.duration&&typeof value.playing==='boolean';
}

// A running hub can retain its previous catalogue while clients receive a new
// static release. Recover only our two explicit action IDs through the already
// supported pose fields; do not infer dances from labels, URLs, or joint poses.
// V30: the four replica dances are recovered the same way, by their exact action IDs.
export function normalizeReferenceDanceFrame(frame){
  if(!object(frame)||validDance(frame.dance))return frame;
  const pose=frame.pose;
  if(frame.programme!=='music'||!object(pose)||pose.performanceKind!=='dance'||typeof pose.actionPaused!=='boolean'||!Number.isFinite(pose.time))return frame;
  const dance=[...REFERENCE_DANCE_CATALOG,...REPLICA_DANCE_CATALOG].find(entry=>entry.actionId===pose.actionId);
  if(!dance||pose.time<0||pose.time>dance.duration)return frame;
  return {...frame,dance:{id:dance.id,title:dance.title,requester:'海友',time:pose.time,duration:dance.duration,bpm:dance.bpm,
    playing:!pose.actionPaused&&pose.time<dance.duration,next:null}};
}

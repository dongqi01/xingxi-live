import {sampleSingingPose} from './singing-performance.js';
import {sampleDancePose} from './dance-choreography.js';
import {referenceDanceCue} from './reference-dance-cue.js';
import {normalizeReferenceDanceFrame} from './reference-dance-transport.js';
import {parseSingingTitle,songPerformanceFor,excerptRange} from './singing-style.js';

// A neutral label stays accurate when the host changes which vocal is louder.
export function musicMixLabel(frame){
  if(frame?.dance)return '';
  const mode=frame?.media?.mixMode??frame?.songRequests?.current?.mixMode;
  if(mode!=='ktv')return '';
  const levels=frame?.media?.mixLevels;
  return levels?.original===0&&levels?.ai===0?'纯伴奏':'KTV 混音';
}

// The director and silent OBS output use the same deterministic sampler.
// An active paused singer keeps her microphone; stopped/replaced media does not.
export function sampleMusicPresentation(media={},mouth={}){
  const frame={...media,mouth};
  if(media.performanceKind==='singing')return media.active===true&&!(media.releasing&&media.release>=1)?sampleSingingPose(frame):null;
  return sampleDancePose(frame);
}

// Stage subtitle while a requested song plays: the style tag in its title picks the opening line, and longer excerpts rotate gentle cues.
const STAGE_LINES={lullaby:'晚安版：唱完这首，就去睡。',rap:'说唱版：跟上节拍，别掉拍。',lively:'欢快版：一起跟着晃。',gentle:'抒情版：慢慢听。'};
const PROGRESS_LINES=['跟着这段旋律，一起轻轻摇摆。','想聊天直接发弹幕，唱完本鲸挨条回。'];
export function singingStageLine(title,time,duration,context={}){
  const tagged=parseSingingTitle(title||'');
  const opening=tagged.excerpt?'先唱最好听的那一段。':STAGE_LINES[tagged.style]||'把这一小段时间，交给音乐和海浪。';
  if(!Number.isFinite(time)||!Number.isFinite(duration)||duration<24||time<12)return opening;
  if(duration-time<=10)return '快唱完啦，下一首想听什么发在弹幕里。';
  if(context?.mixMode==='ktv'&&context?.mixLevels?.original===0&&context?.mixLevels?.ai===0)return '纯伴奏时间：这几句留给你一起哼。';
  if(Number.isFinite(context?.vocalEnergy)&&context.vocalEnergy>=.55)return '唱到高潮段落啦，跟着节奏一起晃。';
  const slot=Math.floor((time-12)/12)%(PROGRESS_LINES.length+1);
  return slot===PROGRESS_LINES.length?opening:PROGRESS_LINES[slot];
}

// The broadcast whitelist keeps the song title and duration but not the stage
// map: a request tag in the title ("稻香 · 晚安版") names the style or excerpt,
// and the same map the director loaded is looked up from the song API.
export function broadcastSingingContext(snapshot,options){
  const media=snapshot?.media;if(!media||media.performanceKind!=='singing')return {};
  const tagged=parseSingingTitle(snapshot.songRequests?.current?.title||''),title=tagged.title||String(media.title||'').split(' · ')[0];
  const performance=songPerformanceFor(title,media.duration,options),context={};
  if(tagged.style)context.singingStyle=tagged.style;
  if(performance)context.performance=performance;
  if(tagged.excerpt){const range=excerptRange(performance,media.duration);if(range)context.excerpt=range;}
  return context;
}

export function sampleBroadcastPerformance(snapshot,elapsed=0){
  if(!snapshot)return null;
  snapshot=normalizeReferenceDanceFrame(snapshot);
  const advance=Number.isFinite(elapsed)?Math.max(0,Math.min(3,elapsed)):0;
  if(snapshot.programme==='music'&&snapshot.dance){
    const dance=snapshot.dance,time=dance.time+(dance.playing?advance:0);
    return referenceDanceCue(dance.id,time,{playing:dance.playing,actionPaused:!dance.playing})??(dance.playing?sampleDancePose({time,playing:true,energy:.65,style:dance.id}):snapshot.pose||null);
  }
  if(snapshot.programme==='music'&&snapshot.media){const media={...snapshot.media,...broadcastSingingContext(snapshot),time:snapshot.media.time+(snapshot.media.playing?advance:0)};if(media.releasing)media.release=Math.min(1,(media.release||0)+advance/(media.releaseDuration||.75));
    // Before a song starts (or after it ends) she may still be talking: show that live pose.
    return sampleMusicPresentation(media,snapshot.pose?.mouth)??(media.performanceKind==='singing'&&!media.active&&snapshot.pose?.speaking===true?snapshot.pose:null);}
  return snapshot.pose||null;
}

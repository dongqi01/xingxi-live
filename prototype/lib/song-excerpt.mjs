import {wavLevels} from './song-performance.mjs';

// A song made while the room waits is only its loudest stretch (the chorus), not the whole song: viewers stay two to
// four minutes, and a whole song took about 190 s to make (2026-11-10).
export const EXCERPT_SECONDS=50;
// The first 30 s are an intro and a first verse; below this length the whole song is made, as before.
export const EXCERPT_MIN_START=30;
export const EXCERPT_WHOLE_BELOW=80;
// The stretch starts after the quietest moment within this window before the loudest start, so it does not
// begin in the middle of a sentence.
const TROUGH_BEFORE=4,TROUGH_AFTER=1.5,SMOOTH=.4,STEP=.5;

/**
 * levels: dB per hop (song-performance.mjs wavLevels), hop in seconds.
 * Returns {start,duration} (seconds, rounded to 10 ms) or null when the whole song should be made.
 */
export function pickExcerpt(levels,hop=.05,{seconds=EXCERPT_SECONDS,minStart=EXCERPT_MIN_START,wholeBelow=EXCERPT_WHOLE_BELOW}={}){
 const total=levels.length*hop;
 if(!(total>=wholeBelow)||!(hop>0))return null;
 // Window energy is the mean power, so one loud second cannot beat a steadily loud chorus.
 const prefix=new Float64Array(levels.length+1);
 for(let i=0;i<levels.length;i++)prefix[i+1]=prefix[i]+Math.pow(10,(Number.isFinite(levels[i])?levels[i]:-90)/10);
 const at=seconds=>Math.max(0,Math.min(levels.length,Math.round(seconds/hop)));
 const power=(from,to)=>prefix[at(to)]-prefix[at(from)];
 const last=total-seconds;let best=minStart,bestPower=-1;
 for(let start=minStart;start<=last+1e-9;start+=STEP){const value=power(start,start+seconds);if(value>bestPower){bestPower=value;best=start;}}
 // Quietest 0.4 s just before the loudest start (the latest of equally quiet ones): begin right after it.
 const smooth=Math.max(1,Math.round(SMOOTH/hop));let trough=best,low=Infinity;
 for(let t=Math.max(minStart,best-TROUGH_BEFORE);t<=Math.min(last,best+TROUGH_AFTER)+1e-9;t+=hop){
  const value=power(t,t+smooth*hop);if(value<=low*(1+1e-9)){low=Math.min(low,value);trough=t;}
 }
 const start=Math.min(last,Math.max(minStart,trough+smooth*hop/2));
 return {start:Math.round(start*100)/100,duration:seconds};
}

/** Reads a WAV source and picks its stretch; a file that cannot be measured gets the middle of the song. */
export async function chooseExcerpt(file,{duration=null}={}){
 let measured;
 try{measured=await wavLevels(file);}
 catch{
  if(!(duration>=EXCERPT_WHOLE_BELOW))return null;
  return {start:Math.round(Math.min(Math.max(EXCERPT_MIN_START,duration*.35),duration-EXCERPT_SECONDS)*100)/100,duration:EXCERPT_SECONDS};
 }
 return pickExcerpt(measured.levels,measured.hop);
}

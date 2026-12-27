import {execFile} from 'node:child_process';

// Songs come from many uploads: measured as viewers hear them (the default KTV mix),
// the library ran from -27 to -9.4 LUFS on 2026-11-05, a 17 dB jump between two
// requests. Each render is measured once with ffmpeg's EBU R128 meter and played
// back trimmed toward one target, never lifting its peak past the ceiling.
export const LOUDNESS_TARGET=-14,PEAK_CEILING=-1,MAX_TRIM_DB=12;

/** The playback trim in dB for a measured render, 0 when it was not measured. */
export function trimDb({lufs,peak}={},{target=LOUDNESS_TARGET,ceiling=PEAK_CEILING}={}){
  if(!Number.isFinite(lufs)||lufs<-70||lufs>0)return 0;
  let gain=target-lufs;if(Number.isFinite(peak))gain=Math.min(gain,ceiling-peak);
  return Math.round(Math.max(-MAX_TRIM_DB,Math.min(MAX_TRIM_DB,gain))*10)/10;
}

/** Integrated loudness and true peak from ffmpeg's ebur128 summary. */
export function parseEbur128(log){
  const text=String(log??''),summary=text.slice(Math.max(0,text.lastIndexOf('Summary:')));
  const read=pattern=>{const match=pattern.exec(summary);return match?Number(match[1]):NaN;};
  return {lufs:read(/I:\s+(-?[\d.]+) LUFS/),peak:read(/Peak:\s+(-?[\d.]+) dBFS/)};
}

/** Measures stems mixed at the given gains: [{file,gain}] → {lufs,peak}. */
export function measureMix(inputs,{ffmpeg='ffmpeg',timeoutMs=180000,run=execFile}={}){
  if(!Array.isArray(inputs)||!inputs.length||inputs.some(input=>typeof input?.file!=='string'||!Number.isFinite(input.gain)))return Promise.reject(Error('响度测量需要音轨和音量'));
  const args=['-hide_banner','-nostats'];for(const {file} of inputs)args.push('-i',file);
  const chains=inputs.map(({gain},i)=>`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${gain}[a${i}]`).join(';');
  const mix=inputs.length>1?`${inputs.map((_,i)=>`[a${i}]`).join('')}amix=inputs=${inputs.length}:normalize=0,`:'[a0]';
  args.push('-filter_complex',`${chains};${mix}ebur128=peak=true[out]`,'-map','[out]','-f','null','-');
  return new Promise((resolve,reject)=>run(ffmpeg,args,{timeout:timeoutMs,maxBuffer:64*1024*1024,windowsHide:true},(error,stdout,stderr)=>{
    const value=parseEbur128(stderr);
    if(Number.isFinite(value.lufs))resolve(value);else reject(error||Error('ffmpeg 没有给出响度'));
  }));
}

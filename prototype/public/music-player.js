import {createMusicPerformance} from './music-performance.js';
import {createKtvPerformance} from './ktv-performance.js';

export const KTV_DEFAULT_MIX = Object.freeze({instrumental:.75, original:.2, ai:.8});
export function normalizeKtvMix(value, previous=KTV_DEFAULT_MIX) {
  return Object.fromEntries(Object.keys(KTV_DEFAULT_MIX).map(key=>[key,
    Number.isFinite(value?.[key]) ? Math.max(0,Math.min(1,value[key])) : previous[key]]));
}

// One owner/AudioContext, with the existing file player retained for rehearsals
// and dances. A KTV song always uses three stems, never its pre-mixed cover.
export function createMusicPlayer(options={}) {
  let active='legacy',disposed=false,levels=normalizeKtvMix(options.mixLevels),currentLevels={...levels};
  let songMeta={songId:'',songTitle:'',vocalRegister:null,mixSource:'global'};
  const players={};
  const enrich=(kind,value)=>({...value,mixMode:kind==='ktv'?'ktv':'legacy',mixLevels:{...currentLevels,...value?.mixLevels},...(kind==='ktv'?songMeta:{})});
  const callbacks=kind=>({
    ...options,
    onState:value=>{if(active===kind&&!disposed)options.onState?.(enrich(kind,value));},
    onFrame:value=>{if(active===kind&&!disposed)options.onFrame?.(enrich(kind,value));},
    onReleasePlayback:value=>{if(active===kind&&!disposed)options.onReleasePlayback?.(enrich(kind,value));},
  });
  players.legacy=(options.createLegacyPerformance||createMusicPerformance)(callbacks('legacy'));
  players.ktv=(options.createKtvPerformance||createKtvPerformance)(callbacks('ktv'));
  players.ktv.setMix(levels);
  const snapshot=()=>enrich(active,players[active].getState());
  function load(payload={}) {
    if(disposed)throw Object.assign(Error('歌曲播放器已关闭'),{code:'DISPOSED'});
    const next=payload.mixMode==='ktv'||payload.originalVocalFile?'ktv':'legacy';
    if(next!==active){players[active].unload();active=next;}
    if(next==='ktv'){
      const songId=typeof payload.songId==='string'?payload.songId:'',songTitle=typeof payload.songTitle==='string'?payload.songTitle:'';
      const vocalRegister=payload.vocalRegister==='male'||payload.vocalRegister==='female'?payload.vocalRegister:null;
      if(payload.songMixOverride&&typeof payload.songMixOverride==='object'){
        currentLevels=normalizeKtvMix(payload.songMixOverride,levels);
        songMeta={songId,songTitle,vocalRegister,mixSource:'song-saved'};
      }else if(payload.leadOnly===true){
        // A song in Ajing's trained voice is in her key, not the original singer's: no original underneath.
        currentLevels=normalizeKtvMix({
          instrumental:levels.instrumental===KTV_DEFAULT_MIX.instrumental&&Number.isFinite(payload.mixDefaults?.instrumental)?payload.mixDefaults.instrumental:levels.instrumental,
          original:0,
          ai:Math.max(levels.ai,Number.isFinite(payload.mixDefaults?.ai)?payload.mixDefaults.ai:.9),
        },levels);
        songMeta={songId,songTitle,vocalRegister,mixSource:'lead-only'};
      }else if(vocalRegister==='male'&&levels.original<=.35){
        currentLevels=normalizeKtvMix({
          instrumental:levels.instrumental===KTV_DEFAULT_MIX.instrumental&&Number.isFinite(payload.mixDefaults?.instrumental)?payload.mixDefaults.instrumental:levels.instrumental,
          original:Math.min(levels.original,Number.isFinite(payload.mixDefaults?.original)?payload.mixDefaults.original:0),
          ai:Math.max(levels.ai,Number.isFinite(payload.mixDefaults?.ai)?payload.mixDefaults.ai:.88),
        },levels);
        songMeta={songId,songTitle,vocalRegister:'male',mixSource:'male-auto'};
      }else{
        currentLevels={...levels};
        songMeta={songId,songTitle,vocalRegister,mixSource:'global'};
      }
      players.ktv.setMix(currentLevels);
    }else{
      songMeta={songId:'',songTitle:'',vocalRegister:null,mixSource:'global'};
    }
    return players[next].load(next==='ktv'?{...payload,mixDefaults:{...currentLevels}}:payload);
  }
  function setMix(value={},{songOnly=false}={}) {
    if(disposed)return snapshot();
    currentLevels=normalizeKtvMix(value,currentLevels);
    if(!songOnly)levels=normalizeKtvMix(value,levels);
    if(songOnly)songMeta={...songMeta,mixSource:'song-saved'};
    players.ktv.setMix(currentLevels);
    return snapshot();
  }
  const api={load,setMix,getGlobalMix:()=>({...levels}),getState:snapshot,dispose(){
    if(disposed)return;
    // Emit releases while the owner is still visible to the arbiter.
    players[active].unload();disposed=true;
    players.legacy.dispose();players.ktv.dispose();
  }};
  for(const method of ['play','pause','stop','seek','unload','setTiming'])api[method]=(...args)=>players[active][method](...args);
  return api;
}

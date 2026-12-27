import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {lookupDance,normalizeDanceName,parseDanceRequest} from '../public/dance-library.js';
import {performanceRequestText} from '../public/performance-command.js';
import {SHORT_THEATRE_CLIPS as STATIC_THEATRE_CLIPS} from '../public/short-theatre-library.js';
import {STAGE_CLIPS as STATIC_STAGE_CLIPS} from '../public/stage-clips.js';

const PUBLIC_DIR=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','public');
const CATALOG_FILES=['ai-dance-library.js','stage-clips.js','short-theatre-library.js'].map(name=>path.join(PUBLIC_DIR,name));

function diskSignature(){
  try{
    return CATALOG_FILES.map(file=>{const st=fs.statSync(file);return `${st.size}:${Math.trunc(st.mtimeMs)}`;}).join('|');
  }catch{return '';}
}

const stripModuleSyntax=src=>src.replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?\r?\n/gm,'').replace(/^export\s+/gm,'');

function reloadFromDisk(){
  const [aiSrc,stageSrc,libSrc]=CATALOG_FILES.map(file=>stripModuleSyntax(fs.readFileSync(file,'utf8')));
  const sandbox={Object,Array,String,Number,Boolean,RegExp,Set,Map,Math,JSON,structuredClone,globalThis:{process:{env:process.env}},lookupDance,normalizeDanceName,parseDanceRequest,performanceRequestText};
  sandbox.globalThis.globalThis=sandbox.globalThis;
  const code=`
    const __ai=(()=>{${aiSrc}\nreturn {AI_DANCE_CLIPS,aiDancesAllowed};})();
    const __stage=(()=>{${stageSrc}\nreturn {STAGE_CLIPS};})();
    const __lib=(()=>{const {AI_DANCE_CLIPS,aiDancesAllowed}=__ai;const {STAGE_CLIPS}=__stage;\n${libSrc}\nreturn {SHORT_THEATRE_CLIPS};})();
    ({theatreClips:__lib.SHORT_THEATRE_CLIPS,stageClips:__stage.STAGE_CLIPS});
  `;
  return vm.runInNewContext(code,sandbox,{timeout:1000});
}

let cachedSig=diskSignature(),lastStatAt=0;
let theatreClips=STATIC_THEATRE_CLIPS,stageClips=STATIC_STAGE_CLIPS;

function syncCatalog({force=false}={}){
  const now=Date.now();
  if(!force&&now-lastStatAt<1000)return;
  lastStatAt=now;
  const sig=diskSignature();
  if(!sig||sig===cachedSig)return;
  try{
    const next=reloadFromDisk();
    if(Array.isArray(next?.theatreClips)&&Array.isArray(next?.stageClips)){
      theatreClips=next.theatreClips;
      stageClips=next.stageClips;
      cachedSig=sig;
    }
  }catch{}
}

export function liveShortTheatreClips(opts){syncCatalog(opts);return theatreClips;}
export function liveStageClips(opts){syncCatalog(opts);return stageClips;}
export function getLiveShortTheatreClip(id,opts){
  const clip=liveShortTheatreClips(opts).find(c=>c.id===id);
  return clip?structuredClone(clip):null;
}
export function getLiveStageClip(id,opts){
  return liveStageClips(opts).find(c=>c.id===id)||null;
}

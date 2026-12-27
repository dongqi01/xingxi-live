import fs from 'node:fs';
import path from 'node:path';
import {parseEnv} from 'node:util';
import {fileURLToPath} from 'node:url';

const ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const PROJECT_ENV_FILE=path.join(ROOT,'.env');

// Only provider credentials are read from prototype/.env. The values are handed
// to the DeepSeek and Doubao configs directly and are never copied into
// process.env, so child processes (Python voice bridge, FFmpeg) do not inherit
// them, and an unrelated shell variable cannot stand in for the project file.
export const PROJECT_ENV_KEYS=Object.freeze(['DEEPSEEK_API_KEY','DEEPSEEK_MODEL','DOUBAO_TTS_API_KEY','DOUBAO_TTS_APP_ID','DOUBAO_TTS_ACCESS_KEY']);

export function readProjectEnv(file=PROJECT_ENV_FILE,{fileSystem=fs}={}){
  let text;
  try{text=fileSystem.readFileSync(file,'utf8');}
  catch(error){if(error.code==='ENOENT')return {};throw Object.assign(new Error('无法读取 prototype/.env，请检查文件权限。'),{code:'PROJECT_ENV_READ'});}
  // Notepad saves UTF-8 with a BOM, which would otherwise become part of the first key.
  const parsed=parseEnv(text.replace(/^﻿/,''));
  return Object.fromEntries(PROJECT_ENV_KEYS.filter(key=>typeof parsed[key]==='string'&&parsed[key].trim()).map(key=>[key,parsed[key].trim()]));
}

/** Doubao credentials from the project file, in the shape createVoiceConfig reads. */
export function doubaoEnvFrom(projectEnv){
  return Object.fromEntries(Object.entries(projectEnv).filter(([key])=>key.startsWith('DOUBAO_TTS_')));
}

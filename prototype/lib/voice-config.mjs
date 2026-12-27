import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createCredentialStore} from './credential-store.mjs';
import {normalizeDoubaoCredentials,doubaoCredentialsFromEnv,verifyDoubaoCredentials} from './doubao-tts.mjs';
import {getVoice,isDoubaoVoice,DOUBAO_VOICE} from '../public/voice-catalog.js';

const ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const inputError=()=>Object.assign(new Error('语音连接参数无效，请检查所选认证方式和音色。'),{status:400,code:'INVALID_VOICE_CONFIG'});
const failure=(status,code,message)=>Object.assign(new Error(message),{status,code});
export function createVoiceCredentialStore(options={}){
  return createCredentialStore({filePath:path.join(ROOT,'.runtime','doubao-credentials.dpapi'),...options,validate:normalizeDoubaoCredentials});
}

// Per-server state. Secrets are never written into process.env or public status.
// preferEnvironment: the env credentials come from the project's own key file
// and win over the saved vault at startup, like a DeepSeek key passed to the server.
export function createVoiceConfig({credentialStore=null,env=process.env,preferEnvironment=false,fetchImpl=fetch,now=Date.now,timeoutMs=28000}={}){
  const environment=doubaoCredentialsFromEnv(env),definition=getVoice(DOUBAO_VOICE);
  let current=environment?{...environment}:null,source=current?'environment':'none',connectionStatus=current?'unverified':'not-configured',verifiedAt=null,verifiedVoice=null,busy=false;
  const persistence={available:!!credentialStore&&credentialStore.available!==false,saved:false};
  const ready=(async()=>{
    if(!credentialStore||preferEnvironment&&environment)return;
    try{const saved=await credentialStore.load();if(saved){current=normalizeDoubaoCredentials(saved);source='saved';connectionStatus='restored';persistence.saved=true;}}
    catch{persistence.error='VOICE_CREDENTIALS_RESTORE_FAILED';}
  })();
  function status(){return {provider:'doubao',configured:!!current,authMode:current?.authMode||null,source,connectionStatus,verified:verifiedAt!==null,verifiedAt,verifiedVoice,voice:definition.id,label:definition.label,resource:definition.resourceId,persistence:{...persistence}};}
  async function update(data){
    await ready;
    if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(key=>!['authMode','apiKey','appId','accessKey','voice','reuseSaved','clear'].includes(key)))throw inputError();
    if(busy)throw failure(429,'VOICE_CONFIG_BUSY','语音连接验证正在进行，请稍候。');
    const hasCredentials=['authMode','apiKey','appId','accessKey'].some(key=>data[key]!==undefined);
    if(data.clear!==undefined&&data.clear!==true||data.reuseSaved!==undefined&&data.reuseSaved!==true)throw inputError();
    if(data.clear===true&&(hasCredentials||data.reuseSaved||data.voice!==undefined))throw inputError();
    const voice=data.voice??DOUBAO_VOICE;if(!isDoubaoVoice(voice))throw inputError();
    let candidate=null;
    if(data.clear!==true){
      if(data.reuseSaved===true){if(hasCredentials)throw inputError();if(!current)throw failure(400,'DOUBAO_NOT_CONFIGURED','还没有可验证的豆包语音连接，请先填写凭据。');candidate={...current};}
      else candidate=normalizeDoubaoCredentials(data);
      if(!persistence.available)throw failure(503,'VOICE_PERSISTENCE_UNAVAILABLE','本机加密保存暂不可用，未替换语音连接。');
    }
    busy=true;
    try{
      if(data.clear===true){
        if(credentialStore)try{await credentialStore.clear();}catch{throw failure(503,'VOICE_CREDENTIALS_CLEAR_FAILED','未能删除本机保存的语音凭据，原连接已保留。');}
        current=environment?{...environment}:null;source=current?'environment':'none';connectionStatus=current?'unverified':'not-configured';verifiedAt=null;verifiedVoice=null;persistence.saved=false;delete persistence.error;
        return {ok:true,...status()};
      }
      const result=await verifyDoubaoCredentials(candidate,voice,{fetchImpl,timeoutMs});
      try{await credentialStore.save(candidate);}catch{throw failure(503,'VOICE_CREDENTIALS_SAVE_FAILED','语音验证成功，但本机加密保存失败，未替换原连接。');}
      current={...candidate};source='saved';connectionStatus='connected';verifiedAt=now();verifiedVoice=result.verifiedVoice;persistence.saved=true;delete persistence.error;
      return {ok:true,...status()};
    }finally{busy=false;}
  }
  return Object.freeze({ready,status,update,credentials:()=>current?{...current}:null});
}

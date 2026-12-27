import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import {planSpeech,DOUBAO_VOICE} from './speech-planner.mjs';
import {getVoice,isDoubaoVoice} from '../public/voice-catalog.js';
import {planSpeechDelivery} from './speech-director.mjs';
import {keepAliveOptions} from './keep-alive.mjs';

const ENDPOINT='https://openspeech.bytedance.com/api/v3/tts/unidirectional';
const SAFE_ERROR=Symbol('sanitized-doubao-error');
function failure(code,message,status=502){return Object.assign(new Error(message),{code,status,[SAFE_ERROR]:true});}

export function normalizeDoubaoCredentials(value){
  const invalid=()=>failure('VOICE_CREDENTIALS_INVALID','请填写所选认证方式的完整豆包语音凭据。',400);
  if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();
  const token=name=>{const raw=value[name];if(typeof raw!=='string')throw invalid();const clean=raw.trim();if(!/^[\x21-\x7e]{1,4096}$/.test(clean)||/\*{3}|\.{3}/.test(clean))throw invalid();return clean;};
  if(value.authMode==='api-key'){
    if(value.appId!==undefined||value.accessKey!==undefined)throw invalid();
    return {authMode:'api-key',apiKey:token('apiKey')};
  }
  if(value.authMode==='app-access'){
    if(value.apiKey!==undefined)throw invalid();
    const appId=token('appId');if(!/^[A-Za-z0-9_-]{1,128}$/.test(appId))throw invalid();
    return {authMode:'app-access',appId,accessKey:token('accessKey')};
  }
  throw invalid();
}
export function doubaoCredentialsFromEnv(env=process.env){
  try{
    if(env.DOUBAO_TTS_API_KEY)return normalizeDoubaoCredentials({authMode:'api-key',apiKey:env.DOUBAO_TTS_API_KEY});
    if(env.DOUBAO_TTS_APP_ID&&env.DOUBAO_TTS_ACCESS_KEY)return normalizeDoubaoCredentials({authMode:'app-access',appId:env.DOUBAO_TTS_APP_ID,accessKey:env.DOUBAO_TTS_ACCESS_KEY});
  }catch{}
  return null;
}
export function doubaoVoiceStatus(env=process.env){
  const auth=doubaoCredentialsFromEnv(env),voice=getVoice(DOUBAO_VOICE);
  return {provider:'doubao',voice:voice.id,label:voice.label,configured:!!auth,authMode:auth?.authMode||null,resource:voice.resourceId};
}
function voiceDefinition(plan){
  if(!isDoubaoVoice(plan?.voice)||(plan.pitch!=null&&plan.pitch!==0)||plan.profile&&plan.profile!=='clean')throw failure('DOUBAO_INVALID_VOICE','不支持的豆包角色音色或声音处理。',400);
  return getVoice(plan.voice);
}
export function doubaoPayload(plan){
  const voice=voiceDefinition(plan),delivery=plan.delivery??planSpeechDelivery(plan);
  // pauseMs 只在逐句合成时使用：把句间停顿写进这一段的尾部静音。
  const silence=Number.isFinite(plan.pauseMs)?Math.max(0,Math.min(5000,plan.pauseMs)):80;
  // 2026-11-18: a stretch in another language is read by that language's reader only when the request names it
  // (measured on 「大肥鱼6」: German unnamed 8.2 s, named 5.6 s; an unknown code is ignored). The Chinese acting
  // direction is left out for it: it describes a Chinese delivery.
  const named=plan.language??(delivery.segments?.length===1?delivery.segments[0].language:null);
  const language=typeof named==='string'&&/^[a-z]{2}(?:-[a-z]{2})?$/.test(named)?named:null;
  return {req_params:{text:plan.spokenText,speaker:voice.id,
    audio_params:{format:'mp3',sample_rate:24000,bit_rate:64000,speech_rate:plan.rate,loudness_rate:Number.isFinite(plan.loudness)?Math.max(-50,Math.min(50,plan.loudness)):0,enable_subtitle:true},
    // Official 2.0 uses the first trusted context string. No requested endpoint,
    // SSML or model-generated instructions may replace the catalogue contract.
    additions:JSON.stringify(language?{explicit_language:language,silence_duration:silence}:{context_texts:[delivery.context],silence_duration:silence})}};
}

async function requestDoubao(plan,{credentials,env=process.env,fetchImpl=fetch,timeoutMs=28000}={}){
  const supplied=credentials===undefined?doubaoCredentialsFromEnv(env):credentials;
  if(!supplied)throw failure('DOUBAO_NOT_CONFIGURED','豆包语音尚未连接，请在本机语音设置中填写凭据。',503);
  const credential=normalizeDoubaoCredentials(supplied),voice=voiceDefinition(plan),payload=doubaoPayload(plan);
  const auth=credential.authMode==='api-key'?{'X-Api-Key':credential.apiKey}:{'X-Api-App-Id':credential.appId,'X-Api-Access-Key':credential.accessKey};
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.max(1,Math.min(28000,timeoutMs)));
  try{
    const send=()=>fetchImpl(ENDPOINT,{method:'POST',redirect:'error',signal:controller.signal,...keepAliveOptions(fetchImpl),headers:{...auth,'Content-Type':'application/json','X-Api-Resource-Id':voice.resourceId,'X-Api-Request-Id':randomUUID()},body:JSON.stringify(payload)});
    // A kept connection the service has just closed fails before any reply arrives: one fresh try.
    let response;try{response=await send();}catch(error){if(controller.signal.aborted)throw error;response=await send();}
    if(!response.ok){const authFailed=response.status===401||response.status===403;throw Object.assign(failure('DOUBAO_HTTP_ERROR',authFailed?'豆包语音鉴权或音色授权未通过，请检查语音控制台。':'豆包语音暂不可用，请稍后重试。'),{authFailed});}
    if(!response.body)throw failure('DOUBAO_NO_AUDIO','豆包语音没有返回音频。');
    let pending='',size=0,completed=false;const chunks=[],words=[],seen=new Set(),decoder=new TextDecoder();
    function line(value){
      const source=value.trim().replace(/^data:\s*/,'');if(!source||source==='[DONE]')return;
      let item;try{item=JSON.parse(source);}catch{throw failure('DOUBAO_INVALID_RESPONSE','豆包语音返回格式不完整。');}
      if(!item||![0,20000000].includes(Number(item.code)))throw failure('DOUBAO_SYNTHESIS_ERROR','豆包语音合成失败，请检查音色授权或稍后重试。');
      if(Number(item.code)===20000000)completed=true;
      if(typeof item.data==='string'&&item.data){const chunk=Buffer.from(item.data,'base64');size+=chunk.length;if(size>12*1024*1024)throw failure('DOUBAO_RESPONSE_TOO_LARGE','豆包语音结果超出长度限制。');chunks.push(chunk);}
      for(const word of (Array.isArray(item.sentence?.words)?item.sentence.words:[])){
        const start=Number(word?.startTime),end=Number(word?.endTime),text=word?.word;
        if(words.length>=1000||typeof text!=='string'||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start)continue;
        const key=JSON.stringify([text,start,end]);if(seen.has(key))continue;seen.add(key);words.push({text,start,end,duration:end-start});
      }
    }
    for await(const bytes of response.body){if(controller.signal.aborted)throw failure('DOUBAO_TIMEOUT','豆包语音合成超时，请重试。',504);pending+=decoder.decode(bytes,{stream:true});if(pending.length>16*1024*1024)throw failure('DOUBAO_RESPONSE_TOO_LARGE','豆包语音响应超出长度限制。');let at;while((at=pending.indexOf('\n'))>=0){line(pending.slice(0,at));pending=pending.slice(at+1);}}
    pending+=decoder.decode();if(pending.trim())line(pending);
    if(controller.signal.aborted)throw failure('DOUBAO_TIMEOUT','豆包语音合成超时，请重试。',504);
    if(!completed)throw failure('DOUBAO_INCOMPLETE','豆包语音未完整生成，请重试。');
    if(size<128)throw failure('DOUBAO_NO_AUDIO','豆包语音没有返回可播放音频。');
    words.sort((a,b)=>a.start-b.start);
    const metadata={provider:'doubao',voice:voice.id,resource:voice.resourceId,rate:plan.rate,pitch:0,words,bytes:size,provisional:true,voiceApproved:false,delivery:{version:1,style:plan.style,resource:voice.resourceId,timing:'provider-directed-not-guaranteed'},alignment:words.length?'provider-word-timestamps':'audio-envelope',processing:{profile:'clean',pitchShift:0},speechEnd:words.at(-1)?.end};
    return {audio:Buffer.concat(chunks),metadata};
  }catch(error){
    if(error?.[SAFE_ERROR])throw error;
    if(controller.signal.aborted||error?.name==='AbortError')throw failure('DOUBAO_TIMEOUT','豆包语音合成超时，请重试。',504);
    throw failure('DOUBAO_NETWORK_ERROR','豆包语音连接暂未成功，请稍后重试。');
  }finally{clearTimeout(timer);}
}

export async function verifyDoubaoCredentials(credentials,voice=DOUBAO_VOICE,options={}){
  const plan=planSpeech('你好，阿鲸的语音连接成功。',{voice,style:'gentle'});
  const result=await requestDoubao(plan,{...options,credentials});
  // Verification consumes only this in-memory probe; it never plays or caches it.
  result.audio.fill(0);return {verified:true,verifiedVoice:result.metadata.voice};
}
// Seconds of audio in an MP3, counted frame by frame (what the browser decodes). Doubao's parts are
// 24 kHz MPEG-2 layer III, and every chunk it streams starts with its own small ID3 tag.
const KBPS={v1:[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],v2:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]};
export function mp3Seconds(buffer){
  let i=0,seconds=0;
  while(i+10<=buffer.length){
    if(buffer[i]===0x49&&buffer[i+1]===0x44&&buffer[i+2]===0x33){i+=10+(((buffer[i+6]&0x7f)<<21)|((buffer[i+7]&0x7f)<<14)|((buffer[i+8]&0x7f)<<7)|(buffer[i+9]&0x7f))+((buffer[i+5]&0x10)?10:0);continue;}
    if(buffer[i]!==0xff||(buffer[i+1]&0xe0)!==0xe0){i++;continue;}
    const version=(buffer[i+1]>>3)&3,layer=(buffer[i+1]>>1)&3,rateIndex=(buffer[i+2]>>4)&15,sampleIndex=(buffer[i+2]>>2)&3,padding=(buffer[i+2]>>1)&1;
    if(version===1||layer!==1||rateIndex===0||rateIndex===15||sampleIndex===3){i++;continue;}
    const mpeg1=version===3,base=[44100,48000,32000][sampleIndex],sampleRate=mpeg1?base:version===2?base/2:base/4;
    seconds+=(mpeg1?1152:576)/sampleRate;i+=Math.floor((mpeg1?144:72)*(mpeg1?KBPS.v1:KBPS.v2)[rateIndex]*1000/sampleRate)+padding;
  }
  return seconds;
}
// V31: a few requests to the voice service at once, across every line being voiced.
// V42 (2026-11-14 Beijing time, 「这条鱼说话有点慢」): four, so a four-sentence reply is voiced in one round.
const VOICE_REQUESTS=4;let voiceRequests=0;const waitingForVoice=[];
async function limited(job){
  if(voiceRequests<VOICE_REQUESTS)voiceRequests++;else await new Promise(resolve=>waitingForVoice.push(resolve));
  try{return await job();}finally{const next=waitingForVoice.shift();if(next)next();else voiceRequests--;}
}
// 逐句合成：每句一个请求、各自的 speech_rate，句间停顿写进前一句的尾部静音，
// 再把音频按顺序拼接、词级时间戳整体平移。这样快慢才是真的，而不是一句匀速念完。
// V31: the sentences are voiced side by side (one after another, a four-sentence reply waited about
// 5 s before she said a word: busy-room rehearsal); a part that fails gets one more try on its own.
// Each part is shifted by its real length in the audio: shifting by its last word left out the
// breath after it, and the captions ran ahead of her voice, about 0.45 s more at every sentence.
export const tailSilence=pauseAfterMs=>Math.min(140,Math.max(0,Math.round((Number(pauseAfterMs)||0)*.3)));
async function requestSegmented(plan,options){
  const delivery=plan.delivery??planSpeechDelivery(plan),segments=delivery.segments;
  const voicePart=index=>{const segment=segments[index],last=index===segments.length-1;return limited(()=>requestDoubao({
    ...plan,spokenText:segment.text,rate:segment.rate,language:segment.language??null,
    // V42: Doubao already ends each part with its own breath (about 0.35–0.45 s); the planned pause on top made a
    // gap of almost a second between sentences. Only a short share of it is added.
    pauseMs:last?0:tailSilence(segment.pauseAfterMs),
    delivery:{...delivery,segments:[]},
  },options));};
  const settled=await Promise.allSettled(segments.map((_,index)=>voicePart(index)));
  const parts=[];
  for(let index=0;index<segments.length;index++)parts.push(settled[index].status==='fulfilled'?settled[index].value:await voicePart(index));
  const chunks=[],words=[];let cursor=0,bytes=0,voice=null;
  parts.forEach((part,index)=>{
    const segment=segments[index],last=index===segments.length-1;
    voice=part.metadata.voice;chunks.push(part.audio);bytes+=part.audio.length;
    for(const word of part.metadata.words)words.push({...word,start:word.start+cursor,end:word.end+cursor,duration:word.duration});
    cursor+=mp3Seconds(part.audio)||(part.metadata.words.at(-1)?.end??0.8)+((last?0:tailSilence(segment.pauseAfterMs))/1000);
  });
  words.sort((a,b)=>a.start-b.start);
  return {audio:Buffer.concat(chunks),metadata:{provider:'doubao',voice,resource:plan.resourceId??null,rate:plan.rate,pitch:0,words,bytes,provisional:true,voiceApproved:false,delivery:{version:1,style:plan.style,segments:segments.length,timing:'per-segment-measured'},alignment:words.length?'provider-word-timestamps':'audio-envelope',processing:{profile:'clean',pitchShift:0},speechEnd:words.at(-1)?.end}};
}
export async function synthesizeDoubao(plan,output,metadata,options={}){
  const segments=plan?.delivery?.segments;
  const result=segments&&segments.length>1?await requestSegmented(plan,options):await limited(()=>requestDoubao(plan,options));
  const temp=output+'.'+randomUUID()+'.part';
  try{
    await fs.writeFile(temp,result.audio);await fs.rename(temp,output);await fs.writeFile(metadata,JSON.stringify(result.metadata));return result.metadata;
  }catch{throw failure('DOUBAO_CACHE_WRITE_FAILED','豆包语音已生成，但未能保存本机音频，请重试。',503);}
  finally{await fs.rm(temp,{force:true}).catch(()=>{});}
}

import fs from 'node:fs/promises';
import {getVoice,isDeepseekVoice,DEEPSEEK_FALLBACK_VOICE} from '../public/voice-catalog.js';
import {keepAliveOptions} from './keep-alive.mjs';

export {DEEPSEEK_FALLBACK_VOICE};
export const DEEPSEEK_TTS_ENDPOINT='https://api.deepseek.com/v1/tools/tts';

const SAFE_ERROR=Symbol('sanitized-deepseek-tts-error');
function failure(code,message,status=502){return Object.assign(new Error(message),{code,status,[SAFE_ERROR]:true});}

function buildEstimatedWords(spokenText,speechStart,speechEnd){
  const source=String(spokenText??'');
  const tokens=[];
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(!/[\p{L}\p{N}]/u.test(ch))continue;
    let pauseWeight=0;
    let j=i+1;
    while(j<source.length&&!/[\p{L}\p{N}]/u.test(source[j])){
      const p=source[j];
      if(/[。！？!?…~～]/u.test(p))pauseWeight=Math.max(pauseWeight,.72);
      else if(/[，,、；;：:—-]/u.test(p))pauseWeight=Math.max(pauseWeight,.42);
      j++;
    }
    tokens.push({text:ch,speakWeight:1,pauseWeight});
  }
  if(!tokens.length)return [];
  const span=Math.max(.08,speechEnd-speechStart);
  const totalWeight=tokens.reduce((sum,item,idx)=>sum+item.speakWeight+(idx<tokens.length-1?item.pauseWeight:0),0);
  const unit=span/Math.max(1,totalWeight);
  let cursor=speechStart;
  return tokens.map((item,idx)=>{
    const dur=Math.max(.03,item.speakWeight*unit);
    const start=Number(cursor.toFixed(4));
    const end=Number(Math.min(speechEnd,cursor+dur).toFixed(4));
    cursor+=dur+(idx<tokens.length-1?item.pauseWeight*unit:0);
    return {text:item.text,start,end,duration:Number(Math.max(.02,end-start).toFixed(4))};
  });
}

/**
 * Fixes DeepSeek streaming WAV headers (where RIFF size at bytes 4..7 and data size at
 * bytes 40..43 are 0xFFFFFFFF), trims dead digital silence with gentle breath margins,
 * and produces exact duration + word timing cues for lip-sync.
 */
export function finalizeDeepseekWav(rawBuffer,spokenText=''){
  const buf=Buffer.isBuffer(rawBuffer)?rawBuffer:Buffer.from(rawBuffer||[]);
  if(buf.length<44)throw failure('DEEPSEEK_TTS_NO_AUDIO','DeepSeek 语音没有返回有效音频。');
  if(buf.length>24*1024*1024)throw failure('DEEPSEEK_TTS_TOO_LARGE','DeepSeek 语音结果超出长度限制。');
  if(buf.toString('ascii',0,4)!=='RIFF'||buf.toString('ascii',8,12)!=='WAVE')throw failure('DEEPSEEK_TTS_INVALID_WAV','DeepSeek 语音返回了无效的 WAV 头。');
  let offset=12,audioFormat=1,channels=1,sampleRate=24000,bitsPerSample=16,dataStart=-1,dataBytes=0;
  while(offset+8<=buf.length){
    const id=buf.toString('ascii',offset,offset+4);
    const size=buf.readUInt32LE(offset+4);
    const bodyStart=offset+8;
    if(id==='fmt '){
      if(bodyStart+16>buf.length)throw failure('DEEPSEEK_TTS_INVALID_WAV','DeepSeek 语音格式块不完整。');
      audioFormat=buf.readUInt16LE(bodyStart);
      channels=buf.readUInt16LE(bodyStart+2);
      sampleRate=buf.readUInt32LE(bodyStart+4);
      bitsPerSample=buf.readUInt16LE(bodyStart+14);
      offset=bodyStart+size+(size%2);
      continue;
    }
    if(id==='data'){
      dataStart=bodyStart;
      dataBytes=size===0xFFFFFFFF||bodyStart+size>buf.length?buf.length-bodyStart:size;
      break;
    }
    if(size===0xFFFFFFFF)break;
    offset=bodyStart+size+(size%2);
  }
  if(audioFormat!==1||(channels!==1&&channels!==2)||bitsPerSample!==16||sampleRate<8000||sampleRate>96000||dataStart<0){
    throw failure('DEEPSEEK_TTS_INVALID_WAV','DeepSeek 语音编码参数不受支持。');
  }
  const blockAlign=channels*2;
  const alignedBytes=dataBytes-(dataBytes%blockAlign);
  if(alignedBytes<256)throw failure('DEEPSEEK_TTS_NO_AUDIO','DeepSeek 语音没有返回可播放音频。');
  const rawPcm=buf.subarray(dataStart,dataStart+alignedBytes);
  const totalFrames=alignedBytes/blockAlign;
  const silenceThreshold=140;
  let firstActive=-1,lastActive=-1;
  for(let frame=0;frame<totalFrames;frame++){
    const base=frame*blockAlign;
    let peak=0;
    for(let ch=0;ch<channels;ch++){
      const sample=Math.abs(rawPcm.readInt16LE(base+ch*2));
      if(sample>peak)peak=sample;
    }
    if(peak>silenceThreshold){
      if(firstActive<0)firstActive=frame;
      lastActive=frame;
    }
  }
  const headPad=Math.round(sampleRate*.035),tailPad=Math.round(sampleRate*.06);
  const startFrame=firstActive<0?0:Math.max(0,firstActive-headPad);
  const endFrame=lastActive<0?totalFrames:Math.min(totalFrames,lastActive+1+tailPad);
  const pcm=Buffer.from(rawPcm.subarray(startFrame*blockAlign,endFrame*blockAlign));
  const header=Buffer.alloc(44);
  header.write('RIFF',0,4,'ascii');
  header.writeUInt32LE(36+pcm.length,4);
  header.write('WAVE',8,4,'ascii');
  header.write('fmt ',12,4,'ascii');
  header.writeUInt32LE(16,16);
  header.writeUInt16LE(1,20);
  header.writeUInt16LE(channels,22);
  header.writeUInt32LE(sampleRate,24);
  header.writeUInt32LE(sampleRate*blockAlign,28);
  header.writeUInt16LE(blockAlign,32);
  header.writeUInt16LE(bitsPerSample,34);
  header.write('data',36,4,'ascii');
  header.writeUInt32LE(pcm.length,40);
  const outFrames=pcm.length/blockAlign;
  const duration=Number((outFrames/sampleRate).toFixed(4));
  const speechStart=firstActive<0?0:Number(((firstActive-startFrame)/sampleRate).toFixed(4));
  const speechEnd=lastActive<0?duration:Number(((lastActive+1-startFrame)/sampleRate).toFixed(4));
  const words=buildEstimatedWords(spokenText,speechStart,Math.max(speechStart+.05,speechEnd));
  return {wav:Buffer.concat([header,pcm]),duration,sampleRate,channels,pcmBytes:pcm.length,words};
}

export async function synthesizeDeepseekTts(plan,output,metadataPath,{apiKey='',fetchImpl=fetch,timeoutMs=20000}={}){
  if(!apiKey||typeof apiKey!=='string')throw failure('DEEPSEEK_TTS_NOT_CONFIGURED','尚未连接 DeepSeek，请先填写 API Key。',503);
  if(!isDeepseekVoice(plan?.voice)||(plan.pitch!=null&&plan.pitch!==0)||(plan.profile&&plan.profile!=='clean')){
    throw failure('DEEPSEEK_INVALID_VOICE','不支持的 DeepSeek 音色或声音处理。',400);
  }
  const voice=getVoice(plan.voice);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.max(100,Math.min(28000,timeoutMs)));
  let finalized;
  try{
    const response=await fetchImpl(DEEPSEEK_TTS_ENDPOINT,{
      method:'POST',
      redirect:'error',
      signal:controller.signal,
      ...keepAliveOptions(fetchImpl),
      headers:{'Content-Type':'application/json',Authorization:`Bearer ${apiKey}`},
      body:JSON.stringify({text:plan.spokenText,voice_id:voice.voiceId||'stella',format:'wav'})
    });
    if(!response?.ok){
      const authFailed=response?.status===401||response?.status===403;
      throw failure('DEEPSEEK_TTS_HTTP_ERROR',authFailed?'DeepSeek 语音鉴权未通过，请检查 API Key。':'DeepSeek 语音服务暂不可用，请稍后重试。',authFailed?502:503);
    }
    const raw=Buffer.from(await response.arrayBuffer());
    finalized=finalizeDeepseekWav(raw,plan.spokenText);
  }catch(error){
    if(error?.[SAFE_ERROR])throw error;
    if(controller.signal.aborted||error?.name==='AbortError'||error?.name==='TimeoutError'){
      throw failure('DEEPSEEK_TTS_TIMEOUT','DeepSeek 语音合成超时，请重试。',504);
    }
    throw failure('DEEPSEEK_TTS_NETWORK','DeepSeek 语音连接暂未成功，请稍后重试。',502);
  }finally{clearTimeout(timer);}
  const meta={
    provider:'deepseek',
    voice:voice.id,
    voiceId:voice.voiceId||'stella',
    rate:0,
    pitch:0,
    duration:finalized.duration,
    words:finalized.words,
    bytes:finalized.wav.length,
    provisional:true,
    voiceApproved:false,
    delivery:{version:1,style:plan.style,timing:'wav-energy'},
    alignment:'audio-envelope',
    processing:{profile:'clean',pitchShift:0},
    speechEnd:finalized.words.at(-1)?.end??finalized.duration
  };
  await fs.writeFile(output,finalized.wav);
  await fs.writeFile(metadataPath,JSON.stringify(meta));
  return meta;
}

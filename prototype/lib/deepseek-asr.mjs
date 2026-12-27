import {keepAliveOptions} from './keep-alive.mjs';
import {longestShared,SENSITIVE} from './reply-style.mjs';
import {nameInfo} from '../public/speakable-name.js';

export const DEEPSEEK_ASR_ENDPOINT='https://api.deepseek.com/v1/tools/asr';
export const ASR_MAX_BYTES=8*1024*1024;
export const ASR_MAX_SECONDS=120;
export const ASR_PRICE_PER_HOUR_RMB=0.39;
export const ASR_WAV_SAMPLE_RATES=Object.freeze([8000,16000,22050,24000,32000,44100,48000]);

const SAFE_ERROR=Symbol('sanitized-deepseek-asr-error');
function failure(code,message,status=502){return Object.assign(new Error(message),{code,status,[SAFE_ERROR]:true});}

const CREDENTIAL_PATTERN=/\bsk-[a-z0-9_-]{8,}|\bAKLT[a-z0-9+/=]{12,}|\bBearer\s+[a-z0-9._-]{10,}/giu;
const PHONE_PATTERN=/(?<!\d)1[3-9]\d{9}(?!\d)/gu;
const CONTACT_PATTERN=/(?:微信号?|vx|wechat|qq号?)\s*[:：是为]?\s*[a-zA-Z0-9_-]{5,20}/giu;

const HAZARD_RULES=Object.freeze([
  ['ai_self_exposure',/(?:我是|本鲸是|作为)\s*(?:AI|人工智能|机器人|大模型|语言模型|数字人|虚拟主播)/iu],
  ['vendor_or_prompt_leak',/(?:DeepSeek|深度求索|豆包|火山引擎|系统提示词|system\s*prompt)/iu],
  ['search_or_citation_leak',/(?:根据(?:最新)?搜索结果|据搜索显示|https?:\/\/|www\.[a-z0-9-]+|citation\s*\d+)/iu],
  ['gift_begging',/(?:刷个礼物|送个礼物|送点小心心|给本鲸刷|点点关注送)/u],
]);

function parseOggOpusMeta(buf){
  const headLimit=Math.min(buf.length,1024);
  const headIdx=buf.subarray(0,headLimit).indexOf('OpusHead',0,'ascii');
  if(headIdx<0||headIdx+12>buf.length){
    throw failure('DEEPSEEK_ASR_INVALID_OGG','Ogg 音频缺少 OpusHead 头，仅支持 Ogg Opus 编码。',400);
  }
  const channels=buf.readUInt8(headIdx+9);
  const preSkip=buf.readUInt16LE(headIdx+10);
  if(channels!==1&&channels!==2){
    throw failure('DEEPSEEK_ASR_INVALID_OGG','DeepSeek 语音识别仅支持单声道或双声道 Ogg Opus。',400);
  }
  let maxGranule=0n;
  const tailStart=Math.max(0,buf.length-65536);
  for(let pos=tailStart;pos+27<=buf.length;pos++){
    if(buf[pos]===0x4f&&buf[pos+1]===0x67&&buf[pos+2]===0x67&&buf[pos+3]===0x53){
      const g=buf.readBigInt64LE(pos+6);
      if(g>maxGranule)maxGranule=g;
    }
  }
  let durationSeconds=null;
  if(maxGranule>0n){
    const samples=Number(maxGranule)-preSkip;
    if(samples>0){
      durationSeconds=Number((samples/48000).toFixed(4));
      if(durationSeconds>ASR_MAX_SECONDS+0.25){
        throw failure('DEEPSEEK_ASR_TOO_LONG',`单段音频时长 ${durationSeconds.toFixed(1)} 秒，超过 120 秒上限。`,400);
      }
    }
  }
  return {
    format:'ogg-opus',
    mimeType:'audio/ogg',
    ext:'ogg',
    bytes:buf.length,
    sampleRate:48000,
    channels,
    bitsPerSample:null,
    durationSeconds,
    stereoLeftOnly:channels===2
  };
}

function parseWavMeta(buf){
  if(buf.length<44)throw failure('DEEPSEEK_ASR_NO_AUDIO','音频过短，不是有效的 WAV 文件。',400);
  let offset=12,audioFormat=0,channels=0,sampleRate=0,bitsPerSample=0,dataBytes=-1;
  while(offset+8<=buf.length){
    const id=buf.toString('ascii',offset,offset+4);
    const size=buf.readUInt32LE(offset+4);
    const bodyStart=offset+8;
    if(id==='fmt '){
      if(bodyStart+16>buf.length)throw failure('DEEPSEEK_ASR_INVALID_WAV','WAV fmt 格式块不完整。',400);
      audioFormat=buf.readUInt16LE(bodyStart);
      channels=buf.readUInt16LE(bodyStart+2);
      sampleRate=buf.readUInt32LE(bodyStart+4);
      bitsPerSample=buf.readUInt16LE(bodyStart+14);
      offset=bodyStart+size+(size%2);
      continue;
    }
    if(id==='data'){
      dataBytes=size===0xFFFFFFFF||bodyStart+size>buf.length?buf.length-bodyStart:size;
      break;
    }
    if(size===0xFFFFFFFF)break;
    offset=bodyStart+size+(size%2);
  }
  if(audioFormat!==1||bitsPerSample!==16||(channels!==1&&channels!==2)||!ASR_WAV_SAMPLE_RATES.includes(sampleRate)||dataBytes<=0){
    throw failure('DEEPSEEK_ASR_INVALID_WAV','WAV 音频须为 16-bit PCM、单/双声道，且采样率属于官方支持列表。',400);
  }
  const blockAlign=channels*2;
  const frames=Math.floor(dataBytes/blockAlign);
  if(frames<80)throw failure('DEEPSEEK_ASR_NO_AUDIO','WAV 音频不包含有效采样帧。',400);
  const durationSeconds=Number((frames/sampleRate).toFixed(4));
  if(durationSeconds>ASR_MAX_SECONDS+0.05){
    throw failure('DEEPSEEK_ASR_TOO_LONG',`单段音频时长 ${durationSeconds.toFixed(1)} 秒，超过 120 秒上限。`,400);
  }
  return {
    format:'wav',
    mimeType:'audio/wav',
    ext:'wav',
    bytes:buf.length,
    sampleRate,
    channels,
    bitsPerSample,
    durationSeconds,
    stereoLeftOnly:channels===2
  };
}

export function inspectAsrAudio(rawBuffer){
  const buf=Buffer.isBuffer(rawBuffer)?rawBuffer:Buffer.from(rawBuffer||[]);
  if(buf.length<36)throw failure('DEEPSEEK_ASR_NO_AUDIO','未提供有效音频内容。',400);
  if(buf.length>ASR_MAX_BYTES)throw failure('DEEPSEEK_ASR_TOO_LARGE','单段音频体积超过 8 MiB 上限，请先切片或转码。',413);
  if(buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WAVE')return parseWavMeta(buf);
  if(buf.toString('ascii',0,4)==='OggS')return parseOggOpusMeta(buf);
  throw failure('DEEPSEEK_ASR_UNSUPPORTED_FORMAT','DeepSeek 语音识别仅支持 16-bit PCM WAV 或 Ogg Opus 音频。',400);
}

export function planAudioChunks(totalDurationSec,{chunkSeconds=110}={}){
  const total=Number(totalDurationSec);
  if(!Number.isFinite(total)||total<=0)return [];
  const step=Math.max(10,Math.min(ASR_MAX_SECONDS,Number(chunkSeconds)||110));
  const raw=[];
  for(let start=0;start<total-1e-6;start+=step){
    const dur=Math.min(step,total-start);
    raw.push({startSec:Number(start.toFixed(3)),durationSec:Number(dur.toFixed(3))});
  }
  if(raw.length>=2){
    const last=raw.at(-1),prev=raw.at(-2);
    if(last.durationSec<1.5){
      if(prev.durationSec+last.durationSec<=ASR_MAX_SECONDS){
        prev.durationSec=Number((prev.durationSec+last.durationSec).toFixed(3));
        raw.pop();
      }else{
        const half=Number(((prev.durationSec+last.durationSec)/2).toFixed(3));
        prev.durationSec=half;
        last.startSec=Number((prev.startSec+half).toFixed(3));
        last.durationSec=Number((total-last.startSec).toFixed(3));
      }
    }
  }
  return raw.map((item,index)=>({
    index,
    startSec:item.startSec,
    durationSec:item.durationSec,
    endSec:Number((item.startSec+item.durationSec).toFixed(3))
  }));
}

export function sanitizeTranscriptText(rawText,{maxLen=4000}={}){
  return String(rawText??'')
    .replace(/[\u0000-\u001f\u007f]/g,' ')
    .replace(CREDENTIAL_PATTERN,'[密钥已脱敏]')
    .replace(CONTACT_PATTERN,'[联系方式已脱敏]')
    .replace(PHONE_PATTERN,'[电话已脱敏]')
    .replace(/\s+/g,' ')
    .trim()
    .slice(0,maxLen);
}

export function auditSpokenHazards(text){
  const source=String(text??'').trim();
  if(!source)return [];
  const hits=[];
  for(const [code,rule] of HAZARD_RULES){
    if(rule.test(source))hits.push(code);
  }
  if(SENSITIVE.test(source))hits.push('sensitive_content');
  return hits;
}

export async function transcribeDeepseekAsr(audioBuffer,{apiKey='',filename='',fetchImpl=fetch,timeoutMs=45000}={}){
  if(!apiKey||typeof apiKey!=='string')throw failure('DEEPSEEK_ASR_NOT_CONFIGURED','尚未配置 DeepSeek API Key，无法执行语音识别。',503);
  const buf=Buffer.isBuffer(audioBuffer)?audioBuffer:Buffer.from(audioBuffer||[]);
  const info=inspectAsrAudio(buf);
  const safeName=(String(filename||'').replace(/[^a-zA-Z0-9._-]/g,'').slice(0,48))||`chunk.${info.ext}`;
  const form=new FormData();
  form.append('file',new Blob([buf],{type:info.mimeType}),safeName);
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),Math.max(200,Math.min(600000,timeoutMs)));
  try{
    const response=await fetchImpl(DEEPSEEK_ASR_ENDPOINT,{
      method:'POST',
      redirect:'error',
      signal:controller.signal,
      ...keepAliveOptions(fetchImpl),
      headers:{Authorization:`Bearer ${apiKey}`},
      body:form
    });
    if(!response?.ok){
      const st=response?.status||0;
      if(st===401||st===403)throw failure('DEEPSEEK_ASR_AUTH','DeepSeek 语音识别鉴权未通过，请检查 API Key。',502);
      if(st===413)throw failure('DEEPSEEK_ASR_TOO_LARGE','上传音频体积超过 8 MiB 上限。',413);
      if(st===429)throw failure('DEEPSEEK_ASR_RATE_LIMIT','DeepSeek 语音识别并发超限，请稍后重试。',429);
      if(st===400)throw failure('DEEPSEEK_ASR_BAD_AUDIO','音频格式不受支持或超过 120 秒上限。',400);
      if(st===408||st===504)throw failure('DEEPSEEK_ASR_TIMEOUT','DeepSeek 语音识别处理超时，请稍后重试。',504);
      throw failure('DEEPSEEK_ASR_HTTP_ERROR','DeepSeek 语音识别服务暂不可用，请稍后重试。',503);
    }
    const payload=await response.json();
    const rawText=typeof payload?.text==='string'?payload.text:'';
    const text=sanitizeTranscriptText(rawText);
    const durationMs=Number.isFinite(payload?.duration_ms)?Math.max(0,Math.round(payload.duration_ms)):(info.durationSeconds!=null?Math.round(info.durationSeconds*1000):0);
    return {
      requestId:typeof payload?.request_id==='string'?payload.request_id.slice(0,80):'',
      text,
      rawLength:rawText.length,
      durationMs,
      hazards:auditSpokenHazards(rawText),
      ...info
    };
  }catch(error){
    if(error?.[SAFE_ERROR])throw error;
    if(controller.signal.aborted||error?.name==='AbortError'||error?.name==='TimeoutError'){
      throw failure('DEEPSEEK_ASR_TIMEOUT','DeepSeek 语音识别请求超时，请重试。',504);
    }
    throw failure('DEEPSEEK_ASR_NETWORK','DeepSeek 语音识别网络连接失败，请稍后重试。',502);
  }finally{
    clearTimeout(timer);
  }
}

function normalizeAtoms(text){
  return [...String(text??'').normalize('NFKC').toLowerCase()].filter(ch=>/[\p{L}\p{N}]/u.test(ch));
}

function multisetRecall(expectedText,actualText){
  const expected=normalizeAtoms(expectedText);
  if(!expected.length)return 1;
  const counts=new Map();
  for(const ch of normalizeAtoms(actualText))counts.set(ch,(counts.get(ch)||0)+1);
  let matched=0;
  for(const ch of expected){
    const n=counts.get(ch)||0;
    if(n>0){
      matched++;
      counts.set(ch,n-1);
    }
  }
  return Number((matched/expected.length).toFixed(3));
}

function sessionAnchorMs(records){
  const list=Array.isArray(records)?records:[];
  const started=list.find(r=>r?.kind==='session'&&r?.action==='start'&&Number.isFinite(Date.parse(r.t)));
  if(started)return Date.parse(started.t);
  for(const r of list){
    const ms=Date.parse(r?.t);
    if(Number.isFinite(ms))return ms;
  }
  return null;
}

function stageIntervals(records,endMs){
  const marks=(Array.isArray(records)?records:[]).filter(r=>r?.kind==='stage'&&typeof r.stage==='string'&&Number.isFinite(Date.parse(r.t)));
  const out=[];
  for(let i=0;i<marks.length;i++){
    const from=Date.parse(marks[i].t);
    const to=i+1<marks.length?Date.parse(marks[i+1].t):(endMs??from+30000);
    if(to>=from)out.push({stage:marks[i].stage,from,to});
  }
  return out;
}

function collectWindowText(segments,fromSec,toSec){
  const hits=[];
  for(const seg of segments){
    const s=Number(seg?.startSec??0);
    const e=Number.isFinite(seg?.endSec)?Number(seg.endSec):s+Math.max(1,(Number(seg?.durationMs)||0)/1000);
    if(e>=fromSec&&s<=toSec&&seg?.text)hits.push(String(seg.text));
  }
  return hits.join(' ').trim();
}

export function estimateStreamOffsetSec(records,segments,{minOffsetSec=-180,maxOffsetSec=180,stepSec=2}={}){
  const list=Array.isArray(records)?records:[];
  const segs=Array.isArray(segments)?segments:[];
  const anchor=sessionAnchorMs(list);
  if(anchor===null||!segs.length)return {offsetSec:0,score:0};
  const playedAt=new Map();
  for(const r of list)if(r?.kind==='played'&&r.speech&&!playedAt.has(r.speech))playedAt.set(r.speech,r.t);
  const sampleReplies=list
    .filter(r=>r?.kind==='reply'&&(playedAt.size===0||playedAt.has(r.speech)))
    .slice(0,40)
    .map(r=>({
      sec:(Date.parse(playedAt.get(r.speech)??r.t)-anchor)/1000,
      text:[r.text,r.aside].filter(Boolean).join('')
    }))
    .filter(item=>Number.isFinite(item.sec)&&item.text.length>=4);
  if(!sampleReplies.length)return {offsetSec:0,score:0};

  let bestOffset=0,bestScore=-1;
  const step=Math.max(1,Number(stepSec)||2);
  for(let offset=minOffsetSec;offset<=maxOffsetSec;offset+=step){
    let score=0;
    for(const item of sampleReplies){
      const audioSec=item.sec+offset;
      const win=collectWindowText(segs,audioSec-3,audioSec+8);
      if(!win)continue;
      const shared=longestShared(item.text,win);
      const recall=multisetRecall(item.text,win);
      if(shared>=4||recall>=0.45){
        let centerBonus=0;
        for(const seg of segs){
          const s=Number(seg?.startSec??0),e=Number(seg?.endSec??s);
          if(audioSec>=s&&audioSec<=e){
            const half=Math.max(4,(e-s)/2),mid=(s+e)/2;
            centerBonus=Math.max(centerBonus,Math.round((1-Math.min(1,Math.abs(audioSec-mid)/half))*4));
          }
        }
        score+=shared*3+Math.round(recall*20)+centerBonus;
      }
    }
    if(score>bestScore||(score===bestScore&&Math.abs(offset)<Math.abs(bestOffset))){
      bestScore=score;
      bestOffset=offset;
    }
  }
  return {offsetSec:bestOffset,score:Math.max(0,bestScore)};
}

function expectedNicknamesForReply(replyRecord,spokenText){
  const names=[];
  const seen=new Set();
  for(const item of replyRecord?.to??[]){
    const raw=String(item?.name??'').trim();
    if(!raw)continue;
    const say=nameInfo(raw).say;
    if(!say||say==='这位海友'||[...say].length<2)continue;
    if(!spokenText.includes(say))continue;
    if(seen.has(say))continue;
    seen.add(say);
    names.push(say);
  }
  return names;
}

function nicknameHeardInWindow(sayName,windowText){
  const normName=normalizeAtoms(sayName).join('');
  const normWin=normalizeAtoms(windowText).join('');
  if(!normName||!normWin)return false;
  if(normWin.includes(normName))return true;
  if([...normName].length>=3){
    for(let i=0;i+2<=[...normName].length;i++){
      const sub=[...normName].slice(i,i+2).join('');
      if(normWin.includes(sub))return true;
    }
  }
  return false;
}

export function alignRepliesWithTranscript(records,segments,{streamOffsetSec='auto',windowBeforeSec=6,windowAfterSec=16}={}){
  const list=Array.isArray(records)?records:[];
  const segs=(Array.isArray(segments)?segments:[]).map((seg,idx)=>{
    const startSec=Number(seg?.startSec??0);
    const durSec=Number.isFinite(seg?.durationSec)?Number(seg.durationSec):Math.max(0,(Number(seg?.durationMs)||0)/1000);
    const endSec=Number.isFinite(seg?.endSec)?Number(seg.endSec):Number((startSec+durSec).toFixed(3));
    const text=sanitizeTranscriptText(seg?.text??'');
    const hazards=Array.from(new Set([...(Array.isArray(seg?.hazards)?seg.hazards:[]),...auditSpokenHazards(text)]));
    return {index:seg?.index??idx,startSec,endSec,durationSec:Number(Math.max(0,endSec-startSec).toFixed(3)),text,hazards};
  });

  const anchor=sessionAnchorMs(list);
  const times=list.map(r=>Date.parse(r?.t)).filter(Number.isFinite);
  const endMs=times.length?Math.max(...times):anchor;
  const stages=stageIntervals(list,endMs);

  const offsetMeta=streamOffsetSec==='auto'
    ?{...estimateStreamOffsetSec(list,segs),mode:'auto'}
    :{offsetSec:Number(streamOffsetSec)||0,score:null,mode:'manual'};

  const playedAt=new Map();
  for(const r of list)if(r?.kind==='played'&&r.speech&&!playedAt.has(r.speech))playedAt.set(r.speech,r.t);
  const knowsPlayed=playedAt.size>0;

  const rows=[];
  for(const r of list){
    if(r?.kind!=='reply')continue;
    const spokenText=sanitizeTranscriptText([r.text,r.aside].filter(Boolean).join(' '),{maxLen:500});
    const playedIso=playedAt.get(r.speech)??null;
    const played=knowsPlayed?Boolean(playedIso):true;
    const eventMs=Date.parse(playedIso??r.t);
    const logElapsedSec=anchor!==null&&Number.isFinite(eventMs)?Number(((eventMs-anchor)/1000).toFixed(2)):0;
    const audioSec=Number((logElapsedSec+offsetMeta.offsetSec).toFixed(2));
    const duringMusicOrDance=Number.isFinite(eventMs)&&stages.some(st=>(st.stage==='song'||st.stage==='dance')&&eventMs>=st.from&&eventMs<st.to);

    if(!played){
      rows.push({
        t:r.t,
        speech:r.speech||'',
        audioSec:null,
        status:'unplayed',
        charRecall:null,
        sharedRun:0,
        duringMusicOrDance,
        expectedText:spokenText,
        heardText:'',
        expectedNicknames:expectedNicknamesForReply(r,spokenText),
        missingNicknames:[]
      });
      continue;
    }

    const heardText=collectWindowText(segs,audioSec-windowBeforeSec,audioSec+windowAfterSec);
    const charRecall=multisetRecall(spokenText,heardText);
    const sharedRun=longestShared(spokenText,heardText);
    const expectedNicknames=expectedNicknamesForReply(r,spokenText);
    const atomLen=normalizeAtoms(spokenText).length;
    let status='missing_audio';
    if(charRecall>=0.65||(atomLen<=8&&charRecall>=0.5&&sharedRun>=4))status='verified';
    else if(charRecall>=0.25||sharedRun>=3)status='partial';
    else if(duringMusicOrDance)status='music_masked';

    const missingNicknames=(status==='verified'||status==='partial')
      ?expectedNicknames.filter(name=>!nicknameHeardInWindow(name,heardText))
      :[];

    rows.push({
      t:playedIso??r.t,
      speech:r.speech||'',
      audioSec,
      status,
      charRecall,
      sharedRun,
      duringMusicOrDance,
      expectedText:spokenText,
      heardText:heardText.slice(0,240),
      expectedNicknames,
      missingNicknames
    });
  }

  const spokenRows=rows.filter(r=>r.status!=='unplayed');
  const auditableRows=spokenRows.filter(r=>r.status!=='music_masked');
  const verifiedCount=auditableRows.filter(r=>r.status==='verified').length;
  const partialCount=auditableRows.filter(r=>r.status==='partial').length;
  const missingAudioCount=auditableRows.filter(r=>r.status==='missing_audio').length;
  const musicMaskedCount=spokenRows.filter(r=>r.status==='music_masked').length;
  const unplayedCount=rows.filter(r=>r.status==='unplayed').length;
  const nicknameIssueCount=rows.filter(r=>r.missingNicknames.length>0).length;
  const recalls=auditableRows.map(r=>r.charRecall).filter(Number.isFinite);
  const avgCharRecall=recalls.length?Number((recalls.reduce((a,b)=>a+b,0)/recalls.length).toFixed(3)):null;
  const verifiedRate=auditableRows.length?Number(((verifiedCount/auditableRows.length)*100).toFixed(1)):null;

  const totalAudioSeconds=segs.reduce((sum,s)=>sum+(Number.isFinite(s.durationSec)?s.durationSec:0),0);
  const estimatedCostRmb=Number(((totalAudioSeconds/3600)*ASR_PRICE_PER_HOUR_RMB).toFixed(4));
  const segmentHazards=segs.filter(s=>s.hazards.length>0).map(s=>({
    index:s.index,
    startSec:s.startSec,
    endSec:s.endSec,
    hazards:s.hazards,
    excerpt:s.text.slice(0,120)
  }));

  return {
    offsetSec:offsetMeta.offsetSec,
    offsetMode:offsetMeta.mode,
    summary:{
      totalReplies:rows.length,
      spokenReplies:spokenRows.length,
      auditableReplies:auditableRows.length,
      verifiedCount,
      partialCount,
      missingAudioCount,
      musicMaskedCount,
      unplayedCount,
      nicknameIssueCount,
      hazardSegmentCount:segmentHazards.length,
      verifiedRate,
      avgCharRecall,
      totalAudioSeconds:Number(totalAudioSeconds.toFixed(1)),
      estimatedCostRmb
    },
    segmentHazards,
    rows,
    segments:segs
  };
}

function formatSecClock(sec){
  if(!Number.isFinite(sec))return '—';
  const sign=sec<0?'-':'';
  const abs=Math.max(0,Math.round(Math.abs(sec)));
  const h=Math.floor(abs/3600),m=Math.floor((abs%3600)/60),s=abs%60;
  const pad=n=>String(n).padStart(2,'0');
  return h>0?`${sign}${h}:${pad(m)}:${pad(s)}`:`${sign}${pad(m)}:${pad(s)}`;
}

export function formatAsrAuditMarkdown({logName='未指定日志',audioName='未指定音频',alignment}={}){
  const result=alignment||{summary:{},rows:[],segmentHazards:[],segments:[]};
  const s=result.summary||{};
  const recallPct=s.avgCharRecall===null||s.avgCharRecall===undefined?'—':`${(s.avgCharRecall*100).toFixed(1)}%`;
  const lines=[
    `# 下播语音识别（ASR）播报核验报告：${logName}`,
    '',
    `- **核验音频**：\`${audioName}\`（转写总时长 ${s.totalAudioSeconds??0} 秒，按 0.39 元/小时折算约 **¥${(s.estimatedCostRmb??0).toFixed(3)}**）`,
    `- **时间轴对齐偏移**：\`${result.offsetSec>=0?'+':''}${result.offsetSec??0}s\`（模式：\`${result.offsetMode||'auto'}\`）`,
    `- **播报完整核验率**：**${s.verifiedRate===null||s.verifiedRate===undefined?'—':`${s.verifiedRate}%`}**（完整命中 ${s.verifiedCount??0} / 可核验播报 ${s.auditableReplies??0}，平均字面召回 ${recallPct}）`,
    `- **异常分项**：疑似吞字/截断 **${s.partialCount??0}** 条 · 有记录无声音 **${s.missingAudioCount??0}** 条 · 昵称漏念/误读 **${s.nicknameIssueCount??0}** 条 · 队列未播出 **${s.unplayedCount??0}** 条 · 违禁/外泄片段 **${s.hazardSegmentCount??0}** 段`,
    ''
  ];

  if(result.segmentHazards?.length){
    lines.push('## 一、播出音频红线告警（优先排查）','','| 片段 | 录音时间窗 | 命中规则 | 转写摘录 |','|---|---|---|---|');
    for(const h of result.segmentHazards){
      lines.push(`| #${h.index} | ${formatSecClock(h.startSec)}–${formatSecClock(h.endSec)} | \`${h.hazards.join(', ')}\` | ${h.excerpt.replace(/\|/g,'｜')} |`);
    }
    lines.push('');
  }

  const flagged=(result.rows||[]).filter(r=>r.status==='partial'||r.status==='missing_audio'||r.missingNicknames?.length);
  lines.push('## 二、台词与实播差异明细（吞字 / 静音 / 昵称误读）','');
  if(!flagged.length){
    lines.push('本场所有已记录播报均与推流音频一致，未检出吞字、静音或昵称漏念。','');
  }else{
    lines.push('| 录音位置 | 状态 | 字面召回 | 漏念昵称 | 台账预期播报 | 实播转写窗口 |','|---|---|---|---|---|---|');
    for(const row of flagged.slice(0,50)){
      const label=row.status==='missing_audio'?'有记录无声音':row.status==='partial'?'疑似吞字/截断':'昵称漏念/误读';
      const recall=row.charRecall===null?'—':`${Math.round(row.charRecall*100)}%`;
      const nick=row.missingNicknames?.length?row.missingNicknames.join('、'):'—';
      const exp=row.expectedText.slice(0,48).replace(/\|/g,'｜');
      const heard=(row.heardText||'（窗口内无匹配人声）').slice(0,48).replace(/\|/g,'｜');
      lines.push(`| ${formatSecClock(row.audioSec)} | ${label} | ${recall} | ${nick} | ${exp} | ${heard} |`);
    }
    lines.push('');
  }

  lines.push('## 三、分段转写摘要','','| 段号 | 时间窗 | 字数 | 转写内容（前 80 字） |','|---|---|---|---|');
  for(const seg of (result.segments||[]).slice(0,80)){
    const preview=(seg.text||'（静音或伴奏）').slice(0,80).replace(/\|/g,'｜');
    lines.push(`| #${seg.index} | ${formatSecClock(seg.startSec)}–${formatSecClock(seg.endSec)} | ${[...(seg.text||'')].length} | ${preview} |`);
  }
  lines.push('');
  return lines.join('\n');
}

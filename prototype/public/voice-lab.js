import {createMouthController} from './viseme-sampler.js';
import {VOICE_CATALOG,getVoice,VOICE_CHOICE_KEY} from './voice-catalog.js';

const $=id=>document.getElementById(id),controller=createMouthController();
const DEFAULT_TEXT='本鲸决定早点下班。房租说，不行。……让本鲸算算，忙了一天，刚好买碗泡面。夸我可爱可以，工作量不许翻倍。';
const audios=[],liveCards=[],allCards=[],sources=new WeakMap();
let active=null,cues=[],context=null,analyser=null,data=null;
let previous=performance.now(),disposed=false,attachmentRevision=0,healthRevision=0;
let configured=false,deepseekConfigured=false,legacyVoiceService=false,pending=null;
const saved=()=>{try{return JSON.parse(localStorage.getItem(VOICE_CHOICE_KEY)||'null')}catch{return null}};
const scriptText=()=>$('script').value.trim();
const providerLabel=provider=>provider==='doubao'?'豆包':provider==='deepseek'?'DeepSeek':provider==='edge-neural'?'Edge':'未知服务';
const voiceAvailable=voice=>voice.provider==='doubao'?configured:voice.provider==='deepseek'?deepseekConfigured:true;
if(!$('script').value)$('script').value=DEFAULT_TEXT;

function selections(){
  const choice=saved();
  for(const {card,sample} of allCards)card.classList.toggle('selected',!!choice&&choice.id===sample.id&&choice.voice===sample.voice&&choice.profile===sample.profile);
}
function choose(sample){
  if(disposed)return;
  try{
    localStorage.setItem(VOICE_CHOICE_KEY,JSON.stringify({voice:sample.voice,style:sample.style,profile:sample.profile,id:sample.id}));
    $('status').textContent=legacyVoiceService&&['ajing-talk-v2','ajing-natural-v3'].includes(sample.profile)
      ?'已保存「'+sample.label+'」；当前旧版语音服务仍会使用旧版柔化。此处的小样可正常试听。'
      :'已采用「'+sample.label+'」（'+providerLabel(sample.provider)+'）。直播间将使用这项声音选择。';
    selections();
  }catch{$('status').textContent='浏览器未允许保存，请在直播间选择音色。'}
}
function drawMouth(mouth){
  $('mouth').style.height=(2+mouth.open*28)+'px';
  $('mouth').style.width=(18-mouth.round*5+mouth.smile*4)+'px';
}
function closePreview(audio,message){
  if(active!==audio)return;
  attachmentRevision++;active=null;analyser=null;data=null;cues=[];
  drawMouth(controller.reset());$('mouth-status').textContent=message;
}
async function attach(audio,sample){
  if(disposed){audio.pause();return;}
  const revision=++attachmentRevision;
  active=audio;cues=[];analyser=null;data=null;drawMouth(controller.reset());
  for(const other of audios)if(other!==audio)other.pause();
  context??=new AudioContext();await context.resume();
  if(disposed||revision!==attachmentRevision||active!==audio||audio.paused||audio.ended)return;
  if(!sources.has(audio)){
    const source=context.createMediaElementSource(audio),meter=context.createAnalyser();
    meter.fftSize=1024;source.connect(meter);meter.connect(context.destination);sources.set(audio,meter);
  }
  analyser=sources.get(audio);data=new Uint8Array(analyser.fftSize);cues=sample.mouthCues||[];
  $('mouth-status').textContent='跟随真实音频 · 连续开合、柔和收口';
}
function wireAudio(audio,getSample){
  audios.push(audio);
  audio.addEventListener('play',()=>attach(audio,getSample()).catch(()=>{
    if(active!==audio)return;
    closePreview(audio,'嘴型预览暂不可用。');$('status').textContent='嘴型预览暂不可用，音频仍可试听。';
  }));
  audio.addEventListener('pause',()=>closePreview(audio,audio.ended?'试听完成 · 已闭口':'已暂停 · 嘴型已复位'));
  audio.addEventListener('ended',()=>closePreview(audio,'试听完成 · 已闭口'));
  audio.addEventListener('emptied',()=>closePreview(audio,'音频已停止 · 嘴型已复位'));
  audio.addEventListener('error',()=>closePreview(audio,'音频未能播放 · 嘴型已复位'));
  audio.addEventListener('seeking',()=>{if(active===audio)drawMouth(controller.reset());});
}
function element(tag,className,text){
  const node=document.createElement(tag);if(className)node.className=className;if(text)node.textContent=text;return node;
}
function refreshCards(){
  if(disposed)return;
  const text=scriptText(),valid=text.length>0&&text.length<=250;
  $('script-count').textContent=text.length+' / 250 字';
  for(const item of liveCards){
    const available=voiceAvailable(item.voice);
    const current=!!item.result&&item.text===text;
    item.generate.disabled=!!pending||!available||!valid;
    item.generate.textContent=pending?.item===item?'正在生成…':current?'重新生成试听':'生成试听';
    item.adopt.disabled=!available||!current;
    item.card.dataset.state=pending?.item===item?'generating':item.result?current?'ready':'stale':'empty';
    item.tag.textContent=providerLabel(item.voice.provider)+(item.result?' · 已生成小样':available?' · 待试听验证':' · 待连接');
    item.status.textContent=pending?.item===item?'正在生成本次台词，完成后可试听。':item.error||(!available?(item.voice.provider==='deepseek'?'尚未连接 DeepSeek，请先填写 API Key。':'尚未连接豆包，请先完成本机语音设置。'):item.result?current?'当前稿 · 可试听并采用':'旧稿 · 可继续试听，重新生成后才能采用':'点击生成，听过后再决定。');
    if(item.result&&!current&&!item.status.textContent.includes('旧稿'))item.status.textContent+=' 当前音频为旧稿，重新生成后才能采用。';
  }
}
async function generate(item){
  const text=scriptText();
  if(disposed||pending||!text||text.length>250||!voiceAvailable(item.voice))return;
  const request={item,text,controller:new AbortController()};pending=request;item.error='';refreshCards();
  try{
    const response=await fetch('/api/tts',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({text,voice:item.voice.id,profile:item.voice.profile,pitch:0,rate:0,voiceStyle:'gentle'}),
      signal:AbortSignal.any([request.controller.signal,AbortSignal.timeout(40000)])});
    const result=await response.json();
    if(disposed||pending!==request||request.controller.signal.aborted)return;
    if(!result||typeof result!=='object'||Array.isArray(result))throw Error('试听服务返回了无效结果，请重试。');
    if(!response.ok)throw Error(typeof result.error==='string'?result.error.slice(0,180):'这一音色暂未生成成功，请稍后再试。');
    if(result.provider!==item.voice.provider||result.voice!==item.voice.id||result.profile!==item.voice.profile||result.pitch!==0||!/^\/audio\/[a-f\d]{64}\.(?:mp3|wav)$/iu.test(result.url||''))throw Error('返回的服务或音色与选择不一致，本次结果未采用。');
    item.audio.pause();
    item.result={...result,id:item.voice.id,label:item.voice.label,style:'gentle'};item.text=text;
    item.audio.src=result.url;item.audio.hidden=false;item.transcript.hidden=false;item.transcriptText.textContent=text;
    $('status').textContent='「'+item.voice.label+'」已生成（'+providerLabel(result.provider)+'），请点击播放器试听。';
  }catch(error){
    if(!disposed&&pending===request)item.error=error.name==='AbortError'||error.name==='TimeoutError'?'生成等待超时，请稍后再试。':error.message||'试听未能生成，请重试。';
  }finally{if(pending===request){pending=null;refreshCards();}}
}
function makeLiveCard(voice){
  const card=element('section','voice');card.dataset.voice=voice.id;card.dataset.sample=voice.id;
  const tag=element('small','tag'),heading=element('h2','',voice.label),description=element('p','description',voice.description);
  const status=element('p','sample-status');status.setAttribute('role','status');
  const audio=element('audio');audio.controls=true;audio.preload='none';audio.hidden=true;audio.setAttribute('aria-label',voice.label+'同稿试听');
  const transcript=element('details','sample-transcript');transcript.hidden=true;
  const transcriptText=element('p');transcript.append(element('summary','','本次试听台词'),transcriptText);
  const actions=element('div','voice-actions'),generateButton=element('button','primary','生成试听'),adopt=element('button','','采用');
  generateButton.type=adopt.type='button';generateButton.dataset.action='generate';adopt.dataset.action='adopt';
  const item={voice,card,tag,status,audio,transcript,transcriptText,generate:generateButton,adopt,result:null,text:'',error:''};
  generateButton.addEventListener('click',()=>generate(item));
  adopt.addEventListener('click',()=>{if(item.result&&item.text===scriptText()&&voiceAvailable(voice))choose(item.result);});
  wireAudio(audio,()=>item.result||{});actions.append(generateButton,adopt);card.append(tag,heading,description,status,audio,transcript,actions);
  $('voices').append(card);liveCards.push(item);allCards.push({card,sample:{id:voice.id,voice:voice.id,profile:voice.profile}});
}
function makeStoredCard(sample,container){
  const voice=getVoice(sample.voice);
  if(!voice||voice.provider!=='edge-neural'||sample.provider!==voice.provider||sample.pitch!==0||!['clean','ajing-soft-v1','ajing-talk-v2','ajing-natural-v3'].includes(sample.profile)||!/^\/voices\/[a-z\d._-]+\.(?:mp3|wav|ogg)$/iu.test(sample.url||''))return false;
  const card=element('section','voice');card.dataset.sample=sample.id;
  const tag=element('small','tag',providerLabel(sample.provider)+(sample.comparisonOnly?' · 旧版对照，仅试听':' · 已有小样，固定原稿'));
  const audio=element('audio');audio.controls=true;audio.preload='none';audio.src=sample.url;audio.setAttribute('aria-label',sample.label+'已有小样');
  wireAudio(audio,()=>sample);
  const adopt=element('button','',sample.comparisonOnly?'旧版对照，仅试听':'采用这个方向');adopt.type='button';adopt.disabled=sample.comparisonOnly===true;
  adopt.addEventListener('click',()=>{if(!sample.comparisonOnly)choose(sample);});
  card.append(tag,element('h2','',sample.label),element('p','',sample.description||'之前生成的声线候选。'),audio,adopt);
  container.append(card);allCards.push({card,sample});return true;
}
async function loadStoredSamples(){
  const responses=await Promise.allSettled(['/voices/samples-v17.json','/voices/samples-v12.json'].map(async url=>{const response=await fetch(url);if(!response.ok)return null;return response.json();}));
  if(disposed)return;
  const groups=new Map();let count=0;
  for(const response of responses){
    const payload=response.status==='fulfilled'?response.value:null;
    if(!payload||typeof payload.text!=='string'||!Array.isArray(payload.samples))continue;
    let group=groups.get(payload.text);
    if(!group){
      const section=element('section','recording-set');section.append(element('p','old-script',payload.text));group=element('div','grid');section.append(group);$('samples').append(section);groups.set(payload.text,group);
    }
    for(const sample of payload.samples)if(makeStoredCard(sample,group))count++;
  }
  $('recordings-status').textContent=count?count+' 段已有小样 · 播放不会发起新的合成。':'已有小样暂未载入，同稿音色目录仍可使用。';
  selections();
}
async function refreshHealth(){
  const revision=++healthRevision;$('refresh-voices').disabled=true;
  try{
    const response=await fetch('/api/health',{signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error();const health=await response.json();
    if(disposed||revision!==healthRevision)return;
    configured=health.tts?.doubao?.configured===true;deepseekConfigured=health.tts?.deepseekReady===true||health.configured===true;legacyVoiceService=health.tts?.profile==='ajing-soft-v1';
    $('service-status').textContent=configured?'豆包凭据已配置。目录中的每个音色仍需成功试听，确认账户授权和实际声音。':'豆包尚未连接。可以先听下方官方示例和已有 Edge 小样，开通后再生成同稿试听。';
    if(legacyVoiceService)$('service-status').textContent+=' 当前连接旧版语音服务；新版方向的小样不代表直播间已切换处理版本。';
  }catch{
    if(disposed||revision!==healthRevision)return;
    configured=false;deepseekConfigured=false;$('service-status').textContent='暂时无法检查本机语音服务。已有小样仍可试听，请稍后重新检查连接。';
  }finally{if(!disposed&&revision===healthRevision){$('refresh-voices').disabled=false;refreshCards();}}
}
function wireOfficial(audio){
  audios.push(audio);
  audio.addEventListener('play',()=>{
    if(disposed){audio.pause();return;}
    for(const other of audios)if(other!==audio)other.pause();
    attachmentRevision++;active=null;analyser=null;data=null;cues=[];drawMouth(controller.reset());
    $('mouth-status').textContent='官方示例试听中 · 文案不同，仅作音质参考';
  });
  audio.addEventListener('pause',()=>{if(!active&&!disposed)$('mouth-status').textContent=audio.ended?'官方示例试听完成':'官方示例已暂停';});
  audio.addEventListener('ended',()=>{if(!active&&!disposed)$('mouth-status').textContent='官方示例试听完成';});
  audio.addEventListener('error',()=>{$('status').textContent='官方示例暂未加载，可打开官方说明页试听。';});
}
for(const voice of [...VOICE_CATALOG.filter(voice=>voice.provider==='doubao'),...VOICE_CATALOG.filter(voice=>voice.provider!=='doubao')])makeLiveCard(voice);
for(const id of ['official-female','official-friends'])wireOfficial($(id));
$('script').addEventListener('input',()=>{for(const item of liveCards)item.error='';refreshCards();});
$('reset-script').addEventListener('click',()=>{$('script').value=DEFAULT_TEXT;for(const item of liveCards)item.error='';refreshCards();});
$('refresh-voices').addEventListener('click',refreshHealth);
window.addEventListener('storage',event=>{if(event.key===VOICE_CHOICE_KEY)selections();});
refreshCards();selections();

function frame(now){
  if(disposed)return;
  const dt=Math.min(.1,(now-previous)/1000);previous=now;let level=0;
  const playing=!!active&&!active.paused&&!active.ended;
  if(playing&&analyser){analyser.getByteTimeDomainData(data);let sum=0;for(const value of data)sum+=((value-128)/128)**2;level=Math.min(1,Math.max(0,Math.sqrt(sum/data.length)-.007)*9);}
  drawMouth(controller.sample(cues,active?.currentTime||0,level,dt,playing));requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('beforeunload',()=>{
  disposed=true;attachmentRevision++;healthRevision++;pending?.controller.abort();
  for(const audio of audios)audio.pause();drawMouth(controller.reset());context?.close();
});
await Promise.allSettled([refreshHealth(),loadStoredSamples()]);

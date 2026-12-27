import {createScene} from './scene-v03.js';
import {InteractionQueue} from './interaction-queue.js';
import {createSpeechPlayer} from './speech-player.js';
import {SessionLedger} from './session-ledger.js';
const $=id=>document.getElementById(id);
const sessionId=(()=>{try{let id=sessionStorage.getItem('xingxi-session');if(!/^[a-f\d-]{36}$/.test(id||'')){id=crypto.randomUUID();sessionStorage.setItem('xingxi-session',id);}return id;}catch{return crypto.randomUUID();}})();
const pageId=crypto.randomUUID().slice(0,8);
const queue=new InteractionQueue(),ledger=new SessionLedger(),speechCache=new Map();
const state={running:false,busy:false,audition:false,suspendRequested:false,epoch:0,serial:0,stage:'idle',nextBatch:0,mode:'chat',model:false,controllers:new Set(),timers:new Set(),waiters:new Set(),error:null,received:0,replies:0,covered:0,expired:0};
const moods={neutral:'自在待机',happy:'偷偷得意',shy:'才没有害羞',thinking:'让本鲸想想',tired:'困困模式',warm:'认真听着呢',surprised:'等一下等一下'};
const sources={deepseek:'DeepSeek 回复',demo:'预设演示','local-fact':'本地事实 / 计算','local-boundary':'边界回应'};
let scene;try{scene=createScene($('scene'));}catch(error){$('scene-error').classList.remove('hidden');console.error(error);}
const audio=$('audio');let audioCtx,analyser,samples,toastTimer,moodTimer,closeCamera=false;
let words=[],mouthCues=[],spokenText='',selectedWord='',envelope=0,lastFrame=performance.now(),lastAccent=0;
const aborted=()=>Object.assign(new Error('操作已停止'),{name:'AbortError',code:'ABORTED'});
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),5000);}
function mood(value){scene?.setMood(value);$('mood-label').textContent=moods[value]||moods.neutral;}
function stage(value,label){state.stage=value;$('pipeline-state').textContent=label;document.querySelectorAll('[data-step]').forEach(el=>el.classList.toggle('active',el.dataset.step===value));}
function metrics(){
 $('received').textContent=state.received;$('groups').textContent=state.replies;$('covered').textContent=state.covered;$('pending-count').textContent=queue.size;
 const summary=ledger.summary();$('expired-count').textContent=state.expired;$('p95').textContent=summary.p95===null?'—':(summary.p95/1000).toFixed(1)+'s';
 $('token-count').textContent=summary.returnedTokens.toLocaleString();$('record-count').textContent=ledger.events.length+(ledger.omitted?'（已滚动截取）':'');
}
function schedule(fn,delay){const id=setTimeout(()=>{state.timers.delete(id);fn();},delay);state.timers.add(id);return id;}
function addFeed({id,user,text,type='incoming',badge='待聚合'}){
 const feed=$('feed');feed.querySelector('.empty-state')?.remove();const el=document.createElement('div');el.className='message '+type;el.dataset.id=id;
 const avatar=document.createElement('span');avatar.className='avatar';avatar.textContent=type==='reply'?'鲸':user.slice(0,1);
 const content=document.createElement('div');content.className='content';const meta=document.createElement('div');meta.className='meta';
 const name=document.createElement('span');name.textContent=user;const badgeEl=document.createElement('span');badgeEl.className='badge';badgeEl.textContent=badge;
 const body=document.createElement('div');body.className='body';body.textContent=text;meta.append(name,badgeEl);content.append(meta,body);el.append(avatar,content);feed.append(el);
 while(feed.children.length>120)feed.firstElementChild.remove();feed.scrollTop=feed.scrollHeight;
}
function tag(id,text,className='selected'){const el=[...$('feed').children].find(item=>item.dataset.id===id);if(el){el.querySelector('.badge').textContent=text;el.classList.remove('expired','selected');el.classList.add(className);}}
function expired(events){for(const event of events){tag(event.id,'已过期','expired');ledger.record('expired',event);state.expired++;}}
function receive(text,user='我',origin='user'){
 text=text.trim().slice(0,200);if(!text)return false;
 const event={id:sessionId+'-'+pageId+'-'+(++state.serial),user,text,origin,receivedAt:Date.now()},result=queue.enqueue(event);expired(result.expired);
 if(!result.accepted){ledger.record('rejected',{...event,code:result.reason});metrics();toast(result.reason==='capacity'?'信箱满了，阿鲸先处理眼前这些。':'这封信暂时未进入信箱。');return false;}
 state.received++;ledger.record('received',event);addFeed({...event,type:user==='我'?'mine':'incoming'});metrics();return true;
}
async function request(path,body,epoch=state.epoch){
 const controller=new AbortController(),playbackBound=path==='/api/reply'||path==='/api/tts';if(playbackBound)state.controllers.add(controller);let timedOut=false;const timeout=setTimeout(()=>{timedOut=true;controller.abort();},40000);
 try{
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});const result=await response.json();
  if(playbackBound&&epoch!==state.epoch)throw aborted();
  if(!response.ok){const error=Error(result.error||result.message||'服务暂时不可用');Object.assign(error,{code:result.code,status:response.status,retryable:result.retryable});throw error;}return result;
 }catch(error){if(timedOut)throw Object.assign(Error('请求超时，请检查网络后重试。'),{code:'REQUEST_TIMEOUT',retryable:true});throw error;}
 finally{state.controllers.delete(controller);clearTimeout(timeout);}
}
async function unlockAudio(){
 if(!audioCtx){audioCtx=new(window.AudioContext||window.webkitAudioContext)();analyser=audioCtx.createAnalyser();analyser.fftSize=512;const source=audioCtx.createMediaElementSource(audio);source.connect(analyser);analyser.connect(audioCtx.destination);samples=new Uint8Array(analyser.fftSize);}
 if(audioCtx.state!=='running')await audioCtx.resume();
}
function waitRunning(epoch,standalone=false){
 if(epoch!==state.epoch)return Promise.reject(aborted());if((state.running||standalone)&&!state.suspendRequested)return Promise.resolve();
 return new Promise((resolve,reject)=>state.waiters.add({resolve,reject,epoch}));
}
function settleWaiters(stopped=false){for(const waiter of state.waiters){if(stopped||waiter.epoch!==state.epoch)waiter.reject(aborted());else waiter.resolve();}state.waiters.clear();}
function updateCaption(time){
 const word=words.find(item=>time>=item.start&&time<item.start+item.duration);if(!word||String(word.start)===selectedWord)return;selectedWord=String(word.start);
 const index=spokenText.indexOf(word.text,word.charIndex);if(index<0)return;const mark=document.createElement('mark');mark.textContent=word.text;
 $('subtitle').replaceChildren(document.createTextNode(spokenText.slice(0,index)),mark,document.createTextNode(spokenText.slice(index+word.text.length)));
}
const player=createSpeechPlayer(audio,{onState(snapshot){
 if(snapshot.state==='paused'){state.running=false;state.suspendRequested=true;queue.pause();$('start').textContent='▶ 继续对话';$('waveform').classList.remove('active');scene?.setSpeaking(false);stage('idle','已暂停 · 继续后原位续播');}
 if(snapshot.state==='playing'){stage('play','阿鲸正在回应');scene?.setSpeaking(true);$('waveform').classList.add('active');}
}});
function animateSpeech(now){
 const dt=Math.min(.1,(now-lastFrame)/1000);lastFrame=now;let target=0,cue;
 if(analyser&&state.stage==='play'&&!audio.paused){analyser.getByteTimeDomainData(samples);const rms=Math.sqrt(samples.reduce((sum,x)=>sum+((x-128)/128)**2,0)/samples.length);target=Math.min(1,Math.max(0,rms-.006)*5.5);cue=mouthCues.find(item=>audio.currentTime>=item.start&&audio.currentTime<item.end);updateCaption(audio.currentTime);}
 const previous=envelope;envelope+=(target-envelope)*(1-Math.exp(-dt/(target>envelope?.035:.075)));if(target-previous>.13&&now-lastAccent>650)lastAccent=now;
 let open=0;if(cue){const phase=(audio.currentTime-cue.start)/(cue.end-cue.start);open=envelope*(cue.strength??1)*Math.max(0,Math.min(1,phase/.12)*Math.min(1,(1-phase)/.16));}
 scene?.setSpeechFrame({open,round:cue?.shape==='round'?.85:.12,smile:cue?.shape==='wide'?.7:.2,energy:envelope,emphasis:state.stage==='play'?Math.max(0,1-(now-lastAccent)/380)*.3:0});
 requestAnimationFrame(animateSpeech);
}requestAnimationFrame(animateSpeech);
function resetSpeech(){scene?.setSpeaking(false);scene?.setMouth(0);words=[];mouthCues=[];envelope=0;$('waveform').classList.remove('active');if(spokenText)$('subtitle').textContent=spokenText;}
async function speak(reply,{who='阿鲸',epoch=state.epoch,selectedAt=performance.now(),earliestAt=Date.now(),audition=false}={}){
 const {text,emotion='warm',gesture='nod',voiceStyle='gentle',source='demo'}=reply;
 await waitRunning(epoch,audition);if(epoch!==state.epoch)throw aborted();
 mood(emotion);stage('tts','正在准备声音');$('speech-status').textContent='信已拆开，正在准备声音…';$('reply-who').textContent=who;$('subtitle').textContent=text;
 const voice=$('voice').value,style=$('voice-style').value==='auto'?voiceStyle:$('voice-style').value;
 const key=JSON.stringify([reply.speechId||text,voice,style]);let tts=speechCache.get(key);const ttsStart=performance.now();const reused=!!tts;
 if(!tts){tts=await request('/api/tts',{text,voice,voiceStyle:style},epoch);speechCache.set(key,tts);while(speechCache.size>12)speechCache.delete(speechCache.keys().next().value);}
 const timing={ttsMs:performance.now()-ttsStart};ledger.record('audio',{speechId:reply.speechId,voice,style,cached:reused||!!tts.cached,characters:text.length,ttsMs:timing.ttsMs});
 await waitRunning(epoch,audition);if(epoch!==state.epoch)throw aborted();
 spokenText=tts.spokenText||text;words=(tts.words||[]).map(word=>({...word}));mouthCues=tts.mouthCues||[];selectedWord='';let cursor=0;
 for(const word of words){word.charIndex=cursor;const index=spokenText.indexOf(word.text,cursor);if(index>=0)cursor=index+word.text.length;}
 $('subtitle').textContent=spokenText;$('tts-mode').textContent='Edge · 自然韵律';let playStarted;
 try{
  await player.play({url:tts.url,onStart(){
   if(epoch!==state.epoch)return;playStarted=performance.now();timing.firstSoundMs=playStarted-selectedAt;timing.totalWaitMs=Date.now()-earliestAt;
   scene?.gesture(gesture);$('speech-status').textContent=(sources[source]||source)+' · 神经配音 · 词节奏口型';$('latency').textContent=(timing.firstSoundMs/1000).toFixed(1)+'s';
  }});
  timing.playMs=performance.now()-(playStarted||performance.now());return timing;
 }finally{if(epoch===state.epoch)resetSpeech();}
}
function showError(error){
 const message=error.code==='AUTOPLAY_BLOCKED'?'浏览器暂未允许播音。点「重试」即可再次播放，已生成的回答会保留。':error.message||'本次未完成，请重试。';
 state.error=message;state.running=false;queue.pause();$('start').textContent='↻ 继续 / 重试';$('error-message').textContent=message;$('interaction-error').classList.remove('hidden');
 stage('idle','已保留来信，等待重试');$('speech-status').textContent='本次未完成，来信仍在信箱里';ledger.record('error',{message,code:error.code||'UNKNOWN'});metrics();
}
function clearError(){state.error=null;$('interaction-error').classList.add('hidden');}
async function runBatch(){
 if(!state.running||state.busy)return;expired(queue.expire());metrics();const task=queue.begin();if(!task)return;
 state.busy=true;const epoch=state.epoch,selectedAt=performance.now();let reply=task.reply,selected=task.messages;
 try{
  if(task.kind==='reply'){
   stage('reply',state.mode==='demo'?'正在挑选演示来信':'阿鲸正在想怎么回答');mood('thinking');
   reply=await request('/api/reply',{sessionId,mode:state.mode,messages:task.messages},epoch);
   const accepted=queue.acceptReply(task.token,reply);if(!accepted.ok)throw Object.assign(Error('回复没有正确对应来信，原弹幕已保留。'),{code:'REPLY_MAPPING_ERROR'});
   selected=accepted.selected;ledger.record('reply',{speechId:reply.speechId,text:reply.text,source:reply.source,replyTo:reply.replyTo,usage:reply.usage,replyMs:performance.now()-selectedAt});
  }
  selected.forEach(message=>tag(message.id,selected.length>1?selected.length+' 条同题共答':'已入选'));
  const names=[...new Set(selected.map(item=>item.user))];const who=selected.length>1?'回复 '+names.slice(0,2).join('、')+' · 共 '+selected.length+' 封来信':'回复 '+selected[0].user;
  const timing=await speak(reply,{who,epoch,selectedAt,earliestAt:Math.min(...selected.map(event=>event.receivedAt))});if(epoch!==state.epoch)return;
  const delivered=queue.complete(task.token);if(!delivered.ok)throw Error('播放状态已变化，来信未记为完成。');
  state.replies++;state.covered+=delivered.consumed.length;delivered.consumed.forEach(message=>tag(message.id,'已回应'));
  addFeed({id:'r-'+(reply.speechId||state.serial),user:'阿鲸',text:reply.text,type:'reply',badge:sources[reply.source]||'回复'});
  ledger.record('played',{speechId:reply.speechId,text:reply.text,source:reply.source,covered:delivered.consumed.length,...timing});metrics();$('speech-status').textContent='听到了，也认真回你啦。';
  if(reply.speechId){try{const acknowledgement=await request('/api/played',{sessionId,speechId:reply.speechId},epoch);if(!acknowledgement.ok)toast('回复已播出，但等待太久，本轮未加入上下文。');}catch{if(epoch===state.epoch)toast('回复已播出，但本轮上下文未能同步。');}}
 }catch(error){
  if(epoch!==state.epoch)return;queue.fail(task.token);selected.forEach(event=>tag(event.id,reply?'待重试播音':'待重试回复'));showError(error);
  if(/NOT_CONFIGURED|AUTH|KEY/.test(error.code||'')||error.status===401)refreshConnection(false);mood('thinking');
 }finally{if(epoch===state.epoch){state.busy=false;state.nextBatch=performance.now()+1000;if(!state.error)stage(state.running?'batch':'idle',state.running?'等待下一封来信':'已暂停');schedule(()=>{if(!state.busy)mood('neutral');},2000);metrics();}}
}
const batchTimer=setInterval(()=>{
 if(!state.running||state.busy)return;expired(queue.expire());metrics();const left=Math.max(0,(state.nextBatch-performance.now())/1000);$('batch-time').textContent=left.toFixed(1)+'s';
 if(queue.size){stage('batch','聚合 '+queue.size+' 条来信');if(left<=0)runBatch();}
 else{state.nextBatch=performance.now()+3000;stage('idle','等待下一封来信');$('batch-time').textContent='3s';}
},180);
function stop({clear=false,dropDemo=false}={}){
 state.epoch++;state.controllers.forEach(controller=>controller.abort());state.controllers.clear();state.timers.forEach(clearTimeout);state.timers.clear();clearTimeout(moodTimer);
 queue.stop();settleWaiters(true);player.stop();resetSpeech();state.busy=false;state.running=false;state.audition=false;state.suspendRequested=false;$('audition').disabled=false;state.nextBatch=0;clearError();
 if(dropDemo){const ids=queue.snapshot().pending.filter(event=>event.origin==='demo').map(event=>event.id);queue.dismiss(ids).dismissed.forEach(event=>tag(event.id,'演示已结束','expired'));}
 if(clear){queue.clear();speechCache.clear();$('feed').replaceChildren();ledger.record('cleared');}
 else{queue.snapshot().pending.filter(event=>event.status==='held'||event.status==='preserved').forEach(event=>tag(event.id,'已保留 · 可继续'));ledger.record('stopped');}
 $('start').textContent=queue.size?'▶ 继续对话':'▶ 开始对话';stage('idle',clear?'信箱已清空':'已停止 · 本轮来信保留');$('speech-status').textContent='播音已停止';metrics();mood('neutral');
}
function pause(){
 state.running=false;state.suspendRequested=true;queue.pause();player.pause();$('start').textContent='▶ 继续对话';stage('idle','已暂停 · 来信保留');$('speech-status').textContent='暂停中，点继续即可接着聊';
 scene?.setSpeaking(false);$('waveform').classList.remove('active');ledger.record('paused');
}
async function start(){
 const epoch=state.epoch;await unlockAudio();if(epoch!==state.epoch)return false;
 clearError();state.suspendRequested=false;if(!state.audition){state.running=true;queue.resume();}state.nextBatch=performance.now()+1000;$('start').textContent=state.audition?'Ⅱ 暂停试听':'Ⅱ 暂停对话';
 stage('batch',state.audition?'继续试听':state.busy?'继续本轮来信':'等待来信');settleWaiters();ledger.record('resumed');player.resume().catch(()=>{});return true;
}
function setMode(value){state.mode=value;$('reply-mode').value=value;refreshConnection(state.model);}
function refreshConnection(connected){
 state.model=connected;$('connect-banner').classList.toggle('hidden',connected||state.mode==='demo');
 $('llm-mode').textContent=state.mode==='demo'?'预设语料 · 演示中':connected?'DeepSeek · 已验证':'DeepSeek · 等待接入';$('llm-mode').classList.toggle('connected',connected&&state.mode==='chat');
 $('hint').textContent=state.mode==='demo'?'当前为预设演示；手动写信会切换回自由对话。':connected?'自由对话已连接；暂停可以续播，停止后可重播本轮。':'先连接 DeepSeek，即可自由聊天；也可体验预设演示。';
}
async function health(){try{const response=await fetch('/api/health');if(!response.ok)throw Error();const data=await response.json();refreshConnection(!!data.connected);$('connection').textContent='本地服务在线';}catch{$('connection').textContent='本地服务未连接';refreshConnection(false);}}
function openSettings(){$('settings').showModal();$('config-status').textContent='密钥仅保存在本地进程内；连接时会发起一次小额验证请求。';}
['settings-open','settings-mobile','connect-now'].forEach(id=>$(id).addEventListener('click',openSettings));
const startSafely=()=>start().catch(()=>{toast('请再点一次开启声音。');return false;});
$('retry').addEventListener('click',startSafely);$('start').addEventListener('click',()=>state.running||(state.audition&&!state.suspendRequested)?pause():startSafely());$('stop').addEventListener('click',()=>stop());
$('skip').addEventListener('click',()=>{
 const snap=queue.snapshot(),ids=snap.active?.messages.map(event=>event.id)||snap.pending.filter(event=>event.status==='held'||event.status==='preserved').map(event=>event.id);
 if(!ids.length)return toast('没有待重试的本轮来信。');stop();queue.dismiss(ids).dismissed.forEach(event=>{tag(event.id,'已手动跳过','expired');ledger.record('skipped',event);});metrics();toast('本轮已跳过，其余来信仍在信箱。');
});
$('clear').addEventListener('click',async()=>{stop({clear:true});try{await request('/api/history/reset',{sessionId});toast('信箱和本页对话记忆已清空。');}catch{toast('信箱已清空，上下文清理未完成。');}});
$('reply-mode').addEventListener('change',event=>{stop({dropDemo:true});setMode(event.target.value);});
function send(text){if(state.mode==='demo'){stop({dropDemo:true});setMode('chat');toast('已切换自由对话。');}const accepted=receive(text);if(accepted&&!state.running)void startSafely();return accepted;}
$('message-form').addEventListener('submit',event=>{event.preventDefault();const text=$('message').value.trim();if(!text)return;if(send(text))$('message').value='';});
$('message').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();$('message-form').requestSubmit();}});
document.querySelectorAll('[data-prompt]').forEach(button=>button.addEventListener('click',()=>send(button.dataset.prompt)));
document.querySelectorAll('[data-mood]').forEach(button=>button.addEventListener('click',()=>{mood(button.dataset.mood);if(button.dataset.gesture)scene?.gesture(button.dataset.gesture);clearTimeout(moodTimer);moodTimer=setTimeout(()=>{if(!state.busy)mood('neutral');},5500);}));
$('camera-toggle').addEventListener('click',()=>{closeCamera=!closeCamera;scene?.setCamera(closeCamera?'close':'medium');});
$('projection').addEventListener('click',()=>{document.body.classList.toggle('projected');scene?.resize();});
document.addEventListener('keydown',event=>{if(event.key==='Escape'){document.body.classList.remove('projected');scene?.resize();}});
$('design-open').addEventListener('click',()=>$('design').showModal());
const burstRows=[['小圆','鲸鱼是鱼吗'],['海盐','鲸是鱼还是哺乳动物'],['柚子','鲸鱼是不是哺乳动物'],['小满','今天上班好累'],['泡泡','你叫什么名字'],['路过的猫','12乘以7等于多少'],['小岛','上班累死了'],['海风','阿鲸你好可爱']];
$('burst').addEventListener('click',async()=>{if(!state.running&&!await startSafely())return;burstRows.forEach(([user,text],index)=>schedule(()=>receive(text,user,'demo'),index*170));toast('注入 8 条模拟来信，回复使用当前选择的模式。');});
$('demo').addEventListener('click',async()=>{
 stop({clear:true});setMode('demo');if(!await startSafely())return;
 [['小岛','你好阿鲸，你叫什么名字'],['柚子','介绍一下你自己'],['泡泡','你是谁呀']].forEach(([user,text])=>receive(text,user,'demo'));
 schedule(()=>{receive('鲸鱼是鱼吗','海盐','demo');receive('鲸鱼是不是哺乳动物','小满','demo');},17000);
 schedule(()=>{receive('12乘以7等于多少','星星','demo');receive('12乘以7是多少','小圆','demo');},33000);
 schedule(()=>{receive('今天上班好累','晚风','demo');receive('工作好累啊','小岛','demo');},49000);
 toast('约一分钟预设演示，不调用 DeepSeek。手动写信将切回自由对话。');
});
$('gift').addEventListener('click',async()=>{scene?.gesture('blush');mood('shy');receive('送你一杯咖啡','咖啡来啦',state.mode==='demo'?'demo':'user');toast('模拟咖啡已送达，不产生真实消费。');if(!state.running)await startSafely();});
$('audition').addEventListener('click',async()=>{
 if(state.busy)return toast('本轮还没完成，可以先点停止播音再试听。');state.busy=true;state.audition=true;state.suspendRequested=false;const epoch=state.epoch;$('audition').disabled=true;$('start').textContent='Ⅱ 暂停试听';
 try{await unlockAudio();if(epoch!==state.epoch)return;await speak({text:'……来了啊。信放这儿。本鲸听着呢，今天不赶你。',emotion:'warm',gesture:'nod',voiceStyle:'gentle'},{who:'声音试听',epoch,audition:true});}
 catch(error){if(epoch===state.epoch)toast(error.message);}
 finally{if(epoch===state.epoch){$('audition').disabled=false;state.busy=false;state.audition=false;$('start').textContent=state.running?'Ⅱ 暂停对话':'▶ 开始对话';stage('idle','试听结束');mood('neutral');}}
});
$('save-config').addEventListener('click',async()=>{
 const key=$('api-key').value.trim();if(!key){$('config-status').textContent='请在这里填写 DeepSeek API Key。';return;}$('save-config').disabled=true;$('config-status').textContent='正在验证官方接口连接…';
 try{const result=await request('/api/config',{apiKey:key,model:$('model').value});$('api-key').value='';if(state.mode==='demo')stop({dropDemo:true});refreshConnection(!!result.connected);setMode('chat');$('config-status').textContent='连接验证成功。关闭窗口即可自由聊天。';toast('DeepSeek 已连接，阿鲸可以接新来信了。');}
 catch(error){$('config-status').textContent='连接未成功：'+error.message;}finally{$('save-config').disabled=false;}
});
$('clear-config').addEventListener('click',async()=>{try{await request('/api/config',{apiKey:''});$('api-key').value='';refreshConnection(false);$('config-status').textContent='密钥已从服务内存清除。';}catch(error){$('config-status').textContent=error.message;}});
$('export-session').addEventListener('click',()=>{
 const blob=new Blob([JSON.stringify(ledger.export(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='阿鲸-本场记录-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('已导出本页记录，不含模型密钥。');
});
let importing=false;
$('avatar-file').addEventListener('change',async event=>{
 const file=event.target.files[0];if(!file||importing)return;importing=true;$('avatar-file').disabled=true;$('avatar-reset').disabled=true;$('avatar-status').textContent='正在检查角色文件…';
 try{
  if(!scene)throw Error('三维场景尚未加载，请先刷新页面。');const result=await scene.loadAvatar(file,{onProgress:value=>{$('avatar-status').textContent='正在加载角色…';}});
  const labels={mouthOpen:'开口口型',mouthRound:'圆唇口型',mouthSmile:'微笑口型',blink:'双眼眨眼',expressions:'情绪表情',wave:'挥手动作',nod:'点头动作'};
  const missing=result.missingCapabilities;const detail=missing.length?'缺少：'+missing.map(key=>labels[key]||key).join('、')+'。相应表演会降级。':'眨眼、嘴型和动作通道已准备好。';
  const warnings=(result.warnings||[]).join(' ');$('avatar-status').textContent='已载入 '+file.name+'。'+detail+' '+warnings;$('scene-caption').textContent='✦ 本地角色 · '+file.name;ledger.record('model',{modelName:file.name});toast('角色已切换，可以试镜或发送来信。');
 }catch(error){$('avatar-status').textContent='未切换角色：'+error.message;}
 finally{importing=false;$('avatar-file').disabled=false;$('avatar-reset').disabled=false;event.target.value='';}
});
$('avatar-reset').addEventListener('click',()=>{scene?.resetAvatar();$('avatar-status').textContent='当前使用实时形体预演。正式角色可从本机导入。';$('scene-caption').textContent='✦ 实时形体预演 V03';});
window.addEventListener('beforeunload',()=>{clearInterval(batchTimer);stop();player.dispose();scene?.dispose();});metrics();health();

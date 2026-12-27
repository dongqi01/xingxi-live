import {createScene} from './scene.js';
const $=id=>document.getElementById(id), sessionId=crypto.randomUUID();
const state={running:false,busy:false,epoch:0,pending:[],received:0,replies:0,covered:0,serial:0,stage:'idle',nextBatch:0,mode:'chat',model:false,controllers:new Set(),timers:new Set(),activeIds:[],queuedReply:null,error:null};
const moods={neutral:'自在待机',happy:'偷偷得意',shy:'才没有害羞',thinking:'让本鲸想想',tired:'困困模式',warm:'认真听着呢',surprised:'等一下等一下'};
const sources={deepseek:'DeepSeek 回复',demo:'预设演示','local-fact':'本地事实 / 计算','local-boundary':'边界回应'};
let scene;try{scene=createScene($('scene'));}catch(error){$('scene-error').classList.remove('hidden');console.error(error);}
const audio=$('audio');let audioCtx,analyser,samples,stopPlayback,toastTimer,moodTimer,closeCamera=false;
let words=[],mouthCues=[],spokenText='',selectedWord='',envelope=0,lastFrame=performance.now(),lastAccent=0;
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),5000);}
function mood(value){scene?.setMood(value);$('mood-label').textContent=moods[value]||moods.neutral;}
function stage(value,label){state.stage=value;$('pipeline-state').textContent=label;document.querySelectorAll('[data-step]').forEach(el=>el.classList.toggle('active',el.dataset.step===value));}
function metrics(){$('received').textContent=state.received;$('groups').textContent=state.replies;$('covered').textContent=state.covered;$('pending-count').textContent=state.pending.length;}
function schedule(fn,delay){const id=setTimeout(()=>{state.timers.delete(id);fn();},delay);state.timers.add(id);return id;}
function addFeed({id,user,text,type='incoming',badge='待聚合'}){
 const feed=$('feed');feed.querySelector('.empty-state')?.remove();
 const el=document.createElement('div');el.className=`message ${type}`;el.dataset.id=id;
 const avatar=document.createElement('span');avatar.className='avatar';avatar.textContent=type==='reply'?'鲸':user.slice(0,1);
 const content=document.createElement('div');content.className='content';const meta=document.createElement('div');meta.className='meta';
 const name=document.createElement('span');name.textContent=user;const badgeEl=document.createElement('span');badgeEl.className='badge';badgeEl.textContent=badge;
 const body=document.createElement('div');body.className='body';body.textContent=text;meta.append(name,badgeEl);content.append(meta,body);el.append(avatar,content);feed.append(el);
 while(feed.children.length>120)feed.firstElementChild.remove();feed.scrollTop=feed.scrollHeight;
}
function tag(id,text,className='selected'){const el=[...$('feed').children].find(item=>item.dataset.id===id);if(el){el.querySelector('.badge').textContent=text;el.classList.remove('expired');el.classList.add(className);}}
function receive(text,user='我',origin='user'){
 text=text.trim().slice(0,200);if(!text)return;if(state.pending.length>=100)return toast('信箱满了，阿鲸先处理眼前这些。');
 const event={id:`${sessionId}-${++state.serial}`,user,text,origin,receivedAt:Date.now()};state.pending.push(event);state.received++;addFeed({...event,type:user==='我'?'mine':'incoming'});metrics();
}
async function request(path,body,epoch=state.epoch){
 const controller=new AbortController();state.controllers.add(controller);const timeout=setTimeout(()=>controller.abort(),40000);
 try{const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});const result=await response.json();
  if(epoch!==state.epoch)throw Error('cancelled');
  if(!response.ok){const error=Error(result.error||result.message||'服务暂时不可用');Object.assign(error,{code:result.code,status:response.status,retryable:result.retryable});throw error;}return result;
 }finally{state.controllers.delete(controller);clearTimeout(timeout);}
}
async function unlockAudio(){
 if(!audioCtx){audioCtx=new(window.AudioContext||window.webkitAudioContext)();analyser=audioCtx.createAnalyser();analyser.fftSize=512;const source=audioCtx.createMediaElementSource(audio);source.connect(analyser);analyser.connect(audioCtx.destination);samples=new Uint8Array(analyser.fftSize);}
 if(audioCtx.state!=='running')await audioCtx.resume();
}
function updateCaption(time){
 const word=words.find(item=>time>=item.start&&time<item.start+item.duration);if(!word||String(word.start)===selectedWord)return;selectedWord=String(word.start);
 const index=spokenText.indexOf(word.text,word.charIndex);if(index<0)return;const mark=document.createElement('mark');mark.textContent=word.text;
 $('subtitle').replaceChildren(document.createTextNode(spokenText.slice(0,index)),mark,document.createTextNode(spokenText.slice(index+word.text.length)));
}
function animateSpeech(now){
 const dt=Math.min(.1,(now-lastFrame)/1000);lastFrame=now;let target=0,cue;
 if(analyser&&state.stage==='play'&&!audio.paused){analyser.getByteTimeDomainData(samples);const rms=Math.sqrt(samples.reduce((sum,x)=>sum+((x-128)/128)**2,0)/samples.length);target=Math.min(1,Math.max(0,rms-.006)*5.5);cue=mouthCues.find(item=>audio.currentTime>=item.start&&audio.currentTime<item.end);updateCaption(audio.currentTime);}
 const previous=envelope;envelope+=(target-envelope)*(1-Math.exp(-dt/(target > envelope ? .035 : .075)));
 if(target-previous>.13&&now-lastAccent>650)lastAccent=now;
 let open=0;if(cue){const phase=(audio.currentTime-cue.start)/(cue.end-cue.start);open=envelope*(cue.strength??1)*Math.max(0,Math.min(1,phase/.12)*Math.min(1,(1-phase)/.16));}
 const frame={open,round:cue?.shape === 'round' ? .85 : .12,smile:cue?.shape === 'wide' ? .7 : .2,energy:envelope,emphasis:state.stage==='play'?Math.max(0,1-(now-lastAccent)/380)*.3:0};
 if(scene?.setSpeechFrame)scene.setSpeechFrame(frame);else scene?.setMouth(open);requestAnimationFrame(animateSpeech);
}requestAnimationFrame(animateSpeech);
async function speak(text,{emotion='warm',gesture='nod',voiceStyle='gentle',source='demo',who='阿鲸',epoch=state.epoch,selectedAt=performance.now()}={}){
 mood(emotion);stage('tts','正在准备声音');$('speech-status').textContent='信已拆开，正在准备声音…';$('reply-who').textContent=who;$('subtitle').textContent=text;
 const style=$('voice-style').value==='auto'?voiceStyle:$('voice-style').value;
 const tts=await request('/api/tts',{text,voice:$('voice').value,voiceStyle:style},epoch);
 spokenText=tts.spokenText||text;words=tts.words||[];mouthCues=tts.mouthCues||[];selectedWord='';let cursor=0;
 for(const word of words){word.charIndex=cursor;const index=spokenText.indexOf(word.text,cursor);if(index>=0)cursor=index+word.text.length;}
 $('subtitle').textContent=spokenText;$('tts-mode').textContent='Edge · 自然韵律';audio.src=tts.url;audio.load();
 const finished=new Promise((resolve,reject)=>{
  const cleanup=()=>{audio.removeEventListener('ended',ended);audio.removeEventListener('error',failed);audio.removeEventListener('playing',started);clearTimeout(watchdog);stopPlayback=null;};
  const ended=()=>{cleanup();resolve();};const failed=()=>{cleanup();reject(Error('音频加载失败，原回复已保留，可重试播音。'));};
  const started=()=>{if(epoch!==state.epoch)return;stage('play','阿鲸正在回应');scene?.setSpeaking(true);scene?.gesture(gesture);$('waveform').classList.add('active');$('speech-status').textContent=`${sources[source]||source} · 神经配音 · 词节奏口型`;$('latency').textContent=((performance.now()-selectedAt)/1000).toFixed(1)+'s';};
  const watchdog=setTimeout(()=>{cleanup();audio.pause();reject(Error('播放超时，原回复已保留。'));},90000);
  stopPlayback=()=>{cleanup();resolve();};audio.addEventListener('ended',ended,{once:true});audio.addEventListener('error',failed,{once:true});audio.addEventListener('playing',started,{once:true});
 });
 try{await audio.play();await finished;}catch(error){stopPlayback?.();throw error;}
 finally{if(epoch===state.epoch){scene?.setSpeaking(false);scene?.setMouth(0);words=[];mouthCues=[];envelope=0;$('waveform').classList.remove('active');$('subtitle').textContent=spokenText;}}
}
function expire(){const now=Date.now();state.pending=state.pending.filter(message=>{if(!message.held&&!state.activeIds.includes(message.id)&&now-message.receivedAt>45000){tag(message.id,'已过期','expired');return false;}return true;});metrics();}
function showError(message){state.error=message;state.running=false;$('start').textContent='↻ 继续 / 重试';$('error-message').textContent=message;$('interaction-error').classList.remove('hidden');stage('idle','已保留来信，等待重试');$('speech-status').textContent='本次未完成，来信仍在信箱里';}
function clearError(){state.error=null;$('interaction-error').classList.add('hidden');}
async function runBatch(){
 if(!state.running||state.busy||!state.pending.length)return;expire();if(!state.pending.length)return;
 state.busy=true;const epoch=state.epoch,selectedAt=performance.now();let prepared=state.queuedReply;
 try{
  if(!prepared){
   stage('reply',state.mode==='demo'?'正在挑选演示来信':'阿鲸正在想怎么回答');mood('thinking');
   const candidates=[...state.pending].sort((a,b)=>(a.origin==='user'?0:1)-(b.origin==='user'?0:1)||a.receivedAt-b.receivedAt).slice(0,30);
   const reply=await request('/api/reply',{sessionId,mode:state.mode,messages:candidates.map(({id,user,text,receivedAt,origin})=>({id,user,text,receivedAt,origin}))},epoch);
   const canonical=candidates.filter(message=>reply.replyTo?.includes(message.id));const selected=candidates.filter(message=>canonical.some(chosen=>chosen.id===message.id||(chosen.user===message.user&&chosen.text===message.text)));if(!selected.length)throw Error('回复没有对应到来信，原弹幕已保留。');
   prepared={reply,selected};state.queuedReply=prepared;
  }
  const {reply,selected}=prepared;state.activeIds=selected.map(message=>message.id);
  selected.forEach(message=>{message.held=true;tag(message.id,selected.length>1?`${selected.length} 条同题共答`:'已入选');});
  const who=selected.length>1?`回复 ${selected.slice(0,2).map(item=>item.user).join('、')} 等 ${selected.length} 封来信`:`回复 ${selected[0].user}`;
  await speak(reply.text,{...reply,who,epoch,selectedAt});if(epoch!==state.epoch)return;
  const deliveredIds=new Set(state.activeIds);state.pending=state.pending.filter(message=>!deliveredIds.has(message.id));state.replies++;state.covered+=selected.length;
  selected.forEach(message=>tag(message.id,'已回应'));addFeed({id:`r-${reply.speechId||state.serial}`,user:'阿鲸',text:reply.text,type:'reply',badge:sources[reply.source]||'回复'});
  state.queuedReply=null;metrics();$('speech-status').textContent='听到了，也认真回你啦。';
  if(reply.speechId){try{const acknowledgement=await request('/api/played',{sessionId,speechId:reply.speechId},epoch);if(!acknowledgement.ok)toast('回复已播出，但等待太久，本轮未加入上下文。');}catch(error){if(epoch===state.epoch)toast('回复已播出，但本轮上下文未能同步。');}}
 }catch(error){
  if(epoch!==state.epoch)return;state.pending.forEach(message=>{message.held=true;});state.activeIds.forEach(id=>tag(id,state.queuedReply?'待重试播音':'待重试回复'));
  showError(error.name==='AbortError'?'请求超时，请检查网络后重试。':error.message);
  if(/NOT_CONFIGURED|AUTH|KEY/.test(error.code||'')||error.status===401)refreshConnection(false);mood('thinking');
 }finally{if(epoch===state.epoch){state.activeIds=[];state.busy=false;state.nextBatch=performance.now()+1000;if(!state.error)stage(state.running?'batch':'idle',state.running?'等待下一封来信':'已暂停');schedule(()=>{if(!state.busy)mood('neutral');},2000);}}
}
setInterval(()=>{
 if(!state.running||state.busy)return;expire();const left=Math.max(0,(state.nextBatch-performance.now())/1000);$('batch-time').textContent=left.toFixed(1)+'s';
 if(state.pending.length){stage('batch',`聚合 ${state.pending.length} 条来信`);if(left<=0)runBatch();}
 else{state.nextBatch=performance.now()+3000;stage('idle','等待下一封来信');$('batch-time').textContent='3s';}
},180);
function cancel({clear=false,dropDemo=false}={}){
 state.epoch++;state.controllers.forEach(controller=>controller.abort());state.controllers.clear();state.timers.forEach(clearTimeout);state.timers.clear();clearTimeout(moodTimer);
 state.activeIds.forEach(id=>tag(id,'已中断','expired'));const removed=new Set(state.activeIds);state.pending=state.pending.filter(message=>!removed.has(message.id));state.activeIds=[];state.queuedReply=null;
 if(dropDemo)state.pending=state.pending.filter(message=>{if(message.origin==='demo'){tag(message.id,'演示已结束','expired');return false;}return true;});
 audio.pause();audio.removeAttribute('src');audio.load();stopPlayback?.();scene?.setSpeaking(false);scene?.setMouth(0);words=[];mouthCues=[];envelope=0;if(spokenText)$('subtitle').textContent=spokenText;
 $('waveform').classList.remove('active');state.busy=false;state.running=false;state.nextBatch=0;$('start').textContent='▶ 开始对话';stage('idle','已暂停');$('speech-status').textContent='播音已停止';clearError();
 if(clear){state.pending=[];$('feed').replaceChildren();}metrics();mood('neutral');
}
async function start(){await unlockAudio();clearError();state.pending.forEach(message=>{message.receivedAt=Date.now();message.held=false;});state.running=true;state.nextBatch=performance.now()+1000;$('start').textContent='Ⅱ 暂停接信';stage('batch','等待来信');}
function setMode(value){state.mode=value;$('reply-mode').value=value;refreshConnection(state.model);}
function refreshConnection(connected){
 state.model=connected;$('connect-banner').classList.toggle('hidden',connected||state.mode==='demo');
 $('llm-mode').textContent=state.mode==='demo'?'预设语料 · 演示中':connected?'DeepSeek · 已验证':'DeepSeek · 等待接入';$('llm-mode').classList.toggle('connected',connected&&state.mode==='chat');
 $('hint').textContent=state.mode==='demo'?'当前为预设演示；手动写信会切换回自由对话。':connected?'自由对话已连接；仅记住本页最近几轮已播出的对话。':'先连接 DeepSeek，即可自由聊天；也可体验预设演示。';
}
async function health(){try{const response=await fetch('/api/health');if(!response.ok)throw Error();const data=await response.json();refreshConnection(!!data.connected);$('connection').textContent='本地服务在线';}catch{$('connection').textContent='本地服务未连接';refreshConnection(false);}}
function openSettings(){$('settings').showModal();$('config-status').textContent='密钥仅保存在本地进程内；连接时会发起一次小额验证请求。';}
['settings-open','settings-mobile','connect-now'].forEach(id=>$(id).addEventListener('click',openSettings));
$('retry').addEventListener('click',()=>start().catch(()=>toast('请再点一次开启声音。')));
$('start').addEventListener('click',()=>state.running?cancel():start().catch(()=>toast('请再点一次开启声音。')));
$('stop').addEventListener('click',()=>cancel());
$('clear').addEventListener('click',async()=>{cancel({clear:true});try{await request('/api/history/reset',{sessionId});toast('信箱和本页对话记忆已清空。');}catch{toast('信箱已清空，上下文清理未完成。');}});
$('reply-mode').addEventListener('change',event=>{cancel({dropDemo:true});setMode(event.target.value);});
$('message-form').addEventListener('submit',async event=>{event.preventDefault();const text=$('message').value.trim();if(!text)return;$('message').value='';if(state.mode==='demo'){cancel({dropDemo:true});setMode('chat');toast('已切换自由对话。');}receive(text);if(!state.running)await start().catch(()=>toast('请点击开始对话开启声音。'));});
$('message').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();$('message-form').requestSubmit();}});
document.querySelectorAll('[data-prompt]').forEach(button=>button.addEventListener('click',async()=>{if(state.mode==='demo'){cancel({dropDemo:true});setMode('chat');}receive(button.dataset.prompt);if(!state.running)await start();}));
document.querySelectorAll('[data-mood]').forEach(button=>button.addEventListener('click',()=>{mood(button.dataset.mood);if(button.dataset.gesture)scene?.gesture(button.dataset.gesture);clearTimeout(moodTimer);moodTimer=setTimeout(()=>{if(!state.busy)mood('neutral');},5500);}));
$('camera-toggle').addEventListener('click',()=>{closeCamera=!closeCamera;scene?.setCamera(closeCamera?'close':'medium');});
$('projection').addEventListener('click',()=>{document.body.classList.toggle('projected');scene?.resize();});
document.addEventListener('keydown',event=>{if(event.key==='Escape'){document.body.classList.remove('projected');scene?.resize();}});
$('design-open').addEventListener('click',()=>$('design').showModal());
const burstRows=[['小圆','鲸鱼是鱼吗'],['海盐','鲸是鱼还是哺乳动物'],['柚子','鲸鱼是不是哺乳动物'],['小满','今天上班好累'],['泡泡','你叫什么名字'],['路过的猫','12乘以7等于多少'],['小岛','上班累死了'],['海风','阿鲸你好可爱']];
$('burst').addEventListener('click',async()=>{if(!state.running)await start();burstRows.forEach(([user,text],index)=>schedule(()=>receive(text,user,'demo'),index*170));toast('注入 8 条模拟来信，回复使用当前选择的模式。');});
$('demo').addEventListener('click',async()=>{
 cancel({clear:true});setMode('demo');state.received=state.replies=state.covered=0;metrics();await start();
 [['小岛','你好阿鲸，你叫什么名字'],['柚子','介绍一下你自己'],['泡泡','你是谁呀']].forEach(([user,text])=>receive(text,user,'demo'));
 schedule(()=>{receive('鲸鱼是鱼吗','海盐','demo');receive('鲸鱼是不是哺乳动物','小满','demo');},17000);
 schedule(()=>{receive('12乘以7等于多少','星星','demo');receive('12乘以7是多少','小圆','demo');},33000);
 schedule(()=>{receive('今天上班好累','晚风','demo');receive('工作好累啊','小岛','demo');},49000);
 toast('约一分钟预设演示，不调用 DeepSeek。手动写信将切回自由对话。');
});
$('gift').addEventListener('click',async()=>{scene?.gesture('blush');mood('shy');receive('送你一杯咖啡','咖啡来啦',state.mode==='demo'?'demo':'user');toast('模拟咖啡已送达，不产生真实消费。');if(!state.running)await start();});
$('audition').addEventListener('click',async()=>{
 if(state.busy)return toast('阿鲸还在说话，先暂停再试听。');await unlockAudio();state.busy=true;const epoch=state.epoch;$('audition').disabled=true;
 try{await speak('……来了啊。信放这儿。本鲸听着呢，今天不赶你。',{emotion:'warm',gesture:'nod',voiceStyle:'gentle',who:'声音试听',epoch});}
 catch(error){if(epoch===state.epoch)toast(error.message);}
 finally{$('audition').disabled=false;if(epoch===state.epoch){state.busy=false;stage('idle','试听结束');mood('neutral');}}
});
$('save-config').addEventListener('click',async()=>{
 const key=$('api-key').value.trim();if(!key){$('config-status').textContent='请在这里填写 DeepSeek API Key。';return;}$('save-config').disabled=true;$('config-status').textContent='正在验证官方接口连接…';
 try{const result=await request('/api/config',{apiKey:key,model:$('model').value});$('api-key').value='';if(state.mode==='demo')cancel({dropDemo:true});refreshConnection(!!result.connected);setMode('chat');$('config-status').textContent='连接验证成功。关闭窗口即可自由聊天。';toast('DeepSeek 已连接，阿鲸可以接新来信了。');}
 catch(error){$('config-status').textContent=`连接未成功：${error.message}`;}finally{$('save-config').disabled=false;}
});
$('clear-config').addEventListener('click',async()=>{try{await request('/api/config',{apiKey:''});$('api-key').value='';refreshConnection(false);$('config-status').textContent='密钥已从服务内存清除。';}catch(error){$('config-status').textContent=error.message;}});
window.addEventListener('beforeunload',()=>{cancel();scene?.dispose();});health();



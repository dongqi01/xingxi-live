import {createScene} from './scene.js';
const $=id=>document.getElementById(id);
let scene;try{scene=createScene($('scene'));}catch(e){$('scene-error').classList.remove('hidden');console.error(e);}
const state={running:false,busy:false,epoch:0,pending:[],received:0,replies:0,covered:0,serial:0,stage:'idle',nextBatch:0,controllers:new Set(),activeIds:[],timers:new Set(),lastUsers:new Map(),model:false};
const audio=$('audio');let audioCtx,analyser,audioSource,frequency;let closeCamera=false,activeWords=[],activeText='',stopPlayback=null,toastTimer,moodTimer;
const moods={neutral:'自在待机',happy:'有点得意',shy:'偷偷害羞',thinking:'认真思考',tired:'困困模式',warm:'认真听你说',surprised:'惊讶一下'};
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),4200);}
function setMood(mood){scene?.setMood(mood);$('mood-label').textContent=moods[mood]||moods.neutral;}
function timer(fn,delay){const id=setTimeout(()=>{state.timers.delete(id);fn();},delay);state.timers.add(id);return id;}
function setStage(stage,label){state.stage=stage;$('pipeline-state').textContent=label;document.querySelectorAll('[data-step]').forEach(el=>el.classList.toggle('active',el.dataset.step===stage));}
function metrics(){ $('received').textContent=state.received;$('groups').textContent=state.replies;$('covered').textContent=state.covered;$('pending-count').textContent=state.pending.length;}
function addFeed({id,user,text,type='incoming',badge='待聚合'}){
 const feed=$('feed');feed.querySelector('.empty-state')?.remove();const el=document.createElement('div');el.className=`message ${type}`;el.dataset.id=id;
 const icon=document.createElement('span');icon.className='avatar';icon.textContent=type==='reply'?'鲸':user.slice(0,1);
 const content=document.createElement('div');content.className='content';const meta=document.createElement('div');meta.className='meta';const name=document.createElement('span');name.textContent=user;const tag=document.createElement('span');tag.className='badge';tag.textContent=badge;meta.append(name,tag);const body=document.createElement('div');body.className='body';body.textContent=text;content.append(meta,body);el.append(icon,content);feed.append(el);
 while(feed.children.length>120)feed.firstElementChild.remove();feed.scrollTop=feed.scrollHeight;return el;
}
function tagMessage(id,label,className='selected'){const el=[...$('feed').children].find(e=>e.dataset.id===id);if(el){el.querySelector('.badge').textContent=label;el.classList.add(className);}}
function receive(text,user='我',mine=true){
 text=text.trim().slice(0,240);if(!text)return;
 if(state.pending.length>=100){toast('信箱暂时满了，阿鲸先处理眼前这些。');return;}
 const event={id:`m-${++state.serial}`,user,text,received:performance.now()};state.pending.push(event);state.received++;addFeed({...event,type:mine?'mine':'incoming'});metrics();
 if(!state.running)toast('来信已收到，点「开始互动」让阿鲸开口。');
}
async function request(path,body,epoch=state.epoch){
 const ctl=new AbortController();state.controllers.add(ctl);const timeout=setTimeout(()=>ctl.abort(),40000);
 try{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:ctl.signal});const data=await r.json();if(!r.ok)throw Error(data.error||data.message||'服务暂时不可用');if(epoch!==state.epoch)throw Error('cancelled');return data;}
 finally{state.controllers.delete(ctl);clearTimeout(timeout);}
}
async function unlockAudio(){
 if(!audioCtx){audioCtx=new (window.AudioContext||window.webkitAudioContext)();analyser=audioCtx.createAnalyser();analyser.fftSize=256;audioSource=audioCtx.createMediaElementSource(audio);audioSource.connect(analyser);analyser.connect(audioCtx.destination);frequency=new Uint8Array(analyser.fftSize);}
 if(audioCtx.state!=='running')await audioCtx.resume();
}
function meter(){
 if(analyser&&state.stage==='play'&&!audio.paused){analyser.getByteTimeDomainData(frequency);let energy=0;for(const x of frequency)energy+=((x-128)/128)**2;const level=Math.min(1,Math.sqrt(energy/frequency.length)*4.8);scene?.setMouth(level);}
 else scene?.setMouth(0);
 requestAnimationFrame(meter);
}meter();
function updateSubtitle(){
 if(!activeWords.length)return;const now=audio.currentTime;const word=activeWords.find(w=>now>=w.start&&now<w.start+(w.duration??0.3));
 if(!word||$('subtitle').dataset.word===String(word.start))return;
 $('subtitle').dataset.word=String(word.start);const pos=activeText.indexOf(word.text,word.charIndex??0);if(pos<0)return;
 $('subtitle').replaceChildren(document.createTextNode(activeText.slice(0,pos)));const mark=document.createElement('mark');mark.textContent=word.text;$('subtitle').append(mark,document.createTextNode(activeText.slice(pos+word.text.length)));
}
audio.addEventListener('timeupdate',updateSubtitle);
async function speak(text,{emotion='warm',gesture='nod',source='demo',who='阿鲸',epoch=state.epoch,selectedAt=performance.now()}={}){
 setMood(emotion);setStage('tts','正在准备声音');$('speech-status').textContent='信已拆开，正在组织声音…';$('reply-who').textContent=who;$('subtitle').textContent=text;
 const tts=await request('/api/tts',{text,voice:$('voice').value,rate:'+0%'},epoch);
 if(epoch!==state.epoch)return;
 activeText=text;activeWords=Array.isArray(tts.words)?tts.words:[];let cursor=0;for(const word of activeWords){word.charIndex=cursor;const p=text.indexOf(word.text,cursor);if(p>=0)cursor=p+word.text.length;}
 audio.src=tts.url;audio.load();$('tts-mode').textContent='Edge 中文神经配音';
 const finished=new Promise((resolve,reject)=>{
  const clean=()=>{audio.removeEventListener('ended',ended);audio.removeEventListener('error',failed);audio.removeEventListener('playing',started);stopPlayback=null;clearTimeout(watchdog);};
  const ended=()=>{clean();resolve();};const failed=()=>{clean();reject(Error('音频加载失败，请重试试听'));};
  const started=()=>{if(epoch!==state.epoch)return;setStage('play','阿鲸正在回应');scene?.setSpeaking(true);scene?.gesture(gesture);$('waveform').classList.add('active');$('speech-status').textContent=source==='deepseek'?'模型回复 · 神经配音 · 音频驱动口型':'审定演示话术 · 神经配音 · 音频驱动口型';$('latency').textContent=((performance.now()-selectedAt)/1000).toFixed(1)+'s';};
  const watchdog=setTimeout(()=>{clean();audio.pause();reject(Error('播放超时，已停止音频'));},90000);stopPlayback=()=>{clean();resolve();};audio.addEventListener('ended',ended,{once:true});audio.addEventListener('error',failed,{once:true});audio.addEventListener('playing',started,{once:true});
 });
 try{await audio.play();await finished;}catch(e){stopPlayback?.();throw e;}finally{if(epoch===state.epoch){scene?.setSpeaking(false);scene?.setMouth(0);$('waveform').classList.remove('active');$('subtitle').textContent=text;}}
}
function expire(){const now=performance.now();state.pending=state.pending.filter(m=>{if(now-m.received>25000){tagMessage(m.id,'已过期','expired');return false;}return true;});metrics();}
async function runBatch(){
 if(!state.running||state.busy||!state.pending.length)return;expire();if(!state.pending.length)return;
 state.busy=true;const epoch=state.epoch;const selectedAt=performance.now();setStage('reply','正在选择同类来信');setMood('thinking');
 // Fairness: sort unserved viewers before recent speakers; server groups only matching intent.
 const candidates=[...state.pending].sort((a,b)=>(state.lastUsers.get(a.user)||0)-(state.lastUsers.get(b.user)||0)||a.received-b.received).slice(0,30);
 let selected=[];
 try{
  const reply=await request('/api/reply',{messages:candidates.map(({id,user,text})=>({id,user,text}))},epoch);
  if(epoch!==state.epoch)return;
  const ids=new Set(reply.replyTo||[]);selected=candidates.filter(m=>ids.has(m.id));if(!selected.length)selected=[candidates[0]];
  state.activeIds=selected.map(m=>m.id);const used=new Set(state.activeIds);state.pending=state.pending.filter(m=>!used.has(m.id));selected.forEach(m=>tagMessage(m.id,selected.length>1?`${selected.length} 条同类共答`:'已入选'));metrics();
  const who=selected.length>1?`回复 ${selected.slice(0,2).map(x=>x.user).join('、')} 等 ${selected.length} 封来信`:`回复 ${selected[0].user}`;
  if(reply.reason)toast(reply.reason);
  await speak(reply.text,{emotion:reply.emotion,gesture:reply.gesture,source:reply.source,who,epoch,selectedAt});
  if(epoch!==state.epoch)return;
  state.replies++;state.covered+=selected.length;selected.forEach(m=>{tagMessage(m.id,'已回应');state.lastUsers.set(m.user,performance.now());});addFeed({id:`reply-${state.serial}`,user:'阿鲸',text:reply.text,type:'reply',badge:reply.source==='deepseek'?'模型回复':'审定话术'});metrics();
  $('speech-status').textContent='听到了，也认真回你啦。';
 }catch(e){if(epoch!==state.epoch)return;selected.forEach(m=>tagMessage(m.id,'播音未完成','expired'));toast(e.message||'这次回应没有完成，请重试');$('speech-status').textContent='声音暂时未送达，可点试听重试';setMood('surprised');}
 finally{if(epoch===state.epoch){state.activeIds=[];state.busy=false;state.nextBatch=performance.now()+900;setStage(state.running?'batch':'idle',state.running?'等待下一封来信':'已暂停');timer(()=>{if(!state.busy)setMood('neutral');},1800);}}
}
setInterval(()=>{
 if(!state.running||state.busy)return;expire();const left=Math.max(0,(state.nextBatch-performance.now())/1000);$('batch-time').textContent=`${left.toFixed(1)}s`;
 if(state.pending.length){setStage('batch',`聚合 ${state.pending.length} 条来信`);if(left<=0){state.nextBatch=performance.now()+3000;runBatch();}}
 else{state.nextBatch=performance.now()+3000;setStage('idle','等待下一封来信');$('batch-time').textContent='3s';}
},180);
function cancel({clear=false}={}){state.activeIds.forEach(id=>tagMessage(id,'已中断','expired'));state.activeIds=[];activeWords=[];if(activeText){$('subtitle').textContent=activeText;}state.epoch++;state.controllers.forEach(c=>c.abort());state.controllers.clear();state.timers.forEach(clearTimeout);state.timers.clear();audio.pause();audio.removeAttribute('src');audio.load();stopPlayback?.();scene?.setSpeaking(false);scene?.setMouth(0);$('waveform').classList.remove('active');state.busy=false;state.running=false;state.nextBatch=0;$('start').textContent='▶ 开始互动';setStage('idle','已暂停');$('speech-status').textContent='播音已停止';if(clear){state.pending=[];$('feed').replaceChildren();}metrics();setMood('neutral');}
async function start(){await unlockAudio();state.running=true;state.nextBatch=performance.now()+3000;$('start').textContent='Ⅱ 暂停接信';setStage('batch','等待来信');}
$('start').addEventListener('click',async()=>{if(state.running){cancel();return;}try{await start();toast('阿鲸准备好啦，写一句话或者试试一键演示。');}catch(e){toast('浏览器音频未开启，请再点一次。');}});
$('stop').addEventListener('click',()=>cancel());
$('clear').addEventListener('click',()=>{cancel({clear:true});toast('信箱和待播内容已清空。');});
$('message-form').addEventListener('submit',async e=>{e.preventDefault();const text=$('message').value;if(!text.trim())return;$('message').value='';receive(text);if(!state.running){try{await start();}catch{toast('请点开始互动启用声音');}}});
$('message').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('message-form').requestSubmit();}});
document.querySelectorAll('[data-prompt]').forEach(b=>b.addEventListener('click',async()=>{receive(b.dataset.prompt);if(!state.running)await start();}));
document.querySelectorAll('[data-mood]').forEach(b=>b.addEventListener('click',()=>{setMood(b.dataset.mood);if(b.dataset.gesture)scene?.gesture(b.dataset.gesture);clearTimeout(moodTimer);moodTimer=setTimeout(()=>{if(!state.busy)setMood('neutral');},6500);}));
$('camera-toggle').addEventListener('click',()=>{closeCamera=!closeCamera;scene?.setCamera(closeCamera?'close':'medium');});
$('projection').addEventListener('click',()=>{document.body.classList.toggle('projected');scene?.resize();});document.addEventListener('keydown',e=>{if(e.key==='Escape'){document.body.classList.remove('projected');scene?.resize();}});
const bursts=[['小圆','鲸鱼是鱼吗'],['海盐','鲸是鱼还是哺乳动物'],['柚子','鲸鱼是不是哺乳动物'],['小满','今天上班好累'],['泡泡','你叫什么名字'],['路过的猫','12乘以7等于多少'],['小岛','上班累死了'],['海风','阿鲸你好可爱']];
function burst(){bursts.forEach(([user,text],i)=>timer(()=>receive(text,user,false),i*170));}
$('burst').addEventListener('click',async()=>{if(!state.running)await start();burst();toast('注入 8 条模拟弹幕，同类问题会共答，不同主题不会硬拼。');});
$('demo').addEventListener('click',async()=>{cancel({clear:true});state.received=state.replies=state.covered=0;metrics();await start();receive('你好阿鲸，你叫什么名字','小岛',false);receive('介绍一下你自己','柚子',false);receive('你是谁呀','泡泡',false);timer(()=>{receive('鲸鱼是鱼吗','海盐',false);receive('鲸鱼是不是哺乳动物','小满',false);},17000);timer(()=>{receive('12乘以7等于多少','星星',false);receive('12乘以7是多少','小圆',false);},33000);timer(()=>{receive('今天上班好累','晚风',false);receive('工作好累啊','小岛',false);},49000);toast('约一分钟演示：认识阿鲸 → 同题共答 → 算术 → 下班来信。');});
$('gift').addEventListener('click',()=>{scene?.gesture('blush');setMood('shy');toast('模拟咖啡已送达 ♡ 不产生真实消费');receive('送你一杯咖啡','咖啡来啦',false);});
$('audition').addEventListener('click',async()=>{if(state.busy){toast('阿鲸还在说话，先停止播音再试听。');return;}await unlockAudio();const running=state.running;state.busy=true;$('audition').disabled=true;const epoch=state.epoch;try{await speak('来了啊。今天的第一封信，本鲸已经拆好了。',{emotion:'warm',gesture:'wave',who:'声音试听 · '+$('voice').selectedOptions[0].textContent,epoch});}catch(e){if(epoch===state.epoch)toast(e.message);}finally{$('audition').disabled=false;if(epoch===state.epoch){state.busy=false;setStage('idle',running?'等待来信':'试听结束');setMood('neutral');}}});
$('settings-open').addEventListener('click',()=>$('settings').showModal());
$('settings-mobile').addEventListener('click',()=>$('settings').showModal());
async function health(){try{const r=await fetch('/api/health');const h=await r.json();state.model=!!h.configured;$('llm-mode').textContent=h.configured?`DeepSeek · ${h.model}`:'审定话术 · 演示模式';$('hint').textContent=h.configured?'模型已连接。输入内容将发送到你的 DeepSeek 账户。':'演示回复不调用大模型。自由问答可接入 DeepSeek。';$('connection').textContent='本地服务在线';}catch{$('connection').textContent='本地服务未连接';toast('服务未连接，请运行启动脚本。');}}
$('save-config').addEventListener('click',async()=>{const key=$('api-key').value.trim();if(!key){$('config-status').textContent='请填写密钥；不填写也可继续演示。';return;}$('save-config').disabled=true;try{await request('/api/config',{apiKey:key,model:$('model').value.trim()});$('api-key').value='';$('config-status').textContent='配置已保存在本地服务内存；首条回复将验证连接。';await health();}catch(e){$('config-status').textContent=e.message;}finally{$('save-config').disabled=false;}});
$('clear-config').addEventListener('click',async()=>{try{await request('/api/config',{apiKey:''});$('api-key').value='';$('config-status').textContent='已恢复审定话术演示。';await health();}catch(e){$('config-status').textContent=e.message;}});
window.addEventListener('beforeunload',()=>{cancel();scene?.dispose();});
health();


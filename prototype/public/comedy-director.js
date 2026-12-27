import {COMEDY_BITS,COMEDY_LIBRARY,COMEDY_CLOSINGS,getComedyBit,getComedyClosing,resolveComedyCommand,topicChoices} from './comedy-library.js';
import {createComedyShow,createComedyVote} from './comedy-show.js';

export const comedyVoiceStyle=beat=>['reveal','tag','turn'].includes(beat.id)?'lively':beat.emotion==='thinking'?'serious':'gentle';
export const comedyMarkup=`<section class="show-section comedy-director" data-ref="comedy-panel" hidden>
 <span class="eyebrow">AFTER HOURS · ORIGINAL COMEDY</span><h3>阿鲸下班开麦</h3><p>工作可以暂停，嘴硬照常营业。选一个小烦恼，陪本鲸笑一会儿。</p>
 <label>本场话题<select data-comedy="bit">${COMEDY_LIBRARY.map(b=>`<option value="${b.id}">${b.title} · ${b.theme}</option>`).join('')}</select></label>
 <div class="show-buttons"><button class="primary" data-comedy="round">观众选题 · 开一场</button><button class="outline-light" data-comedy="start">直接试演这段</button><button class="outline-light" data-comedy="stop">结束本轮</button></div>
 <p data-comedy="status" role="status">先选题，再开麦。所有稿件为原创试播稿。</p><p data-comedy="vote" role="status"></p>
 <details><summary>本机互动排练</summary><label>测试观众<input data-comedy="viewer" value="本地海友" maxlength="30"></label><label>弹幕内容<input data-comedy="message" placeholder="选题时发 1 / 2 / 3；结尾发 好笑 / 冷" maxlength="80"></label><button data-comedy="send" class="outline-light">发送排练弹幕</button><p data-comedy="feedback"></p></details>
 <p class="comedy-note">一人一票，可发数字、选 1 或话题全名；无票或平票采用开场前选好的话题。台词先备好再开演，逐拍等待真实音频播完。停止后不会自动续播。</p>
 </section>`;

export function mountComedyDirector(container,{onNarrate,prepareNarration=async()=>{},cancelNarration=()=>{},isActive=()=>false,onStart=()=>{},now=()=>Date.now(),clock={}}={}){
 now=clock.now||now;
 const every=clock.setInterval||globalThis.setInterval.bind(globalThis),clearEvery=clock.clearInterval||globalThis.clearInterval.bind(globalThis);
 const el=name=>container.querySelector(`[data-comedy="${name}"]`);
 let disposed=false,serial=0,phase='idle',notice='先选题，再开麦。',poll=null,prepareController=null,closingController=null,chosen=COMEDY_BITS[0].id,fallback=chosen,feedback='',beatIndex=-1,beatStarted=now(),started=now();
 const seen=new Set();
 // V32: bits performed lately, oldest first; the topic vote offers fresh ones (comedy-library.js topicChoices).
 const performed=[];
 const show=createComedyShow({onNarrate:(beat,context)=>onNarrate({...beat,source:'comedy-original',voiceStyle:comedyVoiceStyle(beat)},context),cancelNarration,shouldYield:()=>disposed||!isActive(),clock:{...clock,now}});
 const busy=()=>['topic','preparing','performing','rating','closing'].includes(phase);
 function snapshot(){const s=show.getState();if(['idle','topic','preparing'].includes(phase))Object.assign(s,{status:phase==='preparing'?'preparing':'idle',active:false,runId:null,beatIndex:-1,totalBeats:phase==='preparing'?getComedyBit(chosen).beats.length:0,completedBeats:0,beat:null,holdRemainingMs:0,reason:null,error:null});if(s.beatIndex!==beatIndex){beatIndex=s.beatIndex;beatStarted=now();}return {...s,bitId:chosen,phase,title:phase==='topic'?'今晚先聊哪一件？':getComedyBit(chosen)?.title||'阿鲸下班开麦',notice,feedback,vote:poll?.snapshot()||null,time:Math.max(0,(now()-started)/1000),beatStartedAtSeconds:Math.max(0,(beatStarted-started)/1000)};}
 function draw(){const s=snapshot();el('status').textContent=notice;el('vote').textContent=s.vote?`${s.vote.type==='topic'?'选话题':'这一段怎么样'} · ${s.vote.options.map((o,i)=>`${i+1} ${o.label} ${s.vote.counts[o.id]||0}票`).join(' / ')} · ${s.vote.status==='open'?s.vote.remainingSeconds+'s':'投票结束'}`:'';el('bit').disabled=busy();el('round').disabled=busy();el('start').disabled=busy();el('stop').disabled=!busy();return s;}
 function stop(reason='host-stop'){serial++;prepareController?.abort();prepareController=null;closingController?.abort();closingController=null;if(phase==='closing')cancelNarration();show.stop(reason);poll?.cancel();phase='cancelled';notice='本轮已结束，等下一次开麦。';draw();}
 async function perform(bitId,{withRating=false}={}){
  if(disposed||busy()||!getComedyBit(bitId))return false;
  poll=null;feedback='';
  return beginPerformance(bitId,{withRating});
 }
 async function beginPerformance(bitId,{withRating=false}={}){
  if(disposed||show.isActive())return false;
  const bit=getComedyBit(bitId);if(!bit)return false;
  onStart();if(disposed||!isActive())return false;
  const token=++serial;chosen=bit.id;phase='preparing';notice=`正在备好《${bit.title}》的声音，开演后不停下来等配音。`;started=now();prepareController=new AbortController();draw();
  try{
   await prepareNarration([...bit.beats.map(b=>({id:b.id,text:b.text,emotion:b.emotion,gesture:b.gesture,source:'comedy-original',voiceStyle:comedyVoiceStyle(b)})),...COMEDY_CLOSINGS.map(c=>({...c}))],{signal:prepareController.signal});
   if(disposed||token!==serial)return false;
   if(!isActive()){stop('programme');return false;}
   prepareController=null;phase='performing';notice=`《${bit.title}》开麦中`;performed.push(bit.id);while(performed.length>8)performed.shift();draw();
   const result=await show.start(bit);if(disposed||token!==serial)return false;
   if(result.status!=='completed'){phase='error';notice=show.getState().error?.message||'本轮表演未完成，可重新试演。';draw();return false;}
   if(withRating){phase='rating';notice='这一段，好笑还是有点冷？发「好笑」或「冷」，本鲸听实话。';poll=createComedyVote({type:'rating',options:[{id:'funny',label:'好笑'},{id:'cold',label:'有点冷'}],durationMs:12000,now});poll.start();}
   else {phase='completed';notice='试演结束。可以再听一次，检查节奏和停顿。';}
   draw();return true;
  }catch(error){if(token!==serial||disposed)return false;prepareController=null;phase='error';notice='配音未准备好，请检查声音后重新试演。';draw();return false;}
 }
 function startRound(){if(disposed||busy())return false;onStart();if(disposed||!isActive())return false;serial++;phase='topic';feedback='';fallback=getComedyBit(el('bit').value)?.id||COMEDY_BITS[0].id;chosen=fallback;started=now();notice=`发 1 / 2 / 3，选今晚的话题。无票或平票先讲《${getComedyBit(fallback).title}》。`;poll=createComedyVote({type:'topic',options:(!performed.length&&COMEDY_BITS.some(b=>b.id===fallback)?COMEDY_BITS.map(b=>b.id):topicChoices(fallback,{recent:performed})).map(id=>getComedyBit(id)).map(b=>({id:b.id,label:b.title})),durationMs:20000,now});poll.start();draw();return true;}
 async function finishRating(value){
  const token=serial;phase='closing';closingController=new AbortController();
  const closing=getComedyClosing(value.result);feedback=closing.feedback;notice=feedback;draw();
  try{
   const pending=onNarrate(closing,{signal:closingController.signal,phase:'closing'});
   if(!pending||typeof pending.then!=='function')throw Error('Narration must return a playback Promise');
   const result=await pending;if(token!==serial||disposed)return;
   if(!isActive()){stop('programme');return;}
   if(result===false||result?.status&&!['ended','completed','played'].includes(result.status))throw Error('Closing audio did not complete');
   closingController=null;phase='completed';notice='本场开麦结束 · 下一场可以换个话题。';draw();
  }catch(error){if(token!==serial||disposed)return;closingController=null;phase='error';notice='收尾声音尚未完整播完，本轮未完成。请检查声音后重试。';draw();}
 }
 function remember(id){if(!id)return;seen.add(id);if(seen.size>4096)seen.delete(seen.values().next().value);}
 function routeMessage(event){if(disposed||!event||typeof event!=='object')return null;const text=String(event.comment?.text??event.text??'').normalize('NFKC').trim(),key=event.viewerKey||event.userId,id=event.messageId||event.queueId||event.id;
  const current=poll?.snapshot();if(current?.status==='open'){
   const digit=/^(?:(?:选|投)\s*)?([1234])$/.exec(text),index=digit?Number(digit[1])-1:-1;
   const option=current.options[index]||current.options.find(o=>o.label===text||o.id==='cold'&&text==='冷');
   if(option){if(id&&seen.has(id))return {matched:true,accepted:false,reason:'duplicate'};remember(id);const r=poll.castVote({voteId:current.id,viewerKey:key,messageId:id,optionId:option.id,...(event.receivedAt!==undefined?{receivedAt:event.receivedAt}:{})});draw();return {matched:true,...r};}
  }
  const command=resolveComedyCommand(text);if(!command)return null;
  if(id&&seen.has(id))return {matched:true,accepted:false,reason:'duplicate'};remember(id);
  if(busy())return {matched:true,accepted:false,reason:'busy'};
  if(command.bitId){el('bit').value=command.bitId;void perform(command.bitId,{withRating:true});return phase==='preparing'?{matched:true,accepted:true}:{matched:true,accepted:false,reason:'programme-busy'};}return startRound()?{matched:true,accepted:true}:{matched:true,accepted:false,reason:'programme-busy'};
 }
 el('round').addEventListener('click',startRound);el('start').addEventListener('click',()=>void perform(el('bit').value||chosen));el('stop').addEventListener('click',()=>stop());
 el('send').addEventListener('click',()=>{const r=routeMessage({text:el('message').value,viewerKey:`local:${el('viewer').value.trim()||'海友'}`,messageId:crypto.randomUUID()});el('feedback').textContent=!r?'当前没有匹配的投票或开麦指令。':r.accepted?'排练弹幕已收到。':r.reason==='already-voted'?'这位观众已经投过票。':'这条弹幕未计入本轮。';});
 el('message').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();el('send').click();}});
 const timer=every(()=>{if(disposed)return;if(busy()&&!isActive()){stop('programme');return;}const s=draw(),v=s.vote;if(v?.status!=='closed')return;if(phase==='topic'){const winner=v.result?.winnerId;notice=winner?'话题已由观众选出。':v.result?.outcome==='tie'?'本轮平票，由本鲸选择默认话题。':'本轮暂无投票，本鲸先讲默认话题。';feedback=notice;void beginPerformance(winner||fallback,{withRating:true});}else if(phase==='rating')void finishRating(v);},100);
 draw();return {getState:snapshot,isBusy:busy,routeMessage,startRound,perform,stop,dispose(){if(disposed)return;stop('disposed');disposed=true;clearEvery(timer);show.dispose();}};
}

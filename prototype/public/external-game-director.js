import {createExternalGameState,parseExternalGameVote} from './external-game-state.js';
import {createMindustryCommentator} from './mindustry-commentator.js';
import {mindustryPresentation} from './mindustry-presentation.js';
import {createGameCaptureSender} from './game-capture.js';

const cues={进行:'开局啦！本鲸负责紧张，你们负责出主意。',危机:'这波有点悬！先稳住，评论区军师快帮本鲸想想办法。',胜利:'守住了！这局给各位军师记一功，本鲸先松一口气。',失败:'哎呀，差一点！这次教训记下了，下一局换个办法。',局间:'中场休息，复盘一下刚才那一波，也可以点首歌。'};
export const externalGameMarkup=`<section class="show-section external-director" data-ref="external-panel" hidden>
 <div class="show-section-title"><h3>阿鲸陪你打游戏</h3><span data-eg="phase">准备</span></div>
 <label>游戏节目<select data-eg="mode"><option value="external">成熟游戏 · 窗口采集 / OBS 合成</option><option value="local">潮汐巡航 · 本地暖场</option></select></label>
 <div data-eg="external-controls"><div class="game-observer-status"><b>真实战况 · Mindustry</b><p data-eg="telemetry-status">等待本机游戏启动。</p><label><input data-eg="auto-speak" type="checkbox" checked>真实波次 / 危机 / 胜负自动解说</label></div><div class="show-fields"><label>游戏名称<input data-eg="title" value="阿鲸闯关夜" maxlength="80"></label><label>这局要做什么<input data-eg="objective" placeholder="例如：一起挑战本场第一胜" maxlength="80"></label></div><button data-eg="configure" class="outline-light">更新本场目标</button>
 <div class="show-buttons"><button data-eg="capture" class="primary">选择游戏窗口</button><button data-eg="stop" class="outline-light">停止采集</button></div><p data-eg="capture-status" role="status">等待选择游戏窗口。只采集你选定的画面，预览保持静音。</p>
 <p>同一浏览器可直接预览和输出。OBS 使用下方合成版，将游戏捕获源放在浏览器源下面；游戏声音单独采集一次。</p><a href="/broadcast.html?gameCapture=obs" target="_blank" rel="noopener">打开 OBS 游戏合成版 ↗</a>
 <details><summary>战况与解说 · 导演标记</summary><p>按实际战况标记；阿鲸会播报短句。这些按钮不会操作游戏，也不会自动识别胜负。</p><div class="show-tabs">${Object.keys(cues).map(phase=>`<button data-eg-event="${phase}">${phase}</button>`).join('')}</div><label><input data-eg="speak" type="checkbox" checked>标记时口播</label><p data-eg="event-status" role="status">还没有标记战况。</p></details>
 <details open><summary>观众当军师 · 30 秒战术投票</summary><label>投票问题<input data-eg="question" value="这局先稳住，还是主动出击？" maxlength="100"></label><div class="show-fields"><label>选项 1<input data-eg="option-a" value="稳住防线" maxlength="24"></label><label>选项 2<input data-eg="option-b" value="主动出击" maxlength="24"></label></div><div class="show-buttons"><button data-eg="vote-start" class="primary">发起投票</button><button data-eg="vote-close" class="outline-light">结束投票</button></div><p data-eg="vote-status" role="status">观众发 1 / 2，每人一票；结果为战术建议，由主持人执行。</p><div class="show-fields"><label>本地测试观众<input data-eg="viewer" value="本地海友" maxlength="30"></label><label>测试投票<input data-eg="test-vote" value="1" maxlength="20"></label></div><button data-eg="vote-test" class="outline-light">发送本地投票</button><p data-eg="test-result"></p></details>
 <p>游戏进行和危机阶段，点歌、点舞先排队。标记「局间」后可从点播台播放；不会打断关键战局。</p></div></section>`;

export function mountExternalGameDirector(container,{sessionId,scene,onModeChange=()=>{},onNarrate=async()=>{},cancelNarration=()=>{},onBreak=()=>{},isActive=()=>true}={}){
 const el=name=>container.querySelector(`[data-eg="${name}"]`),state=createExternalGameState();let disposed=false,gameTelemetry={connected:false,reason:'waiting',state:null},polling=false,autoNarration=null;const commentator=createMindustryCommentator();
 function cancelAutoNarration(){const ticket=autoNarration;if(!ticket)return;autoNarration=null;ticket.cancelled=true;if(ticket.started)cancelNarration();}
 function startAutoNarration(cue){
  const ticket={id:cue.id,started:false,cancelled:false};autoNarration=ticket;
  void Promise.resolve().then(()=>{if(disposed||ticket.cancelled||autoNarration!==ticket)return;ticket.started=true;return onNarrate(cue);})
   .then(()=>{if(!disposed&&!ticket.cancelled&&autoNarration===ticket)commentator.ack(cue.id);},()=>{if(!disposed&&!ticket.cancelled&&autoNarration===ticket)commentator.defer(cue.id);})
   .finally(()=>{if(autoNarration===ticket)autoNarration=null;});
 }
 function observeTelemetry(value){const observed=commentator.observe(value);if(!observed.canSpeak)cancelAutoNarration();return observed;}
 const capture=createGameCaptureSender({sessionId,onStatus(s){if(disposed)return;state.setConnection(s.active?'live':['ended','stopped'].includes(s.status)?'ended':'waiting');el('capture-status').textContent=s.message||'等待游戏窗口';}});
 function draw(){const s=state.tick();el('phase').textContent=s.phase;const v=s.vote;if(v)el('vote-status').textContent=v.status==='open'?`还剩 ${v.remainingSeconds} 秒 · 1 ${v.options[0].label} ${v.counts.a} 票 / 2 ${v.options[1].label} ${v.counts.b} 票`:v.status==='cancelled'?'本轮投票已取消':`投票结束 · ${v.result?.winnerId?v.options.find(o=>o.id===v.result.winnerId).label:v.result?.outcome==='tie'?'平票，由主持人决定':'暂无投票'} · 待主持人执行`;return s;}
 function vote(text,userId,id){const s=state.snapshot(),optionId=parseExternalGameVote(text,s.vote?.options);if(s.vote?.status!=='open'||!optionId)return null;const result=state.castVote({voteId:s.vote.id,userId,optionId,messageId:id});draw();return result;}
 el('mode').addEventListener('change',()=>{const mode=el('mode').value;state.configure({mode});el('external-controls').hidden=mode!=='external';if(mode==='local'){capture.stop();cancelAutoNarration();commentator.reset();}onModeChange(mode);});
 el('auto-speak').addEventListener('change',()=>{if(!el('auto-speak').checked){cancelAutoNarration();commentator.reset();}});
 el('configure').addEventListener('click',()=>{const r=state.configure({title:el('title').value,objective:el('objective').value});el('event-status').textContent=r.accepted?'本场目标已更新。':'请填写有效的游戏名称和目标。';});
 el('capture').addEventListener('click',()=>void capture.start());el('stop').addEventListener('click',()=>{capture.stop();state.setConnection('ended');draw();});
 for(const b of container.querySelectorAll('[data-eg-event]'))b.addEventListener('click',async()=>{const phase=b.dataset.egEvent,r=state.markDirectorEvent({id:crypto.randomUUID(),phase,text:cues[phase]});if(!r.accepted)return;draw();el('event-status').textContent=`导演已标记：${phase}`;scene?.playReplyPerformance?.({expressionId:phase==='危机'?'E07':phase==='失败'?'E08':phase==='胜利'?'E14':'E01',actionId:phase==='胜利'?'cheer':'nod'});if(el('speak').checked){try{await onNarrate({text:cues[phase],phase});}catch(e){el('event-status').textContent=`标记已更新；${e.message||'口播未完成'}`;}}if(phase==='局间')onBreak();});
 el('vote-start').addEventListener('click',()=>{const r=state.startVote({id:crypto.randomUUID(),question:el('question').value,options:[el('option-a').value,el('option-b').value]});if(!r.accepted)el('vote-status').textContent='上轮投票未结束，或问题 / 两个选项无效。';else draw();});
 el('vote-close').addEventListener('click',()=>{state.closeVote();draw();});
 el('vote-test').addEventListener('click',()=>{const r=vote(el('test-vote').value,`local:${el('viewer').value.trim()||'本地海友'}`,crypto.randomUUID());el('test-result').textContent=!r?'当前没有进行中的匹配投票':r.accepted?'已计入本地测试票':r.reason==='already-voted'?'这位观众已经投过票':'本次未计票';});
 async function poll(){
  if(disposed||polling)return;polling=true;
  try{
   const r=await fetch('/api/games/mindustry/state',{signal:AbortSignal.timeout(2200)});if(!r.ok)throw Error();const value=await r.json();if(disposed)return;
   gameTelemetry=value;const view=mindustryPresentation(value);el('telemetry-status').textContent=view?`${view.status} · ${view.objective}`:value.message||'等待本机游戏状态';
   if(isActive()&&state.snapshot().mode==='external'&&el('auto-speak').checked){const observed=observeTelemetry(value);const cue=observed.canSpeak&&!autoNarration?commentator.next():null;if(cue)startAutoNarration(cue);}
   else{cancelAutoNarration();commentator.reset();}
  }catch{if(disposed)return;gameTelemetry={connected:false,reason:'fault',state:null};observeTelemetry(gameTelemetry);el('telemetry-status').textContent='暂未连接游戏状态';}
  finally{polling=false;}
 }
 const telemetryTimer=setInterval(()=>void poll(),1000);void poll();
 const timer=setInterval(draw,250);
 return {getState:draw,getTelemetry:()=>gameTelemetry,routeMessage(event){const s=state.snapshot();if(s.mode!=='external')return null;return vote(event.comment?.text??event.text,event.viewerKey||event.userId,event.queueId||event.messageId);},isBusy(){const s=state.snapshot();return s.mode==='external'&&(gameTelemetry.connected&&['playing','paused'].includes(gameTelemetry.state?.status)||['进行','危机'].includes(s.phase));},dispose(){if(disposed)return;disposed=true;cancelAutoNarration();clearInterval(timer);clearInterval(telemetryTimer);commentator.reset();capture.dispose();}};
}

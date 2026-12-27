import {SHORT_THEATRE_CLIPS,getShortTheatreClip,resolveShortTheatreCommand} from './short-theatre-library.js';
import {createShortTheatrePlayer,validateTheatreClip} from './short-theatre-player.js';
import {FILM_GIFT_GAP_MS,FILM_AUTO_REPEAT_MS,FILM_REFUSALS,createFilmPolicy,filmRulesFromSearch} from './dance-film-policy.js';
import {danceCredit,giftSenderName} from './gift-reactions.js';
import {STAGE_CLIP_FAIL_RETURN_MS,STAGE_CLIP_NOTICES,STAGE_CLIP_POOLS,STAGE_CLIP_CHAT_QUIET_MS,createStageClipScheduler,stageClipIds,stageClipLongIds,stageClipSaying,STAGE_CLIP_LONG_ONLY_POOLS,STAGE_CLIP_LONG_FIRST_POOLS,stageClipAllowedAtHour,stageClipTimeRule,stageClipAutoAllowed,isRoomOwnRequest,STAGE_CLIP_AUTO_ON_AIR} from './stage-clip-policy.js';
import {beijingHour} from './beijing-time.js';
export const filmSwitchMarkup=SHORT_THEATRE_CLIPS.some(c=>c.kind==='dance-mv')?`<label class="show-check"><input type="checkbox" data-theatre="films-open"> 舞蹈 MV 点播：关掉后，正在放的舞立刻停，候场的舞取消，其他节目不受影响</label><p data-theatre="film-usage" role="status"></p>`:'';
export const shortTheatreMarkup=`<section class="show-section theatre-director" data-ref="theatre-panel" hidden>
 <span class="eyebrow">AJING LITTLE THEATRE</span><h3>海底小剧场</h3><p>一段小戏，一首钢琴曲，给日常留一点好心情。</p>
 <label>本场节目<select data-theatre="clip">${SHORT_THEATRE_CLIPS.map(c=>`<option value="${c.id}">${c.title} · ${c.subtitle}</option>`).join('')}</select></label>
 <video data-theatre="video" preload="metadata" playsinline class="theatre-source" aria-label="小剧场导演音源"></video>
 <div class="show-buttons"><button data-theatre="play" class="primary">试播这一段</button><button data-theatre="pause" class="outline-light">暂停</button><button data-theatre="resume" class="outline-light">继续</button><button data-theatre="stop" class="outline-light">停止</button></div>
 <label class="check-label"><input type="checkbox" data-theatre="return-chat" checked>片尾回到聊天画面</label>
 <p data-theatre="requests" role="status" aria-live="polite">演出中点另一段，会在片尾接着播；同一节目会合并点播。</p>
 <p data-theatre="queue" class="comedy-note"></p><button data-theatre="clear-queue" class="outline-light" disabled>清空候场</button>
 <p data-theatre="status" role="status"></p><p data-theatre="description" class="comedy-note"></p>
 <a class="comedy-note" href="/talents.html" target="_blank" rel="noopener">打开才艺视频管理后台（统一试看 · 屏蔽 · 标注）↗</a>
 <a class="comedy-note" href="/theatre/credits.txt" target="_blank" rel="noopener">节目制作与音色署名 ↗</a>
 </section>`;
const activeStates=new Set(['loading','starting','playing','waiting','paused']);
const verified=clip=>{try{validateTheatreClip(clip);return true;}catch{return false;}};
const isFilm=clip=>clip?.kind==='dance-mv';
const isClip=clip=>clip?.kind==='stage-clip';
const isRoutine=clip=>clip?.kind==='daily-routine';
const ENDED=new Set(['ended','stopped','failed','blocked','idle']);
// Closed after a platform warning, it has to stay closed through a page reload.
const FILMS_OPEN_KEY='ajing_films_open_v1';
const savedFilmsOpen=()=>{try{return localStorage.getItem(FILMS_OPEN_KEY)!=='0';}catch{return true;}};
const DISABLED_CLIPS_KEY='ajing_disabled_clips_v1';
const savedDisabledClips=()=>{try{const raw=localStorage.getItem(DISABLED_CLIPS_KEY),list=raw?JSON.parse(raw):[];return Array.isArray(list)?list.filter(x=>typeof x==='string'):[];}catch{return [];}};
export function mountShortTheatreDirector(container,{isActive=()=>false,isPublishing=()=>false,canStart=()=>true,stageOpen=()=>true,isMinor=()=>false,onStart=()=>{},onComplete=()=>{},unlock=async()=>{},onAcquire=()=>{},onRelease=()=>{},onError=()=>{},onNotice=()=>{},onSay=()=>{},onFilmStatus=()=>{},filmRules={},stageClipRules={},clock={now:()=>performance.now(),setInterval:(fn,ms)=>setInterval(fn,ms),clearInterval:id=>clearInterval(id),setTimeout:(fn,ms)=>setTimeout(fn,ms)}}={}){
 const el=n=>container.querySelector(`[data-theatre="${n}"]`);let disposed=false,revision=0,supported=false,supportChecked=false,serviceClips=[];
 const seenCommands=new Set(),queue=[];
 let disabledSet=new Set(savedDisabledClips());
 const isDisabled=id=>typeof id==='string'&&disabledSet.has(id);
 // 才艺片段（stage-clips.js）自己的放映规矩（stage-clip-policy.js），和舞蹈成片的额度、间隔互不相干。
 const clipSched=createStageClipScheduler({now:()=>clock.now(),...stageClipRules});
 function trackClip(s){if(clipSched.isPlaying()&&ENDED.has(s.state)&&(isClip(getShortTheatreClip(s.id))||s.id===null))clipSched.end();}
 // Dance films are pre-recorded: viewers can start at most one per gap (see ai-dance-library.js).
 let lastFilmAt=null,lastGiftFilmAt=null,lastGiftPianoAt=null,lastFilmId=null,currentCredit=null,filmDeck=[];
 const filmLastAt=new Map(),filmPlayCount=new Map();
 const mergedFilmRules=typeof filmRulesFromSearch==='function'&&filmRules&&Object.keys(filmRules).length?{...filmRules,...filmRulesFromSearch()}:filmRules||{};
 const filmRandom=typeof mergedFilmRules.random==='function'?mergedFilmRules.random:Math.random;
 const useFilmShuffle=mergedFilmRules.shuffle===true||typeof mergedFilmRules.random==='function';
 const filmAutoRepeatMs=typeof FILM_AUTO_REPEAT_MS==='number'&&Number.isFinite(FILM_AUTO_REPEAT_MS)?FILM_AUTO_REPEAT_MS:30*60000;
 const chatQuietMs=typeof STAGE_CLIP_CHAT_QUIET_MS==='number'&&Number.isFinite(STAGE_CLIP_CHAT_QUIET_MS)?STAGE_CLIP_CHAT_QUIET_MS:20000;
 const filmMaxQuietMs=Number.isFinite(mergedFilmRules.maxQuietMs)?mergedFilmRules.maxQuietMs:Number.isFinite(stageClipRules.maxQuietMs)?stageClipRules.maxQuietMs:Infinity;
 const filmAutoMs=Number.isFinite(mergedFilmRules.autoMs)?mergedFilmRules.autoMs:Infinity;
 const filmAutoJitterMs=Number.isFinite(mergedFilmRules.autoJitterMs)?mergedFilmRules.autoJitterMs:0;
 const nextFilmAutoSpan=()=>filmAutoMs+(filmAutoJitterMs>0?Math.floor(filmRandom()*(filmAutoJitterMs+1)):0);
 let nextFilmAutoAt=Number.isFinite(filmAutoMs)?clock.now()+nextFilmAutoSpan():Infinity;
 const roomOwnReq=typeof isRoomOwnRequest==='function'?isRoomOwnRequest:k=>/^local:(?:节目单|点赞目标|投票结果|献舞|心愿池|下班|生日)/u.test(String(k||''));
 // On screen for the whole film, so a nickname goes through the same check as one read aloud.
 const filmCredit=(clip,name)=>isFilm(clip)?danceCredit(giftSenderName(name)):null;
 // With room rules (dance-film-policy.js LIVE_FILM_RULES) a film's own gap gives way to the room's; other clips keep theirs.
 const giftGapMs=Number.isFinite(mergedFilmRules.giftGapMs)?mergedFilmRules.giftGapMs:FILM_GIFT_GAP_MS;
 const gapOf=clip=>isFilm(clip)&&Number.isFinite(mergedFilmRules.gapMs)?mergedFilmRules.gapMs:clip?.minGapMs;
 const filmGapClosed=clip=>Boolean(gapOf(clip))&&lastFilmAt!==null&&clock.now()-lastFilmAt<gapOf(clip);
 const filmPolicy=createFilmPolicy({open:savedFilmsOpen(),...(Number.isSafeInteger(mergedFilmRules.limit)?{limit:mergedFilmRules.limit}:{}),...(Number.isSafeInteger(mergedFilmRules.danmakuLimit)?{danmakuLimit:mergedFilmRules.danmakuLimit}:{})});
 function shuffleFilms(films){
  const ids=films.map(f=>f.id);
  for(let i=ids.length-1;i>0;i--){const j=Math.floor(filmRandom()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
  const tier=id=>filmPlayCount.get(id)||0;
  ids.sort((a,b)=>tier(a)-tier(b));
  if(ids.length>1&&ids[0]===lastFilmId){
   const t=tier(ids[0]);let k=0;while(k+1<ids.length&&tier(ids[k+1])===t)k++;
   if(k>0)ids.splice(k,0,ids.shift());else ids.push(ids.shift());
  }
  return ids;
 }
 function pickNextFilm(films,{freshOnly=false}={}){
  const pool=freshOnly?films.filter(f=>!filmLastAt.has(f.id)||clock.now()-filmLastAt.get(f.id)>=filmAutoRepeatMs):films;
  if(!pool.length)return null;
  const allowed=new Set(pool.map(f=>f.id));
  const minCount=Math.min(...pool.map(f=>filmPlayCount.get(f.id)||0));
  const subDeck=filmDeck.filter(id=>allowed.has(id));
  if(!subDeck.length||(filmPlayCount.get(subDeck[0])||0)>minCount){
   const nextDeck=shuffleFilms(pool);
   filmDeck=[...nextDeck,...filmDeck.filter(id=>!allowed.has(id))];
   return pool.find(f=>f.id===nextDeck[0])||pool[0];
  }
  return pool.find(f=>f.id===subDeck[0])||pool[0];
 }
 const markFilm=(clip,source='danmaku')=>{if(isFilm(clip)&&verified(clip)){const at=clock.now();lastFilmAt=at;if(source==='gift')lastGiftFilmAt=at;lastFilmId=clip.id;filmLastAt.set(clip.id,at);filmPlayCount.set(clip.id,(filmPlayCount.get(clip.id)||0)+1);filmDeck=filmDeck.filter(id=>id!==clip.id);if(Number.isFinite(filmAutoMs))nextFilmAutoAt=at+nextFilmAutoSpan();filmPolicy.record(source);drawFilms();}};
 function drawFilms(){const s=filmPolicy.snapshot();if(el('films-open'))el('films-open').checked=s.open;if(el('film-usage'))el('film-usage').textContent=s.open?(s.danmakuLimit===0?`本场已演礼物舞蹈 MV ${s.used}/${s.limit} 支（五支舞蹈仅礼物点播：优先小短腿舞/肥鱼摇，压轴汐姐三支舞）。`:`本场已放 ${s.used}/${s.limit} 支，其中弹幕点 ${s.danmaku}/${s.danmakuLimit} 支。`):'已关闭：观众点不了舞蹈 MV，本页试播不受影响。';}
 function setFilmsOpen(open){
  if(disposed)return;
  filmPolicy.setOpen(open);try{localStorage.setItem(FILMS_OPEN_KEY,open?'1':'0');}catch{}
  drawFilms();if(open)return;
  for(let i=queue.length-1;i>=0;i--)if(isFilm(getShortTheatreClip(queue[i].clipId)))queue.splice(i,1);
  drawQueue();
  const s=player.getState();if(!activeStates.has(s.state)||!isFilm(getShortTheatreClip(s.id)))return;
  revision++;player.stop('host-stop');draw();requestNotice('舞蹈 MV 已关闭，这一段已停止。');
  // Unlike the stop button, this leaves no stopped film on screen, whatever 「片尾回到聊天画面」 says.
  if(queue.length)waitForStage();else onComplete({status:'stopped',id:s.id});
 }
 const status={idle:'挑一个节目，先在本机试播。',loading:'正在读取节目',ready:'节目已载入',starting:'准备开场',playing:'正在播放',waiting:'缓冲中',paused:'已暂停',ended:'这一段演完了。',stopped:'本次播放已停止',failed:'节目未能播完',blocked:'播放尚未开始',stale:'等待画面同步'};
 const sourceVideo=el('video'),realMedia=Boolean(globalThis.HTMLMediaElement&&sourceVideo instanceof globalThis.HTMLMediaElement),warmedUrls=new Set();
 function warmClipMedia(clipId){
  if(!realMedia||typeof globalThis.fetch!=='function')return;
  const clip=getShortTheatreClip(clipId);
  if(!clip?.url||warmedUrls.has(clip.url))return;
  warmedUrls.add(clip.url);if(warmedUrls.size>24)warmedUrls.delete(warmedUrls.values().next().value);
  void globalThis.fetch(clip.url,{cache:'force-cache'}).then(r=>r.ok?r.blob():null).catch(()=>{});
 }
 const player=createShortTheatrePlayer(sourceVideo,{catalogue:SHORT_THEATRE_CLIPS,role:'director',isActive,canStart,unlock,onAcquire,onRelease,onState:s=>{trackClip(s);draw(s);}});
 function queueSummary(){const items=queue.map(entry=>({id:entry.clipId,title:entry.title,requester:entry.requester,requesterCount:entry.viewers.size}));return {pendingCount:items.length,next:items[0]||null,items};}
 function requestNotice(text){if(el('requests'))el('requests').textContent=text;}
 // A request that arrives while she is still saying a line waits for it to end instead of
 // being dropped (V29 acceptance: 「片场 一掌开工」 during a reply vanished).
 let waiting=null;
 // 候场的才艺片段记着排队时刻（queuedAt）：超过 waitLimitMs 还没轮到，app 会让剧情台词顺延（stageClipOverdue），
 // 她说完当前这句就开始；正在演别的节目、或又等了一个 waitLimitMs 仍开不了，就放弃这次请求并说一句。
 const stageEntry=()=>queue.find(entry=>entry.stage)||null;
 const droppableStageEntry=()=>queue.find(entry=>entry.stage&&!entry.paid)||null;
 const stageAge=entry=>entry&&Number.isFinite(entry.queuedAt)?clock.now()-entry.queuedAt:0;
 function say(kind,silent=false){
  if(silent||disposed||clipSched.isPlaying()||activeStates.has(player.getState().state))return;
  const line=clipSched.trySay(kind);if(line)onSay(line,kind);
 }
 function giveUpStage(entry){
  const index=queue.indexOf(entry);if(index<0)return;queue.splice(index,1);drawQueue();
  requestNotice('这次才艺没排上，已经放弃，稍后可以再点。');if(entry.say)say('giveup');
 }
 function waitForStage(){
  if(waiting||disposed)return;
  waiting=clock.setInterval(()=>{
   if(disposed||!queue.length){clock.clearInterval(waiting);waiting=null;return;}
   const entry=droppableStageEntry(),age=stageAge(entry),showing=activeStates.has(player.getState().state);
   if(entry&&!showing&&(age>=clipSched.waitLimitMs*2||(age>=clipSched.waitLimitMs&&!stageOpen()))){giveUpStage(entry);if(!queue.length){clock.clearInterval(waiting);waiting=null;}return;}
   if(showing||!canStart()||!stageOpen())return;
   clock.clearInterval(waiting);waiting=null;const next=queue.shift();drawQueue();void play(next.clipId,{credit:next.credit});
  },250);
 }
 function drawQueue(current=player.getState()){
  const playing=activeStates.has(current.state)&&isFilm(getShortTheatreClip(current.id))?current:null;
  const nextFilm=queue.findIndex(entry=>isFilm(getShortTheatreClip(entry.clipId)));
  const labels=[];
  if(playing)labels.push(`${playing.state==='paused'?'已暂停':'当前'}《${playing.title}》`);
  if(nextFilm>=0)labels.push(`${nextFilm===0?'下一支':'候场第 '+(nextFilm+1)+' 段'}《${queue[nextFilm].title}》`);
  onFilmStatus(labels.join(' · '));
  const summary=queueSummary();
  if(el('queue'))el('queue').textContent=summary.next?`候场 ${summary.pendingCount} 段 · 下一段《${summary.next.title}》 · ${summary.next.requesterCount?`${summary.next.requesterCount} 位海友点播`:'导演台点播'}`:'暂无候场点播。';
  if(el('clear-queue'))el('clear-queue').disabled=!queue.length;
 }
 function clearQueue(message){queue.length=0;drawQueue();if(message)requestNotice(message);}
 // A host card uses the same playback queue, without spending a viewer's request.
 function previewFilm(id){
  const clip=getShortTheatreClip(id);
  if(disposed||!isFilm(clip)||!supported||!verified(clip))return '节目还没准备好，请稍后再试。';
  if(isDisabled(id))return `《${clip.title}》已在才艺视频后台屏蔽，恢复启用后再点播。`;
  if(isPublishing()&&!getOutputReadiness(id).ready)return '这段节目尚未接入当前输出服务，请先更新服务。';
  const current=player.getState(),showing=activeStates.has(current.state);
  const encore=showing&&current.id===id;
  if(encore&&current.state==='paused'){
   void player.resume().catch(onError);
   return `正在继续《${clip.title}》。`;
  }
  const position=queue.findIndex(entry=>entry.clipId===id);
  if(position>=0)return encore?`《${clip.title}》已排好重播，候场第 ${position+1} 位。`:`《${clip.title}》已在候场第 ${position+1} 位。`;
  if(!showing&&canStart()&&stageOpen()&&!queue.length){void play(id);return `已点播《${clip.title}》。`;}
  if(queue.length>=4)return '候场已满四段，请在片尾再点。';
  queue.push({clipId:id,title:clip.title,requester:'导演台',credit:null,viewers:new Set(),host:true});
  drawQueue();if(!showing)waitForStage();
  if(encore&&queue.length===1)return `《${clip.title}》片尾再跳一次。`;
  if(encore)return `《${clip.title}》已排在候场第 ${queue.length} 位重播。`;
  return `《${clip.title}》已排在候场第 ${queue.length} 位，轮到时自动接播。`;
 }
 function getOutputReadiness(id=player.getState().id||el('clip').value||SHORT_THEATRE_CLIPS[0]?.id){
  const clip=getShortTheatreClip(id),ready=supportChecked&&supported&&verified(clip)&&serviceClips.some(c=>c?.id===clip.id&&c?.sha256===clip.verification.sha256);
  if(!ready&&supportChecked&&supported&&verified(clip)&&isPublishing()&&clock.now()-lastHealthAt>=15000)refreshHealth();
  return {ready,checked:supportChecked,message:ready?'该节目版本可送往独立画面。':!supported?'当前服务尚未支持节目视频，请打开新版试播地址。':'独立输出服务尚未确认这版节目。请先更新服务；当前可以本机试播。'};
 }
 function draw(s=player.getState()){
  const clip=getShortTheatreClip(el('clip').value||SHORT_THEATRE_CLIPS[0]?.id),ready=verified(clip),busy=activeStates.has(s.state)&&s.state!=='ready';
  el('play').disabled=!ready||!supported||busy||(isPublishing()&&!getOutputReadiness(clip?.id).ready);el('clip').disabled=busy;
  el('pause').disabled=!['playing','waiting'].includes(s.state);el('resume').disabled=s.state!=='paused';el('stop').disabled=!activeStates.has(s.state);
  const needsServiceUpdate=supportChecked&&supported&&ready&&!getOutputReadiness(clip?.id).ready;
  el('description').textContent=(clip?.description||'选择已准备好的节目，在本机试播。')+(needsServiceUpdate?' 当前服务尚未载入这版节目；本机预览可用，独立输出需更新服务。':'');
  const selectedState=s.id&&s.id!==clip?.id?'idle':s.state;
  el('status').textContent=!ready?`《${clip?.title||'节目'}》正在进行声音、动作和成片验收，完成后开放试播。`:supportChecked&&!supported?'当前服务尚未支持节目视频，请打开新版试播地址。':s.error&&s.id===clip?.id?status.failed:status[selectedState]||'准备放映';
  drawQueue(s);
 }
 async function play(id,{credit=null}={}){
  const clip=getShortTheatreClip(id);if(disposed)return false;
  if(activeStates.has(player.getState().state)&&player.getState().state!=='ready')return false;
  if(!supported||!verified(clip)){if(clip)el('clip').value=clip.id;draw();return false;}
  if(isPublishing()&&!getOutputReadiness(id).ready){el('status').textContent='请先停止独立画面输出，再本机试播；输出服务需要更新节目版本。';return false;}
  if(!canStart()){el('status').textContent='还有一段口播未结束，先点「停止播音」再试播。';return false;}
  el('clip').value=clip.id;const own=++revision;currentCredit=credit;
  try{
   onStart();await player.load(id);
   if(disposed||own!==revision||!isActive()){if(own===revision){clearQueue();player.stop('programme');}return false;}
   if(isClip(clip))clipSched.begin(clip.id);
   const completed=await player.play();
   if(completed?.status!=='ended'||disposed||own!==revision||!isActive())return false;
   // Another sound can take ownership as the previous video releases it. Keep requests in order.
   if(queue.length&&!canStart()){requestNotice('已保留候场点播，当前口播结束后接播。');waitForStage();return true;}
   const next=queue.shift();drawQueue();
   if(next){
    if(!next.stage)requestNotice(`接下来是 ${next.requester} 点的《${next.title}》，一起看。`);void play(next.clipId,{credit:next.credit});
   }
   else if(el('return-chat').checked)onComplete(completed);
   return true;
  }catch(error){
   if(own===revision){clearQueue(error?.name==='AbortError'?undefined:'本段播放中断，候场已清空；检查后可以重新点播。');if(error?.name!=='AbortError'){el('status').textContent='播放未完成，请检查节目后重试。';onError(error);if(isClip(clip)||isPublishing())failBackToChat(clip,own);}}
   return false;
  }
 }
 // 才艺片段或直播中的节目播不出来：观众页不能一直停在「正在准备这一幕」。短暂停一下，回聊天画面，才艺片段再补一句圆场话。
 let failSerial=0;
 function failBackToChat(clip,own){
  (clock.setTimeout||((fn,ms)=>globalThis.setTimeout?.(fn,ms)))(()=>{
   if(disposed||own!==revision||!isActive()||activeStates.has(player.getState().state))return;
   onComplete({status:'failed',id:clip.id});if(isClip(clip))onSay(stageClipSaying('fail',failSerial++),'fail');
  },STAGE_CLIP_FAIL_RETURN_MS);
 }
 // A gift takes its film when she promises it, so the place is held while she says thank you.
 // The gift names no dance: the films take turns.
 const filmReady=c=>isFilm(c)&&!isDisabled(c.id)&&verified(c)&&(!isPublishing()||getOutputReadiness(c.id).ready);
 function applyDisabledClips(ids,{persist=false}={}){
  if(disposed)return;
  disabledSet=new Set(Array.isArray(ids)?ids.filter(x=>typeof x==='string'):[]);
  if(persist){try{localStorage.setItem(DISABLED_CLIPS_KEY,JSON.stringify([...disabledSet]));}catch{}}
  let removed=false;
  for(let i=queue.length-1;i>=0;i--)if(isDisabled(queue[i].clipId)){queue.splice(i,1);removed=true;}
  if(removed)drawQueue();
  const s=player.getState();if(!activeStates.has(s.state)||!isDisabled(s.id))return;
  revision++;player.stop('host-stop');draw();requestNotice('该节目已在才艺视频后台屏蔽，本次播放已停止。');
  if(queue.length)waitForStage();else onComplete({status:'stopped',id:s.id});
 }
 const onStorage=e=>{if(!disposed&&e?.key===DISABLED_CLIPS_KEY)applyDisabledClips(savedDisabledClips());};
 globalThis.addEventListener?.('storage',onStorage);
 function offerGiftFilm({minor=false,performer=null}={}){
  if(disposed||!supported||filmPolicy.refusal({source:'gift',minor}))return null;
  if(lastGiftFilmAt!==null&&clock.now()-lastGiftFilmAt<giftGapMs)return null;
  if(queue.some(entry=>!entry.host&&isFilm(getShortTheatreClip(entry.clipId))))return null;
  const allFilms=SHORT_THEATRE_CLIPS.filter(filmReady);
  if(!allFilms.length)return null;
  const matched=performer?allFilms.filter(c=>(c.performer||'xijie')===performer):[];
  const films=matched.length?matched:allFilms;
  const ordered=performer==='ajing'&&films.length>1&&films.every(c=>!filmPlayCount.get(c.id))?[...films].sort((a,b)=>(a.id==='film-short-legs'?-1:b.id==='film-short-legs'?1:0)):films;
  const clip=useFilmShuffle&&!(performer==='ajing'&&ordered!==films)?pickNextFilm(films):ordered[(ordered.findIndex(c=>c.id===lastFilmId)+1)%ordered.length];
  if(!clip)return null;
  markFilm(clip,'gift');
  return {clipId:clip.id,title:clip.title,performer:clip.performer||'xijie'};
 }
 // Paid for, so it goes ahead of free requests and waits for the stage rather than cutting a song.
 function startGiftFilm({clipId,requester='海友'}={}){
  const clip=getShortTheatreClip(clipId);
  if(disposed||!isFilm(clip)||isDisabled(clipId)||!filmPolicy.snapshot().open)return false;
  const showing=activeStates.has(player.getState().state);
  const credit=danceCredit(requester);
  if(!showing&&canStart()&&stageOpen()){void play(clipId,{credit});return true;}
  queue.unshift({clipId,title:clip.title,requester,credit,paid:true,viewers:new Set([`gift:${requester}`])});drawQueue();
  if(!showing)waitForStage();
  return true;
 }
 const pianoReady=c=>c?.kind==='piano'&&!isDisabled(c.id)&&verified(c)&&(!isPublishing()||getOutputReadiness(c.id).ready);
 function offerGiftPiano({minor=false}={}){
  if(disposed||!supported||minor)return null;
  if(lastGiftPianoAt!==null&&clock.now()-lastGiftPianoAt<15000)return null;
  if(queue.some(entry=>getShortTheatreClip(entry.clipId)?.kind==='piano'))return null;
  const piano=SHORT_THEATRE_CLIPS.find(pianoReady);
  if(!piano)return null;
  lastGiftPianoAt=clock.now();
  return {clipId:piano.id,title:piano.title};
 }
 function startGiftPiano({clipId='piano-tidal-nocturne',requester='海友'}={}){
  const clip=getShortTheatreClip(clipId);
  if(disposed||clip?.kind!=='piano'||isDisabled(clipId)||!verified(clip))return false;
  const showing=activeStates.has(player.getState().state);
  if(!showing&&canStart()&&stageOpen()){void play(clipId);return true;}
  queue.unshift({clipId,title:clip.title,requester,credit:null,paid:true,viewers:new Set([`gift:${requester}`])});drawQueue();
  if(!showing)waitForStage();
  return true;
 }
 function stop(reason='host-stop'){revision++;clearQueue(player.getState().state==='ended'?'这一轮演完了，回去聊聊。':'演出已停止，候场也已清空。');player.stop(reason);draw();}
 el('play').addEventListener('click',()=>void play(el('clip').value||SHORT_THEATRE_CLIPS[0]?.id));el('pause').addEventListener('click',()=>player.pause());el('resume').addEventListener('click',()=>{Promise.resolve(player.resume()).catch(onError);});el('stop').addEventListener('click',()=>stop());el('clip').addEventListener('change',()=>draw());
 el('clear-queue')?.addEventListener('click',()=>clearQueue('候场已清空，正在演出的这一段继续。'));
 el('films-open')?.addEventListener('change',()=>setFilmsOpen(el('films-open').checked));
 let healthInFlight=false,lastHealthAt=clock.now();
 function refreshHealth(){
  if(disposed||healthInFlight)return;
  healthInFlight=true;lastHealthAt=clock.now();
  void fetch('/api/health').then(r=>r.json()).then(h=>{if(disposed)return;supported=h.features?.shortTheatre===true;serviceClips=Array.isArray(h.features?.shortTheatreClips)?h.features.shortTheatreClips:[];if(Array.isArray(h.features?.disabledClips))applyDisabledClips(h.features.disabledClips,{persist:true});supportChecked=true;draw();}).catch(()=>{if(!disposed){supportChecked=true;draw();}}).finally(()=>{healthInFlight=false;});
 }
 refreshHealth();
 // ---- 才艺片段：观众点、自动放映、礼物、点赞目标、下班都从这里放 ----
 const currentHour=typeof stageClipRules.hour==='function'?stageClipRules.hour:typeof beijingHour==='function'?()=>beijingHour():()=>23;
 const allowedAtHour=typeof stageClipAllowedAtHour==='function'?stageClipAllowedAtHour:()=>true;
 const timeRule=typeof stageClipTimeRule==='function'?stageClipTimeRule:()=>null;
 const autoAllowed=typeof stageClipAutoAllowed==='function'?stageClipAutoAllowed:id=>id!=='show-off-work'&&id!=='show-sleep-now';
 const clipOk=c=>isClip(c)&&!isDisabled(c.id)&&verified(c)&&(!isPublishing()||getOutputReadiness(c.id).ready);
 const availableClips=(groups,longOnly=false,{excludeManualOnly=false}={})=>{const hour=currentHour(),list=SHORT_THEATRE_CLIPS.filter(c=>clipOk(c)&&allowedAtHour(c.id,hour)&&(!excludeManualOnly||autoAllowed(c.id)));return longOnly?stageClipLongIds(list,groups):stageClipIds(list,groups);};
 // 不点名的请求和自动放映只从不短于 18 秒的片子里挑；《下班》《现在，睡觉》移出自动轮播与随机抽选池（仅限点名或真实下播触发）。
 const poolIds=(pool,{excludeManualOnly=true}={})=>{const groups=STAGE_CLIP_POOLS[pool]||[];if(STAGE_CLIP_LONG_ONLY_POOLS.includes(pool))return availableClips(groups,true,{excludeManualOnly});if(STAGE_CLIP_LONG_FIRST_POOLS.includes(pool)){const long=availableClips(groups,true,{excludeManualOnly});return long.length?long:availableClips(groups,false,{excludeManualOnly});}return availableClips(groups,false,{excludeManualOnly});};
 const clipNotice=(text,silent)=>{if(silent)return;requestNotice(text);onNotice(text);};
 function stageClipCredit({pool='request',silent=false,requester='海友'}={}){
  if(/^献给/u.test(String(requester||''))&&giftSenderName(requester)==='这位海友')requester='这位海友';
  if(pool==='like')return '点赞目标达成';
  if(pool==='gift'||pool==='giftFallback')return /^献给/u.test(String(requester||''))?danceCredit(requester):`${giftSenderName(requester)} 送礼加演`;
  if(pool==='signoff')return '下班收工礼';
  if(silent||pool==='auto')return '自动轮播';
  if(/^献给/u.test(String(requester||'')))return danceCredit(requester);
  const safe=giftSenderName(requester);
  return safe&&safe!=='大家'?`${safe} 点播`:'观众点播';
 }
 function playOrWait(clipId,{requester='海友',credit=null,front=false,say:sayIt=false,paid=false}={}){
  const clip=getShortTheatreClip(clipId),showing=activeStates.has(player.getState().state);
  if(!showing&&canStart()&&stageOpen()){void play(clipId,{credit});return 'started';}
  warmClipMedia(clipId);
  const entry={clipId,title:clip.title,requester,credit,stage:true,paid:Boolean(paid),say:sayIt,queuedAt:clock.now(),viewers:new Set([`stage:${requester}`])};
  if(front)queue.unshift(entry);else queue.push(entry);drawQueue();if(!showing)waitForStage();return 'queued';
 }
 // 谢礼等「不要重复」的组先挑没放过的；自动轮播（auto）及房间自有触发（silent，如节目单兜底）严守 30 分钟冷却，全部放过就返回 null 绝不硬重播。
 const freshPoolIds=pool=>poolIds(pool).filter(id=>!clipSched.repeated(id));
 function pickFrom(pool,fallback,{silent=false}={}){
  const ids=freshPoolIds(pool);
  if(ids.length)return clipSched.pick(ids);
  if(pool==='auto'||silent)return fallback?clipSched.pick(freshPoolIds(fallback)):null;
  if(fallback){const fb=freshPoolIds(fallback);return clipSched.pick(fb.length?fb:poolIds(fallback));}
  return clipSched.pick(poolIds(pool));
 }
 /** 观众点（clipId）或不点名（pool）；受 45 秒间隔和 30 分钟不重复约束。silent：房间自己的触发，不在聊天里回话。 */
 function requestStageClip({clipId=null,pool='request',silent=false,requester='海友'}={}){
  if(disposed||!supported)return {status:'none'};
  if(queue.some(entry=>entry.stage)){say('busy',silent);return {status:'blocked',reason:'busy'};}
  if(activeStates.has(player.getState().state)||clipSched.blocked()==='busy'){clipNotice(STAGE_CLIP_NOTICES.busy,silent);say('busy',silent);return {status:'blocked',reason:'busy'};}
  if(clipSched.blocked()==='gap'){clipNotice(STAGE_CLIP_NOTICES.gap,silent);say('gap',silent);return {status:'blocked',reason:'gap'};}
  let id=clipId;
  if(id){
   if(isDisabled(id)){clipNotice(STAGE_CLIP_NOTICES.none,silent);return {status:'none'};}
   if(!clipOk(getShortTheatreClip(id)))return {status:'none'};
   if(!allowedAtHour(id,currentHour())){const rule=timeRule(id);clipNotice(rule?.notice||STAGE_CLIP_NOTICES.none,silent);say('time:'+id,silent);return {status:'blocked',reason:'time'};}
   if(clipSched.repeated(id)){clipNotice(STAGE_CLIP_NOTICES.repeat,silent);say('repeat',silent);return {status:'blocked',reason:'repeat'};}
  }
  else id=pickFrom(pool,pool==='dance'?'request':null,{silent});
  if(!id){clipNotice(STAGE_CLIP_NOTICES.none,silent);return {status:'none'};}
  return {status:playOrWait(id,{requester,credit:stageClipCredit({pool,silent,requester}),say:!silent}),clipId:id};
 }
 // 礼物和点赞目标：必须有回应，不受 45 秒间隔限制，但一条一条放。
 function startGiftClip({pool='gift',requester='海友'}={}){
  if(disposed||!supported)return false;
  const id=pickFrom(pool==='like'?'like':pool,pool==='gift'?'giftFallback':null);if(!id)return false;
  playOrWait(id,{requester,credit:stageClipCredit({pool,requester}),front:true,paid:true});return true;
 }
 // 下班：闪身步。能放就放，不看间隔和重复；片源没准备好返回 false，下班流程自己接着走。
 function startSignoffClip(){
  if(disposed||!supported)return false;
  const id=availableClips(STAGE_CLIP_POOLS.signoff)[0];if(!id)return false;
  playOrWait(id,{requester:'大家',credit:stageClipCredit({pool:'signoff'}),front:true});return true;
 }
 // 日常动作（如每 40 分钟喝口水缓一下）：不当才艺计入 45s/10min 冷却，仅在舞台空闲且未屏蔽时播放。
 function startDailyRoutine(clipId='routine-drink-water'){
  if(disposed||!supported||isDisabled(clipId))return false;
  const clip=getShortTheatreClip(clipId);
  if(!isRoutine(clip)||!verified(clip)||(isPublishing()&&!getOutputReadiness(clipId).ready))return false;
  if(activeStates.has(player.getState().state)||queue.length||!canStart()||!stageOpen())return false;
  void play(clipId,{credit:'喝口水缓一下'});return true;
 }
 draw();drawFilms();return {requestStageClip,startDailyRoutine,hasWaiting:()=>queue.length>0,stageClipPending:()=>stageEntry()?.clipId||null,stageClipOverdue:()=>{const entry=stageEntry();return Boolean(entry)&&!activeStates.has(player.getState().state)&&stageAge(entry)>=clipSched.waitLimitMs;},startGiftClip,startSignoffClip,stageClipsReady:groups=>availableClips(groups||['gag','nag','cute','duo','dance','thanks','signoff']).length>0,stageClipAutoDue:opts=>(stageClipRules.autoOn??STAGE_CLIP_AUTO_ON_AIR)&&supported&&clipSched.autoDue(opts)&&freshPoolIds('auto').length>0,markStageClipAuto:()=>clipSched.markAuto(),stageClipState:()=>clipSched.snapshot(),getState:()=>({...player.getState(),queue:queueSummary(),...(currentCredit?{credit:currentCredit}:{})}),getOutputReadiness,isBusy:()=>activeStates.has(player.getState().state),play,previewFilm,stop,setFilmsOpen,filmState:()=>filmPolicy.snapshot(),offerGiftFilm,startGiftFilm,offerGiftPiano,startGiftPiano,disabledClips:()=>[...disabledSet],setDisabledClips:ids=>applyDisabledClips(ids,{persist:true}),
  /** The request words of the film whose turn it is (they take turns, never the same twice running), or null when none is ready. */
  /** 为什么现在放不了舞蹈成片：'none' 一支也没准备好，或 spent / giftOnly / closed / minor / gap；能放返回 null。「跳个舞」据此改放才艺片段。 */
  filmBlocked({minor=false,source='danmaku'}={}){
   const films=SHORT_THEATRE_CLIPS.filter(filmReady);
   if(!films.length)return 'none';
   const why=filmPolicy.refusal({source,minor});if(why)return why;
   const gapBlocked=source==='gift'?lastGiftFilmAt!==null&&clock.now()-lastGiftFilmAt<giftGapMs:filmGapClosed(films[0]);
   return gapBlocked?'gap':null;
  },
  nextFilmCommand({performer=null}={}){
   const allFilms=SHORT_THEATRE_CLIPS.filter(filmReady);
   if(!allFilms.length)return null;
   const matched=performer?allFilms.filter(c=>(c.performer||'xijie')===performer):[];
   const films=matched.length?matched:allFilms;
   const ordered=performer==='ajing'&&films.length>1&&films.every(c=>!filmPlayCount.get(c.id))?[...films].sort((a,b)=>(a.id==='film-short-legs'?-1:b.id==='film-short-legs'?1:0)):null;
   const clip=ordered?ordered[0]:pickNextFilm(films);
   return clip?clip.command||`跳 ${clip.title}`:null;
  },
  filmAutoDue({sinceChatMs=Infinity,idleRoomMs=0}={}){
   if(disposed||!supported||!Number.isFinite(filmAutoMs)||clock.now()<nextFilmAutoAt)return false;
   if(activeStates.has(player.getState().state)||queue.length||clipSched.gapLeftMs()>0)return false;
   if(sinceChatMs<chatQuietMs||(Number.isFinite(filmMaxQuietMs)&&idleRoomMs>filmMaxQuietMs))return false;
   if(filmPolicy.refusal({source:'danmaku'}))return false;
   const clip=pickNextFilm(SHORT_THEATRE_CLIPS.filter(filmReady),{freshOnly:true});
   return Boolean(clip)&&!filmGapClosed(clip);
  },
  peekAutoFilm(){
   const films=SHORT_THEATRE_CLIPS.filter(filmReady);
   const clip=pickNextFilm(films,{freshOnly:true});
   return clip&&!filmGapClosed(clip)&&!filmPolicy.refusal({source:'danmaku'})?{...clip}:null;
  },
  markFilmAuto(){if(Number.isFinite(filmAutoMs))nextFilmAutoAt=clock.now()+nextFilmAutoSpan();},
  startAutoFilm(clipId=null){
   if(disposed||!supported||activeStates.has(player.getState().state)||queue.length||!canStart()||!stageOpen())return false;
   if(filmPolicy.refusal({source:'danmaku'}))return false;
   const films=SHORT_THEATRE_CLIPS.filter(filmReady);
   const clip=(clipId?films.find(f=>f.id===clipId&&(!filmLastAt.has(f.id)||clock.now()-filmLastAt.get(f.id)>=filmAutoRepeatMs)):null)||pickNextFilm(films,{freshOnly:true});
   if(!clip||filmGapClosed(clip))return false;
   markFilm(clip,'danmaku');void play(clip.id,{credit:'中场随机舞蹈'});return true;
  },
  routeMessage(event){
  if(disposed)return false;
  const c=resolveShortTheatreCommand(event?.text??event?.comment?.text);if(!c)return false;
  const id=[event?.id,event?.messageId,event?.queueId].find(value=>typeof value==='string'&&value)||null;
  if(id){if(seenCommands.has(id))return true;seenCommands.add(id);if(seenCommands.size>256)seenCommands.delete(seenCommands.values().next().value);}
  let targetId=c.clipId,clip=getShortTheatreClip(targetId);const current=player.getState();
  if(!clip||isDisabled(targetId)){const text='这段节目正在调整中，先换个节目吧。';requestNotice(text);onNotice(text);return true;}
  if(isPublishing()&&!getOutputReadiness(targetId).ready){requestNotice('这段的新版本尚未接入当前输出服务，先继续当前节目。');return true;}
  const showing=activeStates.has(current.state),viewerKey=String(event?.viewerKey||''),giftUnlocked=/^local:(?:献舞|心愿池)/u.test(viewerKey),goalUnlocked=/^local:(?:点赞目标|投票结果)/u.test(viewerKey),filmSource=giftUnlocked?'gift':'danmaku';
  if(isFilm(clip)&&roomOwnReq(viewerKey)&&!giftUnlocked&&viewerKey!=='local:下班'&&filmLastAt.has(clip.id)&&clock.now()-filmLastAt.get(clip.id)<filmAutoRepeatMs){
   const picked=pickNextFilm(SHORT_THEATRE_CLIPS.filter(filmReady),{freshOnly:true});
   if(picked){clip=picked;targetId=clip.id;}
   else if(!giftUnlocked){if(goalUnlocked)startGiftClip({pool:'like',requester:event?.displayName||'大家'});return true;}
  }
  if(isFilm(clip)&&!(showing&&current.id===clip.id)){const why=filmPolicy.refusal({source:filmSource,minor:isMinor(event?.displayName||event?.user?.nickname||'')});if(why){if(giftUnlocked||goalUnlocked){startGiftClip({pool:giftUnlocked?'giftFallback':'like',requester:event?.displayName||'大家'});return true;}requestNotice(FILM_REFUSALS[why]);onNotice(FILM_REFUSALS[why]);return true;}}
  const gapClosed=filmSource==='gift'?lastGiftFilmAt!==null&&clock.now()-lastGiftFilmAt<giftGapMs:filmGapClosed(clip);
  if(gapClosed&&!(showing&&current.id===clip.id)){if(giftUnlocked||goalUnlocked){startGiftClip({pool:giftUnlocked?'giftFallback':'like',requester:event?.displayName||'大家'});return true;}const text=`刚放过一支舞蹈 MV，约 ${Math.ceil((lastFilmAt+gapOf(clip)-clock.now())/60000)} 分钟后可以再点。`;requestNotice(text);onNotice(text);return true;}
  if(showing||!canStart()||!stageOpen()){
   if(!verified(clip)){requestNotice(showing?'这段节目还在备演，先一起看完当前这一段。':'这段节目还在备演。');return true;}
   if(showing&&current.id===clip.id&&!giftUnlocked){requestNotice(`《${clip.title}》${current.state==='paused'?'已暂停，继续后一起看':'正在演出，一起看到片尾吧'}。`);return true;}
   const viewer=String(event?.viewerKey||event?.displayName||event?.user?.nickname||'anonymous').slice(0,160),requester=String(event?.displayName||event?.user?.nickname||'海友').replace(/[\r\n\u0000-\u001f]/gu,'').slice(0,32)||'海友';
   const prior=!giftUnlocked&&queue.find(entry=>entry.viewers.has(viewer));
   if(prior){requestNotice(`已经为你留好了《${prior.title}》，不用重复点。`);return true;}
   let entry=!giftUnlocked&&queue.find(entry=>entry.clipId===clip.id);
   if(entry){if(entry.viewers.size<64)entry.viewers.add(viewer);requestNotice(`已合并到《${clip.title}》的点播，当前 ${entry.viewers.size} 位海友一起等。`);}
   else if(queue.length>=4&&!giftUnlocked){requestNotice('候场已经排满四段，先一起看完，再来点下一段。');return true;}
   else{entry={clipId:clip.id,title:clip.title,requester,credit:filmCredit(clip,requester),viewers:new Set([viewer])};if(giftUnlocked)queue.unshift(entry);else queue.push(entry);markFilm(clip,filmSource);requestNotice(`收到 ${requester} 的点播，《${clip.title}》排在候场第 ${giftUnlocked?1:queue.length} 位。`);}
   drawQueue();if(!showing)waitForStage();return true;
  }
  markFilm(clip,filmSource);void play(targetId,{credit:filmCredit(clip,event?.displayName||event?.user?.nickname||'')});return true;
 },dispose(){if(disposed)return;disposed=true;revision++;globalThis.removeEventListener?.('storage',onStorage);if(waiting)clock.clearInterval(waiting);waiting=null;clearQueue();player.dispose();seenCommands.clear();}};
}

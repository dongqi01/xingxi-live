import {createSongRequestQueue,parseSongRequest,isSongAudioUrl,matchReadySong,songTitleKey,SONG_GAP_MS} from './song-requests.js';
import {createDanceRequests} from './dance-requests.js';
import {songLine,startKind,finishKind,waitWords,catalogLineKind} from './singing-lines.js';
import {singingTitle,excerptRange,shortSongRange,deriveSingingStyle,normalizePerformanceMap} from './singing-style.js';
import {createSongDesk,createProgressChime} from './song-desk.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={resolving:'找歌中',generating:'制作唱声',preparing:'准备中','waiting-for-render':'等待制作',needs_selection:'请选择版本',queued:'等待登台',starting:'准备登台',playing:'正在演唱',finished:'已唱完',unavailable:'待备歌',failed:'需重试',stopped:'已停止',skipped:'已跳过',removed:'已移除',merged:'已合并'};
const reasons={source_search_not_configured:'联网找歌需要先连接 DeepSeek',source_search_auth:'DeepSeek 搜索认证未通过，请检查模型连接',source_search_unavailable:'联网搜索暂时未成功，可以稍后重试',source_not_found:'联网搜索没有找到匹配的完整歌曲',source_login_required:'已找到歌曲，但音源平台要求登录或验证，暂时无法自动获取',source_region_unavailable:'已找到歌曲，但音源平台限制了当前地区的访问',source_access_blocked:'平台暂未允许公开音频访问，可以稍后重试',source_exhausted:'已尝试多个来源，暂时仍未取得完整可用音源',source_tools_missing:'本机找歌工具尚未安装完整',source_download_failed:'已找到歌曲，但这次未能取得完整音源',source_invalid:'音源未通过曲名、完整时长或解码检查',source_cancelled:'这次找歌已停止',source_missing:'还缺这首歌的可用音源',voice_model_not_ready:'专用唱声环境准备中',instrumental_only:'器乐曲可以跳舞，暂无主唱',character_cover_required:'尚未制作阿鲸唱声',lookup_timeout:'制作仍需时间，请稍后刷新',lookup_failed:'查找失败，可重新尝试',render_failed:'这首歌这次没制作成功，可以稍后重试',render_resource_busy:'电脑内存或显存暂时紧张，稍后再试一次',render_queue_full:'制作队列暂满',audio_unavailable:'歌曲音轨没能载入',playback_failed:'播放出错',viewer_already_queued:'你的上一首还在队列里',cooldown:'稍等一会儿再点下一首',queue_full:'当前点歌队列已满',duplicate_message:'这条点歌已经收到',disabled:'点歌暂时关闭'};
export const audienceRequestMarkup=`<details class="show-section audience-requests"><summary>点播队列与曲目 <span data-ref="song-count">等待点歌</span></summary><p>在聊天框说「唱一首 9420」或「随机点歌」即可点歌。已备好的歌会进入演唱队列。只有本机能制作唱声时，缺歌才会尝试找音源。</p><p data-ref="song-feedback" role="status">点歌已就绪，直接在聊天框告诉阿鲸想听什么。</p><div class="show-buttons" aria-label="当前演唱控制"><button data-ref="song-random" class="outline-light">随机唱一首</button><button data-ref="song-pause" class="outline-light" disabled>暂停演唱</button><button data-ref="song-stop" class="outline-light" disabled>停止演唱</button><button data-ref="song-skip" class="outline-light">跳过当前</button></div><div data-ref="song-list" class="request-list" aria-live="polite"></div><details><summary>曲库与接歌设置</summary><div class="show-buttons"><button data-ref="song-autoplay" class="outline-light">暂停自动接歌</button><button data-ref="song-next" class="outline-light">播放下一首</button><button data-ref="song-library" class="outline-light">刷新可唱曲目</button></div><p data-ref="song-engine">点击刷新查看当前准备进度。</p><div data-ref="song-catalog" class="song-catalog"></div></details><details><summary>点播测试</summary><div class="show-fields"><label>点播观众<input data-ref="song-viewer" value="本地海友" maxlength="40"></label><label>测试弹幕<input data-ref="song-command" placeholder="唱一首 9420 / 随机点歌 / 跳 小短腿舞" maxlength="140"></label></div><button data-ref="song-send" class="outline-light">发送测试弹幕</button></details></details>`;

// 2026-11-21 「能不能唱」: a song whose original vocal sits below SING_LOW_F0_HZ (median pitch) or runs above SING_FAST_BPM,
// or whose title says rap / DJ / 嗨曲 / 串烧 / 加速, is turned down politely before she sings it.
export const SING_LOW_F0_HZ=125,SING_FAST_BPM=150;
const FAST_TITLE=/说唱|rap|\bdj\b|dj版|嗨曲|串烧|加速|快嘴|freestyle/iu;
export function createAudiencePerformance({container,el,scene,music,selectProgramme,selectPerformance=()=>{},getAudioContext,report=()=>{},onNotice=()=>{},onIdle=()=>{},isProgrammeBusy=()=>false,canChime=()=>true,routeTestMessage=null,getSongMix=null,autoPlay=true,narrate=null,resolveTimeoutMs=150*1000,songGapMs=0}){
  let disposed=false,lease=null,loadedLease=null,loadController=null,loading=false,paused=false,controlEpoch=0,serial=0,latestState=null,dances=null;
  let streakShown=false;
  // V39 点歌台: what each making job last said (status, the title the server recognised, seconds left), for the sign on the viewer page.
  const jobInfo=new Map(),desk=createSongDesk(),chimer=createProgressChime();
  const queueTold=new Set();
  let waitingForProgramme=false,manualDeferred=false,resumeReservation=null,idleAfterNaturalEnd=false,idleCheckQueued=false;
  // Only tiny rehearsal/fixture blobs stay in JS RAM; multi-megabyte WAV stems stream from local disk on replay.
  const MAX_CACHE_BYTES=1024*1024,cache=new Map();let cacheBytes=0;
  // V27: what Ajing says around requests (singing-lines.js). Lines queue one after
  // another and are spoken only while no song plays; the feed always gets them.
  let speaking=Promise.resolve(),readyTitles=[];const turns=new Map(),learning=new Set(),learned=new Set();
  // V39: the song list as GET /api/songs gave it (titles, aliases, which are ready) and whether this computer can
  // make a new song at all (engine.ready; null while unknown).
  let catalog={tracks:[],engineReady:null,loaded:false,at:0},catalogLoading=null,suggestTurn=Math.floor(Math.random()*997);const answeredAt=new Map();
  const singingNow=()=>['playing','starting','buffering'].includes(music.getState().state);
  // Without a narrator (tests, rehearsal) requests keep their plain status notices.
  let catalogTurn=0,askTurn=0,pickBag=[];const recentSung=[];
  const STALE_LINE_MS=15000;let picked=null;
  function rememberSung(title){
    const k=songTitleKey(title);if(!k)return;
    const idx=recentSung.indexOf(k);if(idx>=0)recentSung.splice(idx,1);
    recentSung.push(k);while(recentSung.length>8)recentSung.shift();
  }
  function pickRandomTitle(list){
    if(!list.length)return '';
    if(list.length===1){rememberSung(list[0]);return list[0];}
    const activeKeys=new Set((latestState?.requests||[]).filter(r=>['resolving','generating','preparing','waiting-for-render','queued','starting','playing'].includes(r.status)).map(r=>songTitleKey(r.song?.title||r.title)).filter(Boolean));
    const recentLimit=Math.min(recentSung.length,Math.max(1,list.length-1)),recentSet=new Set(recentSung.slice(-recentLimit));
    const fresh=list.filter(t=>{const k=songTitleKey(t);return !activeKeys.has(k)&&!recentSet.has(k);});
    const unqueued=fresh.length?fresh:list.filter(t=>!activeKeys.has(songTitleKey(t)));
    const candidates=unqueued.length?unqueued:list,allowed=new Set(candidates);
    pickBag=pickBag.filter(t=>allowed.has(t));
    if(!pickBag.length){
      pickBag=[...candidates];
      for(let i=pickBag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pickBag[i],pickBag[j]]=[pickBag[j],pickBag[i]];}
    }
    const chosen=pickBag.pop();rememberSung(chosen);return chosen;
  }
  // retries: a line that must not be lost (a dance thank-you) waits for a busy
  // narrator, e.g. a greeting that started the moment the dance ended.
  function say(kind,vars={},{spoken=true,always=false,retries=0,every=1500}={}){
    if(!narrate&&!always)return speaking;
    const index=turns.get(kind)||0;turns.set(kind,index+1);const line=songLine(kind,vars,index);onNotice(line.text);
    if(spoken&&narrate&&!singingNow()){
      const attempt=left=>Promise.resolve().then(()=>narrate(line)).catch(()=>left>0&&!disposed?new Promise(resolve=>setTimeout(resolve,every)).then(()=>singingNow()||disposed?undefined:attempt(left-1)):undefined);
      // Lines queue behind each other; one whose moment has passed is dropped when its turn
      // comes (viewer-view rehearsal 2026-11-05: "《9420》唱最好听的那段" was said after the song).
      const issued=Date.now(),run=()=>singingNow()||disposed||Date.now()-issued>STALE_LINE_MS?undefined:attempt(retries);speaking=speaking.then(run,run);
    }
    return speaking;
  }
  const settled=(promise,ms)=>Promise.race([promise,new Promise(resolve=>setTimeout(resolve,ms))]);
  async function loadCatalog(maxAgeMs=0){
    if(catalog.loaded&&maxAgeMs>0&&Date.now()-catalog.at<maxAgeMs)return catalog;
    if(catalogLoading)return catalogLoading;
    const loading=(async()=>{
      try{
        const response=await fetch('/api/songs',{signal:AbortSignal.timeout(25000)});if(!response.ok)return catalog;
        const value=await response.json();if(!Array.isArray(value.tracks))return catalog;
        const tracks=value.tracks.filter(track=>track&&typeof track==='object');
        readyTitles=[...new Set(tracks.filter(t=>(t.featured??t.singReady)&&t.kind!=='instrumental').map(t=>String(t.title||'').slice(0,40)).filter(Boolean))];
        catalog={tracks,engineReady:typeof value.engine?.ready==='boolean'?value.engine.ready:null,loaded:true,at:Date.now()};
      }catch{}
      return catalog;
    })();
    catalogLoading=loading;const done=()=>{if(catalogLoading===loading)catalogLoading=null;};void loading.then(done,done);return loading;
  }
  async function loadReadyTitles(){await loadCatalog();return readyTitles;}
  // Three songs she can sing now, a different three each time she is asked.
  function suggestions(){const list=readyTitles;if(list.length<=3)return [...list];const start=(suggestTurn++*3)%list.length;return [...list.slice(start),...list.slice(0,start)].slice(0,3);}
  // V39 (first live show 2026-11-10: four song requests, no answer a viewer could see or hear). An answer to a
  // request used to be dropped when she was mid-sentence, which in a full room is nearly always: it now waits up to
  // 8 s for a gap. One viewer hears the same kind of answer at most once every 6 s; a repeat goes to the feed only.
  const ANSWER={retries:16,every:500},ANSWER_GAP_MS=6000,CATALOG_FRESH_MS=8000;
  function answer(message,kind,vars={},options={}){
    const viewer=message?.viewerKey?`${message.viewerKey}|${kind}`:'',now=Date.now(),last=answeredAt.get(viewer),spoken=!viewer||last===undefined||now-last>=ANSWER_GAP_MS;
    if(spoken&&viewer){answeredAt.delete(viewer);answeredAt.set(viewer,now);while(answeredAt.size>500)answeredAt.delete(answeredAt.keys().next().value);}
    return say(kind,vars,{...ANSWER,...options,spoken});
  }
  // A computer without the singing engine cannot learn a song; one that also has no ready song cannot sing at all.
  const cannotLearn=()=>catalog.loaded&&catalog.engineReady===false;
  // 「这首还不会」 and three songs she can sing. What the viewer typed as a title is never said or shown: it may be
  // words she must not say, sent as a song title to make her say them.
  // She never talks over a song, so a 「不会」 given while she sings is said after it (tellDeclined), once, when no
  // other song is waiting to start; after ten minutes it is no longer worth saying.
  let declinedWhileSinging=0;
  function decline(message,kind='notFound'){if(singingNow())declinedWhileSinging=Date.now();return answer(message,cannotLearn()&&!readyTitles.length?'noSongs':kind,{list:suggestions()});}
  function tellDeclined(){
    if(!declinedWhileSinging||!narrate||queue.getState().requests.some(request=>request.status==='queued'))return;
    const fresh=Date.now()-declinedWhileSinging<600000;declinedWhileSinging=0;if(!fresh)return;
    void loadCatalog(CATALOG_FRESH_MS).then(()=>{if(!disposed&&readyTitles.length)say('notFoundLate',{list:suggestions()},ANSWER);});
  }
  async function stageMapFor(song,signal){try{const response=await fetch(`/api/songs/performance?id=${encodeURIComponent(song.id)}`,{signal});return response.ok?normalizePerformanceMap((await response.json()).map):null;}catch(error){if(error?.name==='AbortError')throw error;return null;}}
  async function post(url,data,signal){const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal});const result=await response.json();if(!response.ok)throw Error(result.error||'点播连接失败');return result;}
  // feed: the same notice without the title a viewer typed (the feed may be on screen; the panel is the operator's).
  function notice(message,feed=message){el('song-feedback').textContent=message;onNotice(feed);}
  function render(state){
    latestState=state;if(paused||disposed)idleAfterNaturalEnd=false;
    // The queue stopped itself after several songs in a row that would not play: the director desk says why (the panel only).
    if(state.pauseReason==='failure_streak'){if(!streakShown){streakShown=true;const last=[...state.requests].reverse().find(r=>r.status==='failed');el('song-feedback').textContent=`连续 ${state.failureStreak} 首歌都没放出来，已暂停自动接歌。原因：${reasons[last?.reason]||'音轨或播放出错'}。查清后点「恢复自动接歌」。`;}}else streakShown=false;el('song-count').textContent=`${state.pendingCount} 首待演 · ${state.missingCount} 首待备`;
    el('song-autoplay').textContent=state.autoPlay?'暂停自动接歌':'恢复自动接歌';
    const hasLease=!!lease&&state.activeRequestId===lease.requestId;
    el('song-pause').disabled=!hasLease;el('song-stop').disabled=!hasLease;el('song-pause').textContent=hasLease&&(paused||music.getState().state==='paused')?'继续演唱':'暂停演唱';
    // 2026-11-21: waiting songs in the order she will sing them (turns by viewer), the rest as they came.
    const rank=r=>r.status==='starting'||r.status==='playing'?0:Number.isFinite(r.position)?r.position:1e6;
    const visible=state.requests.filter(r=>!['removed','merged'].includes(r.status)).slice(-24).sort((a,b)=>rank(a)-rank(b));
    const label=r=>lease?.requestId===r.requestId&&waitingForProgramme?'等待游戏局间':lease?.requestId===r.requestId&&(paused||music.getState().state==='paused')?'暂停中':r.song?.mixMode==='ktv'&&r.status==='playing'?'KTV合唱中':labels[r.status]||'等待中';
    el('song-list').innerHTML=visible.length?visible.map(r=>`<article class="request-item"><div><strong>${escape(r.song?.title||r.title)}${r.song?.artist?` · ${escape(r.song.artist)}`:''}</strong><small>${escape(r.displayName)}${r.requesterCount>1?` 等 ${r.requesterCount} 位海友`:''} · ${label(r)}${Number.isFinite(r.position)?` · 排第 ${r.position} 首`:''}</small><small>${escape(r.song?.sourceLabel||r.progressMessage||reasons[r.reason]||'')}</small></div><div>${r.status==='needs_selection'?(r.candidates||[]).map(c=>`<button class="outline-light" data-song-action="choose" data-request="${escape(r.requestId)}" data-song="${escape(c.id)}">${escape(c.title)} · ${escape(c.artist)}</button>`).join(''):['unavailable','failed','stopped'].includes(r.status)?`<button class="outline-light" data-song-action="retry" data-request="${escape(r.requestId)}">重试</button>`:''}${!['finished','skipped'].includes(r.status)?`<button class="outline-light" data-song-action="remove" data-request="${escape(r.requestId)}">移除</button>`:''}</div></article>`).join(''):'<p class="request-empty">还没有点歌。第一位海友会出现在这里。</p>';
    checkNaturalIdle();
  }
  // 2026-11-21 早场播主「不现学，记下来」: a viewer's request plays only a curated song (lib/song-api.mjs curated()); anything
  // else is written to the wish list for after the show. The director's own requests (local:) may still learn a new song.
  async function resolveSong(query,{signal,requestId,selectedSong,wantsFull=false,onProgress,viewerKey='',displayName=''}){
    // 2026-11-21 播主改了方向：「唱歌还是支持随意点歌，只是我们需要做好检验机制」. Curated-only is off; the check is in prepareLease.
    const curatedOnly=false;void viewerKey;
    let result=await post('/api/songs/resolve',{query,...(selectedSong?{selectedId:selectedSong.id}:{}),...(wantsFull?{wantsFull:true}:{}),...(curatedOnly?{curatedOnly:true,requester:String(displayName||'').slice(0,40)}:{})},signal);
    if(result.status!=='generating')return result;
    if(!learning.has(query)){learning.add(query);say('learning',{},ANSWER);}
    const id=result.job.id;let previousProgress='';
    // A job that waits for the singing card tells the viewer how many are ahead and about how long, once, in a ready-made line.
    const tellQueue=()=>{const waiting=result.queue||result.job?.queue;if(waiting?.ahead>0&&!queueTold.has(id)){queueTold.add(id);while(queueTold.size>200)queueTold.delete(queueTold.values().next().value);say('waitTurn',{n:waiting.ahead,w:waitWords(waiting.etaSeconds)},ANSWER);}};
    while(!signal.aborted&&!disposed){
      tellQueue();noteJob(requestId,result);chime(requestId);
      const sourceStage=['searching','downloading','verifying'].includes(result.job?.status||result.status);
      onProgress(sourceStage?'resolving':'generating',result.message||'正在制作唱声');
      const progress=result.message||'正在制作唱声';if(progress!==previousProgress){previousProgress=progress;notice(`《${query}》${progress}，准备好后会进入演唱队列。`,`这首歌${progress}，准备好后会进入演唱队列。`);}
      await new Promise((resolve,reject)=>{const done=()=>{signal.removeEventListener('abort',abort);resolve();},timer=setTimeout(done,1800),abort=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);reject(new DOMException('已取消','AbortError'));};signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});
      const response=await fetch(`/api/songs/jobs/${encodeURIComponent(id)}`,{signal});result=await response.json();
      if(!response.ok)return {status:'unavailable',reason:'lookup_failed'};
      if(result.status==='ready'){learning.delete(query);if(result.song?.id)learned.add(result.song.id);void loadReadyTitles();return {status:'found',song:result.song};}
      if(['failed','cancelled'].includes(result.status)){learning.delete(query);return {status:'unavailable',reason:result.reason||(result.status==='cancelled'?'cancelled':'render_failed')};}
    }
    return {status:'unavailable',reason:'cancelled'};
  }
  function noteJob(requestId,result){
    if(!requestId)return;const job=result?.job||result||{};
    jobInfo.set(requestId,{status:job.status,title:typeof job.title==='string'?job.title:'',etaSeconds:Number.isFinite(job.queue?.etaSeconds)?job.queue.etaSeconds:Number.isFinite(job.etaSeconds)?job.etaSeconds:null,at:Date.now()});chimer.note(requestId);
    while(jobInfo.size>100)jobInfo.delete(jobInfo.keys().next().value);
  }
  // V39: a song that is still being made after this long gets one line of progress (singing-lines.js learnProgress),
  // said only while she is not talking and no letter waits, so it never takes a viewer's answer's place.
  function chime(requestId){
    if(!narrate||singingNow()||disposed||!canChime()||!chimer.due(requestId))return;
    say('learnProgress',{},{retries:0});
  }
  const queue=createSongRequestQueue({enabled:true,autoPlay,resolveSong,onChange:render,onReady:()=>playNext(false),onError:report,resolveTimeoutMs,songGapMs});
  render(queue.getState());
  function isIdle(){return !!latestState&&!disposed&&!paused&&!lease&&!loading&&!dances?.isDancing()&&!dances?.getState().pending.length&&(!latestState.autoPlay||latestState.pendingCount===0);}
  function checkNaturalIdle(){
    if(!idleAfterNaturalEnd||idleCheckQueued)return;idleCheckQueued=true;
    queueMicrotask(()=>{idleCheckQueued=false;if(!idleAfterNaturalEnd||!isIdle())return;idleAfterNaturalEnd=false;onIdle();});
  }
  function naturalEnd(){if(paused||disposed)return;idleAfterNaturalEnd=true;checkNaturalIdle();}
  async function audioFile(url,name,signal,kind,version){
    if(!isSongAudioUrl(url,kind))throw Error('歌曲音轨地址无效');
    const cacheKey=`${version}|${url}`;
    if(cache.has(cacheKey)){const check=await fetch(url,{method:'HEAD',redirect:'error',signal});if(signal.aborted||disposed)throw new DOMException('已取消','AbortError');if(check.ok)return cache.get(cacheKey);cacheBytes-=cache.get(cacheKey).size;cache.delete(cacheKey);throw Error(`${name}已过期，请刷新曲目后重试`);}
    const response=await fetch(url,{redirect:'error',signal});if(!response.ok)throw Error(`${name}尚未就绪`);
    if(Number(response.headers?.get?.('Content-Length'))>120*1024*1024)throw Error('曲目文件过大');
    // Read into memory, then make the Blob: response.blob() streams a large body to Chrome's blob store on disk, and on a
    // computer whose system drive is nearly full that fails as 「Failed to fetch」 (2026-11-10: 3.8 GB free on C:, every
    // song failed with 「KTV三条音轨未能完整准备好」 while the same bytes read fine as an ArrayBuffer).
    const blob=typeof response.arrayBuffer==='function'?new Blob([await response.arrayBuffer()],{type:response.headers?.get?.('Content-Type')||'audio/wav'}):await response.blob();if(blob.size>120*1024*1024)throw Error('曲目文件过大');if(signal.aborted||disposed)throw new DOMException('已取消','AbortError');
    const file=new File([blob],name,{type:blob.type});
    if(file.size<=MAX_CACHE_BYTES){
      while(cache.size&&cacheBytes+file.size>MAX_CACHE_BYTES){const [key,value]=cache.entries().next().value;cache.delete(key);cacheBytes-=value.size;}
      cache.set(cacheKey,file);cacheBytes+=file.size;
    }
    return file;
  }
  async function playNext(manual=true){
    if(disposed)return;
    if(isProgrammeBusy()){if(manual){manualDeferred=true;notice('本局正在进行，点歌已保留；标记局间后再播放。');}return;}
    manualDeferred=false;
    if(manual)paused=false;
    if(lease){if(manual)return resumeCurrent();return;}
    if(loading||paused||dances?.isDancing())return;
    const next=queue.startNext({manual});if(!next){if(manual)notice('还没有制作完成的可唱曲目，待备歌不会用原唱代替。');return;}
    lease=next;return prepareLease(next);
  }
  function holdForProgramme(){waitingForProgramme=true;notice('当前节目正在进行，曲目已保留，等节目结束后再开唱。');render(queue.getState());}
  async function prepareLease(next){
    if(disposed||lease!==next||loading)return;
    // 2026-11-21 播主：「这种歌很奇怪，唱不来的就阔以不唱了」. Her singing voice is made for Chinese: a song whose title is in
    // Japanese kana or Korean hangul (《親愛なるあなたは火葬》 came out badly, a viewer said 「好难听」) is skipped with a line.
    // 2026-11-21 播主：「有些太低应、太奇怪或者节奏太快直接委婉拒绝」. Checked from the made song (sourceMedianF0Hz, bpm, title);
    // no data, no refusal. The director's own requests are not checked. A refused song goes on the wish list with why.
    const refusal=next.director?null:await singCheck(next.song);if(disposed||lease!==next||loading)return;
    if(refusal){lease=null;loadedLease=null;queue.skip(next.requestId,{advance:true});void say(refusal.kind,{t:next.song?.title||'',list:suggestions()},ANSWER);void post('/api/songs/wish',{query:String(next.song?.title||'').slice(0,80),requester:String(next.displayName||'').slice(0,40),reason:refusal.reason}).catch(()=>{});return;}
    if(isProgrammeBusy()){holdForProgramme();return;}
    waitingForProgramme=false;loading=true;loadController=new AbortController();const controller=loadController,signal=controller.signal;
    render(queue.getState());
    try{
      await getAudioContext();if(disposed||lease!==next||signal.aborted)return;
      if(isProgrammeBusy()){holdForProgramme();return;}
      const ktv=next.song.mixMode==='ktv';
      const tracks=ktv?[[next.song.instrumentalUrl,'instrumental','伴奏'],[next.song.vocalUrl,'vocal','AI伴唱'],[next.song.originalVocalUrl,'original','原唱']]:[[next.song.audioUrl,'mix','阿鲸试唱'],[next.song.vocalUrl,'vocal','阿鲸人声']];
      const version=tracks.map(([url])=>url).join('|');
      const fetchStems=async activeSignal=>{
        const out=[];
        for(const [url,kind,label]of tracks)out.push(await audioFile(url,`${next.song.title}${next.song.artist?` · ${next.song.artist}`:''} · ${label}.wav`,activeSignal,kind,version));
        return out;
      };
      let [map,[file,vocalFile,originalVocalFile]]=await Promise.all([stageMapFor(next.song,signal),fetchStems(signal)]);
      // The stage map, requested style and "唱一段" range ride with the transport frames.
      const excerpt=next.song.excerpt?null:next.excerpt?excerptRange(map,next.song.duration):shortSongRange(map,next.song.duration,next.wantsFull?90:undefined),style=deriveSingingStyle({singingStyle:next.style,bpm:next.song.bpm,performance:map});
      if(disposed||lease!==next||signal.aborted)return;
      if(isProgrammeBusy()){holdForProgramme();return;}
      if(Number.isFinite(next.song.bpm)&&next.song.bpm>=40&&next.song.bpm<=240)el('bpm').value=String(next.song.bpm);
      if(!Number.isFinite(Number(el('bpm').value))||Number(el('bpm').value)<40||Number(el('bpm').value)>240)el('bpm').value='90';
      el('offset').value=String(Number.isFinite(next.song.beatOffset)?next.song.beatOffset:0);el('mouth-mode').value='none';
      if(!paused)selectProgramme('music');selectPerformance('singing');
      await music.load({file,vocalFile,...(ktv?{originalVocalFile,mixMode:'ktv',songId:next.song.id,songTitle:next.song.title,vocalRegister:next.song.vocalRegister||null,leadOnly:next.song.leadOnly===true,songMixOverride:getSongMix?.(next.song)||null,mixDefaults:next.song.mixDefaults,reloadStems:async reloadSignal=>{const [inst,ai,orig]=await fetchStems(reloadSignal);return {instrumental:inst,ai,original:orig};}}:{}),...(Number.isFinite(next.song.gainDb)?{gainDb:next.song.gainDb}:{}),bpm:Number(el('bpm').value),beatOffset:Number(el('offset').value),signal,singingStyle:next.style||null,performance:map,...(excerpt?{excerpt}:{})});
      file=vocalFile=originalVocalFile=null;
      if(disposed||lease!==next||signal.aborted)return;
      loadedLease=next;if(paused)return;if(isProgrammeBusy()){holdForProgramme();return;}
      // One line before the song (spoken, then the music starts); at most 9 s. If she
      // is finishing a gift thank-you, the line waits a little instead of being skipped.
      // A song she picked herself ("唱两句") says so in its one start line: a separate line said before
      // the song loaded was still playing when the show paused the chat, and held up the next ones.
      const own=picked&&picked.title===next.song.title&&Date.now()-picked.at<120000;if(own)picked=null;
      // V39: the song is not what the viewer typed (one character off, or only part of its name): the line says which
      // song she took it for, by the library's title.
      const guessed=!own&&!learned.has(next.song.id)&&(next.guessed===true||typeof next.title==='string'&&!!next.title&&songTitleKey(next.title)!==songTitleKey(next.song.title));
      await settled(say(own?'startPicked':guessed?'startGuessed':startKind({learned:learned.has(next.song.id),style:next.style||(['gentle','lively'].includes(style)?style:null),excerpt:!!excerpt,wantsFull:next.wantsFull===true,clipOnly:Boolean(next.song.excerpt)}),{t:next.song.title,who:next.displayName},{retries:4}),9000);learned.delete(next.song.id);
      if(disposed||lease!==next||signal.aborted||paused)return;if(isProgrammeBusy()){holdForProgramme();return;}
      await music.play();
      if(lease===next&&!paused&&!signal.aborted){rememberSung(next.song.title);queue.markPlaying(next.requestId,next.playbackToken);const versionTitle=`《${next.song.title}》${next.song.artist?`（${next.song.artist}）`:''}`;notice(ktv?`${next.displayName} 点的${versionTitle}KTV合唱开始了，可调整伴奏、原唱和AI音量。`:`唱给 ${next.displayName} 的${versionTitle}开始了。${next.song.provisional?'当前为过渡声线试唱。':''}`);}
    }catch(error){const failed=lease===next&&!(paused&&error.name==='AbortError');if(failed){lease=null;loadedLease=null;}controller.abort();if(failed){queue.fail(next.requestId,next.playbackToken,'audio_unavailable');if(error.name!=='AbortError'){if(queue.getState().pauseReason!=='failure_streak')notice(next.song.mixMode==='ktv'?'KTV三条音轨未能完整准备好，本首未播放，已跳过，继续下一首。':'本首歌曲未能准备好，已跳过，继续下一首。');report(error);void say('failed',{list:suggestions()},ANSWER);}}}
    finally{if(loadController===controller){loading=false;loadController=null;checkNaturalIdle();}}
  }
  async function resumeCurrent(){
    if(disposed||!lease)return;
    if(isProgrammeBusy()){if(paused)manualDeferred=true;holdForProgramme();return;}
    paused=false;const next=lease;if(loading||resumeReservation===next)return;
    if(loadedLease!==next)return prepareLease(next);
    waitingForProgramme=false;resumeReservation=next;
    try{await getAudioContext();if(disposed||paused||lease!==next)return;if(isProgrammeBusy()){holdForProgramme();return;}selectProgramme('music');await music.play();if(lease===next&&!paused)queue.markPlaying(next.requestId,next.playbackToken);}
    catch(error){if(lease===next&&!(paused&&error.name==='AbortError')){lease=null;loadedLease=null;queue.fail(next.requestId,next.playbackToken,'playback_failed');if(error.name!=='AbortError')report(error);}}
    finally{if(resumeReservation===next)resumeReservation=null;}
  }
  function hasCurrentSong(){return !disposed&&!!lease;}
  async function resumeSong(){if(!hasCurrentSong())return false;await resumeCurrent();return true;}
  function getSongPauseState(){return paused;}
  function interrupt(reason='host'){
    controlEpoch++;paused=true;waitingForProgramme=false;manualDeferred=false;resumeReservation=null;loadController?.abort();loadController=null;loading=false;const previous=lease;lease=null;loadedLease=null;queue.pauseAutoplay(reason);if(previous)queue.stop(previous.requestId,previous.playbackToken);dances?.stop();music.pause();
  }
  function stopCurrentRemote(){
    if(!lease)return false;
    controlEpoch++;waitingForProgramme=false;manualDeferred=false;resumeReservation=null;loadController?.abort();loadController=null;loading=false;
    const previous=lease;lease=null;loadedLease=null;music.stop();queue.stop(previous.requestId,previous.playbackToken);
    if(!queue.getState().requests.some(r=>r.status==='queued')){paused=false;queue.setAutoPlay(true);}
    else{paused=true;queue.pauseAutoplay('remote_stop');}
    notice('已停止当前演唱，回到聊天。');return true;
  }
  function resumeAutoPlay(){
    if(disposed)return false;
    paused=false;queue.setEnabled(true);queue.setAutoPlay(true);
    if(lease)void resumeCurrent();else void playNext(false);
    void dances?.resume();notice('观众点歌已开启，准备好的曲目会按队列自动接歌。');return true;
  }
  function pauseCurrent(){
    controlEpoch++;paused=true;manualDeferred=false;queue.pauseAutoplay('paused');dances?.pause({silent:true});
    // Loading is already silent. Keep that decode alive; the paused gate in
    // prepareLease prevents late playback without discarding its reservation.
    if(!(lease&&loadedLease!==lease&&music.getState().state==='loading'))music.pause();
    render(queue.getState());
  }
  function onMusicState(value){
    // A reserved request may still be downloading while the transport owns the
    // previous song. Programme changes can pause that old media synchronously.
    if(!lease||loadedLease!==lease)return;
    if(value.state==='playing'&&loadedLease===lease&&!paused){queue.markPlaying(lease.requestId,lease.playbackToken);render(queue.getState());}
    else if(value.state==='paused'){paused=true;queue.pauseAutoplay('paused');render(queue.getState());}
    else if(value.state==='ended'){const previous=lease;if(!queue.finish(previous.requestId,previous.playbackToken))return;lease=null;loadedLease=null;void say(/^献给/u.test(previous.displayName||'')?'finishDedicated':finishKind({style:previous.style,excerpt:!!previous.excerpt,clip:!!previous.song?.excerpt}),{t:previous.song?.title,who:String(previous.displayName||'').replace(/^献给/u,'')});tellDeclined();void dances?.maybeStart();naturalEnd();}
    else if(['stopped','idle','error'].includes(value.state)){
      // A song that broke is skipped, not paused: the queue goes on with the next one (an operator's stop still pauses).
      controlEpoch++;if(value.state!=='error')paused=true;loadController?.abort();loadController=null;loading=false;const previous=lease;lease=null;loadedLease=null;dances?.stop();
      if(value.state==='error'){queue.fail(previous.requestId,previous.playbackToken,'playback_failed');if(narrate)void say('failed',{list:suggestions()},ANSWER);}else queue.stop(previous.requestId,previous.playbackToken);
    }
  }
  // V39: every request ends in something a viewer can hear. settle() answers what the queue made of it.
  const cantSingTitle=title=>/[\u3040-\u30ff\u31f0-\u31ff\uac00-\ud7af\u1100-\u11ff]/u.test(String(title||''));
  let blockCache={at:0,keys:new Set()};
  const blockKey=value=>String(value||'').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  async function blockedTitles(){if(Date.now()-blockCache.at<60000)return blockCache.keys;try{const value=await (await fetch('/api/songs/blocklist')).json();blockCache={at:Date.now(),keys:new Set((value?.titles||[]).map(blockKey))};}catch{blockCache={at:Date.now(),keys:blockCache.keys};}return blockCache.keys;}
  async function singCheck(song){
    const title=String(song?.title||'');
    if(cantSingTitle(title))return {kind:'cantSing',reason:'日韩歌'};
    if((await blockedTitles()).has(blockKey(title)))return {kind:'cantSing',reason:'屏蔽表'};
    if(Number.isFinite(song?.sourceMedianF0Hz)&&song.sourceMedianF0Hz<SING_LOW_F0_HZ)return {kind:'tooLow',reason:'调太低'};
    // 2026-11-24 通宵场复盘：「点歌小幸运」被当成节奏太快拒了。曲库自动估的节拍常是实际的两倍（《小幸运》估 158，实际约 79；
    // 《稻香》《红色高跟鞋》《那些年》《小半》《演员》也一样），估出来的（tempoSource 'estimated'）不拿来判太快。
    if(Number.isFinite(song?.bpm)&&song.bpm>SING_FAST_BPM&&song.tempoSource!=='estimated'||FAST_TITLE.test(title))return {kind:'tooFast',reason:'节奏太快'};
    return null;
  }
  function submit(message,request,{manual,epoch,afterMiss=false}){return queue.handleMessage(message,{manual,afterMiss,...(request?{request}:{})}).then(result=>settle(message,result,{manual,epoch}));}
  function settle(message,result,{manual,epoch,chosen=false}){
    if(disposed)return;
    if(!result.accepted){
      notice(result.reason==='song_required'?'告诉阿鲸具体歌名，例如「唱一首 9420」。':reasons[result.reason]||'这次点歌暂未加入队列');
      const kind={viewer_already_queued:'oneAtATime',viewer_queue_full:'perViewerFull',cooldown:'wait',queue_full:'queueFull',song_supporter_limit:'queueFull'}[result.reason];if(kind)answer(message,kind,kind==='perViewerFull'?{n:result.held||result.limit||3}:{});
      return;
    }
    const entry=queue.getState().requests.find(request=>request.requestId===result.requestId);
    // A fresh host command is an explicit start, but a lookup completing
    // after a later pause/stop must keep that newer decision in force.
    if(manual&&epoch===controlEpoch&&['queued','resolving','generating','preparing','waiting-for-render'].includes(entry?.status)){
      paused=false;queue.setAutoPlay(true);if(lease)void resumeCurrent();else void playNext(false);
    }
    if(result.status==='unavailable'){
      const why=`已记在本场待备歌清单。${reasons[entry?.reason]||'唱声暂未准备好'}，暂时还不能演唱。`,kind=entry?.reason==='not_practiced'?'notPracticed':entry?.reason==='render_resource_busy'?'busy':/^source_|not_found|lookup_failed|instrumental_only|voice_model_not_ready/.test(entry?.reason||'')?'notFound':'failed';
      notice(`《${entry?.title||'这首歌'}》${why}`,`这首歌${why}`);
      if(entry?.reason==='voice_model_not_ready'){catalog={...catalog,engineReady:false,loaded:true,at:Date.now()};desk.unavailable(message);}
      if(narrate)void loadCatalog(CATALOG_FRESH_MS).then(()=>{if(!disposed)decline(message,entry?.reason==='voice_model_not_ready'&&!readyTitles.length?'unavailable':kind);});
    }
    else if(result.status==='needs_selection'){
      // On air nobody is at the desk to choose, and a request left waiting for a choice holds the room. Versions of
      // one song: she sings one that is ready. Different songs that only contain the words: she names them and asks.
      const options=entry?.candidates||[];
      if(narrate&&!chosen&&options.length&&new Set(options.map(option=>songTitleKey(option.title))).size===1){
        const ready=new Set(catalog.tracks.filter(track=>track.singReady).map(track=>track.id)),choice=options.find(option=>ready.has(option.id))||options[0];
        void queue.chooseSong(entry.requestId,choice.id).then(next=>settle(message,next,{manual,epoch,chosen:true})).catch(report);return;
      }
      if(narrate&&entry){queue.remove(entry.requestId);answer(message,'whichOne',{list:[...new Set(options.map(option=>option.title))].slice(0,3)});return;}
      notice('找到多个版本，请展开「点播队列与曲目」选择想听的版本。');
    }
    else if(result.status==='queued'&&(paused||!queue.getState().autoPlay))notice('歌曲已加入队列；自动接歌已暂停，可在「点播队列与曲目」中恢复。');
    else if(result.status==='queued'&&isProgrammeBusy())notice('歌曲已准备好，等当前节目结束后自动开唱。');
    // Still waiting behind another song: a line in the feed (never over the music).
    // 2026-11-21: the place in the turn order (song-requests.js position), the song being sung counted as ahead.
    if(entry?.status==='queued'&&!result.merged){
      const state=queue.getState(),ahead=(entry.position||1)-1+(state.activeRequestId?1:0),viewer=message.viewerKey;
      const mine=viewer&&!/^local:/u.test(viewer)?state.requests.filter(r=>['resolving','generating','preparing','waiting-for-render','queued'].includes(r.status)&&(r.requesters||[]).some(q=>q.displayName===entry.displayName)).length:0;
      // 2026-11-21: songs are SONG_GAP_MS apart; the receipt says about when this one starts.
      const gap=Number(state.songGapMs)||0,waitSeconds=gap?Math.ceil(((Number(state.nextSongInMs)||0)+Math.max(0,ahead-(state.activeRequestId?1:0))*gap)/1000):0;
      if(waitSeconds>=60&&!/^local:/u.test(String(viewer||'')))say('nextIn',{t:entry.song?.title||entry.title,w:waitWords(waitSeconds)},{spoken:false});
      else if(ahead>0)say(mine>1?'queuedMore':'queued',{t:entry.song?.title||entry.title,n:ahead,k:mine},{spoken:false});
    }
  }
  function handleMessage(message,{manual=false}={}){
    const epoch=controlEpoch;
    if(dances?.handleMessage(message,{manual,onAccepted:()=>{if(manual&&!disposed&&epoch===controlEpoch)paused=false;}}))return true;
    const parsed=parseSongRequest(message.text);if(!parsed)return false;
    // With two dozen ready songs, each answer shows the next few instead of the same first six.
    if(parsed.catalog){void loadCatalog(CATALOG_FRESH_MS).then(({engineReady})=>{
      if(disposed)return;
      const count=readyTitles.length,start=count?(catalogTurn++*6)%count:0;
      answer(message,catalogLineKind(readyTitles,engineReady),{n:count,list:[...readyTitles.slice(start),...readyTitles.slice(0,start)].slice(0,6)},{always:true});
    });return true;}
    // No title ("唱两句""随便唱一首"): she picks the next ready song and sings a part of it; the start line names it.
    // V39: with no song ready on a computer that cannot learn one, she says so instead of asking for a title.
    if(parsed.pick&&narrate){void loadReadyTitles().then(list=>{
      if(disposed||epoch!==controlEpoch)return;if(!list.length){answer(message,catalogLineKind(list,catalog.engineReady));return;}
      const t=pickRandomTitle(list);picked={title:t,viewerKey:String(message.viewerKey||''),at:Date.now()};
      notice(`${message.displayName||'海友'} 的点歌收到啦，正在查曲目。`);
      // 2026-11-20: 「随机点歌完整版」 (the quiet-room rescue) sings the whole song.
      return submit(message,{command:parsed.wantsFull?'唱':'唱一段',title:t,artist:'',query:t,...(parsed.wantsFull?{wantsFull:true}:{excerpt:true}),...(parsed.style?{style:parsed.style}:{})},{manual,epoch,afterMiss:true});
    }).catch(report);return true;}
    if(parsed.requiresSelection&&narrate){void loadReadyTitles().then(list=>{if(!disposed)answer(message,list.length?'askTitle':catalogLineKind(list,catalog.engineReady),{t:list.length?list[askTurn++%list.length]:''});});return true;}
    notice(`${message.displayName||'海友'} 的点歌收到啦，正在查曲目。`);
    if(!narrate){
      if(cannotLearn()){
        const match=matchReadySong(parsed,catalog.tracks);
        if(match.kind==='none'){desk.unavailable(message);notice(`《${parsed.title}》不在已备好的歌里，这台电脑没有唱歌制作环境，现在唱不了。`,'这首歌现在唱不了。');return true;}
      }
      void submit(message,null,{manual,epoch}).catch(report);return true;
    }
    // V39: the words are first compared with the songs that are ready (song-requests.js matchReadySong): 「9421」 is
    // 《9420》, 「預謀」 is 《预谋》. The queue then gets the library's own title.
    void loadCatalog(CATALOG_FRESH_MS).then(async known=>{
      if(disposed||epoch!==controlEpoch)return;
      if(!known.loaded){known=await loadCatalog();if(disposed||epoch!==controlEpoch)return;}
      let match=matchReadySong(parsed,known.tracks);
      // About to say no from a list a few seconds old: look once more, the song may have just arrived.
      if(match.kind==='none'&&cannotLearn()&&Date.now()-known.at>500){known=await loadCatalog();if(disposed||epoch!==controlEpoch)return;match=matchReadySong(parsed,known.tracks);}
      if(match.kind!=='none')return submit(message,{...parsed,title:match.title,query:match.query,...(match.kind==='near'?{guessed:true}:{})},{manual,epoch,afterMiss:true});
      // On a playback-only host a known miss is answered here. A named request still reaches resolve when the list
      // could not load: the server checks the real engine before doing any online work and can return a cached song.
      if(cannotLearn()){desk.unavailable(message);notice(`《${parsed.title}》不在已备好的歌里，这台电脑没有唱歌制作环境，现在唱不了。`,'这首歌现在唱不了。');decline(message);return;}
      return submit(message,null,{manual,epoch});
    }).catch(report);return true;
  }
  async function refreshCatalog(){
    await post('/api/songs/refresh',{});const response=await fetch('/api/songs');if(!response.ok)throw Error('读取曲库失败');const value=await response.json();
    el('song-engine').textContent=`${value.engine?.message||''} ${value.engine?.provisional?'当前参考：阿鲸柔软过渡声线，尚待定稿。':''}`;
    el('song-catalog').innerHTML=(value.tracks||[]).map(t=>`<div><strong>${escape(t.title)}</strong><small>${escape(t.artist)} · ${t.singReady?(t.cover?.mixMode==='ktv'?'KTV合唱已备好':'阿鲸试唱已备好'):t.kind==='instrumental'?'器乐 / 可伴舞':'已有音源 / 待制作唱声'}</small></div>`).join('')||'尚未找到音源';
    for(const entry of queue.getState().requests)if(entry.status==='unavailable'&&entry.reason!=='instrumental_only')void queue.retry(entry.requestId);
  }
  const run=fn=>async()=>{try{await fn();}catch(error){report(error);}};
  el('song-random')?.addEventListener('click',run(async()=>{
    if(disposed)return;const epoch=controlEpoch,list=await loadReadyTitles();
    if(disposed||epoch!==controlEpoch)return;
    if(!list.length){notice('曲库里还没有可直接演唱的歌，请先备歌。');return;}
    const t=pickRandomTitle(list),messageId=`local-random-${++serial}`,message={id:messageId,messageId,viewerKey:`local:导演:${serial}`,displayName:'大家',text:`唱一段 ${t}`};
    picked={title:t,viewerKey:message.viewerKey,at:Date.now()};
    notice(`随机挑了《${t}》，正在准备登台。`);
    await submit(message,{command:'唱一段',title:t,artist:'',query:t,excerpt:true},{manual:true,epoch,afterMiss:true});
  }));
  el('song-autoplay').addEventListener('click',run(async()=>{if(queue.getState().autoPlay&&!paused&&music.getState().state!=='paused'){queue.pauseAutoplay();notice('已暂停自动接歌，正在唱的这首继续。');return;}const epoch=controlEpoch;await getAudioContext();if(disposed||epoch!==controlEpoch)return;paused=false;queue.setEnabled(true);queue.setAutoPlay(true);if(lease)await resumeCurrent();else await playNext(false);if(disposed||epoch!==controlEpoch)return;void dances?.resume();notice('观众点歌已开启，准备好的曲目会按队列自动接歌。');}));
  el('song-next').addEventListener('click',run(()=>playNext(true)));
  el('song-pause').addEventListener('click',run(async()=>{if(!lease)return;if(paused||music.getState().state==='paused'){await resumeCurrent();if(lease&&!waitingForProgramme&&music.getState().state==='playing')notice('继续当前演唱，后续曲目仍由你决定是否自动接歌。');}else{pauseCurrent();notice('演唱已暂停，保留当前位置；舞蹈和自动接歌也已暂停。');}}));
  el('song-stop').addEventListener('click',()=>{if(!lease)return;interrupt('host-stop');music.stop();notice('演唱已停止；需要重唱时，可在这条点歌记录中选择重试。');});
  el('song-skip').addEventListener('click',()=>{if(!lease)return;loadController?.abort();loadController=null;loading=false;const previous=lease;lease=null;loadedLease=null;music.stop();queue.skip(previous.requestId,{advance:true});});
  el('song-library').addEventListener('click',run(refreshCatalog));
  el('song-send').addEventListener('click',()=>{if(disposed)return;const displayName=el('song-viewer').value.trim()||'本地海友',text=el('song-command').value.trim(),messageId=`local-song-${++serial}`,message={id:messageId,messageId,viewerKey:`local:${displayName}`,displayName,text};if(!(routeTestMessage?routeTestMessage(message):handleMessage(message)))notice(routeTestMessage?'试试发送「点歌 9420」「弹钢琴」或「片场 一掌开工」。':'试试发送「点歌 9420」或「点歌《歌名》」。');});
  el('song-command').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();el('song-send').click();}});
  container.addEventListener('click',event=>{const target=event.target.closest?.('[data-song-action]');if(!target)return;const id=target.dataset.request;if(target.dataset.songAction==='retry')void queue.retry(id).catch(report);if(target.dataset.songAction==='choose')void queue.chooseSong(id,target.dataset.song).catch(report);if(target.dataset.songAction==='remove'){if(lease?.requestId===id){interrupt();music.stop();}queue.remove(id);}});
  dances=createDanceRequests({container,el,scene,getAudioContext,selectProgramme,routeTestMessage,isBusy:()=>isProgrammeBusy()||!!lease||loading||['playing','starting','buffering'].includes(music.getState().state),onFinish:done=>{
    // V28: every dance ends with a breath and one short line: a viewer's own request is
    // thanked, a dedication (献给…) named, a programme dance (poll, rotation, sign-off,
    // like goal) only breathes, and an 8-second reference dance barely does.
    // A ten-second gift show has already been thanked; a line after each one would only hold up the next.
    if(done?.dance&&!done.excerpt){
      // V30: a replica is danced by the maid dancer; Ajing comes back as the host, no panting.
      const t=done.dance.title.replace(/^原创·/u,''),who=String(done.displayName||''),light=done.dance.shortDance===true,replica=done.dance.sourceType==='video-replica';
      if(!String(done.viewerKey||'').startsWith('local:'))say(replica?'replicaDone':light?'danceDoneLight':'danceDone',{t,who},{retries:4});
      else if(/^献给/u.test(who))say(replica?'replicaDedicated':'danceDedicated',{t,who:who.replace(/^献给/u,'')},{retries:4});
      else say(replica?'replicaRest':light?'danceRestLight':'danceRest',{t},{retries:4});
    }
    void playNext(false);naturalEnd();},onNotice:notice,report});
  // V29 sign-off & room activity: count only shows on stage or actively queued to play (never background searches/renders or paused queue items, which would paralyse chat/polls/clips).
  function pendingShows(){const queueOpen=Boolean(latestState?.autoPlay&&!paused);return (lease||loading?1:0)+(dances?.isDancing()?1:0)+(dances?.getState().pending.length||0)+(latestState?.requests||[]).filter(r=>r.requestId!==lease?.requestId&&(['starting','playing'].includes(r.status)||queueOpen&&r.status==='queued')).length;}
  // 「立即下班」: stop what is on stage and drop every waiting song and dance; the queue stays open.
  function clearShows(){if(disposed)return;if(lease){interrupt('signoff');music.stop();}for(const r of queue.getState().requests)queue.remove(r.requestId);dances?.clear();paused=false;queue.setAutoPlay(true);}
  return {handleMessage,warmCatalog:()=>loadCatalog(CATALOG_FRESH_MS),readySongCount:()=>catalog.loaded?readyTitles.length:null,matchReadyCatalogSong:ask=>{if(!ask)return null;if(!catalog.loaded){void loadCatalog(CATALOG_FRESH_MS);return null;}const hit=matchReadySong(ask,catalog.tracks.filter(t=>t?.kind!=='instrumental'));return hit.kind==='exact'||ask.bare&&!ask.short&&hit.kind==='near'?hit:null;},suggestSongs:()=>catalog.loaded?suggestions():[],queueGiftShow:show=>dances.queueExcerpt(show),canQueueGiftShow:()=>pendingShows()===0&&!paused&&!dances.getState().paused,onMusicState,interrupt,stopCurrentRemote,resumeAutoPlay,isIdle,hasCurrentSong,pendingShows,clearShows,resumeSong,getSongPauseState,resumeWaiting(){if(manualDeferred)void playNext(true);else if(waitingForProgramme&&!paused&&lease)void resumeCurrent();else void playNext(false);void dances?.maybeStart();},stopDance(){dances.stop();paused=false;},isDancing:()=>dances.isDancing(),danceFrame:()=>dances.getFrame(),songDesk:()=>desk.update(queue.getState({includePrivate:true}).requests,jobInfo),pause:pauseCurrent,getState:()=>queue.getState(),refreshCatalog,summary(){const active=latestState?.requests.find(r=>r.requestId===latestState.activeRequestId),next=latestState?.requests.find(r=>r.status==='queued');return {current:active?{title:singingTitle(active.song?.title||active.title,{style:active.style,excerpt:active.excerpt}),requester:active.displayName,count:active.requesterCount,learning:['resolving','generating','preparing','waiting-for-render'].includes(active.status),mixMode:active.song?.mixMode||'legacy',sourceLabel:active.song?.sourceLabel||''}:null,next:next?{title:next.song?.title||next.title,requester:next.displayName,mixMode:next.song?.mixMode||'legacy',sourceLabel:next.song?.sourceLabel||''}:null,pendingCount:latestState?.pendingCount||0};},dispose(){disposed=true;interrupt();dances.dispose();queue.dispose();cache.clear();}};
}

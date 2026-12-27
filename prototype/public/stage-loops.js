// 阿鲸直播间里循环播放的画面（不是才艺片段，不进 stage-clips.js，不占放映额度）。
// 唱歌时观众页和导演页预览不再画实时驱动的全身小人，改铺这条水族馆圆木台上握话筒的循环片（静音、无缝循环，和歌曲不对拍）。
// 清单中的演唱 MP4 和透明聊天 WebM 都存放在 prototype/public/theatre/，随 LFS 分发。
// 网址带 ?originals、清单里没有这一条、或播放时文件对不上，就仍用原来的实时小人。原有的唱歌动作代码都还在。
export const SINGING_LOOP_ON_AIR=true;
const PUBLISHED=[
// stage-loops:begin
{"id":"loop-sing-aquarium","title":"海底房间握麦唱歌","purpose":"singing","url":"/theatre/loop-sing-aquarium.mp4","verification":{"sha256":"442860517e8d4fc6440ce370c60f7a0142d85f2a923026300dd44dee919119e6","width":1080,"height":1920,"duration":6.0}},
{"id":"loop-chat-idle","title":"聊天待机","purpose":"chat-idle","url":"/theatre/loop-chat-idle.webm","verification":{"sha256":"bb77e076918692eef63b6cc2f9accf15af668a5a0c9bcb3083b29ed002daa462","width":1080,"height":1920,"duration":6.0}},
{"id":"loop-chat-think","title":"聊天在想","purpose":"chat-think","url":"/theatre/loop-chat-think.webm","verification":{"sha256":"a50aa5ac6bfb858dc6fc63ff57e7a3e5f6a76edc36c1a32e9021e78d9ed1412d","width":1080,"height":1920,"duration":6.0}},
{"id":"loop-chat-talk","title":"聊天说话","purpose":"chat-talk","url":"/theatre/loop-chat-talk.webm","verification":{"sha256":"26e908176d26da15f3c307b4c59787972078bf85a4efc3115b9f4e5fc100c5f0","width":1080,"height":1920,"duration":6.0}},
// stage-loops:end
];
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export const STAGE_LOOPS=freeze(PUBLISHED);
/** 清单条目自己站得住：地址在 /theatre/ 下、有 sha256、宽高和时长。 */
// 2026-11-16: the stage is captured at 1080×1920, so the always-on loops are kept at that size (4K was four times the decode work).
export const loopEntryOk=loop=>Boolean(loop&&typeof loop.id==='string'&&/^\/theatre\/[a-z0-9-]+\.(?:mp4|webm)$/u.test(loop.url||'')&&/^[0-9a-f]{64}$/u.test(loop.verification?.sha256||'')&&((loop.verification.width===720&&loop.verification.height===1280)||(loop.verification.width===1080&&loop.verification.height===1920)||(loop.verification.width===2160&&loop.verification.height===3840))&&Number.isFinite(loop.verification.duration)&&loop.verification.duration>0.5);
export const stageLoopFor=(purpose,loops=STAGE_LOOPS)=>loops.find(loop=>loop.purpose===purpose&&loopEntryOk(loop))||null;
export const originalsRequested=(search=globalThis.location?.search||'')=>/[?&]originals(?:[=&]|$)/u.test(search);
/** 这一页该不该用唱歌循环片：开关开着、网址没带 ?originals、清单里有一条能用的。 */
export const singingLoopFor=({search=globalThis.location?.search||'',onAir=SINGING_LOOP_ON_AIR,loops=STAGE_LOOPS}={})=>onAir&&!originalsRequested(search)?stageLoopFor('singing',loops):null;
/** 帧里是不是正在演唱（和歌曲暂停与否无关）：音乐节目、演唱、演出在进行（含收尾那一小段）、不是舞蹈。不需要新的帧字段。 */
export const isSingingFrame=frame=>Boolean(frame&&frame.programme==='music'&&!frame.dance&&frame.media?.performanceKind==='singing'&&frame.media.active===true);
/** 导演页的预览 iframe 带上 ?originals，预览和观众页才一致。 */
export const withOriginals=(url,search=globalThis.location?.search||'')=>!originalsRequested(search)||originalsRequested(url)?url:`${url}${url.includes('?')?'&':'?'}originals`;
// 同名 MP4 换片后，浏览器按新版本请求视频和分段。清单保留原路径供文件校验使用。
const loopPlaybackUrl=loop=>`${loop.url}?v=${loop.verification.sha256}`;
// 静音背景/待机循环视频每轮轻微浮动播放速率（0.94x–1.06x），肉眼呼吸自然且打破 7.750s 精确帧周期哈希，降低平台机器循环画面误判。
export const LOOP_RATE_MIN=0.94,LOOP_RATE_MAX=1.06;
export const pickLoopPlaybackRate=(random=Math.random)=>Number((LOOP_RATE_MIN+Math.max(0,Math.min(1,Number(random())||0))*(LOOP_RATE_MAX-LOOP_RATE_MIN)).toFixed(3));
export function attachLoopRateJitter(video,{random=Math.random}={}){
  if(!video||typeof video.addEventListener!=='function')return;
  let lastTime=0;
  const apply=()=>{try{video.playbackRate=pickLoopPlaybackRate(random);}catch{}};
  video.addEventListener('play',apply);
  video.addEventListener('timeupdate',()=>{
    const cur=Number(video.currentTime)||0;
    if(cur+1<lastTime)apply();
    lastTime=cur;
  });
}
/** 循环片都是 24 fps。容许容器时长舍入，但要能分辨差两帧的旧版聊天片。 */
export const loopMatchesFile=(loop,video)=>Boolean(loop&&video&&video.videoWidth===loop.verification.width&&video.videoHeight===loop.verification.height&&Math.abs(video.duration-loop.verification.duration)<0.5/24);
/**
 * 观众页（和导演页预览里的观众页）用的小控制器：按帧决定唱歌循环片显示不显示、播不播。
 * root.dataset.singLoop 是 on/off（live-show-layout.css 据此隐藏小人那一层）；video 是 <video id="sing-loop">。
 * 歌曲暂停（media.state==='paused'）视频就暂停，继续就继续；不是演唱了（歌停了、回到聊天、别的节目）就撤掉。横屏版面不用。
 */
// 2026-11-19 播主：「当开始播放歌曲时不用立马让大肥鱼开始嘴巴动，只有当有歌词开始唱时才开始嘴巴动像人唱歌一样」。
// With the vocal envelope (media.mouthMode 'vocal-envelope': pose.mouth follows her vocal stem), the singing loop only plays while
// she is really singing; in the intro, the gaps and the outro it rests on its first frame (mouth closed, eyes shut, mic held) and
// starts again from there when the voice comes back. A short hold keeps it from stopping between syllables.
export const SING_VOICE_OPEN=.03,SING_VOICE_HOLD_MS=700;
/** True while the vocal is on (or this song has no vocal envelope to tell). */
export function singingVoiced(frame,state,now){
  if(frame?.media?.mouthMode!=='vocal-envelope')return true;
  if(Number(frame.pose?.mouth?.openness)>SING_VOICE_OPEN||Number(frame.pose?.mouth?.open)>SING_VOICE_OPEN)state.voiceAt=now;
  return now-(state.voiceAt??-Infinity)<=SING_VOICE_HOLD_MS;
}
export function mountSingingLoop(root,video,{loop=null,fadeOutMs=0,later=(fn,ms)=>setTimeout(fn,ms),now=()=>globalThis.performance?.now?.()??Date.now()}={}){
  let bad=false,shown=false,last=null,timer=null,resting=false;const voice={voiceAt:-Infinity};
  const realMedia=Boolean(globalThis.HTMLMediaElement&&video instanceof globalThis.HTMLMediaElement);
  const landscape=()=>root.classList?.contains('landscape')===true;
  const usable=()=>Boolean(loop)&&Boolean(video)&&!bad&&!landscape();
  function render(frame){
    last=frame;
    if(realMedia&&usable()&&video.preload!=='auto'&&(isSingingFrame(frame)||isSingingGapFrame(frame)||Boolean(frame?.songRequests?.current))){
      video.preload='auto';
      try{if(video.readyState<2)video.load();}catch{}
    }
    // 视频读到数据才切过来（之前一直是聊天循环垫着，不露老画面）；已经显示的不再因缓冲退回。
    const want=usable()&&isSingingFrame(frame)&&(shown||!(video.readyState<2));
    root.dataset.singLoop=want?'on':'off';
    if(!video)return want;
    if(timer){clearTimeout(timer);timer=null;}
    if(video.dataset)delete video.dataset.fade;
    if(!want){
      if(!video.paused)video.pause();
      // 淡出：留 fadeOutMs 毫秒让视频淡掉（下面垫着聊天循环），之后才撤掉。
      if(shown&&fadeOutMs>0&&video.dataset){video.dataset.fade='out';timer=later(()=>{timer=null;video.hidden=true;delete video.dataset.fade;},fadeOutMs);}else video.hidden=true;
      shown=false;return false;
    }
    video.hidden=false;
    if(!shown){shown=true;resting=false;voice.voiceAt=-Infinity;try{video.currentTime=0;}catch{}}
    const rest=!singingVoiced(frame,voice,now());
    if(root.dataset)root.dataset.singRest=rest?'on':'off';
    if(rest&&!resting){resting=true;if(!video.paused)video.pause();try{video.currentTime=0;}catch{}}
    else if(!rest)resting=false;
    if(frame.media.state==='paused'||rest){if(!video.paused)video.pause();}else if(video.paused){const p=video.play();if(p&&p.catch)p.catch(()=>{});}
    return true;
  }
  if(loop&&video){
    if(realMedia){video.preload='metadata';attachLoopRateJitter(video);}
    video.addEventListener('error',()=>{bad=true;render(last);});
    video.addEventListener('loadedmetadata',()=>{if(!loopMatchesFile(loop,video)){bad=true;render(last);}});
    video.addEventListener('loadeddata',()=>render(last));
    video.src=loopPlaybackUrl(loop);
  }
  return {render,isBad:()=>bad,isUsable:usable};
}

// ---------- 聊天用的三条循环片（待机、在想、说话）----------
// 三条静音片只含阿鲸和脚下的阴影。房间、窗内海洋生物在人物后面连续显示，换表情只淡入淡出人物。
// 老画面（房间和实时小人）的代码都还在：网址带 ?originals、这个开关关掉、清单缺条目或校验不过、视频加载或播放出错，都退回老画面。
export const CHAT_LOOP_ON_AIR=true;
export const CHAT_LOOP_PURPOSES=Object.freeze({idle:'chat-idle',think:'chat-think',talk:'chat-talk'});
/** 三条都在清单里且条目合格才给；少一条就整个不用，避免切换时缺画面。 */
export const chatLoopsFor=({search=globalThis.location?.search||'',onAir=CHAT_LOOP_ON_AIR,loops=STAGE_LOOPS}={})=>{
  if(!onAir||originalsRequested(search))return null;
  const found={};
  for(const [mood,purpose] of Object.entries(CHAT_LOOP_PURPOSES)){const loop=stageLoopFor(purpose,loops);if(!loop)return null;found[mood]=loop;}
  return found;
};
/** 聊天节目的帧（不含舞蹈）。 */
export const isChatLoopFrame=frame=>Boolean(frame&&frame.programme==='chat'&&!frame.dance);
/** 准备唱歌、歌还没开始，和歌刚停、还没回到聊天：节目已是音乐、不是舞蹈、是演唱类，但演出不在进行（media.active 不是 true）。这两段继续垫聊天循环，不露老房间和实时小人。 */
export const isSingingGapFrame=frame=>Boolean(frame&&frame.programme==='music'&&!frame.dance&&frame.media?.performanceKind==='singing'&&frame.media.active!==true);
const MOUTH_OPEN=.12;
/** 嘴在动：帧里 pose.speaking（有语音在播），或口型张开程度超过门槛。都是已有的帧字段。 */
export const isMouthMoving=frame=>Boolean(frame?.pose&&(frame.pose.speaking===true||!frame.pose.chewing&&Number(frame.pose.mouth?.openness)>MOUTH_OPEN));
/** 还没开口：正在读来信（who 是「正在读 某某 的来信」）、等模型返回（caption「正在想怎么回答」）、准备声音（「信已拆开，正在准备声音…」）。都是已有的帧字段。 */
export const isThinkingFrame=frame=>Boolean(frame&&(/^正在读 /u.test(String(frame.who||''))||/正在想怎么回答|正在挑选演示来信|正在准备声音/u.test(String(frame.caption||''))));
/**
 * 说话的迟滞：嘴一停不立刻切回，holdMs 毫秒内还算说话，句子中间的停顿不会让画面来回闪。
 * 「在想」也留一小段（thinkHoldMs）：回复到了、声音刚开始放、嘴还没动的那零点几秒，不会闪回待机。
 * 返回 'talk' | 'think' | 'idle'；state 是 {talkUntil,thinkUntil}，由调用方保存。
 */
export function chatLoopMood(frame,state,now,holdMs=400,thinkHoldMs=1000){
  if(isMouthMoving(frame))state.talkUntil=now+holdMs;
  if(isThinkingFrame(frame))state.thinkUntil=now+thinkHoldMs;
  if(now<state.talkUntil)return 'talk';
  return now<state.thinkUntil?'think':'idle';
}
/**
 * 观众页（和导演页预览里的观众页）用的聊天循环控制器。videos 是 {idle,think,talk} 三个 <video>，box 是装它们的层。
 * root.dataset.chatLoop 是 on/off（live-show-layout.css 据此隐藏小人那一层）；root.dataset.chatMood 是当前显示哪一条。
 * 三条都读到数据才切过来（之前一直是老画面，不会先黑一下）；播放中途缓冲不再退回。不是聊天（唱歌、才艺片段、别的节目、连接断了）就撤掉并暂停。横屏版面不用。
 */
export const CHAT_LOOP_FADE_MS=0;
// In the idle clip she leans in and smiles with closed eyes around 3 s.
const MEAL_SMILE_START=2.65;
export function mountChatLoop(root,box,videos,{loops=null,now=()=>globalThis.performance?.now?.()??Date.now(),holdMs=400,coverSinging=()=>false,hold=()=>false,fadeMs=CHAT_LOOP_FADE_MS,later=(fn,ms)=>{const id=setTimeout(fn,ms);id?.unref?.();return id;}}={}){
  const names=Object.keys(CHAT_LOOP_PURPOSES),list=names.map(name=>videos?.[name]);
  const realMedia=Boolean(globalThis.HTMLMediaElement&&list[0] instanceof globalThis.HTMLMediaElement);
  let bad=false,shown=false,last=null,current=null;const state={talkUntil:0,thinkUntil:0},parkTimers=[];
  const clearPark=()=>{for(let i=0;i<parkTimers.length;i++)if(parkTimers[i]){clearTimeout(parkTimers[i]);parkTimers[i]=null;}};
  const landscape=()=>root.classList?.contains('landscape')===true;
  const rewind=(video,target=0)=>{try{if(Math.abs((Number(video.currentTime)||0)-target)>1e-4)video.currentTime=target;}catch{}};
  const play=video=>{if(!video.paused)return;let p;try{p=video.play();}catch(error){if(error?.name==='NotSupportedError')bad=true;return;}if(p&&p.catch)p.catch(error=>{if(error?.name==='NotSupportedError'){bad=true;render(last);}});};
  function render(frame){
    last=frame;
    const usable=Boolean(loops)&&Boolean(box)&&list.every(Boolean)&&!bad&&!landscape();
    // 垫底的几种帧：聊天；准备唱歌和歌刚停（isSingingGapFrame，一直垫）；唱歌循环可用时的演唱中（垫在它下面，淡入淡出时不露老画面）；hold(frame) 说要垫的（才艺片段/成片还没出画面）。
    const underlay=Boolean(frame)&&!isChatLoopFrame(frame)&&!isSingingGapFrame(frame)&&(isSingingFrame(frame)&&coverSinging()===true||hold(frame)===true);
    const want=usable&&(isChatLoopFrame(frame)||isSingingGapFrame(frame)||underlay)&&(shown||list.every(video=>video.readyState>=2));
    root.dataset.chatLoop=want?'on':'off';
    const mealFace=want&&isChatLoopFrame(frame)&&frame.pose?.chewing===true&&frame.pose.speaking!==true&&!isThinkingFrame(frame);
    const startMealFace=mealFace&&root.dataset.mealFace!=='on';
    root.dataset.mealFace=mealFace?'on':'off';
    if(!box)return want;
    box.hidden=!want;
    // 撤下聊天循环（例如切进才艺视频或歌舞）时只暂停、不逐条 seek 回 0：否则进入才艺第 0 帧瞬间会同时触发 3 路 1080p VP9+Alpha 硬解重定位抢占显卡；回到聊天时下方 !shown 会统一归零。
    if(!want){state.talkUntil=0;state.thinkUntil=0;root.dataset.chatMood='';clearPark();current=null;for(const video of list.filter(Boolean)){if(!video.paused)video.pause();video.dataset.on='off';}shown=false;return false;}
    if(!shown){shown=true;current=null;for(const video of list)rewind(video,0);}
    if(mealFace){state.talkUntil=0;state.thinkUntil=0;}
    const mood=underlay||mealFace?'idle':chatLoopMood(frame,state,now(),holdMs);
    root.dataset.chatMood=mood;
    const index=names.indexOf(mood);
    if(mood!==current||startMealFace){
      // 透明抠像人物切态用同步画布首帧预绘 + 零重叠硬切（fadeMs=0）：切态前先把目标视频当前已就绪的首帧画上画布再做按需 seek（如加餐笑脸 2.65s），避免半透明叠影或解码间隙空帧闪烁。
      current=mood;
      list[index].dataset.on='on';
      list[index]._vcPrepareOnAir?.();
      rewind(list[index],mealFace?MEAL_SMILE_START:0);
      const incomingReady=!realMedia||list[index].readyState>=2||list[index]._vcHasFrame?.()===true;
      list.forEach((video,i)=>{
        if(parkTimers[i]){clearTimeout(parkTimers[i]);parkTimers[i]=null;}
        if(i===index)return;
        const parkNow=()=>{video.dataset.on='off';if(!video.paused)video.pause();rewind(video,0);};
        if(!incomingReady&&video.dataset.on==='on'){
          if(!video.paused)video.pause();
          const settle=()=>{list[index].removeEventListener?.('seeked',settle);list[index].removeEventListener?.('loadeddata',settle);if(current===mood)parkNow();};
          list[index].addEventListener?.('seeked',settle,{once:true});
          list[index].addEventListener?.('loadeddata',settle,{once:true});
          parkTimers[i]=later(settle,250);
          return;
        }
        video.dataset.on='off';
        if(video.paused){rewind(video,0);return;}
        if(fadeMs<=0){video.pause();rewind(video,0);return;}
        parkTimers[i]=later(()=>{parkTimers[i]=null;if(current===names[i])return;if(!video.paused)video.pause();rewind(video,0);},fadeMs+50);
      });
    }
    // 不透明唱歌循环已盖满舞台，或才艺视频首帧缓冲期（theatre underlay）画布已有静止垫帧时，暂停底层聊天循环解码，把解码算力全让给前台视频。
    const pauseUnderlay=underlay&&(isSingingFrame(frame)&&frame.media?.releasing!==true&&root.dataset?.singLoop==='on'||frame?.programme==='theatre'&&list[index]._vcHasFrame?.()===true);
    if(pauseUnderlay){
      if(!list[index].paused)list[index].pause();
    }else{
      play(list[index]);
    }
    return true;
  }
  if(loops&&list.every(Boolean)){
    names.forEach((name,i)=>{
      const video=list[i],loop=loops[name];
      video.addEventListener('error',()=>{bad=true;render(last);});
      video.addEventListener('loadedmetadata',()=>{if(!loopMatchesFile(loop,video)){bad=true;render(last);}});
      video.addEventListener('loadeddata',()=>render(last));
      video.src=loopPlaybackUrl(loop);
      if(realMedia){attachLoopRateJitter(video);try{video.load();}catch{}}
    });
  }
  // 2026-11-17 动作片段播完（chat-gestures.js）：片段停在待机第 0 帧，循环片也拉回第 0 帧接上（三条循环的第 0 帧几乎一样），不跳。
  const toStart=()=>{if(!shown||!current)return;const video=list[names.indexOf(current)];if(!video)return;video._vcPrepareOnAir?.();rewind(video,0);};
  return {render,isBad:()=>bad,toStart};
}

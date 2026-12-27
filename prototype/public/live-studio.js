import {createMusicPlayer,normalizeKtvMix} from './music-player.js';
import {DEFAULT_STAGE_LIGHT,STAGE_LIGHT_SCENES,normalizeStageLight,stageLightScene} from './stage-light-scenes.js';
import {keepAiDancePreviewOnLinks,withAiDancePreview} from './ai-dance-library.js';
import {createPresentationClock} from './presentation-clock.js';
import {OPENING_KEY,openingDue} from './dead-air.js';
import {sampleMusicPresentation,singingStageLine} from './music-presentation.js';
import {referenceDanceCue} from './reference-dance-cue.js';
import {isRecordedDance,originalsAllowed,parseDanceRequest} from './dance-library.js';
import {LIVE_FILM_RULES} from './dance-film-policy.js';
import {STAGE_CLIPS,resolveStageClipCommand} from './stage-clips.js';
import {liveRestarted} from './stage-wallet.js';
import {STAGE_CLIP_NOTICES,STAGE_CLIP_SIGNOFF_LINE,LIVE_STAGE_CLIP_RULES,isRoomOwnRequest,stageClipRulesFromSearch} from './stage-clip-policy.js';
// 2026-11-18 深海灯塔 · 弹幕闯关 replaces 潮汐巡航 as the local game (public/lighthouse-game.js); tide-game.js stays for its tests.
import {createLighthouseGame,parseLighthouseVote,createLighthouseCommentary} from './lighthouse-game.js';
import {mountLighthouseGame} from './lighthouse-game-view.js';
import {createMouthController} from './viseme-sampler.js';
import {audienceRequestMarkup,createAudiencePerformance} from './audience-performance.js';
import {buildDanceRequestMarkup} from './dance-requests.js';
import {LIVE_CAPABILITIES} from './live-capabilities.js';
import {externalGameMarkup,mountExternalGameDirector} from './external-game-director.js';
import {liveCaptionSource} from './live-caption-source.js';
import {comedyMarkup,mountComedyDirector} from './comedy-director.js';
import {resolveComedyCommand} from './comedy-library.js';
import {sampleComedyPose} from './comedy-presentation.js';
import {filmSwitchMarkup,shortTheatreMarkup,mountShortTheatreDirector} from './short-theatre-director.js';
import {songLine} from './singing-lines.js';
import {GIFT_SHOW_FROM_BEAT} from './gift-shows.js';
import {SHORT_THEATRE_CLIPS,getShortTheatreClip,resolveShortTheatreCommand} from './short-theatre-library.js';
import {mountLivePreview} from './live-preview.js';
import {POLL_PRESETS} from './live-poll.js';
import {filmGiftLegend,GIFT_REACTIONS,danceCredit} from './gift-reactions.js';
import {AI_DANCE_CLIPS} from './ai-dance-library.js';
import {mountStoryAutopilotPanel} from './story-autopilot.js';
import {createRemoteRunner} from './remote-runner.js';
// 2026-11-19 观众的话上画面：真弹幕挑过一遍放进画面帧（public/danmaku-float.js），服务器再查一遍、观众页飘一次。
import {DANMAKU_FLOAT_ON_AIR,createFloatFeed} from './danmaku-float.js';

// A song that ends without anyone at the console must not leave the room silent. The song stage can strand itself
// (a failed song pauses the queue for good; a stopped or failed song leaves the stage on 「music」 with the chat
// paused, because the request layer only reports an idle stage after a natural end). guardStage() watches for it.
export const SONG_FAIL_RETRY_MS=2000;      // a failed song paused the queue: turn it back on after this long
export const SONG_STAGE_IDLE_MS=3000;      // no song, nothing to wait for, but the stage is still on music: go back to chat
export const SONG_HOST_PAUSE_LIMIT_MS=60000; // the host paused the song and never continued: end it and answer the chat
// 2026-11-21 午场被平台以「互动率低」停播 10 分钟（处罚前 25 分钟零弹幕）：在播、弹幕源连着、观众 5 分钟没发弹幕，手机遥控台亮红条请播主上来互动。
export const QUIET_REMIND_MS=5*60*1000;
export const PATROL_REMIND_MS=45*60*1000;  // remind operator to check Douyin Live Companion after 45 min idle on air
const clock=seconds=>`${String(Math.floor((seconds||0)/60)).padStart(2,'0')}:${String(Math.floor((seconds||0)%60)).padStart(2,'0')}`;
export function routeStudioComment(programme,event,game,receiveComment,receivePerformance){
  if(receivePerformance?.({id:event.queueId,messageId:event.queueId,viewerKey:event.viewerKey,displayName:event.user?.nickname||'海友',text:event.comment?.text}))return {route:'performance'};
  if(programme==='game'&&parseLighthouseVote(event.comment?.text)!==null){
    return {route:'vote',...game.vote({userId:event.viewerKey,text:event.comment.text,name:event.user?.nickname})};
  }
  receiveComment({id:event.queueId,user:event.user?.nickname||'海友',text:event.comment?.text,viewerKey:event.viewerKey,receivedAt:event.receivedAt,...(event.user?.fanClub===true&&Number.isSafeInteger(event.user.fanLevel)?{fanLevel:event.user.fanLevel}:{})});
  return {route:'chat'};
}
export function musicMouth(frame,mode){
  if(!frame?.playing)return {open:0,energy:0,closure:1,shape:'closed'};
  if(frame.mouthMode==='vocal-envelope')return frame.mouth;
  if(mode!=='mixed'||!Number.isFinite(frame.energy)||frame.energy<.025)return {open:0,energy:0,closure:1,shape:'closed'};
  return {open:Math.min(.9,frame.energy*.85),energy:frame.energy,round:0,smile:.12,closure:0,shape:'open'};
}

export async function inspectAssetReadiness({clips=SHORT_THEATRE_CLIPS,fetchImpl=fetch,storage=globalThis.navigator?.storage}={}){
  const urls=[];
  for(const kind of ['short-film','piano','dance-mv','stage-clip']){
    let picked=0;
    for(const clip of clips)if(clip?.status==='ready'&&clip.kind===kind&&typeof clip.url==='string'&&/^\/theatre\/.+\.(?:mp4|webm)$/i.test(clip.url)&&!urls.includes(clip.url)){urls.push(clip.url);if(++picked>=2||urls.length>=6)break;}
    if(urls.length>=6)break;
  }
  let lfs=null,disk=null;
  if(urls.length){
    const checks=await Promise.all(urls.map(async url=>{
      try{const res=await fetchImpl(url,{method:'HEAD',signal:AbortSignal.timeout(4000)});if(!res.ok)return 'missing';const len=Number(res.headers?.get?.('content-length')||0);return len>0&&len<4096?'pointer':'ok';}catch{return 'missing';}
    }));
    const pointers=checks.filter(v=>v==='pointer').length,missing=checks.filter(v=>v==='missing').length;
    lfs=pointers>0?{ok:false,label:`检测到 ${pointers} 个视频仍是 LFS 指针空壳`,hint:'先在仓库目录运行 git lfs pull 拉取真实视频，避免小剧场与才艺黑屏'}:missing>0?{ok:false,label:`有 ${missing} 个小剧场或才艺视频读取失败`,hint:'检查 prototype/public/theatre 目录文件是否完整'}:{ok:true,label:`视频素材抽检通过（${urls.length} 个均非 LFS 空壳）`,hint:''};
  }
  try{
    const est=await storage?.estimate?.();
    if(Number.isFinite(est?.quota)&&est.quota>0&&Number.isFinite(est?.usage)){
      const free=est.quota-est.usage;
      if(free<4*1024**3)disk={ok:false,label:`可用磁盘缓存偏紧（约 ${Math.max(0,free/1024**3).toFixed(1)} GB）`,hint:'建议清理系统盘留出至少 8 GB 空间，避免三轨音频解码失败'};
    }
  }catch{}
  return {lfs,disk};
}
// songGapMs: 2026-11-21 早场播主「少而短」, two viewers' songs at least 8 minutes apart (song-requests.js SONG_GAP_MS).
export function mountLiveStudio({songGapMs=8*60*1000,container,scene,getAudioContext,pauseConversation,resumeConversation=async()=>{},receiveComment,submitRequest=null,narrateEvent=async()=>{},prepareNarration=async()=>{},cancelNarration=()=>{},canPlayTheatre=()=>true,prepareDirectorFilm=()=>{},onTheatreAcquire=()=>{},onTheatreRelease=()=>{},getCaption,getWorkshop=()=>null,storyAction=()=>false,storyAutopilot=null,onGift=()=>{},onAudience=()=>{},onLiveRestart=()=>{},resetWallet=()=>false,onViewerEngage=()=>{},startPoll=()=>({accepted:false}),stopPoll=()=>{},getPoll=()=>null,getRollCall=()=>null,getLikeGoal=()=>null,getFirewall=()=>null,getStageBit=()=>null,getReadReceipts=()=>null,getArrivals=()=>null,getHint=()=>null,getUpNext=()=>null,showPayslip=()=>false,getPayslip=()=>null,getLetter=()=>null,getHighlights=()=>[],playOpening=()=>false,getReaction=()=>null,onProgrammeChange=()=>{},onPreviewStateChange=()=>{},onSongTransportChange=()=>{},onPerformanceNotice=()=>{},onDanceAsk=()=>{},onStageClipSay=()=>{},onPerformanceIdle=()=>{},onError=()=>{},narrateSong=null,canChime=()=>true,isMinorViewer=()=>false,getGiftBanner=()=>null,getGiftSpotlight=()=>null,getGiftShowNext=()=>'',getWageBoard=()=>[],getPerkCard=()=>null,getBoxHero=()=>null,getStageWallet=()=>null,getStarWall=()=>null,getAlbumWall=()=>null,showStarWall=()=>false,remoteApp={}}){
  container.innerHTML=`${audienceRequestMarkup}${buildDanceRequestMarkup()}<div data-ref="story-auto-mount"></div><details class="show-section live-programme-tools"><summary>节目与直播控制</summary><section class="show-section"><h3>切换节目</h3><div class="show-tabs"><button data-programme="chat" aria-pressed="true">01 聊聊天</button><button data-programme="music" aria-pressed="false">02 歌舞</button><button data-programme="game" aria-pressed="false">03 游戏陪玩</button><button data-programme="comedy" aria-pressed="false">04 下班开麦</button><button data-programme="theatre" aria-pressed="false">05 小剧场</button></div><p data-ref="programme-note">聊天、点歌和点舞都可以直接发在上方直播间。</p></section>
  <section class="show-section" data-ref="chat-panel"><div class="show-buttons"><button data-ref="chat-start" class="primary">开始 / 继续回复弹幕</button><button data-ref="chat-pause" class="outline-light">暂停回复</button></div><p>发送消息即可开始聊天；这里可以暂停或继续回复直播弹幕。</p></section>
  <section class="show-section remote-tools"><h3>手机遥控</h3><p>在电脑上运行 <code>node tools/preview/lan-viewer.mjs --upstream 18766 --remote</code>，把它打印的遥控台地址在手机上打开并存成书签。同一个 Wi-Fi 下打开这个地址的人都能操作，别把地址发到群里。</p><ol data-ref="remote-recent" aria-live="polite"><li>还没有遥控指令</li></ol></section>
  <section class="show-section output-controls"><div class="show-section-title"><h3>纯净直播画面</h3><span data-ref="output-state">尚未输出</span></div><button data-ref="output-start" class="primary">开始画面输出</button><p data-ref="patrol-remind" class="patrol-remind" hidden>⏱ 已连续挂机超 45 分钟：请看一眼「抖音直播伴侣」有无弹窗验证，防风控断播。<button type="button" data-ref="patrol-ack" class="outline-light">已巡检</button></p><div class="show-links"><a href="/broadcast.html" data-portrait-output target="_blank" rel="noopener">打开竖屏 9:16 ↗</a><a href="/broadcast.html?guides=1" data-portrait-output target="_blank" rel="noopener">开播前校准画面 ↗</a><a href="/broadcast.html?layout=landscape" target="_blank" rel="noopener">横屏 16:9 ↗</a></div>${filmSwitchMarkup}<p>画面页只显示节目。声音统一由本页播放；OBS 添加画面后，只采集这一处声音。</p><div class="show-buttons"><button data-ref="preflight-run" class="outline-light">开播自检</button></div><ul data-ref="preflight-list" class="preflight-list" aria-live="polite"></ul></section>
  <details class="show-section business-tools"><summary>打工业务 · 六个入口</summary><p>观众也可以直接发「代写：…」「考试：…」「扮演：…」「陪聊：…」。TK 是剧情数值。</p><label>接单业务<select data-ref="business-kind">${LIVE_CAPABILITIES.map(s=>`<option value="${s.id}">${s.name} · ${s.storyPrice.amount===null?'待主持人定价':s.storyPrice.amount+(s.storyPrice.mode==='from'?' TK起/':' TK/')+s.storyPrice.unit}</option>`).join('')}</select></label><label>观众委托<textarea data-ref="business-text" rows="3" maxlength="200" placeholder="例如：给努力准备考试的朋友写一段鼓励"></textarea></label><button data-ref="business-send" class="primary">交给阿鲸</button><p data-ref="business-feedback" role="status">文字成品可在聊天记录里复制；演绎内容通过角色口播展示。</p></details>
  <details class="show-section story-tools"><summary>剧情 · 房租与电费</summary><p>月薪目标 6000 TK，房租 2000 TK，电费 150 TK（每月一张单），每天开销约 100 TK：信封 20 · 笔墨 20 每天一扣，饭钱按顿扣（按饭点和余额点菜，3–35 TK），都是剧情数值，屏幕上会浮出「−20 TK 晚饭」这样的小字。余额不够时房东会来敲门；停电后阿鲸摸黑照常干活，观众凑够房租和电费会自动交上、来电。抖音礼物按 数量 × 钻石 × 10 计入剧情 TK。</p><div class="show-buttons"><button data-story="rent-due" class="outline-light">房租到期</button><button data-story="power-cut" class="outline-light">拉闸停电</button><button data-story="recover" class="outline-light">恢复正常（房东宽限）</button></div><div class="show-buttons"><button data-story="meal" class="outline-light">开饭（捧大碗干饭约 1 分钟）</button><button data-story="new-day" class="outline-light">过一天（扣日常开销）</button><button data-story="new-month" class="outline-light">开始新的一月</button></div><label>观众打赏（剧情 TK）<input data-ref="story-support-amount" type="number" min="1" max="1000000" step="1" value="200"></label><button data-story="support" class="outline-light">记一笔观众打赏</button><p data-ref="story-feedback" role="status"></p></details>
  <details class="show-section poll-tools"><summary>弹幕投票 · 礼物动作</summary><p>房东发起投票，观众发 1 或 2，普通投票 25 秒，无人投票时会再等 12 秒；「下一个节目」会按结果唱歌或跳舞。投票期间的 1、2 只计票，不排队回复。</p><div class="show-buttons">${[...POLL_PRESETS.map(p=>`<button data-poll="${p.id}" class="outline-light">${p.question}</button>`),`<button data-poll="verdict" class="outline-light" title="她摆一个生活里的小案子，观众发 1 或 2 投判决，35 秒后按多数宣判">阿鲸判案（下一案）</button>`].join('')}<button data-poll="song-pick" class="outline-light" title="从能直接唱的歌里挑三首，观众发 1、2、3 投票，25 秒后唱票数最多的">三首投票点歌</button><button data-poll-stop class="outline-light">结束投票</button><button data-ref="opening-play" class="outline-light">开场白</button><button data-ref="starwall-show" class="outline-light">✦ 展示星光墙</button><button data-ref="payslip-show" class="outline-light">下班 · 发今日工资条</button><button data-ref="wallet-reset" class="outline-light" title="直播伴侣重新开播后用：画面上的上班时长、余额、白干时间、今日工资都从零算。点两下才生效">工资单归零（新开一场）</button></div><label class="show-check">下一场时间 <input type="text" data-ref="next-show" maxlength="12" placeholder="如：明晚8点" style="width:9em"> 填了以后，下班日记念完会报这个时间</label><label class="show-check"><input type="checkbox" data-ref="opening-auto" checked> 开始画面输出后自动说开场白（30 分钟内重新输出不重说）</label><label class="show-check"><input type="checkbox" data-ref="dead-air-on" checked> 开始画面输出后，冷场 30–45 秒自言自语一句，90 秒没人说话就抛个话题（每 3 分钟最多一次）</label><label class="show-check">深夜故事会画面（北京时间 23–8 点讲故事时）：<select data-ref="night-look"><option value="stars">星空（默认）</option><option value="candle">烛光</option><option value="off">关闭灯光（只留故事名面板）</option></select></label><label class="show-check"><input type="checkbox" data-ref="ambient-on" checked> 聊天背景音乐：画面输出时放很轻的原创背景乐，她说话时自动压低，唱歌、跳舞、小剧场时停</label><label class="show-check"><input type="checkbox" data-ref="rotation-on" checked> 自动节目轮换：开始画面输出后每 5 分钟来一个小节目（房东投票 → 跳一支 → 阿鲸判案 → 三首投票点歌 → 介绍一个玩法 → 开饭，饭一天一次）</label><label class="show-check"><input type="checkbox" data-ref="payslip-dance" checked> 发工资条前先跳一支「准点下班」（约 16 秒），跳完再发</label><label class="show-check"><input type="checkbox" data-ref="like-goal-on" checked> 点赞目标：舞台显示进度，全场点赞到 3000 / 1万 / 3万 / 5万 / 10万…时跳一支舞或唱一段（只在达成时说一句，不催赞；需要采集器提供点赞总数）</label>
  <details class="show-section highlight-tools"><summary>短视频高光候选 · 切片打标</summary><p>从本场直播里挑「问她X：神回复」，或点「标记切片点」记下此刻回放位置（下播复盘页直接按回放进度切入）。难过、隐私类的话题和观众昵称不会出现。</p><div class="show-fields"><label>打标备注（可选）<input type="text" data-ref="mark-note" maxlength="60" placeholder="如：神回复没人看播 / 连送礼物惊喜"></label></div><div class="show-buttons"><button data-ref="mark-clip" class="primary">📌 标记切片点</button><button data-ref="highlight-refresh" class="outline-light">刷新候选</button></div><p data-ref="mark-feedback" role="status"></p><ol data-ref="highlight-list" class="request-list"></ol></details><p data-ref="poll-feedback" role="status"></p><p>礼物会触发专属动作并点名道谢：${filmGiftLegend(AI_DANCE_CLIPS).map(g=>`${g.gift}→${g.label}`).join('，')}。弹幕里打字的「送出嘉年华×999」不算礼物。</p><div class="show-fields"><label>测试礼物<select data-ref="gift-test-name">${[...new Set([...GIFT_REACTIONS.map(r=>r.gift),'天鹅之梦','步步生莲','神秘空投','嘉年华'])].map(g=>`<option>${g}</option>`).join('')}</select></label><label>数量<input data-ref="gift-test-count" type="number" min="1" max="999" value="1"></label><label>送礼人<input data-ref="gift-test-user" value="本地海友" maxlength="20"></label></div><div class="show-buttons"><button data-ref="gift-test-send" class="outline-light">模拟一次礼物（测试）</button><button data-ref="follow-test-send" class="outline-light">模拟一次关注（测试）</button></div><div class="show-fields"><label>模拟观众弹幕<input data-ref="viewer-test-text" placeholder="如：怎么也不读我的回复？ / 跳 古风摇" maxlength="140"></label><button data-ref="viewer-test-send" class="outline-light">模拟观众弹幕（测试）</button></div></details>
  ${externalGameMarkup}
  ${comedyMarkup}
  ${shortTheatreMarkup}
  <section class="show-section" data-ref="music-panel" hidden><div class="show-section-title"><h3>当前歌舞</h3><span data-ref="music-state">等待选曲</span></div><details class="manual-music" data-ref="manual-music"><summary>手动排练 · 本地音频与节拍</summary><p>日常点歌直接在聊天框说歌名。这里用于自选素材排练。</p><label>歌曲音频<input type="file" accept="audio/*" data-ref="music-file"></label><label>同一首歌的纯人声轨（可选）<input type="file" accept="audio/*" data-ref="vocal-file"></label><p>普通排练时，纯人声轨只驱动口型。添加下方原唱人声后，可按 KTV 方式调节三个声部；所有音轨需同起点。</p><div class="show-fields"><label>节拍 BPM<input data-ref="bpm" type="number" min="40" max="240" value="90"></label><label>起拍偏移 / 秒<input data-ref="offset" type="number" min="-120" max="120" step="0.1" value="0"></label></div><div class="show-fields"><label>表演方式<select data-ref="performance-kind"><option value="singing">演唱姿态 · 手持话筒</option><option value="dance">伴舞 · 随歌律动</option></select></label><label data-ref="dance-style-field" hidden>伴舞风格<select data-ref="dance-style"><option value="gentle">轻柔摇摆</option><option value="lively">活泼律动</option></select></label><label>没有人声轨时<select data-ref="mouth-mode"><option value="mixed">混音粗略口型</option><option value="none">仅姿态 · 闭嘴</option></select></label></div><p data-ref="mouth-note">混音口型会受伴奏影响；独立人声轨更适合唱歌表演。这些设置仅用于手动排练。</p><div class="show-buttons"><button data-ref="load-music" class="outline-light">载入歌曲</button><button data-ref="demo-music" class="outline-light">原创节拍试舞</button></div></details><strong data-ref="music-name">等待观众点歌</strong><input data-ref="music-seek" type="range" min="0" max="100" value="0" step="0.1" aria-label="歌曲进度"><div class="show-section-title"><small data-ref="music-time">00:00 / 00:00</small><small>歌曲节拍 · 可手动微调</small></div><div class="show-buttons"><button data-ref="play-music" class="primary">▶ 播放歌舞</button><button data-ref="pause-music" class="outline-light">暂停</button><button data-ref="stop-music" class="outline-light">停止</button></div><audio data-ref="music-audio" preload="metadata"></audio><audio data-ref="vocal-audio" preload="metadata"></audio></section>
  <section class="show-section" data-ref="game-panel" hidden><div class="show-section-title"><h3>深海灯塔 · 弹幕闯关</h3><span data-ref="game-state">准备出发</span></div><canvas data-ref="game-canvas" class="show-game" tabindex="0" aria-label="深海灯塔小游戏"></canvas><p>阿鲸开着潜艇爬灯塔，30 层点亮灯顶。弹幕发「1 / 2 / 3」或「左 / 中 / 右」，每 2.4 秒结算一次、每人一票，票多的那格就是下一跳；没人投，阿鲸自己挑安全的跳。跳上珍珠加分，跳到螃蟹或空格扣一条命。带路的观众名字会上屏。</p><div class="show-buttons"><button data-ref="game-start" class="primary">开始闯关</button><button data-ref="game-pause" class="outline-light">暂停 / 继续</button><button data-ref="game-reset" class="outline-light">重开</button></div><div class="show-buttons"><button data-ref="game-chat-start" class="primary">边玩边聊 · 开始回复</button><button data-ref="game-chat-pause" class="outline-light">暂停回复</button></div><p>方向弹幕用于投票；其他问题进入聊天队列。点击开始回复后，游戏继续运行，阿鲸边玩边回答。</p><div class="show-tabs"><button data-vote="左">← 左</button><button data-vote="中">↑ 中</button><button data-vote="右">→ 右</button></div></section>
  <details class="show-section"><summary>抖音弹幕接入 <span data-ref="bridge-state">未连接</span></summary><p>对接 AI-Vtuber 同类本机消息源。先运行你已配置的采集器，再填写房间号；连接成功只表示本机通道可用。</p><label>本机消息源<input data-ref="bridge-url" value="ws://127.0.0.1:8888" spellcheck="false"></label><label>直播间号<input data-ref="bridge-room" placeholder="目标直播间房间号" autocomplete="off"></label><div class="show-buttons"><button data-ref="bridge-connect" class="primary">连接消息源</button><button data-ref="bridge-disconnect" class="outline-light">断开</button></div><p data-ref="bridge-detail">未收到真实直播间数据。</p><div class="show-platform-log" data-ref="platform-log" aria-live="polite"></div><p>评论进入聚合队列；点赞、礼物和进场只做事件观察，不折算为收入。游戏场景的方向弹幕用于投票。</p></details></details><p data-ref="show-error" class="show-error" role="status"></p>`;
  const el=name=>container.querySelector(`[data-ref="${name}"]`),clientId=crypto.randomUUID();
  const floatFeed=createFloatFeed();
  const programmes=document.createElement('div');programmes.className='programme-controls';container.querySelector('.output-controls').after(programmes);programmes.append(el('external-panel'),el('game-panel'),el('music-panel'),el('comedy-panel'),el('theatre-panel'));
  // 小剧场导演音源 <video data-theatre="video"> 移出折叠 <details>，避免未展开时处于 display:none 槽位被浏览器挂起媒体管线。
  const theatreSourceEl=container.querySelector('[data-theatre="video"]');if(theatreSourceEl)container.append(theatreSourceEl);
  const ktvMixer=document.createElement('section');ktvMixer.className='ktv-mixer';ktvMixer.hidden=true;
  ktvMixer.innerHTML=`<div class="show-section-title"><h3>KTV 混音</h3><small>原调 · 原速</small></div>
    <button data-ref="ktv-play-pause" class="primary ktv-transport" disabled>开始演唱</button>
    <p class="ktv-track" data-ref="ktv-track">正在准备音轨…</p><div class="ktv-mixer-levels">${[['instrumental','伴奏'],['original','原唱'],['ai','AI 唱声']].map(([key,label])=>`<label for="ktv-${key}"><span>${label}<output data-ref="ktv-${key}-value"></output></span><input id="ktv-${key}" data-ref="ktv-${key}" type="range" min="0" max="100" step="1" aria-label="${label}音量"></label>`).join('')}</div>
    <div class="show-buttons"><button data-ref="ktv-default" class="outline-light">AI 主唱</button><button data-ref="ktv-ai-solo" class="outline-light">纯 AI（去男声）</button><button data-ref="ktv-duet" class="outline-light">原唱领唱</button><button data-ref="ktv-backing" class="outline-light">纯伴奏</button><button data-ref="ktv-save-song" class="outline-light" title="只为当前这首歌记住混音比例，不影响其他歌">记住本曲</button></div>
    <p data-ref="ktv-note">AI 主唱（80%）+ 原唱垫音（20%）。男声原唱会自动压低，也可点「记住本曲」单独保存。</p>`;
  container.prepend(ktvMixer);
  const originalTrackField=document.createElement('label');originalTrackField.innerHTML='原唱人声轨（可选，用于本地 KTV 排练）<input type="file" accept="audio/*" data-ref="original-vocal-file"><small>使用 KTV 排练时，上面的歌曲音频选伴奏，纯人声轨选 AI 唱声。日常点歌会自动准备三轨。</small>';
  el('manual-music').append(originalTrackField);
  const songMixKey=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[\s《》「」『』“”"'·]/gu,'').slice(0,80);
  function savedSongMixMap(){try{const parsed=JSON.parse(localStorage.getItem('ajing_ktv_song_mix_v1')||'{}');return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};}catch{return {};}}
  function getSongMix(song){const map=savedSongMixMap(),key=songMixKey(song?.title||song?.id);return key&&map[key]&&typeof map[key]==='object'?normalizeKtvMix(map[key]):null;}
  function savedKtvMix(){
    try{
      const parsed=JSON.parse(localStorage.getItem('ajing_ktv_mix_v1')||'null');
      if(parsed&&parsed.instrumental===.75&&parsed.original===.85&&parsed.ai===.15&&!localStorage.getItem('ajing_ktv_mix_preset_v2'))return normalizeKtvMix();
      return normalizeKtvMix(parsed);
    }catch{return normalizeKtvMix();}
  }
  function renderKtvMix(value){
    ktvMixer.hidden=value.mixMode!=='ktv';const levels=normalizeKtvMix(value.mixLevels);
    el('ktv-track').textContent=value.fileName?.replace(/\.[^.]+$/,'')||'正在准备音轨…';
    for(const key of ['instrumental','original','ai']){const percent=Math.round(levels[key]*100);el(`ktv-${key}`).value=String(percent);el(`ktv-${key}-value`).textContent=`${percent}%`;}
    const mode=levels.original===0&&levels.ai===0?'纯伴奏':levels.original===0?'纯 AI 唱声':levels.ai===0?'原唱模式':levels.ai>=levels.original?'AI 主唱 + 原唱垫音':'原唱领唱 + AI 伴唱';
    const tag=value.mixSource==='song-saved'?'（已应用本曲专属混音）':value.mixSource==='male-auto'?'（已识别男声原唱自动压低至 3%）':value.mixSource==='lead-only'?'（阿鲸专属唱声，不垫原唱）':'';
    el('ktv-note').textContent=`${mode}${tag} · 三个音量独立调整，会记住你的设置。`;
  }
  const previewOwner=mountLivePreview({stage:document.getElementById('stage'),onState:onPreviewStateChange}),preview=previewOwner.iframe;
  const forceDualPreview=/[?&]dualpreview(?:[=&]|$)/u.test(globalThis.location?.search||'');
  let externalDisplays=0,previewHibernated=false,keepDualPreview=forceDualPreview;
  const hibernateCover=document.createElement('button');
  hibernateCover.type='button';hibernateCover.className='live-preview-hibernate outline-light';hibernateCover.hidden=true;
  hibernateCover.textContent='✓ 竖屏舞台已独立输出，内嵌重复预览已省电休眠（点此可临时恢复双窗预览）';
  hibernateCover.addEventListener('click',()=>{keepDualPreview=true;syncPreviewHibernate(false);});
  container.querySelector('.output-controls')?.append?.(hibernateCover);
  function syncPreviewHibernate(hibernate){
    if(previewHibernated===hibernate)return;
    previewHibernated=hibernate;hibernateCover.hidden=!hibernate;
    try{preview.contentWindow?.postMessage({type:'ajing-preview-hibernate',hibernate},location.origin);}catch{}
  }
  let programme='chat',disposed=false,lease=null,publishing=false,pending=false,stalled=false,events=null,loadingDemo=false,loadRevision=0,outputTransition=Promise.resolve();
  const gameEvents=new Set();
  let musicFrame=null,musicState=null,bridgeState=null,lastMouthTime=null,requests=null,presentationSuppressed=true,releaseState=null,releaseClock=null,releaseSerial=0,pendingChatReturn=false,lastSongTransport='',lastOperatorTouchAt=performance.now(),lastViewerChatAt=Date.now();
  const touchOperator=()=>{lastOperatorTouchAt=performance.now();const remind=el('patrol-remind');if(remind)remind.hidden=true;};
  for(const evt of ['click','input','keydown'])container.addEventListener(evt,touchOperator);
  el('patrol-ack')?.addEventListener('click',touchOperator);
  const musicMouthController=createMouthController();
  const game=createLighthouseGame(),gameTalk=createLighthouseCommentary();
  const external=mountExternalGameDirector(container,{sessionId:clientId,scene,isActive:()=>programme==='game',onNarrate:narrateEvent,cancelNarration,onModeChange(mode){cancelNarration();game.pause();el('game-panel').hidden=programme!=='game'||mode!=='local';},onBreak(){requests?.resumeWaiting?.();}});
  const comedy=mountComedyDirector(container,{onNarrate:narrateEvent,prepareNarration,cancelNarration,isActive:()=>programme==='comedy',onStart:()=>setProgramme('comedy')});
  let cardFeedback='';
  let roomOnline=null,roomOnlineAt=0,roomTotal=null;
  function showFilmStatus(message){
    const filmState=el('dance-film-state');
    if(filmState.textContent===message)return;
    filmState.textContent=message;filmState.hidden=!message;el('dance-state').hidden=Boolean(message);
    if(cardFeedback&&el('dance-feedback').textContent===cardFeedback)el('dance-feedback').textContent='';
    cardFeedback='';
  }
  const theatre=mountShortTheatreDirector(container,{filmRules:LIVE_FILM_RULES,onFilmStatus:showFilmStatus,stageClipRules:{...LIVE_STAGE_CLIP_RULES,...stageClipRulesFromSearch()},isActive:()=>programme==='theatre',isPublishing:()=>publishing,canStart:canPlayTheatre,stageOpen:()=>programme==='chat'||programme==='theatre',isMinor:isMinorViewer,onStart:()=>setProgramme('theatre',{preserveRequests:true}),onComplete:completeTheatre,unlock:getAudioContext,onAcquire:onTheatreAcquire,onRelease:onTheatreRelease,onError:report,onNotice:onPerformanceNotice,onSay:onStageClipSay});
  // The director's lighting choice travels with every frame; the output page does the drawing.
  // 2026-11-24 深夜故事会的夜间画面（播主：「星空和烛光都要，默认用星空，做成后台可以配置的」）：选择记在这台导演页，随帧发给观众页。
  const nightLookSelect=el('night-look');
  try{const saved=localStorage.getItem('ajing_night_look_v1');if(nightLookSelect&&saved&&[...nightLookSelect.options].some(option=>option.value===saved))nightLookSelect.value=saved;}catch{}
  nightLookSelect?.addEventListener('change',()=>{try{localStorage.setItem('ajing_night_look_v1',nightLookSelect.value);}catch{}});
  let stageLight=(()=>{try{return normalizeStageLight(JSON.parse(localStorage.getItem('ajing_stage_light_v2')||'null'))||DEFAULT_STAGE_LIGHT;}catch{return DEFAULT_STAGE_LIGHT;}})();
  function drawStageLight(){container.querySelectorAll('[data-light-toggle]').forEach(button=>{button.setAttribute('aria-pressed',String(stageLight.on));button.textContent=stageLight.on?'灯光：开（点这里关闭）':'灯光：关（点这里打开）';});container.querySelectorAll('[data-light-scene]').forEach(button=>button.setAttribute('aria-pressed',String(stageLight.on&&button.dataset.lightScene===stageLight.scene)));}
  function setStageLight(next){stageLight=normalizeStageLight(next)||stageLight;try{localStorage.setItem('ajing_stage_light_v2',JSON.stringify(stageLight));}catch{}drawStageLight();}
  container.querySelectorAll('[data-light-toggle]').forEach(button=>button.addEventListener('click',()=>setStageLight({...stageLight,on:!stageLight.on})));
  container.querySelectorAll('[data-light-scene]').forEach(button=>button.addEventListener('click',()=>setStageLight({on:true,scene:button.dataset.lightScene})));
  drawStageLight();
  keepAiDancePreviewOnLinks(document);
  function requestDirectorFilm(id){
    if(programme==='chat')prepareDirectorFilm();
    cardFeedback=programme==='chat'||programme==='theatre'?
      theatre.previewFilm(id):'当前节目正在进行，回到聊天后可点舞。';
    el('dance-feedback').textContent=cardFeedback;
    return cardFeedback;
  }
  container.querySelectorAll('[data-film-id]').forEach(button=>button.addEventListener('click',()=>requestDirectorFilm(button.dataset.filmId)));
  function report(error){if(error?.name==='AbortError'||error?.code==='ABORTED')return;el('show-error').textContent=error?.message||String(error);onError(error);}
  async function request(path,data,{timeoutMs=8000}={}){const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(timeoutMs)});const value=await res.json();if(!res.ok)throw Object.assign(Error(value.error||'连接失败'),{code:value.code});return value;}
  function cancelRelease(){releaseSerial++;releaseClock?.dispose();releaseClock=null;releaseState=null;pendingChatReturn=false;}
  // A clip leaves the song and dance queue alone (it waits while the clip is busy) and, ending
  // back in chat, hands the room back like a song does. V29 acceptance: after 「弹钢琴」 the chat
  // stayed paused, and the interrupted queue held the gift dance and 准点下班 as 已排队 for good.
  // A film that played to its end hands the stage back to her with a line; one that was stopped does not.
  const filmsDone={ajing:0,xijie:0};let pianosDone=0;
  function completeTheatre(done){
    setProgramme('chat',{preserveRequests:true});requests?.resumeWaiting?.();
    const clip=done?.status==='ended'?getShortTheatreClip(done.id):null;
    if(clip?.kind==='dance-mv'){
     const performer=clip.performer==='ajing'?'ajing':'xijie';
     narrateSong?.(songLine(performer==='ajing'?'danceFilmDone':'replicaFilmDone',{t:clip.title},filmsDone[performer]++));
    }
    else if(clip?.kind==='piano')narrateSong?.(songLine('pianoDone',{t:clip.title},pianosDone++));
    // 下班的闪身步演完：一句写死的话，接着发工资条（queueBreath 带着 issuePayslip）。
    else if(clip?.kind==='stage-clip'&&clip.group==='signoff')narrateSong?.({kind:'replicaClipDone',text:STAGE_CLIP_SIGNOFF_LINE,emotion:'happy'});
    onPerformanceIdle();
  }
  function completePerformance(){if(programme==='music'&&requests?.isIdle()){if(releaseState){pendingChatReturn=true;return;}setProgramme('chat',{preserveRequests:true});onPerformanceIdle();}}
  function releasingFrame(){return releaseState?{...musicFrame,time:releaseState.time,playing:false,active:true,performanceKind:'singing',releasing:true,release:releaseState.progress,releaseDuration:.75,energy:0,vocalEnergy:0}:null;}
  function beginRelease(value){
    cancelRelease();presentationSuppressed=true;const serial=releaseSerial;
    releaseState={time:musicFrame?.time??value.time??0,startedAt:performance.now(),progress:0};
    const tick=now=>{if(disposed||serial!==releaseSerial||!releaseState)return;releaseState.progress=Math.min(1,Math.max(0,(now-releaseState.startedAt)/750));if(releaseState.progress>=1){const returnToChat=pendingChatReturn;cancelRelease();scene.setProgramPose?.(null);if(returnToChat)completePerformance();return;}scene.setProgramPose?.(sampleMusicPresentation(releasingFrame(),{open:0,openness:0,closure:1,energy:0,shape:'closed'}));};
    releaseClock=createPresentationClock(tick);tick(releaseState.startedAt);releaseClock.start();
  }
  function applyMusicFrame(frame){
    musicFrame=frame;
    if(disposed)return;
    if(requests?.isDancing())return;
    if(programme!=='music'){musicMouthController.reset();lastMouthTime=null;return;}
    const sourceMouth=musicMouth(frame,el('mouth-mode').value);
    // Browsers can quantize currentTime. A repeated media timestamp must not
    // freeze the jaw while fresh audio samples continue to arrive.
    const dt=lastMouthTime===null||frame.time===lastMouthTime?1/60:Math.max(0,Math.min(.1,frame.time-lastMouthTime));
    lastMouthTime=frame.time;
    const mouth=musicMouthController.sample([],frame.time,sourceMouth.energy,dt,frame.playing&&(frame.mouthMode==='vocal-envelope'||el('mouth-mode').value==='mixed'));
    const kind=performanceKind(),active=!presentationSuppressed&&['starting','playing','buffering','paused'].includes(musicState?.state);
    scene.setProgramPose?.(sampleMusicPresentation(releasingFrame()||{...frame,active,performanceKind:kind,style:el('dance-style').value},mouth));
    el('music-seek').max=Math.max(1,frame.duration||1);if(document.activeElement!==el('music-seek'))el('music-seek').value=frame.time;
    el('music-time').textContent=clock(frame.time)+' / '+clock(frame.duration);
  }
  function performanceKind(){return el('performance-kind').value==='dance'?'dance':'singing';}
  function getSongTransport(){
    const value=musicState||{},hasRequest=!!requests?.hasCurrentSong(),available=!disposed&&programme==='music'&&performanceKind()==='singing'&&!requests?.isDancing()&&(hasRequest||value.loaded===true);
    return {available:!!available,paused:hasRequest&&!!requests.getSongPauseState()||!['playing','starting','buffering','loading'].includes(value.state),state:value.state||'idle'};
  }
  function renderSongTransport(){
    const value=getSongTransport(),snapshot=musicState||{},button=el('ktv-play-pause');
    const resumable=!disposed&&['music','chat'].includes(programme)&&performanceKind()==='singing'&&!requests?.isDancing()&&(requests?.hasCurrentSong()||snapshot.loaded===true);
    button.disabled=!resumable;
    button.textContent=value.available&&!value.paused?'暂停演唱':snapshot.state==='ready'?'开始演唱':snapshot.duration>0&&snapshot.time>=snapshot.duration?'重新演唱':'继续演唱';
    const key=JSON.stringify(value);if(key!==lastSongTransport){lastSongTransport=key;onSongTransportChange(value);}
  }
  function selectPerformance(kind,{reset=false}={}){cancelRelease();el('performance-kind').value=kind==='dance'?'dance':'singing';el('dance-style-field').hidden=performanceKind()!=='dance';if(reset){presentationSuppressed=true;scene.setProgramPose?.(null);}else if(musicFrame)applyMusicFrame(musicFrame);renderSongTransport();}
  const music=createMusicPlayer({audio:el('music-audio'),vocalAudio:el('vocal-audio'),getAudioContext,mixLevels:savedKtvMix(),beforePlay(){cancelRelease();presentationSuppressed=false;pauseConversation();game.pause();return true;},onFrame:applyMusicFrame,onState(value){
    renderKtvMix(value);
    const hadPose=!presentationSuppressed&&['starting','playing','buffering','paused'].includes(musicState?.state);musicState=value;
    el('music-state').textContent=({idle:'等待选曲',loading:'读取中',ready:'可以播放',starting:'准备播放',playing:'正在表演',buffering:'音频缓冲中',paused:'已暂停',ended:'歌曲结束',stopped:'已停止',error:'播放未完成'})[value.state]||value.state;el('music-name').textContent=value.fileName||'等待观众点歌';if(value.error)report(value.error);requests?.onMusicState(value);
    if(['idle','loading','ready','ended','stopped','error'].includes(value.state)){
      if(!disposed&&programme==='music'&&performanceKind()==='singing'&&hadPose&&['ended','stopped','error'].includes(value.state)&&!requests?.isDancing())beginRelease(value);
      else {cancelRelease();presentationSuppressed=true;if(programme==='music'&&!requests?.isDancing())scene.setProgramPose?.(null);}
    }
    renderSongTransport();
  }});
  function changeKtvMix(levels){const value=music.setMix(levels);renderKtvMix(value);try{localStorage.setItem('ajing_ktv_mix_v1',JSON.stringify(music.getGlobalMix?music.getGlobalMix():value.mixLevels));localStorage.setItem('ajing_ktv_mix_preset_v2','1');}catch{}}
  function saveCurrentSongMix(){
    const current=music.getState(),key=songMixKey(current.songTitle||current.songId||current.fileName?.split('·')[0]);
    if(!key||current.mixMode!=='ktv')return;
    const saved=normalizeKtvMix(current.mixLevels),map=savedSongMixMap();
    map[key]=saved;
    const keys=Object.keys(map);while(keys.length>200)delete map[keys.shift()];
    try{localStorage.setItem('ajing_ktv_song_mix_v1',JSON.stringify(map));}catch{}
    const updated=music.setMix(saved,{songOnly:true});renderKtvMix(updated);
  }
  for(const key of ['instrumental','original','ai'])el(`ktv-${key}`).addEventListener('input',()=>changeKtvMix({[key]:Number(el(`ktv-${key}`).value)/100}));
  el('ktv-default').addEventListener('click',()=>changeKtvMix({instrumental:.75,original:.2,ai:.8}));
  el('ktv-ai-solo').addEventListener('click',()=>changeKtvMix({instrumental:.75,original:0,ai:.85}));
  el('ktv-duet').addEventListener('click',()=>changeKtvMix({instrumental:.75,original:.85,ai:.15}));
  el('ktv-backing').addEventListener('click',()=>changeKtvMix({original:0,ai:0}));
  el('ktv-save-song').addEventListener('click',saveCurrentSongMix);
  requests=createAudiencePerformance({container,el,scene,music,selectProgramme:setProgramme,selectPerformance:kind=>selectPerformance(kind,{reset:true}),getAudioContext,report,onNotice:onPerformanceNotice,onIdle:completePerformance,narrate:narrateSong,canChime,getSongMix,songGapMs,routeTestMessage:event=>handlePerformanceMessage(event,{directorFilm:true}),isProgrammeBusy:()=>programme==='game'&&external.isBusy()||programme==='comedy'&&comedy.isBusy()||programme==='theatre'&&theatre.isBusy()});
  selectPerformance('singing',{reset:true});
  const gameView=mountLighthouseGame(el('game-canvas'),game,{onState(snapshot){
    el('game-state').textContent=snapshot.status==='finished'?(snapshot.roundResult?.reason==='lit'?'灯塔点亮了':'潜艇没电了'):`${snapshot.row} / ${snapshot.goal} 层 · 珍珠 ${snapshot.pearls}`;
    const fresh=(snapshot.events||[]).filter(event=>!gameEvents.has(event.id));for(const event of fresh)gameEvents.add(event.id);while(gameEvents.size>256)gameEvents.delete(gameEvents.values().next().value);
    if(programme!=='game')return;
    const hurt=fresh.find(event=>event.type==='move'&&(event.result==='crab'||event.result==='fall')),good=fresh.find(event=>event.type==='move'&&event.result==='pearl');
    if(hurt||good)scene.playReplyPerformance?.({expressionId:hurt?'E07':'E05',actionId:'nod'});
    // 阿鲸 says a line on the big moments (and now and then on the small ones); a busy voice just skips it.
    for(const event of fresh){const line=gameTalk.line(event,snapshot);if(line){void Promise.resolve(narrateEvent({...line,source:'lighthouse-game'})).catch(()=>{});break;}}
  }});
  function setProgramme(next,{preserveRequests=false}={}){
    onProgrammeChange(next);
    if(!['chat','music','game','comedy','theatre'].includes(next))return;
    if(next==='music'&&requests?.isDancing()){cancelRelease();presentationSuppressed=true;}
    if(next!==programme){if(programme==='theatre')theatre.stop('programme');if(programme==='comedy')comedy.stop('programme');cancelNarration();cancelRelease();if(next!=='music'){presentationSuppressed=true;if(!preserveRequests)requests?.interrupt('programme');}if(!preserveRequests||['playing','starting','buffering'].includes(musicState?.state))music.pause();game.pause();}
    programme=next;scene.setProgramPose?.(null);scene.stopAction?.();scene.setRehearsalView(next!=='chat');
    if(next!=='chat')pauseConversation();
    container.querySelectorAll('[data-programme]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.programme===next)));
    el('chat-panel').hidden=next!=='chat';el('music-panel').hidden=next!=='music';el('game-panel').hidden=next!=='game'||external.getState().mode!=='local';el('external-panel').hidden=next!=='game';
    el('comedy-panel').hidden=next!=='comedy';
    el('theatre-panel').hidden=next!=='theatre';
    el('programme-note').textContent={chat:'聊天、点歌和点舞都可以直接发在上方直播间。',music:'直接说想听的歌或想看的舞，准备好后自动表演。',game:'阿鲸游戏夜 · 战局、战术投票与现场解说。'}[next];
    if(next==='comedy')el('programme-note').textContent='阿鲸下班开麦 · 观众选题、原创短段子与真实投票。';
    if(next==='theatre')el('programme-note').textContent='海底小剧场 · 原创短片与钢琴表演，观众可以点播。';
    if(next==='music'&&musicFrame)applyMusicFrame({...musicFrame,playing:false});if(next==='game')gameView.resize();
    renderSongTransport();
  }
  async function resumeSong(){
    if(disposed||!['music','chat'].includes(programme)||performanceKind()!=='singing'||requests.isDancing())return false;
    if(requests.hasCurrentSong()){const resumed=await requests.resumeSong();renderSongTransport();return resumed;}
    if(!music.getState().loaded)return false;
    if(programme!=='music')setProgramme('music');
    await music.play();renderSongTransport();return true;
  }
  // 2026-11-23 晚场：停止顺带关了自动接歌（interrupt('host-stop')），点「继续对话」只回到聊天，备好的歌一直不唱。
  // 停止前接歌是开着的，继续对话时（resumeChat）一起打开；主播自己先点了「暂停自动接歌」的不动。
  let songsStoppedByHost=false;
  function pauseProgram({preserveSong=false}={}){
    if(preserveSong&&getSongTransport().available){cancelNarration();cancelRelease();requests.pause();game.pause();renderSongTransport();return;}
    songsStoppedByHost=songsStoppedByHost||requests?.getState?.()?.autoPlay!==false;
    theatre.stop('host-stop');comedy.stop('paused');cancelNarration();cancelRelease();presentationSuppressed=true;requests.interrupt('host-stop');music.pause();game.pause();scene.setProgramPose?.(null);setProgramme('chat');
  }
  let stageWatch={kind:'',since:0};
  function guardStage(){
    if(disposed||!requests)return;
    const now=performance.now(),queueState=requests.getState(),current=requests.hasCurrentSong(),state=musicState?.state||'idle';
    let kind='';
    if(current&&requests.getSongPauseState()&&programme==='music')kind='host-pause';
    else if(!current&&!requests.isDancing()&&!releaseState){
      if((queueState.pauseReason==='playback_failed'||publishing&&programme==='chat'&&queueState.pauseReason==='programme')&&queueState.autoPlay===false)kind='failed';
      else if(publishing&&programme==='chat'&&queueState.pauseReason==='remote_stop'&&queueState.autoPlay===false)kind='remote-stop';
      else if(programme==='music'&&performanceKind()==='singing'&&['error','stopped','ended'].includes(state))kind='idle-music';
    }
    if(kind!==stageWatch.kind){stageWatch={kind,since:now};return;}
    if(!kind||now-stageWatch.since<{failed:SONG_FAIL_RETRY_MS,'remote-stop':SONG_HOST_PAUSE_LIMIT_MS,'idle-music':SONG_STAGE_IDLE_MS,'host-pause':SONG_HOST_PAUSE_LIMIT_MS}[kind])return;
    stageWatch={kind:'',since:0};
    if(kind==='failed'||kind==='remote-stop')el('song-autoplay').click();
    else if(kind==='idle-music'){setProgramme('chat',{preserveRequests:true});onPerformanceIdle();}
    else{pauseProgram();el('song-autoplay').click();void resumeConversation({keepProgramme:true});}
  }
  function frame(){
    renderSongTransport();
    const caption=getCaption(),snapshot=music.getState(),gameState=game.getState(),dance=requests.danceFrame(),songRequest=requests.summary();
    const externalState=external.getState(),externalMode=programme==='game'&&externalState.mode==='external';
    const pose=dance&&isRecordedDance(dance)?referenceDanceCue(dance.id,dance.time,{playing:dance.playing,actionPaused:!dance.playing}):scene.getPresentationPose?.();
    const output={nightLook:nightLookSelect?.value||'stars',gameTelemetry:external.getTelemetry(),externalGame:externalState,captureSession:clientId,dance,songRequests:songRequest,songDesk:requests.songDesk(),workshop:getWorkshop(),poll:getPoll(),rollCall:getRollCall(),likeGoal:getLikeGoal(),wageBoard:getWageBoard(),perkCard:getPerkCard(),boxHero:getBoxHero(),stageWallet:getStageWallet(),giftSpotlight:getGiftSpotlight(),firewall:getFirewall(),stageBit:getStageBit(),readReceipts:getReadReceipts(),arrivals:getArrivals(),hint:getHint(),upNext:getUpNext(),payslip:getPayslip(),letter:getLetter(),reaction:getReaction(),avatarMode:scene.getAvatarMode?.(),programme,pose,title:programme==='chat'?'潮汐信箱':programme==='music'?'月潮音乐会':externalMode?externalState.title:'漂流信笺救援队',
      ...(programme==='chat'&&!dance&&!caption.isIdle&&caption.replyQuote?{replyQuote:caption.replyQuote}:{}),
      subtitleOffset:programme!=='music'?caption.subtitleOffset:null,
      who:dance?`${dance.showTitle||dance.title} · ${danceCredit(dance.requester)}`:songRequest.current?(/^献给/u.test(songRequest.current.requester||'')?`《${songRequest.current.title}》 · ${songRequest.current.requester}`:`${songRequest.current.requester} 点的《${songRequest.current.title}》`):programme==='game'&&caption.isIdle?'阿鲸的巡航日志':programme!=='music'?caption.who:(snapshot.state==='playing'?'正在表演 · ':'待演曲目 · ')+(snapshot.fileName||'等待选曲'),
      subtitle:dance?(dance.playing?(dance.sourceType==='reference-retargeted'?'跟着这段节奏，一起跳起来。':dance.sourceType==='video-replica'?`${dance.stageLine||'汐姐登台，跟着原声一起跳。'}阿鲸在台下看着呢。`:dance.stageLine||'跟着海浪轻轻摇摆，这支舞送给你。'):'这支舞先歇一会儿，继续时从这里接上。'):programme==='game'&&caption.isIdle?`已救回 ${gameState.collected} 封信笺。发「左 / 中 / 右」，一起决定下一条航道。`:programme!=='music'?caption.subtitle:(snapshot.state==='playing'?singingStageLine(songRequest.current?.title,snapshot.time,snapshot.duration,{vocalEnergy:musicFrame?.vocalEnergy,mixMode:snapshot.mixMode,mixLevels:snapshot.mixLevels}):songRequest.current?'这一首先歇一会儿，稍后继续唱给你。':'发「点歌 歌名」或「来个才艺」，一起选下一场表演。'),
      caption:dance?(dance.sourceType==='reference-retargeted'?'真人参考短舞 · 专属器乐配乐':dance.sourceType==='video-replica'?'汐姐登台 · 复刻 · 原声配乐':'阿鲸原创编舞 · 原创采样配乐'):songRequest.current?'月潮音乐会 · 正在演唱':programme==='chat'?caption.caption:programme==='music'?(snapshot.state==='playing'?'月潮音乐会 · 跟着节拍轻轻摇摆':'演出待命 · 欢迎观众点播'):'本地规则领航 · 弹幕每 2 秒投票',
      media:{mixMode:snapshot.mixMode,mixLevels:snapshot.mixLevels,title:snapshot.fileName,time:releaseState?.time??snapshot.time,duration:snapshot.duration,state:snapshot.state,active:programme==='music'&&!dance&&(!!releaseState||!presentationSuppressed&&['starting','playing','buffering','paused'].includes(snapshot.state)),performanceKind:performanceKind(),playing:programme==='music'&&!dance&&snapshot.state==='playing',releasing:!!releaseState,release:releaseState?.progress||0,releaseDuration:.75,bpm:snapshot.bpm,beatOffset:snapshot.beatOffset,style:el('dance-style').value,mouthMode:snapshot.hasVocalTrack?'vocal-envelope':el('mouth-mode').value==='mixed'?'mixed-envelope':'none',energy:musicFrame?.energy||0,vocalEnergy:musicFrame?.vocalEnergy||0,motionEnergy:musicFrame?.motionEnergy||0},game:programme==='game'?gameState:null};
    if(externalMode){output.who=caption.isIdle?'阿鲸 · 观众军师团':caption.who;output.subtitle=caption.isIdle?(externalState.event?.text||'开局前，先和本鲸商量一下今天的打法吧。'):caption.subtitle;output.caption=liveCaptionSource({...output,caption:caption.isIdle?'':caption.caption});}
    if(programme==='comedy'){
      const c=comedy.getState();output.comedy=c;output.title='阿鲸下班开麦';output.who=`阿鲸 · ${c.title}`;output.caption='原创短段子 · AI 虚拟角色';
      output.subtitle=['performing','closing'].includes(c.phase)?caption.subtitle:c.notice;
      output.subtitleOffset=['performing','closing'].includes(c.phase)?caption.subtitleOffset:null;
      output.pose=sampleComedyPose(c,output.pose||{},c.time);
    }
    if(programme==='theatre'){const t=theatre.getState(),clip=getShortTheatreClip(t.id);output.theatre=t;output.title=clip?.kind==='piano'?'阿鲸的深海琴房':clip?.kind==='dance-mv'?'海底舞台':'海底小剧场';output.who=clip?.title||'阿鲸的小剧场';output.subtitle='';output.subtitleOffset=null;output.caption=clip?.kind==='piano'?'原创钢琴表演 · AI 虚拟角色':clip?.kind==='dance-mv'?'点舞 MV':'原创动作短片 · AI 虚拟角色';if(clip?.kind==='dance-mv')output.stageLight=stageLight;if(clip?.kind==='stage-clip'){output.title='阿鲸才艺';output.caption='阿鲸才艺';}if(clip?.kind==='daily-routine'){output.title='阿鲸日常';output.caption='阿鲸日常';}output.giftBanner=getGiftBanner();}
    output.giftShowNext=getGiftShowNext();
    if(DANMAKU_FLOAT_ON_AIR)output.floats=floatFeed.list();
    // 点了才艺还在候场：观众页在提示条上显示「马上表演：标题」（只放清单里的片段 id，标题由观众页自己的清单取）。
    if(programme==='chat'){const soon=theatre.stageClipPending();if(soon)output.clipSoon=soon;}
    if(programme==='chat'){const sw=getStarWall();if(sw)output.starWall=sw;}
    if(programme==='chat'){const aw=getAlbumWall();if(aw)output.albumWall=aw;}
    return output;
  }
  // The opening line used to wait for a button; a show that started without it started flat (2026-11-10).
  // Once per half hour, so stopping and restarting the output mid-show does not greet the room again.
  function markOpening(){try{localStorage.setItem(OPENING_KEY,String(Date.now()));}catch{}}
  function autoOpening(){
    if(!publishing||el('opening-auto')?.checked===false)return false;
    let last=0;try{last=Number(localStorage.getItem(OPENING_KEY))||0;}catch{}
    if(!openingDue({now:Date.now(),last}))return false;
    const played=!!playOpening();if(played)markOpening();return played;
  }
  try{el('next-show').value=localStorage.getItem('ajing_next_show_v1')||'';}catch{}
  el('next-show').addEventListener('change',()=>{try{localStorage.setItem('ajing_next_show_v1',el('next-show').value.trim());}catch{}});
  function startOutput({takeover=false}={}){return outputTransition=outputTransition.catch(()=>{}).then(async()=>{
    if(programme==='theatre'){const readiness=theatre.getOutputReadiness();if(!readiness.ready)throw Error(readiness.message);}
    if(scene.getAvatarMode&&!['illustration','blender'].includes(scene.getAvatarMode()))throw Error('当前形象暂不支持此画面输出，请先切回“阿鲸 · 分层表演”。');
    if(lease)return;const value=await request('/api/live/claim',takeover?{clientId,takeover:true}:{clientId});if(disposed)return;
    lease=value.token;publishing=true;stalled=false;touchOperator();lastViewerChatAt=Date.now();void requests?.warmCatalog?.();el('output-start').textContent='停止画面输出';el('output-state').textContent='输出中';connectEvents();await pump();autoOpening();
  });}
  function stopOutput(){return outputTransition=outputTransition.catch(()=>{}).then(async()=>{const token=lease;publishing=false;lease=null;stalled=false;externalDisplays=0;keepDualPreview=forceDualPreview;syncPreviewHibernate(false);touchOperator();el('output-start').textContent='开始画面输出';el('output-state').textContent='尚未输出';if(token)await request('/api/live/release',{token});});}
  // One slow or failed frame no longer ends the output (viewer-view rehearsal 2026-11-05:
  // a single frame timeout while the page was busy froze OBS for the rest of the show).
  // Frames retry on the next tick and an expired lease is claimed again with the same
  // client id; only another director taking the output over stops it.
  // 手机遥控台（remote-runner.js）：指令跟着画面请求的回复来，一条一条执行，结果另发一个请求回报。
  function remoteInfo(){
    let story=null;try{const snap=storyAutopilot?.snapshot?.(getWorkshop());if(snap?.enabled&&!snap.signedOff&&snap.next)story={label:snap.next.label,etaMs:snap.next.etaMs};}catch{}
    const ktvMix=musicState?.mixMode==='ktv'?((musicState.mixLevels?.original??.2)<=.05?'去男声垫音':'标准原唱垫音'):'';
    const patrolDue=Boolean(publishing&&bridgeState?.status==='connected'&&performance.now()-lastOperatorTouchAt>=PATROL_REMIND_MS);
    const quietMs=publishing&&bridgeState?.status==='connected'?Date.now()-lastViewerChatAt:0,quietMin=quietMs>=QUIET_REMIND_MS?Math.floor(quietMs/60000):0;
    return {songs:requests?.summary?.()?.pendingCount||0,dances:requests?.pendingShows?.()||0,readySongs:requests?.readySongCount?.()||0,ktvMix,patrolDue,quietMin,story};
  }
  function runRemoteDance(filmId){
    const msg=requestDirectorFilm(filmId);
    if(msg)onPerformanceNotice(msg);
    return /^(?:已点播|正在继续)|候场第 \d+ 位|片尾再跳一次/u.test(msg)?true:msg||'现在放不了这支舞';
  }
  function runRemoteDanceStop(){
    const hadTheatre=programme==='theatre'||Boolean(theatre.stageClipPending()),hadDance=!el('dance-stop')?.disabled;
    if(!hadTheatre&&!hadDance)return '现在没在跳舞或放才艺';
    if(hadTheatre){theatre.stop('host-stop');if(programme==='theatre'){setProgramme('chat',{preserveRequests:true});requests?.resumeWaiting?.();onPerformanceIdle();}}
    if(hadDance)el('dance-stop').click();
    return true;
  }
  function runRemoteStageLight(mode){
    if(mode==='toggle'){setStageLight({...stageLight,on:!stageLight.on});return true;}
    if(mode==='off'){setStageLight({...stageLight,on:false});return true;}
    if(!stageLightScene(mode))return '没有这个灯光效果';
    setStageLight({on:true,scene:mode});return true;
  }
  function runRemoteSongPoll(){
    const r=startPoll('song-pick');
    return r?.accepted?true:r?.reason==='running'?'上一轮投票还没结束':'这个投票暂时开不了';
  }
  async function runRemoteBgmSkip(){
    if(el('ambient-on')?.checked===false)return '背景音乐已关闭，先点「开关背景音乐」打开';
    return '当前是固定轻音乐，没有下一首';
  }
  function runRemoteBgmToggle(){
    const box=el('ambient-on');if(!box)return '找不到背景音乐开关';
    box.checked=!box.checked;remoteApp.syncAmbient?.();
    onPerformanceNotice(box.checked?'已开启聊天背景音乐。':'已关闭聊天背景音乐。');
    return true;
  }
  const remoteRunner=createRemoteRunner({
    isPublishing:()=>publishing,
    say:async text=>{
      if(text==='停止舞蹈')return runRemoteDanceStop();
      if(text==='恢复接歌'||text==='开启接歌'||text==='继续接歌')return requests?.resumeAutoPlay?.()?true:'导演页还没准备好';
      if(text==='三首投票点歌')return runRemoteSongPoll();
      if(text==='换首背景音乐')return await runRemoteBgmSkip();
      if(text==='切换背景音乐')return runRemoteBgmToggle();
      const light=/^舞台灯光[:：](.+)$/u.exec(text);
      if(light){
        const raw=light[1].trim(),found=STAGE_LIGHT_SCENES.find(s=>s.label===raw||s.id===raw);
        if(raw==='开关'||raw==='切换')return runRemoteStageLight('toggle');
        if(raw==='关'||raw==='关闭')return runRemoteStageLight('off');
        if(found)return runRemoteStageLight(found.id);
      }
      const named=resolveShortTheatreCommand(text);
      if(named&&getShortTheatreClip(named.clipId)?.kind==='dance-mv')return runRemoteDance(named.clipId);
      return remoteApp.say?.(text)??'导演页还没准备好';
    },
    markClip:async note=>{const res=await request('/api/live-log/mark',{label:note||'遥控标记名场面',note},{timeoutMs:4000});return res?.recorded?true:'尚未连接直播间弹幕源';},
    act:clipId=>{
      if(!stageClipsOn())return '才艺片段现在放不了';
      if(programme!=='chat'&&programme!=='theatre')return '她正在演别的节目';
      const done=theatre.requestStageClip({clipId,pool:'request',silent:false,requester:'导演'});
      return done.status==='none'?'这个片段现在放不了':done.status==='blocked'?({busy:'上一个还没演完',gap:'离上一个才艺太近，等一会儿',repeat:'这个刚演过，换一个',time:'还没到这个节目的时间点'})[done.reason]||'现在放不了':true;
    },
    dance:filmId=>runRemoteDance(filmId),
    danceStop:()=>runRemoteDanceStop(),
    stageLight:mode=>runRemoteStageLight(mode),
    nextShow:()=>remoteApp.nextShow?.()??'导演页还没准备好',
    songPoll:()=>runRemoteSongPoll(),
    storyNow:()=>storyAutopilot?.playNext(getWorkshop())?true:'现在演不了（可能正在吃饭或没有要演的）',
    storySkip:()=>storyAutopilot?.skip(getWorkshop())?true:'没有可跳过的剧情',
    chatPause:()=>{pauseConversation({host:true});return true;},
    chatResume:async()=>{requests?.resumeAutoPlay?.();await resumeConversation();return true;},
    songStop:()=>{if(requests?.hasCurrentSong()){requests.stopCurrentRemote();if(programme==='music'){setProgramme('chat',{preserveRequests:true});onPerformanceIdle();}return true;}if(remoteApp.bgmPlaying?.())return '现在放的是背景乐，点「开关背景音乐」可关';return '现在没在唱歌';},
    songSkip:()=>{if(requests?.hasCurrentSong()){el('song-skip').click();return true;}return '现在没在唱歌';},
    bgmSkip:()=>runRemoteBgmSkip(),
    bgmToggle:()=>runRemoteBgmToggle(),
    ktvVocal:()=>{const cur=music.getState();if(!requests?.hasCurrentSong()||cur.mixMode!=='ktv')return '现在没在唱 KTV 曲目';const low=(cur.mixLevels?.original??.2)<=.05;changeKtvMix(low?{instrumental:.75,original:.2,ai:.8}:{instrumental:.78,original:0,ai:.88});saveCurrentSongMix();return true;},
    patrolAck:()=>{touchOperator();return true;},
    quickPoll:()=>remoteApp.quickPoll?.()??'导演页还没准备好',
    signOff:()=>remoteApp.signOff?.({dance:el('payslip-dance')?.checked===true})??'导演页还没准备好',
    log:text=>{const row=document.createElement('div');row.textContent=text;el('platform-log').prepend(row);while(el('platform-log').children.length>12)[...el('platform-log').children].at(-1).remove();}
  });
  let remoteChain=Promise.resolve();
  function handleRemote(value,token){
    if(!value||disposed)return;
    // The list is only for looking at: whatever goes wrong drawing it must not stop the commands.
    try{if(Array.isArray(value.recent)){const list=el('remote-recent');list.replaceChildren();for(const row of value.recent.slice(-5).reverse()){const li=document.createElement('li');li.textContent=`${row.label}：${row.ok?'已执行':'没执行（'+row.reason+'）'}`;list.append(li);}if(!value.recent.length){const li=document.createElement('li');li.textContent='还没有遥控指令';list.append(li);}}}catch{}
    for(const command of Array.isArray(value.commands)?value.commands:[])remoteChain=remoteChain.then(async()=>{
      const result=await remoteRunner(command);
      try{await request('/api/remote/report',{token:lease||token,id:command.id,result},{timeoutMs:4000});}catch{}
    });
  }
  async function pump(currentFrame){
    if(!publishing||!lease||pending||disposed)return;const token=lease;pending=true;
    try{const reply=await request('/api/live/frame',{token,frame:currentFrame||frame(),remote:remoteInfo()},{timeoutMs:4000});if(Number.isSafeInteger(reply?.displays)&&reply.displays>=0)externalDisplays=reply.displays;handleRemote(reply?.remote,token);if(stalled&&lease===token){stalled=false;el('output-state').textContent='输出中';}}
    catch(error){
      if(lease!==token||!publishing||disposed)return;
      if(!stalled){stalled=true;el('output-state').textContent='画面重连中';report(error);}
      if(error.code==='PUBLISHER_EXPIRED'){
        try{const value=await request('/api/live/claim',{clientId},{timeoutMs:4000});if(lease===token&&publishing&&!disposed)lease=value.token;}
        catch(claim){if(lease===token&&claim.code==='PUBLISHER_BUSY'){publishing=false;lease=null;stalled=false;externalDisplays=0;syncPreviewHibernate(false);el('output-start').textContent='重新开始输出';el('output-state').textContent='另一页导演台已接管输出';report(claim);}}
      }
    }finally{pending=false;}
  }
  function updateBridge(value){bridgeState=value;el('bridge-state').textContent=({disconnected:'未连接',connecting:'连接中',connected:'本机消息源已连接',reconnecting:'重连中',error:'连接失败'})[value.status]||value.status;el('bridge-detail').textContent=`目标房间 ${value.roomId||'未填写'}${value.sessionRoomId?`（本场 ${value.sessionRoomId}）`:''} · 已接收 ${value.counters?.events||0} 条有效事件 · 丢弃 ${value.counters?.dropped||0} 条。${value.lastError?.message||''}`;}
  function connectEvents(){if(events)return;events=new EventSource('/api/live/events?role=studio');events.addEventListener('bridge',event=>{try{updateBridge(JSON.parse(event.data));}catch{}});events.addEventListener('platform',event=>{
    if(!lease)return;let value;try{value=JSON.parse(event.data);}catch{return;}
    if(value?.type==='comment')try{floatFeed.push(value);}catch{}
    const nickname=value.user?.nickname||'海友';
    if(value.type==='comment'){
      lastViewerChatAt=Date.now();
      if(programme==='comedy'&&comedy.routeMessage(value)){try{onViewerEngage({viewerKey:value.viewerKey,user:nickname,weight:1});}catch{}}
      else if(programme==='game'&&external.getState().mode==='external'){
        if(external.routeMessage(value)){try{onViewerEngage({viewerKey:value.viewerKey,user:nickname,weight:1});}catch{}}
        else{const routed=routeStudioComment('chat',value,game,receiveComment,handlePerformanceMessage);if(routed.route!=='chat')try{onViewerEngage({viewerKey:value.viewerKey,user:nickname,weight:routed.route==='performance'?2:1});}catch{}}
      }else{const routed=routeStudioComment(programme,value,game,receiveComment,handlePerformanceMessage);if(routed.route!=='chat')try{onViewerEngage({viewerKey:value.viewerKey,user:nickname,weight:routed.route==='performance'?2:1});}catch{}}
    }
    if(value.type==='gift')try{onGift(value);}catch{}
    // 2026-11-20: the room's head count (Douyin stats, about every 10 s) for the director's 扣1扣2 rule.
    if(value.type==='stats'){const n=Number(value.stats?.online);if(Number.isFinite(n)&&n>=0){roomOnline=n;roomOnlineAt=Date.now();}
      // 累计观看人数掉了一大截 = 直播伴侣重新开了一场（stage-wallet.js liveRestarted）：工资单从头算。
      const total=value.stats?.total===undefined?NaN:Number(value.stats.total);if(Number.isFinite(total)&&total>=0){if(liveRestarted(roomTotal,total))try{onLiveRestart({before:roomTotal,after:total});}catch{}roomTotal=total;}}
    if(['enter','follow','like'].includes(value.type))try{onAudience(value);}catch{}
    const row=document.createElement('div');row.textContent=value.type==='comment'?`${nickname}：${value.comment.text}`:value.type==='gift'?`${nickname} · ${value.gift.name} × ${value.gift.count}`:`${nickname} · ${({like:'点赞',enter:'进入',follow:'关注',stats:'在线统计'})[value.type]||value.type}`;
    el('platform-log').prepend(row);while(el('platform-log').children.length>12)el('platform-log').lastElementChild.remove();
  });}
  const run=fn=>async()=>{el('show-error').textContent='';try{await fn();}catch(error){report(error);}};
  const storyMessages={'meal':'开饭了：阿鲸报菜名、付饭钱，捧着大碗干饭约 1 分钟，有人来聊天会先停下来回答。','rent-due':'已触发房租到期；如果房东已经在门外，会再敲一次门。','power-cut':'已拉闸，工作室停电，阿鲸会摸黑接着干活。','recover':'房东宽限几天，灯也开了，剧情回到正常。','new-day':'过了一天，已扣信封笔墨 40 TK（饭钱按顿扣）。','new-month':'新的一月开始了：本月工资清零，房东和停电复位，余额保留。','support':'已记入观众打赏。'};
  const storyIdle={'meal':'阿鲸正在吃饭（或刚开过饭）。','power-cut':'已经停电了。','recover':'现在没有欠租或停电，不需要恢复。','support':'请输入 1 到 1000000 之间的整数。'};
  const storyAutoPanel=storyAutopilot&&el('story-auto-mount')?mountStoryAutopilotPanel(el('story-auto-mount'),storyAutopilot,{getWorld:getWorkshop}):null;
  for(const button of container.querySelectorAll('[data-story]'))button.addEventListener('click',()=>{const action=button.dataset.story,amount=Number(el('story-support-amount').value),done=storyAction(action,action==='support'?amount:undefined);el('story-feedback').textContent=done?storyMessages[action]:storyIdle[action]||'当前状态下这一步不需要再触发。';});
  for(const button of container.querySelectorAll('[data-poll]'))button.addEventListener('click',()=>{const r=startPoll(button.dataset.poll);el('poll-feedback').textContent=r.accepted?(Number.isFinite(r.poll.remainingMs)?`投票开始：${r.poll.question}（${Math.ceil(r.poll.remainingMs/1000)} 秒）`:'正在读取本场可唱的曲目。'):r.reason==='running'?'上一轮投票还没结束。':'这个投票暂时开不了。';});
  const renderHighlights=()=>{const list=el('highlight-list');list.replaceChildren();const items=getHighlights();if(!items.length){const li=document.createElement('li');li.textContent='还没有合适的片段：多聊几句「你」相关、打工相关的话题就会出现。';list.append(li);return;}
   for(const item of items){const li=document.createElement('li'),title=document.createElement('strong'),meta=document.createElement('small'),copy=document.createElement('button');title.textContent=item.title;meta.textContent=` 回放切入 ${item.cutAt||item.at}（${item.at} 提问 · ${item.replyAt} 回答） · ${item.tags.join(' ')}`;copy.type='button';copy.className='outline-light';copy.textContent='复制标题';copy.addEventListener('click',()=>{void navigator.clipboard?.writeText(`${item.title} ${item.tags.join(' ')}`).then(()=>{copy.textContent='已复制';},()=>{copy.textContent='复制失败';});});li.append(title,meta,copy);list.append(li);}};
  el('highlight-refresh').addEventListener('click',renderHighlights);
  el('mark-clip').addEventListener('click',run(async()=>{const note=el('mark-note').value.trim(),res=await request('/api/live-log/mark',{label:note||'手动标记名场面',note});if(res.recorded){el('mark-note').value='';el('mark-feedback').textContent='已记入本场切片标点，下播后在「下播复盘」查看回放切入时间。';}else el('mark-feedback').textContent='当前尚未连接直播间弹幕源，连接开播后打标会自动写入复盘记录。';}));
  el('opening-play').addEventListener('click',()=>{const played=playOpening();if(played)markOpening();el('poll-feedback').textContent=played?'开场白排上了，不会打断正在说的话。':'现在放不了开场白。';});
  el('starwall-show')?.addEventListener('click',()=>{const ok=showStarWall();el('poll-feedback').textContent=ok?'深海星光墙已点亮 10 秒，并排队播报致谢。':'当前正在歌舞/小剧场演出中，回到聊天时段后即可点亮星光墙。';});
  el('ambient-on')?.addEventListener('change',()=>remoteApp.syncAmbient?.());
  el('ambient-skip')?.addEventListener('click',run(async()=>{const res=await runRemoteBgmSkip();el('poll-feedback').textContent=res===true?'已切换到下一首背景音乐。':String(res);}));
  // 2026-11-24 播主：「加一个工资单归零按钮到导演后台去」。点两下才归零（不用浏览器确认框，它会卡住导演台）。
  let walletResetArmed=0;
  el('wallet-reset')?.addEventListener('click',()=>{
    const button=el('wallet-reset'),now=Date.now();
    if(now-walletResetArmed>5000){walletResetArmed=now;button.textContent='再点一次确认归零';setTimeout(()=>{if(Date.now()-walletResetArmed>=5000)button.textContent='工资单归零（新开一场）';},5100);return;}
    walletResetArmed=0;button.textContent='工资单归零（新开一场）';
    let done=false;try{done=resetWallet()===true;}catch{}
    el('poll-feedback').textContent=done?'工资单已归零：上班时长、余额、白干时间、今日工资都从现在算起':'工资单没能归零，刷新导演台后再试';
  });
  el('payslip-show').addEventListener('click',()=>{const result=showPayslip({dance:el('payslip-dance')?.checked===true});el('poll-feedback').textContent=result==='waiting'?'还有节目在排队（礼物献舞也在内），演完再跳「准点下班」、发工资条。想马上下班，再按一次「下班」，会清空排队。':result==='thanks'?'先把刚才的礼物和节目谢完，再跳「准点下班」、发工资条。':result==='dance'?'先跳「准点下班」，跳完发工资条，再念今日日记。':result?'工资条已发出，之后换成今日日记，她念完再收起。':'现在发不了工资条。';});
  container.querySelector('[data-poll-stop]')?.addEventListener('click',()=>{stopPoll();el('poll-feedback').textContent='已结束本轮投票，不计结果。';});
  el('gift-test-send').addEventListener('click',()=>{const name=el('gift-test-name').value,count=Math.max(1,Math.min(999,Math.floor(Number(el('gift-test-count').value)||1))),nickname=(el('gift-test-user')?.value||'').trim()||'本地海友',diamondCount={大啤酒:2,棒棒糖:9,鲜花:10,加油鸭:15,天鹅之梦:50,爱你哟:52,步步生莲:99,亲吻:99,神秘空投:520,嘉年华:30000}[name]||1;try{onGift({type:'gift',viewerKey:`local-test:${nickname}`,user:{id:`local-test:${nickname}`,nickname},gift:{name,count,diamondCount}});}catch{}});
  el('follow-test-send')?.addEventListener('click',()=>{const nickname=(el('gift-test-user')?.value||'').trim()||'本地海友';try{onAudience({type:'follow',viewerKey:`local-follow:${nickname}`,user:{id:`local-follow:${nickname}`,nickname}});}catch{}});
  el('viewer-test-send')?.addEventListener('click',()=>{const text=(el('viewer-test-text')?.value||'').trim(),nickname=(el('gift-test-user')?.value||'').trim()||'本地海友';if(!text)return;try{const local={queueId:crypto.randomUUID(),viewerKey:`local-viewer:${nickname}`,receivedAt:Date.now(),user:{id:`local-viewer:${nickname}`,nickname},comment:{text}};if(lease)floatFeed.push(local);routeStudioComment(programme,local,game,receiveComment,handlePerformanceMessage);el('viewer-test-text').value='';}catch{}});
  el('business-send').addEventListener('click',()=>{const service=LIVE_CAPABILITIES.find(s=>s.id===el('business-kind').value)||LIVE_CAPABILITIES[0],text=el('business-text').value.trim();if(!text){el('business-feedback').textContent='先写下想请阿鲸做的事。';return;}el('business-feedback').textContent=`${service.name}已接单，成品会显示在聊天记录中。`;if(submitRequest)submitRequest(service.command+text);else receiveComment({id:crypto.randomUUID(),user:'本地海友',text:service.command+text,viewerKey:'local-business',receivedAt:Date.now()});});
  container.querySelectorAll('[data-programme]').forEach(button=>button.addEventListener('click',()=>setProgramme(button.dataset.programme)));
  el('chat-start').addEventListener('click',run(()=>resumeConversation()));el('chat-pause').addEventListener('click',()=>pauseConversation({host:true}));
el('game-chat-start').addEventListener('click',run(()=>resumeConversation({keepProgramme:true})));el('game-chat-pause').addEventListener('click',()=>pauseConversation({host:true}));
  // V31 (operator's choice 2026-11-07): starting the output also starts answering the chat, so the room never
  // goes live with her silent. A show already on stage keeps its programme; stopping the output stops nothing else.
  el('output-start').addEventListener('click',run(async()=>{if(lease)return stopOutput();await startOutput();if(lease&&programme==='chat')await resumeConversation({keepProgramme:true});}));
  // Pre-stream check (V29): the failures that ruin a live start — no sound unlocked, no OBS
  // page subscribed, no comment source, no model or voice — each with what to do about it.
  async function preflight(){
   const rows=[],add=(ok,label,hint='')=>rows.push({ok:!!ok,label,hint}),get=async url=>{const response=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error(String(response.status));return response.json();};
   let health=null;try{health=await get('/api/health');add(true,'本地服务在线');}catch{add(false,'本地服务没有响应','先运行 start.cmd，再刷新本页');}
   if(health){
    add(health.configured,health.configured?`模型已配置（${health.model||'DeepSeek'}）`:'模型还没配置','在「设置」里填 DeepSeek 密钥');
    add(health.tts?.ready,health.tts?.ready?`语音可用（${health.tts.provider==='doubao'?'豆包声线':'备用声线'}）`:'语音不可用','检查声音设置里的语音凭据');
   }
   try{const started=performance.now(),songs=await get('/api/songs'),ready=(songs.tracks||[]).filter(track=>track.singReady).length;add(ready>0,`曲库 ${ready} 首可直接唱（${Math.round(performance.now()-started)} 毫秒）`,'先用 scripts/prepare-song-batch.mjs 备几首歌');}catch{add(false,'读不到曲库','看一下服务窗口里的报错');}
   try{
    const status=await get('/api/live/status'),bridge=status.bridge;
    add(publishing,publishing?'画面输出已开始':'画面输出还没开始','点上面的「开始画面输出」');
    add(status.displays>0,status.displays>0?`观众页已连上 ${status.displays} 个（OBS）`:'还没有观众页连上',`在 OBS 里添加浏览器源：本服务地址 + ${withAiDancePreview('/broadcast.html')}`);
    add(bridge?.status==='connected',bridge?.status==='connected'?`抖音弹幕已接入（已收 ${bridge.counters?.events||0} 条）`:'抖音弹幕还没接入','先运行采集器，再在「抖音弹幕接入」里连接');
   }catch{add(false,'读不到直播状态','看一下服务窗口里的报错');}
   // Run from a click, so asking for the audio context also unlocks it.
   try{const context=await getAudioContext();add(context?.state==='running',context?.state==='running'?'声音已解锁':'声音还没解锁','在本页随便点一下，再自检一次');}catch{add(false,'声音设备不可用','检查浏览器的声音权限');}
   try{const assets=await inspectAssetReadiness();if(assets.lfs)add(assets.lfs.ok,assets.lfs.label,assets.lfs.hint);if(assets.disk)add(assets.disk.ok,assets.disk.label,assets.disk.hint);}catch{}
   const toggles=[['dead-air-on','冷场救场和碎碎念'],['ambient-on','聊天背景音乐'],['like-goal-on','点赞目标']].map(([ref,label])=>`${label}${el(ref)?.checked!==false?'开':'关'}`).join(' · ');add(true,toggles+(filmSwitchMarkup?` · 舞蹈 MV 点播${theatre.filmState().open?'开':'关'}`:''));
   const escapeText=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
   el('preflight-list').innerHTML=rows.map(row=>`<li class="${row.ok?'ok':'bad'}">${row.ok?'✓':'✗'} ${escapeText(row.label)}${row.ok||!row.hint?'':' — '+escapeText(row.hint)}</li>`).join('');
   return rows;
  }
  el('preflight-run').addEventListener('click',run(preflight));
  el('load-music').addEventListener('click',run(async()=>{cancelRelease();presentationSuppressed=true;requests.interrupt('manual');loadRevision++;const originalVocalFile=el('original-vocal-file').files[0];await music.load({file:el('music-file').files[0],vocalFile:el('vocal-file').files[0],...(originalVocalFile?{originalVocalFile,mixMode:'ktv'}:{}),bpm:Number(el('bpm').value),beatOffset:Number(el('offset').value)});}));
  el('demo-music').addEventListener('click',run(async()=>{if(loadingDemo)return;requests.interrupt('manual');loadingDemo=true;const revision=++loadRevision;try{const res=await fetch('/art/tide-pulse-demo.wav');if(!res.ok)throw Error('试舞音频尚未就绪');const file=new File([await res.blob()],'潮汐轻拍 · 原创器乐试舞.wav',{type:'audio/wav'});if(disposed||revision!==loadRevision)return;el('bpm').value='90';el('offset').value='0';el('mouth-mode').value='none';selectPerformance('dance',{reset:true});music.load({file,bpm:90});}finally{loadingDemo=false;}}));
  const applyTiming=()=>music.setTiming({bpm:Number(el('bpm').value),beatOffset:Number(el('offset').value)});
  el('performance-kind').addEventListener('change',()=>selectPerformance(el('performance-kind').value));
  el('dance-style').addEventListener('change',()=>{if(musicFrame)applyMusicFrame(musicFrame);});
  el('play-music').addEventListener('click',run(()=>{if(performanceKind()==='singing'&&!requests.isDancing()){applyTiming();return resumeSong();}requests.stopDance();applyTiming();if(programme!=='music')setProgramme('music');return music.play();}));el('pause-music').addEventListener('click',()=>{requests.pause();renderSongTransport();});el('stop-music').addEventListener('click',()=>{requests.interrupt();music.stop();renderSongTransport();});
  el('ktv-play-pause').addEventListener('click',run(()=>{const value=getSongTransport();if(value.available&&!value.paused)return pauseProgram({preserveSong:true});return resumeSong();}));
  el('music-seek').addEventListener('input',()=>music.seek(Number(el('music-seek').value)));
  for(const name of ['bpm','offset']){
    el(name).addEventListener('change',applyTiming);
    el(name).addEventListener('input',()=>{const value=Number(el('bpm').value);if(el('bpm').value!==''&&value>=40&&value<=240&&el('offset').value!=='')applyTiming();});
  }
  el('game-start').addEventListener('click',()=>{pauseConversation({host:true});music.pause();game.start();});el('game-pause').addEventListener('click',()=>game.getState().active?game.pause():game.resume());el('game-reset').addEventListener('click',()=>{game.reset();game.start();});
  container.querySelectorAll('[data-vote]').forEach(button=>button.addEventListener('click',()=>game.vote({userId:'local-viewer',text:button.dataset.vote,name:'导演'})));
  // V42 防假死 (2026-11-14 Beijing time; 「怎么不说话」「不说话，不好玩」): connecting the danmaku source also starts
  // the conversation, as 开始画面输出 does; before, only the welcome spoke and every letter waited in a paused queue.
  el('bridge-connect').addEventListener('click',run(async()=>{await startOutput();updateBridge(await request('/api/live/bridge',{token:lease,action:'connect',url:el('bridge-url').value.trim(),roomId:el('bridge-room').value.trim()}));if(lease&&programme==='chat')await resumeConversation({keepProgramme:true});}));
  el('bridge-disconnect').addEventListener('click',run(async()=>{await startOutput();updateBridge(await request('/api/live/bridge',{token:lease,action:'disconnect'}));}));
  // 真实浏览器中导演台常被直播伴侣整窗遮挡，普通 window.setInterval 会被限频到 ≥1s 导致观众页同步超时；用内联 Worker 心跳保持稳定 10Hz，单测沙箱照旧走 setInterval。
  function startStudioTicker(tickFn,ms){
    const realDom=Boolean(globalThis.HTMLElement&&container instanceof globalThis.HTMLElement);
    if(realDom&&typeof globalThis.Worker==='function'&&typeof globalThis.Blob==='function'&&typeof globalThis.URL?.createObjectURL==='function'){
      let url='';
      try{
        url=globalThis.URL.createObjectURL(new globalThis.Blob([`setInterval(()=>postMessage(0),${ms});`],{type:'text/javascript'}));
        const worker=new globalThis.Worker(url);
        worker.onmessage=tickFn;
        return ()=>{try{worker.terminate();}catch{}try{globalThis.URL.revokeObjectURL(url);}catch{}};
      }catch{if(url)try{globalThis.URL.revokeObjectURL(url);}catch{}}
    }
    const id=setInterval(tickFn,ms);
    return ()=>clearInterval(id);
  }
  const stopTicker=startStudioTicker(()=>{
    if(disposed)return;
    const remind=el('patrol-remind');if(remind)remind.hidden=!(publishing&&bridgeState?.status==='connected'&&performance.now()-lastOperatorTouchAt>=PATROL_REMIND_MS);
    const shouldHibernate=publishing&&externalDisplays>0&&!keepDualPreview;
    syncPreviewHibernate(shouldHibernate);
    const hidden=document.hidden===true,nextFrame=hidden&&!publishing?null:frame();if(!hidden&&nextFrame)preview.contentWindow?.postMessage(shouldHibernate?{type:'ajing-preview-hibernate',hibernate:true}:{type:'ajing-preview-frame',frame:nextFrame},location.origin);
    guardStage();void pump(nextFrame);
  },100);connectEvents();
  fetch('/api/live/status').then(r=>r.json()).then(s=>{if(!disposed&&s.bridge)updateBridge(s.bridge);}).catch(report);
  let autoGate=null;
  const autoParams=new URLSearchParams(globalThis.location?.search||'');
  if(autoParams.get('autolive')==='1'&&typeof document!=='undefined'&&document.body){
    const autoRoom=(autoParams.get('room')||'').trim();
    const autoWs=(autoParams.get('ws')||el('bridge-url')?.value||'ws://127.0.0.1:8888').trim();
    if(el('bridge-url'))el('bridge-url').value=autoWs;
    if(el('bridge-room'))el('bridge-room').value=autoRoom;
    const toolsDetails=container.querySelector('details.live-programme-tools');if(toolsDetails)toolsDetails.open=true;
    const bridgeDetails=el('bridge-room')?.closest('details');if(bridgeDetails)bridgeDetails.open=true;
    try{const clean=new URL(globalThis.location.href);for(const k of ['autolive','room','ws'])clean.searchParams.delete(k);globalThis.history?.replaceState?.(null,'',clean.pathname+clean.search+clean.hash);}catch{}
    const baseTitle=document.title||'鲸隙 · 阿鲸的直播间';
    let initialDisplays=0,gateTriggered=false;
    const gate=document.createElement('button');autoGate=gate;
    gate.type='button';gate.id='autolive-gate';
    gate.style.cssText='position:fixed;inset:0;z-index:2147483647;border:0;margin:0;padding:32px;cursor:pointer;background:rgba(6,28,42,.9);color:#eafff7;font:600 22px/1.6 "Microsoft YaHei",system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center';
    gate.innerHTML='<span>正在一键就绪大肥鱼直播间…</span><small style="font-size:15px;opacity:.82;font-weight:400">脚本将自动点击此处解锁声音、连接弹幕并弹出 9:16 纯净舞台（若未自动触发，请轻点屏幕任意位置）</small>';
    gate.addEventListener('click',()=>{
      if(gateTriggered)return;gateTriggered=true;document.title=baseTitle;gate.remove();autoGate=null;
      let audioReady;try{audioReady=Promise.resolve(getAudioContext()).catch(()=>{});}catch{audioReady=Promise.resolve();}
      if(initialDisplays<=0&&typeof window!=='undefined'){
        const availH=window.screen?.availHeight||1032,availW=window.screen?.availWidth||1920;
        const unit=Math.floor(Math.min((availH-100)/16,(availW-32)/9,80));
        if(unit>=20){
          const w=unit*9,h=unit*16,left=Math.max(0,availW-w-20);
          const popup=window.open(withAiDancePreview('/broadcast.html'),'ajing-portrait-output',`popup,width=${w},height=${h},left=${left},top=18`);
          if(popup)popup.opener=null;
        }
      }
      void (async()=>{
        await audioReady;
        try{
          await startOutput({takeover:true});
          if(!disposed&&lease&&autoRoom)updateBridge(await request('/api/live/bridge',{token:lease,action:'connect',url:autoWs,roomId:autoRoom}));
          if(!disposed&&lease&&programme==='chat')await resumeConversation({keepProgramme:true});
          remoteApp.syncAmbient?.();
        }catch(err){report(err);}
        for(let i=0;i<32&&!disposed;i++){
          try{const s=await (await fetch('/api/live/status')).json();if((s?.displays||0)>0&&s?.bridge?.status==='connected')break;}catch{}
          await new Promise(r=>setTimeout(r,250));
        }
        if(!disposed){await preflight();container.querySelector('.output-controls')?.scrollIntoView({behavior:'smooth',block:'start'});}
      })();
    },{once:true});
    void fetch('/api/live/status').then(r=>r.json()).then(s=>{initialDisplays=Number(s?.displays)||0;}).catch(()=>{}).finally(()=>{
      if(!disposed&&!gateTriggered){document.body.append(gate);document.title=`${baseTitle} · 待自动开播`;gate.focus?.();}
    });
  }
  // 才艺片段：旧的实时小舞只在 ?originals 调试时用，直播默认走片段。
  const stageClipsOn=()=>!originalsAllowed()&&STAGE_CLIPS.length>0&&theatre.stageClipsReady();
  function handlePerformanceMessage(event,{manual=false,directorFilm=manual}={}){
    const named=resolveShortTheatreCommand(event?.text);
    if(directorFilm&&named&&getShortTheatreClip(named.clipId)?.kind==='dance-mv'){
      onPerformanceNotice(requestDirectorFilm(named.clipId));
      return true;
    }
    const clipsOn=stageClipsOn(),clipStage=programme==='chat'||programme==='theatre',ownRequest=isRoomOwnRequest(event?.viewerKey),who=event?.displayName||'海友';
    if(clipsOn){
      if(event?.viewerKey==='local:下班'){if(clipStage&&theatre.startSignoffClip())return true;}
      else{
        const ask=resolveStageClipCommand(event?.text);
        if(ask){if(!clipStage){onPerformanceNotice(STAGE_CLIP_NOTICES.busy);return true;}theatre.requestStageClip({clipId:ask.clip?.id||null,pool:'request',silent:ownRequest,requester:who});return true;}
      }
    }
    // Original routines are off air (dance-library.js ORIGINALS_ON_AIR): a dance asked for by name or not, by a viewer or
    // by the room itself, becomes a request for the film whose turn it is. The sign-off dance is the one exception.
    if(!originalsAllowed()&&event?.viewerKey!=='local:下班'&&!resolveShortTheatreCommand(event.text)&&parseDanceRequest(event.text)){
      // 成片改为送礼专属舞台：520钻+献舞优先排汐姐三支压轴舞，心愿池20/20优先排阿鲸小短腿舞和肥鱼摇；免费弹幕与自动节点改走短才艺或礼貌说明。
      const unlockedShow=/^local:(?:点赞目标|投票结果|献舞|心愿池)/u.test(event.viewerKey||''),giftDance=/^local:(?:献舞|心愿池)/u.test(event.viewerKey||'');
      const wantedPerformer=/^local:献舞/u.test(event.viewerKey||'')?'xijie':/^local:心愿池/u.test(event.viewerKey||'')?'ajing':null;
      if(clipsOn&&(clipStage||unlockedShow)&&theatre.filmBlocked({minor:isMinorViewer(event.displayName||''),source:giftDance?'gift':'danmaku'})){
        if(unlockedShow){theatre.startGiftClip({pool:giftDance?'giftFallback':'like',requester:who});return true;}
        // 2026-11-16 复盘: 「我想看蓝色大肥鱼跳舞」 three times, and nothing on air answered — the notice only reached the
        // director's feed. She now says where her dances are (the 节目单), then a small show plays when one is ready.
        // 2026-11-20 复盘: she said 「先给你来段小才艺」 at 11:33 and nothing played — no dance clip was ready, so nothing was
        // asked for. The dance pool falls back to any ready clip; when the stage is busy the theatre already says so.
        const shown=theatre.requestStageClip({pool:'dance',silent:ownRequest,requester:who});
        if(!ownRequest&&event?.viewerKey&&!String(event.viewerKey).startsWith('local:')&&shown?.status!=='blocked')onDanceAsk({viewerKey:event.viewerKey,name:event.displayName||'',showing:shown?.status==='started'||shown?.status==='queued'});
        return true;
      }
      const command=theatre.nextFilmCommand(wantedPerformer?{performer:wantedPerformer}:undefined);
      if(!command){onPerformanceNotice('舞蹈 MV 还没准备好，先聊会儿天。');return true;}
      event={...event,text:command};
    }
    if(resolveShortTheatreCommand(event.text)){if(programme!=='chat'&&programme!=='theatre'&&!/^local:(?:点赞目标|投票结果|献舞|心愿池)/u.test(event.viewerKey||'')){report(Error('当前节目正在进行，稍后再点小剧场。'));return true;}return theatre.routeMessage(event);}if(resolveComedyCommand(event.text)){if(programme==='music'||programme==='game'||programme==='theatre'){report(Error('当前节目正在进行，请到「下班开麦」选择这个话题。'));return true;}setProgramme('comedy');return !!comedy.routeMessage(event);}return requests.handleMessage(event,{manual});}
  return {stageClipsOn,hasWaitingTheatre:()=>Boolean(theatre.hasWaiting?.()),warmCatalog:()=>requests?.warmCatalog?.(),readySongCount:()=>requests?.readySongCount?.()??null,matchReadyCatalogSong:ask=>requests?.matchReadyCatalogSong?.(ask)??null,suggestSongs:()=>requests?.suggestSongs?.()??[],stageClipOverdue:()=>theatre.stageClipOverdue(),stageClipAutoDue:opts=>stageClipsOn()&&programme==='chat'&&theatre.stageClipAutoDue(opts),markStageClipAuto:()=>theatre.markStageClipAuto(),playAutoStageClip:()=>programme==='chat'&&theatre.requestStageClip({pool:'auto',silent:true,requester:'大家'}).status!=='none',filmAutoDue:opts=>programme==='chat'&&theatre.filmAutoDue(opts),peekAutoFilm:()=>theatre.peekAutoFilm(),markFilmAuto:()=>theatre.markFilmAuto(),playAutoFilm:clipId=>programme==='chat'&&theatre.startAutoFilm(clipId),playDailyRoutine:clipId=>programme==='chat'&&theatre.startDailyRoutine(clipId),
    canStartGiftShow:()=>programme==='chat'&&(stageClipsOn()?!theatre.isBusy()&&!theatre.stageClipPending()&&(requests?.pendingShows?.()||0)===0:!!requests?.canQueueGiftShow?.()),
    startGiftShow:({danceId,title,displayName})=>stageClipsOn()?theatre.startGiftClip({pool:String(danceId).endsWith(':like')?'like':'gift',requester:displayName}):!!requests?.queueGiftShow?.({danceId,showTitle:title,displayName,fromBeat:GIFT_SHOW_FROM_BEAT}),pendingSongs:()=>requests?.summary?.()?.pendingCount||0,
    // Viewers in the room now, or null when no head count came in the last 2 minutes.
    roomOnline:()=>roomOnlineAt&&Date.now()-roomOnlineAt<120000?roomOnline:null,pendingShows:()=>(requests?.pendingShows?.()||0)+(programme==='theatre'&&theatre.isBusy()||programme==='comedy'&&comedy.isBusy()?1:0),clearShows(){requests?.clearShows?.();},deadAirEnabled:()=>el('dead-air-on')?.checked!==false,ambientEnabled:()=>el('ambient-on')?.checked!==false,likeGoalEnabled:()=>el('like-goal-on')?.checked!==false,rotationEnabled:()=>el('rotation-on')?.checked===true,nextShow:()=>el('next-show')?.value??'',isPublishing:()=>publishing,getStage:()=>({dance:requests.danceFrame(),song:requests.summary()?.current||null,theatre:programme==='theatre'?theatre.getState():null}),handlePerformanceMessage,offerGiftFilm:options=>programme==='game'?null:theatre.offerGiftFilm(options),startGiftFilm:film=>theatre.startGiftFilm(film),offerGiftPiano:options=>programme==='game'?null:theatre.offerGiftPiano?.(options)||null,startGiftPiano:piano=>theatre.startGiftPiano?.(piano)||false,getSongTransport,resumeSong,pauseProgram,isPerforming(){return programme==='music'?requests.isDancing()||!presentationSuppressed&&['starting','playing','buffering','paused'].includes(music.getState().state):programme!=='chat';},resumeChat(){setProgramme('chat',{preserveRequests:true});if(songsStoppedByHost){songsStoppedByHost=false;const songs=requests?.getState?.();if(songs&&songs.autoPlay===false&&songs.pauseReason==='host-stop')requests.resumeAutoPlay?.();}},dispose(){disposed=true;autoGate?.remove?.();hibernateCover?.remove?.();storyAutoPanel?.dispose();theatre.dispose();comedy.dispose();cancelNarration();previewOwner.dispose();external.dispose();cancelRelease();requests.dispose();loadRevision++;stopTicker();events?.close();music.dispose();gameView.dispose();scene.setProgramPose?.(null);renderSongTransport();if(lease)fetch('/api/live/release',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:lease}),keepalive:true}).catch(()=>{});}};
}

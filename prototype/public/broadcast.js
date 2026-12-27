import {mountRoomHud} from './studio-room.js';
import {createShortTheatrePlayer,theatreWaitingView} from './short-theatre-player.js';
import {createStageLights} from './stage-lights.js';
import {mountBroadcastPorthole,portholeLayer} from './broadcast-porthole.js';
import {SHORT_THEATRE_CLIPS} from './short-theatre-library.js';
import {mountCozyOverlay} from './cozy-interactions.js';
import {createBroadcastStage} from './broadcast-stage.js';
import {getDanceById} from './dance-library.js';
import {sampleDancePose} from './dance-choreography.js';
import {normalizeReferenceDanceFrame} from './reference-dance-transport.js';
import {sampleBroadcastPerformance} from './music-presentation.js';
import {mountLighthouseGame} from './lighthouse-game-view.js';
import {mountLiveShowHud} from './live-show-hud.js';
import {createGameCaptureReceiver} from './game-capture.js';
import {paginateCaption,selectCaptionPage} from './caption-pages.js';
import {liveCaptionSource} from './live-caption-source.js';
import {createBroadcastPreview} from './broadcast-preview.js';
import {renderPollCard,renderGiftLegend,renderGiftNext,renderLearningBadge,renderRollCallCard,renderLikeGoalCard,renderWageBoard} from './live-poll-view.js';
import {renderPerkCard} from './stage-perk-card.js';
import {renderBoxHero} from './box-hero.js';
// 2026-11-19 本场 token 余额条 (stage-wallet.js / .css), look-boxroom only.
import {renderStageWallet} from './stage-wallet.js';
// 2026-11-24 深夜故事会：夜晚灯光和故事名面板（night-story-stage.js / night-story.css），look-boxroom 聊天时。
import {createNightStoryStage,mountNightLight,renderNightStory} from './night-story-stage.js';
let walletCard=null,nightStoryCard=null;const nightStoryStage=createNightStoryStage();
// 2026-11-21 今日工资单 (pay-panel.js / .css), look-boxroom only, from the same stageWallet field.
import {renderPayPanel} from './pay-panel.js';
let payPanel=null;
import {renderFirewallCard} from './firewall-bit.js';
import {renderStageBitCard} from './stage-bit-card.js';
import {renderBlindBoxTransform} from './blind-box-transform.js';
import {renderPfpReveal} from './pfp-box-reveal.js';
import {renderWishBottle} from './wish-bottle-view.js';
let bbfView=null,wishView=null,pfxView=null;
import {renderSongDeskCard} from './song-desk.js';
import {renderReadReceipts} from './read-receipts-view.js';
import {renderPayslipCard} from './payslip.js';
import {renderLetterStage} from './letter-delivery.js';
import {danceCredit} from './gift-reactions.js';
import {renderGiftSpotlight,decodeSpotlightReaction} from './gift-spotlight.js';
import {mountSafeAreaGuides} from './safe-area-guides.js';
import {mountTheatreOverlays} from './theatre-overlays.js';
import {singingLoopFor,mountSingingLoop,chatLoopsFor,mountChatLoop} from './stage-loops.js';
import {mountChatGesture} from './chat-gestures.js';
import {mountChatAura,mountChatExpressions} from './chat-expressions.js';
import {mountWhaleSpout} from './whale-spout.js';
// 2026-11-19 唱歌歌词（stage-lyrics.js，/api/songs/lyrics）。
import {mountStageLyrics} from './stage-lyrics.js';
import {mirrorVideoToCanvas} from './video-canvas.js';
// 2026-11-19 观众的话上画面（danmaku-float.js / .css）：服务器清洗过的弹幕飘一次。
import {mountDanmakuFloat} from './danmaku-float.js';
import {renderStarWall} from './star-wall.js';
import {renderAlbumWall} from './pfp-album-wall.js';
import {renderNowStrip} from './now-strip.js';

const $=id=>document.getElementById(id),root=$('broadcast');
const params=new URLSearchParams(location.search),isPreview=params.has('preview'),obsGame=params.get('gameCapture')==='obs';
// V35 look (public/stage-look-v35.css): the default since 2026-11-08 (operator: 「把V35设成默认」);
// broadcast.html?look=v31 shows the look before it, for comparison.
// 2026-11-18 盲盒C位 look-boxroom (public/stage-look-boxroom.css, box-hero.js): the default, on top of V35; ?look=v35 is the look before it.
const look=params.get('look')||'boxroom';
if(look==='boxroom')document.getElementById('broadcast')?.classList.add('look-v35','look-boxroom');
else if(/^v\d{2}$/.test(look))document.getElementById('broadcast')?.classList.add(`look-${look}`);
// 2026-11-20 进房率 stage sign (now-strip.js). 2026-11-21 午场后播主定「把有问必答面板去掉」: it sat on her legs and on the talent
// films. Off by default now; broadcast.html?nowstrip=1 brings it back.
const nowStripOn=params.get('nowstrip')==='1';
// V37: broadcast.html?guides=1 marks Douyin's assumed top bar and comment stream for the trial show's phone screenshots.
if(params.get('guides')==='1')mountSafeAreaGuides(root);
// 视频画面镜像到画布（video-canvas.js）：推流软件的窗口捕获抓不到 <video> 的硬件叠加层，抓得到画布。默认开；?nativevideo 关闭、直接显示 <video>；画布画不出来自动退回。
// 聊天循环三条只画正在播的（当前显示的和正在淡出的），其余不画；片段/成片、唱歌循环按 hidden 和暂停状态走。导演页自己出声的 <video> 不在这里，不镜像。
let latest=null;
const theatreVideo=$('theatre-video');
function refreshTheatreCover(){if(latest?.programme==='theatre')chatLoopDisplay(latest);}
const theatreMirror=mirrorVideoToCanvas(theatreVideo,{onFirstFrame:refreshTheatreCover,onFallback:refreshTheatreCover,enabled:!isPreview||params.has('forcecanvas')});
function theatreHasPicture(){
 if(theatreVideo.hidden)return false;
 if(theatreMirror&&!theatreMirror.isFallback())return theatreMirror.hasFrame();
 return theatreVideo.readyState>=2&&theatreVideo.currentSrc===theatreVideo.src;
}
theatreVideo.addEventListener('loadeddata',refreshTheatreCover);
mirrorVideoToCanvas($('sing-loop'));
for(const id of ['chat-loop-idle','chat-loop-think','chat-loop-talk','chat-loop-gesture'])mirrorVideoToCanvas($(id),{shouldDraw:video=>!video.paused});
const previewStatus=createBroadcastPreview({enabled:isPreview,previewId:params.get('previewId')});
if(obsGame)document.documentElement.classList.add('obs-game');
const showHud=mountLiveShowHud(root,{variant:isPreview?'preview':'output'});
let captureReceiver=null,captureSession=null;
function clearCapture(){captureReceiver?.dispose();captureReceiver=null;captureSession=null;$('external-game-window').dataset.connected='false';}
function gameDisplay(frame){const ext=frame.programme==='game'&&frame.externalGame?.mode!=='local';root.dataset.gameMode=ext?'external':'local';$('external-game-window').hidden=!ext;$('game-window').hidden=frame.programme!=='game'||ext;
 if(!ext||!frame.captureSession||obsGame)clearCapture();else if(captureSession!==frame.captureSession){clearCapture();captureSession=frame.captureSession;captureReceiver=createGameCaptureReceiver($('external-game-video'),{sessionId:captureSession,onStatus(s){$('external-game-window').dataset.connected=String(s.status==='receiving');$('external-game-status').textContent=s.message||'等待游戏画面';}});}
 const vote=ext?frame.externalGame?.vote:null;$('game-vote-strip').hidden=!vote;
 if(vote){const labels=vote.options||[];$('game-vote-strip').querySelector('span').textContent=labels.map((o,i)=>`${i+1} ${o.label} ${vote.counts?.[o.id]||0}票`).join('  /  ');$('game-vote-strip').querySelector('b').textContent=vote.status==='open'?`${vote.remainingSeconds}s`:vote.status==='cancelled'?'已取消':'建议已收齐';}
}
if(new URLSearchParams(location.search).get('layout')==='landscape')root.classList.add('landscape');
const stage=createBroadcastStage($('broadcast-avatar'),{floor:!root.classList.contains('landscape'),onReady:()=>$('avatar-fallback').hidden=true,onFirstFrame:()=>previewStatus.markRendered(),onError:()=>{$('output-status').textContent='角色备用画面';previewStatus.error();}});
const roomHud=mountRoomHud(root),cozyOverlay=mountCozyOverlay(root,{origin:{x:50,y:32}});roomHud.render();let lastReaction=0,reactionActive=false;
const labels={chat:['01 / DEEP SEA LETTERS','潮汐信箱','人间的小心事，寄到海底慢慢说。'],music:['02 / MOONLIT TIDE','月潮音乐会','一首歌的时间，和海浪轻轻摇摆。'],game:['03 / TIDAL EXPEDITION','漂流信笺救援队','本鲸领航，你来决定下一条航道。']};
const clock=seconds=>`${String(Math.floor((seconds||0)/60)).padStart(2,'0')}:${String(Math.floor((seconds||0)%60)).padStart(2,'0')}`;
labels.comedy=['04 / AFTER HOURS','阿鲸下班开麦','工作可以暂停，嘴硬照常营业。'];
labels.theatre=['05 / LITTLE THEATRE','海底小剧场','一段小戏，一首琴曲。'];
// OBS on this computer stays tight to the director's sound. A phone over Wi-Fi is silent, so it is left to play and interrupted far less.
const localCapture=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const theatreRoleKey=isPreview?'preview':'output',realTheatreMedia=Boolean(globalThis.HTMLMediaElement&&theatreVideo instanceof globalThis.HTMLMediaElement),warmedClipIds=new Set();
function warmOutputClip(clipId){
 if(!realTheatreMedia||!clipId||warmedClipIds.has(clipId)||typeof globalThis.fetch!=='function')return;
 const clip=SHORT_THEATRE_CLIPS.find(c=>c.id===clipId&&c.status==='ready'&&c.verification?.sha256);
 if(!clip)return;
 warmedClipIds.add(clipId);if(warmedClipIds.size>24)warmedClipIds.delete(warmedClipIds.values().next().value);
 const targetUrl=`${clip.url}?v=${clip.verification.sha256.slice(0,12)}&r=${encodeURIComponent(theatreRoleKey)}`;
 void globalThis.fetch(targetUrl,{cache:'force-cache'}).then(r=>r.ok?r.blob():null).catch(()=>{});
}
const theatreOutput=createShortTheatrePlayer($('theatre-video'),{catalogue:SHORT_THEATRE_CLIPS,role:'output',cacheKey:theatreRoleKey,driftTolerance:localCapture?.65:1.5,softDriftTolerance:localCapture?.10:.4,syncTimeoutMs:localCapture?4500:6000,onState:s=>{
 theatreVideo.hidden=!s.id;
 if(!s.id)theatreMirror?.sync();
 const waiting=$('theatre-waiting'),note=theatreWaitingView(s.state,theatreHasPicture());waiting.hidden=note.hidden;waiting.textContent=note.text;
 refreshTheatreCover();
}});
const stageLightCanvas=$('stage-lights');
const stageLights=createStageLights(stageLightCanvas,{lightLayer:$('stage-beams'),video:theatreVideo});
const broadcastPorthole=mountBroadcastPorthole({chatVideo:$('chat-loop-idle'),theatreVideo});
function stopTheatreOutput(reason){const s=theatreOutput.getState();if(s.id!==null||!['idle','stopped'].includes(s.state))theatreOutput.stop(reason);}
const theatreOverlays=mountTheatreOverlays(root,{isFilm:id=>SHORT_THEATRE_CLIPS.find(clip=>clip.id===id&&clip.kind==='dance-mv'),isClip:id=>['stage-clip','daily-routine','piano'].includes(SHORT_THEATRE_CLIPS.find(clip=>clip.id===id)?.kind)});
function theatreDisplay(frame){
 theatreOverlays.render(frame);
 const active=frame?.programme==='theatre';$('theatre-window').hidden=!active;
 const film=active&&frame.theatre?.id?SHORT_THEATRE_CLIPS.find(clip=>clip.id===frame.theatre.id):null;
 stageLights.show(film?.layered?{light:frame.stageLight,pulse:film.pulse}:null);
 // 才艺片段铺满舞台，样式（上移、放大）按 kind 在 live-show-layout.css 里调；kind 来自本页的片库，不来自帧。
 $('theatre-video').dataset.kind=film?.kind||'';$('theatre-window').dataset.kind=film?.kind||'';root.dataset.theatreKind=film?.kind||'';
 root.dataset.theatreScenery=film?.kind==='dance-mv'&&film.layered===false?'film':'';
 // 个别片子的画面位置在清单里（frame:{shift,scale}），按 id 取，不来自帧。
 for(const [name,value,unit] of [['--stage-clip-shift',film?.frame?.shift,'%'],['--stage-clip-scale',film?.frame?.scale,'']])Number.isFinite(value)?$('theatre-video').style.setProperty(name,`${value}${unit}`):$('theatre-video').style.removeProperty(name);
 if(active&&frame.theatre?.id){
  // 先去掉 hidden（display:none）再调 sync->load()，避免 Chromium 以隐藏暂停轨道初始化解码器后又立刻二次重置硬解。
  if(theatreVideo.hidden){theatreVideo.hidden=false;theatreMirror?.sync();}
  theatreOutput.sync(frame.theatre);return;
 }
 if(active&&frame.theatre&&theatreOutput.getState().id)theatreOutput.sync(frame.theatre);
 stopTheatreOutput('programme');
 if(active){$('theatre-waiting').hidden=false;$('theatre-waiting').textContent='等待导演选择已验收的节目。';}
}
// 唱歌循环片（stage-loops.js）：演唱期间铺满 9:16 舞台，盖住实时小人和原来的 CSS 舞台背景（live-show-layout.css 里 data-sing-loop=on）。
// 只按帧里已有的 programme 和 media.performanceKind 判断；歌曲暂停视频就暂停，歌停了就撤掉。网址带 ?originals、清单没有这一条、文件读出来对不上，都退回实时小人。
const singLoopView=mountSingingLoop(root,$('sing-loop'),{loop:singingLoopFor(),fadeOutMs:250});
const singLoopDisplay=frame=>singLoopView.render(frame);
// 才艺片段/舞蹈成片刚选定、视频还没出画面的那几秒（最多 4 秒），聊天循环继续垫着，不露片库底色和「等待」字样；出画面后撤掉。
let theatreSince=0,coveredPlayback=null;
function theatreHold(frame){
 if(!frame?.theatre?.id||theatreHasPicture())return false;
 return performance.now()-theatreSince<4000;
}
// 聊天循环片（stage-loops.js）仅绘制站在地毯上的透明人物，后面是高清房间与持续游动的海窗。
// 说话、在想都按帧里已有的字段判断（pose.speaking、口型、who、caption），没有新字段。网址带 ?originals、清单缺条目、文件对不上、视频出错，都退回老房间和实时小人。
const chatLoopView=mountChatLoop(root,$('chat-loop'),{idle:$('chat-loop-idle'),think:$('chat-loop-think'),talk:$('chat-loop-talk')},{loops:chatLoopsFor(),holdMs:850,coverSinging:()=>singLoopView.isUsable(),hold:theatreHold});
function chatLoopDisplay(frame){
 const playback=frame?.programme==='theatre'?frame.theatre?.playbackId:null;
 if(playback!==coveredPlayback){coveredPlayback=playback;theatreSince=performance.now();}
 const on=chatLoopView.render(frame);chatGestureView.render(frame);chatExpressionView.render(frame);whaleSpoutView.render(frame);chatAuraView.render();return on;
}
// 聊天时的动作片段（chat-gestures.js）：做挥手等动作时在循环片上播一次透明片段，播完接回循环。
const chatGestureView=mountChatGesture(root,$('chat-loop-gesture'),{onEnd:()=>chatLoopView.toStart(),...(isPreview&&params.has('markcheck')?{gapMs:0,restMs:0}:{})});
// 氛围特效：动作片段在播时，人物两侧飘它配的爱心、星星、小花（片段里只有人，没有漫画效果）。
const chatAuraView=mountChatAura(root,$('chat-loop-aura'),{clipId:()=>chatGestureView.playingId()});
// 表情层（chat-expressions.js）：回复选的表情在循环片上看不见，这里按表情在头边出漫画符号、腮红，人物轻轻动一下。放在动作片段之后算：片段在播就不出。
// expression-check.html（表情验收页）的预览带 markcheck：同一种符号可以连着看，不等间隔。只在预览里认，直播观众页不认。
const chatExpressionView=mountChatExpressions(root,$('chat-loop-marks'),{busy:()=>chatGestureView.isPending(),...(isPreview&&params.has('markcheck')?{speechGapMs:0,quietGapMs:0}:{})});
// 2026-11-19 头顶喷水 (whale-spout.js): the 'spout' action, happy faces and now and then on her own.
const stageLyrics=mountStageLyrics(root);
const danmakuFloat=mountDanmakuFloat(root);
const whaleSpoutView=mountWhaleSpout(root,$('chat-loop-spout'),{busy:()=>chatGestureView.isPending()});
function comedyDisplay(frame){
 const box=$('comedy-vote'),c=frame.programme==='comedy'?frame.comedy:null,v=c?.vote;
 box.hidden=!c;root.dataset.comedyPhase=c?.phase||'idle';if(!c)return;
 box.dataset.phase=c.phase;const open=v?.status==='open';
 box.querySelector('strong').textContent=open?(v.type==='topic'?'今晚先聊哪件事？':'这一段，接住了吗？'):c.phase==='performing'?`原创小剧场 · ${Math.min((c.beatIndex||0)+1,c.totalBeats||1)} / ${c.totalBeats||1}`:'下班后的海底小剧场';
 box.querySelector('p').textContent=open?v.options.map((o,i)=>`${i+1} ${o.label} · ${v.counts[o.id]||0}票`).join('　'):c.phase==='performing'?'等这段讲完，再投「好笑 / 冷」。':c.feedback||c.title;
 box.querySelector('small').textContent=open?`${v.remainingSeconds} 秒 · 一人一票`:'给刚下班的你 · 原创试播';
}
const pageIndicator=document.createElement('small');pageIndicator.className='caption-page';pageIndicator.setAttribute('aria-label','字幕页码');
const quoteIndicator=document.createElement('small');quoteIndicator.className='caption-quote';quoteIndicator.hidden=true;
const subtitle=$('broadcast-subtitle'),captionCard=subtitle.parentElement;
subtitle.before(quoteIndicator);captionCard.append(pageIndicator);
// Same paragraph selector, computed fonts and exact content width as the visible
// text. Measure whole runs so browser wrapping, emoji and explicit newlines agree.
const captionMeasure=document.createElement('p');captionMeasure.setAttribute('aria-hidden','true');
captionMeasure.style.cssText='position:fixed;left:-10000px;top:0;visibility:hidden;pointer-events:none;margin:0;padding:0;min-height:0;max-height:none;height:auto;';
captionCard.append(captionMeasure);
const quietPose=sampleDancePose({playing:false});
// 2026-11-18 深海灯塔 is the local game (public/lighthouse-game.js); the stage only draws the director's state.
const emptyGame={kind:'lighthouse',status:'ready',active:false,row:0,col:1,goal:30,checkpoint:10,lives:3,maxLives:3,pearls:0,voteCounts:[0,0,0],rows:[{i:0,p:[0,1,2],pearl:-1,crab:-1},{i:1,p:[0,2],pearl:2,crab:-1},{i:2,p:[1],pearl:1,crab:-1}]};
let pausedSnapshot=null,lastArrival=0,raf=0;
let captionProgramme='',captionText='',captionPages=[],captionStartedAt=0,captionOffset=null,visiblePage=-1,captionDirty=true;

function repaginateCaption(){
  const bounds=root.getBoundingClientRect(),cardStyle=getComputedStyle(captionCard),textStyle=getComputedStyle(subtitle),textRect=subtitle.getBoundingClientRect();
  if(bounds.width<10||textRect.width<5||cardStyle.display==='none')return;
  const number=value=>Number.parseFloat(value)||0;
  const safe=number(cardStyle.getPropertyValue('--caption-safe-bottom'))||.70;
  const lineHeight=number(textStyle.lineHeight)||number(textStyle.fontSize)*1.45;
  const available=bounds.top+bounds.height*safe-textRect.top-number(textStyle.marginBottom)-number(cardStyle.paddingBottom)-number(cardStyle.borderBottomWidth)-1;
  const rawMaxHeight=Math.max(0,Math.min(available,lineHeight*3));
  const fitMaxHeight=Math.max(lineHeight*1.08,rawMaxHeight);
  captionMeasure.style.width=`${textRect.width}px`;
  captionPages=paginateCaption(captionText,{maxUnits:256,fits(text){captionMeasure.textContent=text;return captionMeasure.getBoundingClientRect().height<=fitMaxHeight+.05&&captionMeasure.scrollWidth<=Math.ceil(textRect.width)+1;}});
  const fitsBudget=text=>{captionMeasure.textContent=text;return captionMeasure.getBoundingClientRect().height<=rawMaxHeight+.05&&captionMeasure.scrollWidth<=Math.ceil(textRect.width)+1;};
  captionCard.dataset.safeBottom=String(safe);captionCard.dataset.pageCount=String(captionPages.length);
  captionCard.dataset.layoutFits=String(captionPages.every(page=>!page.oversized&&fitsBudget(page.text)));
  captionMeasure.textContent='';captionDirty=false;visiblePage=-1;
}

function setCaption(value,offset,now=performance.now()){
  const text=typeof value==='string'&&value?value:'今天，也陪你一会儿。';
  if(text!==captionText||captionProgramme!==root.dataset.programme){captionProgramme=root.dataset.programme;captionText=text;captionDirty=true;captionPages=paginateCaption(text,{maxUnits:18});captionStartedAt=now;visiblePage=-1;}
  captionOffset=offset;
  renderCaption(now);
}
function renderCaption(now){
  if(captionDirty)repaginateCaption();
  else if(captionPages.length<2&&visiblePage===0)return;
  const index=selectCaptionPage(captionPages,{offset:captionOffset,elapsedSeconds:(now-captionStartedAt)/1000});
  if(index===visiblePage)return;visiblePage=index;
  subtitle.textContent=captionPages[index]?.text||'';
  captionCard.dataset.pageStart=String(captionPages[index]?.start??0);captionCard.dataset.pageEnd=String(captionPages[index]?.end??0);
  pageIndicator.textContent=captionPages.length>1?`${index+1} / ${captionPages.length}`:'';
  pageIndicator.hidden=captionPages.length<2;
}
const captionResize=new ResizeObserver(()=>{captionDirty=true;renderCaption(performance.now());});captionResize.observe(root);
document.fonts?.ready.then(()=>{captionDirty=true;renderCaption(performance.now());});
const game={getState:()=>latest?.game||pausedSnapshot?.game||emptyGame};
const gameView=mountLighthouseGame($('game-canvas'),game,{autoUpdate:false,interactive:false});
setCaption($('broadcast-subtitle').textContent,null);

function offline(){
  nowStripView=renderNowStrip(broadcastRoot,null,nowStripView,{visible:false});
  payPanel=renderPayPanel(broadcastRoot,null,payPanel);
  bitCard=renderStageBitCard(broadcastRoot,null,bitCard);
  pfxView=renderPfpReveal(broadcastRoot,null,pfxView);
  starWallView=renderStarWall(broadcastRoot,null,starWallView);
  albumWallView=renderAlbumWall(broadcastRoot,null,albumWallView);
  if(latest){
    pausedSnapshot={...latest,dance:latest.dance?{...latest.dance,playing:false}:null,media:latest.media?{...latest.media,playing:false}:null,
      game:latest.game?{...latest.game,status:latest.game.status==='finished'?'finished':'paused',active:false,events:[],invulnerable:false}:null};
  }
  latest=null;stageLyrics.clear();danmakuFloat.clear();chatLoopDisplay(null);singLoopDisplay(null);stopTheatreOutput('disconnected');theatreOverlays.clear();if(!$('theatre-window').hidden){$('theatre-waiting').hidden=false;$('theatre-waiting').textContent='画面已暂停，等待导演台重新连接。';}clearCapture();$('game-vote-strip').hidden=true;$('comedy-vote').hidden=true;showHud.render(null);root.dataset.playing='false';stage.setPose(quietPose);cozyOverlay.clear();roomHud.reaction('');reactionActive=false;letterView=renderLetterStage(broadcastRoot,null,letterView);giftSpotlightCard=renderGiftSpotlight(broadcastRoot,null,giftSpotlightCard);perkCard=renderPerkCard(broadcastRoot,null,perkCard);
  $('output-status').textContent='画面同步已暂停';$('programme-detail').textContent='等待导演台重新连接';
  $('broadcast-who').textContent='阿鲸 · 稍等一会儿';quoteIndicator.textContent='';quoteIndicator.hidden=true;captionCard.classList.remove('caption-thanks');delete captionCard.dataset.thanksWho;$('broadcast-caption').textContent='画面已暂停 · 等待导演台';
  setCaption('画面同步暂时中断，等导演台回来再继续。',null);
  $('music-strip').dataset.state='paused';$('music-strip').querySelector('span').textContent='♪ 月潮音乐会 · 画面已暂停';
  if(pausedSnapshot?.programme==='game')gameView.render();
}
// V27 overlays: the gift→action legend is always on; the poll card follows the studio.
const broadcastRoot=document.getElementById('broadcast');let nowStripView=null,boxHeroCard=null,pollCard=null,payslipCard=null,learningBadge=null,rollCard=null,likeCard=null,wageCard=null,perkCard=null,firewallCard=null,letterView=null,readCard=null,bitCard=null,songDeskCard=null,giftSpotlightCard=null,starWallView=null,albumWallView=null;const giftLegend=renderGiftLegend(broadcastRoot);
const events=isPreview?null:new EventSource('/api/live/events');
function receiveFrame(next){try{
  if(!next||typeof next!=='object')throw Error('无效画面');
  latest=normalizeReferenceDanceFrame(next);pausedSnapshot=null;lastArrival=performance.now();if(!isPreview&&latest.clipSoon)warmOutputClip(latest.clipSoon);root.dataset.programme=latest.programme;stageLyrics.render(latest);danmakuFloat.render(latest);
  root.dataset.playing=String(latest.programme==='theatre'?latest.theatre?.state==='playing':latest.dance?.playing||latest.programme==='music'?latest.dance?.playing===true||latest.media?.playing===true:latest.programme==='game'?latest.game?.active===true:latest.pose?.speaking===true);
  const label=labels[latest.programme]||labels.chat;$('programme-index').textContent=label[0];$('programme-title').textContent=label[1];$('programme-description').textContent=label[2];
  const decodedSpotlight=decodeSpotlightReaction(latest.reaction);
  gameDisplay(latest);comedyDisplay(latest);theatreDisplay(latest);chatLoopDisplay(latest);singLoopDisplay(latest);showHud.render(latest);stage.setProgramme(latest.programme);roomHud.setProgramme(latest.programme);roomHud.render(latest.workshop||{});renderGiftNext(giftLegend,latest.giftShowNext);pollCard=renderPollCard(broadcastRoot,latest.poll,pollCard);rollCard=renderRollCallCard(broadcastRoot,latest.rollCall,rollCard);likeCard=renderLikeGoalCard(broadcastRoot,latest.likeGoal,likeCard);wageCard=renderWageBoard(broadcastRoot,latest.wageBoard,wageCard);perkCard=renderPerkCard(broadcastRoot,latest.perkCard,perkCard);boxHeroCard=renderBoxHero(broadcastRoot,latest.boxHero,boxHeroCard,{visible:look==='boxroom'&&['chat','music'].includes(latest.programme),stageClips:latest.perkCard?.stageClips!==false});walletCard=renderStageWallet(broadcastRoot,latest.stageWallet,walletCard,{visible:look==='boxroom',frame:latest});/* 2026-11-24 00:41 播主：「画面不行，还是调回去」——深夜故事会的夜色灯光和故事名面板先停用（night-story-stage.js 保留） */payPanel=renderPayPanel(broadcastRoot,latest.stageWallet,payPanel,{visible:look==='boxroom',frame:latest});firewallCard=renderFirewallCard(broadcastRoot,latest.firewall,firewallCard);bitCard=renderStageBitCard(broadcastRoot,latest.stageBit,bitCard);bbfView=renderBlindBoxTransform(broadcastRoot,(latest.programme==='chat'||!latest.programme)&&!latest.stageBit?.pfp?latest.stageBit:null,bbfView);pfxView=renderPfpReveal(broadcastRoot,latest.programme==='chat'||!latest.programme?latest.stageBit:null,pfxView);wishView=renderWishBottle(broadcastRoot,latest.programme==='chat'||!latest.programme?latest.stageBit:null,wishView);starWallView=renderStarWall(broadcastRoot,latest.programme==='chat'||!latest.programme?latest.starWall:null,starWallView);albumWallView=renderAlbumWall(broadcastRoot,latest.programme==='chat'||!latest.programme?latest.albumWall:null,albumWallView);nowStripView=renderNowStrip(broadcastRoot,latest,nowStripView,{now:Date.now(),visible:look==='boxroom'&&nowStripOn});readCard=renderReadReceipts(broadcastRoot,latest.readReceipts,readCard);songDeskCard=renderSongDeskCard(broadcastRoot,latest.songDesk,songDeskCard);payslipCard=renderPayslipCard(broadcastRoot,latest.payslip,payslipCard);letterView=renderLetterStage(broadcastRoot,latest.letter,letterView);learningBadge=renderLearningBadge(broadcastRoot,latest.songRequests?.current,learningBadge);giftSpotlightCard=renderGiftSpotlight(broadcastRoot,latest.giftSpotlight||decodedSpotlight,giftSpotlightCard);if(latest.reaction&&latest.reaction.serial!==lastReaction){lastReaction=latest.reaction.serial;reactionActive=true;roomHud.reaction(decodedSpotlight?(decodedSpotlight.kind==='follow'?`✨ ${decodedSpotlight.name} 点亮关注 · ${decodedSpotlight.tagline}`:decodedSpotlight.kind==='like'?`💗 ${decodedSpotlight.name} 连续点亮 ${decodedSpotlight.gift}×${decodedSpotlight.count} · ${decodedSpotlight.tagline}`:`💖 ${decodedSpotlight.name} 送出 ${decodedSpotlight.gift}×${decodedSpotlight.count} · ${decodedSpotlight.tagline}`):latest.reaction.caption);cozyOverlay.show(latest.reaction);}else if(!latest.reaction&&reactionActive){roomHud.reaction('');cozyOverlay.clear();reactionActive=false;}
  $('output-status').textContent='本地画面同步中';$('broadcast-who').textContent=latest.who||'阿鲸的潮汐放送';$('broadcast-caption').textContent=liveCaptionSource(latest);
  const nextQuote=latest.replyQuote||'';if(quoteIndicator.textContent!==nextQuote){quoteIndicator.textContent=nextQuote;quoteIndicator.title=nextQuote;quoteIndicator.hidden=!nextQuote;captionDirty=true;}
  $('broadcast-who').title=$('broadcast-who').textContent;const isThanksWho=/^(?:@|感谢\s*@)/u.test(latest.who||'');captionCard.dataset.thanksWho=String(isThanksWho);captionCard.classList.toggle('caption-thanks',isThanksWho&&latest.pose?.speaking===true);/* the card lights up only while she says the thanks, not when the bubble comes back after a show */captionCard.setAttribute('aria-description',$('broadcast-caption').textContent);
  setCaption(latest.subtitle,latest.subtitleOffset,lastArrival);
  $('music-strip').hidden=latest.programme!=='music';
  $('music-strip').dataset.state=latest.media?.playing?'playing':'paused';
  $('music-strip').querySelector('span').textContent=`♪ 月潮音乐会 · ${latest.media?.playing?'正在表演':'未播放'}`;
  $('programme-detail').textContent=latest.programme==='music'?(latest.media?.playing?'随音乐表演':'音乐未播放'):latest.programme==='game'?(latest.game?.active?'正在巡航':latest.game?.status==='finished'?'已靠岸':'巡航待继续'):'阿鲸 · 今日值班员';
  $('music-title').textContent=latest.media?.title||'等待选曲';$('music-time').textContent=clock(latest.media?.time)+' / '+clock(latest.media?.duration);
  $('music-progress-fill').style.width=Math.min(100,(latest.media?.time||0)/Math.max(1,latest.media?.duration||0)*100)+'%';
  if(latest.dance){const routine=getDanceById(latest.dance.id),kind=routine?.sourceType==='reference-retargeted'?'参考短舞':routine?.sourceType==='video-replica'?'汐姐 · 复刻':'原创编舞';$('music-strip').dataset.state=latest.dance.playing?'playing':'paused';$('music-strip').querySelector('span').textContent=`${danceCredit(latest.dance.requester)} · ${kind}`;$('music-title').textContent=latest.dance.title;$('music-time').textContent=clock(latest.dance.time)+' / '+clock(latest.dance.duration);$('music-progress-fill').style.width=Math.min(100,latest.dance.time/latest.dance.duration*100)+'%';$('programme-detail').textContent=latest.dance.playing?(routine?.sourceType==='video-replica'?routine.replicaLabel:routine?.music?.title)||'正在跳舞':'舞蹈已暂停';}
  else if(latest.songRequests?.current){const item=latest.songRequests.current;$('music-strip').querySelector('span').textContent=item.learning?`${item.requester} 点的《${item.title}》· 阿鲸现学中…`:/^献给/u.test(item.requester||'')?`《${item.title}》 · ${item.requester} · 正在演唱`:`${item.requester}${item.count>1?` 等 ${item.count} 位海友`:''} 点歌 · 正在演唱`;}
  $('game-score').textContent=(latest.game?.collected||0)+' 封信 · '+Math.ceil(latest.game?.timeRemaining||0)+'s';
  if(latest.programme==='game'&&latest.externalGame?.mode!=='local'){$('programme-title').textContent=latest.externalGame?.title||'阿鲸闯关夜';$('programme-description').textContent=latest.externalGame?.objective||'一起讨论这局的打法';$('programme-detail').textContent=`${latest.externalGame?.phase||'准备'} · 导演标记`;}
}catch{offline();}}
if(events){events.addEventListener('frame',e=>{try{receiveFrame(JSON.parse(e.data));}catch{offline();}});events.addEventListener('offline',offline);events.onerror=offline;}
function previewFrame(e){if(!isPreview||e.origin!==location.origin||e.source!==parent)return;if(e.data?.type==='ajing-preview-hibernate'){if(e.data.hibernate&&latest)offline();return;}if(e.data?.type==='ajing-preview-frame')receiveFrame(e.data.frame);}
if(isPreview)window.addEventListener('message',previewFrame);
function animate(now){
  raf=requestAnimationFrame(animate);renderCaption(now);
  // look-boxroom's chat room is a plain sea with no porthole: the WebGL porthole does not draw there (saves the stage machine's GPU).
  broadcastPorthole.tick(portholeLayer({connected:!!latest,chatVisible:root.dataset.chatLoop==='on'&&!(look==='boxroom'&&['chat','music'].includes(latest?.programme)),
    songVisible:root.dataset.singLoop==='on',layeredDance:latest?.programme==='theatre'&&!stageLightCanvas.hidden}),now);
  if(!latest){if(root.dataset.chatLoop!=='on'&&root.dataset.singLoop!=='on')stage.setPose(quietPose);return;}
  const elapsed=(now-lastArrival)/1000;if(elapsed>(isPreview?3:5)){offline();return;}
  // V28 beat pulse (dance review 2026-11-05): the floor ring and the moon glow swell on each
  // beat, extrapolated between frames from the routine's own clock and tempo.
  const dancing=latest.programme==='music'&&latest.dance?.playing===true&&Number.isFinite(latest.dance.bpm)&&Number.isFinite(latest.dance.time)?latest.dance:null;
  root.dataset.dancing=dancing?'true':'false';
  if(dancing){const phase=(((dancing.time+elapsed)*dancing.bpm/60)%1+1)%1;root.style.setProperty('--pulse',((1-phase)**3).toFixed(3));}
  if(root.dataset.chatLoop!=='on'&&root.dataset.singLoop!=='on'&&latest.programme!=='theatre')stage.setPose(sampleBroadcastPerformance(latest,elapsed),latest.avatarMode);
  if(latest.programme==='game')gameView.render();
}raf=requestAnimationFrame(animate);
window.addEventListener('beforeunload',()=>{previewStatus.dispose();cancelAnimationFrame(raf);captionResize.disconnect();events?.close();clearCapture();broadcastPorthole.dispose();stageLights.dispose();theatreOutput.dispose();showHud.dispose();window.removeEventListener('message',previewFrame);stage.dispose();gameView.dispose();roomHud.dispose();cozyOverlay.dispose();});
previewStatus.markInitialized();

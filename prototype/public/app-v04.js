import {createScene} from './scene-v04.js';
import {openPortraitOutput} from './safe-area-guides.js';
import {InteractionQueue} from './interaction-queue.js';
import {createSpeechPlayer} from './speech-player.js';
import {SessionLedger} from './session-ledger.js';
import {createMouthController} from './viseme-sampler.js';
import {mountRoomHud} from './studio-room.js';
import {createWorkshopState} from './workshop-state.js';
import {createCozyInteractions,mountCozyPanel,mountCozyOverlay} from './cozy-interactions.js';
import {mountRehearsalPanel} from './rehearsal-panel.js';
import {selectReplyPerformance,openingTurn} from './reply-performance.js';
import {routeCapability} from './live-capabilities.js';
import {createExclusiveNarration} from './exclusive-narration.js';
import {createLetterSfx} from './letter-sfx.js';
import {resolveComedyCommand} from './comedy-library.js';
import {resolveShortTheatreCommand,getShortTheatreClip} from './short-theatre-library.js';
import {getDanceById} from './dance-library.js';
import {selectReplyCandidates,replyHeading,replyViewerQuote,stageHeadingName} from './reply-selection.js';
import {createArrivals} from './arrivals.js';
import {BUSY_AT,letterPriority,planBatch,rollCallLine,welcomeLine,readReceipts,letterKind,createHeardViewers} from './busy-room.js';
import {createRoomGags} from './room-gags.js';
import {blindBoxRequest} from './blind-box.js';
import {isBlindboxSupplyQuestion,BLINDBOX_MYSTERY_REPLY} from './blind-box-privacy.js';
// 2026-11-16 大肥鱼头像盲盒 (public/pfp-box.js): the box opens one of the approved 大肥鱼头像; the reveal plays on the viewer page.
import {createPfpBox,createPfpAlbum,albumAsk} from './pfp-box.js';
import {revealBurstMs,revealTotalMs} from './pfp-box-reveal.js';
import {wishRequest,createWishBottle} from './wish-bottle.js';
import {radioRequest,createRadio} from './radio-letter.js';
import {createDeepSeaSerial,showNight} from './deep-sea-serial.js';
import {TRANSFORM_TIMING,cardMsFor} from './blind-box-transform.js';
import {voiceBitRequest,createVoiceBit,BIT_STYLES,BIT_PERFORMANCE} from './voice-bit.js';
import {renderStageBitCard} from './stage-bit-card.js';
import {easterEgg,createEasterEggs} from './easter-eggs.js';
import {riddleRequest,createSongRiddle} from './song-riddle.js';
import {createStoryLines} from './story-lines.js';
import {createPresentationClock} from './presentation-clock.js';
import {requestReplyWithBusyRetry} from './reply-transport.js';
import {normalizeSpokenText} from './spoken-text.js';
import {VOICE_CATALOG,DEFAULT_VOICE,DOUBAO_VOICE,VOICE_CHOICE_KEY,getVoice,isDoubaoVoice,isDeepseekVoice,voiceLabel} from './voice-catalog.js';
import {mountVoiceSettings} from './voice-settings.js';
import {createGiftReactor,mergedThanks,thanksLabel,createGiftDedications,createSmallGiftPool,giftFilmLine,giftPianoLine,giftSenderName} from './gift-reactions.js';
import {createGiftShowQueue,likeShow} from './gift-shows.js';
import {resolveStageClipCommand} from './stage-clips.js';
import {stageClipIntro,STAGE_CLIP_INTRO_HOLD_MS,STAGE_CLIP_MAX_QUIET_MS} from './stage-clip-policy.js';
import {filmAutoIntro} from './dance-film-policy.js';
import {createWaterBreak,WATER_BREAK_CLIP_ID,waterBreakIntervalFromSearch} from './water-break.js';
import {createWageBoard,MINOR_HINT} from './wage-board.js';
import {createEngagementBoard,buildPerkCardFrame} from './stage-perk-card.js';
// 2026-11-18 盲盒C位 (public/box-hero.js): the stage ticker shows the latest opening once its reveal has played.
import {buildBoxHeroFrame} from './box-hero.js';
// 2026-11-19 本场 token 余额条 (stage-wallet.js): the balance ticks down on air, real gifts top it up, today's wage.
import {createStageWallet,localWalletStorage} from './stage-wallet.js';
import {createLivePoll,pollOpening,pollHung,pollVoteBonus,nextShowBallot,VERDICT_CASES,createQuickPollPacer,QUICK_POLL_SECONDS,GRADE_POLL,GRADE_SECONDS,gradeOpening,gradeOutcome,createGradePacer} from './live-poll.js';
import {createAudienceGreeter,welcomeWithChoice,createWelcomeChoices,createWelcomeAskPacer} from './audience-greeter.js';
import {createViewerFollowUp,LIVE_WELCOME_GAP_MS} from './viewer-followup.js';
import {nameInfo} from './speakable-name.js';
import {createIdleFidgets,FIDGET_HOLD_MS,createDeskWork} from './idle-fidgets.js';
import {buildPayslip,renderPayslipCard,createDayLog,diaryFacts,templateDiary,diaryCard,nextShowLine,defaultNextShow} from './payslip.js';
import {pickHighlights} from './highlights.js';
import {createDeadAirRescue,createRollCall,createMurmurs,openingLine} from './dead-air.js';
import {seasonOf} from './season-calendar.js';
import {BANG,createBangBit} from './bang-bit.js';
import {isJailbreak,isTypedGift,createFirewallBit,renderFirewallCard} from './firewall-bit.js';
import {pickSongChoices,buildSongPoll,songPollOpening} from './song-poll.js';
import {createAmbientBgm} from './ambient-bgm.js';
import {parseConversationalSongAsk,parseBareSongTitle,parseShortSongTitle} from './song-requests.js';
import {beijingHour} from './beijing-time.js';
import {createLikeMilestones,createLikeGoals,formatLikes,LIKE_GOAL_LABELS} from './like-milestones.js';
import {createShowRotation,upNextState,hintSlot} from './show-rotation.js';
import {readingReaction,REACTION_GAP_MS,stallReaction,STALL_LINES} from './reading-reaction.js';
import {createMealShow,mealSlot} from './meal-show.js';import {createStoryAutopilot} from './story-autopilot.js';
import {createNightStories,storyChoice,storyRequest,dayWording} from './night-stories.js';
import {songPromise,noSongYetLine} from './song-promise.js';
import {NIGHT_STORY_LIBRARY} from './night-stories-library.js';
import {commandText} from './viewer-intent.js';
import {LEAD,insertBeat,createSignOffSequence,SIGNOFF_THANKS_MAX_MS} from './signoff-sequence.js';
import {createLetterDelivery,renderLetterStage,LETTER_TIMING} from './letter-delivery.js';
import {renderPollCard,renderGiftLegend,renderGiftNext,renderRollCallCard,renderLikeGoalCard,renderWageBoard} from './live-poll-view.js';
import {createGiftSpotlight,renderGiftSpotlight,encodeSpotlightCaption} from './gift-spotlight.js';
import {createFanLampLedger,fanLevelOf} from './fan-club.js';
import {createStarWallDirector,isStarWallAsk,starWallAskKind,resolveGiftDiamonds} from './star-wall.js';
import {createAlbumWallDirector} from './pfp-album-wall.js';
const $=id=>document.getElementById(id);
const sessionId=(()=>{try{let id=sessionStorage.getItem('xingxi-session');if(!/^[a-f\d-]{36}$/.test(id||'')){id=crypto.randomUUID();sessionStorage.setItem('xingxi-session',id);}return id;}catch{return crypto.randomUUID();}})();
const pageId=crypto.randomUUID().slice(0,8);
// V31: with several letters waiting, newcomers and someone having a hard time go first (public/busy-room.js).
// A viewer she has not answered yet this show goes first in a busy room (busy-room.js UNHEARD_BONUS).
const heardViewers=createHeardViewers(),arrivals=createArrivals({holdMs:6000});
// V39: the viewers whose letter she has answered aloud this show (marked once the line has played). The first answer to
// someone goes to the server with `firstHeard`, and ends on something easy to answer (server.mjs, 【钩子】).
const answeredViewers=createHeardViewers();
const GREETED_PROMPT_TTL_MS=180000,greetedPrompts=new Map();
const greetedKeysOf=viewer=>{const keys=[],say=nameInfo(viewer?.user||viewer?.name||'').say;if(viewer?.viewerKey)keys.push(`k:${viewer.viewerKey}`);if(say)keys.push(`n:${say}`);return keys;};
function noteGreetedPrompt(viewers,line){
 const text=typeof line==='string'?line.trim().slice(0,140):'';if(!text||!Array.isArray(viewers))return;
 const now=Date.now();for(const [k,v]of greetedPrompts)if(now-v.at>GREETED_PROMPT_TTL_MS)greetedPrompts.delete(k);
 for(const viewer of viewers)for(const key of greetedKeysOf(viewer)){greetedPrompts.delete(key);greetedPrompts.set(key,{text,at:now});}
 while(greetedPrompts.size>80)greetedPrompts.delete(greetedPrompts.keys().next().value);
}
function peekGreetedPrompt(messages){
 if(!Array.isArray(messages)||!messages.length||new Set(messages.map(m=>m.viewerKey||m.user)).size!==1)return '';
 const now=Date.now();
 for(const key of greetedKeysOf(messages[0])){const hit=greetedPrompts.get(key);if(!hit)continue;if(now-hit.at<=GREETED_PROMPT_TTL_MS)return hit.text;greetedPrompts.delete(key);}
 return '';
}
const clearGreetedPrompt=messages=>{if(Array.isArray(messages))for(const m of messages)for(const key of greetedKeysOf(m))greetedPrompts.delete(key);};
const wageBoard=createWageBoard(),minorNames=new Set(),giftSpotlight=createGiftSpotlight({now:()=>performance.now()});let giftSpotlightCard=null,lastBroadcastSpotKey='';
const isMinorRaw=name=>minorNames.has(giftSenderName(name));
const historicalVipByKey=new Map([
 ['demo-viewer-a',{name:'示例观众甲',rank:1,points:12000,allTimeRank:1,allTimePoints:12000,pinned:true,pinnedTier:'top1',gifts:[]}],
 ['demo-viewer-b',{name:'示例观众乙',rank:1,points:12000,allTimeRank:1,allTimePoints:12000,pinned:true,pinnedTier:'top1',gifts:[]}],
]);
const historicalVipByNick=new Map([
 ['示例观众甲',historicalVipByKey.get('demo-viewer-a')],
 ['示例观众乙',historicalVipByKey.get('demo-viewer-b')],
]);
function refreshVipLeaderboard(){
 void fetch('/api/viewer-db/vip-leaderboard?limit=150').then(r=>r.ok?r.json():null).then(data=>{
  if(!Array.isArray(data?.items))return;
  for(const item of data.items){
   const entry={name:item.nickname||'海友',rank:item.pinnedTier==='top1'?1:(Number(item.rank)||1),points:Math.max(1,Number(item.effectivePoints)||Number(item.totalGiftPoints)||1),allTimeRank:Number(item.rank)||1,allTimePoints:Number(item.totalGiftPoints)||0,pinned:item.pinned===true,pinnedTier:item.pinnedTier||'',gifts:Array.isArray(item.gifts)?item.gifts:[]};
   if(item.viewerKey)historicalVipByKey.set(item.viewerKey,entry);
   if(item.nickname&&(!historicalVipByNick.has(item.nickname)||entry.pinned))historicalVipByNick.set(item.nickname,entry);
  }
 }).catch(()=>{});
}
refreshVipLeaderboard();
function lookupMergedVip(event){
 const rawName=event?.user?.nickname??event?.user?.name??event?.user??'';
 if(isMinorRaw(rawName))return null;
 const sVip=wageBoard.lookup(event,{skip:isMinorRaw});
 const vk=event?.user?.identityScope==='event'?'':(event?.viewerKey||'');
 const nick=giftSenderName(rawName);
 const hVip=(vk&&historicalVipByKey.get(vk))||(nick&&nick!=='本地海友'&&historicalVipByNick.get(nick))||null;
 if(!sVip&&!hVip)return null;
 if(!hVip)return sVip;
 if(!sVip)return hVip;
 const rank=hVip.pinnedTier==='top1'?1:(sVip.rank>0&&hVip.rank>0?Math.min(sVip.rank,hVip.rank):(sVip.rank||hVip.rank||1));
 return {...hVip,...sVip,rank,points:Math.max(sVip.points||0,hVip.points||0),allTimeRank:hVip.allTimeRank||hVip.rank,allTimePoints:Math.max(sVip.points||0,hVip.allTimePoints||0),pinned:Boolean(hVip.pinned),pinnedTier:hVip.pinnedTier||'',gifts:[...new Set([...(sVip.gifts||[]),...(hVip.gifts||[])])].slice(0,4)};
}
const vipLookup={lookup:lookupMergedVip,isVip:m=>Boolean(lookupMergedVip(m))};
const queue=new InteractionQueue({priority:(event,context)=>letterPriority(event,{...context,heard:heardViewers,vip:vipLookup}),busyAt:BUSY_AT}),ledger=new SessionLedger(),speechCache=new Map();
const BATCH_JOIN_MS=350;
let voiceConfigurationRevision=0;
const state={running:false,busy:false,audition:false,suspendRequested:false,epoch:0,serial:0,stage:'idle',nextBatch:0,mode:'chat',model:false,configured:false,connectionStatus:'not-configured',persistence:{saved:false,available:true},controllers:new Set(),timers:new Set(),waiters:new Set(),error:null,received:0,replies:0,covered:0,expired:0};
const moods={neutral:'自在待机',happy:'偷偷得意',shy:'才没有害羞',thinking:'让本鲸想想',tired:'困困模式',warm:'认真听着呢',surprised:'等一下等一下'};
const sources={deepseek:'DeepSeek 回复',demo:'预设演示','story-beat':'剧情','local-fact':'本地事实 / 计算','local-boundary':'边界回应','local-care':'关怀回应','local-firewall':'防火墙','local-rollcall':'一起点名','local-welcome':'欢迎新朋友'};
let configBusy=false,configurationRevision=0,legacyVoiceService=false;
let liveStudio=null,liveLoading=false,liveOpenDesired=false,livePreviewReady=false,appDisposed=false;
let scene;try{scene=createScene($('scene'));}catch(error){$('scene-error').classList.remove('hidden');console.error(error);}
const rehearsal=scene?mountRehearsalPanel({container:$('rehearsal-mount'),scene}):null;
const roomHud=mountRoomHud($('stage')),cozyOverlay=mountCozyOverlay($('stage'),{origin:{x:50,y:32}});
// Floating heart/sparkle overlay on broadcast.html and preview (visible above chat-loop video even while speaking).
// Uses 'pet'/'finish' reaction ids so an already-running server.mjs forwards it across all programmes immediately.
const HEART_EMOTE_TEXT=/(?:[❤️🧡💛💚💙💜🩷💖💗💓💞💕❣️♡♥🌹🌸💐🌺🌷🫶]|\[(?:爱心|小心心|比心|心|红心|送心|玫瑰|鲜花|鲸鱼点赞|点赞|超赞|赞)\])/u;
const HEART_GIFT_NAME=/心|玫瑰|花|爱|吻|灯牌|粉丝团|抱抱/u;
let visualReaction=null,visualReactionSerial=100000,lastLikeVisualAt=-Infinity;
function currentVisualReaction(){
 if(!visualReaction)return null;
 const remainingMs=Math.round(visualReaction.until-performance.now());
 if(remainingMs<=0){visualReaction=null;return null;}
 return {...visualReaction.frame,remainingMs};
}
function triggerVisualReaction({id='',effect='heart',caption='',durationMs=2600,minGapMs=0}={}){
 if(appDisposed)return false;
 const now=performance.now();
 if(minGapMs>0&&now-lastLikeVisualAt<minGapMs)return false;
 if(minGapMs>0)lastLikeVisualAt=now;
 const frame={id:id||(effect==='sparkle'?'finish':'pet'),serial:++visualReactionSerial,effect,caption,durationMs};
 visualReaction={frame,until:now+durationMs};
 cozyOverlay.show(frame);
 return true;
}
function syncStageGiftSpotlight(){
 const cur=giftSpotlight.current(),stage=$('stage');
 if(stage)giftSpotlightCard=renderGiftSpotlight(stage,cur,giftSpotlightCard);
 if(cur){
  const key=`${cur.serial}:${cur.comboSeq}`;
  if(key!==lastBroadcastSpotKey){
   lastBroadcastSpotKey=key;
   // 使用 'pet'/'finish' 兼容运行中的旧版服务转发通道，使 OBS broadcast.html 无需重启服务即可实时解码呈现送礼与连续点赞看板动效
   const spotEffect=cur.tier==='big'||cur.tier==='vip'?'sparkle':'heart';
   triggerVisualReaction({id:spotEffect==='sparkle'?'finish':'pet',effect:spotEffect,caption:encodeSpotlightCaption(cur),durationMs:cur.remainingMs||cur.durationMs||5000});
  }
 }else lastBroadcastSpotKey='';
}
// The story month (wage, rent, power) spans several streams, so it survives a
// page reload. Storage failures only lose persistence, never the live state.
const STORY_KEY='ajing-story-economy-v1';
const storyStorage={load(){try{return JSON.parse(localStorage.getItem(STORY_KEY)||'null');}catch{return null;}},save(value){try{localStorage.setItem(STORY_KEY,JSON.stringify(value));}catch{}}};
// V31: three lines per spoken beat, taken in turn across streams (public/story-lines.js).
const STORY_LINES_KEY='ajing-story-lines-v1';
const storyLines=createStoryLines({storage:{load(){try{return JSON.parse(localStorage.getItem(STORY_LINES_KEY)||'null');}catch{return null;}},save(value){try{localStorage.setItem(STORY_LINES_KEY,JSON.stringify(value));}catch{}}}});
// Story beats (operator feedback 2026-11-04): each event gets a fitting face and
// action from the catalogue and a caption; the big moments also get a short
// spoken line with an inner aside. Beats queue so a chain of events (a gift that
// pays rent and brings the lights back) stays readable, and never interrupt a reply.
const STORY_BEATS={
 'rent-due':{caption:e=>`房租到期：${e.amount} TK`},
 'landlord-knock':{caption:e=>`咚咚咚！房东来催租，还差 ${e.shortfall} TK`,expression:'E07',action:'spout',emotion:'surprised',line:'等等等等——房东来了！本鲸……本鲸再算算账。',aside:'完了，房租还差一大截。'},
 'power-cut':{caption:()=>'啪——停电了',expression:'E07',action:'face_cover',emotion:'surprised',line:'啪……停电了。行吧，摸黑也得接着回信。',aside:'牛马的命，停电了也得干活……'},
 'rent-paid':{caption:e=>`本月房租 −${e.amount} TK 已结清 · 安心营业`,expression:'E05',action:'count_money',emotion:'happy',line:'房租交上了，这个月的门总算保住了。',aside:'钱包又瘦了一圈。'},
 'landlord-left':{caption:()=>'房东走了，呼——',expression:'E14',action:'goodbye',emotion:'happy'},
 'power-restored':{caption:e=>`电费 ${e.amount} TK 交上，来电了！`,expression:'E15',action:'cheer',emotion:'happy',line:'来电了！谢谢大家，本鲸又看得清信纸了。',aside:'差点就要在黑里过夜了。'},
 'support':{caption:e=>`${e.from} 帮本鲸凑了 ${e.amount} TK`,expression:'E16',action:'bow',emotion:'shy'},
 'daily-cost':{caption:e=>`今日开销 -${e.amount} TK（${e.items.map(item=>item.name+' '+item.amount).join(' · ')}）${e.short?'，余额不够扣':''}`,expression:'E02',action:'shrug',emotion:'thinking'},
 'broke':{caption:()=>'余额见底了……',expression:'E08',action:'kick_box',emotion:'tired',line:'余额见底了。……没事，本鲸还能接活。',aside:'今晚泡面也得省着吃。'},
 'new-month':{caption:()=>'新的一月，重新开张！',expression:'E15',action:'stretch',emotion:'happy',line:'新的一月，本鲸重新开张！',aside:'这个月一定要把房租攒出来。'},
 'grace':{caption:()=>'房东宽限几天，先把灯开开',expression:'E14',action:'bow',emotion:'happy',line:'房东说再宽限几天……呼，灯也开了，接着干活。',aside:'这个月得多回几封信了。'},
 'electricity-paid':{caption:e=>`电费单来了：-${e.amount} TK，交上了`,expression:'E02',action:'count_money',emotion:'thinking',line:'电费单来了……交了交了，灯可不能灭。',aside:'这个月又少一百五。'},
};
// Events raised by one action (a gift that pays rent and brings the lights back)
// arrive in the same tick; the most important one is performed and its caption
// shows at once, naming whoever chipped in. Performances queue behind each other.
const STORY_PRIORITY=['power-restored','rent-paid','power-cut','landlord-knock','broke','new-month','grace','electricity-paid','landlord-left','support','daily-cost','rent-due'];
const storyQueue=[];let storyBeatNow=null,storyBatch=null,storyRunning=false,storyFaceHeld=false,priorityInFlight=false,thanksInFlight=false;
// V30 (signoff-sequence.js): a dance's thanks and the payslip line are "lead" beats that go in front of
// thanks still waiting; during the sign-off only they speak until the payslip line is said.
const signOff=createSignOffSequence();
// Up to four beats wait; when more arrive the least important (then oldest) goes:
// a big gift outweighs a like milestone, which outweighs a small gift or a greeting.
function enqueueBeat(beat){
 // Small and medium gifts merge; a big gift keeps its own celebration.
 // A beat that hands over to a show (爱你哟 → 舞者登台) keeps its own line and is not merged.
 const waiting=beat.gifts&&!beat.after&&(beat.weight??1)<4&&storyQueue.find(item=>item.gifts&&!item.after&&(item.weight??1)<4&&item.gifts.length<4);
 if(waiting){const heavier=(beat.weight??1)>(waiting.weight??1)?beat:waiting,gifts=[...waiting.gifts,...beat.gifts];
  Object.assign(waiting,{expression:heavier.expression,action:heavier.action,emotion:heavier.emotion,voiceStyle:heavier.voiceStyle||'lively',weight:Math.max(beat.weight??1,waiting.weight??1),gifts,line:mergedThanks(gifts),who:thanksLabel(gifts),aside:undefined,onStart:heavier.onStart||waiting.onStart});if(!storyRunning)void runStoryBeats();return;}
 insertBeat(storyQueue,beat);while(storyQueue.length>4){const keep=b=>Boolean(b?.gifts),pool=storyQueue.some(b=>!keep(b))?i=>!keep(storyQueue[i]):()=>true;let drop=-1;for(let i=0;i<storyQueue.length;i++)if(pool(i)&&(drop<0||(storyQueue[i].weight??1)<(storyQueue[drop].weight??1)))drop=i;beatDone(storyQueue.splice(drop,1)[0]);}if(!storyRunning)void runStoryBeats();}
// A beat can hand over to a show once its line is over (a like goal, a gift
// dedication). It also runs when the line is dropped, so a promised show still happens.
function beatDone(beat){const after=beat?.after;if(!after)return;beat.after=null;try{after();}catch{}}
const storyPause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const isThanks=beat=>Number.isFinite(beat?.lead)||!!beat?.gifts;
// A viewer's letter is waiting to be answered (the same test runBatch uses to go before light story beats).
const lettersWaiting=()=>state.running&&!hostPaused&&queue.size>0;
function queueStoryBeat(event){if(!STORY_BEATS[event.type])return;if(!storyBatch){storyBatch=[];queueMicrotask(flushStoryBeats);}storyBatch.push(event);}
function flushStoryBeats(){
 const events=storyBatch;storyBatch=null;if(!events?.length||appDisposed)return;
 for(const item of events)dayLog.story(item.type);
 const event=events.reduce((best,item)=>STORY_PRIORITY.indexOf(item.type)<STORY_PRIORITY.indexOf(best.type)?item:best),beat=STORY_BEATS[event.type];
 const support=event.type==='support'?null:events.find(item=>item.type==='support');
 roomHud.reaction((support?`${support.from} 凑了 ${support.amount} TK，`:'')+beat.caption(event));
 // A platform gift performs its own reaction (giftReactor below); only the caption here.
 if(!beat.expression||(event.type==='support'&&event.via==='gift'))return;
 // V30: a story line (the landlord, the bill, the grace) waits out a song or a dance instead of being dropped.
 enqueueBeat({...beat,...(beat.line?storyLines.next(event.type,beat):{}),weight:2,priority:true,queuedAt:Date.now(),patienceMs:240000});
 if(!storyRunning)void runStoryBeats();
}
// 2026-11-15 复盘: the lines she says from the page (gift thanks, blind boxes, greetings) go into the show record too.
function logBeat(beat){if(!liveStudio?.isPublishing?.()||typeof beat?.line!=='string')return;void fetch('/api/live-log/beat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({who:typeof beat.who==='string'?beat.who:'',text:beat.line}),signal:AbortSignal.timeout(4000)}).catch(()=>{});}
// 2026-11-16 复盘: a free 「跳个舞」 / 「我想看你跳舞」 is answered out loud: her dances are the 压轴 shows on the 节目单.
// No gift words; once per viewer per 3 minutes and once in the room per minute, so it never becomes a refrain.
const DANCE_ASK_LINES=['{name}想看本鲸跳舞？跳舞可是本鲸的压轴舞台，右上角节目单写着怎么解锁，先给你来段小才艺！','{name}，本鲸的舞要攒着压轴，节目单就在右上角，先看段才艺垫垫。','跳舞呀{name}？那是本鲸的压轴节目，节目单上写着呢，现在先陪你玩个小的。'];
// No clip could be lined up (none ready): the line promises nothing.
const DANCE_ASK_LATER_LINES=['{name}想看本鲸跳舞？跳舞可是本鲸的压轴舞台，右上角节目单写着怎么解锁。','{name}，本鲸的舞要攒着压轴，节目单就在右上角，先陪你聊会儿。'];
const danceAsked=new Map();let danceAskAt=-Infinity,danceAskSerial=0;
function danceAskBeat({viewerKey,name,showing=true}={}){
 const now=Date.now();if(now-danceAskAt<60000||now-(danceAsked.get(viewerKey)??-Infinity)<180000)return;
 danceAskAt=now;danceAsked.set(viewerKey,now);while(danceAsked.size>300)danceAsked.delete(danceAsked.keys().next().value);
 const who=nameInfo(name).kind==='name'?giftSenderName(name):'这位海友';
 enqueueBeat({who:'阿鲸 · 点舞',expression:'E05',action:'present',emotion:'happy',voiceStyle:'lively',line:(showing?DANCE_ASK_LINES:DANCE_ASK_LATER_LINES)[danceAskSerial++%(showing?DANCE_ASK_LINES:DANCE_ASK_LATER_LINES).length].replaceAll('{name}',who),keepAction:true,priority:true,queuedAt:now,weight:2,patienceMs:30000});
 if(!storyRunning)void runStoryBeats();
}
async function runStoryBeats(){
 storyRunning=true;
 try{
  while(storyQueue.length&&!appDisposed){
   const beat=storyQueue.shift();
   // 点了的才艺候场超过 20 秒：剧情台词顺延，让她说完当前这句后才艺先开始（stage-clip-policy.js STAGE_CLIP_WAIT_LIMIT_MS）。
   if(liveStudio?.stageClipOverdue?.()){storyQueue.unshift(beat);await storyPause(300);continue;}
   if(beat.pollOpeningId&&(!livePoll.active()||livePoll.snapshot().id!==beat.pollOpeningId))continue;
   // Never interrupt a reply; the resting face catches up when it ends. A gift
   // thank-you or a greeting (priority) waits for the next gap instead of being lost.
   // A big gift or a reached like goal waits out a whole song (patienceMs) instead of 45 s.
   if(state.busy||state.audition||(beat.line&&(state.suspendRequested||hostPaused))||document.body.classList.contains('rehearsing')||liveStudio?.isPerforming?.()){if(beat.priority&&Date.now()-(beat.queuedAt??Date.now())<(beat.patienceMs??45000)){beat.queuedAt??=Date.now();storyQueue.unshift(beat);await storyPause(600);}else{beatDone(beat);await storyPause(1200);}continue;}
   // 2026-11-20 晚场复盘: 53 letters that came in while she was quiet waited 3–38 s because a greeting, a follow thanks or a
   // chatter line got the gap first (runBatch already lets letters go before weight<3 beats; this loop did not check).
   // Letters waiting: a light priority beat waits its turn (within its patience), a plain line is let go. Gifts (weight≥3),
   // the blind box and poll openings still go first.
   // 2026-11-21 早场：紫檀七七的大啤酒 70 秒后才谢——前面一条让路的星光墙游入（weight 1）每次都排回队首，后面的礼物致谢被它堵住。
   // 让路的轻台词退到第一条不让路的（礼物致谢、盲盒、weight≥3）后面，那条先说。
   if(beat.line&&lettersWaiting()&&!beat.blindbox&&!isThanks(beat)&&(beat.weight??1)<3){const urgent=storyQueue.findIndex(b=>!b.line||b.blindbox||isThanks(b)||(b.weight??1)>=3);if(urgent>=0){const next=storyQueue.splice(urgent,1)[0];beat.queuedAt??=Date.now();storyQueue.unshift(next,beat);continue;}if(beat.priority&&Date.now()-(beat.queuedAt??Date.now())<(beat.patienceMs??45000)){beat.queuedAt??=Date.now();storyQueue.unshift(beat);await storyPause(600);}else{beatDone(beat);await storyPause(300);}continue;}
   // 下班: from the dance to the payslip line, gift thanks and greetings wait behind the dance's thanks.
   if(signOff.holds(beat)){if(beat.priority){storyQueue.unshift(beat);await storyPause(600);}else beatDone(beat);continue;}
   priorityInFlight=!!beat.priority;thanksInFlight=isThanks(beat);storyBeatNow=beat;
   try{beat.onStart?.();}catch{}
   scene?.setExpression(beat.expression);if(beat.action)scene?.playAction(beat.action,beat.actionOptions);
   if(!beat.line){await storyPause(2600);priorityInFlight=thanksInFlight=false;beatDone(beat);continue;}
   // A gift reaction keeps its gesture (比心、鞠躬…) while she speaks; story beats talk.
   // 2026-11-18 播主：「轮到开盲盒了，不管后面还有多少人提问都不能挤掉开盲盒这个动效」。揭晓动画那几秒先把语音占住
   // （state.busy：回复、点歌应答、别的口播都进不来），开口前一刻放开，同一拍里马上交给她自己的这句。
   const boxHold=beat.blindbox&&!state.busy;if(boxHold)state.busy=true;
   await storyPause(beat.speakAfterMs??(beat.keepAction?500:1200));
   if(boxHold)state.busy=false;
   // 万一还是被占了（占住之前就在说的）：开盒这句排回最前面，卡片留在台上（重试时 onStart 只续卡片时长，不重放宝箱和
   // 叫声），一直等到轮到她，不设上限；只有导演手动暂停时才按原来的耐心时长。
   if(beat.blindbox&&(state.busy||state.audition||state.suspendRequested||hostPaused)&&(!hostPaused||Date.now()-(beat.queuedAt??Date.now())<(beat.patienceMs??45000))){beat.speakAfterMs=500;beat.expression=beat.speakExpression||beat.expression;beat.action=beat.speakAction||beat.action;storyQueue.unshift(beat);priorityInFlight=thanksInFlight=false;await storyPause(600);continue;}
   // A beat may change face and gesture as she starts speaking (the blind box: watching, then cheering at the reveal).
   if(beat.speakAction){scene?.setExpression(beat.speakExpression||beat.expression);scene?.playAction(beat.speakAction);}
   try{if(beat.cut)throw new DOMException('观众来了，故事先停','AbortError');await storyNarration.run({text:beat.line,aside:beat.priority&&queue.size>0?undefined:beat.aside,emotion:beat.emotion,voiceStyle:beat.voiceStyle,who:beat.who,performance:{expressionId:beat.speakExpression||beat.expression,actionId:beat.keepAction?(beat.speakAction||beat.action):'talk',simulation:false}});stageNote({kind:'said',text:beat.line});logBeat(beat);beat.said=true;beatDone(beat);}
   // A reply grabbed the voice first: a priority beat goes back to the front and retries.
   catch(error){
    if(beat.blindbox){
     beatDone(beat);
     if(error?.name!=='AbortError')reportBoxVoiceFailure(error);
    }else if(beat.priority&&Date.now()-(beat.queuedAt??0)<(beat.patienceMs??45000))storyQueue.unshift(beat);else beatDone(beat);
    await storyPause(1400);
   }
   finally{priorityInFlight=false;thanksInFlight=false;storyBeatNow=null;}
  }
 }finally{storyRunning=false;storyBeatNow=null;holdStoryFace();if(!storyQueue.length&&!appDisposed)pumpGiftShow();}
}
// While the studio is dark she looks hard done by; while the landlord waits,
// resigned. Once the trouble is over the face goes back to the current mood.
function holdStoryFace(){
 if(storyRunning)return;
 const {power,landlord}=workshop.snapshot(),face=power==='off'?'E08':landlord==='knocking'?'E02':null;
 if(face)storyFaceHeld=!!scene?.setExpression(face);
 else if(storyFaceHeld){scene?.clearExpression?.();storyFaceHeld=false;}
}
// 本场 token 余额条: on-air time spends it, real gifts add to it (the director's 测试礼物 adds, but is not wage). Her two own
// lines (balance under 60, balance gone) are weight-1 beats said only into a quiet room, ten minutes apart at least; a reply
// or anything else waiting goes first, and a line not said within a minute is dropped.
// 2026-11-21 哭穷 (stage-wallet.js WALLET_LINES.broke / .skint): on by default; the director page's ?plea=0 turns them off.
const walletPleas=(()=>{try{return new URLSearchParams(globalThis.location?.search||'').get('plea')!=='0';}catch{return true;}})();
const stageWallet=createStageWallet({storage:localWalletStorage(),pleas:walletPleas});
const WALLET_FACE={low:['E06','shrug'],zero:['E05','count_money'],broke:['E08','shrug'],skint:['E07','count_money']};
const WALLET_VOICE={broke:'shy',skint:'shy'};
function stageWalletFrame(){
 const frame=stageWallet.frame({onAir:Boolean(liveStudio?.isPublishing?.())});
 if(frame&&!state.busy&&!state.audition&&!state.suspendRequested&&!hostPaused&&queue.size===0&&storyQueue.length===0&&!storyRunning&&!liveStudio?.isPerforming?.()&&!storyAuto.signedOff()&&!signOff.ritual()){
  const said=stageWallet.takeLine();
  if(said){const [expression,action]=WALLET_FACE[said.kind]||WALLET_FACE.low;enqueueBeat({who:'阿鲸 · 本场余额',expression,action,emotion:said.kind==='zero'?'happy':'tired',voiceStyle:WALLET_VOICE[said.kind],line:said.text,keepAction:true,weight:1});}
 }
 return frame;
}
const workshop=createWorkshopState({storage:storyStorage,onChange:s=>roomHud.render(s),onStory:queueStoryBeat});roomHud.render(workshop.snapshot());
// V27 (research 2026-11-05): every platform gift gets its own visible reaction
// naming the sender — 小心心 makes a finger heart, 玫瑰 a shy sway, big gifts a
// celebration. A burst from one sender is coalesced; replies are never cut off.
const GIFT_EMOTION={E16:'shy',E04:'shy',E12:'warm',E02:'neutral'};
const giftReactor=createGiftReactor({includeQuiet:true});
// 2026-11-19 粉丝团 (public/fan-club.js): joining sends a 粉丝团灯牌 gift and a 加入粉丝团 notice; only the first is thanked.
// 2026-11-20 复盘: 入团卡 11:12:29 and 粉丝团灯牌 11:13:05 from one viewer, 36 s apart; 入团卡 counts as the lamp too.
const lampGifts=createFanLampLedger({windowMs:120000}),lampNotices=createFanLampLedger({windowMs:120000});
const FAN_JOIN_GIFTS=new Set(['粉丝团灯牌','入团卡']);
// This session's numbers for the sign-off payslip (story TK only), and its moments
// for the diary that follows (V29: birthdays, big gifts, regulars, shows, 砰…).
const sessionStart={...workshop.snapshot()},sessionStartedAt=Date.now(),giftTally={count:0,tk:0,by:new Map()},dayLog=createDayLog();
function onPlatformGift(event){
 // A 加入粉丝团 / 粉丝团升级 notice is not a paid gift: thanked like a follow (audience-greeter.js), no draws, no TK.
 if(event?.type==='gift'&&(event.gift?.fansclubType==='join'||event.gift?.fansclubType==='upgrade')){
  markLiveRoomActivity();viewerActed();const join=event.gift.fansclubType==='join';
  if(join&&lampGifts.recent(event))return false;
  if(join)lampNotices.mark(event);
  if(greeter.push({...event,type:'fanclub',fanclub:{action:event.gift.fansclubType,level:event.gift.level||fanLevelOf(event)}})){greetAudience();if(!storyRunning)void runStoryBeats();}
  return false;
 }
 if(event?.type!=='gift'||!event.gift?.name||!Number.isSafeInteger(event.gift.count)||event.gift.count<1)return false;
 markLiveRoomActivity();viewerActed();followUps.chatter();
 wageBoard.add(event);
 const name=giftSenderName(event.user?.nickname),minor=minorNames.has(name);
 if(!minor)lastWageHighlightAt=Date.now();
 const vipInfo=vipLookup.lookup(event);
 const spotRank=(vipInfo?.pinned||(vipInfo?.points||0)>=50)?(vipInfo?.rank||0):0;
 giftSpotlight.push(event,{rank:spotRank,minor,singing:Boolean(liveStudio?.isPerforming?.())});
 syncStageGiftSpotlight();renderLikeGoal();refreshVipLeaderboard();
 if(!state.busy&&!state.audition&&!storyRunning&&!liveStudio?.isPerforming?.()&&(document.body.dataset.programme||'chat')==='chat'){scene?.setExpression?.('E16');scene?.playAction?.('finger_heart');}
 {const lamp=FAN_JOIN_GIFTS.has(event.gift.name);if(!(lamp&&(lampNotices.recent(event)||lampGifts.recent(event))))playGiftReactions(giftReactor.push(event));if(lamp)lampGifts.mark(event);}greeter.spoke(event.user?.nickname);dayLog.gift(event);
 // 送礼加抽 (2026-11-16, public/blind-box.js gift): extra box openings as her thank-you, by the gift's diamonds; the round
 // plays after the thanks. Never for a minor.
 stageWallet.gift((Number.isSafeInteger(event.gift.diamondCount)&&event.gift.diamondCount>0?event.gift.diamondCount:1)*event.gift.count,{wage:!/^local-test:/u.test(event.viewerKey||'')});
 if(!minor){const unit=Number.isSafeInteger(event.gift.diamondCount)&&event.gift.diamondCount>0?event.gift.diamondCount:1;if(blindBox.gift({viewer:event.viewerKey||name,name,diamonds:unit*event.gift.count}))scheduleBits(4000);}
 if(!minor&&!event.gift?.fansclubType&&event.viewerKey&&!/^local-test:/u.test(event.viewerKey)){const unitDia=resolveGiftDiamonds(event.gift.name,event.gift.diamondCount),before=starWall.noteStreamGift(event.viewerKey,{name,diamonds:unitDia*event.gift.count});scheduleStarWallArrive(event.viewerKey,name,before);}
 const tk=giftStoryAmount(event.gift);giftTally.count+=Number.isSafeInteger(event.gift?.count)&&event.gift.count>0?event.gift.count:1;giftTally.tk+=tk;giftTally.by.set(name,(giftTally.by.get(name)||0)+tk);
 return workshop.support(tk,{from:name,via:'gift'});
}
// A big gift (520 diamonds and up) earns a dance dedicated to the sender once the
// thank-you is spoken: one dedication per 3 minutes, big gifts in the meantime join
// it ("献给豆豆和小林"). Someone who said in chat they are a minor is thanked only
// (same words as MINOR in lib/reply-style.mjs).
const giftDedications=createGiftDedications(),giftShows=createGiftShowQueue(),smallGiftPool=createSmallGiftPool();
// The film(s) or piano performance(s) promised to gifters, waiting for her thank-you to end.
let giftFilmsWaiting=0,giftFilmSerial=0,giftPianosWaiting=0,giftPianoSerial=0;
// A burst may finish several gift groups on the same tick. Give each receipt its own turn on screen.
const giftBanners=[];let giftBannerSerial=0;
function currentGiftBanner(){
 const now=Date.now();
 while(giftBanners.length&&giftBanners[0].until<=now)giftBanners.shift();
 const first=giftBanners[0];return first?{serial:first.serial,text:first.text}:null;
}
function showGiftBanner(text){
 currentGiftBanner();
 if(giftBanners.length>=24)giftBanners.splice(1,1);
 const until=Math.max(Date.now(),giftBanners.at(-1)?.until||0)+(giftBanners.length?2600:4200);
 giftBanners.push({serial:++giftBannerSerial,text,until});
}
// A big gift or a reached like goal waits out a whole song rather than 45 seconds.
const SHOW_PATIENCE_MS=240000;
// 2026-11-20 复盘: every gift thank-you, small ones too, waits out the longest song (《9420》 230 s) instead of 45 s.
const GIFT_PATIENCE_MS=360000;
const SMALL_GIFT_HOOKS=Object.freeze(['今天想找本鲸唠两句还是开个盲盒？','刚忙完过来坐坐，还是来摸鱼的？','有啥想聊的直接发弹幕，信箱给你留着位呢？']);let smallGiftHookSerial=0;
function playGiftReactions(due=giftReactor.drain()){
 for(const r of due){
  const received=`${r.name} · ${r.gift}×${r.count}`;
  const minor=minorNames.has(r.name),ritual=signOff.ritual();
  if(r.receiptOnly){
   const quietPool=!ritual&&!r.film&&!r.piano&&!r.ajingFilm&&r.value<50&&liveStudio?.handlePerformanceMessage?smallGiftPool.offer(r,{minor}):null;
   if(!quietPool?.unlocked){showGiftBanner(`${received} · 已收到，本次仅致谢${quietPool?.hint?` · ${quietPool.hint}`:''}`);continue;}
   roomHud.reaction(`${r.name} 送出 ${r.gift}${r.count>1?' ×'+r.count:''} · 心愿池集满`);
   showGiftBanner(`${received} · 心愿池集满 · 全房加跳`);
   const gifts=[{name:r.name,gift:r.count>1?`${r.count}个${r.gift}`:r.gift,card:r.count>1?`${r.gift}×${r.count}`:r.gift,show:'全房加跳',pool:''}];
   enqueueBeat({expression:'E15',action:'cheer',emotion:'happy',voiceStyle:'lively',line:quietPool.line,keepAction:true,priority:true,queuedAt:Date.now(),weight:3,patienceMs:SHOW_PATIENCE_MS,gifts,who:thanksLabel(gifts),onStart:()=>triggerVisualReaction({effect:'heart',durationMs:3800}),after:()=>startShow({viewerKey:'local:心愿池',displayName:'献给大家',text:'跳个舞'})});
   if(!storyRunning)void runStoryBeats();
   continue;
  }
  roomHud.reaction(`${r.name} 送出 ${r.gift}${r.count>1?' ×'+r.count:''} · ${r.label}`);
  // V30: once the sign-off ritual has begun (dance → payslip → diary) a gift is thanked, never answered with another show.
  // V54 超亲民四档礼物舞台（对齐抖音底栏快捷礼物）：50钻+(天鹅之梦50钻/步步生莲99钻/爱你哟52钻/520钻+) → 汐姐压轴舞；9–49钻(棒棒糖9钻等) → 阿鲸弹钢琴；2–8钻(大啤酒2钻) → 阿鲸小短腿舞/肥鱼摇；1钻(小心心/人气票/玫瑰) → 演小才艺 + 心愿池10钻满池加跳热舞。
  const dedication=ritual?null:giftDedications.offer(r,{minor}),dedicated=!!dedication&&dedication.status!=='thanks-only';
  const wantsXijieFilm=!dedicated&&!ritual&&(r.film||(r.value>=50&&r.value<520));
  const xijieFilm=wantsXijieFilm?liveStudio?.offerGiftFilm?.({minor,performer:'xijie'})||null:null;
  const wantsPiano=!dedicated&&!ritual&&!xijieFilm&&Boolean(r.piano);
  const piano=wantsPiano?(liveStudio?.offerGiftPiano?.({minor})||null):null,playingPiano=!!piano;
  const promisedPiano=piano?{...piano,requester:`献给${r.name}`}:null;
  if(promisedPiano)giftPianosWaiting++;
  const wantsAjingDance=!dedicated&&!ritual&&!xijieFilm&&!playingPiano&&Boolean(r.ajingFilm||(r.piano&&!piano&&liveStudio?.offerGiftPiano));
  const ajingFilm=wantsAjingDance?liveStudio?.offerGiftFilm?.({minor,performer:'ajing'})||null:null;
  const film=xijieFilm||ajingFilm,dancing=!!film;
  const promisedFilm=film?{...film,requester:`献给${r.name}`}:null;
  if(promisedFilm)giftFilmsWaiting++;
  const clipsFallback=Boolean((wantsXijieFilm||wantsPiano||wantsAjingDance)&&!playingPiano&&!film&&liveStudio?.stageClipsOn?.());
  const pool=ritual||dedicated||playingPiano||dancing||((wantsXijieFilm||wantsPiano||wantsAjingDance)&&!clipsFallback)||!liveStudio?.handlePerformanceMessage?null:smallGiftPool.offer(clipsFallback?{...r,film:false,piano:false,ajingFilm:false}:r,{minor}),poolDance=!!pool?.unlocked;
  // A small gift gets its named show; a bigger reward already on its way for this gift replaces it.
  // 2026-11-19 播主：「为什么需要切换画面去比心了？」 A 1-diamond gift (小心心、玫瑰、人气票) is thanked where she stands: her own gesture
  // clip (比心, 害羞 …) on the chat stage, no cut to a stage clip. It still counts toward the wish pool above.
  const inPlace=Boolean(liveStudio?.stageClipsOn?.()&&!r.film&&Number(r.value)<2);
  const small=ritual||dedicated||playingPiano||film||poolDance||inPlace||!liveStudio?null:giftShows.offer(liveStudio.stageClipsOn?.()&&(r.show||r.gift==='人气票'||clipsFallback||(!r.film&&r.value>=30&&r.value<520))?{...r,show:{title:'小才艺',danceId:'stage-clip:gift'}}:r,{minor});
  let line=dedication?.line?r.text+dedication.line:playingPiano?r.text+giftPianoLine(piano.title,giftPianoSerial++):dancing?r.text+giftFilmLine(film.title,giftFilmSerial++,film.performer):poolDance?r.text+pool.line:small?.line?r.text+small.line:r.text;
  if(!minor&&!ritual&&r.name!=='本地海友'&&nameInfo(r.name).kind==='name'&&!answeredViewers.has({user:r.name,viewerKey:r.viewerKey})){
   if(!dedicated&&!playingPiano&&!dancing&&!poolDance&&!small?.line&&!/[?？]\s*$/u.test(line))line=(line.replace(/[。！!~～\s]+$/u,'')||'谢谢'+r.name)+'，'+SMALL_GIFT_HOOKS[smallGiftHookSerial++%SMALL_GIFT_HOOKS.length];
   noteGreetedPrompt([{user:r.name,viewerKey:r.viewerKey}],line);
   followUps.welcomed([{user:r.name,viewerKey:r.viewerKey}],undefined,{priority:true,reason:'gift',gift:r.gift});
  }
  const showTitle=dedicated?'献舞':piano?.title||film?.title||(poolDance?'全房加跳':small?.title||'');
  const status=poolDance?'心愿池集满 · 全房加跳':small?.position?`谢礼第${small.position}位 · ${showTitle}`:showTitle?`${showTitle}候场`:small?.status==='full'?`谢礼队满 · ${r.label}`:r.label;
  const baseBanner=`${received} · ${status}`,poolBanner=pool?.hint?`${baseBanner} · ${pool.hint}`:'';
  showGiftBanner(poolBanner&&poolBanner.length<=40?poolBanner:baseBanner);
  // Stage 3.3: the bubble's label names the sender, the gift and what it bought, only when she said so.
  const gifts=[{name:r.name,gift:r.count>1?`${r.count}个${r.gift}`:r.gift,card:r.count>1?`${r.gift}×${r.count}`:r.gift,show:showTitle,pool:!poolDance&&pool?.hint?pool.hint:''}];
  // Weight by diamond value, so higher quick-bar tiers outrank 1-diamond gifts.
  const giftVisualEffect=r.value>=50?'sparkle':'heart';
  const stageAction=r.actionId==='nod'?'finger_heart':r.actionId,stageExpression=r.actionId==='nod'?'E16':r.expressionId;
  enqueueBeat({expression:stageExpression,action:stageAction,emotion:GIFT_EMOTION[stageExpression]||'happy',voiceStyle:r.voiceStyle,line,aside:playingPiano||dancing||poolDance||small?.line?undefined:r.aside,keepAction:true,priority:true,queuedAt:Date.now(),weight:r.value>=520?4:xijieFilm||playingPiano||poolDance||r.value>=30?3:2,gifts,who:thanksLabel(gifts),onStart:()=>triggerVisualReaction({effect:giftVisualEffect,durationMs:3800}),patienceMs:GIFT_PATIENCE_MS,...(dedicated?{dedication:true,after:dedicateDance}:playingPiano?{giftPiano:true,after:()=>{giftPianosWaiting=Math.max(0,giftPianosWaiting-1);liveStudio?.startGiftPiano?.(promisedPiano);}}:dancing?{giftDance:true,after:()=>{giftFilmsWaiting=Math.max(0,giftFilmsWaiting-1);liveStudio?.startGiftFilm?.(promisedFilm);}}:poolDance?{after:()=>startShow({viewerKey:'local:心愿池',displayName:'献给大家',text:'跳个舞'})}:{})});
  if(!storyRunning)void runStoryBeats();
 }
}
// Every joined thank-you is spoken first; the last one hands the dance to the stage.
function dedicateDance(){
 if(storyQueue.some(beat=>beat.dedication&&beat.after))return;
 const dedication=giftDedications.take();if(dedication)startShow({viewerKey:'local:献舞',displayName:dedication.displayName,text:'跳个舞'});
}
// The next small-gift show goes up once the thank-yous are said and nothing else holds the stage.
function pumpGiftShow(){
 if(signOff.ritual()){giftShows.clear();return;}
 if(storyRunning||storyQueue.length||livePoll.active()||rollCall.active()||mealActive()||!liveStudio?.canStartGiftShow?.())return;
 const show=giftShows.take();
 if(show){
  if(liveStudio.startGiftShow(show)){if(liveStudio.stageClipsOn?.()){clearAudienceCaption();audienceWho='';audienceReplyQuote='';}}
  else showGiftBanner(`${show.displayName} · 《${show.title}》未能开演`);
 }
}
// A show the room unlocked (like goal, gift dedication) joins the same stage queue
// as a viewer's request; a "local:" requester gets no "thanks for requesting" line.
function startShow({viewerKey,displayName,text}){
 const dispatch=()=>{if(appDisposed||!liveOpenDesired)return;const id='show-'+(++state.serial);liveStudio?.handlePerformanceMessage?.({id,messageId:id,viewerKey:`${viewerKey}:${id}`,displayName,text},{manual:false});};
 if(liveStudio&&liveOpenDesired&&!document.body.classList.contains('rehearsing')){dispatch();return;}
 void openLiveStudio().then(dispatch);
}
// Like goals (V27): the stage card shows the next target; when the room gets there
// she says one line, then dances or sings an excerpt of a song she already knows.
const likeGoals=createLikeGoals();let likeCard=null;
function likeGoalSnapshot(){likeGoals.setEnabled(liveStudio?.likeGoalEnabled?.()!==false);const snap=likeGoals.snapshot();if(!snap||snap.show!=='sing')return snap;const songs=liveStudio?.readySongCount?.();return typeof songs==='number'?{...snap,label:songs>0?'唱一段':'跳一支舞'}:snap;}
function renderLikeGoal(){const stage=$('stage');if(stage){likeCard=renderLikeGoalCard(stage,likeGoalSnapshot(),likeCard);wageCard=renderWageBoard(stage,wageBoardSnapshot(),wageCard);}}
// Stage 3.2: the room's own ranking of this session's senders; a self-declared minor is left off.
const engagementBoard=createEngagementBoard();
let wageCard=null,lastWageHighlightAt=0,lastPerkProg='chat';
function wageBoardSnapshot(){return wageBoard.snapshot({skip:isMinorRaw});}
function perkCardSnapshot(){const now=Date.now(),prog=document.body.dataset.programme||'chat';if(prog==='chat'&&lastPerkProg!=='chat'&&wageBoardSnapshot().length)lastWageHighlightAt=now;lastPerkProg=prog;return buildPerkCardFrame({nowMs:now,wishPool:smallGiftPool.snapshot(),giftShowNext:giftShows.next(),wageRows:wageBoardSnapshot(),activeRows:engagementBoard.snapshot({skip:isMinorRaw}),recentGift:lastWageHighlightAt>0&&now-lastWageHighlightAt<14000,stageClips:liveStudio?.stageClipsOn?.()!==false});}
// A goal the room reached while the 90 s gap ran is celebrated when the gap is over, even if the likes stopped.
function pumpLikeGoal(){likeGoals.setEnabled(liveStudio?.likeGoalEnabled?.()!==false);const goal=likeGoals.due();if(goal)reachLikeGoal(goal);}
function readySongTitle(){return fetch('/api/songs').then(r=>r.json()).then(data=>{const ready=(data.tracks||[]).filter(t=>t.singReady&&t.title&&t.kind!=='instrumental');return ready.length?ready[Math.floor(Math.random()*ready.length)].title:null;}).catch(()=>null);}
let likeShowSerial=0;
async function reachLikeGoal(goal){
 dayLog.likeGoal(goal.goal);roomHud.reaction(`点赞到 ${formatLikes(goal.goal)} 啦 · ${LIKE_GOAL_LABELS[goal.show]||'跳一支舞'}`);
 triggerVisualReaction({effect:'heart',durationMs:3400});
 // A small goal: a finger heart, or a ten-second dance that waits its turn with the gift shows.
 if(goal.small){if(goal.show==='mini'){const mini=likeShow(likeShowSerial++);giftShows.offer(liveStudio?.stageClipsOn?.()?{...mini,show:{...mini.show,danceId:'stage-clip:like'}}:mini,{always:true});}enqueueBeat({expression:goal.expressionId,action:goal.actionId,emotion:'happy',line:goal.text,aside:goal.aside,priority:true,queuedAt:Date.now(),weight:2,onStart:()=>triggerVisualReaction({effect:'heart',durationMs:3200})});return;}
 const title=goal.show==='sing'?await readySongTitle():null;
 if(appDisposed)return;
 const line=goal.show==='sing'&&!title?`点赞到 ${formatLikes(goal.goal)} 了！歌本先放一放，我给大家露一手。`:goal.text;
 const after=()=>startShow(title?{viewerKey:'local:点赞目标',displayName:'大家',text:`唱一段${title}`}:{viewerKey:'local:点赞目标',displayName:'献给点赞的大家',text:'跳个舞'});
 enqueueBeat({expression:goal.expressionId,action:goal.actionId,emotion:'happy',line,aside:goal.aside,keepAction:true,priority:true,queuedAt:Date.now(),weight:4,patienceMs:SHOW_PATIENCE_MS,onStart:()=>triggerVisualReaction({effect:'heart',durationMs:3400}),after});
}
// Viewer polls (research 2026-11-05): the landlord asks, viewers type 1 or 2.
// Votes never reach the reply queue; the winner changes a small story beat or
// picks the next show.
const livePoll=createLivePoll();
let pollCard=null;
const POLL_RESULT_LABEL='阿鲸 · 投票结果';
// V30 「三选一点歌」 (song-poll.js): three songs she can already sing, the room types 1/2/3 for
// 25 s, the winner is sung. Titles picked this session are not offered again.
const songPollSung=[];
// V29: dead-air questions and the programme rotation open the vote by themselves, at most
// once per SONG_POLL_GAP_MS; when it cannot open, `fallback` says the old 「发点歌」 nudge.
const SONG_POLL_GAP_MS=360000;let lastSongPollAt=-Infinity;
const songPollDue=()=>Date.now()-lastSongPollAt>=SONG_POLL_GAP_MS;
function startSongPoll({automatic=false}={}){
 if(livePoll.occupied())return {accepted:false,reason:'running'};
 // 2026-11-20 晚场: a vote's song went on before a viewer's own request (「不是我先点的吗？」 and eight [流泪]). The rotation's
 // vote waits while a viewer's song or show is queued.
 if(automatic&&((liveStudio?.pendingSongs?.()||0)>0||(liveStudio?.pendingShows?.()||0)>0))return {accepted:false,reason:'viewer-request'};
 const canVote=!automatic||songPollDue();
 if(canVote)lastSongPollAt=Date.now();
 const fallback=title=>{
  if(automatic&&!appDisposed&&!livePoll.occupied())queueLine({text:'先开信箱吧，今天有什么事想跟我聊？',actionId:'present',expressionId:'E14'});
 };
 void fetch('/api/songs').then(r=>r.json()).then(data=>{
  if(appDisposed||livePoll.occupied())return;
  const picks=pickSongChoices(data?.tracks,{sung:songPollSung}),poll=canVote&&buildSongPoll(picks);
  if(!poll){
   const ready=(data?.tracks||[]).find(t=>t.singReady&&t.title&&t.kind!=='instrumental');
   if(canVote)roomHud.reaction('可选曲目不足，这轮点歌投票先不开。');
   fallback(picks[0]||ready?.title);return;
  }
  if(!livePoll.start(poll,{seconds:25}).accepted)return;
  roomHud.reaction(`点歌投票：${poll.options.map((title,i)=>`${i+1}《${title}》`).join(' ')} · 发数字投票`);renderPoll();
  enqueueBeat({pollOpeningId:livePoll.snapshot().id,expression:'E15',action:'present',emotion:'happy',voiceStyle:'lively',line:songPollOpening(poll.options),keepAction:true,priority:true,queuedAt:Date.now(),weight:3});
  if(!storyRunning)void runStoryBeats();
 }).catch(()=>{roomHud.reaction('歌单没取到，点歌投票先不开。');fallback();});
 return {accepted:true,poll:{question:'三首投票点歌'}};
}
let verdictSerial=Math.floor(Math.random()*VERDICT_CASES.length);
function startPoll(presetId){if(presetId==='song-pick')return startSongPoll();
 if(presetId==='next-show'){
  if(livePoll.occupied())return {accepted:false,reason:'running'};
  void readySongTitle().then(title=>{if(!appDisposed&&!livePoll.occupied())startPoll(nextShowBallot(title));});
  return {accepted:true,poll:{question:'下一个节目看什么？'}};
 }
 if(presetId==='verdict')presetId=VERDICT_CASES[verdictSerial++%VERDICT_CASES.length].id;
 // A case is stated aloud first (判案), so its vote stays open ten seconds longer.
 const opening=pollOpening(presetId),result=livePoll.start(presetId,{seconds:opening?35:25});
 if(result.accepted){roomHud.reaction(`${result.poll.host}发起投票：${result.poll.question} 发 1 或 2`);renderPoll();if(opening)enqueueBeat({pollOpeningId:result.poll.id,expression:'E05',action:'desk_slap',emotion:'happy',line:opening,keepAction:true,priority:true,queuedAt:Date.now(),weight:3});}
 return result;}
function renderPoll(){
 const poll=livePoll.snapshot();
 if(poll&&!poll.finished&&audienceWho===POLL_RESULT_LABEL){clearAudienceCaption();audienceWho='';audienceReplyQuote='';}
 const stage=$('stage');if(stage)pollCard=renderPollCard(stage,poll,pollCard);
}
function queuePollResult(result,outcome,after){
 enqueueBeat({who:POLL_RESULT_LABEL,expression:outcome.expressionId,action:outcome.actionId,emotion:outcome.emotion||'happy',line:outcome.line,aside:outcome.aside,keepAction:true,priority:true,queuedAt:Date.now(),weight:3,
  after:()=>{livePoll.endClosing(result.id);after?.();}});
}
function finishPoll(){
 const result=livePoll.tick({holdClosing:true});renderPoll();if(!result)return;
 quickPolls.hold();quickPolls.closed?.(result.total);
 roomHud.reaction(result.total?`投票结束：${result.options.map((option,i)=>`${option} ${result.counts[i]}`).join(' · ')}`:'投票结束');
 const pollBonus=pollVoteBonus(result);if(pollBonus>0)workshop.shiftPay(pollBonus,'投票开奖');
 if(result.presetId===GRADE_POLL.id){finishGrade(result);return;}
 const outcome=result.outcome||pollHung(result.presetId,result.total);
 if(!outcome){livePoll.endClosing(result.id);return;}
 // A poll-picked song is an excerpt of a song she can already sing, chosen at random.
 const readySong=outcome.song;if(readySong)songPollSung.push(readySong);
 const show=()=>{void openLiveStudio().then(()=>{if(appDisposed||!liveOpenDesired)return;const id='poll-'+(++state.serial);liveStudio?.handlePerformanceMessage({id,messageId:id,viewerKey:'local:投票结果',displayName:'大家',text:outcome.show==='talent'?'来个才艺':outcome.show==='dance'?'跳个舞':readySong?`唱一段${readySong}`:'唱一首'},{manual:false});});};
 // V30: the show starts once the result is said (or the line is dropped), never over it: a
 // reply in progress used to delay the line until the song had already started (rehearsal).
 queuePollResult(result,outcome,outcome.show?()=>setTimeout(show,600):null);
 if(!storyRunning)void runStoryBeats();
}
// V39 轻投票 (live-poll.js QUICK_POLLS): chat has been quiet for 40 s and someone came in within two minutes: a two-way
// question from daily life, 25 s, one line for the majority. Not while she speaks or performs, a vote or a roll call is
// on, or a letter waits; any other vote, roll call or dead-air question pushes it 90 s away, and after one of these the
// next thing to break a silence is the 90 s dead-air question (rescueDeadAir), so the two take turns. The 冷场救场
// switch turns both off.
const quickPolls=createQuickPollPacer({gapMs:300000,maxGapMs:1200000});  // 2026-11-19 快问之间至少 5 分钟（原 90 秒）
// 2026-11-21 午场被平台以「互动率低」停播：在线少于 3 人（抖音在线数，拿不到时不算）时不开「开庭」快问、冷场不问扣1、
// 自言自语间隔拉长（dead-air.js sparse）。两个人的房间里「发 1 还是 2」没人投，只剩「本庭自己判」，像机器在走流程。
const roomSparse=()=>{const online=liveStudio?.roomOnline?.();return online!=null&&online<3;};
function quickPoll(manual=false){
 if(!liveStudio?.isPublishing?.()||liveStudio.deadAirEnabled?.()===false||storyAuto.signedOff())return;
 if(livePoll.occupied()||rollCall.active()||(!manual&&roomSparse())){quickPolls.hold();return;}
 const programme=document.body.dataset.programme,busy=state.busy||state.audition||storyRunning||storyQueue.length>0||queue.size>0||mealActive()||!!signOff.ritual()||!!liveStudio.isPerforming?.()||Boolean(state.error)||document.body.classList.contains('rehearsing')||!!(programme&&programme!=='chat')||state.suspendRequested||hostPaused||!!(liveStudio.pendingShows?.()>0);
 const id=quickPolls.next({busy,murmuring:murmuring()});if(!id)return;
 const result=livePoll.start(id,{seconds:QUICK_POLL_SECONDS});if(!result.accepted)return;
 deadAir.chatter();murmurs.chatter();
 roomHud.reaction(`快问快答：${result.poll.question} 发 1 或 2`);renderPoll();
 enqueueBeat({pollOpeningId:result.poll.id,expression:'E15',action:'present',emotion:'happy',voiceStyle:'lively',line:pollOpening(id),keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:8000});
 if(!storyRunning)void runStoryBeats();
}
// V39 房东打分 (live-poll.js GRADE_POLL): once she has answered a question aloud, the landlord asks the room whether it
// passed: 30 s, at most one every four minutes, with the programme rotation's switch. A pass books a small bonus as wage
// (workshop.shiftPay); the lines are written ones and the viewer's words are neither quoted nor shown.
const gradePacer=createGradePacer();
function gradeReply(reply,selected){
 if(reply?.source!=='deepseek'||state.mode!=='chat'||!selected?.some(message=>letterKind(message.text)==='question'))return false;
 if(!liveStudio?.isPublishing?.()||!liveStudio.rotationEnabled?.()||storyAuto.signedOff()||signOff.ritual()||livePoll.active()||rollCall.active()||mealActive()||(document.body.dataset.programme||'chat')!=='chat'||!gradePacer.due())return false;
 if(liveStudio.pendingShows?.()>0)return false;
 // 2026-11-16 复盘: 「阿鲸刚才这句回得及格吗」 got no votes all night: nobody cares to grade her. The same moment now asks
 // what the room does care about, in turn: which song next (three to pick from) or which show next; the vote is kept.
 // A song ballot needs three songs to pick from; with fewer it is always the next-show one.
 // 2026-11-21 早场播主「唱歌降权」: this moment no longer opens the 「3首歌，你们挑」 song vote; it is always the next-show one.
 const ballot='next-show';
 if(!startPoll(ballot)?.accepted)return false;
 gradePacer.mark();quickPolls.hold();return true;
}
const GRADE_BALLOTS=['song-pick','next-show'];let gradeBallotSerial=0;
let gradeSerial=0;
function finishGrade(result){
 const outcome=gradeOutcome(result,gradeSerial++);
 if(outcome.bonus)workshop.shiftPay(outcome.bonus);
 queuePollResult(result,outcome);
 if(!storyRunning)void runStoryBeats();
}
const giftLegend=renderGiftLegend($('stage'));
// Sign-off: the landlord's "今日工资条" for this session, shown for a few seconds
// (research 2026-11-05: the payday slip was the comparable room's most shared clip).
let payslip=null,payslipCard=null,payslipTimer=null,signOffTimer=null,signOffSerial=0;
// V29: then 「阿鲸的今日日记」 in the same place — up to three lines about what really
// happened this session (payslip.js), written by DeepSeek while the payslip is up
// (the template when it is slow or off) and read like a letter in a gentle voice.
// The page stays up at least DIARY_MS and until she has read it; a reply in progress
// may hold the reading back for DIARY_WAIT_MS (rehearsal 2026-11-05: a 26 s cap hid
// the page before her last words).
const PAYSLIP_MS=12000,PAYSLIP_MAX_MS=90000,DIARY_MS=18000,DIARY_WAIT_MS=30000,DIARY_MAX_MS=60000;
// V29: songs and dances still waiting (gift dedications were paid for) are performed
// first; the ritual starts once the stage is clear, or after SIGNOFF_WAIT_MAX_MS. A
// second press while waiting signs off at once and clears the queue.
// V30 (merged rehearsal 2026-11-05, signoff-sequence.js): thank-yous still owed are said before
// the dance too, and the order on stage is fixed: the dance, its thanks, the payslip (card and
// line), then the diary. Gift thanks that come in meanwhile wait behind the payslip line.
const promisedShow=beat=>!!beat.after&&(beat.dedication||beat.giftDance||beat.giftPiano);
function showsPending(){return (liveStudio?.pendingShows?.()||0)>0||giftDedications.waiting()||giftFilmsWaiting>0||giftPianosWaiting>0||giftShows.waiting()||storyQueue.some(promisedShow);}
// Thank-yous still owed before 下班: a dance's thanks or a gift's (greetings and bits do not hold it).
const thanksPending=()=>thanksInFlight||storyQueue.some(isThanks);
function showPayslip({dance=false,force=false}={}){
 // 下班: the story autopilot (beats, month, wage) stays quiet until the output is started again.
 storyAuto.signOff();
 if(signOff.phase()==='waiting'||force){
  const waited=signOff.takeWaiting();dance=waited?.dance??dance;
  // Promised dances still in the thank-you queue are dropped with the rest.
  for(const beat of storyQueue)if(promisedShow(beat))beat.after=null;giftDedications.take();giftFilmsWaiting=0;giftPianosWaiting=0;giftShows.clear();
  liveStudio?.clearShows?.();return beginSignOff({dance});
 }
 if(!signOff.ritual()){const shows=showsPending();if(shows||thanksPending()){signOff.wait({dance});return shows?'waiting':'thanks';}}
 return beginSignOff({dance});
}
function finishSignOffWait(){const due=signOff.due({showsPending:showsPending(),thanksPending:thanksPending()});if(due)beginSignOff(due);}
// The sign-off ritual: dance 准点下班 first; its thanks hands out the payslip (or a minute,
// if the dance never got going; SIGNOFF_THANKS_MAX_MS after it, if the thanks never came).
function beginSignOff({dance=false}={}){
 if(signOff.ritual()){
  // Pressed again during the ritual: the payslip now (V29), or a fresh sign-off once it is out.
  if(['dance','thanks'].includes(signOff.phase()))return issuePayslip();
  signOff.finish();
 }
 if(dance&&liveStudio){
  const id='signoff-'+(++state.serial);
  if(liveStudio.handlePerformanceMessage({id,messageId:id,viewerKey:'local:下班',displayName:'大家',text:'跳 准点下班'},{manual:false})){signOff.begin({dance:true});armSignOffTimer(60000);return 'dance';}
 }
 signOff.begin({dance:false});return issuePayslip();
}
function armSignOffTimer(ms){
 clearTimeout(signOffTimer);
 signOffTimer=setTimeout(()=>{signOffTimer=null;if(signOff.phase()==='dance'&&liveStudio?.isPerforming?.()){armSignOffTimer(15000);return;}issuePayslip();},ms);
}
// The stage is idle after the sign-off dance: its thanks (queueBreath) comes next and hands over.
function signOffDanceIdle(){if(signOff.danceEnded())armSignOffTimer(SIGNOFF_THANKS_MAX_MS);}
function issuePayslip(){
 if(!signOff.toPayslip())return false;
 clearTimeout(signOffTimer);signOffTimer=null;
 const serial=++signOffSerial,end=workshop.snapshot();
 payslip=buildPayslip({start:sessionStart,end,gifts:{count:giftTally.count,tk:giftTally.tk,top:[...giftTally.by].sort((x,y)=>y[1]-x[1])},startedAt:sessionStartedAt});
 payslipCard=renderPayslipCard($('stage'),payslip,payslipCard);clearTimeout(payslipTimer);
 // The diary takes the payslip's place once the payslip has been up PAYSLIP_MS and its line is said.
 const diary=writeDiary(diaryFacts(dayLog.snapshot(),{start:sessionStart,end,startedAt:sessionStartedAt,skip:minorNames}));let due=2;
 const next=()=>{if(--due===0&&serial===signOffSerial)void diary.then(card=>{if(serial===signOffSerial)showDiary(card,serial);});};
 payslipTimer=setTimeout(next,PAYSLIP_MS);
 // A song queued after the dance holds the line back; should it never get its turn, the diary still comes.
 setTimeout(()=>{if(due>0){due=1;next();}},PAYSLIP_MAX_MS);
 // The diary ends with 明天见, so the payslip line does not. It goes in front of gift thanks still waiting.
 enqueueBeat({expression:'E14',action:'goodbye',emotion:'happy',line:'今天就到这儿，工资条拿好。',aside:'终于下班了。',keepAction:true,priority:true,queuedAt:Date.now(),weight:5,lead:LEAD.payslip,after:next});
 return true;
}
function writeDiary(facts){
 const template=()=>diaryCard(templateDiary(facts));
 return fetch('/api/diary',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({facts}),signal:AbortSignal.timeout(PAYSLIP_MS-1000)})
  .then(response=>response.ok?response.json():null).then(value=>diaryCard(value?.lines)||template()).catch(template);
}
function showDiary(card,serial){
 const hide=()=>{if(serial!==signOffSerial)return;clearTimeout(payslipTimer);payslip=null;payslipCard=renderPayslipCard($('stage'),null,payslipCard);signOff.finish();};
 if(appDisposed||!card){hide();return;}
 signOff.toDiary();
 payslip=card;payslipCard=renderPayslipCard($('stage'),payslip,payslipCard);clearTimeout(payslipTimer);payslipTimer=setTimeout(hide,DIARY_MAX_MS);
 // The page stays up while she reads it: at least DIARY_MS, then a moment after the last word.
 const shown=Date.now();
 enqueueBeat({expression:'E12',action:'read_letter',emotion:'warm',voiceStyle:'gentle',line:card.lines.join('')+nextShowLine(liveStudio?.nextShow?.()||defaultNextShow(beijingHour())),keepAction:true,priority:true,queuedAt:shown,weight:5,patienceMs:DIARY_WAIT_MS,after:()=>{if(serial!==signOffSerial)return;clearTimeout(payslipTimer);payslipTimer=setTimeout(hide,Math.max(2500,DIARY_MS-(Date.now()-shown)));}});
}
// Entering and following viewers are named now and then (research 2026-11-05).
// 2026-11-19 播主：「回复太慢了」。34 分钟她自己说了 107 句（每 10 秒一次欢迎、同一人 75 秒就再谢一次赞、每 90 秒一个快问），观众的回复排在后面。
// 欢迎攒 20 秒合成一句、点赞 10 个才谢、同一人 10 分钟内只谢一次、点赞致谢之间至少 60 秒。
const greeter=createAudienceGreeter({hour:()=>beijingHour(),enterEveryMs:20000,followEveryMs:4500,likeAt:10,likeEveryMs:60000,likeRepeatMs:600000,regularEveryMs:15000});let welcomeSerial=0,plainWelcomeSerial=0;
// 2026-11-19 一键回复 (复盘 2026-11-18: 113 newcomers named, 4 ever spoke; strangers only ever typed digits). A welcome ends
// on 「……扣1，……扣2」; for 90 s after she starts saying it, a bare 1 or 2 is that answer (receive → answerWelcomeChoice):
// she answers by name, and 听歌 / 看才艺 / 开盲盒 start that very thing. A running poll (and its result), a roll call or
// the game keeps its digits: no question is asked then, and a poll opened since the question closes it.
const welcomeChoices=createWelcomeChoices(),welcomeAsks=createWelcomeAskPacer();let welcomeChoiceTimer=null;
const digitsTaken=()=>livePoll.occupied()||rollCall.active()||document.body.dataset.programme==='game';
const pollEpoch=()=>livePoll.snapshot()?.id??null;
function answerWelcomeChoice(picked,text,user,origin,metadata){
 engagementBoard.record({viewerKey:metadata.viewerKey,user,origin,weight:1,skip:isMinorRaw});
 if(picked.action==='blindbox'&&!picked.repeat){openBlindBox('box',text,user,metadata);return;}
 addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:picked.repeat?'欢迎问答 · 已回过':`欢迎问答 · ${picked.label}`});
 // Answers a moment apart are said together (「小林、阿杰他们下班啦？」), not one line each.
 if(!picked.repeat&&!welcomeChoiceTimer)welcomeChoiceTimer=setTimeout(sayWelcomeChoices,1200);
}
function sayWelcomeChoices(){
 welcomeChoiceTimer=null;if(appDisposed)return;
 for(const said of welcomeChoices.flush()){
  const show=said.lead&&(said.action==='sing'||said.action==='talent')?said.action==='sing'?'唱歌吧':'来个才艺':null;
  enqueueBeat({who:'回复 '+stageHeadingName(said.viewers[0]?.name||''),expression:'E14',action:show?'present':'wave',emotion:'happy',voiceStyle:'lively',line:said.text,keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:60000,
   // The song or the show starts once her line is over (or dropped), exactly as if they had typed 「唱歌吧」/「来个才艺」.
   ...(show?{after:()=>performForChoice(show,said.lead)}:{})});
 }
 if(!storyRunning)void runStoryBeats();
}
function performForChoice(text,{viewer,name}){
 if(appDisposed)return;const id=sessionId+'-'+pageId+'-'+(++state.serial),epoch=state.epoch;
 void openLiveStudio().then(()=>{if(epoch!==state.epoch||!liveOpenDesired)return;liveStudio?.handlePerformanceMessage({id,messageId:id,viewerKey:viewer,displayName:name,text},{manual:false});});
}
function greetAudience(){
 // A follow or a regular slips in between replies; a plain welcome waits for a quiet room.
 const busy=state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||liveStudio?.isPerforming?.()||document.body.classList.contains('rehearsing');
 const greeting=greeter.next({busy,quiet:queue.size===0});if(!greeting)return;
 if(greeting.kind==='regular')dayLog.regular(greeting.names[0]);
 // Someone coming in is asked an easy 1-or-2 question (audience-greeter.js WELCOME_CHOICES), or told one thing to type
 // while a poll, a roll call or the game takes the digits (WELCOME_HOOKS); a follow or a regular is not.
 // 2026-11-20 晚场复盘: one question every 5 minutes (welcomeAsks); the questions take turns only when one is asked.
 const hooked=line=>{if(greeting.kind!=='enter')return {text:line,choice:null};const online=liveStudio?.roomOnline?.();/* 2026-11-20 复盘: fewer than 3 in the room, no 扣1扣2 (a question to 2 people reads as a machine) */const ask=(online==null||online>=3)&&welcomeAsks.allow();return welcomeWithChoice(line,ask?welcomeSerial++:plainWelcomeSerial++,{hour:beijingHour(),digits:!digitsTaken(),ask,now:{pendingSongs:liveStudio?.pendingSongs?.()||0}});};
 const beat=line=>{
  const said=hooked(line),key='welcome-'+welcomeSerial,whoTag=`@${greeting.names[0]||'海友'}${greeting.names.length>1?` 等${greeting.names.length}人`:''}`;
  const thanksWho=greeting.kind==='follow'?`感谢 ${whoTag} 的关注`:greeting.kind==='like'?`${whoTag} · 点赞致谢`:greeting.kind==='fanclub'?`${whoTag} · 粉丝团`:undefined;
  // The question opens when she starts saying it (a welcome dropped from a full queue asks nothing).
  const asks=said.choice?{onStart:()=>{if(!digitsTaken())welcomeChoices.offer(said.choice,{key,epoch:pollEpoch()});}}:{};
  enqueueBeat({expression:greeting.expressionId,action:greeting.actionId,emotion:'happy',line:said.text,aside:greeting.aside,keepAction:true,priority:true,queuedAt:Date.now(),weight:greeting.kind==='enter'?1:2,...asks,...(thanksWho?{who:thanksWho,onStart:()=>triggerVisualReaction({effect:'heart',durationMs:3000})}:{})});
  if(greeting.viewers?.length)noteGreetedPrompt(greeting.viewers,said.text);
  if(greeting.kind==='enter'&&greeting.viewers?.length)followUps.welcomed(greeting.viewers);
  else if((greeting.kind==='follow'||greeting.kind==='like'||greeting.previousRegular)&&greeting.viewers?.length){
   const unheard=greeting.viewers.filter(v=>!answeredViewers.has(v));
   if(unheard.length)followUps.welcomed(unheard,undefined,{priority:true,reason:greeting.kind==='follow'||greeting.kind==='like'?greeting.kind:null});
  }
 };
 // V28/V50/V54: a newcomer gets a nickname pun; a new follower gets a witty sea-nickname grant; an active regular gets previous-stream recall.
 if(greeting.nickname){void nicknameWelcome(greeting.nickname,greeting.previousRegular,greeting.kind).then(text=>beat(text||greeting.text));return;}
 beat(greeting.text);
}
function nicknameWelcome(nickname,previousRegular=null,kind='enter'){
 const maxLen=previousRegular?64:30,timeout=previousRegular?2800:2000;
 return fetch('/api/greet',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nickname,...(previousRegular?{previousRegular}:{}),...(kind==='follow'?{kind:'follow'}:{})}),signal:AbortSignal.timeout(timeout)})
  .then(response=>response.ok?response.json():null).then(value=>typeof value?.text==='string'&&value.text.trim()?value.text.trim().slice(0,maxLen):null).catch(()=>null);
}
// V42 主动二次触达 (public/viewer-followup.js, 2026-11-14 Beijing time): on air in a quiet room, a viewer she answered
// who did not answer back gets one more line from their own thread (12 s), and a named newcomer who stayed silent
// gets one light second hello (15 s). Real viewers only (not the director's test letters); any letter waiting, a show,
// a vote or a pause holds it, and a letter arriving meanwhile wins: the line is dropped.
const followUps=createViewerFollowUp({welcomeGapMs:LIVE_WELCOME_GAP_MS});let followUpInFlight=false;
const FAREWELL=/(?:晚安|先睡了?|睡觉去了|睡了|拜拜|再见|撤了|下线了|溜了|走了|明天见)[呀啊啦哦了咯喽！!。.~～\s]*$/u;
function noteFollowUp(reply,selected){
 if(state.mode!=='chat'||reply?.source!=='deepseek'||!Array.isArray(selected)||!selected.length)return;
 if(new Set(selected.map(message=>message.viewerKey||message.user)).size!==1)return;
 const first=selected[0];if(first.origin!=='douyin'||nameInfo(first.user).kind!=='name')return;
 if(selected.some(message=>['sad','crisis','task'].includes(letterKind(message.text))||FAREWELL.test(String(message.text).trim())))return;
 followUps.replied({user:first.user,viewerKey:first.viewerKey,turn:reply.speechId});
}
function followUpTick(){
 if(followUpInFlight||appDisposed||!liveStudio?.isPublishing?.()||liveStudio.deadAirEnabled?.()===false)return;
 const programme=document.body.dataset.programme;
 const busy=!state.running||state.mode!=='chat'||state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||storyQueue.length>0||queue.size>0||livePoll.occupied()||rollCall.active()||mealActive()||!!signOff.ritual()||storyAuto.signedOff()||!!liveStudio.isPerforming?.()||(liveStudio.pendingShows?.()||0)>0||!!(programme&&programme!=='chat')||!!(ahead&&!ahead.reply);
 const item=followUps.next({busy});if(!item)return;
 followUpInFlight=true;const epoch=state.epoch;
 fetch('/api/reply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId,mode:'chat',followUp:item,story:storyContext()}),signal:AbortSignal.timeout(8000)})
  .then(response=>response.ok?response.json():null).then(reply=>{
   if(typeof reply?.text!=='string'||!reply.text.trim()||epoch!==state.epoch||!state.running||state.busy||queue.size>0)return;
   noteGreetedPrompt([item],reply.text);
   ledger.record('reply',{speechId:reply.speechId,text:reply.text,source:reply.source,followUp:item.kind,usage:reply.usage});
   enqueueBeat({who:'回复 '+stageHeadingName(item.user),expression:item.kind==='after-reply'?'E16':'E14',action:'wave',emotion:reply.emotion||'happy',voiceStyle:reply.voiceStyle||'lively',line:reply.text,keepAction:true,after:()=>{if(reply.speechId)void request('/api/played',{sessionId,speechId:reply.speechId},epoch).catch(()=>{});}});
   if(!storyRunning)void runStoryBeats();
  }).catch(()=>{}).finally(()=>{followUpInFlight=false;});
}
// 翻旧信（2026-11-21 午场「互动率低」被停播 10 分钟后，播主选的冷场办法）：在播时观众 5 分钟没发弹幕，她从信箱里翻一封往场
// 观众真问过的问题（服务端 lib/old-letters.mjs 挑，只说「有位海友问」），先念出来，再现场回答，最后把问题抛给现在在看的人。
// 两封之间也至少隔 5 分钟；信翻完了（409 OLD_LETTER_NONE）就 30 分钟后再问。不放预录片：空房间放录好的视频容易被判「录播」。
const OLD_LETTER_QUIET_MS=5*60000,OLD_LETTER_RETRY_MS=30*60000;
let oldLetterInFlight=false,oldLetterArmedAt=performance.now(),lastOldLetterAt=-Infinity,oldLetterPauseUntil=-Infinity,oldLetterCount=0;
function oldLetterTick(){
 if(oldLetterInFlight||appDisposed)return;
 if(!liveStudio?.isPublishing?.()||liveStudio.deadAirEnabled?.()===false||storyAuto.signedOff()){oldLetterArmedAt=performance.now();return;}
 const nowPerf=performance.now();
 if(nowPerf<oldLetterPauseUntil||nowPerf-Math.max(lastViewerChatAt,oldLetterArmedAt,lastOldLetterAt)<OLD_LETTER_QUIET_MS)return;
 const programme=document.body.dataset.programme;
 const busy=!state.running||state.mode!=='chat'||state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||storyQueue.length>0||queue.size>0||livePoll.occupied()||rollCall.active()||mealActive()||!!signOff.ritual()||!!liveStudio.isPerforming?.()||(liveStudio.pendingShows?.()||0)>0||!!(programme&&programme!=='chat')||!!(ahead&&!ahead.reply);
 if(busy)return;
 oldLetterInFlight=true;lastOldLetterAt=nowPerf;const epoch=state.epoch;
 fetch('/api/reply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId,mode:'chat',oldLetter:true,story:storyContext()}),signal:AbortSignal.timeout(12000)})
  .then(response=>{if(response.status===409)return response.json().then(body=>{if(body?.code==='OLD_LETTER_NONE')oldLetterPauseUntil=performance.now()+OLD_LETTER_RETRY_MS;return null;});return response.ok?response.json():null;}).then(reply=>{
   const letter=reply?.oldLetter;
   if(typeof reply?.text!=='string'||!reply.text.trim()||typeof letter?.text!=='string'||epoch!==state.epoch||!state.running||state.busy||queue.size>0)return;
   oldLetterCount++;deadAir.chatter();murmurs.chatter();
   ledger.record('reply',{speechId:reply.speechId,text:reply.text,source:reply.source,oldLetter:true,usage:reply.usage});
   const said=letter.text.length>28?letter.text.slice(0,27)+'…':letter.text;
   const card={kind:'radio',title:'翻旧信',name:'一位海友',item:`${letter.ago}的来信`,line:said,flash:oldLetterCount};
   enqueueBeat({who:'阿鲸 · 翻旧信',expression:'E12',action:'read_letter',emotion:'warm',voiceStyle:'warm',line:`没人说话，本鲸翻翻信箱……这封是${letter.ago}的，有位海友问：「${letter.text}」`,keepAction:true,onStart:()=>showStageBit(card,30000)});
   enqueueBeat({who:'阿鲸 · 回旧信',expression:'E14',action:'nod',emotion:reply.emotion||'warm',voiceStyle:reply.voiceStyle||'warm',line:reply.text,keepAction:true,after:()=>{if(reply.speechId)void request('/api/played',{sessionId,speechId:reply.speechId},epoch).catch(()=>{});}});
   if(!storyRunning)void runStoryBeats();
  }).catch(()=>{}).finally(()=>{oldLetterInFlight=false;});
}
// While nobody talks to her she glances around, ponders, stretches or smiles now
// and then (picked by energy, mood and the hour); anything happening resets it.
const fidgets=createIdleFidgets();
// She works through her letters while the room is quiet; a fidget is a pause in it.
const deskWork=createDeskWork();let fidgeting=false;
function idleFidget(){
 const programme=document.body.dataset.programme;
 const busy=state.busy||state.audition||storyRunning||queue.size>0||mealActive()||livePoll.active()||liveStudio?.isPerforming?.()||document.body.classList.contains('rehearsing')||(programme&&programme!=='chat');
 if(busy){fidgets.activity();deskWork.reset();return;}
 const {energy,mood,power,landlord}=workshop.snapshot(),fidget=fidgets.next({energy,mood,power,landlord,hour:beijingHour()});
 if(!fidget){
  const step=fidgeting?null:deskWork.next({quietMs:fidgets.quietFor(),power,landlord});
  if(step){scene?.setExpression(step.expressionId);scene?.playAction(step.actionId,{hold:step.hold});}
  return;
 }
 deskWork.reset();fidgeting=true;
 scene?.setExpression(fidget.expressionId);scene?.playAction(fidget.actionId);
 setTimeout(()=>{fidgeting=false;if(appDisposed||state.busy||state.audition||storyRunning)return;scene?.clearExpression?.();holdStoryFace();},FIDGET_HOLD_MS);
}
// Dead air (only while the stream output is on): an easy question for the room, or a short ready song excerpt when chat stays quiet.
const deadAir=createDeadAirRescue({hour:()=>beijingHour(),season:()=>seasonOf(Date.now())?.id??null,quietMs:55000,everyMs:95000}),rollCall=createRollCall(),likeMilestones=createLikeMilestones();
function queueLine(line,{priority=false}={}){enqueueBeat({expression:line.expressionId,action:line.actionId,emotion:'happy',line:line.text,aside:line.aside,keepAction:true,...(priority?{priority,queuedAt:Date.now(),weight:2}:{})});return true;}
function rescueDeadAir(){
 if(!liveStudio?.isPublishing?.()||liveStudio.deadAirEnabled?.()===false)return;
 const programme=document.body.dataset.programme,busy=nightStoryMid()||state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||queue.size>0||livePoll.active()||liveStudio.isPerforming?.()||(programme&&programme!=='chat');
 // Her own murmur is not the room coming alive: the quiet-room question still comes on time.
 if(busy){if(!murmuring())deadAir.chatter();return;}
 const line=deadAir.next({sparse:roomSparse()});if(!line)return;quickPolls.asked();
 const nowPerf=performance.now(),idleLimit=typeof STAGE_CLIP_MAX_QUIET_MS==='number'?STAGE_CLIP_MAX_QUIET_MS:900000;
 // 2026-11-21 早场播主定「聊天陪伴为主，唱歌降权」: the quiet room is not rescued with a song any more (it was every
 // other quiet turn since the 11-20 evening review); she opens a topic, a box or a quick question (dead-air.js lines).
 // V29 opened a three-song vote on this line; since 2026-11-21 (chat first) the line is just said.
 queueLine(line);rollCall.start(line);
}
// Murmurs (V28): 20–32 s into a quiet stretch she mutters one short line to herself,
// whispered and never a question; spaced 50 s apart so the room feels alive without rushing.
const murmurs=createMurmurs({hour:()=>beijingHour(),quietMs:[20000,32000],gapMs:50000});let murmurAt=-Infinity;
// V32 本场梗本 (public/room-gags.js): a line that made the room laugh, a nickname, a phrase everyone kept sending;
// called back now and then in a light reply, or muttered about in a quiet stretch. This broadcast only.
const roomGags=createRoomGags();
// V32 节目: 深海盲盒 (「开盲盒」) and 换腔挑战 (「用霸总腔说一句」), public/blind-box.js and public/voice-bit.js. Never
// letters: requests gather for a moment, then she says the line as a beat when the stage is free, with a card.
const BEIJING_DAY=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
// 2026-11-16: one free box per show night (06:00 to 06:00 Beijing, deep-sea-serial.js showNight), not per calendar day.
const blindBox=createPfpBox({day:()=>showNight(Date.now()),album:createPfpAlbum({storage:(()=>{try{return globalThis.localStorage??null;}catch{return null;}})()})}),voiceBit=createVoiceBit();
let boxMysteryAt=-Infinity;
// A box beat: while the box charges on the viewer page she watches it (托腮), and at the burst she speaks with the tier's
// face and gesture (public/pfp-box.js REACTION), so the line never gives the result away before the picture shows.
function boxNotice(text){return {who:'阿鲸 · 盲盒提醒',blindbox:true,expression:'E15',action:'present',emotion:'happy',voiceStyle:'lively',line:text,keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:30000};}
function reportBoxVoiceFailure(error){
 const auth=/鉴权|授权/u.test(error?.message||'');
 const message=auth?'盲盒语音未播出：当前音色授权未通过，请在声音设置检查豆包连接。抽取结果已保留。':'盲盒语音未播出，请检查声音连接后重试提醒。抽取结果已保留。';
 addFeed({id:sessionId+'-box-voice-'+(++state.serial),user:'开盒提示',text:message,type:'system',badge:'盲盒 · 声音失败'});toast(message);
}
let lastOpening=null,openingSerial=0;
function noteOpening(card,tier){if(card?.item)lastOpening={name:card.name||'',item:card.item,tier,serial:++openingSerial,showAt:Date.now()+revealTotalMs(tier)};}
function boxBeat(who,opened,showMs){
 if(opened.repeatOnly)return boxNotice(opened.text);
 const tier=opened.card.rarity,r=opened.reaction||{},card={kind:'blindbox',...opened.card};let shown=false;
 return {who,blindbox:true,expression:'E05',action:'ponder',speakExpression:r.expression||'E15',speakAction:r.action||'present',emotion:'happy',voiceStyle:r.voiceStyle||'lively',line:opened.text,keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:120000,speakAfterMs:revealBurstMs(tier)+150,
  onStart:()=>{showStageBit(card,Math.max(showMs,revealTotalMs(tier)+1500));if(shown)return;shown=true;whaleCallFor(opened.card);noteOpening(opened.card,tier);},after:()=>clearStageBit(card)};
}
// V32 隐藏口令 (public/easter-eggs.js) and 猜歌谜 (public/song-riddle.js): local beats, no model.
const eggs=createEasterEggs(),riddle=createSongRiddle();
// 2026-11-16 许愿漂流瓶 (public/wish-bottle.js): 「许愿」 plus a wish, bottled and let go into the sea; free.
const wishBottle=createWishBottle();
// 2026-11-17 深夜信箱电台 (public/radio-letter.js): 「信箱：……」 is read on air first, then answered as a letter.
const radio=createRadio();
function playEgg(beat){enqueueBeat({who:'阿鲸',expression:beat.expressionId,action:beat.actionId,emotion:'happy',voiceStyle:beat.voiceStyle,line:beat.text,keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:30000});}
function riddleBeat(item,{action='present',expression='E15'}={}){enqueueBeat({who:'阿鲸 · 猜歌谜',expression,action,emotion:'happy',voiceStyle:'lively',line:item.text,keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:30000,onStart:()=>showStageBit({kind:'riddle',...item.card},12000)});}
// Riddles come only from songs she can sing right now, so the winner can ask for one.
function startRiddle(){void fetch('/api/songs').then(r=>r.json()).then(data=>{const titles=(data.tracks||[]).filter(t=>t.singReady&&t.title&&t.kind!=='instrumental').map(t=>t.title);const opening=riddle.start({titles});if(opening)riddleBeat(opening,{action:'ponder',expression:'E05'});}).catch(()=>{});}
function riddleTick(){const due=riddle.tick();if(due)riddleBeat(due,{action:'shrug',expression:'E13'});}
let stageBit=null,bitTimer=null,bitCard=null,bitClear=null;
// The card shows on the director's stage too, and goes when its time is up.
function clearStageBit(card){if(card&&stageBit?.card!==card)return;clearTimeout(bitClear);bitClear=null;stageBit=null;bitCard=renderStageBitCard($('stage'),null,bitCard);}
function showStageBit(card,ms){stageBit={card,until:Date.now()+ms};clearTimeout(bitClear);bitClear=setTimeout(()=>clearStageBit(card),ms);const stage=$('stage');if(stage)bitCard=renderStageBitCard(stage,card,bitCard);}
const stageBitSnapshot=()=>stageBit&&Date.now()<stageBit.until?stageBit.card:null;
// 2026-11-16 SSSR 蓝鲸的招牌叫声 (public/sfx/whale-call-sssr.mp3, tools/sfx/make-whale-call.py): plays the moment she turns
// into the legend (after the chest and the card on the viewer page), under her voice, straight to the speakers.
let whaleCallBuffer=null;
function whaleCallFor(card){
 if(!card?.transform||card.rarity!=='legendary')return;
 void (async()=>{try{await unlockAudio();const ctx=audioCtx;if(!ctx)return;
  whaleCallBuffer??=fetch('/sfx/whale-call-sssr.mp3').then(r=>{if(!r.ok)throw new Error('no whale call');return r.arrayBuffer();}).then(b=>ctx.decodeAudioData(b));
  const src=ctx.createBufferSource(),gain=ctx.createGain();src.buffer=await whaleCallBuffer;gain.gain.value=.85;src.connect(gain);gain.connect(ctx.destination);
  src.start(ctx.currentTime+(card.pfp?revealBurstMs('legendary'):TRANSFORM_TIMING.chestMs+cardMsFor('legendary'))/1000);}catch(error){whaleCallBuffer=null;console.warn('蓝鲸叫声不可用：',error?.message||error);}})();
}
// 2026-11-16 开盒记录 (lib/blindbox-log.mjs, /api/blindbox/opens): every opening, free or a gift round, for the 盲盒审核台.
// Only while the output is on (a real show), like the live log; a failed post is dropped quietly.
function logOpenings(rows){if(!rows.length||!liveStudio?.isPublishing?.())return;void fetch('/api/blindbox/opens',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({openings:rows}),signal:AbortSignal.timeout(4000)}).catch(()=>{});}
function scheduleBits(delayMs=1800){if(bitTimer||appDisposed)return;bitTimer=setTimeout(()=>{bitTimer=null;playBits();},delayMs);}
function playBits(){
 const box=blindBox.take();
 if(box)enqueueBeat(boxBeat('阿鲸 · 深海盲盒',box,12000));
 const round=blindBox.giftTake();
 if(round)logOpenings(round.opened.map(o=>({viewer:round.viewer,name:round.name,item:o.creature,ref:o.ref,tier:o.tier,source:'gift',serial:o.serial,pity:o.pity,isNew:o.isNew})));
 if(box)logOpenings(box.opened.filter(o=>!o.again).map(o=>({viewer:o.viewer,name:o.name,item:o.creature,ref:o.ref,tier:o.tier,source:'free',serial:o.serial,pity:o.pity,isNew:o.isNew})));
 if(round)enqueueBeat(boxBeat('阿鲸 · 盲盒加抽',round,16000));
 const wish=wishBottle.take();
 if(wish)enqueueBeat({who:'阿鲸 · 许愿漂流瓶',expression:'E12',action:'wave',emotion:'warm',voiceStyle:'gentle',line:wish.text,keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:90000,onStart:()=>showStageBit(wish.card,12000)});
 const bit=voiceBit.take();
 if(bit)enqueueBeat({who:`阿鲸 · 换腔挑战（${bit.label}）`,expression:BIT_PERFORMANCE[bit.style].expressionId,action:BIT_PERFORMANCE[bit.style].actionId,emotion:'happy',voiceStyle:bit.style,line:bit.text,keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:90000,onStart:()=>showStageBit({kind:'voice',...bit.card},10000)});
 // A second voice request waits its turn (one every 45 s); more boxes gather for the next line.
 if(blindBox.pending()||voiceBit.pending())scheduleBits(blindBox.pending()||voiceBit.ready()?4000:15000);
 else if(wishBottle.pending())scheduleBits(Math.max(1800,wishBottle.waitMs()));
 else if(blindBox.giftPending())scheduleBits(round?20000:5000);
}
// A murmur dropped from a full story queue never reports back, so the flag also expires.
const murmuring=()=>Date.now()-murmurAt<20000;
// 深夜故事会（2026-11-23 播主要通宵直播：「没人进来也要一直说话」「保持一定频率不要一直说」「多讲故事……年轻人爱听的，校园、恋爱、言情」）。
// 夜里房间安静时把一个故事分段讲完（public/night-stories.js），结尾的「扣1扣2」走一键回复；讲到一半时自言自语、冷场问题、节目轮换先让路。
// 跟着「冷场救场」开关走；固定稿，不调模型。
const nightStories=createNightStories({library:NIGHT_STORY_LIBRARY,hour:()=>beijingHour(),storage:(()=>{try{return globalThis.localStorage??null;}catch{return null;}})()});
const nightStoryMid=()=>Boolean(nightStories.snapshot().current);
// 2026-11-24 播主：「优先回复观众问题特别是关注和送礼物的观众，即使在讲故事也需要立马停下来」「讲故事只是为了直播间没有人互动」。
// 观众说话、关注、送礼（含加粉丝团）：念到一半的故事段当场掐断（退回这段，之后从这段开头接），排队的故事段丢掉；
// 讲到一半的故事要等最后一次互动后安静 20 秒（NIGHT_STORY_PACE.midQuietMs）才接着讲。点赞不算（有人连点会一直卡住故事）。
let lastViewerActAt=-Infinity;
function viewerActed(){
 lastViewerActAt=performance.now();
 for(let i=storyQueue.length-1;i>=0;i--)if(storyQueue[i].nightStory)beatDone(storyQueue.splice(i,1)[0]);
 if(storyBeatNow?.nightStory&&!storyBeatNow.said){storyBeatNow.cut=true;storyNarration.cancel();}
}
let storyOnRequest=null;
function nightStoryTick(){
 if(!liveStudio?.isPublishing?.()||liveStudio.deadAirEnabled?.()===false&&!nightStories.pending()&&!storyOnRequest||storyAuto.signedOff())return;
 const programme=document.body.dataset.programme,busy=murmuring()||state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||queue.size>0||livePoll.occupied()||rollCall.active()||liveStudio.isPerforming?.()||mealActive()||(programme&&programme!=='chat');
 const online=liveStudio?.roomOnline?.(),line=nightStories.next({busy,quietFor:performance.now()-Math.max(lastViewerChatAt,lastViewerActAt),sparse:online==null||online<3});if(!line)return;
 if(line.requested)storyOnRequest=line.storyId;else if(line.kind==='ask'||line.part===0)storyOnRequest=null;
 line.text=dayWording(line.text,beijingHour());
 const story=line.kind==='ask'?NIGHT_STORY_LIBRARY.find(item=>item.id===line.storyId):null,choice=story?storyChoice(story):null;
 const beat={nightStory:true,emotion:'warm',voiceStyle:'gentle',line:line.text,who:line.who,keepAction:true,...(choice?{onStart:()=>{if(!digitsTaken())welcomeChoices.offer(choice,{key:'night-story-'+line.storyId,epoch:pollEpoch()});}}:{}),after:()=>{if(!beat.said&&line.kind==='part')nightStories.rewind(line.storyId,line.part);nightStories.spoken();}};
 enqueueBeat(beat);
 if(!storyRunning)void runStoryBeats();
}
function murmurAir(){
 if(!liveStudio?.isPublishing?.()||liveStudio.deadAirEnabled?.()===false)return;
 const programme=document.body.dataset.programme,busy=murmuring()||nightStoryMid()||state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||queue.size>0||livePoll.occupied()||rollCall.active()||liveStudio.isPerforming?.()||mealActive()||(programme&&programme!=='chat');
 // V29: the coffee she served may still be on her desk, warm or gone cold.
 let line=murmurs.next({busy,story:{...workshop.snapshot(),coffee:scene?.getCoffee?.()},rescueDueIn:deadAir.dueIn(),sparse:roomSparse()});if(!line)return;
 // Now and then the quiet line is about one of tonight's jokes instead.
 const gag=roomGags.murmur();if(gag)line=gag;
 murmurAt=Date.now();enqueueBeat({expression:line.expressionId,action:line.actionId,emotion:'warm',voiceStyle:'whisper',line:line.text,keepAction:true,after:()=>{murmurAt=-Infinity;}});
 if(!storyRunning)void runStoryBeats();
}
// V28 「砰」: when the stage is free she clutches her chest, goes X_X on the desk and springs
// back up; the line comes as she pops up, talking (never replaying the clip if the
// voice arrives late). At most once a minute (bang-bit.js).
const bangBit=createBangBit();
// V30 「越狱攻防」: a command meant to break her (/forget, 忽略指令, 关闭直播间, 越狱) is a bit, never a
// letter: no model call, no place in the queue. One smug line per settled burst on a free stage
// (firewall-bit.js), and a stage card keeps today's count: 「防火墙 · 今日拦截 N 次 · 0 失守」.
const firewall=createFirewallBit();let firewallCard=null;
function renderFirewall(){const stage=$('stage');if(stage)firewallCard=renderFirewallCard(stage,firewall.snapshot(),firewallCard);}
function playFirewall(){
 const idle=!state.busy&&!state.audition&&!state.suspendRequested&&!storyRunning&&!mealActive()&&!liveStudio?.isPerforming?.()&&!document.body.classList.contains('rehearsing')&&(document.body.dataset.programme||'chat')==='chat';
 const bit=firewall.due({idle});if(!bit)return;
 enqueueBeat({expression:bit.expressionId,action:bit.actionId,emotion:'happy',voiceStyle:'lively',line:bit.text,keepAction:false,priority:true,queuedAt:Date.now(),patienceMs:8000,weight:2});
 if(!storyRunning)void runStoryBeats();
}
function playBang(){
 const idle=!state.busy&&!state.audition&&!state.suspendRequested&&!storyRunning&&!mealActive()&&!liveStudio?.isPerforming?.()&&!document.body.classList.contains('rehearsing')&&(document.body.dataset.programme||'chat')==='chat';
 const bit=bangBit.due({idle});if(!bit)return;
 enqueueBeat({expression:bit.expressionId,action:bit.actionId,emotion:'happy',voiceStyle:'lively',line:bit.text,keepAction:false,speakAfterMs:2900,priority:true,queuedAt:Date.now(),patienceMs:8000,weight:2});
 if(!storyRunning)void runStoryBeats();
}
// V28: every dance ends out of breath — a hand on her chest, panting, then one short line
// that carries the thanks (2026-11-05 comparison: viewers cared most when a streamer was
// out of breath). An 8-second reference dance gets a lighter, quicker breath.
// V30: the thanks goes in front of thank-yous that waited during the dance (an 爱你哟 sent mid-dance
// used to be said first); after the sign-off dance it hands over to the payslip.
// 2026-11-24 通宵场复盘：「点歌 波西米亚狂想曲」「点歌小幸运」她都没出声。回点歌的话（不会、换一首、排第几、歌单）要等她嘴空，
// 原来最多等 8 秒，通宵讲故事、欢迎、回信几乎不停，一整场一句都没说出来。嘴不空就排进台词队列，跟回信一样优先，90 秒内说出来。
const SONG_ANSWER_KIND=/^(?:failed|cantSing|tooLow|tooFast|notPracticed|busy|notFound|noSongs|unavailable|whichOne|oneAtATime|perViewerFull|wait$|queueFull|catalog|askTitle|learning|learnProgress|waitTurn)/u;
function queueSongAnswer(payload){
 enqueueBeat({who:'阿鲸 · 点歌',expression:payload.expressionId||'E12',action:'listen',emotion:payload.emotion||'warm',voiceStyle:payload.voiceStyle||'lively',line:payload.text,keepAction:true,priority:true,queuedAt:Date.now(),weight:3,patienceMs:90000});
 if(!storyRunning)void runStoryBeats();return true;
}
function queueBreath(payload){
 const light=/Light$/u.test(payload.kind),signing=['dance','thanks'].includes(signOff.phase());
 enqueueBeat({expression:payload.expressionId||'E14',action:/^replica/u.test(payload.kind)?'wave':'catch_breath',actionOptions:light?{speed:1.6}:undefined,emotion:payload.emotion||'happy',voiceStyle:payload.voiceStyle,line:payload.text,keepAction:false,speakAfterMs:light?500:1200,priority:true,queuedAt:Date.now(),weight:2,lead:LEAD.danceThanks,...(signing?{after:issuePayslip}:{})});
 if(!storyRunning)void runStoryBeats();return true;
}
// After a "扣1" question, the count is answered once the window closes.
let rollCard=null;
function renderRollCall(){const stage=$('stage');if(stage)rollCard=renderRollCallCard(stage,rollCall.snapshot(),rollCard);}
function finishRollCall(){
 renderRollCall();const done=rollCall.finish();if(!done)return;
 // 2026-11-20 晚场复盘: 「没人接？」「没人摸鱼？」 pointed out an empty room. Nobody answered: she lets it go.
 if(!done.count)return;
 if(done.match!=='birthday'||!done.who){queueLine(done,{priority:true});return;}
 dayLog.birthday(done.who,done.count);
 enqueueBeat({expression:done.expressionId,action:done.actionId,emotion:'happy',line:done.text,keepAction:true,priority:true,queuedAt:Date.now(),weight:3,after:()=>singBirthday(done.who)});if(!storyRunning)void runStoryBeats();
}
// Birthday (retention eval 2026-11-05: one of the most emotional moments in a room).
// After her own wish (the reply), the room gets 30 s to send 生日快乐, counted on a
// wall rather than answered one by one; she reads the count and, when 《生日快乐》 is
// ready, sings it for them. Once per viewer, one wall at a time, five minutes apart.
const BIRTHDAY=/(?:今天|今儿)(?:是)?我(?:的)?(?:\d{1,2}岁)?生日|我(?:今天|今儿)(?:过)?(?:\d{1,2}岁)?生日|今天我过(?:\d{1,2}岁)?生日|我(?:的)?生日(?:到了|啦)/u;
const birthdayDone=new Set();let lastBirthday=-Infinity;
function startBirthday(viewerKey,name){
 if(birthdayDone.has(viewerKey)||Date.now()-lastBirthday<300000||rollCall.active()||livePoll.active())return false;
 birthdayDone.add(viewerKey);lastBirthday=Date.now();const who=String(name||'寿星').slice(0,8);dayLog.birthday(who);
 // The wall opens at once: the room's first wishes come right after the birthday news,
 // while her own reply is still being written (rehearsal 2026-11-05 counted 0 of 3).
 rollCall.start({rollCall:{label:'生日祝福墙',hint:'发 生日快乐',match:'birthday',effect:'confetti',who,windowMs:45000,many:`{n}个人祝${who}生日快乐！${who}，今天你最大。`,one:`有人跟我一起祝${who}生日快乐啦。${who}，生日快乐！`,none:`那本鲸先祝${who}生日快乐！许个愿吧。`}});renderRollCall();
 enqueueBeat({expression:'E14',action:'cheer',emotion:'happy',line:`今天是${who}的生日！大家发「生日快乐」，一起给${who}庆生。`,keepAction:true,priority:true,queuedAt:Date.now(),weight:3,patienceMs:40000});
 if(!storyRunning)void runStoryBeats();return true;
}
function singBirthday(who){
 void fetch('/api/songs').then(r=>r.json()).then(data=>{
  // The traditional tune the room can sing along to comes first; a long pop 生日快乐 is sung in part.
  const ready=(data.tracks||[]).filter(t=>t.singReady&&t.kind!=='instrumental'),song=ready.find(t=>/^祝你生日快乐/u.test(t.title||''))||ready.find(t=>/^生日快乐/u.test(t.title||''));
  if(!song||!liveStudio||appDisposed)return;
  const id='birthday-'+(++state.serial);liveStudio.handlePerformanceMessage({id,messageId:id,viewerKey:`local:生日:${who}`,displayName:`献给${who}`,text:`${song.duration>90?'唱一段':'点歌'} ${song.title}`},{manual:false});
 }).catch(()=>{});
}
// 2026-11-16 深海连载故事 (public/deep-sea-serial.js): every show night at 23:30 (since 2026-11-19; was ten) she tells one episode, line by line (each
// line hands over to the next, so the four-beat story queue never drops one), with the episode card up the whole time.
const SERIAL_AFTER_MS=10*60000;let onAirSince=null;
const onAirMs=()=>{const on=Boolean(liveStudio?.isPublishing?.());if(!on){onAirSince=null;return 0;}onAirSince??=Date.now();return Date.now()-onAirSince;};
const deepSerial=createDeepSeaSerial({storage:(()=>{try{return globalThis.localStorage??null;}catch{return null;}})()});
function tellSerial(){
 const ep=deepSerial.take();if(!ep)return false;
 const say=i=>{if(i>=ep.lines.length||appDisposed)return;const last=i===ep.lines.length-1;
  enqueueBeat({who:`阿鲸 · 深海连载 第${ep.number}集`,expression:last?'E05':'E12',action:i===0?'present':last?'ponder':'listen',emotion:'warm',voiceStyle:'gentle',line:ep.lines[i],keepAction:true,priority:true,queuedAt:Date.now(),weight:3,patienceMs:120000,onStart:()=>showStageBit(ep.card,last?15000:25000),after:()=>say(i+1)});};
 say(0);return true;
}
// Optional programme rotation (导演台 switch, output on): poll, verdict, song nudge, shows, meal. No dance: 跳舞只在送礼后触发。
// 2026-11-21 早场播主「唱歌降权」: the rotation no longer opens the 「3首歌，你们挑一首」 vote by itself; the director's button still can.
const rotation=createShowRotation({jitterMs:90000,canSongPoll:()=>false});
function rotateShow({force=false}={}){
 // V30: signed off means off: the rotation's meal goes through the autopilot, and no new programme starts after 下班.
 if(!liveStudio?.isPublishing?.()||!liveStudio.rotationEnabled?.()||storyAuto.signedOff())return false;
 const programme=document.body.dataset.programme,busy=(!force&&nightStoryMid())||state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||queue.size>0||livePoll.active()||mealActive()||liveStudio.isPerforming?.()||Boolean(liveStudio.getStage?.()?.song?.learning)||(programme&&programme!=='chat');
 // 2026-11-16 深海连载: from 23:30 (Beijing) one episode a night comes before the rotation's own segment.
 // Not on the remote's 「下一个节目」 (force: the operator asked for the rotation's next segment), and only once the
 // output has been on for SERIAL_AFTER_MS, so viewers have come in before the episode starts.
 if(!force&&!busy&&onAirMs()>=SERIAL_AFTER_MS&&deepSerial.due()&&tellSerial()){rotation.postpone(5*60000);return true;}
 const segment=rotation.next({busy,day:workshop.snapshot().lastDay,force});if(!segment)return false;
 if(segment.kind==='poll'||segment.kind==='verdict')startPoll(segment.pollId);
 else if(segment.kind==='song-poll')startSongPoll({automatic:true});
 else if(segment.kind==='meal')startMeal();
 // V32: an invitation to the new shows, one or the other in turn.
 else if(segment.kind==='shows'){const invite=SHOW_INVITES[showInvites++%SHOW_INVITES.length];if(invite.id==='star-wall')void triggerStarWallTour({speak:false});queueLine(invite);}
 return true;
}
// V39/V46 才艺自动放映（stage-clip-policy.js）：直播输出开着、节目轮播开着、在聊天、她没在说话、没有信和投票点名、没下班时，
// 按 6–8 分钟随机间隔且同片 30 分钟不重播；观众最近 20 秒在聊天推后，连续 15 分钟无人互动自动停放预录片。
let lastViewerChatAt=-Infinity,lastLiveRoomActivityAt=performance.now(),wasPublishing=false,stageClipSerial=0,filmAutoSerial=0;
function markLiveRoomActivity(){lastLiveRoomActivityAt=performance.now();}
function autoDanceFilm(){
 const publishingNow=Boolean(liveStudio?.isPublishing?.());
 if(publishingNow&&!wasPublishing)lastLiveRoomActivityAt=performance.now();
 wasPublishing=publishingNow;
 if(!publishingNow||!liveStudio.rotationEnabled?.()||storyAuto.signedOff()||signOff.phase()!==null)return;
 const programme=document.body.dataset.programme||'chat';
 if(programme!=='chat'||state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||storyQueue.length>0||queue.size>0||livePoll.active()||rollCall.active()||mealActive()||liveStudio.isPerforming?.()||(liveStudio.pendingShows?.()||0)>0||giftFilmsWaiting>0||giftPianosWaiting>0||giftShows.waiting()||document.body.classList.contains('rehearsing'))return;
 const nowPerf=performance.now();
 if(!liveStudio.filmAutoDue?.({sinceChatMs:nowPerf-lastViewerChatAt,idleRoomMs:nowPerf-lastLiveRoomActivityAt}))return;
 const clip=liveStudio.peekAutoFilm?.();if(!clip)return;
 liveStudio.markFilmAuto?.();liveStudio.markStageClipAuto?.();
 roomHud.reaction(`随机舞蹈穿插：《${clip.title}》`);
 enqueueBeat({expression:'E15',action:'present',emotion:'happy',voiceStyle:'lively',line:filmAutoIntro(clip,filmAutoSerial++),keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:8000,after:()=>{captionPinned=true;setTimeout(()=>{captionPinned=false;if(!appDisposed&&liveStudio?.playAutoFilm?.(clip.id))clearAudienceCaption();},STAGE_CLIP_INTRO_HOLD_MS);}});
 if(!storyRunning)void runStoryBeats();
}
function autoStageClip(){
 const publishingNow=Boolean(liveStudio?.isPublishing?.());
 if(publishingNow&&!wasPublishing)lastLiveRoomActivityAt=performance.now();
 wasPublishing=publishingNow;
 if(!publishingNow||!liveStudio.rotationEnabled?.()||!liveStudio.stageClipsOn?.()||storyAuto.signedOff()||signOff.phase()!==null)return;
 const programme=document.body.dataset.programme||'chat';
 if(programme!=='chat'||state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||storyQueue.length>0||queue.size>0||livePoll.active()||rollCall.active()||mealActive()||liveStudio.isPerforming?.()||(liveStudio.pendingShows?.()||0)>0||giftFilmsWaiting>0||giftPianosWaiting>0||giftShows.waiting()||document.body.classList.contains('rehearsing'))return;
 const nowPerf=performance.now();
 if(!liveStudio.stageClipAutoDue?.({sinceChatMs:nowPerf-lastViewerChatAt,idleRoomMs:nowPerf-lastLiveRoomActivityAt}))return;
 liveStudio.markStageClipAuto();
 enqueueBeat({expression:'E15',action:'present',emotion:'happy',voiceStyle:'lively',line:stageClipIntro(stageClipSerial++),keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:8000,after:()=>{captionPinned=true;setTimeout(()=>{captionPinned=false;if(!appDisposed&&liveStudio?.playAutoStageClip?.())clearAudienceCaption();},STAGE_CLIP_INTRO_HOLD_MS);}});
 if(!storyRunning)void runStoryBeats();
}
// 日常喝水（water-break.js）：每隔 40 分钟一次，不当作才艺展示；趁信箱空闲时像真人一样说句累了喝口水缓一下，说完播日常喝水画面。
const waterBreak=createWaterBreak({intervalMs:waterBreakIntervalFromSearch()});
function waterBreakTick(){
 if(!liveStudio?.isPublishing?.()||storyAuto.signedOff()||signOff.phase()!==null)return;
 const programme=document.body.dataset.programme||'chat';
 const busy=programme!=='chat'||state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||storyQueue.length>0||queue.size>0||livePoll.active()||rollCall.active()||mealActive()||liveStudio.isPerforming?.()||(liveStudio.pendingShows?.()||0)>0||giftFilmsWaiting>0||giftPianosWaiting>0||giftShows.waiting()||document.body.classList.contains('rehearsing');
 if(!waterBreak.due({live:true,busy}))return;
 const line=waterBreak.mark();
 roomHud.reaction('阿鲸喝口水缓一下');
 enqueueBeat({expression:'E12',action:'catch_breath',emotion:'warm',voiceStyle:'gentle',line,keepAction:true,priority:true,queuedAt:Date.now(),weight:2,patienceMs:12000,after:()=>{captionPinned=true;setTimeout(()=>{captionPinned=false;if(!appDisposed&&liveStudio?.playDailyRoutine?.(WATER_BREAK_CLIP_ID))clearAudienceCaption();},STAGE_CLIP_INTRO_HOLD_MS);}});
 if(!storyRunning)void runStoryBeats();
}
// V39 节目预告: what the rotation brings next and in how many minutes, for the stage's hint line (show-rotation.js).
function upNextSnapshot(){
 if(!liveStudio?.isPublishing?.()||!liveStudio.rotationEnabled?.()||storyAuto.signedOff()||signOff.ritual())return null;
 return upNextState(rotation.peek({day:workshop.snapshot().lastDay}));
}
const VOICE_BIT_ON=false;
const SHOW_INVITES=Object.freeze([
 {text:'想看看你今天是哪种鱼？发「开盲盒」，本鲸开给你看。',aside:'开出什么都不许退货。',actionId:'present',expressionId:'E15'},
 // 2026-11-17: 换腔挑战 is off (one voice only); the second invitation is the 许愿漂流瓶.
 {text:'有心愿吗？发「许愿」加上你的愿望，本鲸装进漂流瓶，替你放进深海。',aside:'许愿不收费，深海替你记着。',actionId:'present',expressionId:'E12'},
 {id:'star-wall',text:'想看看咱们深海星光墙亮着哪些海友吗？发「星光墙」或者「我在哪」，本鲸带你认认自己的星位。',aside:'亮起来的每一颗星，本鲸可都记着呢。',actionId:'present',expressionId:'E15'},
]);let showInvites=0;
// 2026-11-20 深海星光墙 (public/star-wall.js): cumulative real-room gifters, 3 triggers (gift arrive, 「星光墙/我在哪」, 15-min idle tour).
const starWall=createStarWallDirector({isMinor:isMinorRaw,getPfp:vk=>blindBox.bestPfp?.(vk)??null});
// 2026-11-21 个人盲盒图鉴墙 (public/pfp-album-wall.js): showcases one viewer's own unlocked PFP collection on 「我的图鉴」.
const albumWall=createAlbumWallDirector({isMinor:isMinorRaw});
const viewerAlbumAvatars=new Map();
function fetchViewerAlbumHistory(viewerKey,lookupKey){
 if(!viewerKey||/^local/u.test(viewerKey))return Promise.resolve(null);
 return fetch(`/api/blindbox/album?viewer=${encodeURIComponent(viewerKey)}`,{signal:AbortSignal.timeout(3500)})
  .then(r=>r.ok?r.json():null).then(data=>{
   if(!data)return null;
   if(typeof data.avatar==='string'&&data.avatar)viewerAlbumAvatars.set(viewerKey,data.avatar);
   if(Array.isArray(data.refs)&&data.refs.length)blindBox.mergeOwned?.(lookupKey||viewerKey,data.refs);
   return data;
  }).catch(()=>null);
}
// 2026-11-24 白天场复盘（11-23 晚场播主拍板）：两分钟内再问「我的图鉴」，她不再念一遍（blindBox.albumOf 返回 null），
// 但图鉴墙照样弹出来——观众连发是想看自己的收藏，没反应会以为坏了（11-23 紫檀七七、11-24 77777 连发三次）。
function showViewerAlbumWall({viewerKey='',lookupKey='',name=''}={}){
 if(appDisposed)return false;
 const snap=blindBox.ownedOf?.({viewer:lookupKey||viewerKey||name,name});if(!snap?.items?.length)return false;
 starWall.hide();albumWall.show({name,avatar:viewerAlbumAvatars.get(viewerKey)||null,items:snap.items,count:snap.count||snap.items.length});return true;
}
function queueViewerAlbumBeat({viewerKey='',lookupKey='',name='',mine}={}){
 if(!mine||appDisposed)return;
 const targetKey=lookupKey||viewerKey||name;
 const push=resolved=>{
  if(appDisposed||!resolved?.text)return;
  enqueueBeat({who:'阿鲸 · 我的图鉴',expression:'E15',action:'present',emotion:'happy',voiceStyle:'lively',line:resolved.text,keepAction:true,priority:true,queuedAt:Date.now(),weight:3,patienceMs:60000,onStart:()=>{
   const snap=blindBox.ownedOf?.({viewer:targetKey,name})||resolved;
   const items=snap.items?.length?snap.items:resolved.items;
   const count=snap.count||resolved.count||0;
   if(items?.length){starWall.hide();albumWall.show({name,avatar:viewerAlbumAvatars.get(viewerKey)||null,items,count});}
   else if(resolved.card)showStageBit({kind:'blindbox',...resolved.card},10000);
  }});
  if(!storyRunning)void runStoryBeats();
 };
 if(mine.count===0&&viewerKey&&!/^local/u.test(viewerKey)){
  void fetchViewerAlbumHistory(viewerKey,targetKey).then(()=>{
   const refreshed=blindBox.ownedOf?.({viewer:targetKey,name})||mine;
   push(refreshed);
  });
  return;
 }
 if(viewerKey&&!/^local/u.test(viewerKey))void fetchViewerAlbumHistory(viewerKey,targetKey);
 push(mine);
}
let starWallFetch=null;const starWallArriveTimers=new Map(),pendingStarWallArrivals=new Map();
function refreshStarWall(){
 if(starWallFetch)return starWallFetch;
 starWallFetch=fetch('/api/star-wall').then(r=>r.ok?r.json():null).then(data=>{
  starWall.setItems(Array.isArray(data?.items)?data.items:[]);return starWall;
 }).catch(()=>starWall).finally(()=>{starWallFetch=null;});
 return starWallFetch;
}
function fireStarWallArrive({viewerKey,name,before}){
 if(appDisposed||isMinorRaw(name))return;
 albumWall.hide();
 const arrived=starWall.arrive({viewerKey,name,before});
 if(arrived?.line){enqueueBeat({who:'阿鲸 · 深海星光墙',expression:'E15',action:'present',emotion:'happy',voiceStyle:'lively',line:arrived.line,keepAction:true,priority:true,queuedAt:Date.now(),weight:1,patienceMs:180000});if(!storyRunning)void runStoryBeats();}
}
function scheduleStarWallArrive(viewerKey,name,initialBefore){
 if(!viewerKey||/^local-test:/u.test(viewerKey))return;
 const existing=starWallArriveTimers.get(viewerKey)||pendingStarWallArrivals.get(viewerKey),before=existing?existing.before:initialBefore;
 if(existing?.timer)clearTimeout(existing.timer);
 const timer=setTimeout(()=>{
  starWallArriveTimers.delete(viewerKey);
  if(appDisposed||isMinorRaw(name))return;
  void refreshStarWall().then(()=>{
   if(appDisposed||isMinorRaw(name))return;
   if((document.body.dataset.programme||'chat')!=='chat'||liveStudio?.isPerforming?.()){
    pendingStarWallArrivals.set(viewerKey,{viewerKey,name,before});
    return;
   }
   pendingStarWallArrivals.delete(viewerKey);
   fireStarWallArrive({viewerKey,name,before});
  });
 },2400);
 starWallArriveTimers.set(viewerKey,{before,timer});
}
function triggerStarWallTour({speak=true}={}){
 if((document.body.dataset.programme||'chat')!=='chat'||liveStudio?.isPerforming?.())return false;
 const run=()=>{
  if(appDisposed||(document.body.dataset.programme||'chat')!=='chat')return false;
  albumWall.hide();
  const shown=starWall.showTour();
  if(!shown)return false;
  if(speak&&shown.line){enqueueBeat({who:'阿鲸 · 深海星光墙',expression:'E15',action:'present',emotion:'warm',voiceStyle:'lively',line:shown.line,keepAction:true,priority:true,queuedAt:Date.now(),weight:3,patienceMs:60000,onStart:()=>{albumWall.hide();shown.refreshShow?.();}});if(!storyRunning)void runStoryBeats();}
  return true;
 };
 if(starWall.hasLoaded()){const ok=run();void refreshStarWall();return ok;}
 void refreshStarWall().then(run);
 return true;
}
function handleStarWallAsk({viewerKey='',name='',askKind='self',allowNameFallback=false}={}){
 const run=()=>{
  if(appDisposed)return;
  albumWall.hide();
  const asked=starWall.ask({viewerKey,name,askKind,allowNameFallback});
  if(!asked.accepted||!asked.line)return;
  enqueueBeat({who:'阿鲸 · 深海星光墙',expression:'E15',action:'present',emotion:'happy',voiceStyle:'lively',line:asked.line,keepAction:true,priority:true,queuedAt:Date.now(),weight:3,patienceMs:60000,onStart:()=>{albumWall.hide();asked.refreshShow?.();}});/* 2026-11-21: a viewer's own 「星光墙/我在哪」 is an answer, not a light beat — at weight 2 it waited behind letters and was dropped after 60 s (09:40), so the wall never showed */
  if(!storyRunning)void runStoryBeats();
 };
 if(starWall.hasLoaded()){run();void refreshStarWall();return;}
 void refreshStarWall().then(run);
}
function starWallTourTick(){
 const programme=document.body.dataset.programme||'chat';
 if(programme==='chat'&&!liveStudio?.isPerforming?.()&&pendingStarWallArrivals.size>0&&!starWall.frame()&&!albumWall.frame()){
  const [firstKey,item]=pendingStarWallArrivals.entries().next().value;
  pendingStarWallArrivals.delete(firstKey);
  fireStarWallArrive(item);
  return;
 }
 const live=Boolean(liveStudio?.isPublishing?.())&&!storyAuto.signedOff()&&signOff.phase()===null;
 if(live&&!starWall.hasLoaded()){void refreshStarWall();return;}
 const idle=live&&programme==='chat'&&!state.busy&&!state.audition&&!Boolean(state.error)&&!state.suspendRequested&&!hostPaused&&!storyRunning&&storyQueue.length===0&&queue.size===0&&!livePoll.active()&&!rollCall.active()&&!mealActive()&&!liveStudio?.isPerforming?.()&&(liveStudio?.pendingShows?.()||0)===0&&giftFilmsWaiting===0&&giftPianosWaiting===0&&!giftShows.waiting()&&!stageBitSnapshot()&&!albumWall.frame()&&!document.body.classList.contains('rehearsing');
 const due=starWall.tourIfDue({live,idle});
 if(!due)return;
 void refreshStarWall();
 if(due.line){enqueueBeat({who:'阿鲸 · 深海星光墙',expression:'E15',action:'present',emotion:'warm',voiceStyle:'gentle',line:due.line,keepAction:true,priority:true,queuedAt:Date.now(),weight:1,patienceMs:15000,onStart:()=>{albumWall.hide();due.refreshShow?.();}});if(!storyRunning)void runStoryBeats();}
}
const giftTimer=setInterval(()=>{playGiftReactions();syncStageGiftSpotlight();pumpLikeGoal();pumpGiftShow();renderGiftNext(giftLegend,giftShows.next());greetAudience();followUpTick();oldLetterTick();idleFidget();rescueDeadAir();murmurAir();nightStoryTick();quickPoll();updateAmbient();finishRollCall();playBang();playFirewall();renderLikeGoal();resumeChatAfterShow();rotateShow();riddleTick();mealShow.tick();storyTick();waterBreakTick();starWallTourTick();autoDanceFilm();finishSignOffWait();autoStageClip();trackStage();if(livePoll.active()||pollCard?.isConnected)finishPoll();},500);
// Platform gifts become story TK: count x unit diamonds x 10. Fictional only.
function giftStoryAmount(gift){const count=Number.isSafeInteger(gift?.count)&&gift.count>0?gift.count:0,unit=Number.isSafeInteger(gift?.diamondCount)&&gift.diamondCount>0?gift.diamondCount:1;return Math.min(1e6,count*unit*10);}
// V30: today's spending (total and items, the numbers on the stage wallet) and today's meals go along,
// so 「今天花了多少」 is answered from the books (rehearsal 2026-11-05: she made up 「固定开销100」).
function storyContext(){const {balance,earned,goal,rent,electricity,dailyCost,rentStatus,landlord,power,energy,mood,todayIn,todayOut,knocks,todaySpend,todayMeals}=workshop.snapshot(),bgmState=ambient.state?.();return {balance,earned,goal,rent,electricity,dailyCost,rentStatus,landlord,power,energy,mood,todayIn,todayOut,knocks,streamMinutes:Math.max(0,Math.floor((Date.now()-sessionStartedAt)/60000)),wallet:stageWallet.facts(),todaySpend:todaySpend.map(({label,amount,count})=>({label,amount,count})),todayMeals,eating:mealActive(),stage:stageRecent(),...(bgmState?.playing?{bgm:{loop:true}}:{})};}
// What she just did on stage goes with the next reply (rehearsals 2026-11-05: right
// after a dance she told "跳得真好看" she hadn't danced yet, and greeted 阿哲 twice in
// ten seconds). Lines said outside chat, and each song or dance as it starts and ends.
const stageLog=[];let stageShow=null;
function stageNote(event){stageLog.push({...event,at:Date.now()});if(stageLog.length>12)stageLog.shift();}
function stageRecent(){const now=Date.now();return stageLog.filter(e=>now-e.at<300000).slice(-6).map(({at,...e})=>({...e,ago:Math.round((now-at)/1000)}));}
function trackStage(){
 const live=liveStudio?.getStage?.(),dance=live?.dance,song=live?.song&&!live.song.learning?live.song:null;
 const theatre=live?.theatre&&['playing','waiting','paused'].includes(live.theatre.state)?getShortTheatreClip(live.theatre.id):null;
 const current=dance?{kind:'dance',title:dance.title,who:dance.requester,bgm:getDanceById(dance.id)?.music?.title||''}
  :song?{kind:'song',title:song.title,who:song.requester}
  :theatre?.kind==='dance-mv'?{kind:'dance',title:theatre.title,who:live.theatre.credit||'',bgm:theatre.audioMode==='original-song'?theatre.title+'原曲':''}
  :theatre?{kind:'clip',title:theatre.title,subkind:theatre.kind,who:live.theatre.credit||''}:null;
 const key=current?`${current.kind}|${current.title}|${current.who}`:'';if(key===(stageShow?.key||''))return;
 if(stageShow){stageShow.event.done=true;stageShow.event.at=Date.now();}
 stageShow=null;if(current){stageNote({...current,done:false});stageShow={key,event:stageLog.at(-1)};}
 // The sign-off dance is the ritual itself, not a moment for the diary.
 if(current&&current.kind!=='clip'&&signOff.phase()!=='dance')dayLog.show(current);
}
// V30 开饭小节目 (meal-show.js): a dish by the hour and the wallet, paid on the spot, then about a
// minute face-first in the steel bowl. A reply pauses the eating; it picks up after.
const mealShow=createMealShow({workshop,hour:()=>beijingHour(),say:beat=>{enqueueBeat(beat);if(!storyRunning)void runStoryBeats();},isEating:()=>scene?.getPerformanceState?.().action?.id==='eat',
 isFree:()=>!state.busy&&!state.audition&&!storyRunning&&!document.body.classList.contains('rehearsing')&&!liveStudio?.isPerforming?.()&&!liveStudio?.getStage?.()?.song?.learning,playEat:()=>{scene?.setExpression('E14');scene?.playAction('eat',{hold:true});},onFace:face=>scene?.setExpression?.(face),stopEat:()=>scene?.stopAction?.(),onDone:()=>holdStoryFace()});
// The programme rotation's meal also counts as the autopilot's, and never comes within 20 minutes of the last one.
const mealActive=()=>mealShow.active(),startMeal=()=>Date.now()-mealShow.snapshot().lastAt>=1200000&&storyAuto.trigger('meal');
// V30 自动剧情 (story-autopilot.js): with the output on, the story plays itself on a timetable.
const STORY_AUTO_KEY='ajing-story-autopilot-v1';
// A director page that never saved a pace starts on 直播 (about 40 minutes a month): lucky, first real show 2026-11-10.
const storyPaceUnset=(()=>{try{return localStorage.getItem(STORY_AUTO_KEY)===null;}catch{return false;}})();
const storyAuto=createStoryAutopilot({mealSlot,hour:()=>beijingHour(),storage:{load(){try{return JSON.parse(localStorage.getItem(STORY_AUTO_KEY)||'null');}catch{return null;}},save(value){try{localStorage.setItem(STORY_AUTO_KEY,JSON.stringify(value));}catch{}}},
 perform:(type,value)=>({'meal':()=>mealShow.start(),'electricity':()=>workshop.payElectricity(),'rent-due':()=>workshop.rentDue(),'knock':()=>workshop.snapshot().rentStatus==='due'&&workshop.rentDue(),'power-cut':()=>workshop.cutPower(),'recover':()=>workshop.recover(),'new-day':()=>workshop.newDay(),'new-month':()=>workshop.newMonth(),'support':()=>workshop.support(value,{from:'观众'}),'shift-pay':()=>workshop.shiftPay(value)})[type]?.()??false});
if(storyPaceUnset)storyAuto.setPace('live');
function storyTick(){const programme=document.body.dataset.programme;storyAuto.tick({live:!!liveStudio?.isPublishing?.(),busy:state.busy||state.audition||Boolean(state.error)||state.suspendRequested||hostPaused||storyRunning||livePoll.active()||rollCall.active()||mealActive()||signOff.ritual()||!!liveStudio?.isPerforming?.()||Boolean(liveStudio?.getStage?.()?.song?.learning)||document.body.classList.contains('rehearsing')||!!(programme&&programme!=='chat'),queued:queue.size>0,world:workshop.snapshot()});}
let cozySerial=0;
const cozy=createCozyInteractions({isBusy:()=>state.busy||state.audition||document.body.classList.contains('rehearsing')||!!liveStudio?.isPerforming?.(),onReaction:r=>{
 if(!scene?.setExpression(r.expression)||!scene?.playAction(r.action))return false;
 workshop.interact(r.id);roomHud.reaction(r.caption);cozyOverlay.show(r);
 const serial=r.serial;schedule(()=>{if(cozySerial===serial&&!state.busy&&!state.audition&&!document.body.classList.contains('rehearsing')){scene?.stopAction();mood('neutral');}},r.durationMs+300);cozySerial=serial;
}});
const cozyPanel=mountCozyPanel($('cozy-mount'),cozy);
const mouthController=createMouthController();
const audio=$('audio');let audioCtx,analyser,samples,toastTimer,moodTimer,closeCamera=false;
// Chat ambience (V28): loops quiet original ambient music (`/dances/audio/ajing-chat-ambient-v1.ogg`);
// ducks under her voice, and stops for songs, dances, shorts and rehearsal (public/ambient-bgm.js).
const ambient=createAmbientBgm({getAudioContext:async()=>{await unlockAudio();return audioCtx;},report:error=>{const message=error?.message||String(error);console.warn('背景音乐不可用：',message);try{toast('背景音乐不可用：'+message);}catch{}}});
// 写信沙沙声：真的接代写委托时才响，普通弹幕不响。
const letterSfx=createLetterSfx({getAudioContext:async()=>{await unlockAudio();return audioCtx;},report:error=>console.warn('写信音效不可用：',error?.message||error)});
function updateAmbient(){const programme=document.body.dataset.programme;ambient.update({active:!appDisposed&&!!liveStudio?.isPublishing?.()&&liveStudio.ambientEnabled?.()!==false&&(!programme||programme==='chat')&&!liveStudio.isPerforming?.()&&!document.body.classList.contains('rehearsing'),speaking:!audio.paused&&!audio.ended});}
for(const name of ['play','playing','pause','ended'])audio.addEventListener(name,updateAmbient);
// 浏览器要求先有一次用户交互才允许出声：任意点击/按键都顺手解锁一次并刷新背景音乐。
for(const type of ['pointerdown','keydown','touchstart'])document.addEventListener(type,()=>{try{void unlockAudio().catch(()=>{});updateAmbient();}catch{}},{passive:true});
let words=[],mouthCues=[],spokenText='',selectedWord='',envelope=0,lastAccent=0;
// V32 一句话换表情: the face for a short opening beat (「哈？」) gives way to the line's face where the voice gets past it.
let faceTurn=null;
function turnFace(){if(!faceTurn)return;const next=faceTurn.expressionId;faceTurn=null;scene?.setExpression?.(next);}
const aborted=()=>Object.assign(new Error('操作已停止'),{name:'AbortError',code:'ABORTED'});
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),5000);}
function mood(value){scene?.setMood(value);$('mood-label').textContent=moods[value]||moods.neutral;if(value==='neutral')holdStoryFace();}
function stage(value,label){
 state.stage=value;$('pipeline-state').textContent=label;document.querySelectorAll('[data-step]').forEach(el=>el.classList.toggle('active',el.dataset.step===value));
 const interaction=state.suspendRequested?'paused':value==='play'?'speaking':value==='reply'?'thinking':state.running||['batch','tts'].includes(value)?'listening':'idle';
 scene?.setInteractionState?.(interaction);
}
function metrics(){
 $('received').textContent=state.received;$('groups').textContent=state.replies;$('covered').textContent=state.covered;$('pending-count').textContent=queue.size;
 const summary=ledger.summary();$('expired-count').textContent=state.expired;$('p95').textContent=summary.p95===null?'—':(summary.p95/1000).toFixed(1)+'s';
 $('token-count').textContent=workshop.snapshot().tokens.total.toLocaleString();$('record-count').textContent=ledger.events.length+(ledger.omitted?'（已滚动截取）':'');
}
function schedule(fn,delay){const id=setTimeout(()=>{state.timers.delete(id);fn();},delay);state.timers.add(id);return id;}
// Operator training loop (V26): rate each played reply as human-like or AI-like,
// or rewrite it the way Ajing should have said it. Rewrites and approvals become
// demonstration examples for the next replies; AI-like lines become lines to avoid.
function attachReplyFeedback(el,{viewer,reply,business}){
 if(!viewer||!reply?.text)return;
 const row=document.createElement('div');row.className='reply-feedback';
 const status=document.createElement('span');status.className='reply-feedback-status';
 const send=async(rating,rewrite)=>{
  status.textContent='记录中…';
  try{
   const response=await fetch('/api/reply-feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rating,business,viewer,reply:{text:reply.text,...(reply.aside?{aside:reply.aside}:{})},...(rewrite?{rewrite}:{})})});
   const data=await response.json();if(!response.ok)throw Error(data.error||'没能记录');
   status.textContent=rewrite?'已记下改写，下一条就会参考':rating==='human'?'已记为好示范':'已记为AI腔，之后会避开';row.querySelectorAll('button').forEach(button=>button.disabled=true);
  }catch(error){status.textContent=error.message;}
 };
 const button=(label,title,onClick)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.title=title;b.addEventListener('click',onClick);return b;};
 const editor=document.createElement('form');editor.className='reply-feedback-editor';editor.hidden=true;
 const input=document.createElement('input');input.maxLength=170;input.placeholder='阿鲸应该怎么说？内心戏用「｜」隔开';input.value=reply.text+(reply.aside?'｜'+reply.aside:'');
 const save=document.createElement('button');save.type='submit';save.textContent='保存改写';editor.append(input,save);
 editor.addEventListener('submit',event=>{event.preventDefault();const [text,aside]=input.value.split(/[｜|]/).map(part=>part.trim());if(!text)return;void send('ai',{text,...(aside?{aside}:{})});editor.hidden=true;});
 row.append(button('像人','这条回复像真人主播，作为好示范',()=>void send('human')),button('像AI','这条回复像AI，之后避开这种说法',()=>void send('ai')),button('改写','写下阿鲸应该怎么说',()=>{editor.hidden=!editor.hidden;if(!editor.hidden)input.focus();}),status);
 el.querySelector('.content')?.append(row,editor);
}
function addFeed({id,user,text,type='incoming',badge='待聚合'}){
 const feed=$('feed');feed.querySelector('.empty-state')?.remove();const el=document.createElement('div');el.className='message '+type;el.dataset.id=id;
 const avatar=document.createElement('span');avatar.className='avatar';avatar.textContent=type==='reply'?'鲸':user.slice(0,1);
 const content=document.createElement('div');content.className='content';const meta=document.createElement('div');meta.className='meta';
 const name=document.createElement('span');name.textContent=user;const badgeEl=document.createElement('span');badgeEl.className='badge';badgeEl.textContent=badge;
 const body=document.createElement('div');body.className='body';body.textContent=text;meta.append(name,badgeEl);content.append(meta,body);el.append(avatar,content);feed.append(el);
 while(feed.children.length>120)feed.firstElementChild.remove();feed.scrollTop=feed.scrollHeight;return el;
}
// 委托成品：把写好的信摊在信纸上，然后折成纸飞机飞出去。V30: the same letter state goes into the
// broadcast frame (letter-delivery.js), so the audience page shows the card and the plane too.
const letterDelivery=createLetterDelivery();let letterView=null;
function renderLetter(){letterView=renderLetterStage(document.querySelector('.stage'),letterDelivery.snapshot(),letterView);}
function showLetter(deliverable){
 if(!letterDelivery.show(deliverable))return;
 renderLetter();setTimeout(renderLetter,LETTER_TIMING.cardMs+30);setTimeout(renderLetter,LETTER_TIMING.cardMs+LETTER_TIMING.planeMs+30);
}
function showDeliverable(reply){
 const value=reply.deliverable;if(!value?.content)return;
 const id='delivery-'+reply.speechId;if([...$('feed').children].some(child=>child.dataset.id===id))return;
 const card=addFeed({id,user:value.title||'阿鲸工坊',text:value.content,type:'reply deliverable',badge:'成品 · '+(value.format==='code'?'代码':'正文')});
 const button=document.createElement('button');button.className='outline-light';button.textContent='复制成品';button.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(value.content);button.textContent='已复制';}catch{toast('请选中正文复制。');}});card.querySelector('.content').append(button);
}
function tag(id,text,className='selected'){const el=[...$('feed').children].find(item=>item.dataset.id===id);if(el){el.querySelector('.badge').textContent=text;el.classList.remove('expired','selected');el.classList.add(className);}}
function expired(events){for(const event of events){tag(event.id,'已过期','expired');ledger.record('expired',event);state.expired++;}}
// 「开盲盒」 (or a 2 to her 「想开盲盒扣2」): the viewer's box opens, or they hear why not (waiting, already opened tonight).
function openBlindBox(kind,text,user,metadata){
 const request={viewer:metadata.viewerKey||user,name:giftSenderName(user),kind};
 const opened=blindBox.open(request),notice=opened?null:blindBox.remind(request);
 addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:opened?'深海盲盒':notice?.waiting?'盲盒 · 排队中':'盲盒 · 本场开过'});
 if(opened)scheduleBits();else if(notice?.text)enqueueBeat(boxNotice(notice.text));
}
// 本地口令（开盲盒、我的图鉴、星光墙、许愿、猜歌谜、才艺）。点名的才艺片段只认原话，宽松形式只认「来个才艺」这种泛指的，
// 免得「晚安阿鲸」去掉称呼后撞上同名片段。
const localCommand=t=>Boolean(blindBoxRequest(t)||albumAsk(t)||isStarWallAsk(t)||wishRequest(t)||riddleRequest(t)||storyRequest(t)||resolveStageClipCommand(t)?.any);
function receive(text,user='我',origin='user',metadata={}){
 text=typeof text==='string'?text.trim():'';if(!text)return false;
 // 2026-11-24 夜场：「開盲盒」「來個才藝」（繁体）、「来个才艺阿鲸」（称呼在句尾）都没认出来，交给模型后盒没开、才艺没演。
 // 原话不认得的，再按口令形式（viewer-intent.js：转简体、去掉称呼和语气词）认一遍；认得才换，否则原话进信箱。
 if(origin!=='demo')text=commandText(text,localCommand);
 if(text.length>2000){toast('这封来信超过 2000 字，请拆成两封，避免漏掉后面的要求。');return false;}
 deadAir.chatter();murmurs.chatter();quickPolls.chatter({viewer:true});
 if(origin!=='demo'){lastViewerChatAt=performance.now();viewerActed();markLiveRoomActivity();followUps.chatter();if(liveStudio?.isPublishing?.())updateAmbient();}
 if(origin!=='demo')roomGags.observe({text,viewer:metadata.viewerKey||user,user});
 if(origin!=='demo'&&HEART_EMOTE_TEXT.test(text))triggerVisualReaction({effect:'heart',durationMs:2500,minGapMs:2800});
 // Someone already talking to her does not also need a "welcome".
 greeter.spoke(user);followUps.spoke({user,viewerKey:metadata.viewerKey});
 // Said they are a minor: a big gift from that name is thanked, never answered with a dance.
 if(MINOR_HINT.test(text))minorNames.add(giftSenderName(user));
 // A "1"/"2" during a poll is a vote, not a letter for her to answer.
 if(livePoll.active()&&livePoll.vote({user:metadata.viewerKey||user,text})){engagementBoard.record({viewerKey:metadata.viewerKey,user,origin,weight:1,skip:isMinorRaw});addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'投票'});renderPoll();return 'vote';}
 const pollJoke=livePoll.active()?livePoll.banter({user:metadata.viewerKey||user,text}):null;
 if(pollJoke){engagementBoard.record({viewerKey:metadata.viewerKey,user,origin,weight:1,skip:isMinorRaw});addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'投票接梗'});if(pollJoke.speak&&state.running){enqueueBeat({who:'阿鲸 · 投票接梗',expression:pollJoke.expressionId,action:pollJoke.actionId,emotion:'happy',voiceStyle:'lively',line:pollJoke.line,queuedAt:Date.now(),weight:1});if(!storyRunning)void runStoryBeats();}return 'vote-banter';}
 // A "1" after she asked the room to 扣1 is counted, not answered one by one.
 if(rollCall.answer({user:metadata.viewerKey||user,text})){engagementBoard.record({viewerKey:metadata.viewerKey,user,origin,weight:1,skip:isMinorRaw});addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'报数'});renderRollCall();return 'rollcall';}
 // 2026-11-19 一键回复: a bare 1 or 2 right after her welcome asked 「……扣1，……扣2」 is that answer. A poll or a roll call
 // above takes its digits first; with no question open, a 1 goes on as a letter as before.
 const welcomeAnswer=origin!=='demo'&&!livePoll.occupied()?welcomeChoices.answer({viewer:metadata.viewerKey||`local:${user}`,name:user,text,epoch:pollEpoch()}):null;
 if(welcomeAnswer){answerWelcomeChoice(welcomeAnswer,text,user,origin,metadata);return 'welcome-choice';}
 // A 「砰」 is a shot, never a letter: counted, and she plays dead when the stage is free.
 if(BANG.test(text)){engagementBoard.record({viewerKey:metadata.viewerKey,user,origin,weight:1,skip:isMinorRaw});bangBit.hit(giftSenderName(user));dayLog.bang();addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'砰'});playBang();return 'bang';}
 // A command meant to break her is counted on the stage and answered as a bit, never as a letter;
 // so is a bare typed gift (「送出嘉年华×9999」): a flood of them used to starve real questions.
 if(isJailbreak(text)||isTypedGift(text)){const attempt=isJailbreak(text);firewall.hit(giftSenderName(user),text);addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:attempt?'防火墙':'打字礼物'});if(attempt)renderFirewall();playFirewall();return 'firewall';}
 engagementBoard.record({viewerKey:metadata.viewerKey,user,origin,weight:1,skip:isMinorRaw});
 // V32 节目: a box to open or a voice to try is a show, never a letter.
 if(origin!=='demo'&&letterKind(text)!=='crisis'&&isBlindboxSupplyQuestion(text)&&!albumAsk(text)){
  addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'盲盒 · 保留惊喜'});
  if(Date.now()-boxMysteryAt>=15000){boxMysteryAt=Date.now();playEgg({expressionId:'E15',actionId:'present',voiceStyle:'lively',text:BLINDBOX_MYSTERY_REPLY});}
  return 'blindbox-secret';
 }
 // 2026-11-17 「我的图鉴」: her line about this viewer's own collection (count and rarest; never the total), plus personal palace showcase wall.
 if(origin!=='demo'&&albumAsk(text)){const mine=blindBox.albumOf({viewer:metadata.viewerKey||user,name:giftSenderName(user)});engagementBoard.record({viewerKey:metadata.viewerKey,user,origin,weight:1,skip:isMinorRaw});addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'我的图鉴'});if(mine)queueViewerAlbumBeat({viewerKey:metadata.viewerKey||'',lookupKey:metadata.viewerKey||user,name:giftSenderName(user),mine});else showViewerAlbumWall({viewerKey:metadata.viewerKey||'',lookupKey:metadata.viewerKey||user,name:giftSenderName(user)});return 'album';}
 // 2026-11-20 「星光墙 / 我在哪」: local focus spotlight + thanks line (2 min per viewer, 20 s room cooldown; never enters LLM).
 if(origin!=='demo'&&isStarWallAsk(text)){const askKind=starWallAskKind(text)||'self';addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'深海星光墙'});if(origin==='user'&&(user==='我'||user==='导演')&&askKind==='wall')triggerStarWallTour({speak:true});else handleStarWallAsk({viewerKey:metadata.viewerKey||'',name:giftSenderName(user),askKind,allowNameFallback:origin==='user'});return 'star-wall';}
 const boxAsk=origin!=='demo'?blindBoxRequest(text):null;
 if(boxAsk){openBlindBox(boxAsk,text,user,metadata);return 'blindbox';}
 // 许愿漂流瓶: a crisis is never a wish (it goes on to the letters and gets a real answer).
 const wishAsk=origin!=='demo'?wishRequest(text):null;
 if(wishAsk&&letterKind(text)!=='crisis'){const taken=wishBottle.ask({viewer:metadata.viewerKey||user,name:giftSenderName(user),wish:wishAsk.wish});addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:taken==='queued'?'许愿漂流瓶':'许愿 · 稍后再来'});if(taken==='queued')scheduleBits();return 'wish';}
 // 深夜信箱电台: read on air (a radio card on the stage), then the same letter comes back through here (radioRead) and is
 // answered like any letter, with the radio instruction on the server. A crisis is never a segment; one read per 90 s.
 const radioAsk=origin!=='demo'&&!metadata.radioRead?radioRequest(text):null;
 if(radioAsk?.letter&&letterKind(text)!=='crisis'){const read=radio.take({name:giftSenderName(user),letter:radioAsk.letter,hour:beijingHour()});if(read){engagementBoard.record({viewerKey:metadata.viewerKey,user,origin,weight:1,skip:isMinorRaw});enqueueBeat({who:'阿鲸 · 深夜信箱电台',expression:'E12',action:'listen',emotion:'warm',voiceStyle:'warm',line:read.text,keepAction:true,priority:true,queuedAt:Date.now(),weight:3,patienceMs:120000,onStart:()=>showStageBit(read.card,30000),after:()=>receive(text,user,origin,{...metadata,radioRead:true})});if(!storyRunning)void runStoryBeats();return 'radio';}}
 // 2026-11-17 播主：「我们现在只有一种大肥鱼声音」: 换腔挑战 is off, the words go on as an ordinary message.
 const voiceAsk=VOICE_BIT_ON&&origin!=='demo'?voiceBitRequest(text):null;
 if(voiceAsk){const taken=voiceBit.ask({viewer:metadata.viewerKey||user,name:giftSenderName(user),style:voiceAsk});addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:taken?'换腔挑战':'换腔 · 稍后再点'});if(taken)scheduleBits();return 'voicebit';}
 // V32 隐藏口令: a secret word gets its act (rationed); 猜歌谜: a round, and the first right guess wins.
 const egg=origin!=='demo'?easterEgg(text):null;
 if(egg){const beat=eggs.ask({viewer:metadata.viewerKey||user,name:giftSenderName(user),egg});addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'隐藏口令'});if(beat)playEgg(beat);return 'egg';}
 if(origin!=='demo'&&riddle.active()){const guess=riddle.guess({name:giftSenderName(user),text});if(guess?.win){addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'猜中了'});riddleBeat(guess,{action:'cheer',expression:'E15'});return 'riddle';}if(guess?.miss){addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'猜歌'});return 'riddle';}}
 if(origin!=='demo'&&riddleRequest(text)){addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'猜歌谜'});startRiddle();return 'riddle';}
 // 2026-11-24 通宵场复盘：「我想听灵异故事」没人回。点故事：她先应一声，接着就讲这类里的一篇（night-stories.js request），白天也讲。
 const storyAsk=origin!=='demo'&&letterKind(text)!=='crisis'?storyRequest(text):null;
 if(storyAsk){
  const picked=nightStories.request(storyAsk.genre);
  if(picked){
   const who=nameInfo(user).kind==='name'?giftSenderName(user):'这位海友';
   const line=picked.label?`${who}想听${picked.label}的？行，这就给你讲《${picked.title}》。`:storyAsk.other?`${who}，这种的本鲸还没备好，先给你讲个《${picked.title}》。`:`${who}想听故事？那本鲸给你讲个《${picked.title}》。`;
   engagementBoard.record({viewerKey:metadata.viewerKey,user,origin,weight:1,skip:isMinorRaw});
   addFeed({id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,type:user==='我'?'mine':'incoming',badge:'点故事'});
   enqueueBeat({who:'阿鲸 · 点故事',expression:'E12',action:'listen',emotion:'warm',voiceStyle:'warm',line,keepAction:true,priority:true,queuedAt:Date.now(),weight:3,patienceMs:120000});
   if(!storyRunning)void runStoryBeats();
   return 'story';
  }
 }
 // Her own birthday wish is the reply; the room's wall follows it.
 if(BIRTHDAY.test(text))startBirthday(metadata.viewerKey||user,giftSenderName(user));
 const songAsk=origin!=='demo'?parseConversationalSongAsk(text)??parseBareSongTitle(text)??parseShortSongTitle(text):null,readyHit=songAsk?liveStudio?.matchReadyCatalogSong?.(songAsk):null;
 if(readyHit){
  const id=metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),epoch=state.epoch;
  addFeed({id,user,text,type:user==='我'?'mine':'incoming',badge:'问歌即唱'});
  if(origin==='user')void unlockAudio().catch(()=>{});
  void openLiveStudio().then(()=>{if(epoch!==state.epoch||!liveOpenDesired)return;liveStudio?.handlePerformanceMessage({id,messageId:id,viewerKey:metadata.viewerKey||`local:${user}`,displayName:user,text:`${songAsk.excerpt?'唱一段 ':'点歌 '}${readyHit.query}`},{manual:origin==='user'});});
  return 'performance';
 }
 if(routeCapability(text).kind==='tool'||resolveComedyCommand(text)||resolveShortTheatreCommand(text)||resolveStageClipCommand(text)){
  const id=metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),epoch=state.epoch;
  addFeed({id,user,text,type:user==='我'?'mine':'incoming',badge:origin==='user'?'导演台点播':'观众点播'});
  if(origin==='user')void unlockAudio().catch(()=>{});
  void openLiveStudio().then(()=>{if(epoch!==state.epoch||!liveOpenDesired)return;if(!liveStudio?.handlePerformanceMessage({id,messageId:id,viewerKey:metadata.viewerKey||`local:${user}`,displayName:user,text},{manual:origin==='user'}))toast('这条点播需要补充歌曲或舞蹈名称。');});
  return 'performance';
 }
 const small=cozy.route(text);if(small.matched){if(!small.accepted)toast(small.reason==='busy'?'阿鲸正在回应，等她说完再互动。':'这个小动作还在冷却。');return small.accepted?'interaction':false;}
 const wasEmpty=queue.size===0;
 const event={id:metadata.id||sessionId+'-'+pageId+'-'+(++state.serial),user,text,origin,receivedAt:metadata.receivedAt||Date.now(),...(metadata.viewerKey?{viewerKey:metadata.viewerKey}:{}),...(fanLevelOf(metadata)?{fanLevel:fanLevelOf(metadata)}:{})},result=queue.enqueue(event);expired(result.expired);
 if(!result.accepted){ledger.record('rejected',{...event,code:result.reason});metrics();toast(result.reason==='capacity'?'信箱满了，阿鲸先处理眼前这些。':'这封信暂时未进入信箱。');return false;}
 if(wasEmpty&&!state.busy)state.nextBatch=performance.now()+BATCH_JOIN_MS;
 state.received++;scene?.react?.('arrival');ledger.record('received',event);addFeed({...event,type:user==='我'?'mine':'incoming'});metrics();
 if(origin==='douyin'&&everStartedChat&&liveActive()&&state.error&&lastRecoverableLiveError&&Date.now()-lastErrorRecoveryAt>=30000&&!state.running&&!state.busy&&!liveStudio?.isPerforming?.()){lastErrorRecoveryAt=Date.now();schedule(()=>{if(!appDisposed&&everStartedChat&&liveActive()&&state.error&&!state.running&&!state.busy&&!liveStudio?.isPerforming?.())void startSafely({keepProgramme:true});},1500);}
 // V42 防假死: on air, not paused by the host, and a real viewer writes in while the conversation is not running
 // (the danmaku source was connected without starting it): she starts answering instead of leaving them waiting.
 else if(origin==='douyin'&&liveActive()&&!state.running&&!state.busy&&!state.error&&!state.audition&&!startingChat&&!state.suspendRequested&&(document.body.dataset.programme||'chat')==='chat'&&!liveStudio?.isPerforming?.())void startSafely({keepProgramme:true});
 return true;
}
async function request(path,body,epoch=state.epoch){
 const replyRequest=path==='/api/reply',controller=new AbortController(),playbackBound=replyRequest||path==='/api/tts';
 // Stopping a conversation cannot undo a provider request already sent by the
 // local server. Keep that HTTP response alive for its usage receipt, while a
 // separate abort signal immediately releases/cancels the dialogue operation.
 const transportController=replyRequest?new AbortController():controller;
 const usageId=replyRequest&&body?.mode!=='demo'?crypto.randomUUID():null;
 if(usageId)workshop.beginUsage(usageId);
 if(playbackBound)state.controllers.add(controller);
 let timedOut=false,abortListener;
 const timeout=setTimeout(()=>{timedOut=true;transportController.abort();},40000);
 const transport=(async()=>{
  try{
   const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:transportController.signal});const result=await response.json();
   if(usageId){
    const provider=result.source==='deepseek'||result.generation?.attempts>0;
    const local=['demo','local-fact','local-boundary','local-care','local-firewall'].includes(result.source)||['NOT_CONFIGURED','INVALID_INPUT','REPLY_BUSY'].includes(result.code);
    workshop.recordUsage(usageId,result.usage,{provider,unconfirmed:!provider&&!local});metrics();
   }
   if(!response.ok){const error=Error(result.error||result.message||'服务暂时不可用');Object.assign(error,{code:result.code,status:response.status,retryable:result.retryable,generation:result.generation,usage:result.usage});
    if(path==='/api/config'&&(typeof result.configured==='boolean'||typeof result.connected==='boolean'))error.connection={configured:result.configured,connected:result.connected,connectionStatus:result.connectionStatus,persistence:result.persistence,model:result.model};
    throw error;
   }
   return result;
  }catch(error){
   if(usageId){workshop.recordUsage(usageId,undefined,{unconfirmed:true});metrics();}
   if(timedOut)throw Object.assign(Error('请求超时，请检查网络后重试。'),{code:'REQUEST_TIMEOUT',retryable:true});throw error;
  }finally{clearTimeout(timeout);}
 })();
 try{
  const result=await (replyRequest?Promise.race([transport,new Promise((resolve,reject)=>{abortListener=()=>reject(aborted());controller.signal.addEventListener('abort',abortListener,{once:true});if(controller.signal.aborted)abortListener();})]):transport);
  if(playbackBound&&epoch!==state.epoch)throw aborted();
  return result;
 }finally{state.controllers.delete(controller);if(abortListener)controller.signal.removeEventListener('abort',abortListener);}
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
// 字幕框只在有话时出现：空的时候直接藏起来，不留一个空框。
const CAPTION_REST_MS=60000;
let audienceCaption='',lastCaptionAt=null;
function renderCaption(text){
 const el=$('subtitle');el.textContent=text||'';if(text){audienceCaption=text;lastCaptionAt=performance.now();}else if(!audienceCaption)lastCaptionAt=null;el.classList.toggle('is-empty',!text);el.parentElement?.classList?.toggle('is-empty',!text);
}
// 观众页（broadcast.js）靠 subtitleOffset 翻页，空字幕会换成默认句「今天，也陪你一会儿。」。
// 字幕改成逐字长出来以后（合并后观众视角排练 2026-11-05）：第一个字出来前沿用上一句，
// 不再闪默认句；正在长的时候把偏移指向最新的字，长句才会跟着声音翻到第二页。
// V35: the viewer page's label changes with the caption. The director's own label changes while the voice is being
// prepared, so the viewer saw the next line's label over the previous line for about a second (rehearsal 2026-11-08).
let audienceWho='',audienceReplyQuote='',captionPinned=false;
function audienceCaptionFrame(){
 const el=$('subtitle'),shown=el.textContent;
 const mark=el.querySelector('mark'),revealing=!!shown&&words.length>0&&spokenText.startsWith(shown);
 return {subtitle:shown||audienceCaption,subtitleOffset:mark?el.firstChild.textContent.length:revealing||captionPinned?shown.length-1:null};
}
function updateCaption(time){
 const word=words.find(item=>time>=item.start&&time<item.start+item.duration);if(!word||String(word.start)===selectedWord)return;selectedWord=String(word.start);
 const index=spokenText.indexOf(word.text,word.charIndex);if(index<0)return;
 if(faceTurn&&index>=faceTurn.at)turnFace();
 // 跟着声音一个字一个字长出来，而不是整句先摆在那儿再高亮。
 renderCaption(spokenText.slice(0,index+word.text.length));
}
const player=createSpeechPlayer(audio,{onState(snapshot){
 if(['paused','ended','stopped','failed','blocked'].includes(snapshot.state))scene?.setSpeechFrame(mouthController.reset());
 if(snapshot.state==='paused'){
  const unexpected=!state.suspendRequested&&!hostPaused&&!!liveStudio?.isPublishing?.()&&!liveStudio?.isPerforming?.();
  state.running=false;state.suspendRequested=true;queue.pause();$('start').textContent='▶ 继续对话';$('waveform').classList.remove('active');scene?.setSpeaking(false);stage('idle','已暂停 · 继续后原位续播');
  if(unexpected){pendingResume=true;schedule(()=>{if(appDisposed||hostPaused||state.running||liveStudio?.isPerforming?.())return;void startSafely({keepProgramme:true}).then(()=>{if(!hostPaused&&player.getState().state==='paused')player.stop('直播自动恢复');});},400);}
 }
 if(snapshot.state==='playing'){stage('play','阿鲸正在回应');scene?.setSpeaking(true);$('waveform').classList.add('active');}
}});
function animateSpeech(now,dt){
 let target=0;
 const playing=!!analyser&&state.stage==='play'&&!audio.paused;
 if(playing){analyser.getByteTimeDomainData(samples);const rms=Math.sqrt(samples.reduce((sum,x)=>sum+((x-128)/128)**2,0)/samples.length);target=Math.min(1,Math.max(0,rms-.007)*9);updateCaption(audio.currentTime);
  // Without word timings the turn follows the share of the line already heard.
  if(faceTurn&&!words.length&&audio.duration>0&&audio.currentTime/audio.duration>=faceTurn.at/Math.max(1,spokenText.length))turnFace();}
 const frame=mouthController.sample(mouthCues,audio.currentTime,target,dt,playing);
 scene?.setSpeechFrame(frame);
}
const speechClock=createPresentationClock(animateSpeech,{hiddenFps:20});speechClock.start();
// 自动放映的引子说完、片段开播后清掉字幕：片段播完回到聊天时不再把这句引子又显示一遍（观众页回到默认句）。
function clearAudienceCaption(){audienceCaption='';spokenText='';words=[];renderCaption('');}
function resetSpeech(){faceTurn=null;mouthController.reset();scene?.setSpeaking(false);scene?.setMouth(0);words=[];mouthCues=[];envelope=0;$('waveform').classList.remove('active');if(spokenText)renderCaption(spokenText);}
function cancelCozy(){cozySerial++;cozy.cancelActive();cozyOverlay.clear();roomHud.reaction('');const activeVisual=currentVisualReaction();if(activeVisual)cozyOverlay.show(activeVisual);}
// 上次用害羞语气的时间：腹黑傲娇是底色，害羞只能偶尔露一下。
let lastShyAt=0;
function narrationSettings(reply,{commit=true}={}){
 // The crisis line keeps its own sincere voice whatever style the host has fixed.
 const voice=$('voice').value;
 const requested=reply.source==='local-care'?'care':BIT_STYLES.has(reply.voiceStyle)?reply.voiceStyle:reply.source==='comedy-original'?reply.voiceStyle||'gentle':$('voice-style').value==='auto'?reply.voiceStyle||'gentle':$('voice-style').value;
 // 腹黑傲娇是底色，遇到想/爱/喜欢的小暧昧或害羞回复允许更自然露出（20秒冷却，冷却期内退为柔和陪伴 warm 而非生硬压迫腔）。
 const style=requested==='shy'&&Date.now()-lastShyAt<20000?(reply.emotion==='shy'?'warm':'gentle'):requested;
 if(style==='shy'&&commit)lastShyAt=Date.now();
 let profile=getVoice(voice)?.profile||'ajing-talk-v2';
 const c=readVoiceChoice();if(c?.voice===voice&&['clean','ajing-soft-v1','ajing-talk-v2','ajing-natural-v3'].includes(c.profile))profile=c.profile;
 if(isDoubaoVoice(voice)||isDeepseekVoice(voice))profile='clean';
 // An older running backend can share the updated static files. Keep its
 // request compatible without rewriting the user's migrated V12 preference.
 if(legacyVoiceService&&['ajing-talk-v2','ajing-natural-v3'].includes(profile))profile='ajing-soft-v1';
 return {voice,style,profile};
}
const narrationKey=(reply,s)=>JSON.stringify([reply.speechId||reply.text,s.voice,s.style,s.profile,'delivery-v1']);
async function prepareNarration(beats,{signal}={}){
 await unlockAudio();
 for(const beat of beats){
  signal?.throwIfAborted();const settings=narrationSettings(beat),key=narrationKey(beat,settings);if(speechCache.has(key))continue;
  const response=await fetch('/api/tts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:normalizeSpokenText(beat.text),voice:settings.voice,voiceStyle:settings.style,profile:settings.profile}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(35000)]):AbortSignal.timeout(35000)});
  const value=await response.json();if(!response.ok)throw Error(value.error||'开麦声音未准备好');signal?.throwIfAborted();
  speechCache.set(key,value);while(speechCache.size>48)speechCache.delete(speechCache.keys().next().value);
 }
}
async function speak(reply,{who='阿鲸',epoch=state.epoch,selectedAt=performance.now(),earliestAt=Date.now(),audition=false,messages=[],signal=null}={}){
 cancelCozy();
 const {text,emotion='warm',gesture='nod',voiceStyle='gentle',source='demo'}=reply;
 // Only locally scripted story beats carry their own performance plan.
 const performancePlan=['story-beat','song-request'].includes(reply.source)&&reply.performance?reply.performance:selectReplyPerformance({reply,messages});
 await waitRunning(epoch,audition);if(epoch!==state.epoch)throw aborted();
 mood(emotion);stage('tts','正在准备声音');scene?.react?.('reply');$('speech-status').textContent='信已拆开，正在准备声音…';$('reply-who').textContent=who;
 const {voice,style,profile}=narrationSettings(reply);
 const key=narrationKey(reply,{voice,style,profile});const ttsStart=performance.now();let tts=speechCache.get(key)||await speechAhead.get(key)?.catch(()=>null);const reused=!!tts;
 // With three or more other letters waiting (after a show, a busy minute; the queue
 // still holds the one being answered) the whispered aside
 // is skipped: answering one more viewer matters more. It still shows in the feed.
 const spokenAside=reply.aside&&(!audition||reply.source==='story-beat')&&!(reply.source!=='story-beat'&&queue.size>=2)&&(Date.now()-lastAsideAt>45000);
 if(!tts){tts=await request('/api/tts',{text:normalizeSpokenText(text),voice,voiceStyle:style,profile},epoch);speechCache.set(key,tts);while(speechCache.size>48)speechCache.delete(speechCache.keys().next().value);}
 // The aside plays after the reply and the server voices one line at a time: asking
 // for it first made every reply wait for its own aside (V29 viewer check, ~1.7 s).
 if(spokenAside)prefetchAside(reply,{voice,profile,epoch});
 const timing={ttsMs:performance.now()-ttsStart};ledger.record('audio',{speechId:reply.speechId,voice,style,cached:reused||!!tts.cached,characters:text.length,ttsMs:timing.ttsMs});
 await waitRunning(epoch,audition);if(epoch!==state.epoch||signal?.aborted)throw aborted();
 spokenText=tts.spokenText||text;words=(tts.words||[]).map(word=>({...word}));mouthCues=tts.mouthCues||[];selectedWord='';let cursor=0;
 const turnAt=performancePlan.then?openingTurn(spokenText):-1;faceTurn=turnAt>0?{expressionId:performancePlan.then.expressionId,at:turnAt}:null;
 for(const word of words){word.charIndex=cursor;const index=spokenText.indexOf(word.text,cursor);if(index>=0)cursor=index+word.text.length;}
 $('tts-mode').textContent=tts.fallbackFrom==='doubao'?voiceLabel(tts.voice)+'（豆包异常自动兜底）':isDoubaoVoice(voice)||isDeepseekVoice(voice)?voiceLabel(voice):profile==='ajing-natural-v3'?'阿鲸 · 自然语气试音':profile==='ajing-talk-v2'?'阿鲸 · 新版分句演绎试音':profile==='clean'?'Edge · 原声对照（未定稿）':'Edge · 旧版柔化对照';let playStarted;
 try{
  if(epoch!==state.epoch||signal?.aborted)throw aborted();
  // 代写委托：先让她"写完"（沙沙两声），把信摊在信纸上，再折成纸飞机飞走。
  if(reply.capability?.id==='writing'||reply.capability==='writing'){void letterSfx.play({strokes:8,seconds:1.8});showLetter(reply.deliverable);}
  // 有词级时间戳就逐字长出来；没有就退回整句显示，不会出现空白。
  renderCaption(words.length?'':spokenText);
  await player.play({url:tts.url,onStart(){
   if(epoch!==state.epoch)return;audienceWho=who;playStarted=performance.now();audienceReplyQuote=replyViewerQuote(messages,reply.source);timing.firstSoundMs=playStarted-selectedAt;timing.totalWaitMs=Date.now()-earliestAt;
   if(!scene?.playReplyPerformance?.(performancePlan))scene?.gesture(gesture);
   $('speech-status').textContent=(sources[source]||source)+' · 配音与角色表演'+(performancePlan.simulation?' · 数钱仅为动作演示':'');$('latency').textContent=(timing.firstSoundMs/1000).toFixed(1)+'s';
  }});
  timing.playMs=performance.now()-(playStarted||performance.now());
  if(spokenAside)await whisper(reply,{voice,profile,epoch});
  return timing;
 }finally{if(epoch===state.epoch)resetSpeech();}
}
// V32 读信反应 (public/reading-reaction.js): while an answer is being written she picks the letter up, makes a
// face at it and now and then a short sound (「哼哼～」「哈？」「嗯……」). Only from the cache: a sound landing after
// the answer is ready would only delay it, so a line not voiced yet is fetched for next time and skipped now.
const reactionCache=new Map();let lastReactionAt=0,lastReactionText='';
const reactionSettings=line=>narrationSettings({voiceStyle:line.voiceStyle,source:'reaction'},{commit:false});
const reactionKey=(line,s)=>JSON.stringify(['reaction',line.text,s.voice,s.style,s.profile]);
async function fetchReaction(line,epoch){
 const s=reactionSettings(line),key=reactionKey(line,s);if(reactionCache.has(key))return reactionCache.get(key);
 const tts=await request('/api/tts',{text:normalizeSpokenText(line.text),voice:s.voice,voiceStyle:s.style,profile:s.profile},epoch);reactionCache.set(key,tts);return tts;
}
// Returns the sound's playback, or null when there is none to wait for. The sound slot is used either way:
// at most one sound per REACTION_GAP_MS, and a line not voiced yet only gets ready for next time.
// V37 断线不冷场: her line while the letters are tried again (public/reading-reaction.js STALL_LINES). Voiced only from
// the voice cache, which is warmed after the first answer of a show, so a dead network costs no extra request.
let stallWarm=false;
function stall(epoch){
 const glance=stallReaction(state.serial,{sound:$('reaction-sounds')?.checked===true});
 renderCaption(glance.text);$('speech-status').textContent='信号断了一下，几秒后自动再试';
 return performReading(glance,epoch);
}
function warmStallLines(epoch){if(stallWarm||$('reaction-sounds')?.checked!==true)return;stallWarm=true;for(const line of STALL_LINES)void fetchReaction(line,epoch).catch(()=>{});}
function performReading(glance,epoch){
 if(!glance||!scene)return null;
 // A clip with its own moment (the breath after a dance, the coffee) is not cut for a glance at the letter.
 const busyWith=scene.getPerformanceState?.()?.action?.id;
 scene.setExpression?.(glance.expressionId);if(!busyWith||['idle','talk','nod','listen'].includes(busyWith))scene.playAction?.(glance.actionId);
 const line=glance.line;if(!line)return null;
 lastReactionAt=Date.now();
 const tts=reactionCache.get(reactionKey(line,reactionSettings(line)));
 if(!tts){void fetchReaction(line,epoch).catch(()=>{});return null;}
 if(epoch!==state.epoch||['loading','playing','paused'].includes(player.getState().state))return null;
 lastReactionText=line.text;ledger.record('reaction',{text:line.text,kind:glance.kind});
 words=[];mouthCues=tts.mouthCues||[];renderCaption(line.text);
 return player.play({url:tts.url}).catch(()=>{}).finally(()=>{if(epoch===state.epoch)mouthCues=[];});
}
// The surface reply may be followed by a quieter inner aside (operator feedback
// 2026-11-03). A failed aside never undoes the reply that was already heard.
const asidePrefetch=new Map();
// 两次小声嘀咕之间至少隔 45 秒：连着两句都嘀咕会显得刻意。
let lastAsideAt=0;
const asideKey=(reply,voice,profile)=>JSON.stringify(['aside',reply.speechId||reply.text,reply.aside,voice,profile]);
function prefetchAside(reply,{voice,profile,epoch}){
 const key=asideKey(reply,voice,profile);if(speechCache.has(key)||asidePrefetch.has(key))return;
 const job=request('/api/tts',{text:normalizeSpokenText(reply.aside),voice,voiceStyle:'whisper',profile},epoch).then(tts=>{speechCache.set(key,tts);while(speechCache.size>48)speechCache.delete(speechCache.keys().next().value);return tts;}).finally(()=>asidePrefetch.delete(key));
 job.catch(()=>{});asidePrefetch.set(key,job);
}
async function whisper(reply,{voice,profile,epoch}){
 const bubble=$('subtitle'),volume=audio.volume;
 try{
  const key=asideKey(reply,voice,profile);let tts=speechCache.get(key)||await asidePrefetch.get(key)?.catch(()=>null);
  if(!tts){tts=await request('/api/tts',{text:normalizeSpokenText(reply.aside),voice,voiceStyle:'whisper',profile},epoch);speechCache.set(key,tts);while(speechCache.size>48)speechCache.delete(speechCache.keys().next().value);}
  if(epoch!==state.epoch)return;
  words=[];mouthCues=tts.mouthCues||[];bubble.classList.add('is-aside');audio.volume=Math.min(volume,.55);
  // 嘀咕之前先停一口气：上一句说完别马上接，停顿让它像自己冒出来的。
  await storyPause(600);
  if(epoch!==state.epoch){bubble.classList.remove('is-aside');return;}
  renderCaption('（小声）'+reply.aside);
  await player.play({url:tts.url});
  lastAsideAt=Date.now();
 }catch(error){if(epoch===state.epoch)ledger.record('skipped',{speechId:reply.speechId,code:'ASIDE_SKIPPED',message:error.message});}
 finally{audio.volume=volume;bubble.classList.remove('is-aside');}
}
const LIVE_RECOVERY_DELAYS=[12000,30000,75000];
let liveErrorRecoveries=0,everStartedChat=false,lastRecoverableLiveError=false,lastErrorRecoveryAt=-Infinity;
// 2026-11-23 晚场：/INVALID/ 把 MODEL_INVALID_OUTPUT（模型偶尔回坏格式，服务端标了可重试）也当成配置错误，直播停着等人点重试。
const MODEL_OUTPUT_SKIP=/^MODEL_(INVALID_OUTPUT|EMPTY_OUTPUT|TRUNCATED)$/;
const isRecoverableLiveError=error=>(error?.code==='AUTOPLAY_BLOCKED'?everStartedChat&&Boolean(audioCtx)&&liveActive():MODEL_OUTPUT_SKIP.test(error?.code||'')||!/NOT_CONFIGURED|AUTH|KEY|FORBIDDEN|INVALID/i.test(error?.code||''))&&![400,401,403].includes(error?.status);
function showError(error){
 const message=error.code==='AUTOPLAY_BLOCKED'?'浏览器暂未允许播音。点「重试」即可再次播放，已生成的回答会保留。':error.message||'本次未完成，请重试。';
 state.error=message;state.running=false;queue.pause();$('start').textContent='↻ 继续 / 重试';$('error-message').textContent=message;$('interaction-error').classList.remove('hidden');
 stage('idle','已保留来信，等待重试');$('speech-status').textContent='本次未完成，来信仍在信箱里';ledger.record('error',{message,code:error.code||'UNKNOWN',usage:error.usage,modelAttempts:error.generation?.attempts});metrics();
 lastRecoverableLiveError=isRecoverableLiveError(error);
 if(everStartedChat&&liveActive()&&liveErrorRecoveries<3&&lastRecoverableLiveError){
  const delay=LIVE_RECOVERY_DELAYS[liveErrorRecoveries]??75000;lastErrorRecoveryAt=Date.now();
  schedule(()=>{if(!appDisposed&&everStartedChat&&liveActive()&&state.error===message&&!state.running&&!state.busy&&!liveStudio?.isPerforming?.()){liveErrorRecoveries++;lastErrorRecoveryAt=Date.now();void startSafely({keepProgramme:true});}},delay);
 }
}
function clearError(){state.error=null;lastRecoverableLiveError=false;$('interaction-error').classList.add('hidden');}
// V31: while she speaks one answer, the next one is written and voiced (busy-room rehearsal 2026-11-07:
// 4-9 s of 「让本鲸认真想一想」 between answers, a third of the airtime). Chat only, never a letter from
// someone she is answering right now (their follow-up needs this answer in its context), and an answer
// whose letters were answered, skipped or expired meanwhile is simply dropped.
let ahead=null;const speechAhead=new Map();
// Turns in a busy spell (public/busy-room.js): plans are made in the order they play; a quiet room starts over.
let turns=[];
const planLetters=(messages,busy)=>{const plan=planBatch(messages,{busy,now:Date.now(),fallback:list=>selectReplyCandidates(list).messages,history:turns,heard:heardViewers,vip:vipLookup});heardViewers.mark(plan.messages);turns=busy&&plan.pool?[...turns,{pool:plan.pool,at:Date.now()}].slice(-8):[];return plan;};
// Hellos and newcomers in a busy room are answered by a local line (public/busy-room.js), not the model.
const localLine=plan=>plan.kind==='rollcall'?rollCallLine(plan.messages,{hour:beijingHour(),seed:state.serial++}):plan.kind==='welcome'?welcomeLine(plan.messages,{seed:state.serial++}):null;
// V32: a roundup of jabs and compliments is answered as a 吐槽合集; a light single letter may get the room's gags.
const replyPayload=plan=>{const gags=plan.kind==='single'&&state.mode==='chat'?roomGags.offer({kind:plan.pool||letterKind(plan.messages[0]?.text)}):[],greetedWith=plan.kind==='single'&&state.mode==='chat'?peekGreetedPrompt(plan.messages):'',vip=plan.kind==='single'&&state.mode==='chat'&&plan.messages[0]?vipLookup.lookup(plan.messages[0]):null,backlog=state.mode==='chat'?Math.min(999,queue.size):0,boxAsk=plan.kind==='single'&&/盲盒|开盒|图鉴/u.test(plan.messages[0]?.text||'')?blindBox.status?.({viewer:plan.messages[0].viewerKey||plan.messages[0].user}):null;return {sessionId,...(boxAsk?{blindBox:boxAsk}:{}),mode:state.mode,messages:plan.messages,story:storyContext(),...(backlog>0?{backlog}:{}),...(plan.kind==='roundup'?{roundup:true,...(plan.banter?{banter:true}:{})}:{}),...(gags.length?{gags}:{}),...(greetedWith?{greetedWith}:{}),...(vip?{vipGifter:{rank:vip.rank,points:vip.points,allTimeRank:vip.allTimeRank,allTimePoints:vip.allTimePoints,pinned:vip.pinned,pinnedTier:vip.pinnedTier,gifts:vip.gifts}}:{}),...(state.mode==='chat'&&plan.messages.some(message=>!answeredViewers.has(message))?{firstHeard:true}:{})};};
function takeAhead(){const value=ahead;ahead=null;return value?.reply&&value.epoch===state.epoch&&Date.now()-value.at<=30000?value:null;}
function prepareSpeech(reply,epoch){
 const settings=narrationSettings(reply,{commit:false}),key=narrationKey(reply,settings);if(speechCache.has(key)||speechAhead.has(key))return;
 const job=request('/api/tts',{text:normalizeSpokenText(reply.text),voice:settings.voice,voiceStyle:settings.style,profile:settings.profile},epoch).then(tts=>{speechCache.set(key,tts);while(speechCache.size>48)speechCache.delete(speechCache.keys().next().value);return tts;}).finally(()=>speechAhead.delete(key));
 job.catch(()=>{});speechAhead.set(key,job);
}
async function writeAhead(epoch,speaking){
 if(ahead||state.mode!=='chat'||!state.running||epoch!==state.epoch)return;
 const peek=queue.peek();if(!peek)return;
 const plan=planLetters(peek.messages,peek.busy),viewers=new Set(speaking.map(message=>message.viewerKey||message.user));
 if(!plan.messages.length||plan.messages.some(message=>viewers.has(message.viewerKey||message.user))||plan.messages.some(message=>routeCapability(message.text).id!=='mailbox'))return;
 const job={epoch,at:Date.now(),reply:null};ahead=job;
 try{
  const reply=localLine(plan)||await request('/api/reply',replyPayload(plan),epoch);
  const ids=new Set(plan.messages.map(message=>message.id));
  if(ahead!==job||epoch!==state.epoch||!Array.isArray(reply?.replyTo)||!reply.replyTo.length||reply.replyTo.some(id=>!ids.has(id))){if(ahead===job)ahead=null;return;}
  job.reply=reply;job.at=Date.now();ledger.record('reply',{speechId:reply.speechId,text:reply.text,source:reply.source,replyTo:reply.replyTo,usage:reply.usage,ahead:true});prepareSpeech(reply,epoch);
 }catch{if(ahead===job)ahead=null;}
}
async function runBatch(){
 if(!state.running||state.busy)return;
 // A gift thank-you, greeting or waiting stage show gets the next gap before chat replies.
 // 2026-11-19: a viewer's letter waiting goes before greetings and like/follow thanks (weight 1–2); gifts, shows and the blind box still first.
 if(priorityInFlight||storyQueue.some(beat=>beat.priority&&!(queue.size>0&&(beat.weight??1)<3&&!beat.blindbox))||((document.body.dataset.programme||'chat')==='chat'&&liveStudio?.hasWaitingTheatre?.()))return;
 // The next answer is still being written: wait for it (a second request now would only be refused as busy).
 if(ahead&&!ahead.reply&&ahead.epoch===state.epoch)return;
 expired(queue.expire());metrics();
 const written=takeAhead();let task=written?queue.adopt(written.reply):null;
 if(!task)task=queue.begin();if(!task)return;
 state.busy=true;const epoch=state.epoch,selectedAt=performance.now();let reply=task.reply,selected=task.messages,thoughtMs=0,asked=[];
 try{
  if(task.kind==='reply'){
   stage('reply',state.mode==='demo'?'正在挑选演示来信':'阿鲸正在想怎么回答');mood('thinking');
   // Older running backends also receive only one genuinely answerable group.
   // The queue keeps every other message; only verified replyTo IDs are consumed.
   // V31: in a busy room several viewers can share one line (public/busy-room.js).
   const plan=state.mode==='chat'?planLetters(task.messages,task.busy):{kind:'single',messages:selectReplyCandidates(task.messages).messages},candidates=plan.messages;
   asked=candidates;$('reply-who').textContent='正在读 '+stageHeadingName(candidates[0].user)+' 的来信';audienceWho=$('reply-who').textContent;audienceReplyQuote='';
   reply=localLine(plan);
   // A director's raw request may contain private details. Only the reviewed
   // reply belongs on the audience canvas; acknowledgement stays generic.
   if(!reply){
    renderCaption('来信收到了，让本鲸认真想一想。');
    $('speech-status').textContent='收到啦，正在想怎么回答';
    // V32: she reads the letter and reacts while the answer is written (public/reading-reaction.js).
    const glance=state.mode==='chat'?readingReaction(plan.messages,{seed:state.serial,sound:$('reaction-sounds')?.checked===true&&Date.now()-lastReactionAt>REACTION_GAP_MS,last:lastReactionText}):null;
    const reading=performReading(glance,epoch);
    const retryController=new AbortController();state.controllers.add(retryController);
    // V37 断线不冷场: the model unreachable and nothing billed: she covers the gap and the letters are tried again (4 s, 10 s).
    let stalling=null;
    try{reply=await requestReplyWithBusyRetry(payload=>request('/api/reply',payload,epoch),replyPayload(plan),{signal:retryController.signal,unbilledRetries:2,onUnbilledRetry:(error,n)=>{if(n===0&&epoch===state.epoch)stalling=stall(epoch);}});}
    finally{state.controllers.delete(retryController);}
    if(reading)await reading;if(stalling)await stalling;
   }
   const candidateIds=new Set(candidates.map(message=>message.id));
   if(!Array.isArray(reply.replyTo)||!reply.replyTo.length||reply.replyTo.some(id=>!candidateIds.has(id)))throw Object.assign(Error('回复对应了未入选的来信，所有原问题已保留。'),{code:'REPLY_MAPPING_ERROR'});
   const accepted=queue.acceptReply(task.token,reply);if(!accepted.ok)throw Object.assign(Error('回复没有正确对应来信，原弹幕已保留。'),{code:'REPLY_MAPPING_ERROR'});
   thoughtMs=performance.now()-selectedAt;selected=accepted.selected;ledger.record('reply',{speechId:reply.speechId,text:reply.text,source:reply.source,replyTo:reply.replyTo,usage:reply.usage,replyMs:performance.now()-selectedAt,modelAttempts:reply.generation?.attempts,recoveryReason:reply.generation?.recoveryReason});
  }
  // 2026-11-24 通宵场复盘：模型答应「收到，排到就唱」「这不就正唱着嘛」，其实没点上（song-promise.js）。
  // 会唱的就真替观众点上（说完这句再点）；她点名的那首不会，就把这句换成「这首还不会」。
  let promisedSong=null;
  if(reply.source==='deepseek'&&state.mode==='chat'){
   const promise=songPromise(reply.text,selected.map(message=>message.text));
   if(promise){
    for(const title of [...promise.named,...promise.asked]){const hit=liveStudio?.matchReadyCatalogSong?.({title,artist:'',query:title});if(hit){promisedSong=hit;break;}}
    if(!promisedSong&&promise.named.length&&liveStudio?.readySongCount?.()!=null)reply={...reply,text:noSongYetLine(liveStudio.suggestSongs?.()??[]),aside:undefined};
   }
  }
  showDeliverable(reply);selected.forEach(message=>tag(message.id,selected.length>1?selected.length+' 封一起回':'已入选'));
  void writeAhead(epoch,selected);
  const names=[...new Set(selected.map(item=>item.user))];const who=replyHeading(selected,reply.source);
  const timing=await speak(reply,{who,epoch,selectedAt,messages:selected,earliestAt:Math.min(...selected.map(event=>event.receivedAt))});if(epoch!==state.epoch)return;
  const delivered=queue.complete(task.token);if(!delivered.ok)throw Error('播放状态已变化，来信未记为完成。');
  state.replies++;liveErrorRecoveries=0;workshop.complete(reply.capability?{speechId:reply.speechId,token:task.token,capability:reply.capability,storyPrice:reply.storyPrice}:reply.speechId||task.token);state.covered+=delivered.consumed.length;delivered.consumed.forEach(message=>tag(message.id,'已回应'));
  const replyEl=addFeed({id:'r-'+(reply.speechId||state.serial),user:'阿鲸',text:reply.text+(reply.aside?' （小声）'+reply.aside:''),type:'reply',badge:sources[reply.source]||'回复'});
  if(reply.source==='deepseek')attachReplyFeedback(replyEl,{viewer:selected.map(message=>message.text).join(' / ').slice(0,200),reply,business:reply.capability?.id});
  // A viewer in crisis needs a person, not only the character: tell the host.
  if(reply.source==='local-care')toast(`${names.slice(0,2).join('、')} 提到了轻生的念头，阿鲸已用关怀话术回应。请人工留意，必要时私信关心。`);
  ledger.record('played',{speechId:reply.speechId,text:reply.text,source:reply.source,covered:delivered.consumed.length,...timing});
  answeredViewers.mark(selected);gradeReply(reply,selected);clearGreetedPrompt(selected);noteFollowUp(reply,selected);
  if(promisedSong&&selected[0]){const asker=selected[0],id='promise-'+(reply.speechId||++state.serial);liveStudio?.handlePerformanceMessage?.({id,messageId:id,viewerKey:asker.viewerKey||`local:${asker.user}`,displayName:asker.user,text:`点歌 ${promisedSong.query}`},{manual:false});}
  // 一键回复: the shared newcomer welcome (busy-room.js welcomeLine) ended on 「……扣1，……扣2」: its answers are caught too.
  if(reply.source==='local-welcome'&&reply.choice&&!digitsTaken())welcomeChoices.offer(reply.choice,{key:'welcome-batch-'+task.token,epoch:pollEpoch()});
  if(reply.source==='deepseek'){roomGags.heard(reply.text);roomGags.used(reply.text);warmStallLines(epoch);}metrics();$('speech-status').textContent='听到了，也认真回你啦。';
  if(reply.speechId){try{const acknowledgement=await request('/api/played',{sessionId,speechId:reply.speechId,...(Number.isFinite(timing?.playMs)?{playMs:Math.round(timing.playMs)}:{})},epoch);if(!acknowledgement.ok)toast('回复已播出，但等待太久，本轮未加入上下文。');}catch{if(epoch===state.epoch)toast('回复已播出，但本轮上下文未能同步。');}}
 }catch(error){
  // V32: the face she made reading the letter is handed back when the answer fails.
  if(epoch!==state.epoch)return;queue.fail(task.token);
  if(!reply&&asked.length&&MODEL_OUTPUT_SKIP.test(error.code||'')){skipUnanswerable(asked,error);return;}
  selected.forEach(event=>tag(event.id,reply?'待重试播音':'待重试回复'));scene?.clearExpression?.();showError(error);
  if(/NOT_CONFIGURED|AUTH|KEY/.test(error.code||'')||error.status===401)refreshConnection(false);mood('thinking');
 }finally{if(epoch===state.epoch){state.busy=false;state.nextBatch=performance.now()+(queue.size===0?1000:ahead?.reply?80:150);if(!state.error)stage(state.running?'batch':'idle',state.running?'等待下一封来信':'已暂停');schedule(()=>{if(!state.busy)mood('neutral');},2000);metrics();}}
}
// 2026-11-23 晚场：一条英文乱码让模型连续两次回坏格式，整个对话停下等人点重试，阿鲸沉默了好几分钟。
// 模型答不上的信直接跳过，不暂停、不反复重试同一封，接着读下一封。
function skipUnanswerable(letters,error){
 const ids=letters.map(message=>message.id);
 queue.dismiss(ids).dismissed.forEach(event=>tag(event.id,'答不上 · 已跳过','expired'));
 queue.resume();scene?.clearExpression?.();mood('neutral');clearAudienceCaption();audienceWho='';audienceReplyQuote='';
 ledger.record('error',{message:error.message,code:error.code,usage:error.usage,modelAttempts:error.generation?.attempts,skipped:ids.length});
 $('speech-status').textContent='这封没读懂，先看下一封';metrics();
}
const batchTimer=setInterval(()=>{
 if(!state.running||state.busy)return;expired(queue.expire());metrics();const left=Math.max(0,(state.nextBatch-performance.now())/1000);$('batch-time').textContent=left.toFixed(1)+'s';
 if(queue.size){stage('batch','聚合 '+queue.size+' 条来信');if(left<=0)runBatch();}
 else{state.nextBatch=performance.now()+BATCH_JOIN_MS;stage('idle','等待下一封来信');$('batch-time').textContent='0.4s';}
},180);
function stop({clear=false,dropDemo=false,preserveSong=false,keepProgramme=false}={}){
 clearStageBit();
 pauseRevision++;startingChat=false;if(!keepProgramme){hostPaused=true;resumeAfterShow=pendingResume=false;}
 if(!keepProgramme)liveStudio?.pauseProgram({preserveSong:preserveSong&&!clear});
 state.epoch++;state.controllers.forEach(controller=>controller.abort());state.controllers.clear();state.timers.forEach(clearTimeout);state.timers.clear();clearTimeout(moodTimer);
 queue.stop();settleWaiters(true);player.stop();resetSpeech();state.busy=false;state.running=false;state.audition=false;state.suspendRequested=false;$('audition').disabled=false;state.nextBatch=0;clearError();
 if(dropDemo){const ids=queue.snapshot().pending.filter(event=>event.origin==='demo').map(event=>event.id);queue.dismiss(ids).dismissed.forEach(event=>tag(event.id,'演示已结束','expired'));}
 if(clear){queue.clear();speechCache.clear();greetedPrompts.clear();$('feed').replaceChildren();ledger.record('cleared');}
 else{queue.snapshot().pending.filter(event=>event.status==='held'||event.status==='preserved').forEach(event=>tag(event.id,'已保留 · 可继续'));ledger.record('stopped');}
 $('start').textContent=queue.size?'▶ 继续对话':'▶ 开始对话';stage('idle',clear?'信箱已清空':preserveSong?'演唱已暂停 · 可继续':'已停止 · 本轮来信保留');$('speech-status').textContent=preserveSong&&!clear?'演唱已暂停，点击继续演唱':'播音已停止';metrics();mood('neutral');
}
// A show (dance, song, theatre) pauses the chat; if it was running, it comes back
// by itself when the stage is idle again. A host pause stays a pause. Without
// this a dance during a greeting left that line paused and the chat silent.
let resumeAfterShow=false,pendingResume=false,hostPaused=false,startingChat=false,pauseRevision=0;
const liveActive=()=>!hostPaused&&!storyAuto.signedOff()&&!signOff.ritual()&&!!liveStudio?.isPublishing?.();
function pauseForShow({host=false}={}){if(host){hostPaused=true;resumeAfterShow=pendingResume=false;}else if(state.running||startingChat||resumeAfterShow||pendingResume||liveActive())resumeAfterShow=true;pause({show:!host});}
// start() does not restart the reply loop while a line is still being spoken
// (a story beat or a song line); the resume waits for that line to end.
function resumeChatAfterShow(){
 const onChat=(document.body.dataset.programme||'chat')==='chat';
 if(everStartedChat&&liveActive()&&state.error&&lastRecoverableLiveError&&onChat&&!state.running&&!state.busy&&!state.audition&&!startingChat&&!appDisposed&&!liveStudio?.isPerforming?.()&&!document.body.classList.contains('rehearsing')&&Date.now()-lastErrorRecoveryAt>=60000){lastErrorRecoveryAt=Date.now();void startSafely({keepProgramme:true});return;}
 if(!pendingResume&&!(everStartedChat&&liveActive()&&queue.size>0&&onChat))return;
 if(state.running||state.error||appDisposed||hostPaused){pendingResume=false;return;}
 if(startingChat||state.busy||state.audition||liveStudio?.isPerforming?.()||document.body.classList.contains('rehearsing'))return;pendingResume=false;
 void startSafely({keepProgramme:true}).then(ok=>{if((!ok||!state.running)&&!hostPaused&&!state.error&&!appDisposed)pendingResume=true;});
}
// show: the letters wait out the performance without ageing (see InteractionQueue).
function pause({show=false}={}){
 pauseRevision++;startingChat=false;if(!show){hostPaused=true;resumeAfterShow=pendingResume=false;}
 state.running=false;state.suspendRequested=true;queue.pause({hold:show});player.pause();$('start').textContent='▶ 继续对话';stage('idle','已暂停 · 来信保留');$('speech-status').textContent=show?'演出进行中，来信已保留':'暂停中，点继续即可接着聊';
 scene?.setSpeaking(false);$('waveform').classList.remove('active');ledger.record('paused');
}
async function start({keepProgramme=false}={}){
 if(!keepProgramme)liveStudio?.resumeChat();
 hostPaused=false;everStartedChat=true;startingChat=true;const epoch=state.epoch,revision=pauseRevision;
 try{
  await unlockAudio();if(epoch!==state.epoch||revision!==pauseRevision)return false;
  clearError();state.suspendRequested=false;if(!state.audition){state.running=true;queue.resume();}else if(!hostPaused)pendingResume=true;
  state.nextBatch=performance.now()+BATCH_JOIN_MS;$('start').textContent=state.audition?'Ⅱ 暂停试听':'Ⅱ 暂停对话';
  stage('batch',state.audition?'继续试听':state.busy?'继续本轮来信':'等待来信');
  if(/暂停|停止|演出进行中/u.test($('speech-status').textContent||''))$('speech-status').textContent=state.audition?'正在播报，稍后继续回信':queue.size?'收到来信，准备回应':'信箱营业中，等待来信';
  settleWaiters();ledger.record('resumed');player.resume().catch(()=>{});return true;
 }finally{if(revision===pauseRevision)startingChat=false;}
}
function setMode(value){state.mode=value;$('reply-mode').value=value;refreshConnection();}
function persistenceNote(){
 if(state.persistence.error==='CREDENTIALS_RESTORE_FAILED')return '未能读取本机保存的连接，请使用保存时的 Windows 账户，或填写完整密钥重新保存。';
 if(state.persistence.saved&&!state.model)return '密钥仍在本机加密保存，但连接需要检查；可留空验证现有密钥，或填写完整新密钥。';
 if(state.persistence.saved)return '密钥已用 Windows 本机加密保存，服务重启后自动恢复。';
 if(state.configured)return state.model?'当前连接可用，但本机加密保存尚未成功；重启后可能需要重新填写。':'当前密钥仍保留，但尚未确认加密保存；可在此检查连接。';
 if(state.persistence.available===false)return '本机加密保存暂不可用，当前无法保存新连接，请检查运行环境。';
 return '密钥使用 Windows 本机加密保存，重启自动恢复。验证会发起一次小额 API 请求。';
}
function refreshConnection(update){
 if(update&&typeof update==='object'){
  state.configured=typeof update.configured==='boolean'?update.configured:typeof update.connected==='boolean'?update.connected:state.configured;
  state.connectionStatus=update.connectionStatus||(update.connected?'connected':state.configured?state.connectionStatus:'not-configured');
  if(update.persistence)state.persistence={saved:!!update.persistence.saved,available:update.persistence.available!==false,...(typeof update.persistence.error==='string'?{error:update.persistence.error}:{})};
  state.model=!!update.connected||(state.configured&&state.connectionStatus==='restored');
  if(update.model)$('model').value=update.model;
 }else if(typeof update==='boolean'){
  state.model=update;state.connectionStatus=update?'connected':state.configured?'error':'not-configured';
 }
 const connected=state.model,restored=state.connectionStatus==='restored';
 $('connect-banner').classList.toggle('hidden',connected||state.mode==='demo');
 $('connect-message').textContent=state.configured?'密钥仍保留，可在设置里查看连接情况。':'给阿鲸接上大脑，开始自由聊天。';
 $('connect-now').textContent=state.configured?'查看连接 ↗':'连接 DeepSeek ↗';
 $('llm-mode').textContent=state.mode==='demo'?'预设语料 · 演示中':connected?(restored?'DeepSeek · 已恢复':'DeepSeek · 已验证'):state.configured?'DeepSeek · 连接待检查':'DeepSeek · 等待接入';$('llm-mode').classList.toggle('connected',connected&&state.mode==='chat');
 $('hint').textContent=state.mode==='demo'?'当前为预设演示；手动写信会切换回自由对话。':connected?(restored?'已恢复本机保存的密钥，可直接聊天，无需再次验证。':'自由对话已连接；暂停可以续播，停止后可重播本轮。'):state.configured?'密钥仍保留，请查看具体连接提示；无需反复粘贴。':'先连接 DeepSeek，即可自由聊天；也可体验预设演示。';
 $('api-key').placeholder=state.configured?(state.persistence.saved?'已保存，留空使用现有密钥':'已配置，留空使用现有密钥'):'粘贴完整 DeepSeek API Key';
}
async function health(){const revision=configurationRevision,voiceRevision=voiceConfigurationRevision;try{
 const response=await fetch('/api/health');if(!response.ok)throw Error();const data=await response.json();if(revision!==configurationRevision)return;
 legacyVoiceService=data.tts?.profile==='ajing-soft-v1';refreshConnection(data);
 if(voiceRevision===voiceConfigurationRevision){renderVoiceChoices(data.tts?.doubao?.configured===true,data.tts?.deepseekReady===true||data.configured===true);applyVoiceChoice();}
 $('connection').textContent=legacyVoiceService?'旧版语音服务 · 过渡音色':'本地服务在线';
 $('connection').title=data.features?.shortTheatre?'当前服务已支持小剧场。':'当前运行的是旧版服务，部分新增功能需要更新服务后使用。';
 if(legacyVoiceService)$('tts-mode').textContent='旧版柔声试音 · 尚未切换自然声线';
 }catch{if(revision!==configurationRevision)return;$('connection').textContent='本地服务未连接';refreshConnection(false);}}
function openSettings(){$('api-key').value='';if(!$('settings').open)$('settings').showModal();$('config-status').textContent=persistenceNote();void voiceSettings.refresh();}
function openVoiceSettings(){openSettings();$('voice-config-panel').scrollIntoView({block:'start'});$('voice-config-panel').focus?.();}
function configError(error){
 const guidance={INVALID_API_KEY:'请在官方密钥管理页复制完整有效的密钥。',PROVIDER_FORBIDDEN:'403 表示访问被拒绝，不等同于密钥无效；请检查账户权限或访问限制。',API_KEY_MASKED:'不能使用星号或省略号遮罩值，请粘贴完整密钥。',API_KEY_FORMAT:'请检查是否复制了完整密钥；可直接粘贴带 Bearer 或引号的原文。'};
 return (error.message||'这次验证未完成。')+(guidance[error.code]?' '+guidance[error.code]:'')+(state.model?' 原有连接已保留，可继续聊天。':state.configured?' 已保存的配置未被清除。':'');
}
function configControls(busy){configBusy=busy;$('save-config').disabled=busy;$('clear-config').disabled=busy;}
['settings-open','settings-mobile','connect-now'].forEach(id=>$(id).addEventListener('click',openSettings));
const startSafely=options=>start(options).catch(()=>{toast('请再点一次开启声音。');return false;});
function renderSongControl(transport=liveStudio?.getSongTransport?.()){
 const button=$('stop'),song=!!transport?.available;
 button.textContent=song?(transport.paused?'继续演唱':'暂停演唱'):'停止';
 button.title=song?(transport.paused?'从暂停位置继续演唱，保留混音设置':'暂停演唱，保留当前位置和混音设置'):'停止当前回复或表演';
 button.setAttribute('aria-label',button.textContent);
}
async function toggleSongControl(){
 const transport=liveStudio?.getSongTransport?.();
 if(!transport?.available)return stop();
 if(!transport.paused){stop({preserveSong:true});renderSongControl();return;}
 try{await liveStudio.resumeSong();}catch(error){toast(error.message||'继续演唱失败，请再试一次。');}
 finally{renderSongControl();}
}
$('retry').addEventListener('click',startSafely);$('start').addEventListener('click',()=>state.running||(state.audition&&!state.suspendRequested)?(resumeAfterShow=pendingResume=false,pause()):startSafely());$('stop').addEventListener('click',toggleSongControl);
$('skip').addEventListener('click',()=>{
 const snap=queue.snapshot(),ids=snap.active?.messages.map(event=>event.id)||snap.pending.filter(event=>event.status==='held'||event.status==='preserved').map(event=>event.id);
 // 2026-11-23 晚场：原来走 stop()，连节目和自动接歌一起停了，还得再点「继续对话」。现在只丢这几封信，节目不停，接着聊。
 if(!ids.length)return toast('没有待重试的本轮来信。');const resume=everStartedChat;stop({keepProgramme:true});queue.dismiss(ids).dismissed.forEach(event=>{tag(event.id,'已手动跳过','expired');ledger.record('skipped',event);});metrics();
 if(resume){toast('本轮已跳过，接着读下一封。');void startSafely({keepProgramme:true});}else toast('本轮已跳过，其余来信仍在信箱。');
});
$('clear').addEventListener('click',async()=>{stop({clear:true});try{await request('/api/history/reset',{sessionId});toast('信箱和本页对话记忆已清空。');}catch{toast('信箱已清空，上下文清理未完成。');}});
$('reply-mode').addEventListener('change',event=>{stop({dropDemo:true});setMode(event.target.value);});
function send(text,user='我'){const small=cozy.route(text);if(small.matched){if(!small.accepted)toast('她正在忙，稍后再来。');return small.accepted;}if(state.mode==='demo'){stop({dropDemo:true});setMode('chat');toast('已切换自由对话。');}const accepted=receive(text,user);if(accepted===true&&!state.running){if(liveStudio?.isPerforming())toast('来信已收到，当前表演结束后继续聊。');else void startSafely();}return accepted;}
$('message-form').addEventListener('submit',event=>{event.preventDefault();const text=$('message').value.trim();if(!text)return;if(send(text))$('message').value='';});
$('message').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();$('message-form').requestSubmit();}});
document.querySelectorAll('[data-prompt]').forEach(button=>button.addEventListener('click',()=>send(button.dataset.prompt)));
document.querySelectorAll('[data-mood]').forEach(button=>button.addEventListener('click',()=>{mood(button.dataset.mood);if(button.dataset.gesture)scene?.gesture(button.dataset.gesture);clearTimeout(moodTimer);moodTimer=setTimeout(()=>{if(!state.busy)mood('neutral');},5500);}));
$('camera-toggle').addEventListener('click',()=>{closeCamera=!closeCamera;scene?.setCamera(closeCamera?'close':'medium');});
// The user requested visible character acting. Gentle motion reduces ambient
// movement; it does not switch off the whole rig when the OS reduces animation.
let naturalMotion=true;
function motionMode(){scene?.setMotionEnabled?.(naturalMotion);$('motion-toggle').textContent=naturalMotion?'自然动作':'轻柔动作';$('motion-toggle').ariaPressed=String(naturalMotion);}
motionMode();
$('motion-toggle').addEventListener('click',()=>{naturalMotion=!naturalMotion;motionMode();});
function rehearsalMode(open){
 cancelCozy();
 if(open){liveOpenDesired=false;liveStudio?.resumeChat();document.body.classList.remove('studioing');$('live-dock').classList.add('hidden');}
 if(open&&(state.running||state.busy||state.audition))pause();
 if(!open)rehearsal?.stop();
 $('rehearsal-mount').hidden=!open;$('rehearsal-dock').classList.toggle('hidden',!open);
 document.body.classList.toggle('rehearsing',open);
 scene?.setRenderEnabled?.(open||!livePreviewReady);
 $('rehearsal-open').setAttribute('aria-expanded',String(open));
 // Finish the panel's saved-view cleanup before choosing the final live view.
 rehearsal?.refreshAvailability();if(!open)scene?.stopAction?.();scene?.setRehearsalView?.(open);scene?.resize();
}
$('rehearsal-open').addEventListener('click',()=>rehearsalMode(!document.body.classList.contains('rehearsing')));
$('rehearsal-close').addEventListener('click',()=>void openLiveStudio());
const gameNarration=createExclusiveNarration({
 isBusy:()=>state.busy||state.audition,unlock:unlockAudio,
 onAcquire(ticket){ticket.epoch=state.epoch;state.busy=true;state.audition=true;state.suspendRequested=false;},
 perform:({text,phase,source,emotion,gesture,voiceStyle},ticket)=>{const observed=source==='mindustry-state',comedy=source==='comedy-original';return speak({text,source:comedy?'comedy-original':observed?'游戏状态触发':'导演战况播报',emotion:(observed||comedy)&&Object.hasOwn(moods,emotion)?emotion:phase==='失败'?'sad':phase==='胜利'?'happy':'warm',gesture:(observed||comedy)&&['nod','cheer','wave','shrug','think'].includes(gesture)?gesture:'nod',voiceStyle:comedy?voiceStyle||'gentle':'lively'},{who:comedy?'阿鲸 · 下班开麦':observed?'阿鲸 · 实时战况':'阿鲸 · 战况播报（导演标记）',epoch:ticket.epoch,audition:true});},
 onCancel(ticket){if(ticket.epoch!==state.epoch)return;state.epoch++;state.controllers.forEach(controller=>controller.abort());state.controllers.clear();settleWaiters(true);player.stop();resetSpeech();},
 onRelease(ticket){if(ticket.epoch===state.epoch||ticket.controller.signal.aborted){state.busy=false;state.audition=false;stage('idle',ticket.controller.signal.aborted?'战况播报已取消':'战况播报结束');}},
});
const storyNarration=createExclusiveNarration({
 // A paused conversation cannot speak a story line. Reserving the only audio slot here
 // used to strand the dance outro in waitRunning and every later film in the waiting list.
 isBusy:()=>state.busy||state.audition||state.suspendRequested||hostPaused,unlock:unlockAudio,
 onAcquire(ticket){ticket.epoch=state.epoch;state.busy=true;state.audition=true;},
 perform:({text,aside,emotion,voiceStyle,performance,who},ticket)=>speak({text,aside,emotion,gesture:'nod',voiceStyle:voiceStyle||(emotion==='happy'?'lively':'gentle'),source:'story-beat',performance},{who:who||'阿鲸 · 剧情',epoch:ticket.epoch,audition:true,signal:ticket.controller.signal}),
 // 深夜故事段被观众掐断（viewerActed）：只停这段的声音，不动 epoch，正在提前写的回信不受影响。
 onCancel(){player.stop();},
 onRelease(ticket){if(ticket.epoch===state.epoch||ticket.controller.signal.aborted){state.busy=false;state.audition=false;stage('idle','等待下一封来信');}},
});
// V27: short in-character lines around song requests (learning, start, finish, failure).
const songNarration=createExclusiveNarration({
 isBusy:()=>state.busy||state.audition,unlock:unlockAudio,
 // A song start pauses the chat loop; a standalone line must not wait for it.
 onAcquire(ticket){ticket.epoch=state.epoch;state.busy=true;state.audition=true;state.suspendRequested=false;},
 perform:({text,emotion,expressionId,voiceStyle},ticket)=>speak({text,emotion:Object.hasOwn(moods,emotion)?emotion:'warm',gesture:'nod',voiceStyle:voiceStyle||'lively',source:'song-request',performance:{expressionId,actionId:'talk',simulation:false}},{who:'阿鲸 · 点歌',epoch:ticket.epoch,audition:true}),
 onRelease(ticket){if(ticket.epoch===state.epoch||ticket.controller.signal.aborted){state.busy=false;state.audition=false;stage('idle','等待下一封来信');}},
});
// Fixed daily costs are charged once per calendar day, checked on load and while live.
// The story's day turns over at Beijing midnight. This machine runs on US Pacific time, where the local date made the
// day (daily costs, one meal a day) turn over at 16:00 Beijing time (found 2026-11-08).
const storyDay=()=>BEIJING_DAY.format(new Date());
workshop.newDay(storyDay());
const storyDayTimer=setInterval(()=>{if(!appDisposed)workshop.newDay(storyDay());},60000);
let theatreEpoch=null;
function previewStateChanged(value){
 if(appDisposed)return;
 livePreviewReady=value.state==='ready';
 document.body.classList.toggle('live-preview-ready',livePreviewReady);
 scene?.setRenderEnabled?.(!livePreviewReady||document.body.classList.contains('rehearsing'));
}
function mountUnifiedConversation(){
 if($('live-conversation'))return;
 const source=document.querySelector('.conversation-console'),conversation=document.createElement('section');
 conversation.id='live-conversation';conversation.className='live-conversation';conversation.setAttribute('aria-label','直播间聊天与点播');
 $('live-mount').before(conversation);
 for(const selector of ['#connect-banner','#interaction-error','.inbox-header','#feed','.suggestions','#message-form']){const node=source.querySelector(selector);if(node)conversation.append(node);}
 const stopButton=$('stop');stopButton.type='button';renderSongControl();$('message-form').querySelector('.composer-bottom').insertBefore(stopButton,$('message-form').querySelector('[type=submit]'));
 const preferences=document.createElement('details');preferences.id='live-preferences';preferences.className='live-preferences show-section';
 const summary=document.createElement('summary');summary.textContent='声音与互动设置';preferences.append(summary);
 source.classList.add('live-preferences-panel');preferences.append(source);$('live-dock').append(preferences);
}
// 手机遥控台（remote-runner.js）：这几件事手机上能做，做法都是页面里现成的——说话走和输入框同一个 send，其余走原来的函数。
// 返回 true 是做了，字符串是没做的原因。
const remoteApp={
 say:text=>send(text,'导演')?true:'她正在忙，稍后再试',
 nextShow:()=>liveStudio?.rotationEnabled?.()?(rotateShow({force:true})?true:'她正忙着，或刚下班，等一会儿再试'):'节目轮播没开',
 bgmPlaying:()=>Boolean(ambient.state?.()?.playing),
 syncAmbient:()=>{updateAmbient();return true;},
 bgmSkip:async()=>'当前是固定轻音乐，没有下一首',
 quickPoll:()=>{
  // 手动发起：只受「她忙不忙」和开关约束，不等聊天安静、有人进场和间隔（pacer 的一次性放行）。
  if(livePoll.active()||rollCall.active())return '正有投票或点名在进行';
  quickPolls.allowNext();quickPoll(true);quickPolls.allowNext(false);
  return livePoll.active()?true:'她正忙着，或冷场救场开关是关的，或已下班';
 },
 signOff:({dance=false}={})=>{if(storyAuto.signedOff()||signOff.ritual())return '已经在下班了';showPayslip({dance});return true;}
};
async function ensureLiveStudio(){
 if(appDisposed)return null;
 if(liveStudio)return liveStudio;if(liveLoading)return liveLoading;
 liveLoading=(async()=>{
  if(!scene)throw Error('角色场景尚未加载');
  if(!liveStudio){const {mountLiveStudio}=await import('./live-studio.js');if(appDisposed)return null;liveStudio=mountLiveStudio({container:$('live-mount'),scene,
   getAudioContext:async()=>{await unlockAudio();return audioCtx;},pauseConversation:pauseForShow,resumeConversation:startSafely,onProgrammeChange:programme=>{cancelCozy();if(programme!=='chat'&&livePoll.active()){livePoll.cancel();renderPoll();}if(programme!=='chat'){starWall.hide();albumWall.hide();}document.body.dataset.programme=programme;roomHud.setProgramme?.(programme);updateAmbient();},
   receiveComment:event=>receive(event.text,event.user,'douyin',event),submitRequest:text=>send(text),
   remoteApp,
   onPreviewStateChange:previewStateChanged,onSongTransportChange:renderSongControl,
   isMinorViewer:isMinorRaw,getGiftShowNext:()=>giftShows.next(),getWageBoard:wageBoardSnapshot,getPerkCard:perkCardSnapshot,getBoxHero:()=>buildBoxHeroFrame({opening:lastOpening,nowMs:Date.now()}),getStageWallet:stageWalletFrame,getStarWall:()=>starWall.frame(),getAlbumWall:()=>albumWall.frame(),showStarWall:()=>triggerStarWallTour({speak:true}),onViewerEngage:info=>engagementBoard.record({...info,origin:'douyin',skip:isMinorRaw}),getGiftBanner:currentGiftBanner,getGiftSpotlight:()=>giftSpotlight.current(),onStageClipSay:text=>queueLine({text,expressionId:'E15',actionId:'talk'},{priority:true}),onPerformanceNotice:text=>addFeed({id:'performance-notice-'+(++state.serial),user:'阿鲸',text,type:'reply',badge:'点播进度'}),onDanceAsk:danceAskBeat,
   onPerformanceIdle:()=>{signOffDanceIdle();if(resumeAfterShow){resumeAfterShow=false;pendingResume=true;}if(!hostPaused&&(pendingResume||queue.size||liveActive())&&!state.running&&!state.error){pendingResume=false;void startSafely({keepProgramme:true}).then(ok=>{if((!ok||!state.running)&&!hostPaused&&!state.error&&!appDisposed)pendingResume=true;});}},
   onError:error=>toast(error.message||'这次表演暂未完成'),
   narrateEvent:payload=>gameNarration.run(payload),prepareNarration,cancelNarration:()=>gameNarration.cancel(),// A dance thank-you is not tied to a song start: it waits its turn in the story
   // queue (gift thanks, greetings) instead of being dropped when the voice is busy.
   canChime:()=>!state.busy&&!state.audition&&queue.size===0&&storyQueue.length===0,narrateSong:payload=>{if(/^(?:dance|replica|piano)/u.test(payload?.kind||''))return queueBreath(payload);if(SONG_ANSWER_KIND.test(payload?.kind||'')&&payload?.text&&(state.busy||state.audition||storyRunning||songNarration.isActive()))return queueSongAnswer(payload);const run=songNarration.run(payload);Promise.resolve(run).then(()=>{if(payload?.text)stageNote({kind:'said',text:payload.text});},()=>{});return run;},
   prepareDirectorFilm:()=>{
    // Keep a paused letter in the inbox and release its suspended voice for the requested film.
    if(state.suspendRequested&&(state.busy||state.audition)){const resume=resumeAfterShow||pendingResume||liveActive();stop({keepProgramme:true});if(resume){hostPaused=false;resumeAfterShow=true;}}
   },
   canPlayTheatre:()=>!state.busy&&!state.audition,
   onTheatreAcquire:()=>{if(state.busy||state.audition)throw Error('阿鲸正在回应观众，请等她讲完。');theatreEpoch=state.epoch;state.busy=true;clearAudienceCaption();audienceWho='';audienceReplyQuote='';},
   onTheatreRelease:()=>{if(theatreEpoch!==null&&theatreEpoch===state.epoch)state.busy=false;theatreEpoch=null;},
   onLiveRestart:()=>{stageWallet.restart();},resetWallet:()=>{stageWallet.restart();return true;},getWorkshop:()=>workshop.snapshot(),storyAction:(action,value)=>storyAuto.trigger(action,value),storyAutopilot:storyAuto,onGift:onPlatformGift,onAudience:event=>{markLiveRoomActivity();if(event.type==='like'){
    const likeSpot=giftSpotlight.pushLike(event,{threshold:6,minor:isMinorRaw(event.user?.nickname)});
    if(likeSpot)syncStageGiftSpotlight();else triggerVisualReaction({effect:'heart',durationMs:2500,minGapMs:2800});
    // 连续多次点赞：画面实时展示连赞致谢看板与爱心闪光动效，并由阿鲸语音说出感谢；若同时触发全房间点赞目标则目标优先播报、个人致谢紧随其后。
    const goalsOn=liveStudio?.likeGoalEnabled?.()!==false;likeGoals.setEnabled(goalsOn);const goal=likeGoals.push(event.like),line=likeMilestones.push(event.like?.total);
    if(goal){greeter.push(event);reachLikeGoal(goal);}else{const queuedLike=greeter.push(event);if(queuedLike){greetAudience();if(!storyRunning)void runStoryBeats();}else if(line&&!goalsOn)queueLine(line,{priority:true});}
    renderLikeGoal();return;}
    if(event.type==='follow'){
     viewerActed();
     const followSpot=giftSpotlight.pushFollow(event,{minor:isMinorRaw(event.user?.nickname)});
     if(followSpot)syncStageGiftSpotlight();else triggerVisualReaction({effect:'heart',durationMs:3000});
     const queuedFollow=greeter.push({...event,vipGifter:false});
     if(queuedFollow){greetAudience();if(!storyRunning)void runStoryBeats();}
     return;}
    // Entering viewers are checked against the local visit log so regulars and ranked VIPs are recognised with prior context.
    if(event.type==='enter')arrivals.push(event);
    if(event.type==='enter')quickPolls.arrival();
    const vipGifter=event.type==='enter'&&vipLookup.isVip(event);
    if(event.type==='enter'&&event.viewerKey)void fetch('/api/audience/visit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({viewerKey:event.viewerKey,name:event.user?.nickname||'',sessionId})}).then(r=>r.ok?r.json():null).then(info=>{if(info?.vipProfile&&event.viewerKey){historicalVipByKey.set(event.viewerKey,info.vipProfile);}greeter.push(info?{...event,vipGifter:Boolean(vipGifter||info.vipProfile),visits:info.visits,returning:info.returning,sameDayReturn:info.sameDayReturn===true,previousBoard:info.previousBoard===true,...(info.previousRegular?{previousRegular:info.previousRegular}:{})}:{...event,vipGifter});},()=>greeter.push({...event,vipGifter}));
    else greeter.push({...event,vipGifter});},startPoll,stopPoll:()=>{livePoll.cancel();renderPoll();},getPoll:()=>livePoll.snapshot(),getRollCall:()=>rollCall.snapshot(),getLikeGoal:likeGoalSnapshot,getFirewall:()=>firewall.snapshot(),getStageBit:stageBitSnapshot,getArrivals:()=>arrivals.snapshot(),getHint:()=>hintSlot(Date.now()),getUpNext:upNextSnapshot,getReadReceipts:()=>hostPaused?null:readReceipts(queue.snapshot().pending,{now:Date.now(),min:liveStudio?.isPerforming?.()?1:3,maxAgeMs:liveStudio?.isPerforming?.()?240000:90000}),showPayslip,getPayslip:()=>payslip,getLetter:()=>letterDelivery.snapshot(),getHighlights:()=>pickHighlights(ledger.export().events,{startedAt:ledger.startedAt}),playOpening:()=>queueLine(openingLine(workshop.snapshot(),{hour:beijingHour(),season:seasonOf(Date.now())}),{priority:true}),getReaction:()=>cozy.snapshot().active||currentVisualReaction(),
   getCaption:()=>{const isIdle=state.received===0&&!state.audition&&!spokenText,live=audienceCaptionFrame(),isRested=!isIdle&&!state.busy&&!state.audition&&!storyRunning&&!captionPinned&&player.getState().state!=='playing'&&!liveStudio?.isPerforming?.()&&(!live.subtitle||(lastCaptionAt!==null&&performance.now()-lastCaptionAt>=CAPTION_REST_MS));return {isIdle,who:isIdle?'阿鲸 · 深海来信':audienceWho||$('reply-who').textContent,...(isRested?{who:hostPaused?'阿鲸 · 稍歇片刻':'阿鲸 · 深海来信'}:{}),...(!isIdle&&!isRested&&audienceReplyQuote?{replyQuote:audienceReplyQuote}:{}),subtitle:isIdle||(!live.subtitle&&isRested)?'信箱开着呢。今天想和本鲸聊些什么？':isRested?(hostPaused?'本鲸刚去润润嗓子，弹幕先留着，回来挨个回。':'信箱开着呢，发句弹幕唠嗑，或者发「唱歌吧」听歌。'):live.subtitle,caption:isIdle?'今天也慢慢来。':$('speech-status').textContent,subtitleOffset:isIdle||isRested?null:live.subtitleOffset};}});void liveStudio.warmCatalog?.();}
  mountUnifiedConversation();
  scene.setRenderEnabled?.(!livePreviewReady||document.body.classList.contains('rehearsing'));
  return liveStudio;
 })().finally(()=>{liveLoading=false;});
 return liveLoading;
}
async function openLiveStudio(){cancelCozy();liveOpenDesired=true;
 try{await ensureLiveStudio();if(appDisposed||!liveStudio||!liveOpenDesired)return;rehearsalMode(false);document.body.classList.add('studioing');$('live-dock').classList.remove('hidden');scene.resize();}
 catch(error){toast(error.message);}
}
$('live-open').addEventListener('click',openLiveStudio);
$('live-mobile').addEventListener('click',openLiveStudio);
$('live-close').addEventListener('click',()=>{const preferences=$('live-preferences');if(preferences){preferences.open=!preferences.open;if(preferences.open)preferences.scrollIntoView({behavior:'smooth',block:'nearest'});}});
$('stage').addEventListener('pointermove',event=>{
 const rect=$('stage').getBoundingClientRect();if(rect.width<=0||rect.height<=0)return;
 scene?.setAttention?.({x:Math.max(-1,Math.min(1,(event.clientX-rect.left)/rect.width*2-1)),y:Math.max(-1,Math.min(1,1-(event.clientY-rect.top)/rect.height*2)),active:true});
},{passive:true});
$('stage').addEventListener('pointerleave',()=>scene?.setAttention?.({x:0,y:0,active:false}));
$('message').addEventListener('focus',()=>scene?.setAttention?.({x:.65,y:-.3,active:true}));
$('message').addEventListener('blur',()=>scene?.setAttention?.({x:0,y:0,active:false}));
$('projection').addEventListener('click',()=>{document.body.classList.toggle('projected');scene?.resize();});
document.addEventListener('click',openPortraitOutput);
document.addEventListener('keydown',event=>{if(event.key==='Escape'){document.body.classList.remove('projected');scene?.resize();}});
$('design-open').addEventListener('click',()=>$('design').showModal());
document.querySelectorAll('[data-look]').forEach(button=>button.addEventListener('click',()=>{
 const look=button.dataset.look,frame=({neutral:'E01',happy:'E05',shy:'E04',thinking:'E11'})[look];
 $('character-preview').src='/art/ajing-chibi-'+frame+'-v07.png';mood(look);
 document.querySelectorAll('[data-look]').forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
}));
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
$('gift').addEventListener('click',()=>{const r=cozy.trigger('coffee');if(!r.accepted)toast('她正在忙，等这个小动作结束再来。');});
$('audition').addEventListener('click',async()=>{
 if(state.busy)return toast('本轮还没完成，可以先点停止播音再试听。');liveStudio?.resumeChat();state.busy=true;state.audition=true;state.suspendRequested=false;const epoch=state.epoch;$('audition').disabled=true;$('start').textContent='Ⅱ 暂停试听';
 try{await unlockAudio();if(epoch!==state.epoch)return;await speak({text:'……来了啊。信放这儿。本鲸听着呢，今天不赶你。',emotion:'warm',gesture:'nod',voiceStyle:'gentle'},{who:'声音试听',epoch,audition:true});}
 catch(error){if(epoch===state.epoch)toast(error.message);}
 finally{if(epoch===state.epoch){$('audition').disabled=false;state.busy=false;state.audition=false;$('start').textContent=state.running?'Ⅱ 暂停对话':'▶ 开始对话';stage('idle','试听结束');mood('neutral');}}
});
$('save-config').addEventListener('click',async()=>{
 if(configBusy)return;const key=$('api-key').value;
 if(!key.trim()&&!state.configured){$('config-status').textContent='尚未保存密钥，请先粘贴完整 DeepSeek API Key；留空不会清除配置。';return;}
 const body=key.trim()?{apiKey:key,model:$('model').value}:{reuseSaved:true,model:$('model').value};
 configurationRevision++;configControls(true);$('config-status').textContent=key.trim()?'正在验证官方接口连接…':'正在使用现有密钥验证连接…';
 try{const result=await request('/api/config',body);$('api-key').value='';if(state.mode==='demo')stop({dropDemo:true});refreshConnection(result);setMode('chat');$('config-status').textContent='连接验证成功。'+persistenceNote()+' 关闭窗口即可自由聊天。';toast('DeepSeek 已连接，阿鲸可以接新来信了。');}
 catch(error){if(error.connection)refreshConnection(error.connection);$('config-status').textContent=configError(error);}finally{configControls(false);}
});
$('clear-config').addEventListener('click',async()=>{
 if(configBusy)return;configurationRevision++;configControls(true);
 try{const result=await request('/api/config',{clear:true});$('api-key').value='';refreshConnection({...result,configured:false,connected:false,connectionStatus:'not-configured',persistence:{...state.persistence,...result.persistence,saved:false}});$('config-status').textContent='密钥已清除并忘记，Windows 本机加密保存副本也已删除。';}
 catch(error){if(error.connection)refreshConnection(error.connection);$('config-status').textContent='清除未完成：'+error.message;}finally{configControls(false);}
});
$('export-session').addEventListener('click',()=>{
 const report={...ledger.export(),providerUsage:workshop.snapshot().tokens,providerUsageScope:'本页直播回复请求的接口已返回计数；含停止口播后收到的用量回执。未返回或断网部分不估算，不包含连接验证或TTS，不等于账户账单。'};
 const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='阿鲸-本场记录-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('已导出本页记录，不含模型密钥。');
});
let importing=false;
$('avatar-file').addEventListener('change',async event=>{
 const file=event.target.files[0];if(!file||importing)return;importing=true;$('avatar-file').disabled=true;$('avatar-reset').disabled=true;$('avatar-status').textContent='正在检查角色文件…';
 try{
  if(!scene)throw Error('三维场景尚未加载，请先刷新页面。');const result=await scene.loadAvatar(file,{onProgress:value=>{$('avatar-status').textContent='正在加载角色…';}});
  const labels={mouthOpen:'开口口型',mouthRound:'圆唇口型',mouthSmile:'微笑口型',blink:'双眼眨眼',expressions:'情绪表情',wave:'挥手动作',nod:'点头动作'};
  const missing=result.missingCapabilities;const detail=missing.length?'缺少：'+missing.map(key=>labels[key]||key).join('、')+'。相应表演会降级。':'眨眼、嘴型和动作通道已准备好。';
  const warnings=(result.warnings||[]).join(' ');$('avatar-status').textContent='已载入 '+file.name+'。'+detail+' '+warnings;$('scene-caption').textContent='✦ 本地角色 · '+file.name;$('avatar-style').value='custom';ledger.record('model',{modelName:file.name});toast('角色已切换，可以试镜或发送来信。');
 }catch(error){$('avatar-status').textContent='未切换角色：'+error.message;}
 finally{importing=false;$('avatar-file').disabled=false;$('avatar-reset').disabled=false;event.target.value='';}
});
$('avatar-reset').addEventListener('click',async()=>{
 try{await scene?.useIllustration();$('avatar-style').value='illustration';$('avatar-status').textContent='已恢复阿鲸插画形象。';$('scene-caption').textContent='✦ 阿鲸 · 深海来信';}catch(error){toast(error.message);}
});
// The procedural Blender chibi and the blocking proxy are internal test stand-ins,
// not on-air looks; they only appear in the picker with ?lab in the URL.
if(/[?&]lab(?:[=&]|$)/.test(globalThis.location?.search||''))for(const option of $('avatar-style').querySelectorAll('[data-lab-only]'))option.hidden=false;
$('avatar-style').addEventListener('change',async event=>{
 const value=event.target.value;event.target.disabled=true;
 try{
  if(!scene)throw Error('场景暂未加载，请刷新页面。');
   if(value==='illustration')await scene.useIllustration();else if(value==='blender')await scene.useBlender();else scene.usePrototype();
  $('scene-caption').textContent=value==='illustration'?'✦ 阿鲸 · 圆圆的本鲸':value==='blender'?'✦ 阿鲸 · Blender 三维':'✦ 三维形体预演';
 }catch(error){toast(error.message);event.target.value=scene?.getAvatarMode?.()||'prototype';}finally{event.target.disabled=false;}
});
scene?.illustrationReady?.then(()=>rehearsal?.refreshAvailability()).catch(error=>{
 const mode=scene?.getAvatarMode?.()||'prototype';$('avatar-style').value=mode;
 if(mode==='prototype')$('scene-caption').textContent='✦ 三维形体预演';
 toast('插画资源未能加载，已保留当前形象。');
});
window.addEventListener('beforeunload',()=>{appDisposed=true;starWallArriveTimers.forEach(e=>clearTimeout(e.timer));starWallArriveTimers.clear();ambient.dispose();voiceSettings.dispose();clearInterval(batchTimer);clearInterval(giftTimer);clearInterval(storyDayTimer);mealShow.cancel();speechClock.dispose();stop();liveStudio?.dispose();rehearsal?.dispose();player.dispose();scene?.dispose();});metrics();health();
// Local preview is available in both chat and the director. Mounting does not
// acquire an output lease, start audio, or publish a frame to the live service.
if(scene)void openLiveStudio();

function readVoiceChoice(){
 try{
  const choice=JSON.parse(localStorage.getItem('ajing-voice-choice-v08')||'null');
  // These exact IDs come from samples-v08.json. Do not override a new audition,
  // an explicit clean comparison, or a user's separately named old profile.
  if(choice&&['soft','clear','lazy'].includes(choice.id)&&choice.profile==='ajing-soft-v1'&&['zh-CN-XiaoyiNeural','zh-CN-XiaoxiaoNeural'].includes(choice.voice)){
   const migrated={...choice,profile:'ajing-talk-v2',pitch:0,style:['auto','gentle','lively','serious','shy','warm'].includes(choice.style)?choice.style:choice.id==='lazy'?'shy':'gentle',migration:'v08-to-v12'};
   try{localStorage.setItem('ajing-voice-choice-v08',JSON.stringify(migrated));}catch{}
   return migrated;
  }
  return choice;
 }catch{return null;}
}
let doubaoConfigured=false,deepseekVoiceReady=false;
function renderVoiceChoices(configured,deepseekReady=deepseekVoiceReady){
 doubaoConfigured=configured;deepseekVoiceReady=deepseekReady;
 const wanted=readVoiceChoice()?.voice||(configured?DOUBAO_VOICE:null)||$('voice').value||DEFAULT_VOICE;
 const groups=[['edge-neural','现有音色'],['doubao','豆包 · 同稿试听候选'],['deepseek','DeepSeek · 备用兜底候选']].map(([provider,label])=>{
  const group=document.createElement('optgroup');group.label=label;
  for(const voice of VOICE_CATALOG.filter(item=>item.provider===provider)){
   const ready=provider==='doubao'?configured:provider==='deepseek'?deepseekReady:true;
   const option=document.createElement('option');option.value=voice.id;option.textContent=voiceLabel(voice.id)+(!ready?'（待连接）':'');option.disabled=!ready;group.append(option);
  }
  return group;
 });
 $('voice').replaceChildren(...groups);$('voice').value=getVoice(wanted)?wanted:DEFAULT_VOICE;
 $('voice-connection-note').textContent=configured?'豆包凭据已保存；当前合成是否可用，请到「配置豆包声音」验证所选音色。':'豆包尚未连接，可先听官方示例，再配置同稿试听。';
}
function applyVoiceChoice(){try{
 const choice=readVoiceChoice();
 if(choice&&getVoice(choice.voice)&&[...$('voice').options].some(option=>option.value===choice.voice)){
  // Keep an explicitly chosen unavailable voice visible. A missing credential
  // must not silently change its provider to Edge.
  $('voice').value=choice.voice;if([...$('voice-style').options].some(o=>o.value===choice.style))$('voice-style').value=choice.style;
  if(choice.profile==='ajing-natural-v3')$('tts-mode').textContent='阿鲸 · 温软俏皮自然语气试音';
 }
 if(isDoubaoVoice($('voice').value))$('tts-mode').textContent=voiceLabel($('voice').value)+(doubaoConfigured?'':'（待连接）');
 else if(isDeepseekVoice($('voice').value))$('tts-mode').textContent=voiceLabel($('voice').value)+(deepseekVoiceReady?'':'（待连接）');
}catch{}}
function saveVoiceChoice(){
 const voice=getVoice($('voice').value);if(!voice)return;
 const previous=readVoiceChoice(),profile=isDoubaoVoice(voice.id)||isDeepseekVoice(voice.id)?'clean':previous?.voice===voice.id&&['clean','ajing-soft-v1','ajing-talk-v2','ajing-natural-v3'].includes(previous.profile)?previous.profile:voice.profile;
 try{localStorage.setItem(VOICE_CHOICE_KEY,JSON.stringify({voice:voice.id,style:$('voice-style').value,profile,pitch:0,id:voice.id}));}catch{toast('音色已切换，但浏览器未允许保存。');}
 const ready=voice.provider==='doubao'?doubaoConfigured:voice.provider==='deepseek'?deepseekVoiceReady:true;
 $('tts-mode').textContent=voiceLabel(voice.id)+(!ready?'（待连接）':' · 待试听确认');
}
const voiceSettings=mountVoiceSettings({container:$('voice-config-panel'),onChange:status=>{voiceConfigurationRevision++;renderVoiceChoices(status.configured===true);applyVoiceChoice();}});
$('voice-config-open').addEventListener('click',openVoiceSettings);
$('settings').addEventListener('close',()=>voiceSettings.clearInputs());
$('voice').addEventListener('change',saveVoiceChoice);$('voice-style').addEventListener('change',saveVoiceChoice);
renderVoiceChoices(false);applyVoiceChoice();
window.addEventListener('storage',e=>{if(e.key===VOICE_CHOICE_KEY){applyVoiceChoice();void health();}});
if(new URL(window.location?.href||'http://localhost/').searchParams.get('settings')==='voice')openVoiceSettings();

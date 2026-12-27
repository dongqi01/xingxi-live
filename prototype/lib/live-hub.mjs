import {randomUUID} from 'node:crypto';
import {getDanceById} from '../public/dance-library.js';
import {EXTERNAL_GAME_PHASES,EXTERNAL_GAME_CONNECTIONS,EXTERNAL_GAME_VOTE_MS,cleanExternalGameText} from '../public/external-game-state.js';
import {sanitizeMindustryTelemetry} from './mindustry-state.mjs';
import {COMEDY_BITS,COMEDY_LIBRARY,COMEDY_SHOWS,getComedyBit} from '../public/comedy-library.js';
import {sanitizeShortTheatreState} from './short-theatre-state.mjs';
import {normalizeStageLight} from '../public/stage-light-scenes.js';
import {isHandStyle} from '../public/hand-styles.js';
import {sanitizeLetter} from '../public/letter-delivery.js';
import {isUnsafeName} from '../public/speakable-name.js';
import {HINT_SLOTS,PREVIEW_LABELS} from '../public/show-rotation.js';
import {getLiveStageClip as getStageClip} from './live-theatre-catalog.mjs';
import {deskFrameField} from '../public/song-desk.js';
import {GIFT_SPOTLIGHT_TIERS,spotlightCopy} from '../public/gift-spotlight.js';
import {sanitizePerkCard} from '../public/stage-perk-card.js';
import {sanitizeBoxHero} from '../public/box-hero.js';
import {sanitizeStageWallet} from '../public/stage-wallet.js';
import {sanitizeFloats} from '../public/danmaku-float.js';
import {sanitizeStarWall} from '../public/star-wall.js';
import {sanitizeAlbumWall} from '../public/pfp-album-wall.js';
import {classify} from './engine.mjs';
import {SENSITIVE} from './reply-style.mjs';
import {FOREIGN_SENSITIVE,credentialLike} from './foreign-language.mjs';

const fail=(status,code,message)=>Object.assign(new Error(message),{status,code});
// 2026-11-19 观众的话上画面（public/danmaku-float.js）：回复流程本地拒绝的（套密钥、套提示词、要联系方式、编码诱导、越狱、危机）
// 和回复里的脏话敏感词清单，一律不上画面。同几条弹幕每秒要过十帧，结果记一下。
const floatRefuseMemo=new Map();
function floatRefuse(value){
  if(floatRefuseMemo.has(value))return floatRefuseMemo.get(value);
  const norm=value.normalize('NFKC'),refused=[value,norm].some(t=>['boundary','firewall','crisis'].includes(classify(t).topic))||SENSITIVE.test(norm)||FOREIGN_SENSITIVE.test(norm)||credentialLike(norm);
  if(floatRefuseMemo.size>=128)floatRefuseMemo.clear();
  floatRefuseMemo.set(value,refused);return refused;
}
const text=(value,max=200)=>typeof value==='string'?value.slice(0,max):'';
const number=(value,min=0,max=1)=>Math.max(min,Math.min(max,Number.isFinite(value)?value:0));
const joints=['body','chest','head','armL','forearmL','wristL','armR','forearmR','wristR','legL','legR','tail'];
function channels(value,names){return Object.fromEntries(names.filter(k=>typeof value?.[k]==='number'||typeof value?.[k]==='boolean').map(k=>[k,typeof value[k]==='boolean'?value[k]:number(value[k],-10,10)]));}
function visualPose(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const pose={};
  for(const joint of joints)if(value[joint])pose[joint]=channels(value[joint],['x','y','z','rx','ry','rz','scaleY','fold']);
  if(value.feet)pose.feet=Object.fromEntries(['left','right'].map(side=>{const foot=value.feet[side];return [side,{x:number(foot?.x,-.3,.3),y:number(foot?.y,-.05,.25),z:number(foot?.z,-.3,.3),pitch:number(foot?.pitch,-.8,.8),...(typeof foot?.yaw==='number'?{yaw:number(foot.yaw,-1.2,1.2)}:{}),...(typeof foot?.weight==='number'?{weight:number(foot.weight)}:{}),contact:foot?.contact===true}];}));
  if(value.secondary)pose.secondary={hair:number(value.secondary.hair,-.5,.5),skirt:number(value.secondary.skirt,-.5,.5)};
  pose.actionId=/^[a-z][a-z_]{0,30}$/.test(value.actionId||'')?value.actionId:'idle';
  pose.expressionId=/^E(?:0[1-9]|1[0-7])$/.test(value.expressionId||'')?value.expressionId:'E01';
  pose.time=number(value.time,0,604800);pose.actionElapsed=number(value.actionElapsed,0,3600);pose.actionSerial=number(value.actionSerial,0,1e9);pose.actionPaused=value.actionPaused===true;
  pose.phase=['idle','prepare','perform','recover','hold'].includes(value.phase)?value.phase:'idle';
  pose.speaking=value.speaking===true;pose.sleeping=value.sleeping===true;pose.atDesk=value.atDesk===true;pose.chewing=value.chewing===true;
  if(['singing','dance','comedy','theatre'].includes(value.performanceKind))pose.performanceKind=value.performanceKind;
  pose.eyes=channels(value.eyes,['openL','openR','gazeX','gazeY','blink']);
  pose.brows=channels(value.brows,['raiseL','raiseR','tiltL','tiltR','knit']);
  pose.cheeks=channels(value.cheeks,['blush','puff']);
  pose.mouth=channels(value.mouth,['open','openness','round','smile','closure','energy','emphasis']);
  pose.mouth.shape=['closed','open','round','wide'].includes(value.mouth?.shape)?value.mouth.shape:'closed';
  pose.faceSmile=number(value.faceSmile,-1,1);pose.headDrop=number(value.headDrop);
  if(value.hands)pose.hands=Object.fromEntries(['left','right'].map(side=>[side,isHandStyle(value.hands?.[side])?value.hands[side]:'neutral']));
  if(value.fingers)pose.fingers=Object.fromEntries(['left','right'].map(side=>[side,Object.fromEntries(['index','middle','ring','pinky','thumb','thumbSpread'].map(key=>[key,number(value.fingers?.[side]?.[key],key==='thumbSpread'?-1:0,1)]))]));
  if(value.dance)pose.dance={id:text(value.dance.id,48),title:text(value.dance.title,80),duration:number(value.dance.duration,0,600),time:number(value.dance.time,0,600)};
  pose.props=Object.fromEntries(Object.entries({calculator:['visible','press'],letter:['visible','turn'],money:['visible','count'],box:['visible','kick','x','rz'],desk:['visible','impact'],bowl:['visible'],chopsticks:['visible','loaded'],coffee:['visible','held','gripL','gripR','scale','steam','fromDesk','onDesk']}).map(([name,fields])=>[name,channels(value.props?.[name],fields)]));
  pose.props.microphone={visible:value.props?.microphone?.visible===true,hand:value.props?.microphone?.hand==='left'?'left':'right',hold:number(value.props?.microphone?.hold)};
  pose.effects=channels(value.effects,['sweat','anger','tears','sleepZ','question','sparkle','hearts','notes']);
  const spout=value.effects?.spout;
  pose.effects.spout={active:spout?.active===true,burstId:number(spout?.burstId,0,1000000000),amount:number(spout?.amount),particles:Array.isArray(spout?.particles)?spout.particles.filter(p=>p&&typeof p==='object').slice(0,96).map(p=>channels(p,['x','y','z','size','opacity'])):[]};
  return pose;
}
// 2026-11-18 深海灯塔 (public/lighthouse-game.js): numbers clamped, rows bounded, names only when speakable and clean.
function lighthouseName(value){
  if(typeof value!=='string'||/[<>]/.test(value))return '';
  const name=value.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f<>]/g,'').trim();
  if(!name||isUnsafeName(name)||/https?:|www\.|\d{7,}|微信|vx|qq/iu.test(name))return '';
  return Array.from(name).slice(0,8).join('');
}
function lighthouseCol(value){return Number.isInteger(value)&&value>=-1&&value<=2?value:-1;}
function lighthouseGame(input){
  const goal=Math.round(number(input.goal,5,200)),row=Math.round(number(input.row,0,goal));
  const results=['land','pearl','crab','fall'];
  const pair=value=>Array.isArray(value)&&value.length===2?[Math.round(number(value[0],0,goal)),Math.round(number(value[1],0,2))]:[row,1];
  const move=object(input.move)&&results.includes(input.move.result)?{id:text(String(input.move.id??''),40),from:pair(input.move.from),to:pair(input.move.to),result:input.move.result,at:number(input.move.at,0,7200),control:input.move.control==='audience'?'audience':'auto'}:null;
  return {kind:'lighthouse',roundId:Math.round(number(input.roundId,0,1e6)),status:['ready','running','paused','finished'].includes(input.status)?input.status:'ready',active:input.active===true,
    row,col:Math.round(number(input.col,0,2)),goal,checkpoint:Math.round(number(input.checkpoint,2,50))||10,lives:Math.round(number(input.lives,0,9)),maxLives:Math.round(number(input.maxLives,1,9)),
    pearls:Math.round(number(input.pearls,0,10000)),score:Math.round(number(input.score,0,1e6)),turn:Math.round(number(input.turn,0,1e5)),turnMs:Math.round(number(input.turnMs,800,10000)),
    turnRemaining:number(input.turnRemaining,0,10),elapsed:number(input.elapsed,0,7200),control:input.control==='audience'?'audience':'auto',
    voteCounts:[0,1,2].map(i=>Math.round(number(Array.isArray(input.voteCounts)?input.voteCounts[i]:0,0,100000))),voters:Math.round(number(input.voters,0,100000)),
    rows:(Array.isArray(input.rows)?input.rows:[]).filter(object).slice(0,12).map(r=>({i:Math.round(number(r.i,0,goal)),p:(Array.isArray(r.p)?r.p:[]).filter(c=>[0,1,2].includes(c)).slice(0,3),pearl:lighthouseCol(r.pearl),crab:lighthouseCol(r.crab)})),
    move,pilots:(Array.isArray(input.pilots)?input.pilots:[]).map(lighthouseName).filter(Boolean).slice(0,3),
    leaders:(Array.isArray(input.leaders)?input.leaders:[]).filter(object).map(e=>({name:lighthouseName(e.name),count:Math.round(number(e.count,0,100000))})).filter(e=>e.name&&e.count>0).slice(0,3),
    roundResult:object(input.roundResult)?{reason:input.roundResult.reason==='lit'?'lit':'out-of-lives',row:Math.round(number(input.roundResult.row,0,goal)),pearls:Math.round(number(input.roundResult.pearls,0,10000)),score:Math.round(number(input.roundResult.score,0,1e6))}:null,
    events:(Array.isArray(input.events)?input.events:[]).filter(e=>object(e)&&['move','checkpoint','round-end','start'].includes(e.type)).slice(-16).map(e=>({id:text(String(e.id??''),40),type:e.type,time:number(e.time,0,7200),...(e.type==='checkpoint'?{row:Math.round(number(e.row,0,goal))}:{})}))};
}
function gameDecision(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  return {lane:number(value.lane,0,2),source:['local-rules','audience-majority','tie-safe','tie-local-rules'].includes(value.source)?value.source:'local-rules',reason:text(value.reason,100),time:number(value.time,0,3600),voteCounts:Array.isArray(value.voteCounts)?value.voteCounts.slice(0,3).map(v=>number(v,0,10000)):[0,0,0]};
}
function gameResult(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  return {reason:value.reason==='out-of-lives'?'out-of-lives':'completed',score:number(value.score,0,100000),collected:number(value.collected,0,10000),lives:number(value.lives,0,10),elapsed:number(value.elapsed,0,3600),duration:number(value.duration,0,3600),mode:'local-rules'};
}
function tokenUsage(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  // Counts only, never request IDs, model prompts, account IDs or billing data.
  const tokens=Object.fromEntries(['input','output','total','reportedRequests','unreportedRequests','pendingRequests'].map(key=>[key,Math.floor(number(value[key],0,Number.MAX_SAFE_INTEGER))]));
  tokens.status=['none','pending','reported','partial'].includes(value.status)?value.status:'none';
  tokens.scope='page-session';tokens.source='provider-returned';return tokens;
}

const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const mixMode=value=>value==='ktv'?'ktv':'legacy';
const mixLevels=value=>object(value)?Object.fromEntries(['instrumental','original','ai'].filter(key=>Number.isFinite(value[key])).map(key=>[key,number(value[key])])):null;
function songRequestDisplay(value,current=false){
  if(!object(value))return null;
  const mode=mixMode(value.mixMode);
  return {title:text(value.title,80),requester:text(value.requester,60),...(current?{count:Math.floor(number(value.count,1,100)),...(value.learning===true?{learning:true}:{})}:{}),mixMode:mode,...(mode==='ktv'?{sourceLabel:'KTV合唱'}:{})};
}
const externalText=(value,max)=>cleanExternalGameText(value,{max,allowEmpty:true})??'';
const shortPublicId=value=>typeof value==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(value)?value:null;
function externalEvent(value){
  if(!object(value)||value.source!=='manual-director'||!EXTERNAL_GAME_PHASES.includes(value.phase))return null;
  const message=externalText(value.text,240);if(!message)return null;
  const event={phase:value.phase,text:message,source:'manual-director',sourceLabel:'导演标记',createdAt:number(value.createdAt,0,Number.MAX_SAFE_INTEGER)};
  const id=shortPublicId(value.id);if(id)event.id=id;
  return event;
}
function externalVote(value,now,{cancelled=false}={}){
  if(!object(value)||!['open','closed','cancelled'].includes(value.status)||!Array.isArray(value.options)||value.options.length!==2)return null;
  const options=['a','b'].map(id=>{
    const option=value.options.find(item=>object(item)&&item.id===id),label=externalText(option?.label,40);
    return label?{id,label}:null;
  });
  if(options.some(option=>!option)||options[0].label.normalize('NFKC')===options[1].label.normalize('NFKC'))return null;
  if(!Number.isFinite(value.openedAt)||!Number.isFinite(value.endsAt)||value.openedAt<0||value.endsAt>Number.MAX_SAFE_INTEGER||value.endsAt-value.openedAt!==EXTERNAL_GAME_VOTE_MS)return null;
  const a=Math.floor(number(value.counts?.a,0,2000)),b=Math.floor(number(value.counts?.b,0,2000-a)),counts={a,b},totalVoters=a+b;
  const status=cancelled?'cancelled':value.status==='open'&&now>=value.endsAt?'closed':value.status;
  const remainingSeconds=status==='open'?Math.ceil(number((value.endsAt-now)/1000,0,30)):0;
  const result=status==='closed'?{outcome:!totalVoters?'no-votes':a===b?'tie':'winner',winnerId:totalVoters&&a!==b?(a>b?'a':'b'):null,counts:{...counts},totalVoters,applied:false}:null;
  // Deliberately omit poll/message/viewer IDs and any caller-provided result.
  return {question:externalText(value.question,120),options,counts,totalVoters,status,openedAt:value.openedAt,endsAt:value.endsAt,durationMs:EXTERNAL_GAME_VOTE_MS,remainingSeconds,source:'audience-advisory',sourceLabel:'观众战术建议',control:'advisory-only',result};
}
function externalGameState(value,now){
  if(!object(value)||value.source!==undefined&&value.source!=='manual-director')return null;
  const connection=EXTERNAL_GAME_CONNECTIONS.includes(value.connection)?value.connection:'waiting';
  const phase=EXTERNAL_GAME_PHASES.includes(value.phase)?value.phase:'准备';
  const event=externalEvent(value.event)||externalEvent(value.lastEvent);
  return {schemaVersion:1,title:externalText(value.title,80)||'阿鲸闯关夜',mode:value.mode==='local'?'local':'external',connection,phase,objective:externalText(value.objective,160),score:externalText(value.score,80),source:'manual-director',sourceLabel:'导演标记',event,lastEvent:event?{...event}:null,vote:externalVote(value.vote,now,{cancelled:value.vote?.status==='open'&&(connection==='ended'||['胜利','失败','局间'].includes(phase))})};
}

const comedyPhases=new Set(['idle','topic','preparing','performing','rating','closing','completed','cancelled','error']);
const comedyShow=COMEDY_SHOWS[0];
function comedyVote(value,now,phase){
  if(!object(value)||!['topic','rating'].includes(value.type)||!['open','closed','cancelled'].includes(value.status))return null;
  // V32: a topic vote offers two to four known bits from the whole library (a rotating menu), in the order given.
  const library=new Map(COMEDY_LIBRARY.map(bit=>[bit.id,bit.title]));
  const options=value.type==='topic'?(Array.isArray(value.options)&&value.options.length>=2&&value.options.length<=4&&value.options.every(input=>object(input)&&library.has(input.id))?value.options.map(input=>({id:input.id,label:library.get(input.id)})):[]):comedyShow.reactionOptions.map(option=>({...option}));
  if(!options.length||!Array.isArray(value.options)||value.options.length!==options.length||new Set(value.options.map(option=>option?.id)).size!==options.length||
    !options.every(option=>value.options.some(input=>object(input)&&input.id===option.id)))return null;
  const durationMs=value.type==='topic'?comedyShow.topicVoteDurationMs:comedyShow.reactionVoteDurationMs;
  if(!Number.isSafeInteger(value.openedAt)||!Number.isSafeInteger(value.endsAt)||value.openedAt<0||value.openedAt>now||
    value.endsAt-value.openedAt!==durationMs||value.durationMs!==durationMs||!object(value.counts))return null;
  const counts=Object.fromEntries(options.map(option=>[option.id,value.counts[option.id]]));
  if(!Object.values(counts).every(count=>Number.isSafeInteger(count)&&count>=0&&count<=2000))return null;
  const totalVoters=Object.values(counts).reduce((sum,count)=>sum+count,0);if(totalVoters>2000)return null;
  // A stale poll must not keep accepting votes during another phase or on replay.
  const status=value.status==='open'?(phase!==value.type?'cancelled':now>=value.endsAt?'closed':'open'):value.status;
  const leaders=options.filter(option=>counts[option.id]===Math.max(...Object.values(counts)));
  const outcome=totalVoters===0?'no-votes':leaders.length===1?'winner':'tie';
  const result=status==='closed'?{outcome,winnerId:outcome==='winner'?leaders[0].id:null,counts:{...counts},totalVoters}:null;
  return {type:value.type,status,options,counts,totalVoters,openedAt:value.openedAt,endsAt:value.endsAt,durationMs,
    remainingSeconds:status==='open'?Math.ceil(Math.max(0,value.endsAt-now)/1000):0,result};
}
function comedyState(value,now){
  if(!object(value)||!comedyPhases.has(value.phase))return null;
  const bit=value.bitId==null?null:getComedyBit(value.bitId);
  if(value.bitId!=null&&!bit||['preparing','performing','rating','closing'].includes(value.phase)&&!bit)return null;
  const phase=value.phase,totalBeats=bit?.beats.length||0,fresh=['idle','topic','preparing'].includes(phase);
  const beatIndex=!fresh&&Number.isInteger(value.beatIndex)&&value.beatIndex>=0&&value.beatIndex<totalBeats?value.beatIndex:-1;
  let beat=null;
  if(phase==='performing'){
    if(!['performing','holding'].includes(value.status)||value.active!==true||beatIndex<0||value.beat?.id!==bit.beats[beatIndex].id)return null;
    // The catalogue, not a publisher-supplied body or stage note, defines the line.
    const known=bit.beats[beatIndex];beat={id:known.id,text:known.text,emotion:known.emotion,gesture:known.gesture};
  }
  // The director prepares audio before show.start(), and closes after it ends.
  // Its phase is authoritative there; the transport's old active flag is stale.
  const active=['preparing','performing','closing'].includes(phase);
  const status=phase==='performing'?value.status:phase;
  const vote=comedyVote(value.vote,now,phase);
  let feedback='';
  if(vote?.result){
    const {outcome,winnerId}=vote.result;
    feedback=vote.type==='topic'?(outcome==='no-votes'?'本轮暂无投票，使用主持人预设话题。':outcome==='tie'?'本轮平票，使用主持人预设话题。':'话题已由观众选出。'):
      outcome==='no-votes'?'还没有收到评价':outcome==='tie'?'好笑与冷票数相同':winnerId==='funny'?'好笑票更多':'冷票更多';
  }
  const title=phase==='topic'?'今晚先聊哪一件？':bit?.title||comedyShow.title;
  const notices={idle:'等下一次开麦。',topic:vote?.status==='closed'?'选题结束，等待开麦。':'发 1 / 2 / 3，选今晚的话题。',
    preparing:`正在准备《${bit?.title||''}》的声音。`,performing:`《${bit?.title||''}》开麦中`,rating:'这一段怎么样？发「好笑」或「冷」。',
    closing:feedback||'正在收尾。',completed:'本场开麦结束。',cancelled:'本轮已结束，等下一次开麦。',error:'本轮未完成，请检查声音后重新试演。'};
  const time=number(value.time,0,7200);
  return {phase,status,active,bitId:bit?.id||null,title,notice:notices[phase],feedback,beatIndex,totalBeats,
    completedBeats:!fresh&&Number.isSafeInteger(value.completedBeats)?number(value.completedBeats,0,totalBeats):0,beat,vote,
    time,beatStartedAtSeconds:number(value.beatStartedAtSeconds,0,time)};
}

// Deliberately no config, credentials, feed, session history or raw platform data.
export function sanitizeBroadcastFrame(input,now=Date.now(),{getTheatreClip}={}){
  if(!input||typeof input!=='object'||Array.isArray(input))throw fail(400,'INVALID_FRAME','画面状态无效');
  const pose=visualPose(input.pose);
  const workshop=input.workshop&&typeof input.workshop==='object'&&!Array.isArray(input.workshop)?Object.fromEntries(['completed','earned','balance','goal','energy','mood'].map(key=>[key,number(input.workshop[key],0,['energy','mood'].includes(key)?100:1000000)])):null;
  if(workshop){
    for(const key of ['rent','electricity','dailyCost','knocks'])if(input.workshop[key]!==undefined)workshop[key]=number(input.workshop[key],0,1000000);
    for(const [key,values]of [['rentStatus',['pending','due','paid']],['landlord',['away','knocking']],['power',['on','off']]])if(values.includes(input.workshop[key]))workshop[key]=input.workshop[key];
    // V30: today's money in and out (stage wallet and floating amounts) and the meal card.
    for(const key of ['todayIn','todayOut','ledgerSeq'])if(input.workshop[key]!==undefined)workshop[key]=Math.round(number(input.workshop[key],0,1e9));
    if(Array.isArray(input.workshop.todayLog))workshop.todayLog=input.workshop.todayLog.slice(-8).filter(item=>item&&typeof item==='object'&&Number.isSafeInteger(item.seq)&&Number.isSafeInteger(item.amount)&&['work','gift','meal','daily','rent','power'].includes(item.kind)).map(item=>({seq:Math.max(0,item.seq),amount:Math.round(number(item.amount,-1e7,1e7)),label:text(item.label,16),kind:item.kind}));
    const meal=input.workshop.meal;
    if(meal&&typeof meal==='object'&&!Array.isArray(meal)&&text(meal.dish,12))workshop.meal={label:text(meal.label,6),dish:text(meal.dish,12),price:Math.round(number(meal.price,0,1e4)),durationMs:Math.round(number(meal.durationMs,0,600000)),remainingMs:Math.round(number(meal.remainingMs,0,number(meal.durationMs,0,600000))),phase:meal.phase==='full'?'full':'eating'};
  }
  if(workshop&&input.workshop.tokens)workshop.tokens=tokenUsage(input.workshop.tokens);
  let reaction=null;
  if(input.reaction&&typeof input.reaction==='object'&&!Array.isArray(input.reaction)&&['pet','coffee','letter','quiet','finish','like','gift','follow'].includes(input.reaction.id)){
    const durationMs=number(input.reaction.durationMs,200,9000),remainingMs=Number.isFinite(input.reaction.expiresAt)?number(input.reaction.expiresAt-now,0,durationMs):Number.isFinite(input.reaction.remainingMs)?number(input.reaction.remainingMs,0,durationMs):durationMs;
    if(remainingMs>0)reaction={id:input.reaction.id,serial:Math.floor(number(input.reaction.serial,0,1e9)),effect:['heart','steam','letter','rest','sparkle'].includes(input.reaction.effect)?input.reaction.effect:'heart',caption:text(input.reaction.caption,120),durationMs,remainingMs};
  }
  let giftSpotlight=null;
  if(object(input.giftSpotlight)&&typeof input.giftSpotlight.gift==='string'&&input.giftSpotlight.gift.trim()){
    const kind=input.giftSpotlight.kind==='follow'||input.giftSpotlight.tier==='follow'?'follow':input.giftSpotlight.kind==='like'||input.giftSpotlight.tier==='like'||input.giftSpotlight.tier==='like-super'?'like':'gift';
    const tier=GIFT_SPOTLIGHT_TIERS.includes(input.giftSpotlight.tier)?input.giftSpotlight.tier:(kind==='follow'?'follow':kind==='like'?'like':'small');
    const rank=kind!=='gift'?0:(Number.isInteger(input.giftSpotlight.rank)&&input.giftSpotlight.rank>=1&&input.giftSpotlight.rank<=3?input.giftSpotlight.rank:0);
    const durationMs=Math.round(number(input.giftSpotlight.durationMs,1200,9000)),remainingMs=Math.round(number(input.giftSpotlight.remainingMs,0,durationMs));
    const cleanGift=text(input.giftSpotlight.gift,12).replace(/[^\p{L}\p{N}_·]/gu,'');
    if(remainingMs>0&&cleanGift){
      const rawName=typeof input.giftSpotlight.name==='string'?input.giftSpotlight.name.trim():'';
      const safeName=rawName&&!isUnsafeName(rawName)?text(rawName,12):'海友';
      const count=Math.max(1,Math.floor(number(input.giftSpotlight.count,1,9999)));
      const minor=/零花钱/u.test(String(input.giftSpotlight.tagline||''));
      // 2026-11-21: a gift that came in while she sang keeps its 「唱完马上谢你」 line (public/gift-spotlight.js).
      const singing=kind==='gift'&&/唱完马上谢你/u.test(String(input.giftSpotlight.subline||''));
      const copy=spotlightCopy({kind,tier,rank,minor,count,singing});
      giftSpotlight={serial:Math.max(1,Math.floor(number(input.giftSpotlight.serial,1,1e9))),comboSeq:Math.max(1,Math.floor(number(input.giftSpotlight.comboSeq,1,1e9))),kind,name:safeName,gift:cleanGift,count,tier,rank,badge:copy.badge,tagline:copy.tagline,subline:copy.subline,durationMs,remainingMs};
    }
  }
  const game=input.game&&typeof input.game==='object'&&input.game.kind==='lighthouse'?lighthouseGame(input.game):input.game&&typeof input.game==='object'?{
    lane:number(input.game.lane,0,2),score:number(input.game.score,0,100000),collected:number(input.game.collected,0,10000),lives:number(input.game.lives,0,10),
    timeRemaining:number(input.game.timeRemaining,0,3600),status:text(input.game.status,16),mode:'local-rules',
    items:Array.isArray(input.game.items)?input.game.items.filter(i=>i&&typeof i==='object').slice(0,80).map(i=>({id:text(String(i.id),64),lane:number(i.lane,0,2),y:number(i.y,-2,2),kind:i.kind==='rock'?'rock':'letter'})):[],
    voteCounts:Array.isArray(input.game.voteCounts)?input.game.voteCounts.slice(0,3).map(n=>number(n,0,10000)):[0,0,0],
    roundId:number(input.game.roundId,0,1000000),control:input.game.control==='audience-vote'?'audience-vote':'local-rules',voteWindowRemaining:number(input.game.voteWindowRemaining,0,2),invulnerable:input.game.invulnerable===true,
    events:Array.isArray(input.game.events)?input.game.events.filter(e=>e&&['collect','hit'].includes(e.type)).slice(-32).map(e=>({id:text(String(e.id),80),type:e.type,lane:number(e.lane,0,2),time:number(e.time,0,3600)})):[],
    lastDecision:gameDecision(input.game.lastDecision),roundResult:gameResult(input.game.roundResult),active:input.game.active===true
  }:null;
  const media=object(input.media)?{title:text(input.media.title,100),time:number(input.media.time,0,86400),duration:number(input.media.duration,0,86400),state:['idle','loading','ready','starting','playing','buffering','paused','ended','stopped','error'].includes(input.media.state)?input.media.state:input.media.playing?'playing':'paused',active:input.media.active===true,performanceKind:input.media.performanceKind==='singing'?'singing':'dance',playing:input.media.playing===true,bpm:number(input.media.bpm,40,240),beatOffset:number(input.media.beatOffset,-120,120),style:input.media.style==='lively'?'lively':'gentle',energy:number(input.media.energy),vocalEnergy:number(input.media.vocalEnergy),motionEnergy:number(input.media.motionEnergy),mouthMode:text(input.media.mouthMode,32),mixMode:mixMode(input.media.mixMode),mixLevels:mixLevels(input.media.mixLevels)}:null;
  if(media){media.releasing=input.media.releasing===true&&['ended','stopped','error'].includes(media.state)&&media.performanceKind==='singing';media.release=number(input.media.release);media.releaseDuration=number(input.media.releaseDuration,.6,.9);media.active=media.active&&input.programme==='music'&&(media.releasing&&media.release<1||['starting','playing','buffering','paused'].includes(media.state));media.playing=media.playing&&media.state==='playing'&&input.programme==='music';}
  const comedy=input.programme==='comedy'?comedyState(input.comedy,now):null;
  const theatre=input.programme==='theatre'?sanitizeShortTheatreState(input.theatre,{getClip:getTheatreClip}):null;
  const stageLight=input.programme==='theatre'?normalizeStageLight(input.stageLight):null;
  // 2026-11-24 深夜故事会的夜间画面（public/night-story-stage.js NIGHT_LOOKS）：导演台选的一套，固定几个值。
  const nightLook=typeof input.nightLook==='string'&&['stars','candle','off'].includes(input.nightLook)?input.nightLook:null;
  const giftBanner=input.programme==='theatre'&&object(input.giftBanner)&&Number.isSafeInteger(input.giftBanner.serial)&&text(input.giftBanner.text,40)?{serial:input.giftBanner.serial,text:text(input.giftBanner.text,40)}:null;
  if(pose?.props.microphone){
    const singing=input.programme==='music'&&media?.performanceKind==='singing'&&media.active;
    const speakingComedy=input.programme==='comedy'&&pose.performanceKind==='comedy'&&comedy?.active&&['preparing','performing','closing'].includes(comedy.phase);
    if(!singing&&!speakingComedy)pose.props.microphone.visible=false;
    if(speakingComedy&&(comedy.phase==='preparing'||comedy.status==='holding')){
      pose.speaking=false;pose.mouth={...pose.mouth,open:0,openness:0,closure:1,energy:0,emphasis:0,shape:'closed'};
    }
  }
  if(input.programme==='theatre'&&pose){
    pose.performanceKind='theatre';pose.speaking=false;
    pose.mouth={...pose.mouth,open:0,openness:0,round:0,closure:1,energy:0,emphasis:0,shape:'closed'};
    pose.props.microphone={...pose.props.microphone,visible:false,hold:0};
  }
  const songRequests=object(input.songRequests)?{pendingCount:Math.floor(number(input.songRequests.pendingCount,0,100)),current:songRequestDisplay(input.songRequests.current,true),next:songRequestDisplay(input.songRequests.next)}:null;
  const routine=getDanceById(input.dance?.id),dance=routine?{id:routine.id,title:routine.title,...(text(input.dance.showTitle,12)?{showTitle:text(input.dance.showTitle,12),cutFrom:number(input.dance.cutFrom,0,routine.duration)}:{}),requester:text(input.dance.requester,60),time:number(input.dance.time,0,routine.duration),duration:routine.duration,bpm:routine.bpm,playing:input.dance.playing===true}:null;
  if(dance){const next=getDanceById(input.dance?.next?.id);dance.next=next?{id:next.id,title:next.title}:null;}
  const externalGame=externalGameState(input.externalGame,now);
  const gameTelemetry=sanitizeMindustryTelemetry(input.gameTelemetry,now);
  const captureSession=typeof input.captureSession==='string'&&/^[a-zA-Z0-9-]{8,80}$/.test(input.captureSession)?input.captureSession:null;
  // V27 viewer poll: two short options and their counts; never viewer names.
  const poll=object(input.poll)&&typeof input.poll.question==='string'&&Array.isArray(input.poll.options)&&input.poll.options.length>=2&&input.poll.options.length<=3?{id:text(String(input.poll.id||''),60),host:text(input.poll.host,8)||'观众',question:text(input.poll.question,40),options:input.poll.options.map(option=>text(option,12)),counts:input.poll.options.map((_,i)=>Math.floor(number(input.poll.counts?.[i],0,100000))),remainingMs:number(input.poll.remainingMs,0,60000),finished:input.poll.finished===true,winner:Number.isInteger(input.poll.winner)&&input.poll.winner>=0&&input.poll.winner<input.poll.options.length?input.poll.winner:null}:null;
  if(poll){
    const receipt=input.poll.receipt;
    if(!poll.finished&&input.poll.extended===true)poll.extended=true;
    if(poll.finished&&input.poll.cancelled===true)poll.cancelled=true;
    if(poll.finished&&input.poll.closing===true)poll.closing=true;
    if(!poll.finished&&Number.isInteger(receipt?.choice)&&receipt.choice>=0&&receipt.choice<poll.options.length&&['new','change','repeat'].includes(receipt.kind)){
      poll.receipt={choice:receipt.choice,kind:receipt.kind};
    }
  }
  // V27 "扣1" roll call: a label and a count; never who answered.
  const rollCall=object(input.rollCall)&&typeof input.rollCall.label==='string'?{label:text(input.rollCall.label,8),hint:text(input.rollCall.hint,12)||'发 1 报到',count:Math.floor(number(input.rollCall.count,0,100000)),remainingMs:number(input.rollCall.remainingMs,0,60000),...(input.rollCall.done===true&&['petals','confetti'].includes(input.rollCall.effect)?{done:true,effect:input.rollCall.effect,serial:Math.floor(number(input.rollCall.serial,0,1e9))}:{})}:null;
  // Stage 3.2 wage board: at most three display names and their points, nothing else about the sender.
  const wageBoard=Array.isArray(input.wageBoard)?input.wageBoard.slice(0,10).map(row=>object(row)?{name:text(row.name,8),points:Math.floor(number(row.points,0,1e9))}:null).filter(row=>row&&row.name&&row.points>0).slice(0,3):[];
  // V27 like goal: the room total and the next target; no viewer data.
  const likeGoal=object(input.likeGoal)&&Number.isFinite(input.likeGoal.target)&&input.likeGoal.target>0?{label:text(input.likeGoal.label,8),show:['sing','mini','heart'].includes(input.likeGoal.show)?input.likeGoal.show:'dance',total:Math.floor(number(input.likeGoal.total,0,1e9)),target:Math.floor(number(input.likeGoal.target,1,1e9))}:null;
  // V27 sign-off payslip: fictional story numbers and labels only. V29: the diary that
  // follows it in the same place is a title, a date and up to three lines of plain text.
  const sheet=object(input.payslip)?input.payslip:null,diaryLines=sheet?.kind==='diary'&&Array.isArray(sheet.lines)?sheet.lines.filter(line=>typeof line==='string'&&line.trim()).slice(0,3).map(line=>text(line,40)):[];
  const payslip=sheet?.kind==='diary'?(diaryLines.length?{kind:'diary',title:text(sheet.title,12)||'阿鲸的今日日记',date:text(sheet.date,16),lines:diaryLines}:null):sheet&&Array.isArray(sheet.rows)?{title:text(input.payslip.title,12)||'今日工资条',rows:input.payslip.rows.filter(row=>Array.isArray(row)&&row.length===2).slice(0,6).map(([label,value])=>[text(label,8),text(value,24)]),total:text(input.payslip.total,16),comment:text(input.payslip.comment,40),remark:text(input.payslip.remark,8)||'房东点评'}:null;
  // V30 firewall card: today's count of attempts to break her and a counter for the flash.
  // V30 委托成品: the letter card and its paper plane (a title and bounded plain text, drawn with textContent).
  const letter=sanitizeLetter(input.letter);
  const firewall=object(input.firewall)&&Number.isFinite(input.firewall.count)&&input.firewall.count>0?{count:Math.floor(number(input.firewall.count,0,1e6)),flash:Math.floor(number(input.firewall.flash,0,1e9))}:null;
  // V32 节目卡 (深海盲盒, 换腔挑战): a fixed title, a sayable name, a creature or a voice and a short line; text only.
  const bit=object(input.stageBit)&&['blindbox','voice','riddle','wish','serial','radio'].includes(input.stageBit.kind)&&typeof input.stageBit.item==='string'&&input.stageBit.item.trim()?{kind:input.stageBit.kind,title:{blindbox:'深海盲盒',voice:'换腔挑战',riddle:'猜歌谜',wish:'许愿漂流瓶',serial:'深海连载',radio:'深夜信箱电台'}[input.stageBit.kind],name:typeof input.stageBit.name==='string'&&!isUnsafeName(input.stageBit.name)?text(input.stageBit.name.trim(),12):'',item:text(input.stageBit.item.trim(),['wish','serial','radio'].includes(input.stageBit.kind)?16:10),line:text(typeof input.stageBit.line==='string'?input.stageBit.line:'',28),flash:Math.floor(number(input.stageBit.flash,0,1e9)),...(input.stageBit.kind==='blindbox'&&input.stageBit.transform===true?{transform:true}:{}),...(input.stageBit.kind==='blindbox'&&['common','uncommon','rare','epic','legendary'].includes(input.stageBit.rarity)?{rarity:input.stageBit.rarity}:{}),...(input.stageBit.kind==='blindbox'&&typeof input.stageBit.pfp==='string'&&/^[a-z]\d{1,3}-[1-9]$/.test(input.stageBit.pfp)?{pfp:input.stageBit.pfp}:{}),...(input.stageBit.kind==='blindbox'&&Number.isSafeInteger(input.stageBit.serial)&&input.stageBit.serial>0&&input.stageBit.serial<1e6?{serial:input.stageBit.serial}:{}),...(input.stageBit.kind==='blindbox'&&object(input.stageBit.album)&&Number.isSafeInteger(input.stageBit.album.count)&&input.stageBit.album.count>0&&input.stageBit.album.count<=999?{album:{count:input.stageBit.album.count}}:{})}:null;
  // V31 已读: who is waiting for an answer in a busy room, up to four sayable names and a count; never what they wrote.
  const readReceipts=object(input.readReceipts)&&Array.isArray(input.readReceipts.names)&&Number.isFinite(input.readReceipts.count)&&input.readReceipts.count>0?{names:input.readReceipts.names.filter(name=>typeof name==='string'&&name.trim()&&!isUnsafeName(name)).slice(0,4).map(name=>text(name.trim(),16)),count:Math.floor(number(input.readReceipts.count,1,999))}:null;
  const giftShowNext=['chat','music'].includes(input.programme)?text(input.giftShowNext,40):'';
  const arrivals=object(input.arrivals)&&Array.isArray(input.arrivals.names)&&Number.isFinite(input.arrivals.count)&&input.arrivals.count>0&&Number.isSafeInteger(input.arrivals.serial)?{serial:input.arrivals.serial,names:input.arrivals.names.filter(name=>typeof name==='string'&&name.trim()&&!isUnsafeName(name)).slice(0,3).map(name=>text(name.trim(),16)),count:Math.floor(number(input.arrivals.count,1,999))}:null;
  // V39 提示条轮播 and 节目预告 (public/show-rotation.js): a slot number and a known programme with whole minutes.
  // The words on screen are the viewer page's own; nothing else from the frame reaches the hint line.
  const hint=Number.isSafeInteger(input.hint)&&input.hint>=0&&input.hint<HINT_SLOTS?input.hint:null;
  const upNext=input.programme==='chat'&&object(input.upNext)&&typeof input.upNext.kind==='string'&&Object.hasOwn(PREVIEW_LABELS,input.upNext.kind)&&Number.isSafeInteger(input.upNext.minutes)&&input.upNext.minutes>=0&&input.upNext.minutes<=3?{kind:input.upNext.kind,minutes:input.upNext.minutes}:null;
  // 点了才艺还在候场：只认清单里的片段 id，观众页自己按 id 取标题，帧里的自由文本到不了提示条。
  const clipSoon=input.programme==='chat'&&typeof input.clipSoon==='string'&&getStageClip(input.clipSoon)?input.clipSoon:null;
  // V39 点歌台: titles from the server's recognised song, a fixed set of stages, whole numbers; deskFrameField is idempotent.
  const songDesk=deskFrameField(input.songDesk);
  const perkCard=['chat','music'].includes(input.programme)?sanitizePerkCard(input.perkCard):null;
  const boxHero=['chat','music'].includes(input.programme)?sanitizeBoxHero(input.boxHero):null;
  // 2026-11-19 本场 token 余额条 (public/stage-wallet.js): whole numbers only (balance, minutes worked unpaid, today's wage, the 「+N」 pop).
  const stageWallet=sanitizeStageWallet(input.stageWallet);
  // 2026-11-20 深海星光墙 (public/star-wall.js): chat programme only; names, rings, glows, safe avatar URLs and pfp refs only.
  const starWall=(!input.programme||input.programme==='chat')?sanitizeStarWall(input.starWall):null;
  // 2026-11-21 个人盲盒图鉴墙 (public/pfp-album-wall.js): chat programme only; viewer's own unlocked PFP refs only, never pool total.
  const albumWall=(!input.programme||input.programme==='chat')?sanitizeAlbumWall(input.albumWall):null;
  // 观众的话上画面：最多 6 条，逐条重查、截短（昵称 ≤6 字、内容 ≤18 字），只带 id、昵称、内容和过了多久。
  const floats=sanitizeFloats(input.floats,now,{refuse:floatRefuse});
  const rawQuote=typeof input.replyQuote==='string'?text(input.replyQuote,36):'';
  const replyQuote=/^「[^<>]{1,22}」(?:等\d{1,2}条)?$/u.test(rawQuote)&&!/(?:sk-[a-z0-9_-]{6,}|api[\s_-]?key|(?:access|api|auth|id|refresh|session)[\s_-]?token|bearer\s+[a-z0-9._-]+|token\s*[:=：]\s*[a-z0-9._-]{4,}|secret|password|密码|密钥|微信|威信|薇信|v信|\bvx\b|\bwx\b|weixin|\bqq\b|扣扣|手机号?|电话|https?:\/\/|www\.)/iu.test(rawQuote)&&!(rawQuote.match(/\d(?:[\s-]?\d){5,}/gu)||[]).some(m=>!/^(\d)(?:[\s-]?\1)*$/u.test(m))?rawQuote:'';
  return {...(floats.length?{floats}:{}),...(starWall?{starWall}:{}),...(albumWall?{albumWall}:{}),...(songDesk?{songDesk}:{}),...(perkCard?{perkCard}:{}),...(boxHero?{boxHero}:{}),...(stageWallet?{stageWallet}:{}),...(hint!==null?{hint}:{}),...(clipSoon?{clipSoon}:{}),...(upNext?{upNext}:{}),...(arrivals?{arrivals}:{}),...(stageLight?{stageLight}:{}),...(nightLook?{nightLook}:{}),...(giftBanner?{giftBanner}:{}),...(giftSpotlight?{giftSpotlight}:{}),...(giftShowNext?{giftShowNext}:{}),...(wageBoard.length?{wageBoard}:{}),...(replyQuote?{replyQuote}:{}),workshop,reaction,poll,rollCall,likeGoal,firewall,stageBit:bit,readReceipts,payslip,letter,songRequests,dance,comedy,theatre,externalGame,gameTelemetry,captureSession,avatarMode:input.avatarMode==='blender'?'blender':'illustration',programme:['chat','music','game','comedy','theatre'].includes(input.programme)?input.programme:'chat',title:text(input.title,80),subtitle:text(input.subtitle,500),subtitleOffset:Number.isFinite(input.subtitleOffset)?number(input.subtitleOffset,0,500):null,who:text(input.who,100),caption:text(input.caption,150),pose,game,media};
}

export function createLiveHub({now=Date.now,leaseMs=8000,maxClients=8,getTheatreClip}={}){
  const clients=new Set(),studios=new Set();let owner=null,lastFrame=null,bridgeState=null,serial=0;
  function active(){return !!owner&&now()-owner.updatedAt<leaseMs;}
  function send(client,event,data){
    if(client.destroyed||client.writableLength>262144){client.destroy();clients.delete(client);studios.delete(client);return;}
    client.write(`event: ${event}\nid: ${++serial}\ndata: ${JSON.stringify(data)}\n\n`);
  }
  function publish(event,data){for(const client of clients)send(client,event,data);}
  const api={
    claim(clientId,{takeover=false}={}){
      if(typeof clientId!=='string'||!/^[a-zA-Z0-9-]{8,80}$/.test(clientId))throw fail(400,'INVALID_PUBLISHER','导演台标识无效');
      if(active()&&owner.clientId!==clientId&&!takeover)throw fail(409,'PUBLISHER_BUSY','另一页导演台正在输出，请先在那一页停止输出。');
      if(!active()||owner.clientId!==clientId){owner={clientId,token:randomUUID(),updatedAt:now()};lastFrame=null;publish('offline',{reason:'等待新导演台首帧'});}
      owner.updatedAt=now();return {token:owner.token,leaseMs};
    },
    authorize(token){if(!active()||token!==owner.token)throw fail(409,'PUBLISHER_EXPIRED','输出连接已失效，请重新开始输出。');owner.updatedAt=now();},
    update(token,input){api.authorize(token);const frame=sanitizeBroadcastFrame(input,now(),{getTheatreClip});frame.captureSession=frame.captureSession===owner.clientId?frame.captureSession:null;lastFrame={...frame,receivedAt:now()};publish('frame',lastFrame);return {ok:true,displays:Math.max(0,clients.size-studios.size)};},
    release(token){api.authorize(token);owner=null;lastFrame=null;publish('offline',{reason:'导演台已停止输出'});return {ok:true};},
    // 最新一帧（已净化），导演台没在输出时是 null；手机遥控台的状态从这里取。
    frame(){return active()&&lastFrame?lastFrame:null;},
    bridgeStatus(value){bridgeState=value;publish('bridge',value);},
    event(value){publish('platform',value);},
    // The director page listens too (for comments); it is not a display.
    status(){return {publisherActive:active(),displays:clients.size-studios.size,bridge:bridgeState};},
    subscribe(req,res){
      if(clients.size>=maxClients)throw fail(429,'TOO_MANY_DISPLAYS','画面连接数量已满');
      res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','Connection':'keep-alive','X-Content-Type-Options':'nosniff'});
      res.flushHeaders?.();clients.add(res);if(/[?&]role=studio(?:&|$)/.test(req.url||''))studios.add(res);
      if(active()&&lastFrame){
        const elapsed=Math.max(0,now()-lastFrame.receivedAt);
        const remaining=lastFrame.reaction?Math.max(0,lastFrame.reaction.remainingMs-elapsed):0;
        const spotRemaining=lastFrame.giftSpotlight?Math.max(0,lastFrame.giftSpotlight.remainingMs-elapsed):0;
        send(res,'frame',{...lastFrame,theatre:sanitizeShortTheatreState(lastFrame.theatre,{getClip:getTheatreClip}),comedy:comedyState(lastFrame.comedy,now()),externalGame:externalGameState(lastFrame.externalGame,now()),gameTelemetry:sanitizeMindustryTelemetry(lastFrame.gameTelemetry,now()),reaction:remaining>0?{...lastFrame.reaction,remainingMs:remaining}:null,giftSpotlight:spotRemaining>0?{...lastFrame.giftSpotlight,remainingMs:spotRemaining}:undefined});
      }else send(res,'offline',{reason:'等待导演台输出'});
      if(bridgeState)send(res,'bridge',bridgeState);
      const timer=setInterval(()=>{if(res.destroyed)return;res.write(': keepalive\n\n');if(!active())send(res,'offline',{reason:'导演台未连接'});},2000);timer.unref?.();
      req.once('close',()=>{clearInterval(timer);clients.delete(res);studios.delete(res);});
    },
    dispose(){owner=null;lastFrame=null;for(const client of clients)client.destroy();clients.clear();studios.clear();}
  };
  return api;
}

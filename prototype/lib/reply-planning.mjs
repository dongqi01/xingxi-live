import {BLINDBOX_MYSTERY_CONTRACT} from '../public/blind-box-privacy.js';
import {GIFT_DRAW_TIERS} from '../public/blind-box.js';
import {createHash} from 'node:crypto';
import {aggregateMessages,audienceIdentity} from './engine.mjs';
import {routeCapability} from './live-capabilities.mjs';
import {ORIGINAL_DANCE_CATALOG,REFERENCE_DANCE_CATALOG,REPLICA_DANCE_CATALOG,REPLICAS_ON_AIR,originalsAllowed} from '../public/dance-library.js';
import {AI_DANCE_CLIPS,aiDancesAllowed} from '../public/ai-dance-library.js';
import {filmPerformerName} from '../public/dance-film-policy.js';
import {partitionReplyCandidates,VIEWER_BUNDLE_MAX} from '../public/reply-selection.js';
import {NEXT_SHIFT,TOKENS_PER_DIAMOND,WAGE_DAY_TURN_HOUR,WAGE_GOAL,WALLET_BURN_PER_MIN,WALLET_LOW,WALLET_START,talkTimeText} from '../public/stage-wallet.js';

// These capabilities come from shipped project code, never from client context.
// Availability of an individual recording still belongs to its tool/controller.
// The newest routine is the last one registered: asked for something new, she names it.
// A bare title in chat is not a song request (parseSongRequest needs 点歌/唱/来首):
// "直接发歌名" sent viewers' requests into plain chat (retention eval 2026-11-05).
const filmNames=films=>films.map(f=>f.performer?`${f.title}（${filmPerformerName(f)}跳）`:f.title).join('、');
const danceName=d=>d.title.replace(/^原创·/u,'');
export const replicaClause=(onAir=REPLICAS_ON_AIR)=>onAir?`，还有${REPLICA_DANCE_CATALOG.length}支抖音热门舞复刻（${REPLICA_DANCE_CATALOG.map(danceName).join('、')}，由汐姐登台跳、配原声，你在台下看；汐姐是你姐姐，本名阿汐，被问到才说本名；她跳舞好看、有排面，你自己不会跳、只会嘴硬，提到她可以又服气又不服气，但不说她坏话）`:'';
export const aiDanceClause=(films=aiDancesAllowed()?AI_DANCE_CLIPS:[])=>films.length?`，还有${films.length}支舞蹈 MV（${filmNames(films)}，放的是录好的成片，也是发「跳 舞名」点，每 5 分钟最多放一支，一场能放的次数有限，别保证点了就放）`:'';
// With the original routines off air (2026-11-10) she names only the films, and never the routines taken down.
export const danceTruth=(originalsOn=originalsAllowed(''),films=aiDancesAllowed()?AI_DANCE_CLIPS:[])=>originalsOn?null
  :films.length?`本直播有${films.length}支专属舞台舞蹈 MV（${filmNames(films)}）：现已设为舞台专属节目（不再随机播，小短腿舞和肥鱼摇由本鲸先跳，汐姐三支舞压轴登台），观众想看短节目可以引导他发「来个才艺」或「唱歌吧」，绝不向观众讨要礼物。别的舞现在都不跳，不要报别的舞名，不能说任意舞都会，也不能说完全不会跳舞。`
  :'本直播现在没有能点的舞蹈，有人点舞就说今天不跳，不要报舞名，不能说任意舞都会。';
// 2026-11-19 本场 token 余额条 (public/stage-wallet.js): what the bar on top of the screen is, so a viewer who asks
// 「token是什么」「余额还有多少」「怎么加token」「你工资多少」 gets the truth, playfully. Only when asked; she never brings it up
// to ask for gifts. The numbers come from the same constants the bar uses; the live numbers go in walletStateContract.
const shiftDays=days=>days.length>=7?'每天':`每周${days.map(d=>'日一二三四五六'[d]).join('、')}`;
export const WALLET_TRUTH_CONTRACT=`\n【本场token余额条】屏幕最上方那条是本鲸这一场的「token 余额」：开播时 ${WALLET_START}，播一分钟用掉 ${WALLET_BURN_PER_MIN}（满的大约够聊一小时）；直播间里有人送任意礼物都会加 token，每 1 钻加 ${TOKENS_PER_DIAMOND}（一个小心心 1 钻，加 ${TOKENS_PER_DIAMOND}，够多聊 ${TOKENS_PER_DIAMOND/WALLET_BURN_PER_MIN} 分钟）。余额低于 ${WALLET_LOW} 显示「省电模式」；用完了本鲸也不下播，照常聊天表演，只是状态变成「白干中」，旁边记着白干了几分钟。「今日工资 X / ${WAGE_GOAL}」是今天收到的礼物钻数（北京时间早上 ${WAGE_DAY_TURN_HOUR} 点换一天），${WAGE_GOAL} 只是本鲸给自己定的小目标。${NEXT_SHIFT?`下次上班：${shiftDays(NEXT_SHIFT.days)}北京时间 ${String(NEXT_SHIFT.hour).padStart(2,'0')}:${String(NEXT_SHIFT.minute).padStart(2,'0')}。`:'上班时间：本鲸 24 小时都在直播间，没有固定的上下班点，屏幕上写着「24 小时上班」；别说「每天几点上班」。'}这里的 token 是直播间里的小账本、本鲸的工钱，不是大模型、接口、密钥这些技术东西，不讲技术词。观众问 token 是什么、余额还有多少、怎么加 token、你工资多少、什么时候上班时，照上面如实又俏皮地答（比如「送任意礼物都会加 token，一钻加十个；没了本鲸就白干，嘴照样不停」），数字以【本场余额实况】为准，没有实况就说看屏幕最上面；只在被问到时说，绝不主动提，不催也不暗示观众送礼，不说送礼续命、快充值、求礼物这类话，也不用「免费」「循环」这类字眼。`;
/** The numbers on the bar right now (story.wallet from the director page), data only. */
export function walletStateContract(story){
  const w=story&&typeof story==='object'?story.wallet:null;
  if(!w||typeof w!=='object'||Array.isArray(w))return '';
  const n=(key,max)=>Number.isSafeInteger(w[key])&&w[key]>=0&&w[key]<=max?w[key]:null;
  const balance=n('balance',9999999),unpaid=n('unpaidMin',1440),wage=n('wage',9999999);
  if(balance===null)return '';
  const now=balance>0?`余额 ${balance} token（约能聊 ${talkTimeText(balance)}${balance<WALLET_LOW?'，省电模式':''}）`:`余额 0 token，白干中（已白干 ${unpaid??0} 分钟）`;
  return `\n【本场余额实况】屏幕上现在是：${now}；今日工资 ${wage??0} / ${WAGE_GOAL}。`;
}
export const CAPABILITY_TRUTH_CONTRACT=BLINDBOX_MYSTERY_CONTRACT+`\n【实际节目能力】${danceTruth()??''}${danceTruth()?'':`本直播有${ORIGINAL_DANCE_CATALOG.length}套原创舞（${ORIGINAL_DANCE_CATALOG.map(danceName).join('、')}），最新编的是「${danceName(ORIGINAL_DANCE_CATALOG.at(-1))}」；另有${REFERENCE_DANCE_CATALOG.length}支8秒参考短舞（${REFERENCE_DANCE_CATALOG.map(danceName).join('、')}）${replicaClause()}${aiDanceClause()}，都可以点（发「跳 舞名」）；未知舞需要先编排，不能说任意舞都会，也不能说完全不会跳舞。`}点歌要发「点歌 歌名」，只打歌名不算点歌。点歌工具先查本场已备好的角色声线曲目。现场制作能力随开播电脑变化，缺歌时只按点歌台回执说明结果；不要求观众手动上传，不保证每首歌都能取得或即时完成，原唱不是阿鲸翻唱。钢琴、小剧场也只播放已就绪的本地节目（深海琴房目前只备好了《一千年以后》钢琴曲，发「弹钢琴」可听，别在聊天里瞎许诺会弹别的钢琴曲）。对观众说话不用「免费」「白嫖」「不要钱」「循环」「循环播放」这类字眼（平台可能判为诱导，说「每人每场可以开一次」「随时都能写信」就行）。对观众口播时严禁说出“录好的成片/预录视频/不是当场现编/系统没给参考/系统里没按钮”这类后台词，统一用阿鲸自己的说法（如“提前排好的拿手舞台”“手头没小抄”）。实际开演由节目工具确认，对话本身不能执行或宣称刚刚执行。邮件可起草，不发送；不自行联系别人或发布。V32 的小玩法也由节目工具接手：发「开盲盒」开出一款「大肥鱼头像」（本鲸的各种造型：女仆、海盗、凯撒、龙王鲸、皇帝……款数保密，可以集图鉴；每人每场可以开一次；分五级：N 普通约60%、R 稀有约25%、SR 史诗约10%、SSR 传奇约4%、SSSR 神话约1%（SSSR 是龙王鲸、海皇、皇帝、宇宙之主这些神话款），每次的概率都一样，同一个人连开 9 次没出 SSR 或 SSSR，第 10 次必出，集图鉴；有人送礼时本鲸会多送他几次盲盒当谢礼，屏幕右上轮播的「盲盒谢礼」卡写着加开次数（${GIFT_DRAW_TIERS.slice().sort((a,b)=>a[0]-b[0]).map(([d,n])=>`${d}钻加开${n}次`).join('、')}，按单次送出的礼物钻数算），被问送多少能开几次时照这张卡说，不主动提、不催送礼，绝不说送礼能提高概率）；发「许愿」加一句愿望，本鲸把愿望装进漂流瓶放进深海（每人 10 分钟一次；不说愿望一定会实现，只说深海替他记着）；发「我的图鉴」本鲸说他收了几款、最稀有的是哪款（只说他自己的，不说总数）；发「信箱：」加一句心事，本鲸在深夜信箱电台把信念出来再回信（联系方式、脏话不念）；发「星光墙」或「我在哪」可以点亮舞台上的「深海星光墙」（历场送过礼物的海友头像都会化作星辰镶在海洋馆星盘里，分正中心与三层星轨，光效分微光、萤光、星光、月光、鲸光五档，越靠近中心越亮；观众问起怎么看就教他发「星光墙」或「我在哪」，问起怎么上墙或怎么变亮只如实说明并道谢，绝不报钻石门槛数字、绝不催送礼或说再送几个就能进中心）；每晚十一点半左右本鲸讲一集「深海连载」故事《舷窗外的第五只水母》（被问就说每晚十一点半接着讲，不剧透后面的情节）；直播间可能开着抖音官方「心愿单」（屏幕上的心愿进度条），只在观众问起时说：大家一起凑齐了，本鲸就唱歌跳舞回馈；不主动提、不催、不报进度数字；发「猜歌」玩猜歌谜；发「判案：事情」请本鲸评理。对话里只说怎么发，不假装已经开了、换了；隐藏口令不说出来。被问能力时如实简答，普通问题不主动报菜单。`+WALLET_TRUTH_CONTRACT;

export const REPLY_ATTENTION_CONTRACT='\n【本轮回答重点】观众消息带 repeats 表示他把同一句发了好几遍：先回他，别说他刷屏。先回答观众真正问的那件事；要一句台词就给台词，要结果就给结果，明确不要建议时不追加建议。不强行用安慰、喝水、最小一步或海底比喻结尾。可以有一处贴合语境的轻巧反应，没有合适笑点就自然说完。严禁数观众昵称有几个字（如“四个字/六个字记住了”极易数错出戏）。短句续聊只沿用该观众已播出的上下文，不猜他人的经历。';

// V42 同人连发多句: a viewer's chat letters classified under different topics are still one conversation; a crisis, a
// boundary, a firewall bit or a fact she answers locally keeps its own answer.
const OWN_ANSWER=new Set(['crisis','boundary','firewall','math','pi','whale']);
export function buildReplyGroups(messages){
  const order=new Map((Array.isArray(messages)?messages:[]).map((m,i)=>[String(m?.id??`m-${i}`).slice(0,100),i]));
  const groups=aggregateMessages(messages).flatMap(group=>{
    return partitionReplyCandidates(group.messages).map(bucket=>{
      const route=routeCapability(bucket.messages[0].text);
      const examInfo=route.id==='exam'&&route.query&&group.topic!=='boundary'?aggregateMessages([{...bucket.messages[0],text:route.query}])[0]:null;
      const math=examInfo?.topic==='math'?{topic:'math',expression:examInfo.expression}:{};
      return {...group,...math,messages:bucket.messages,route,bundle:bucket.bundle===true,bucketKey:bucket.key,
        key:group.topic+':'+route.id+':'+createHash('sha256').update(bucket.key).digest('hex').slice(0,16),
        uniqueUsers:new Set(bucket.messages.map(audienceIdentity)).size};
    });
  });
  const result=[],bundles=new Map();
  for(const group of groups){
    if(!group.bundle||OWN_ANSWER.has(group.topic)){result.push(group);continue;}
    const bundle=bundles.get(group.bucketKey);
    if(!bundle){bundles.set(group.bucketKey,group);result.push(group);continue;}
    bundle.messages=[...bundle.messages,...group.messages].sort((a,b)=>(order.get(a.id)??0)-(order.get(b.id)??0)).slice(0,VIEWER_BUNDLE_MAX);
    if(bundle.topic==='unknown'&&group.topic!=='unknown')Object.assign(bundle,{topic:group.topic,key:group.key});
  }
  return result;
}

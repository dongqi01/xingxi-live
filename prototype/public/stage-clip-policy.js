// 才艺片段（stage-clips.js）的放映规矩。纯函数，时钟和随机数可注入，方便单元测试。
// 才艺片段不占舞蹈成片的每场 12 次额度，也不受成片 5 分钟间隔限制，只守下面三条。
export const STAGE_CLIP_GAP_MS=45000;          // 两条片段之间至少隔这么久（从上一条播完算起）
export const STAGE_CLIP_REPEAT_MS=60*60000;    // 同一条片段 60 分钟内不重复（2026-11-18 播主：「才艺短片一直循环播放也不好」，原 30 分钟）（防短周期音画循环；自动轮播绝不突破此冷却）
// 2026-11-19 播主：「才艺视频不要做成循环播放的，需要观众发来个才艺、送对应礼物、达成漂流瓶心愿或点赞到多少赞再触发，不然一直循环播放
// 观众会看腻、也提前知道我们有哪些才艺」：自动放映关掉。点名 / 「来个才艺」、礼物、心愿池、点赞目标照常触发。
export const STAGE_CLIP_AUTO_ON_AIR=false;
export const STAGE_CLIP_AUTO_MS=10*60000;      // 自动放映基础间隔：10 分钟（2026-11-19 播主：「不要把视频隐藏起来」；同片 60 分钟不重复，一小时轮一遍）（正式直播叠加随机抖动，打破固定周期）
export const STAGE_CLIP_AUTO_JITTER_MS=2*60000;// 正式直播自动放映附加随机抖动（0–120 秒，实际每 10–12 分钟浮动）
export const STAGE_CLIP_MAX_QUIET_MS=15*60000; // 房间连续 15 分钟无真实观众互动（发言/进房/点赞/送礼）时暂停自动放预录片，避免无人挂机循环录播风险
export const LIVE_STAGE_CLIP_RULES=Object.freeze({autoJitterMs:STAGE_CLIP_AUTO_JITTER_MS,maxQuietMs:STAGE_CLIP_MAX_QUIET_MS});
export const STAGE_CLIP_WAIT_LIMIT_MS=20000;    // 点了才艺，候场超过这么久还没轮到：排在她当前这句之后立刻开始，剧情台词顺延；实在开不了就放弃这次请求
export const STAGE_CLIP_MIN_SHOW_SECONDS=9;      // 2026-11-19 由 18 改 9：10 秒的新阿鲸短片（房东催租等）也进自动放映和「来个才艺」。     // 自动放映和「来个才艺」（不点名）只放不短于这么多秒的片子；短的只在被点名、或当礼物、下班这类功能片时放
export const STAGE_CLIP_FEATURED_PREFIX='show-';   // 精品片段（20–30 秒，角色自己开口）的 id 前缀：自动放映和「来个才艺」每一轮先放它们
export const STAGE_CLIP_SAY_COOLDOWN_MS=30000;  // 同一种回话（间隔、重复、正在演、放弃）这么久内只说一次
export const STAGE_CLIP_INTRO_HOLD_MS=1200;     // 引子说完后再停这么久才开播：观众页的字幕要先把整句显示出来
export const STAGE_CLIP_FAIL_RETURN_MS=1500;    // 片段播不出来：这么久后回聊天画面（观众页不能一直停在深蓝底），她说一句圆场话
export const STAGE_CLIP_CHAT_QUIET_MS=20000;   // 观众最近这么久内有人发言，自动放映就推后
// 哪种触发从哪些分组里挑。
export const STAGE_CLIP_POOLS=Object.freeze({request:['gag','nag','cute','duo','dance'],auto:['gag','nag','cute','duo','dance'],like:['dance','gag','cute','duo','thanks'],gift:['thanks'],giftFallback:['gag','dance','cute','duo'],signoff:['signoff'],dance:['dance']});
// 写死的话：观众的原话不回显，模型也不现编。
export const STAGE_CLIP_NOTICES=Object.freeze({gap:'刚演完一个，喘口气，马上再来。',busy:'正在演着呢，看完这个再点。',repeat:'这一段刚演过，换一个看看？发「来个才艺」。',none:'才艺还没准备好，先聊会儿天。'});
// 按北京时间（Asia/Shanghai）卡时间点才能放的剧情才艺：不到点时既不进随机池/自动轮播，点名时也会礼貌拦下。
export const STAGE_CLIP_TIME_WINDOWS=Object.freeze({
  'show-sleep-now':Object.freeze({
    windows:Object.freeze([Object.freeze([23,24]),Object.freeze([0,5])]),
    label:'仅限晚上 23:00 后播放（深夜催睡剧情）',
    shortLabel:'⏰ 23:00 后播放',
    notice:'还没到睡觉点呢，晚上 23:00 后再点《现在，睡觉》。',
    sayings:Object.freeze(['这才几点呀，晚上十一点以后再催睡觉。','天还没到深夜呢，十一点后再让本鲸轰你们睡。','现在睡太早啦，留到晚上十一点后再催睡。']),
  }),
  'show-meal-time':Object.freeze({
    windows:Object.freeze([Object.freeze([12,13]),Object.freeze([18,20])]),
    label:'仅限午饭 12:00–13:00、晚饭 18:00–20:00 播放',
    shortLabel:'⏰ 12:00–13:00 · 18:00–20:00',
    notice:'还没到饭点呢，中午 12:00–13:00 或晚上 18:00–20:00 再开饭。',
    sayings:Object.freeze(['还没到饭点呢，中午十二点或晚上六点再来干饭。','这会儿食堂还没开火，等十二点或傍晚六点再喊吃饭。','非饭点不许偷吃，中午十二点或晚上六点见。']),
  }),
  'show-off-work':Object.freeze({
    windows:Object.freeze([Object.freeze([21,24]),Object.freeze([0,5])]),
    label:'仅限晚上 21:00 后播放（晚间下班剧情）',
    shortLabel:'⏰ 21:00 后播放',
    notice:'还没到下班点呢，晚上 21:00 后再催下班。',
    sayings:Object.freeze(['这才几点呀，晚上九点以后才能催下班。','还没到晚上九点呢，本鲸还在工位搬砖。','早退要扣全勤的，晚上九点后再来催下班。']),
  }),
});
export const stageClipTimeRule=id=>typeof id==='string'&&Object.hasOwn(STAGE_CLIP_TIME_WINDOWS,id)?STAGE_CLIP_TIME_WINDOWS[id]:null;
export function stageClipAllowedAtHour(id,hour){
  const rule=stageClipTimeRule(id);if(!rule)return true;
  if(!Number.isFinite(hour))return true;
  const h=((Math.floor(hour)%24)+24)%24;
  return rule.windows.some(([start,end])=>h>=start&&h<end);
}
// 观众看得到的回话：她说一句写死的话（有字幕和语音），每种三句轮着用，不回显观众原话。
// busy 只在片段还在候场、她没在放片时说；正在放片时不说（不抢片段的声音），只在导演页记一条。
export const STAGE_CLIP_SAYINGS=Object.freeze({
  gap:['刚演完一个，容我喘口气，马上再来。','才艺也是体力活，歇一小会儿再演。','等我缓两口气，下一个很快。'],
  repeat:['这一段刚演过啦，我换一个更好的给你看。','同一段演两遍，工资条可不给我加钱，换一个。','这个刚演过，换一段，保证不重样。'],
  busy:['排着呢排着呢，别催，下一个就是。','已经给你记上了，等我说完这句就演。','别急，才艺已经在后台候着了。'],
  fail:['这一幕今天上不了台，本鲸先陪你们聊两句。','道具又掉链子了，穷嘛，下回再演给你们看。','这段演砸了，工资条又要少一截，咱们接着聊。'],
  giveup:['这会儿实在腾不出手，等会儿你再喊我。','工位太忙了，这次演不了，下次一定。','抱歉啊，现在上不了台，晚点再点我。'],
  'time:show-sleep-now':STAGE_CLIP_TIME_WINDOWS['show-sleep-now'].sayings,
  'time:show-meal-time':STAGE_CLIP_TIME_WINDOWS['show-meal-time'].sayings,
  'time:show-off-work':STAGE_CLIP_TIME_WINDOWS['show-off-work'].sayings,
});
export const stageClipSaying=(kind,serial)=>{const list=STAGE_CLIP_SAYINGS[kind];return list?list[Math.abs(Math.floor(Number(serial)||0))%list.length]:'';};
// 自动放映前她说的引子，八句轮着用。
export const STAGE_CLIP_INTROS=Object.freeze([
  '给大家表演个刚学的，不好看不许笑。',
  '来，本鲸给大家加个餐，表演一段。',
  '工位上偷偷练了好几天的，今天拿出来给你们看看。',
  '打工人也要有才艺，看好了啊。',
  '不收门票，喜欢就点个赞，我表演一个。',
  '嘴上说不练，其实偷偷练了好久，你们看。',
  '这段我自己编的，笑出声算你们赢。',
  '休息一下，给大家露一手。',
]);
export const stageClipIntro=serial=>STAGE_CLIP_INTROS[Math.abs(Math.floor(Number(serial)||0))%STAGE_CLIP_INTROS.length];
// 下班时闪身步演完，她说的这一句，接着发工资条。
export const STAGE_CLIP_SIGNOFF_LINE='溜了溜了，下班。';

/** 这几个分组里现在能放的片段 id（clips 已经是调用方筛过的，比如验收过、输出服务认得的）。 */
export const stageClipIds=(clips,groups)=>groups.flatMap(g=>clips.filter(c=>c.group===g).map(c=>c.id));
/** 片长（秒）：取清单里验收过的时长；没写就当 0。 */
export const stageClipSeconds=clip=>Number(clip?.verification?.duration??clip?.duration)||0;
/** 够长的片子（不短于 STAGE_CLIP_MIN_SHOW_SECONDS）。 */
export const stageClipIsLong=clip=>stageClipSeconds(clip)>=STAGE_CLIP_MIN_SHOW_SECONDS;
/** 这几个分组里不短于 18 秒的片段 id。 */
export const stageClipLongIds=(clips,groups)=>stageClipIds(clips.filter(stageClipIsLong),groups);
/** 哪些触发只放够长的（不点名的请求和自动放映），哪些优先放够长的（「跳个舞」改放才艺，没有够长的才退一步）。 */
export const STAGE_CLIP_LONG_ONLY_POOLS=Object.freeze(['request','auto']);
export const STAGE_CLIP_LONG_FIRST_POOLS=Object.freeze(['dance']);
// 下班与催睡剧情强暗示“直播结束了/该走了”，严禁放入中场自动轮播或随机抽选池，仅限真实下播或观众明确点名口令（如「催我下班」「催我睡觉」「晚安」）触发。
export const STAGE_CLIP_MANUAL_ONLY_IDS=Object.freeze(['show-off-work','show-sleep-now']);
export const stageClipAutoAllowed=id=>!STAGE_CLIP_MANUAL_ONLY_IDS.includes(String(id||''));

export function createStageClipScheduler({now=()=>Date.now(),random=Math.random,gapMs=STAGE_CLIP_GAP_MS,repeatMs=STAGE_CLIP_REPEAT_MS,autoMs=STAGE_CLIP_AUTO_MS,autoJitterMs=0,maxQuietMs=Infinity,waitLimitMs=STAGE_CLIP_WAIT_LIMIT_MS,sayCooldownMs=STAGE_CLIP_SAY_COOLDOWN_MS}={}){
  const nextAutoSpan=()=>autoMs+(autoJitterMs>0?Math.floor(random()*(autoJitterMs+1)):0);
  let playing=false,lastEndAt=-Infinity,nextAutoAt=now()+nextAutoSpan(),lastPicked=null;
  const lastAt=new Map(),decks=new Map(),saidAt=new Map(),saidCount=new Map();
  const repeatLeft=id=>lastAt.has(id)?Math.max(0,lastAt.get(id)+repeatMs-now()):0;
  const shuffle=ids=>{
    const deck=[...ids];
    for(let i=deck.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
    // 精品（id 以 show- 开头）每一轮排在前面，它们之间和其余的各自仍是随机顺序。
    const tier=id=>String(id).startsWith(STAGE_CLIP_FEATURED_PREFIX)?0:1;
    deck.sort((a,b)=>tier(a)-tier(b)); // Array.prototype.sort 是稳定的，组内保持洗牌后的顺序
    // 新一轮的第一条不能是上一轮最后放的那条：把它挪到自己这一档的末尾（精品档里只有它一条时，就让位给下一档）。
    if(deck.length>1&&deck[0]===lastPicked){
      const t=tier(deck[0]);let k=0;while(k+1<deck.length&&tier(deck[k+1])===t)k++;
      deck.splice(k+1,0,deck.shift());
    }
    return deck;
  };
  return {
    isPlaying:()=>playing,
    waitLimitMs,
    /** 这种回话现在能说吗：能就返回这次要说的那句（三句轮着用）并记下时间；同一种 sayCooldownMs 内只说一次，返回 null。 */
    trySay(kind){
      if(!STAGE_CLIP_SAYINGS[kind])return null;
      if(saidAt.has(kind)&&now()-saidAt.get(kind)<sayCooldownMs)return null;
      const n=saidCount.get(kind)||0;saidCount.set(kind,n+1);saidAt.set(kind,now());return stageClipSaying(kind,n);
    },
    gapLeftMs:()=>playing?gapMs:Math.max(0,lastEndAt+gapMs-now()),
    /** 现在能不能开始一条：null 能，'busy' 正在放，'gap' 还在两条之间的间隔里。 */
    blocked(){return playing?'busy':this.gapLeftMs()>0?'gap':null;},
    repeatLeftMs:repeatLeft,
    /** 这条在 60 分钟内放过吗。 */
    repeated:id=>repeatLeft(id)>0,
    /** 洗牌后依次放，一轮放完再洗。挑到的片段不会在重复间隔内；都在间隔内就取最久没放的。ids 为空返回 null。 */
    pick(ids){
      if(!ids?.length)return null;
      const key=[...ids].sort().join('|');let deck=(decks.get(key)||[]).filter(id=>ids.includes(id));
      for(let pass=0;pass<2;pass++){
        if(!deck.length)deck=shuffle(ids);
        const index=deck.findIndex(id=>repeatLeft(id)===0);
        if(index>=0){const [id]=deck.splice(index,1);decks.set(key,deck);lastPicked=id;return id;}
        deck=[];
      }
      decks.set(key,[]);
      const oldest=[...ids].sort((a,b)=>(lastAt.get(a)??-Infinity)-(lastAt.get(b)??-Infinity)||(a===lastPicked?1:b===lastPicked?-1:0))[0];
      lastPicked=oldest;return oldest;
    },
    /** 一条开始放。 */
    begin(id){playing=true;lastAt.set(id,now());},
    /** 这一条放完（或被停掉）：间隔和自动放映的计时从现在起算。 */
    end(){playing=false;lastEndAt=now();nextAutoAt=Math.max(nextAutoAt,now()+nextAutoSpan());},
    /** 自动放映到点了吗：没在放、过了间隔、到了自动放映时间、观众最近 20s 没在发言，且房间未连续冷场超过 maxQuietMs。 */
    autoDue({sinceChatMs=Infinity,idleRoomMs=0}={}){return !playing&&this.gapLeftMs()===0&&now()>=nextAutoAt&&sinceChatMs>=STAGE_CLIP_CHAT_QUIET_MS&&!(Number.isFinite(maxQuietMs)&&idleRoomMs>maxQuietMs);},
    markAuto(){nextAutoAt=now()+nextAutoSpan();},
    autoInMs:()=>Math.max(0,nextAutoAt-now()),
    snapshot:()=>({playing,gapLeftMs:playing?gapMs:Math.max(0,lastEndAt+gapMs-now()),autoInMs:Math.max(0,nextAutoAt-now())}),
  };
}

// 房间自己触发的（节目轮播、点赞目标、投票结果、献舞、心愿池、下班、生日）：不在聊天里回话。
export const isRoomOwnRequest=viewerKey=>/^local:(?:节目单|点赞目标|投票结果|献舞|心愿池|下班|生日)/u.test(String(viewerKey||''));
// 排练和自检用：网址里写 ?stageClipAutoMs=8000&stageClipGapMs=5000 把自动放映和间隔拨快。正式直播间不带这两个参数。
export function stageClipRulesFromSearch(search=globalThis.location?.search||''){
  const rules={},pick=(name,min)=>{const m=new RegExp(`[?&]${name}=([0-9]{1,7})(?:&|$)`,'u').exec(search);return m&&Number(m[1])>=min?Number(m[1]):null;};
  const auto=pick('stageClipAutoMs',3000),gap=pick('stageClipGapMs',1000);
  if(auto){rules.autoMs=auto;rules.autoJitterMs=0;rules.maxQuietMs=Infinity;}
  if(gap)rules.gapMs=gap;return rules;
}

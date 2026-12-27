// Viewer polls: a question with two answers, viewers type 1 or 2, one vote per
// viewer, a short countdown, then a story beat for the winner. Research
// 2026-11-05: the leading 大肥鱼 room has its boss "鲨总" run 20-second polls and
// dozens of viewers type 1/2 — votes are cheap interaction the platform counts.
// Our antagonist is the landlord; a poll may also pick the next talent show.
const preset=(id,host,question,options,outcomes)=>Object.freeze({id,host,question,options:Object.freeze(options),outcomes:Object.freeze(outcomes.map(o=>Object.freeze(o)))});
export const POLL_PRESETS=Object.freeze([
  preset('rent-or-meal','房东','今天先交房租还是先吃饭？',['交房租','先吃饭'],[
    {line:'行，先交房租……饭一会儿再说。',aside:'肚子在叫。',expressionId:'E08',actionId:'shrug'},
    {line:'吃饭最大，房东先等等。',aside:'吃完再想房租。',expressionId:'E14',actionId:'cheer'}]),
  preset('raise-rent','房东','房东说下个月涨房租，大家同意吗？',['同意','反对'],[
    {line:'你们……你们是房东派来的吧？',aside:'记住了，一个个都记住了。',expressionId:'E08',actionId:'face_cover'},
    {line:'听见没，房东！民意不让涨。',aside:'有观众撑腰就是不一样。',expressionId:'E05',actionId:'desk_slap'}]),
  preset('slack-off','房东','让阿鲸摸鱼十分钟？',['准了','不准'],[
    {line:'准了！那我先趴一会儿，有事叫我。',aside:'合法摸鱼，最香。',expressionId:'E14',actionId:'desk_rest'},
    {line:'不准就不准，干活就干活。',aside:'一群监工。',expressionId:'E02',actionId:'eye_roll'}]),
  preset('happy-today','房东','阿鲸今天聊得开心吗？',['开心','一般'],[
    {line:'开心就好，那今天的房租……算了不提。',aside:'嘴角压不住了。',expressionId:'E14',actionId:'shy_sway'},
    {line:'一般？那我再加把劲。',aside:'哪里一般了，明明很好。',expressionId:'E08',actionId:'cheer'}]),
  // 2026-11-15 (lucky): 跳舞只在送礼后触发，投票不再给「跳一支」选项。
  preset('next-show','观众','下一个节目看什么？',['唱一首','看才艺'],[
    {line:'那就唱一首，听好了。',expressionId:'E15',actionId:'nod',show:'sing'},
    {line:'好，给你们露一手，看好了啊。',expressionId:'E15',actionId:'nod',show:'talent'}]),
]);

// The programme ballot is advertised only after the host checks this computer's repertoire.
export function nextShowBallot(song){
  const base=POLL_PRESETS.find(item=>item.id==='next-show');
  const first=song?{...base.outcomes[0],song,line:`那就唱《${song}》，听好了。`}:{line:'好，我拆下一封信。有什么想问的，写给我。',expressionId:'E14',actionId:'read_letter'};
  return {...base,options:[song?'唱一首':'拆封信',base.options[1]],outcomes:[first,base.outcomes[1]]};
}

// 阿鲸判案 as a show of its own (2026-11-10, operator: 「阔以，按这个顺序依次都去做」, item 6). The rooms that held
// people longest let viewers be the judge of everyday quarrels (知识库 同类直播间观看对比), while our polls were
// about her rent. She states a small case from daily life, the room votes 1 or 2, and she rules with the majority.
// Original cases: no money awarded, no real people, nothing that shames a viewer. A tie or no vote: she rules herself.
const verdict=(id,question,options,opening,outcomes,ruling)=>Object.freeze({id,host:'本庭',question,options:Object.freeze(options),opening,ruling:'本庭自己判：'+ruling,
  outcomes:Object.freeze(outcomes.map(([line,aside])=>Object.freeze({line,aside,expressionId:'E05',actionId:'desk_slap'}))),hung:Object.freeze({line:'票数打平，本庭自己判：'+ruling,expressionId:'E05',actionId:'desk_slap'})});
export const VERDICT_CASES=Object.freeze([
  verdict('case-dishes','室友天天做饭，另一个该不该洗碗？',['该洗','不用洗'],'开庭。室友天天做饭，另一位吃完就躺。碗该不该他洗？发 1 该洗，发 2 不用洗。',[['本庭宣判：吃了就得洗。罚他连洗一周，洗洁精自备。','吃白食的都这样。'],['本庭宣判：不用洗。那以后饭也别做了，一起喝西北风。','你们是真敢投。']],'一个做饭一个洗碗，谁也别躺。'),
  verdict('case-read','消息已读不回，算不算过分？',['过分','不过分'],'开庭。消息显示已读，三天没回一个字。过不过分？发 1 过分，发 2 不过分。',[['本庭宣判：过分。罚他把欠的消息一条条补回，标点都不许少。','本鲸的信可是每封都回。'],['本庭宣判：不过分。可能真在忙，也可能在装忙，本庭保留怀疑。','装忙的自己心里有数。']],'已读不回可以，轮到你回的时候别装没看见。'),
  verdict('case-alarm','室友闹钟响八遍不起，能不能掀被子？',['能掀','不能掀'],'开庭。室友定了八个闹钟，一个都没起，全宿舍陪着听。能不能掀他被子？发 1 能掀，发 2 不能掀。',[['本庭宣判：能掀。掀之前喊三声，喊完不起，后果自负。','本鲸也想掀一回。'],['本庭宣判：不能掀。改判没收闹钟，以后由全宿舍人工叫醒。','人工的更吵。']],'被子不掀，闹钟换成他最怕的那首歌。'),
  verdict('case-lastbite','最后一块肉，要不要问一声再夹？',['要问','先夹为敬'],'开庭。盘里只剩最后一块肉，有人筷子已经伸出去了。要不要先问一声？发 1 要问，发 2 先夹为敬。',[['本庭宣判：要问。问完大家都说不吃，那才是你的。','反正没人会说不吃。'],['本庭宣判：先夹为敬。手慢的人，罚看着别人嚼完。','吃饭的事，不讲武德。']],'一人一半，谁也别瞪谁。'),
  verdict('case-overtime','下班前五分钟派活，算不算加班？',['算','不算'],'开庭。还有五分钟下班，老板说就一个小活。算不算加班？发 1 算，发 2 不算。',[['本庭宣判：算。小活从来不小，罚老板自己先干五分钟试试。','打工鲸最懂这个。'],['本庭宣判：不算？……你们里面是不是混进了老板。','查一查，肯定有。']],'活可以接，明天再干，今天到点就走。'),
  verdict('case-aircon','空调开二十六度还是二十二度？',['26度','22度'],'开庭。一个要开二十六度，一个要开二十二度，遥控器已经抢了三回。发 1 二十六，发 2 二十二。',[['本庭宣判：二十六度。嫌热的那位，罚坐风口。','海底常年四度，你们知足吧。'],['本庭宣判：二十二度。嫌冷的那位，被子归你，遥控器归他。','裹着被子吹空调，也算享受。']],'二十四度，遥控器没收，谁也别碰。'),
  verdict('case-spoiler','追剧被朋友剧透，能不能拉黑？',['拉黑','说他两句'],'开庭。追到最后一集，朋友一句话把结局说了。能不能拉黑？发 1 拉黑，发 2 说他两句就行。',[['本庭宣判：拉黑三天。三天后放出来，罚他陪你重看一遍。','重看的时候不许他出声。'],['本庭宣判：说他两句就行。说完记得反手剧透他在追的那部。','以牙还牙，本庭支持。']],'不拉黑，下一部你先看完，再去剧透他。'),
  verdict('case-queue','排队帮三个朋友占位，算不算插队？',['算','不算'],'开庭。奶茶店排着长队，前面的人一挥手，又来了三个朋友。算不算插队？发 1 算，发 2 不算。',[['本庭宣判：算。占位只能占一个，多出来的去队尾重新排。','排队的都懂这个气。'],['本庭宣判：不算？那本庭下次也喊十个朋友排你前面。','到时候别瞪我。']],'帮一个不算，帮三个算，多的后面排着。'),
]);
// V39 轻投票 (2026-11-10, Beijing time; first real show: viewers came in, got a hello and left; the room was only
// chat). A two-way question from daily life that needs no thought: the room types 1 or 2, twenty-five seconds, she says
// one line for the majority. Written lines, never the model's. Original questions: no money, no politics, no real
// people, no fortune telling, nothing asked of the viewer but a 1 or a 2.
export const QUICK_POLL_SECONDS=25;
export const EMPTY_POLL_WAIT_MS=12000;
export const POLL_RESULT_MS=6000;
const quick=(id,question,options,outcomes,ruling,face=['E14','cheer'])=>Object.freeze({id,host:'阿鲸',question,options:Object.freeze(options),ruling,opening:`快问一个：${question}发 1 或 2。`,
  outcomes:Object.freeze(outcomes.map(line=>Object.freeze({line,expressionId:face[0],actionId:face[1]}))),hung:Object.freeze({line:'票数打平。'+ruling,expressionId:'E05',actionId:'shrug'})});
export const QUICK_POLLS=Object.freeze([
  quick('quick-weekend','周末睡到自然醒，还是早起出门？',['睡到自然醒','早起出门'],['睡觉派赢了。周末的床最大，谁也别想把你们拽起来。','出门派赢了？行，替本鲸多晒一会儿太阳。'],'本鲸替你们定：睡到中午再出门，两头不耽误。'),
  quick('quick-alarm','闹钟响了：马上起，还是再睡五分钟？',['马上起','再睡五分钟'],['马上起的赢了？佩服，本鲸是真做不到。','再睡五分钟赢了。那五分钟，从来不止五分钟。'],'那本鲸认了：五分钟之后，还有五分钟。'),
  quick('quick-bite','最爱吃的那一口：先吃，还是留到最后？',['先吃','留到最后'],['先吃派赢了。好吃的放久了，会被别人夹走的。','留到最后的赢了。你们是真沉得住气。'],'本鲸来定：先吃一半，留一半，稳妥。'),
  quick('quick-shower','洗澡是早上洗，还是晚上洗？',['早上洗','晚上洗'],['早上洗的赢了。香喷喷去上班，讲究。','晚上洗的赢了。洗完直接钻被窝，舒服。'],'本鲸住海里，全天都在洗，你们随意。'),
  quick('quick-message','发消息：打字，还是发语音？',['打字','发语音'],['打字派赢了。六十秒的语音排成一排，谁听谁头大。','语音派赢了？那你们的朋友，耳朵辛苦了。'],'本鲸选写信，慢是慢了点，但有邮票。'),
  quick('quick-season','夏天热和冬天冷，哪个更难熬？',['夏天热','冬天冷'],['夏天更难熬。出门五分钟，流汗两小时，懂。','冬天更难熬。早上离开被窝，要用掉一整天的勇气。'],'那就春天和秋天各加两个月，本鲸批了。'),
  quick('quick-tofu','豆腐脑吃甜的，还是咸的？',['甜的','咸的'],['甜党赢了。咸党别急，弹幕里可以接着吵。','咸党赢了。甜党别急，弹幕里可以接着吵。'],'海里只有海带，本鲸两样都没吃过，你们继续。'),
  quick('quick-seat','坐车选座位：靠窗，还是靠过道？',['靠窗','靠过道'],['靠窗的赢了。看风景、靠着睡，都方便。','靠过道的赢了。腿伸得开，下车也是第一个。'],'本鲸坐哪都占两个座，就不参与了。'),
  quick('quick-work','活儿一堆：先做难的，还是先做简单的？',['先做难的','先做简单的'],['先难派赢了。狠人，本鲸一般先把难的往后压一压。','先简单的赢了。先划掉几条，看着就有干劲，同行。'],'本鲸的办法是先摸一会儿鱼，再说。'),
  quick('quick-bedtime','睡前最后一件事：玩手机，还是关灯就睡？',['玩手机','关灯就睡'],['玩手机的赢了。说好看五分钟，一抬头天亮了，是吧。','关灯就睡的赢了？你们的自律，分本鲸一点。'],'那今天都早点睡，本鲸带头……才怪。'),
  quick('quick-pet','只能养一只：猫，还是狗？',['猫','狗'],['猫派赢了。被猫使唤，是一种福气。','狗派赢了。一进门就有狗扑过来，谁顶得住。'],'那就养鲸吧，就是有点费房租。'),
  quick('quick-rain','下雨天：窝在家，还是出门踩水？',['窝在家','出门踩水'],['窝在家的赢了。雨声配被窝，这谁舍得出门。','踩水的赢了？你们几岁了……算了，带上本鲸。'],'本鲸天天泡在水里，对下雨没什么感觉。'),
  quick('quick-battery','手机电量剩多少，你开始慌？',['剩一半就慌','剩两成才慌'],['一半就慌的赢了。充电宝是你们的命，懂了。','两成才慌的赢了。心真大，本鲸看着都替你们急。'],'本鲸的工作室还停过电呢，你们这都不算事。'),
]);
/**
 * When a quick poll may open. chatter(): the room or she did something; chatter({viewer:true}): a viewer wrote;
 * arrival(): someone came in; hold(): another poll, a roll call or a dead-air question is on (the gap counts from its
 * end). next({busy,murmuring}) gives the poll id once no viewer has written for `quietMs`, she has been free for
 * `settleMs`, someone came in within `arrivalMs`, and `gapMs` have passed since the last poll or question.
 * 2026-11-11: her own words no longer restart the quiet. In the first real show somebody came in every twenty seconds
 * and each got a hello, so a quiet counted from her last word never reached 40 s and the room that most needed a
 * question never got one. After one of ours that nobody answered the
 * next thing to break the silence is the dead-air question (dead-air.js), not another poll: `asked()` or a viewer's
 * message hands the turn back (or `yieldMs`, should the question never come).
 */
// 2026-11-20 复盘: 42 votes closed in a 5.7-hour show and 21 had no voter. A poll nobody answered doubles the gap to
// the next one (up to maxGapMs); a poll with a vote brings it back to gapMs.
export function createQuickPollPacer({now=()=>Date.now(),quietMs=40000,settleMs=5000,arrivalMs=120000,gapMs=90000,maxGapMs=gapMs*4,yieldMs=240000,random=Math.random}={}){
  let gap=gapMs,allowed=false,lastActivity=now(),lastBusy=-Infinity,lastArrival=-Infinity,lastPoll=-Infinity,yieldedAt=null,index=Math.floor(random()*QUICK_POLLS.length);
  return {
    chatter({viewer=false}={}){lastActivity=now();if(viewer)yieldedAt=null;},
    arrival(){lastArrival=now();},
    hold(){lastPoll=now();},
    /** A poll closed with this many votes. */
    closed(total){gap=total>0?gapMs:Math.min(maxGapMs,gap*2);},
    gap:()=>gap,
    // 手机遥控台手动发起时放行一次：不等聊天安静、有人进场和间隔，「她忙不忙」仍然算。
    allowNext(on=true){allowed=on;},
    asked(){lastPoll=now();yieldedAt=null;},
    next({busy=false,murmuring=false}={}){
      const t=now();
      // Nothing opens over her, a show or a waiting letter, nor on the heels of one; a murmur needs no pause after it.
      if(busy){if(!murmuring)lastBusy=t;return null;}
      if(!allowed){
      if(yieldedAt!==null&&t-yieldedAt<yieldMs)return null;
      if(t-lastActivity<quietMs||t-lastBusy<settleMs||t-lastArrival>arrivalMs||t-lastPoll<gap)return null;
      }
      lastPoll=lastActivity=yieldedAt=t;
      return QUICK_POLLS[index++%QUICK_POLLS.length].id;
    },
  };
}

// V39 房东打分 (the comparable room: after an answer its boss opens a vote on it, and one viewer's question becomes
// everyone's turn). After she has answered a question aloud the landlord asks the room whether it passed. Written
// lines, three of each kind in turn; the viewer's words are never quoted or shown. A pass books a small bonus through
// the workshop's existing wage entry (workshop-state.js shiftPay); nothing else about the economy changes.
export const GRADE_SECONDS=30,GRADE_EVERY_MS=4*60000,GRADE_BONUS_TK=20;
export const GRADE_POLL=Object.freeze({id:'grade-reply',host:'房东',question:'阿鲸刚才这句回得及格吗？',options:Object.freeze(['及格','不及格'])});
const graded=(rows,expressionId,actionId,emotion)=>Object.freeze(rows.map(([line,aside])=>Object.freeze({line,...(aside?{aside}:{}),expressionId,actionId,emotion})));
export const GRADE_LINES=Object.freeze({
  opening:graded([['房东又来打分了……刚才那句及不及格？发 1 及格，发 2 不及格。'],['房东在门口举牌子了：刚才那句过不过？发 1 及格，发 2 不及格。'],['等等，房东要查我作业。刚才那句，发 1 及格，发 2 不及格。']],'E07','listen','surprised'),
  pass:graded([['及格！听见没房东，群众的眼睛是雪亮的。奖金记我账上。','蚊子腿也是肉。'],['过了过了。本鲸就说嘛，这种题难不倒我，奖金到账。','其实刚才有点心虚。'],['及格，谢谢各位评委。房东，愿赌服输，奖金拿来。','今天加个磷虾。']],'E05','count_money','happy'),
  fail:graded([['不及格？本鲸那叫留白，是你们没品出来。','回去偷偷复盘。'],['行吧，不及格。那是题出得偏，不是本鲸答得差。','下次认真点就是了。'],['不及格就不及格，本鲸的嘴又没输过。下一题见。','有点没面子……']],'E02','arms_cross','neutral'),
  hung:graded([['没分出来，房东自己批了：勉强及格，奖金没有。小气。'],['票不够，房东说他来判：算你过，下不为例。谁稀罕。'],['大家都不表态，房东大笔一挥：待定，回去反省。反省就反省。']],'E13','shrug','neutral'),
});
/** What she says to open the landlord's vote, taken in turn. */
export const gradeOpening=(serial=0)=>GRADE_LINES.opening[Math.abs(Math.trunc(serial)||0)%GRADE_LINES.opening.length];
/** Her line for a finished landlord vote: {kind:'pass'|'fail'|'hung',line,aside?,expressionId,actionId,emotion,bonus}. */
export function gradeOutcome(result,serial=0){
  if(result?.total===0)return {kind:'hung',line:'房东收卷了，奖金留到下回再争。',expressionId:'E13',actionId:'shrug',emotion:'neutral',bonus:0};
  const kind=result?.winner===0?'pass':result?.winner===1?'fail':'hung',lines=GRADE_LINES[kind];
  return {kind,...lines[Math.abs(Math.trunc(serial)||0)%lines.length],bonus:kind==='pass'?GRADE_BONUS_TK:0};
}
/** At most one landlord vote every `everyMs`: due() asks, mark() starts the wait and gives this vote's number. */
export function createGradePacer({now=()=>Date.now(),everyMs=GRADE_EVERY_MS}={}){
  let last=-Infinity,serial=0;
  return {due:()=>now()-last>=everyMs,mark(){last=now();return serial++;}};
}

const anyPreset=id=>POLL_PRESETS.find(p=>p.id===id)??VERDICT_CASES.find(p=>p.id===id)??QUICK_POLLS.find(p=>p.id===id)??null;
/** What she says to open a poll (a case is stated aloud), or ''. */
export const pollOpening=id=>anyPreset(id)?.opening??'';
/** Her own ruling when a case ends in a tie or without a vote, or null. */
export function pollHung(id,total){
  const preset=anyPreset(id);
  // 2026-11-20 晚场复盘: 「这轮没人投」 said aloud 9 times told everyone the room was empty; she just rules.
  if(total===0&&preset?.ruling)return {...preset.hung,line:preset.ruling};
  return preset?.hung??null;
}
export const POLL_VOTE_BONUS_BASE=30,POLL_VOTE_BONUS_PER_VOTER=10,POLL_VOTE_BONUS_MAX=80;
/** Fictional TK bonus booked into the workshop ledger when a non-grade poll closes with real viewer votes. */
export function pollVoteBonus(result){
  if(!result||result.cancelled||!(result.total>0)||result.presetId===GRADE_POLL.id)return 0;
  return Math.min(POLL_VOTE_BONUS_MAX,POLL_VOTE_BONUS_BASE+Math.min(5,Math.max(0,result.total-1))*POLL_VOTE_BONUS_PER_VOTER);
}

// 2026-11-19 复盘 (2026-11-18 晚场): strangers typed 「333333333」「22222222222222222」 and 「扣1」: one digit typed over and
// over (or after 扣/选/投) is the same vote. Two different digits (「12」) are still not a vote.
const VOTE=[/^\s*(?:(?:扣|选|投)?\s*(?:1{1,30}|１{1,30}|一)|A|a)\s*[!！。.~～]*\s*$/u,/^\s*(?:(?:扣|选|投)?\s*(?:2{1,30}|２{1,30}|二)|B|b)\s*[!！。.~～]*\s*$/u,/^\s*(?:(?:扣|选|投)?\s*(?:3{1,30}|３{1,30}|三)|C|c)\s*[!！。.~～]*\s*$/u];
/** A bare 「1」 or 「2」 (repeated, full-width, after 扣/选/投) → 0/1; anything else, a 3 included → null. For answers outside a poll. */
export function readBareDigit(text){
  if(typeof text!=='string'||text.length>40)return null;
  const index=VOTE.findIndex(pattern=>pattern.test(text));return index===0||index===1?index:null;
}
/** '1'/'2'/'3' (or the option text itself) → 0/1/2; anything else is chat, not a vote.
 *  V30: a poll has two or three options (三选一点歌); a 3 only counts when there is a third. */
export function readVote(text,options=[]){
  if(typeof text!=='string'||text.length>40)return null;
  const index=VOTE.findIndex(pattern=>pattern.test(text));if(index>=0)return index<Math.max(2,options.length)?index:null;
  const clean=text.trim();const match=options.findIndex(option=>clean===option);return match>=0?match:null;
}

const BANTER_BOTH=/^\s*(?:(?:小孩子|小孩)才做选择[,，!！\s]*)?(?:(?:我|本鲸)?(?:全都|两个都|两边都|两样都|全部都?)(?:要|选)|都要|全都要|全选)\s*[!！。.?？~～]*\s*$/u;
const BANTER_NEITHER=/^\s*(?:(?:两个|两边|两样|全都)?都(?:不选|不要|不做|不行)|都不|弃权|没一个想选)\s*[!！。.?？~～]*\s*$/u;
const BANTER_THIRD=/^\s*(?:(?:扣|选|投)?\s*(?:3{1,30}|３{1,30}|三)|C|c|第3个?|第三个?)\s*[!！。.?？~～]*\s*$/u;
const POLL_BANTER_LINES=Object.freeze({
  both:Object.freeze([['小孩子才做选择是吧？行，这票算你围观。','E05','arms_cross'],['全都要？本鲸这儿没多选框，麻溜挑一个！','E14','shrug'],['贪心鬼，两个都想要是吧？先投个 1 或 2！','E05','present']]),
  neither:Object.freeze([['都不选？本鲸这儿可没弃权键，算你旁观啦。','E02','eye_roll'],['两个都看不上？行，下回让你来出题。','E13','shrug'],['都不选可不算票啊，快在 1 和 2 里站个队！','E08','present']]),
  third:Object.freeze([['哪来的 3 啊，统共就俩选项，眼神清醒一点！','E02','eye_roll'],['选 3 的这位是来捣乱的吧？只有 1 和 2！','E05','desk_slap'],['隐藏选项没开呢，老老实实发 1 或者 2。','E14','shrug']]),
});
/** 二选一投票里的第三答案梗（全都要 / 都不选 / 选3）：不计票，由阿鲸快速接一句梗。 */
export function readPollBanter(text,options=[]){
  if(typeof text!=='string'||text.length>40||options.length!==2)return null;
  if(BANTER_BOTH.test(text))return 'both';
  if(BANTER_NEITHER.test(text))return 'neither';
  if(BANTER_THIRD.test(text))return 'third';
  return null;
}

export function createLivePoll({now=()=>Date.now()}={}){
  let poll=null,serial=0,banterSerial=0;
  function deadline(time){
    if(!poll.finished&&!poll.extended&&!poll.votes.size&&time>=poll.endsAt){
      poll.extended=true;
      poll.endsAt+=EMPTY_POLL_WAIT_MS;
    }
    return poll.endsAt;
  }
  function start(input,{seconds=25}={}){
    const base=typeof input==='string'?anyPreset(input):input;
    if(!base||!Array.isArray(base.options)||base.options.length<2||base.options.length>3||!base.question)return {accepted:false,reason:'invalid'};
    if(occupied())return {accepted:false,reason:'running'};
    const duration=Math.max(10,Math.min(60,Number(seconds)||25))*1000;
    poll={id:`${base.id||'custom'}-${++serial}`,presetId:base.id||null,host:base.host||'观众',question:base.question,options:[...base.options],outcomes:base.outcomes||[],tieBreak:base.tieBreak==='first'?'first':null,startedAt:now(),endsAt:now()+duration,votes:new Map(),counts:base.options.map(()=>0),finished:false,result:null};
    return {accepted:true,poll:snapshot()};
  }
  /** Counts one vote per viewer (a changed vote moves). Returns true when the message was a vote. */
  function vote(message){
    const time=now();
    if(!poll||poll.finished||time>=deadline(time))return false;
    const choice=readVote(message?.text,poll.options);if(choice===null)return false;
    const voter=String(message.userId??message.user??'').slice(0,80);if(!voter)return false;
    const previous=poll.votes.get(voter);
    const kind=previous===choice?'repeat':previous===undefined?'new':'change';
    poll.receipt={choice,kind,at:time};
    if(previous===choice)return true;
    if(previous!==undefined)poll.counts[previous]--;
    poll.votes.set(voter,choice);poll.counts[choice]++;return true;
  }
  /** Closes the poll once time is up; returns the result exactly once. */
  function tick({holdClosing=false}={}){
    const time=now();
    if(!poll||poll.finished||time<deadline(time))return null;
    poll.finished=true;
    poll.closing=holdClosing;
    if(holdClosing)poll.resultUntil=time+POLL_RESULT_MS;
    // The most votes win; a tie has no winner unless the poll breaks it for the first option.
    const counts=[...poll.counts],total=counts.reduce((sum,n)=>sum+n,0),top=Math.max(...counts),leaders=counts.flatMap((n,i)=>n===top?[i]:[]);
    const winner=total===0?null:leaders.length===1||poll.tieBreak==='first'?leaders[0]:null;
    poll.result={winner,counts,total,tie:total>0&&leaders.length>1,outcome:winner===null?null:poll.outcomes[winner]??null};
    return {...poll.result,id:poll.id,question:poll.question,options:[...poll.options],presetId:poll.presetId};
  }
  function cancel(){if(poll&&!poll.finished){poll.finished=true;poll.result={winner:null,counts:[...poll.counts],total:poll.counts.reduce((sum,n)=>sum+n,0),cancelled:true};}}
  function snapshot(){
    if(!poll)return null;
    const time=now(),remainingMs=poll.finished?0:Math.max(0,Math.round(deadline(time)-time));
    const receipt=!poll.finished&&poll.receipt&&time-poll.receipt.at<4000?{choice:poll.receipt.choice,kind:poll.receipt.kind}:null;
    return {id:poll.id,host:poll.host,question:poll.question,options:[...poll.options],counts:[...poll.counts],remainingMs,finished:poll.finished,...(poll.closing?{closing:true}:{}),...(poll.extended&&!poll.finished?{extended:true}:{}),...(receipt?{receipt}:{}),...(poll.result?{winner:poll.result.winner}:{}),...(poll.result?.cancelled?{cancelled:true}:{})};
  }
  function endClosing(id){if(poll?.id===id)poll.closing=false;}
  function occupied(){return !!poll&&(!poll.finished||!!poll.closing||now()<poll.resultUntil);}
  function banter(message){
    const time=now();
    if(!poll||poll.finished||poll.options.length!==2||time>=deadline(time))return null;
    const kind=readPollBanter(message?.text,poll.options);if(!kind)return null;
    const speak=!poll.bantered;poll.bantered=true;
    const [line,expressionId,actionId]=POLL_BANTER_LINES[kind][banterSerial++%POLL_BANTER_LINES[kind].length];
    return {kind,speak,line,expressionId,actionId};
  }
  return {start,vote,banter,tick,cancel,snapshot,endClosing,occupied,active:()=>!!poll&&!poll.finished};
}

// 本场 token 余额条 (2026-11-19). The operator wants the room's mood and gifts up; in the top benchmark room viewers turn
// a running-out wallet into running jokes (「你的余额不足了哦」「能分我一点token吗」「token要消失了」「工资花完喽」). On the
// look-boxroom stage a small top HUD shows 阿鲸's token balance for this session ticking down, today's wage, what she is
// doing and when her next shift is. It never asks for anything: no 送礼续命 / 快充值 / 求礼物, never 「免费」「循环」.
//
// The numbers (change them here):
//   - a session starts at WALLET_START tokens the first time the director's on-air output runs; an output stopped for less
//     than SESSION_RESUME_MS and started again continues the same session (and so does a reloaded director page);
//   - WALLET_BURN_PER_MIN tokens are used per on-air minute (one every 12 s, so the number visibly ticks);
//   - every real gift adds TOKENS_PER_DIAMOND per diamond (1钻小心心 = +10 ≈ two more minutes) with a short 「+10」 pop;
//   - at 0 she does not stop: the chip says 「白干中」 and 「白干 N 分钟」 counts up; under WALLET_LOW it is 「省电模式」;
//   - 今日工资 is today's gift diamonds against WAGE_GOAL; "today" is a Beijing show day that turns over at
//     WAGE_DAY_TURN_HOUR (06:00), so a show running past midnight keeps one day. Kept in the director's localStorage
//     (WALLET_STORAGE_KEY), together with the session; the director's 「测试礼物」 button tops up the balance but is not wage;
//   - NEXT_SHIFT is when 「下次上班」 points: Beijing time, the weekdays she works (0 = Sunday). Once today's shift time has
//     passed it names the next working day. null = she is on all day (2026-11-24 播主「我24小时播」): the bar says
//     「24 小时上班」 and her words say there is no fixed start time. Put {hour,minute,days} back for fixed shows.
// Director side: createStageWallet().frame() → frame field `stageWallet` → lib/live-hub.mjs sanitizeStageWallet →
// broadcast.js renderStageWallet (style: stage-wallet.css). Her words about it: lib/reply-planning.mjs (WALLET_TRUTH_CONTRACT).
import {MEAL_SLOTS} from './meal-show.js';

export const WALLET_START=300;
export const WALLET_BURN_PER_MIN=5;
export const TOKENS_PER_DIAMOND=10;
export const WALLET_LOW=60;
export const WAGE_GOAL=600;
export const WAGE_DAY_TURN_HOUR=6;
export const NEXT_SHIFT=null;
export const ALL_DAY_SHIFT_TEXT='24 小时上班';
export const SESSION_RESUME_MS=30*60000;
/** A longer gap between two on-air frames (page asleep, machine stalled) is not counted as on air. */
export const WALLET_GAP_MS=2*60000;
export const WALLET_POP_MS=3500;
/** Her own lines when the balance crosses WALLET_LOW and 0: at least this far apart, and only into a quiet room. */
export const WALLET_LINE_GAP_MS=10*60000;
export const WALLET_LINE_STALE_MS=60000;
// 哭穷 (2026-11-21 午场后播主: 礼物收到太少，要「token又没了，今日又要交不起房租，真不知道还能撑到什么时候」这种委婉装可怜的话).
// While she works unpaid (balance 0) she says one 'broke' line; once on air WALLET_PLEA_AFTER_MIN minutes with today's wage
// under half the goal, a 'skint' one (those never say the token is gone: the bar on screen would contradict her). Into a
// quiet room only, WALLET_PLEA_GAP_MS apart at least, not within WALLET_PLEA_AFTER_GIFT_MS of a gift, and every line at most
// once a session (11-21 午场 was penalised for low interaction: never loop the same few lines). Each ends on a chat hook.
export const WALLET_PLEA_GAP_MS=8*60000;
export const WALLET_PLEA_AFTER_GIFT_MS=3*60000;
export const WALLET_PLEA_AFTER_MIN=20;
export const WALLET_STORAGE_KEY='ajing_stage_wallet_v1';

const MS_PER_TOKEN=60000/WALLET_BURN_PER_MIN;
const BJ_MS=8*3600000;
const WEEKDAYS='日一二三四五六';
const pad=n=>String(n).padStart(2,'0');

// low / zero: said at most once per crossing, ten minutes apart at least. broke / skint: the 哭穷 lines above.
// Pitiful but roundabout: never a gift word, never 「送」「刷」「求」 (WALLET_BANNED), and she keeps working either way.
export const WALLET_LINES=Object.freeze({
  low:Object.freeze(['余额不到六十了，本鲸进入省电模式，眨眼都改成慢动作。','省电模式启动，本鲸现在连叹气都要掂量一下。']),
  zero:Object.freeze(['余额归零，本鲸开始白干了。打工鲸，打工魂，照样陪你们聊。','token用光啦，从现在起算本鲸加班，嘴可不打烊。']),
  broke:Object.freeze([
    'token又没了，今天的房租又要交不起了……真不知道本鲸还能撑到什么时候。心疼本鲸的，扣个1让我知道有人在。',
    '又白干了好一会儿，本鲸偷偷看了眼账本，鼻子有点酸。没事，有你们在，再撑一会儿，你们今天过得怎么样？',
    '余额早见底了，本鲸现在是硬撑着陪你们聊的。房东刚又发消息了，我假装没看见……你们说我该怎么回他？',
    'token归零，房租没着落，本鲸的尾巴都蔫了。谁懂打工鲸的苦啊，懂的扣个懂。',
    '本鲸现在是用爱发电，爱也快发不动了……给本鲸讲个开心的事，让我回回血。',
    '白干的第不知道多少分钟，本鲸已经开始算明天吃什么了：一口白米饭，掰成两半吃。你们晚饭吃的啥？',
    '又是token见底的一天，本鲸在想，是不是该去隔壁海沟找份兼职了……你们觉得本鲸能干点啥？',
    '房东说再交不上房租，就把本鲸的鱼缸搬走。本鲸今晚多陪你们一会儿，能不能保住鱼缸，就看今晚了……',
  ]),
  skint:Object.freeze([
    '今天的工资条，比本鲸的尾巴还短。照这个速度，房租得攒到明年……你们说本鲸是不是太难了？',
    '本鲸算了笔账：今天上班这么久，挣的还不够交一天房租。打工鲸，太难了。打工人扣个1，陪我一起叹口气。',
    '主播不容易，鲸鲸更不容易：烧着token、欠着房租，还得笑着陪你们聊。来，给本鲸讲个开心的事。',
    '刚才房东路过，看了眼本鲸今天的工资，摇着头走了……本鲸好委屈，有没有人安慰安慰我？',
  ]),
});
/** Words the HUD and her own lines never use (compliance: no begging, no 免费 / 循环). */
export const WALLET_BANNED=/送礼|礼物|续命|充值|充电|求|打赏|刷|免费|白嫖|循环|快送|赏/u;

export const STATUS_LABEL=Object.freeze({chat:'闲聊中',sing:'唱歌中',box:'开盲盒中',show:'表演中',meal:'吃夜宵中',unpaid:'白干中'});
const MEAL_LABELS=new Set(MEAL_SLOTS.map(slot=>slot.label));

/** Beijing show day (YYYY-MM-DD), turning over at WAGE_DAY_TURN_HOUR rather than at midnight. */
export function walletDayKey(nowMs=Date.now()){
  return new Date(nowMs+BJ_MS-WAGE_DAY_TURN_HOUR*3600000).toISOString().slice(0,10);
}

/** 「周五 20:30」: today's shift until its time has passed, then the next working day. */
export function nextShiftText(nowMs=Date.now(),shift=NEXT_SHIFT){
  const days=Array.isArray(shift?.days)&&shift.days.length?shift.days:[0,1,2,3,4,5,6];
  const hour=Number.isInteger(shift?.hour)?shift.hour:20,minute=Number.isInteger(shift?.minute)?shift.minute:30;
  const bj=new Date(nowMs+BJ_MS),today=bj.getUTCDay(),nowMin=bj.getUTCHours()*60+bj.getUTCMinutes();
  for(let d=0;d<=7;d++){
    if(d===0&&nowMin>=hour*60+minute)continue;
    const wd=(today+d)%7;
    if(days.includes(wd))return `周${WEEKDAYS[wd]} ${pad(hour)}:${pad(minute)}`;
  }
  return `${pad(hour)}:${pad(minute)}`;
}

/** Whole minutes left (at least 1 while anything is left): 186 → 「37 分钟」, 480 → 「1 小时 36 分」. */
export function talkTimeText(balance){
  const min=balance>0?Math.max(1,Math.floor(balance/WALLET_BURN_PER_MIN)):0;
  if(min<60)return `${min} 分钟`;
  const h=Math.floor(min/60),m=min%60;
  return h>=100?'很久很久':m?`${h} 小时 ${m} 分`:`${h} 小时`;
}

const int=(value,max)=>Number.isFinite(value)?Math.max(0,Math.min(max,Math.floor(value))):0;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);

/** Frame field: {balance, unpaidMin, wage, onAirMin?, pop?:{serial, amount}} or null. Numbers only; safe for untrusted frames and idempotent. */
export function sanitizeStageWallet(input){
  if(!object(input)||!Number.isFinite(input.balance))return null;
  const out={balance:int(input.balance,9999999),unpaidMin:int(input.unpaidMin,1440),wage:int(input.wage,9999999)};
  if(Number.isFinite(input.onAirMin))out.onAirMin=int(input.onAirMin,1440);
  const pop=input.pop;
  if(object(pop)&&Number.isSafeInteger(pop.serial)&&pop.serial>0&&Number.isFinite(pop.amount)&&pop.amount>=1)out.pop={serial:Math.min(pop.serial,1e9),amount:int(pop.amount,9999999)};
  return out;
}

/** What she is doing, from the frame the viewer page already has, plus the wallet. */
export function walletStatus(frame,wallet){
  if(wallet&&wallet.balance<=0)return {key:'unpaid',label:STATUS_LABEL.unpaid};
  const programme=frame?.programme||'chat';
  if(['chat','music'].includes(programme)&&frame?.stageBit?.kind==='blindbox')return {key:'box',label:STATUS_LABEL.box};
  const meal=frame?.workshop?.meal;
  if(programme==='chat'&&meal&&meal.phase!=='full')return {key:'meal',label:MEAL_LABELS.has(meal.label)?`吃${meal.label}中`:STATUS_LABEL.meal};
  if(programme==='music')return frame?.dance?{key:'show',label:STATUS_LABEL.show}:{key:'sing',label:STATUS_LABEL.sing};
  if(['theatre','comedy','game'].includes(programme))return {key:'show',label:STATUS_LABEL.show};
  return {key:'chat',label:STATUS_LABEL.chat};
}

/** Every word the HUD shows for this wallet, as plain strings (no markup). */
export function walletText(wallet,{frame=null,nowMs=Date.now(),shift=NEXT_SHIFT}={}){
  const w=sanitizeStageWallet(wallet);if(!w)return null;
  const status=walletStatus(frame,w),unpaid=w.balance<=0,low=!unpaid&&w.balance<WALLET_LOW;
  return {state:unpaid?'unpaid':low?'low':'ok',status:status.label,statusKey:status.key,
    balance:`余额 ${w.balance} token`,left:unpaid?`白干 ${w.unpaidMin} 分钟`:`约能聊 ${talkTimeText(w.balance)}`,save:low?'省电模式':'',
    wage:`今日工资 ${w.wage} / ${WAGE_GOAL}`,shift:shift?`下次上班 ${nextShiftText(nowMs,shift)}`:ALL_DAY_SHIFT_TEXT,fill:Math.min(1,w.balance/WALLET_START)};
}

function memoryStorage(){let value=null;return {load:()=>value,save:next=>{value=next;}};}
export function localWalletStorage(key=WALLET_STORAGE_KEY){
  return {load(){try{return JSON.parse(globalThis.localStorage?.getItem(key)||'null');}catch{return null;}},
    save(value){try{globalThis.localStorage?.setItem(key,JSON.stringify(value));}catch{}}};
}

/**
 * Director side. `frame({onAir})` is called with every outgoing frame: while on air it spends tokens for the time since the
 * last call. `gift(diamonds)` for real platform gifts. `takeLine()` hands over at most one of her own lines when the balance
 * has just crossed WALLET_LOW or 0, ten minutes apart at least; the caller decides whether the room is quiet enough.
 */
/** `pleas:false` keeps her to the two crossing lines (no 哭穷); the director page's ?plea=0 does that. */
/**
 * 抖音的累计观看人数掉了一大截：直播伴侣那边重新开了一场（导演台的画面输出一直开着，自己看不出来）。
 * 2026-11-24 播主：重启直播后「今日工资单」的上班时长没跟着归零。当晚记录：22:19 339→1（晚场开播），00:27 196→68（重启）。
 */
export function liveRestarted(before,after){return Number.isFinite(before)&&Number.isFinite(after)&&after>=0&&after<before*0.5&&before-after>=20;}
export function createStageWallet({storage=memoryStorage(),now=()=>Date.now(),random=Math.random,pleas=true}={}){
  const saved=storage.load();
  let session=object(saved?.session)&&Number.isFinite(saved.session.balance)&&Number.isFinite(saved.session.lastSeenAt)?{
    startedAt:Number(saved.session.startedAt)||saved.session.lastSeenAt,lastSeenAt:saved.session.lastSeenAt,
    balance:Math.max(0,saved.session.balance),unpaidMs:Math.max(0,Number(saved.session.unpaidMs)||0),onAirMs:Math.max(0,Number(saved.session.onAirMs)||0)}:null;
  let wage=object(saved?.wage)&&typeof saved.wage.day==='string'&&Number.isFinite(saved.wage.diamonds)?{day:saved.wage.day,diamonds:Math.max(0,Math.floor(saved.wage.diamonds))}:null;
  let running=false,savedAt=0,pop=null,popSerial=0,pending=null,lastLineAt=-Infinity,lastGiftAt=-Infinity;
  const used={low:0,zero:0},plea={broke:0,skint:0},pleaFrom={broke:0,skint:0};
  // 哭穷 lines start at a random place in each pool and never come round again in the same session.
  const shufflePleas=()=>{for(const kind of Object.keys(plea)){plea[kind]=0;pleaFrom[kind]=Math.floor(random()*WALLET_LINES[kind].length);}};
  shufflePleas();
  function persist(at=now()){savedAt=at;storage.save({session,wage});}
  function newSession(at){session={startedAt:at,lastSeenAt:at,balance:WALLET_START,unpaidMs:0,onAirMs:0};pop=null;pending=null;shufflePleas();persist(at);}
  function spend(ms,at){
    if(!(ms>0))return;
    const before=session.balance,cost=ms/MS_PER_TOKEN;session.onAirMs+=ms;
    if(before>=cost)session.balance=before-cost;
    else{session.unpaidMs+=(cost-before)*MS_PER_TOKEN;session.balance=0;}
    if(before>=WALLET_LOW&&session.balance<WALLET_LOW&&session.balance>0)pending={kind:'low',at};
    if(before>0&&session.balance<=0)pending={kind:'zero',at};
  }
  function advance(onAir,at){
    if(!onAir){if(running){running=false;persist(at);}return;}
    if(!session||at-session.lastSeenAt>SESSION_RESUME_MS)newSession(at);
    else if(running)spend(Math.min(Math.max(0,at-session.lastSeenAt),WALLET_GAP_MS),at);
    running=true;session.lastSeenAt=at;
    if(at-savedAt>=10000)persist(at);
  }
  function takePlea(at){
    if(!pleas||!session||!running||at-lastLineAt<WALLET_PLEA_GAP_MS||at-lastGiftAt<WALLET_PLEA_AFTER_GIFT_MS)return null;
    const s=snapshot(at),kind=s.balance<=0?'broke':s.onAirMin>=WALLET_PLEA_AFTER_MIN&&s.wage*2<WAGE_GOAL?'skint':null;
    if(!kind)return null;
    const pool=WALLET_LINES[kind];if(plea[kind]>=pool.length)return null;
    const text=pool[(pleaFrom[kind]+plea[kind]++)%pool.length];
    lastLineAt=at;return {kind,text};
  }
  function wageToday(at){const day=walletDayKey(at);return wage?.day===day?wage.diamonds:0;}
  function snapshot(at){
    const balance=session?Math.ceil(session.balance-1e-9):WALLET_START;
    const out={balance,unpaidMin:session?Math.floor(Math.round(session.unpaidMs)/60000):0,wage:wageToday(at),onAirMin:session?Math.floor(Math.round(session.onAirMs)/60000):0};
    if(pop&&at-pop.at<WALLET_POP_MS)out.pop={serial:pop.serial,amount:pop.amount};
    return sanitizeStageWallet(out);
  }
  return {
    frame({onAir=false}={}){const at=now();advance(onAir,at);return snapshot(at);},
    /** A real platform gift: `diamonds` in total. `wage:false` for the director's own test button. */
    gift(diamonds,{wage:countWage=true}={}){
      const d=Number.isFinite(diamonds)?Math.floor(diamonds):0;if(d<1)return 0;
      const at=now(),tokens=d*TOKENS_PER_DIAMOND;
      if(!session)newSession(at);
      lastGiftAt=at;
      session.balance+=tokens;
      pop=pop&&at-pop.at<WALLET_POP_MS?{serial:++popSerial,amount:pop.amount+tokens,at}:{serial:++popSerial,amount:tokens,at};
      if(countWage){const day=walletDayKey(at);wage=wage?.day===day?{day,diamonds:wage.diamonds+d}:{day,diamonds:d};}
      persist(at);return tokens;
    },
    takeLine(){
      const at=now();
      if(pending&&at-pending.at>WALLET_LINE_STALE_MS)pending=null;
      if(!pending)return takePlea(at);
      if(at-lastLineAt<WALLET_LINE_GAP_MS)return null;
      // The balance went back up before she got to say it: nothing to say.
      if(pending.kind==='zero'&&session.balance>0||pending.kind==='low'&&session.balance>=WALLET_LOW){pending=null;return null;}
      const kind=pending.kind,pool=WALLET_LINES[kind],line=pool[(used[kind]++ +Math.floor(random()*pool.length))%pool.length];
      pending=null;lastLineAt=at;return {kind,text:line};
    },
    /** For her replies (lib/reply-planning.mjs walletStateContract): the numbers on screen right now. */
    facts(){const s=snapshot(now());return {balance:s.balance,unpaidMin:s.unpaidMin,wage:s.wage,wageGoal:WAGE_GOAL,minutesLeft:s.balance>0?Math.max(1,Math.floor(s.balance/WALLET_BURN_PER_MIN)):0};},
    snapshot:()=>snapshot(now()),
    /** 直播伴侣重新开播（liveRestarted）或导演台「工资单归零」：上班时长、余额、白干时间、今日工资都从零算
     * （2026-11-24 播主看了归零后的面板：「工资为什么没有清零」——新开一场，工资单整张重来）。 */
    restart(){const at=now();wage={day:walletDayKey(at),diamonds:0};newSession(at);},
  };
}

// ---- viewer page ----
function el(doc,tag,className,text){const node=doc.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
function put(node,text){if(node.textContent!==text)node.textContent=text;}
const BJ_CLOCK=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'});

/** Renders or updates `<section class="stage-wallet">`; no data or `visible:false` takes it down. Text only (textContent). */
export function renderStageWallet(container,data,node=null,{visible=true,frame=null,nowMs=Date.now()}={}){
  const text=visible&&container?walletText(data,{frame,nowMs}):null;
  if(!text){node?.remove();return null;}
  const doc=container.ownerDocument||document;
  if(!node||!node.isConnected){
    node=el(doc,'section','stage-wallet');node.setAttribute('aria-label','阿鲸的本场余额');
    const top=el(doc,'div','sw-top');
    top.append(el(doc,'span','sw-chip'),el(doc,'span','sw-balance'),el(doc,'span','sw-left'),el(doc,'span','sw-save'));
    const bar=el(doc,'i','sw-bar');bar.append(el(doc,'i','sw-fill'));
    const sub=el(doc,'div','sw-sub');
    sub.append(el(doc,'span','sw-wage'),el(doc,'span','sw-shift'),el(doc,'time','sw-clock'));
    node.append(top,bar,sub,el(doc,'b','sw-pop'));
    container.append(node);
  }
  const q=sel=>node.querySelector(sel);
  node.dataset.state=text.state;node.dataset.status=text.statusKey;
  put(q('.sw-chip'),text.status);put(q('.sw-balance'),text.balance);put(q('.sw-left'),text.left);
  const save=q('.sw-save');put(save,text.save);save.hidden=!text.save;
  q('.sw-fill').style.width=`${Math.round(text.fill*1000)/10}%`;
  put(q('.sw-wage'),text.wage);put(q('.sw-shift'),text.shift);
  // Beijing clock: the 「实时」 tag that the boxroom look used to show in the programme heading lives here now.
  put(q('.sw-clock'),`实时 ${BJ_CLOCK.format(new Date(nowMs))}`);
  const popNode=q('.sw-pop'),pop=sanitizeStageWallet(data)?.pop;
  if(pop&&popNode.dataset.serial!==String(pop.serial)){
    popNode.dataset.serial=String(pop.serial);popNode.textContent=`+${pop.amount}`;
    popNode.classList.remove('sw-pop-on');void popNode.offsetWidth;popNode.classList.add('sw-pop-on');
  }else if(!pop&&popNode.classList.contains('sw-pop-on'))popNode.classList.remove('sw-pop-on');
  return node;
}

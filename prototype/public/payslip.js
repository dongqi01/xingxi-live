// "今日工资条" (research 2026-11-05): the leading comparable room's most shared
// clip was its payday slip — hours, jobs, times caught, pay and the boss's
// remark. Ours is the landlord's version, built from this session's story
// numbers, shown for a few seconds at sign-off and safe to screenshot.
// Only fictional story TK and counts; no viewer names except the top supporter.
import {nameInfo,isUnsafeName,FALLBACK_NAME,NEWCOMER_NAME} from './speakable-name.js';
import {formatLikes} from './like-milestones.js';
import {parseSingingTitle} from './singing-style.js';

const clean=(value,max)=>String(value??'').normalize('NFKC').replace(/[^\p{L}\p{N}_·]/gu,'').slice(0,max);
const minutes=ms=>Math.max(0,Math.round(ms/60000));

/** start/end: workshop snapshots; gifts: {count,tk,top:[[name,tk]...]} for this session. */
export function buildPayslip({start={},end={},gifts={},startedAt=0,now=Date.now()}={}){
  const n=key=>Math.max(0,(Number(end[key])||0)-(Number(start[key])||0));
  const jobs=n('completed'),wage=n('earned'),knocks=n('knocks'),tk=Math.max(0,Number(gifts.tk)||0),count=Math.max(0,Number(gifts.count)||0);
  const [topName,topTk]=Array.isArray(gifts.top?.[0])?gifts.top[0]:[];
  const rows=[['上班时长',`${minutes(now-startedAt)} 分钟`],['回信接单',`${jobs} 单`],['打工收入',`${wage} TK`],['观众投喂',`${count} 份 · ${tk} TK`],['被房东敲门',`${knocks} 次`]];
  if(topName)rows.push(['今日最佳海友',`${clean(topName,8)}（${Math.max(0,Number(topTk)||0)} TK）`]);
  const paid=end.rentStatus==='paid',dark=end.power==='off',total=wage+tk;
  const comment=dark?'电费都欠着，还好意思下班？明天早点来。':end.rentStatus==='due'?'房租还差着呢，明天接着干。':paid?'房租交了，算你识相，下班吧。':total>=600?'今天挺能干，下个月房租别拖。':'就这点收入？明天多接几单。';
  return {title:'今日工资条',rows,total:`${total} TK`,comment,remark:'房东点评'};
}

// V29 「阿鲸的今日日记」 (sign-off: dance 准点下班 → payslip → diary): at most three
// short lines about what really happened this session, read in a gentle voice.
// Only what the whole room saw is kept — names she can say aloud, song and dance
// titles, gift names and counts. No chat text, viewer key or sad/private topic
// (the same words as PRIVATE in highlights.js) ever goes in.
export const DIARY_PRIVATE=/失恋|分手|被裁|裁员|生病|医院|手术|抑郁|焦虑|去世|离婚|自杀|轻生|不想活|想死|活着.{0,2}没(?:意思|意义|盼头)|割腕|跳楼|心理援助|热线|家暴|电话|地址|身份证|微信号|学校|班级/u;
// Requests made for the whole room ("大家", "献给点赞的大家") name nobody.
const SHARED=/^(?:大家|点赞的大家|海友|本地海友|观众|匿名观众|寿星)$/u;
const BIG_GIFT=520;
/** A name she can say aloud; '' for a platform default, a stand-in or a word she must not say. */
const sayName=value=>{const info=nameInfo(value);return info.kind==='name'&&info.say!==FALLBACK_NAME&&info.say!==NEWCOMER_NAME&&!SHARED.test(info.say)&&!DIARY_PRIVATE.test(info.say)?info.say:'';};
/** A song, dance or gift title as letters only ("稻香 · 晚安版 · 片段" is 稻香); '' when it carries a private or unsayable word. */
export const diaryTitle=value=>{const t=parseSingingTitle(String(value??'').normalize('NFKC')).title.replace(/^原创·/u,'').replace(/[·・(（]?片段[)）]?$/u,'').replace(/[^\p{L}\p{N}·]/gu,'').replace(/^·+|·+$/gu,'').slice(0,12);return t&&!DIARY_PRIVATE.test(t)&&!isUnsafeName(t)?t:'';};
const tally=(value,max=1e6)=>Math.max(0,Math.min(max,Math.floor(Number(value)||0)));

/** Collects this session's diary moments as they happen (app-v04.js). */
export function createDayLog({maxShows=40,maxPresents=2000}={}){
  const birthdays=new Map(),regulars=new Set(),senders=new Set(),presents=new Map(),shows=[],goals=new Set();let gifts=0,bangs=0,powerCuts=0,serial=0;
  return {
    /** A birthday wall for this viewer; wishes is the wall's count once it has closed. */
    birthday(name,wishes=0){const who=sayName(name);birthdays.set(who,Math.max(birthdays.get(who)||0,tally(wishes,1e5)));},
    /** A returning viewer greeted as a regular (探班). */
    regular(name){const who=sayName(name);if(who)regulars.add(who);},
    /** A platform gift event as received; a sender's gifts of one kind add up. */
    gift(event){
      const count=Number.isSafeInteger(event?.gift?.count)&&event.gift.count>0?event.gift.count:1,unit=Number.isSafeInteger(event?.gift?.diamondCount)&&event.gift.diamondCount>0?event.gift.diamondCount:1;
      gifts+=count;senders.add(String(event?.user?.id??event?.user?.nickname??event?.user??'').slice(0,80));
      const who=sayName(event?.user?.nickname??event?.user?.name??event?.user),gift=diaryTitle(event?.gift?.name),diamonds=Math.min(1e9,count*unit);if(!gift)return;
      // Gifts from people she cannot name never add up: two strangers are not one big gift.
      const key=who?`${who}|${gift}`:`|${gift}|${++serial}`;if(!who&&diamonds<BIG_GIFT||!presents.has(key)&&presents.size>=maxPresents)return;
      const entry=presents.get(key)||{name:who,gift,diamonds:0};entry.diamonds+=diamonds;presents.set(key,entry);
    },
    /** A song or dance as it starts on stage; who is the requester's display name ("献给X" for a dedication). */
    show({kind,title,who}={}){
      const name=diaryTitle(title);if(!name||!['song','dance'].includes(kind))return;
      const raw=String(who??'').normalize('NFKC').trim(),person=sayName(raw.replace(/^献给/u,''));
      shows.push({kind,title:name,who:person,...(person&&/^献给/u.test(raw)?{dedicated:true}:{})});if(shows.length>maxShows)shows.shift();
    },
    bang(){bangs++;},
    likeGoal(goal){const n=tally(goal,1e9);if(n)goals.add(n);},
    story(type){if(type==='power-cut')powerCuts++;},
    snapshot(){return {birthdays:[...birthdays].map(([name,wishes])=>({name,wishes})),regulars:[...regulars],presents:[...presents.values()].map(p=>({...p})),shows:shows.map(s=>({...s})),likeGoals:[...goals],gifts,givers:senders.size,bangs,powerCuts};},
  };
}

/** Any object → the diary facts shape; the server re-cleans what the page sends. */
export function cleanDiaryFacts(value={}){
  const v=value&&typeof value==='object'?value:{},list=(items,max)=>Array.isArray(items)?items.slice(0,max):[];
  const show=s=>{const title=diaryTitle(s?.title);if(!title)return null;const who=sayName(s?.who);return {title,who,...(who&&s?.dedicated===true?{dedicated:true}:{})};};
  return {
    minutes:tally(v.minutes,1440),letters:tally(v.letters,1e5),gifts:tally(v.gifts),givers:tally(v.givers,1e5),bangs:tally(v.bangs,1e5),powerCuts:tally(v.powerCuts,100),knocks:tally(v.knocks,100),
    birthdays:list(v.birthdays,3).map(b=>({name:sayName(b?.name),wishes:tally(b?.wishes,1e5)})),
    bigGifts:list(v.bigGifts,3).map(g=>({name:sayName(g?.name),gift:diaryTitle(g?.gift)})).filter(g=>g.gift),
    regulars:[...new Set(list(v.regulars,3).map(sayName).filter(Boolean))],
    songs:list(v.songs,3).map(show).filter(Boolean),dances:list(v.dances,3).map(show).filter(Boolean),
    likeGoals:[...new Set(list(v.likeGoals,3).map(n=>tally(n,1e9)).filter(Boolean))],
  };
}

/**
 * The day log plus this session's payslip numbers → diary facts. skip: names said
 * to be minors, whose big gifts are thanked live but never written down.
 */
export function diaryFacts(log={},{start={},end={},startedAt=0,now=Date.now(),skip=[]}={}){
  const n=key=>Math.max(0,(Number(end[key])||0)-(Number(start[key])||0)),hidden=new Set([...skip].map(sayName));
  // Viewer requests first, then the room's own shows; the latest of each title.
  const picked=kind=>{const seen=new Set(),out=[];for(const s of [...(log.shows||[])].reverse())if(s.kind===kind&&!seen.has(s.title)){seen.add(s.title);out.push(s);}return out.sort((a,b)=>(b.who?1:0)-(a.who?1:0)).slice(0,3);};
  return cleanDiaryFacts({minutes:minutes(now-startedAt),letters:n('completed'),knocks:n('knocks'),gifts:log.gifts,givers:log.givers,bangs:log.bangs,powerCuts:log.powerCuts,
    birthdays:log.birthdays,regulars:log.regulars,songs:picked('song'),dances:picked('dance'),likeGoals:[...(log.likeGoals||[])].sort((a,b)=>b-a),
    bigGifts:(log.presents||[]).filter(p=>p.diamonds>=BIG_GIFT&&!hidden.has(p.name)).sort((a,b)=>b.diamonds-a.diamonds)});
}

/** What the model reads: the facts in plain words, empty ones left out. */
export function diaryPromptFacts(value){
  const f=cleanDiaryFacts(value),out={'今天上班':`${f.minutes}分钟`},who=name=>name||'一位海友';
  const shown=s=>`《${s.title}》${s.who?s.dedicated?`（献给${s.who}）`:`（${s.who}点的）`:''}`;
  if(f.letters)out['回了信']=`${f.letters}封`;
  if(f.birthdays.length)out['过生日的海友']=f.birthdays.map(b=>who(b.name)+(b.wishes?`（${b.wishes}个人发了生日快乐）`:''));
  if(f.bigGifts.length)out['送了大礼物']=f.bigGifts.map(g=>`${who(g.name)}送了${g.gift}`);
  if(f.gifts)out['收到礼物']=`${f.gifts}份，来自${f.givers||1}位海友`;
  if(f.regulars.length)out['老朋友回来探班']=f.regulars;
  if(f.songs.length)out['唱了']=f.songs.map(shown);
  if(f.dances.length)out['跳了']=f.dances.map(shown);
  // Only the highest goal: "1万" and "3000" side by side read as "1万3000".
  if(f.likeGoals.length)out['点赞冲到了']=formatLikes(Math.max(...f.likeGoals));
  if(f.bangs)out['被观众砰']=`${f.bangs}次`;
  if(f.powerCuts)out['停电']=`${f.powerCuts}次`;
  if(f.knocks)out['房东来敲门催租']=`${f.knocks}次`;
  return out;
}

// The template keeps to the same facts: the first two that happened, then a warm goodbye.
// 下一场 (2026-11-10): 「明天见」 named no time, so nobody knew when to come back. When the operator has typed the next
// show's time on the director page, she says it after the diary. Only a short plain time passes: Chinese, digits, a colon.
// 2026-11-20 晚场复盘: 回访 went from 3% to 8%; a fixed time gives regulars a reason to come back. The 「下一场」 box on the
// live panel (live-studio nextShow()) was always left empty, so the sign-off never said when. Empty box: this default.
// The usual shows start about 07:30 and 18:30 Beijing time: signing off before noon points to tonight, later to tomorrow morning.
export const NEXT_SHOW_TIMES=Object.freeze({evening:'今晚6点半',morning:'明早7点半'});
export function defaultNextShow(beijingHourNow){const h=Number(beijingHourNow);return Number.isFinite(h)&&h>=4&&h<12?NEXT_SHOW_TIMES.evening:NEXT_SHOW_TIMES.morning;}
export function nextShowLine(value){
  const time=String(value??'').normalize('NFKC').replace(/\s+/gu,'').trim();
  if(!time||[...time].length>12||!/^[\p{Script=Han}0-9:]+$/u.test(time)||!/[0-9零一二两三四五六七八九十]/u.test(time))return '';
  return `下一场${time}，本鲸在信箱等你们。`;
}
const DIARY_CLOSINGS=['……才没有舍不得你们，明天见。','今天谢谢你们陪着本鲸，明天见。','本鲸下班了，你们也早点休息，明天见。'];
// Short enough that the whole page is read in under 20 s and passes lib/diary.mjs (26 a line, 66 in all).
const fit=(...lines)=>lines.find(line=>[...line].length<=24)||lines.at(-1);
const both=names=>names.length>1?`${names[0]}和${names[1]}`:names[0];
/** Two or three lines from the facts alone, ending with 明天见. */
export function templateDiary(value,{seed}={}){
  const f=cleanDiaryFacts(value),lines=[],who=name=>name||'有位海友';
  const birthdaySong=f.songs.find(s=>/生日快乐/u.test(s.title)),named=f.birthdays.map(b=>b.name).filter(Boolean);
  const song=f.songs.find(s=>s!==birthdaySong),dance=f.dances[0],giftNames=f.bigGifts.map(g=>g.name).filter(Boolean),b=f.birthdays[0],g=f.bigGifts[0];
  // Most memorable first; alternatives of one kind (two birthdays or one) share a kind.
  const moments=[
    ['birthday',()=>named.length>1&&`${both(named)}今天都过生日，本鲸都记下了。`],
    ['birthday',()=>b&&(birthdaySong?fit(`今天陪${who(b.name)}过了生日，还唱了生日歌。`,'今天有海友过生日，本鲸还唱了生日歌。'):b.wishes>1?fit(`${who(b.name)}今天过生日，${b.wishes}个人一起送了祝福。`,`今天有海友过生日，${b.wishes}个人一起送了祝福。`):fit(`今天${who(b.name)}过生日，本鲸把这天记下了。`,'今天有海友过生日，本鲸把这天记下了。'))],
    ['gift',()=>giftNames.length>1&&fit(`${both(giftNames)}送了大礼，本鲸都偷偷记下了。`,'今天收到好几份大礼，本鲸都偷偷记下了。')],
    ['gift',()=>g&&fit(`${who(g.name)}送了${g.gift}，本鲸嘴上不说，心里记着。`,`${who(g.name)}送了${g.gift}，本鲸心里记着。`,`有位海友送了${g.gift}，本鲸心里记着。`)],
    ['likes',()=>f.likeGoals.length&&`大家把点赞冲到了${formatLikes(Math.max(...f.likeGoals))}，本鲸都看见了。`],
    ['regular',()=>f.regulars.length&&fit(`${both(f.regulars)}又来探班了，椅子一直给${f.regulars.length>1?'你们':'你'}留着。`,`${f.regulars[0]}又来探班了，椅子一直给你留着。`,'老朋友又来探班了，椅子一直给你们留着。')],
    ['song',()=>song&&fit(song.who?song.dedicated?`给${song.who}唱了《${song.title}》，跑没跑调不许说。`:`唱了${song.who}点的《${song.title}》，跑没跑调不许说。`:`唱了《${song.title}》，跑没跑调不许说。`,`唱了《${song.title}》，跑没跑调不许说。`,'今天还唱了歌，跑没跑调不许说。')],
    ['dance',()=>dance&&fit(dance.who?dance.dedicated?`给${dance.who}跳了《${dance.title}》，腰差点没保住。`:`跳了${dance.who}点的《${dance.title}》，腰差点没保住。`:`跳了《${dance.title}》，腰差点没保住。`,`跳了《${dance.title}》，腰差点没保住。`,'今天还跳了舞，腰差点没保住。')],
    ['bang',()=>f.bangs>=3&&`被大家砰了${f.bangs}次，本鲸次次都爬起来了。`],
    ['power',()=>f.powerCuts&&`中途停了${f.powerCuts>1?f.powerCuts+'回':'一回'}电，摸黑也没耽误回信。`],
    ['landlord',()=>f.knocks&&`房东来敲了${f.knocks}次门，本鲸硬是扛住了。`],
    ['bang',()=>f.bangs&&`被大家砰了${f.bangs}次，本鲸躺得很专业。`],
    ['letters',()=>f.letters&&`今天回了${f.letters}封信，手都写酸了。`],
    ['gifts',()=>f.gifts&&`今天收到${f.gifts}份投喂，本鲸都记着呢。`],
  ];
  const used=new Set();
  for(const [kind,line] of moments){
    if(lines.length>=2)break;
    if(used.has(kind))continue;
    const text=line();if(text){lines.push(text);used.add(kind);}
  }
  if(!lines.length)lines.push('今天信箱很安静，本鲸也认真值完了班。');
  const pick=Number.isSafeInteger(seed)?seed:f.minutes+f.bangs+f.gifts+f.letters;
  lines.push(DIARY_CLOSINGS[Math.abs(pick)%DIARY_CLOSINGS.length]);
  return lines;
}

const WEEKDAYS='日一二三四五六';
/** The stage card for the diary: {kind:'diary',title,date,lines}, or null without lines. */
export function diaryCard(lines,{now=Date.now()}={}){
  const list=Array.isArray(lines)?lines.filter(line=>typeof line==='string'&&line.trim()).slice(0,3).map(line=>line.trim().slice(0,40)):[];
  if(!list.length)return null;
  // Beijing date, like the rest of the room's clock (beijing-time.js).
  const day=new Date(now+8*3600000);
  return {kind:'diary',title:'阿鲸的今日日记',date:`${day.getUTCMonth()+1}月${day.getUTCDate()}日 星期${WEEKDAYS[day.getUTCDay()]}`,lines:list};
}

/**
 * Creates or updates the sign-off card (the payslip, then the diary in the same
 * place); returns it, or null when there is nothing to show. A frame repeating
 * the same card leaves it alone, so its entrance plays once.
 */
export function renderPayslipCard(container,payslip,card=null){
  if(!container)return null;
  if(!payslip){card?.remove();return null;}
  if(!card||!card.isConnected){card=document.createElement('section');container.append(card);}
  const key=JSON.stringify(payslip);if(card.dataset.key===key)return card;card.dataset.key=key;
  const diary=payslip.kind==='diary';card.className=diary?'stage-payslip stage-diary':'stage-payslip';
  card.replaceChildren();
  const title=document.createElement('h3');title.textContent=payslip.title;
  if(diary){
    const date=document.createElement('p');date.className='stage-diary-date';date.textContent=payslip.date||'';
    const list=document.createElement('ol');list.className='stage-diary-lines';
    for(const line of payslip.lines||[]){const item=document.createElement('li');item.textContent=line;list.append(item);}
    const sign=document.createElement('p');sign.className='stage-diary-sign';sign.textContent='—— 值班员 阿鲸';
    card.append(title,date,list,sign);return card;
  }
  const list=document.createElement('dl');
  for(const [label,value] of payslip.rows){const dt=document.createElement('dt');dt.textContent=label;const dd=document.createElement('dd');dd.textContent=value;list.append(dt,dd);}
  const total=document.createElement('p');total.className='stage-payslip-total';total.textContent=`实发 ${payslip.total}`;
  const remark=document.createElement('p');remark.className='stage-payslip-remark';remark.textContent=`${payslip.remark}：${payslip.comment}`;
  card.append(title,list,total,remark);return card;
}

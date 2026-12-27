// Viewers entering and following get named (research 2026-11-05: in comparable
// rooms "欢迎一下我""跟我说晚安" were among the most frequent requests, and a
// follow is the start of every later gift). Greetings are rare and short: at
// most one per window, names combined, never while she is answering someone.
// V28: names are said through speakableName (no "用户8237461" read digit by
// digit), and a single newcomer with a real name is offered to the nickname
// welcome (/api/greet) through `nickname`; the template text is the fallback.
import {nameInfo,FALLBACK_NAME,NEWCOMER_NAME} from './speakable-name.js';
import {readBareDigit} from './live-poll.js';
import {fanLevelOf,fanEnterLine,fanClubLine,FAN_ASIDE} from './fan-club.js';
// Matching key for a nickname (who spoke, who entered); what she says is the speakable name.
const clean=value=>String(value??'').normalize('NFKC').replace(/[^\p{L}\p{N}_·]/gu,'').slice(0,24);
const ENTER={
  night:['这么晚还来，{names}也是夜猫子啊。','{names}，这个点还不睡，进来坐吧。'],
  morning:['早啊{names}，起这么早，佩服。','{names}早，信箱开着呢。'],
  day:['欢迎{names}，随便坐。','{names}来啦，信箱开着呢。'],
  evening:['晚上好{names}，找个位置坐。','{names}来啦，今晚的信还热乎着。'],
};
// A viewer back on another day (from the local visit log) or back ≥2h later today is recognised by name.
const REGULAR=['又是{name}！第{n}次来了，今天过得顺心吗？','{name}回来啦，第{n}次了，刚忙完还是来摸鱼？','哟，{name}，第{n}次来，今天想唠嗑还是开盲盒？'];
const SAME_DAY_RETURN=['{name}又溜达回来啦！隔了一阵没见，刚忙完还是回来唠两句？','哟，{name}去而复返！深海信箱给你留着座呢，这会儿想聊啥？'];
const punWorth=say=>([...say].length>=2&&/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\uac00-\ud7a3]/u.test(say))||/^(?=.*[aeiouy])[a-z0-9\s]{4,}$/iu.test(say);
const FOLLOW=[
  '谢谢{names}关注！名字记本鲸小本本头一排啦，赐你深海常驻鱼籍！',
  '{names}关注了？行，小本本给你记上，以后在海底叫你巡海小虾米！',
  '抓到{names}的关注！名字写进深海小本本，这会儿刚忙完还是在摸鱼？',
];
const FOLLOW_RARE_NICK=[
  '{names}……这字差点咬着本鲸舌头，谢谢关注，以后在深海就叫你生鱼片！',
  '{names}这名字够绕口，关注记小本本头一页，海底代号赐你小磷虾！',
];
const SEA_NICKNAMES=Object.freeze(['生鱼片','小磷虾','巡海虾兵','摸鱼队长','深海海星','气泡小鱼','珍珠小贝','浪花骑士','珊瑚守护者','月光水母','海底星探','潮汐旅人']);
// 2026-11-21 播主：关注后的海底代号「别都是深海小虾兵，阔以灵活跟着观众的名字来，比如大小姐赐予深海大小姐，再带上一句赞美」「要会玩梗些」。
// A short Chinese name (2–4 characters, or 1 with 小) becomes the codename itself: 大小姐 → 深海大小姐, 河石 → 海底河石. A title-like
// name (姐/哥/王/老板…) gets a royal-court line, the rest a playful one. Long, English or emoji-only names keep the old sea list.
const SEA_PREFIXES=Object.freeze(['深海','海底','珊瑚礁','月光海','浪花']);
const TITLE_NAME=/(?:姐|哥|妹|弟|爷|叔|姨|婆|公主|女王|王|皇|少|总|老板|大人|宝|仙|神|侠|帅|队长|老师|医生|同学)$/u;
const FOLLOW_PRAISE_TITLE=Object.freeze([
  '恭迎驾到，深海VIP通道已打开，鱼群列队欢迎！',
  '海底的珍珠随便挑，本鲸亲自给你剥。',
  '这名号往海底一报，章鱼都得递名片喊一声老大。',
  '有你坐镇，这片海就有主心骨了，本鲸负责鼓掌。',
]);
const FOLLOW_PRAISE=Object.freeze([
  '一听就是主角配置，本鲸只能给你当BGM了。',
  '海底户口办好了，以后这片海你罩着，螃蟹看了都说内行。',
  '听着就像要出道的名字，本鲸先占个前排。',
  '以后在海底见到你，鱼群自动排队喊你名号。',
  '有这名号，在海底横着走都行，螃蟹都得给你让道。',
  '太有排面了，本鲸的小本本都亮了一下。',
]);
export function seaNicknameFor(say,seed=0){
  const name=String(say??'').replace(/[\s·・._\-~～!！?？]+/gu,'').trim(),n=Math.abs(Math.floor(Number(seed)||0));
  const chars=/^\p{Script=Han}+$/u.test(name)?[...name]:[];
  if(chars.length&&chars.length<=6){
    // 5–6 characters: the last three carry the joke (安徽吴彦祖 → 深海吴彦祖).
    const core=chars.length===1?'小'+name:chars.length>=5?chars.slice(-3).join(''):name,title=TITLE_NAME.test(core);
    if(/^(?:深海|海底)/u.test(core))return {nick:core,title};
    // A 4-character name or a title name gets the short 深海/海底, so the codename stays easy to say.
    const prefix=title?'深海':[...core].length>=4?SEA_PREFIXES[n%2]:SEA_PREFIXES[n%SEA_PREFIXES.length];
    return {nick:prefix+core,title};
  }
  return {nick:SEA_NICKNAMES[n%SEA_NICKNAMES.length],title:false};
}
export function followCodenameLine(say,seed=0){
  const {nick,title}=seaNicknameFor(say,seed),list=title?FOLLOW_PRAISE_TITLE:FOLLOW_PRAISE;
  return `谢谢{names}关注！赐你海底代号「${nick}」，${list[Math.abs(Math.floor(Number(seed)||0))%list.length]}`;
}
const FOLLOW_ASIDE=['记小本本头一排了。','又多了个熟人，开心……才没有。'];
const hasRareOrLongNick=(raw='',say='')=>{
  const plain=String(raw??'').replace(/\s+/gu,'');
  return /[\u3400-\u4dbf\uf900-\ufaff]|[齒蕤龘靐齉爨灪魑魍魉饕餮貔貅麒麟]/u.test(plain)||(Boolean(say)&&[...plain].length>=9);
};
const LIKE=['谢谢{names}手搓的小赞！手酸不酸，发句话歇会儿？','看见{names}一直在点小赞啦，比个心！今天是来唠嗑还是摸鱼？','{names}的小赞收到啦！别光顾着点屏幕，跟本鲸唠一句呗？'];
const LIKE_COMBO=[
  '看见{names}一口气连点了{count}个小赞啦！手酸不酸呀，本鲸比个大大的心感谢你，发句话唠两句呗？',
  '哇，谢谢{names}连续手搓了{count}个赞！心意全收到啦，今天是来唠嗑还是摸鱼呀？',
  '{names}连着点亮了{count}下小心心，太给力啦！多谢捧场，跟本鲸说句话歇会儿手呗？',
];
export const LIKE_AT=10;
const pick=(list,seed)=>list[seed%list.length];
export function enterPeriod(hour){return hour<6?'night':hour<11?'morning':hour<18?'day':'evening';}
// "小林、豆豆，还有新来的海友": real names first, unsayable ones folded into one phrase.
function sayNames(batch,anonymous){
  const named=[...new Set(batch.filter(item=>item.say).map(item=>item.say))],others=batch.filter(item=>!item.say).length;
  if(!others)return named.join('、');
  const rest=others>1&&anonymous===NEWCOMER_NAME?'新来的海友们':anonymous;
  return named.length?`${named.join('、')}，还有${rest}`:rest;
}

// 欢迎之后给一件能做的事 (operator watching the first real show, 2026-11-10: 「每个人进来然后大肥鱼都打声招呼就没后续了，
// 留不住用户」). A welcome was a pretty line about the name and then nothing: the newcomer had nothing to answer.
// Every welcome of someone coming in now ends with one thing they can do right away, in the exact words to send, and
// the things take turns so a viewer who stays two minutes hears what the room can do. Nothing here asks for a gift.
export const WELCOME_HOOKS=Object.freeze([
  '发「开盲盒」，看看你今天是哪种鱼。',
  '想看才艺，发「来个才艺」。',
  '有心事就发「信箱：」加你的话，本鲸认真回。',
  '有烦心事就发过来，本鲸给你判一判。',
  '今天过得怎么样？',
  '刚忙完还是在摸鱼？回我一个。',
]);
export const welcomeHook=serial=>WELCOME_HOOKS[Math.abs(Math.floor(Number(serial)||0))%WELCOME_HOOKS.length];
/** A welcome with its hook; a line that already ends in a question keeps the question as its hook. */
export function welcomeWithHook(text,serial){
  const line=String(text??'').trim();if(!line)return line;
  if(/[?？]$/u.test(line))return line;
  return `${/[。！!~～…]$/u.test(line)?line:line+'。'}${welcomeHook(serial)}`;
}
// 2026-11-19 一键回复 (复盘 2026-11-18 晚场: 113 newcomers named within a minute, 4 ever spoke; the hooks above asked
// them to type 「开盲盒」「来个才艺」, and the only thing strangers did type was digits, 「333333333」 in a vote). A welcome
// now ends on an easy two-way question answered with a 1 or a 2, and the answer is caught (createWelcomeChoices): she
// answers by name, and an answer of 听歌 / 看才艺 / 开盲盒 starts that very thing. While a poll, a roll call or the game
// takes the digits, the welcome keeps a typed hook (WELCOME_HOOKS) instead. Nothing here asks for a gift.
// options[0] is 1, options[1] is 2; action: 'sing' | 'talent' | 'blindbox' (the box speaks for itself, so no line).
const choice=(id,ask,periods,one,two)=>Object.freeze({id,ask,periods:Object.freeze(periods),options:Object.freeze([one,two].map(o=>Object.freeze({...o,lines:Object.freeze(o.lines||[])})))});
const ALL=['night','morning','day','evening'],AWAKE=['morning','day','evening'];
export const WELCOME_CHOICES=Object.freeze([
  choice('work','刚下班还是在摸鱼？扣1下班，扣2摸鱼。',['day','evening'],
    {label:'下班',lines:['{name}下班啦？辛苦了，找个舒服位置瘫着，本鲸罩你。','{name}收工了啊，累坏了吧？先歇会儿，信箱不催你。']},
    {label:'摸鱼',lines:['{name}在摸鱼？行，本鲸帮你望风，老板来了我咳嗽一声。','{name}摸鱼被本鲸抓到了吧……算了，我也在摸，扯平。']}),
  // 2026-11-21 早场播主定「聊天陪伴为主，唱歌降权」: the 听歌 question is no longer asked (no periods); chat-box takes its turn.
  choice('song-box','今天想听歌扣1，想开盲盒扣2。',[],
    {label:'听歌',action:'sing',lines:['{name}要听歌？行，本鲸清清嗓子，给你唱一段。','{name}想听歌是吧，等着，本鲸这就开嗓。']},
    {label:'开盲盒',action:'blindbox'}),
  choice('chat-box','今天想唠嗑扣1，想开盲盒扣2。',ALL,
    {label:'唠嗑',lines:['{name}想唠嗑？那从你今天最想吐槽的一件事说起，本鲸听着。','{name}要唠嗑是吧，本鲸板凳都搬好了，今天有啥新鲜事？']},
    {label:'开盲盒',action:'blindbox'}),
  choice('mood','今天过得咋样？还行扣1，有点累扣2。',ALL,
    {label:'还行',lines:['{name}还行就好，那本鲸再给你添点开心，坐着别走。','{name}还挺淡定嘛，那本鲸就不客气，陪你唠了。']},
    {label:'有点累',lines:['{name}累了就靠这儿歇会儿，啥也不用说，本鲸陪着你。','{name}辛苦了，累了就听本鲸叨叨，不用回，待着就行。']}),
  choice('talent-box','想看才艺扣1，想开盲盒扣2。',ALL,
    {label:'看才艺',action:'talent',lines:['{name}要看才艺？行吧，本鲸露一手，看好了啊。','{name}点才艺了，那本鲸就勉为其难，给你演一段。']},
    {label:'开盲盒',action:'blindbox'}),
  choice('first','第一次来扣1，来过扣2。',ALL,
    {label:'第一次来',lines:['{name}第一次来？欢迎欢迎，这儿能唠嗑、能开盲盒，随便逛。','{name}头一回来啊，本鲸记住你了，下次来要喊我。']},
    {label:'来过',lines:['{name}来过？那本鲸假装没认出来……骗你的，欢迎回来。','{name}回来啦，位置给你留着呢，才没让别人坐。']}),
  choice('meal','吃过饭没？吃了扣1，还没吃扣2。',AWAKE,
    {label:'吃了',lines:['{name}吃过了就好，本鲸放心了……才没担心你。','{name}吃饱了啊，那正好，坐下陪本鲸唠会儿。']},
    {label:'还没吃',lines:['{name}还没吃？先去垫两口，本鲸在这儿等你回来。','{name}饿着肚子可不行，先吃点东西，本鲸不跑。']}),
  // 2026-11-20 晚场复盘：答「困了」她就劝人去睡，等于送客。困了也留下来躺着听。
  choice('night','这个点还醒着？困了扣1，精神着扣2。',['night'],
    {label:'困了',lines:['{name}困了就躺着听，本鲸小声给你念两封信。','{name}困了啊，那本鲸小点声陪着你，想唠啥就打字。']},
    {label:'精神着',lines:['{name}还精神？行，夜班有人陪了，本鲸可高兴……才怪。','{name}也睡不着？那咱俩一起熬，谁先困谁是小鱼干。']}),
]);
export const WELCOME_CHOICE_WINDOW_MS=90000;
// 2026-11-20 晚场复盘: 214 of her 642 own lines were 「扣1/扣2」 questions, one for nearly every newcomer, and 31
// messages answered. It read like a bot. A welcome asks (or names something to type) at most once every 5 minutes;
// in between it is just a hello.
export const WELCOME_ASK_GAP_MS=5*60*1000;
/** allow(): true when a welcome may end on a question now, and then starts the next wait. */
export function createWelcomeAskPacer({now=()=>Date.now(),gapMs=WELCOME_ASK_GAP_MS}={}){
  let last=-Infinity;
  return {allow(){if(now()-last<gapMs)return false;last=now();return true;}};
}
/** The two-way question for welcome number `serial` at this Beijing hour (the hour's questions take turns). */
export function welcomeChoice(serial,hour=20){
  const period=enterPeriod(Number.isFinite(hour)?hour:20),list=WELCOME_CHOICES.filter(c=>c.periods.includes(period));
  return list[Math.abs(Math.floor(Number(serial)||0))%list.length];
}
/**
 * A welcome with what the newcomer can answer: {text,choice}. digits: no poll, roll call or game is taking a 1 or a 2
 * right now; then the line ends on the two-way question (choice set), otherwise on a typed hook (choice null).
 */
// 2026-11-20 晚场复盘: a newcomer stays about 2 minutes. A welcome without the 扣1扣2 question still tells them what
// the room is doing and what to send — not a sales line (no 开盲盒 here). 2026-11-21: chat only (唱歌降权).
export const WELCOME_NOW_HOOKS=Object.freeze(['想聊啥直接发，本鲸一条条回你。','有心事、八卦、吐槽都能发，本鲸挨条回。']);
export function welcomeNowHook(serial,{pendingSongs=0}={}){
  const waiting=Math.floor(Number(pendingSongs)||0);
  void waiting; // songs waiting are no longer advertised to newcomers (2026-11-21)
  return WELCOME_NOW_HOOKS[Math.abs(Math.floor(Number(serial)||0))%WELCOME_NOW_HOOKS.length];
}
export function welcomeWithChoice(text,serial,{hour=20,digits=true,ask=true,now=null}={}){
  const line=String(text??'').trim();if(!line)return {text:line,choice:null};
  if(!ask){const said=/[。！!~～…?？]$/u.test(line)?line:line+'。';return {text:now&&!/[?？]$/u.test(line)?said+welcomeNowHook(serial,now):said,choice:null};}
  if(!digits)return {text:welcomeWithHook(line,serial),choice:null};
  const picked=welcomeChoice(serial,hour);
  return {text:`${/[。！!~～…?？]$/u.test(line)?line:line+'。'}${picked.ask}`,choice:picked};
}
/**
 * The open welcome question and the 1s and 2s that answer it. offer() when she starts saying it; answer() for each
 * message (null: not an answer, go on as usual); flush() for her by-name lines, grouped by what was picked.
 * epoch: the poll on the stage when she asked; a different one since means the digits belong to that poll.
 */
export function createWelcomeChoices({now=()=>Date.now(),windowMs=WELCOME_CHOICE_WINDOW_MS,maxNames=3}={}){
  let open=null,serial=0;const pending=[];
  const fresh=epoch=>{if(open&&(now()-open.at>windowMs||open.epoch!==epoch))open=null;return open;};
  return {
    offer(picked,{key='',epoch=null}={}){
      if(!picked?.id||!Array.isArray(picked.options))return false;
      if(open&&key&&open.key===String(key))return true;
      open={choice:picked,key:String(key),epoch,at:now(),answered:new Set(),acted:new Set()};return true;
    },
    isOpen:(epoch=null)=>Boolean(fresh(epoch)),
    close(){open=null;},
    /** {option,label,action,choiceId,first?,repeat?} for a bare 1/2 from `viewer` while a question is open; else null. */
    answer({viewer,name='',text,epoch=null}={}){
      if(!fresh(epoch))return null;
      const option=readBareDigit(text);if(option===null)return null;
      const who=String(viewer||name||''),picked=open.choice.options[option],base={option,label:picked.label,action:picked.action||null,choiceId:open.choice.id};
      if(!who||open.answered.has(who))return {...base,repeat:true};
      open.answered.add(who);
      // A song or a show is started once per question, by its first taker; every taker opens their own box.
      const first=Boolean(picked.action)&&picked.action!=='blindbox'&&!open.acted.has(picked.action);if(first)open.acted.add(picked.action);
      if(picked.lines.length)pending.push({choiceId:open.choice.id,option,lines:picked.lines,first,action:picked.action||null,viewer:who,name:String(name??'')});
      return {...base,...(first?{first:true}:{})};
    },
    /** Her lines owed since the last flush: [{text,action,lead?,viewers}], one per question and answer, names folded. */
    flush(){
      const groups=new Map();
      for(const item of pending.splice(0)){const k=`${item.choiceId}:${item.option}`;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(item);}
      return [...groups.values()].map(items=>{
        const named=[...new Set(items.map(item=>nameInfo(item.name)).filter(info=>info.kind==='name').map(info=>info.say))];
        const shown=named.slice(0,maxNames),who=shown.length?shown.join('、')+(items.length>shown.length?'他们':''):items.length>1?'几位海友':FALLBACK_NAME;
        const lead=items.find(item=>item.first);
        return {text:pick(items[0].lines,serial++).replaceAll('{name}',who),action:lead?lead.action:null,viewers:items.map(({viewer,name})=>({viewer,name})),...(lead?{lead:{viewer:lead.viewer,name:lead.name}}:{})};
      });
    },
    snapshot:()=>open?{choiceId:open.choice.id,answered:open.answered.size,remainingMs:Math.max(0,windowMs-(now()-open.at))}:null,
  };
}
export function createAudienceGreeter({now=()=>Date.now(),hour=()=>new Date().getHours(),enterEveryMs=25000,followEveryMs=8000,likeEveryMs=30000,regularEveryMs=null,likeRepeatMs=180000,likeAt=LIKE_AT,maxNames=3,maxEnterWaitMs=60000}={}){
  const waiting={fanclub:[],enter:[],follow:[],regular:[],like:[]},last={fanclub:-Infinity,enter:-Infinity,follow:-Infinity,regular:-Infinity,like:-Infinity},greeted=new Set(),likeGreetedAt=new Map(),liked=new Map(),spoken=new Set();let serial=0;
  function regularFallback(item,who,seed){
    if(item.previousRegular){
      const turns=Array.isArray(item.previousRegular.turns)?item.previousRegular.turns:[];
      const topic=[...turns].reverse().map(t=>String(t?.q||'').replace(/[\s\p{P}\p{S}]/gu,' ').trim()).find(s=>s.length>=2&&!/^(?:6+|哈+|你好|晚上好|早上好|来了|打卡|签到|在吗)$/u.test(s));
      const shortTopic=topic?topic.slice(0,12):'';
      const vipRank=Number(item.previousRegular.vipRank)||0;
      if(vipRank===1&&shortTopic)return `哟，重点贵客${who}回来啦！上次咱们聊到${shortTopic}本鲸一直记在心上呢，今天过得顺心吗？`;
      if(vipRank>=1&&shortTopic)return `哟，${who}又来啦！上次咱们聊到${shortTopic}本鲸可记着呢，一直谢谢你的捧场，今天过得咋样？`;
      if(shortTopic)return `哟，${who}又来啦！上次咱们聊到${shortTopic}本鲸还记着呢，今天过得咋样？`;
      if(Array.isArray(item.previousRegular.gifts)&&item.previousRegular.gifts.length)return `哟，${who}又来啦！之前你刷礼投喂的心意本鲸都记着呢，今天接着唠还是开个盲盒？`;
      if(vipRank>=1)return `哟，重点贵客${who}来啦！本鲸一直记着你的偏爱呢，今天想找本鲸唠两句还是开个盲盒？`;
      return `哟，${who}又来啦！上场咱们连着互动了好几回，今天刚忙完还是来摸鱼？`;
    }
    if(item.vipGifter)return `哟，${who}又回来啦！送礼的心意本鲸一直热乎记着呢，这会儿接着唠还是开个盲盒？`;
    // 2026-11-19 粉丝团: a viewer wearing her fan badge is welcomed as one of hers.
    if(item.fanLevel)return fanEnterLine(who,item.fanLevel,seed);
    if(item.previousBoard)return `${who}回来啦！上场你也陪本鲸值班了，今天想聊点啥？`;
    if(item.sameDayReturn)return pick(SAME_DAY_RETURN,seed).replaceAll('{name}',who);
    return pick(REGULAR,seed).replaceAll('{name}',who).replaceAll('{n}',String(item.visits));
  }
  function push(event){
    const prevRegular=event?.previousRegular&&((Number.isFinite(event.previousRegular.interactions)&&event.previousRegular.interactions>=3)||(Number.isInteger(event.previousRegular.vipRank)&&event.previousRegular.vipRank>=1))?event.previousRegular:null;
    const kind=event?.type==='follow'?'follow':event?.type==='like'?'like':event?.type==='enter'?(prevRegular||event.vipGifter===true||event.previousBoard||event.sameDayReturn===true||event.returning&&event.visits>=2||fanLevelOf(event)>0?'regular':'enter'):event?.type==='fanclub'?'fanclub':null;if(!kind)return false;
    // The page only gets an opaque viewerKey (the hub strips platform ids), so an
    // emoji-only nickname is still one viewer to welcome (rehearsal 2026-11-05).
    const nickname=String(event.user?.nickname??event.user?.name??'').slice(0,80),name=clean(nickname),scopedId=event.user?.identityScope==='event'?'':(event.user?.id??event.viewerKey),id=String(scopedId||name||(event.user?.identityScope==='event'?'anon':''));if(!name&&!id)return false;
    const info=nameInfo(nickname),viewerRef=typeof event.viewerKey==='string'&&event.viewerKey&&event.user?.identityScope!=='event'?{viewerKey:event.viewerKey}:{};
    if(kind==='like'){
      const key=`like:${id}`,lastAt=likeGreetedAt.get(key);
      const count=Number.isSafeInteger(event.like?.count)&&event.like.count>0?event.like.count:1;
      const queued=waiting.like.find(w=>w.key===key);
      if(queued){queued.likeCount=Math.min(9999,(queued.likeCount||likeAt)+count);queued.at=now();return false;}
      if(lastAt!==undefined&&now()-lastAt<likeRepeatMs)return false;
      const sum=(liked.get(key)||0)+count;
      liked.set(key,sum);if(sum<likeAt)return false;
      liked.delete(key);
      waiting.like.push({key,name,nickname,say:info.kind==='name'?info.say:'',likeCount:sum,...viewerRef,at:now()});while(waiting.like.length>8)waiting.like.shift();return true;
    }
    // 2026-11-19 粉丝团: a join or level-up is thanked once (per level), paced like a follow.
    if(kind==='fanclub'){
      const action=event.fanclub?.action==='upgrade'?'upgrade':'join',level=fanLevelOf(event)||(Number.isSafeInteger(event.fanclub?.level)?event.fanclub.level:0);
      const key=`fanclub:${action}:${action==='upgrade'?level:''}:${id}`;if(greeted.has(key)||waiting.fanclub.some(w=>w.key===key))return false;
      waiting.fanclub.push({key,name,nickname,say:info.kind==='name'?info.say:'',...viewerRef,fanclub:{action,level},at:now()});while(waiting.fanclub.length>12)waiting.fanclub.shift();return true;
    }
    if(kind==='enter'&&name&&spoken.has(name))return false;
    // One welcome per viewer per session; a follow is always thanked once; a returning VIP gifter gets welcomed once on re-entry.
    const key=`${event.vipGifter===true?'vip-enter':kind==='regular'?'enter':kind}:${id}`;if(greeted.has(key)||[...waiting.enter,...waiting.regular,...waiting.follow].some(w=>w.key===key))return false;
    const item={key,name,nickname,say:info.kind==='name'?info.say:'',...viewerRef,visits:event.visits,sameDayReturn:event.sameDayReturn===true,previousBoard:event.previousBoard===true,vipGifter:event.vipGifter===true,...(prevRegular?{previousRegular:prevRegular}:{}),...(fanLevelOf(event)?{fanLevel:fanLevelOf(event)}:{}),at:now()};
    if(kind==='regular'&&(prevRegular||event.vipGifter===true)){
      const idx=waiting.regular.findIndex(w=>!w.previousRegular&&!w.vipGifter);
      if(idx>=0)waiting.regular.splice(idx,0,item);else waiting.regular.push(item);
    }else waiting[kind].push(item);
    while(waiting[kind].length>12)waiting[kind].shift();return true;
  }
  /** A viewer who has already said something needs no separate newcomer welcome, though their screen likes are still thanked. */
  function spoke(nickname){
    const name=clean(nickname);if(!name)return;
    spoken.add(name);
    for(const item of waiting.enter.filter(w=>w.name===name))greeted.add(item.key);
    waiting.enter=waiting.enter.filter(w=>w.name!==name);
  }
  /**
   * The greeting due now, if any: {kind,text,aside?,actionId,expressionId,names,viewers,nickname?,previousRegular?}.
   * busy: she is speaking or performing. quiet: no letters are waiting. A follow,
   * regular or active liker is thanked between replies (paced by its own window);
   * a plain newcomer welcome waits for a quiet room.
   * nickname is set for one newcomer with a sayable name: the caller may swap
   * the template for a line about that name.
   */
  function next({busy=false,quiet=true}={}){
    if(busy)return null;
    for(const kind of ['fanclub','follow','regular','like','enter']){
      // 2026-11-19: a returning regular / fan-badge holder gets a named welcome; in a room full of badges one every
      // 4.5 s would crowd out replies again, so regulars have their own gap (stale ones dropped like plain welcomes).
      const every=kind==='enter'?enterEveryMs:kind==='like'?likeEveryMs:kind==='regular'?(regularEveryMs??followEveryMs):followEveryMs;
      // "这么晚还来" three minutes after someone came in reads wrong: stale welcomes are dropped.
      if(kind==='enter'||kind==='like'||kind==='regular'&&regularEveryMs)waiting[kind]=waiting[kind].filter(w=>now()-w.at<=maxEnterWaitMs);
      if(kind==='enter'&&!quiet)continue;
      if(!waiting[kind].length||now()-last[kind]<every)continue;
      const ordered=kind==='enter'&&waiting.enter.length>maxNames?[...waiting.enter].sort((a,b)=>Number(Boolean(b.say))-Number(Boolean(a.say))):null;
      const batch=ordered?ordered.slice(0,maxNames):waiting[kind].splice(0,kind==='regular'||kind==='fanclub'?1:maxNames);
      for(const item of batch){if(kind==='like')likeGreetedAt.set(item.key,now());else greeted.add(item.key);}
      // Enter greetings that waited too long are dropped: that viewer may be gone.
      if(kind==='enter')waiting.enter.length=0;
      last[kind]=now();const seed=serial++,names=batch.map(item=>item.say||(kind==='enter'?NEWCOMER_NAME:FALLBACK_NAME));
      const viewers=batch.filter(item=>item.say).map(item=>({user:item.nickname,...(item.viewerKey?{viewerKey:item.viewerKey}:{})}));
      if(kind==='fanclub'){
        const who=batch[0].say||FALLBACK_NAME,{action,level}=batch[0].fanclub;
        return {kind,names,text:fanClubLine(action,{names:who,level,seed}),aside:FAN_ASIDE[seed%FAN_ASIDE.length],actionId:'wave',expressionId:'E16',viewers,fanclub:{action,level}};
      }
      if(kind==='regular'){
        const who=batch[0].say||FALLBACK_NAME;
        const regularText=regularFallback(batch[0],who,seed);
        return {
          kind,
          names,
          text:regularText,
          actionId:batch[0].vipGifter?'finger_heart':'wave',
          expressionId:'E16',
          viewers,
          ...(batch[0].previousRegular&&batch[0].say?{nickname:batch[0].nickname,previousRegular:batch[0].previousRegular}:{}),
        };
      }
      const said=sayNames(batch,kind==='enter'?NEWCOMER_NAME:FALLBACK_NAME);
      if(kind==='like'){
        const totalLikes=batch.reduce((acc,item)=>acc+(Number(item.likeCount)||likeAt),0);
        const comboText=batch.length===1&&totalLikes>=10
          ?pick(LIKE_COMBO,seed).replaceAll('{names}',said).replaceAll('{count}',String(totalLikes))
          :pick(LIKE,seed).replaceAll('{names}',said);
        return {kind,names,likeCount:totalLikes,text:comboText,actionId:'finger_heart',expressionId:'E16',viewers};
      }
      if(kind==='follow'){
        const singleNamed=batch.length===1&&Boolean(batch[0].say);
        const followTpl=singleNamed&&hasRareOrLongNick(batch[0].nickname,batch[0].say)
          ?pick(FOLLOW_RARE_NICK,seed)
          :singleNamed
            ?followCodenameLine(batch[0].say,seed)
            :pick(FOLLOW,seed);
        const followText=followTpl.replaceAll('{names}',said);
        return {
          kind,
          names,
          text:followText,
          aside:pick(FOLLOW_ASIDE,seed),
          actionId:'bow',
          expressionId:'E16',
          viewers,
          ...(singleNamed&&punWorth(batch[0].say)?{nickname:batch[0].nickname}:{}),
        };
      }
      const text=pick(ENTER[enterPeriod(hour())],seed).replaceAll('{names}',said);
      // V42: the named newcomers, so the page can speak to one of them a second time (public/viewer-followup.js).
      return {kind,names,text,actionId:'wave',expressionId:'E14',viewers,...(batch.length===1&&batch[0].say&&punWorth(batch[0].say)?{nickname:batch[0].nickname}:{})};
    }
    return null;
  }
  return {push,next,spoke,pending:()=>waiting.fanclub.length+waiting.enter.length+waiting.follow.length+waiting.regular.length+waiting.like.length};
}

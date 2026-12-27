// Dead air loses viewers (course 03 高密度: every few seconds something new;
// research 2026-11-05: the comparable rooms that kept people asked them to type).
// When chat goes quiet she throws the room a small question that is easy to
// answer — never a request for gifts — and the opening line sets the evening up.
const pick=(list,seed)=>list[Math.abs(seed)%list.length];
// hours: [from, to) in Beijing time, wrapping past midnight; no hours = any time.
// "今晚都吃的什么" at four in the morning, or "摸鱼的扣1" to night owls, sounds off.
export const RESCUE_LINES=Object.freeze([
  {text:'弹幕怎么这么安静？都在摸鱼吗？摸鱼的扣个1。',aside:'抓到一群同行。',actionId:'listen',expressionId:'E13',hours:[9,19],
   rollCall:{label:'摸鱼报数',many:'{n}个人在摸鱼，我们这是摸鱼大会啊。',one:'就一个人摸鱼？行，你是今天的摸鱼代表。',none:'没人摸鱼？行吧，都是好员工。'}},
  {text:'今天谁加班了？加班的发个1，我陪你们一起骂老板。',aside:'反正我的房东也该骂。',actionId:'cheer',expressionId:'E05',hours:[18,2],
   rollCall:{label:'加班报数',many:'{n}个加班的……辛苦了。骂完老板，早点回家。',one:'就你一个加班的？辛苦了，早点回家。',none:'今天没人加班？那太好了。'}},
  {text:'考你们一题：鲸鱼是鱼吗？答对的我记小本本上。',aside:'答错的也记，记另一本。',actionId:'present',expressionId:'E15'},
  // V29: this question opens a 「三选一点歌」 vote instead (app: startSongPoll). The line itself is only
  // said when no vote can open (fewer than two ready songs, or one ran in the last 10 minutes).
  {text:'今天第一封信想问什么？我听着呢。',actionId:'nod',expressionId:'E14',songPoll:true},
  {text:'今晚都吃的什么？说出来让我馋一下。',aside:'我的晚饭是信封。',actionId:'ponder',expressionId:'E13',hours:[17,22]},
  {text:'有没有来过三次以上的？报个到，我认认脸。',aside:'认熟了才好使唤……不是，才好聊天。',actionId:'wave',expressionId:'E14'},
  {text:'有烦心事的可以写进弹幕，我挑一封认真回。',aside:'随便写，本鲸都收着。',actionId:'read_letter',expressionId:'E12'},
  // 2026-11-15 (lucky): 跳舞只在送礼后触发，冷场不再喊观众发「跳 舞名」。
  {text:'想看本鲸露一手的，发「来个才艺」试试。',aside:'练的时候自己先笑了。',actionId:'shy_sway',expressionId:'E04'},
  // Late night (research 2026-11-05: this niche is busiest after 23:00).
  {text:'还醒着的扣个1，让我数数今晚有几个夜猫子。',aside:'数完我也该睡了……才怪。',actionId:'wave',expressionId:'E14',hours:[23,5],
   rollCall:{label:'夜猫子报数',many:'{n}个夜猫子！今晚不孤单了。',one:'就你一个夜猫子？那我陪你。',none:'一个都没有？那我自己扣一个。'}},
  {text:'睡不着的，把在想的事写进弹幕，我陪你捋一捋。',aside:'深海的夜也挺长的。',actionId:'read_letter',expressionId:'E12',hours:[23,5]},
  {text:'刚下夜班的报个到，辛苦了，坐下歇会儿。',aside:'夜班的人，比我还像鲸。',actionId:'bow',expressionId:'E16',hours:[0,6]},
  // V28 (material research 2026-11-05: 接好运 / 功德+1 walls are a staple of the niche).
  {text:'想接好运的扣个“接”，本鲸给大家发好运。',aside:'好运不要钱，房租要。',actionId:'cheer',expressionId:'E14',
   rollCall:{label:'接好运',hint:'发 接',match:'luck',effect:'petals',many:'{n}个人接住了好运！今天顺顺利利。',one:'就你一个接住了，好运全给你。',none:'没人接？那好运本鲸先替你们收着。'}},
]);
// V37 节日: one question for each festival day (public/season-calendar.js ids), easy to answer, never about spending.
export const SEASON_RESCUE_LINES=Object.freeze([
  {text:'今天双十一，熬夜抢完的扣个1，让我看看有几个尾款人。',aside:'本鲸的尾款是房租。',actionId:'count_money',expressionId:'E05',season:'double-11',
   rollCall:{label:'尾款人报数',many:'{n}个尾款人！快递到了慢点拆。',one:'就你一个尾款人？快递到了第一个告诉我。',none:'没人抢？那今晚大家都省钱了，本鲸带头。'}},
  {text:'今天冬至，吃了饺子的扣个1，看看饺子派有多少人。',aside:'汤圆派别急，弹幕里吱一声。',actionId:'cheer',expressionId:'E14',season:'winter-solstice',
   rollCall:{label:'饺子派报数',many:'{n}个饺子派！汤圆派在弹幕里吱一声。',one:'就你一个饺子派？汤圆派赢了……才怪。',none:'没人吃饺子？那今晚汤圆派大获全胜。'}},
  {text:'今晚平安夜，一个人过的扣个1，本鲸陪你们坐会儿。',aside:'深海的平安夜也挺暖和。',actionId:'wave',expressionId:'E12',season:'christmas-eve',
   rollCall:{label:'平安夜报到',many:'{n}个人一起过平安夜，今晚不冷清。',one:'就你一个？那本鲸陪你过。',none:'都有人陪？那挺好，替你们高兴。'}},
  {text:'圣诞快乐！今天碰上什么开心事了？弹幕里晒晒。',aside:'本鲸碰上的是电费单。',actionId:'cheer',expressionId:'E15',season:'christmas'},
  {text:'这一年最想记住的一件事，打在弹幕里，我挑几封念。',aside:'本鲸的是交上了房租。',actionId:'read_letter',expressionId:'E12',season:'new-year-eve'},
  {text:'新的一年最想干的一件事是什么？弹幕里说说。',aside:'本鲸的是准时交房租。',actionId:'nod',expressionId:'E14',season:'new-year'},
]);
const inHours=(hours,hour)=>!hours||(hours[0]<=hours[1]?hour>=hours[0]&&hour<hours[1]:hour>=hours[0]||hour<hours[1]);

/** "开场白": today's situation in one breath, then what the room can do. */
// V37: on a festival (public/season-calendar.js) the opening line says the day in one sentence.
/** When the output starts: is an opening line due? Not within half an hour of the last one (same show, output restarted). */
export const OPENING_KEY='ajing_opening_at_v1';
export function openingDue({now=Date.now(),last=0,everyMs=30*60000}={}){return !(Number.isFinite(last)&&last>0&&now>=last&&now-last<everyMs);}
export function openingLine(story={},{hour=new Date().getHours(),season=null}={}){
  const greet=hour<5?'这么晚还有人在，那就开工':hour<11?'早上好，开工':hour<18?'下午好，开工':'晚上好，开工';
  const shortfall=Number.isFinite(story.rent)&&Number.isFinite(story.balance)&&story.rentStatus!=='paid'?Math.max(0,story.rent-story.balance):0;
  const money=story.power==='off'?'工作室还停着电，':shortfall>0?`房租还差 ${shortfall} TK，`:'这个月房租暂时安全，';
  return {text:`${greet}！${season?.opening??''}${money}信箱开了，想聊什么就写给我。想听歌的发「歌单」，我翻给你看。`,aside:shortfall>0?'先把房租挣出来再说。':'今天也要好好赚钱。',actionId:'opening',expressionId:'E14'};
}

// "扣1" roll calls: for a while after she asks, a bare "1" is counted instead of
// being queued as a letter she would answer one by one without context; then
// she answers the room with the count.
const ONE=/^\s*(?:扣)?\s*1+\s*[!！~～。.]*\s*$/u;
// A roll call counts "1" by default; a birthday wall counts the room's 生日快乐,
// a luck wall 接 / 接好运 / 功德+1.
const MATCHERS={one:ONE,birthday:/^\s*(?:祝\S{0,8}?)?(?:生日快乐|生快|happy\s*birthday|hbd)\S{0,4}?[!！~～。.\s🎂🎉🎈❤️]*$/iu,
  luck:/^\s*(?:接+|接好运|接住了?|好运接住了?|功德\s*(?:[+＋]\s*1|加一))[!！~～。.\s🍀✨]*$/u};
const ROLL_FACE={many:{actionId:'cheer',expressionId:'E15'},one:{actionId:'nod',expressionId:'E16'},none:{actionId:'shrug',expressionId:'E04'}};
// A wall with an effect (luck petals, birthday confetti) stays on screen a moment after it closes.
const EFFECTS=new Set(['petals','confetti']),CELEBRATE_MS=4500;
export function createRollCall({now=()=>Date.now(),windowMs=30000}={}){
  let active=null,celebration=null,serial=0;
  return {
    /** Starts counting for a line that has a rollCall ({label,many,one,none,match?,hint?,who?,effect?}). */
    start(line){if(line?.rollCall){const span=Number.isFinite(line.rollCall.windowMs)?Math.max(10000,Math.min(60000,line.rollCall.windowMs)):windowMs;active={lines:line.rollCall,match:MATCHERS[line.rollCall.match]||ONE,endsAt:now()+span,users:new Set()};celebration=null;}return !!active;},
    /** True when the message answered the roll call (counted, not a letter). */
    answer({user,text}){if(!active||now()>active.endsAt||!active.match.test(String(text??'')))return false;active.users.add(String(user));return true;},
    /** The count line once the window has closed, or null: {text,actionId,expressionId,count}. */
    finish(){
      if(!active||now()<=active.endsAt)return null;
      const count=active.users.size,kind=count>1?'many':count===1?'one':'none',text=active.lines[kind].replaceAll('{n}',String(count)),{match='one',who,effect,label}=active.lines;active=null;
      if(EFFECTS.has(effect)&&count>0)celebration={label:label||'报数',count,effect,serial:++serial,until:now()+CELEBRATE_MS};
      return {text,count,match,...(who?{who}:{}),...ROLL_FACE[kind]};
    },
    active:()=>!!active&&now()<=active.endsAt,
    /** For the stage and OBS card: {label,hint,count,remainingMs} while counting; {…,done,effect,serial} while celebrating; else null. */
    snapshot(){
      if(active&&now()<=active.endsAt)return {label:active.lines.label||'报数',hint:active.lines.hint||'发 1 报到',count:active.users.size,remainingMs:Math.max(0,active.endsAt-now())};
      if(celebration&&now()<celebration.until)return {label:celebration.label,hint:'',count:celebration.count,remainingMs:0,done:true,effect:celebration.effect,serial:celebration.serial};
      return null;
    },
  };
}

// Murmurs (V28): a few seconds of quiet are fine, a minute is not. 30–45 s into a
// quiet stretch she mutters one short line to herself (never a question to the
// room, nothing that needs an answer); the 90 s question below still comes on time.
// when: only while the story is in that state (rent due, power cut, money short).
export const MURMUR_LINES=Object.freeze([
  {text:'这封信的邮票……是海带做的？',actionId:'read_letter',expressionId:'E13'},
  {text:'信纸又用完一沓，得省着点。',actionId:'read_letter',expressionId:'E12'},
  {text:'尾巴有点麻，换个姿势。',actionId:'stretch',expressionId:'E12'},
  {text:'笔没水了……甩一甩还能写。',actionId:'ponder',expressionId:'E13'},
  {text:'窗外游过去一条鱼，比我自在。',actionId:'listen',expressionId:'E12'},
  {text:'信箱里还躺着几封没拆的。',actionId:'read_letter',expressionId:'E13'},
  {text:'台灯有点暗，凑合用吧。',actionId:'ponder',expressionId:'E12'},
  {text:'杯子里的海水凉透了。',actionId:'ponder',expressionId:'E13'},
  {text:'今天的信封闻着有海盐味。',actionId:'read_letter',expressionId:'E12'},
  {text:'桌子底下好像有只小螃蟹。',actionId:'listen',expressionId:'E13'},
  {text:'把信按心情排个队。',actionId:'read_letter',expressionId:'E12'},
  {text:'这封信好厚，信封都快撑开了。',actionId:'nod',expressionId:'E12'},
  {text:'等一封信，像等涨潮。',actionId:'listen',expressionId:'E12'},
  {text:'挺安静的，正好整理信件。',actionId:'read_letter',expressionId:'E12'},
  {text:'早上的信，字都写得特别认真。',actionId:'read_letter',expressionId:'E12',hours:[6,11]},
  {text:'先喝口海水，开工。',actionId:'stretch',expressionId:'E12',hours:[6,11]},
  {text:'通勤路上的，慢慢来。',actionId:'nod',expressionId:'E12',hours:[6,10]},
  {text:'午饭又是海带，又是海带。',actionId:'ponder',expressionId:'E13',hours:[11,14]},
  {text:'下午犯困，本鲸伸个懒腰提提神。',actionId:'stretch',expressionId:'E14',hours:[13,18]},
  {text:'摸鱼五分钟，就五分钟。',actionId:'ponder',expressionId:'E13',hours:[13,18]},
  {text:'晚上的信，多半是心事。',actionId:'read_letter',expressionId:'E12',hours:[18,23]},
  {text:'下班的人一多，信箱就热闹。',actionId:'nod',expressionId:'E12',hours:[17,21]},
  {text:'夜里的海，特别安静。',actionId:'listen',expressionId:'E12',hours:[23,5]},
  {text:'这个点还亮着灯的，都辛苦了。',actionId:'nod',expressionId:'E12',hours:[23,5]},
  {text:'夜里的信最真，本鲸一封封拆。',actionId:'read_letter',expressionId:'E12',hours:[0,5]},
  {text:'房东的脚步声……应该是听错了。',actionId:'listen',expressionId:'E02',when:'rentDue'},
  {text:'房租的事，明天再愁。',actionId:'shrug',expressionId:'E02',when:'rentDue'},
  {text:'黑灯瞎火的，摸着写也行。',actionId:'read_letter',expressionId:'E08',when:'powerOff'},
  {text:'余额……别看，越看越少。',actionId:'ponder',expressionId:'E08',when:'lowBalance'},
  // V29: the coffee she served stands on her desk (递咖啡). Company, not story trouble (soft).
  {text:'咖啡还热着。',actionId:'nod',expressionId:'E12',when:'coffeeWarm',soft:true},
  {text:'热气还冒着，慢慢来。',actionId:'nod',expressionId:'E12',when:'coffeeWarm',soft:true},
  {text:'咖啡凉了……凉的也能喝。',actionId:'shrug',expressionId:'E02',when:'coffeeCold',soft:true},
]);
const MURMUR_WHEN={rentDue:story=>story?.rentStatus==='due'||story?.landlord==='knocking',powerOff:story=>story?.power==='off',
  lowBalance:story=>Number.isFinite(story?.balance)&&story.balance<500,
  coffeeWarm:story=>story?.coffee?.steam>.3,coffeeCold:story=>story?.coffee?.steam===0};
// 2026-11-21 午场被平台以「互动率低」停播 10 分钟：14:55–15:20 只有 2 人在线、25 分钟零弹幕，她对着空房间每分钟一两句，
// 「下午犯困，本鲸伸个懒腰提提神」「摸鱼五分钟，就五分钟」一场各说了 8 遍，像挂机循环。现在每句一场只说一遍（说完就安静，
// 不再从头轮）；sparse（在线少于 3 人）时两句之间的间隔拉长 SPARSE_GAP_FACTOR 倍。
export const SPARSE_GAP_FACTOR=4;
export function createMurmurs({now=()=>Date.now(),hour=()=>new Date().getHours(),random=Math.random,quietMs=[30000,45000],gapMs=45000,clearOfRescueMs=15000}={}){
  const threshold=()=>quietMs[0]+random()*(quietMs[1]-quietMs[0]);
  let lastActivity=now(),wait=threshold(),lastMurmur=-Infinity;const used=new Set();
  return {
    /** Anything happening in the room (a message, a reply, a show) restarts the quiet stretch. */
    chatter(){lastActivity=now();wait=threshold();},
    /** A line to mutter now, or null: {text,actionId,expressionId}. rescueDueIn: ms until the 90 s question. */
    next({busy=false,story={},rescueDueIn=Infinity,sparse=false}={}){
      const t=now();if(busy){lastActivity=t;return null;}
      if(t-lastActivity<wait||t-lastMurmur<gapMs*(sparse?SPARSE_GAP_FACTOR:1)||rescueDueIn<clearOfRescueMs)return null;
      const h=hour(),fit=MURMUR_LINES.map((line,index)=>({line,index})).filter(({line,index})=>!used.has(index)&&inHours(line.hours,h)&&(!line.when||MURMUR_WHEN[line.when]?.(story)));
      if(!fit.length)return null;
      // The story's own trouble comes up first about half the time, then the hour's own lines.
      const urgent=fit.filter(({line})=>line.when&&!line.soft),timely=fit.filter(({line})=>line.hours||line.soft),roll=random();
      const pool=urgent.length&&roll<.5?urgent:timely.length&&roll<.8?timely:fit;
      const {line,index}=pool[Math.min(pool.length-1,Math.floor(random()*pool.length))];
      used.add(index);lastMurmur=t;lastActivity=t;wait=threshold();return line;
    },
  };
}

// V37: season() is today's festival id (or null). A festival's question comes only that day, first, then at most hourly.
export const FESTIVE_EVERY_MS=3600000;
// 2026-11-21 午场（见 createMurmurs 上面）：冷场问题每句一场也只问一遍；sparse（在线少于 3 人）时不问扣1/接好运这类要报数的，
// 也不开三选一，间隔拉长 SPARSE_GAP_FACTOR 倍（对两个人喊「扣个1」，没人回就像机器在念）。
export function createDeadAirRescue({now=()=>Date.now(),hour=()=>new Date().getHours(),season=()=>null,quietMs=90000,everyMs=180000}={}){
  let lastChat=now(),lastRescue=-Infinity,lastFestive=-Infinity,serial=0;const used=new Set();
  return {
    /** A viewer message (or any show starting) counts as the room being alive. */
    chatter(){lastChat=now();},
    /** Milliseconds until a question may be thrown to the room (0 when due). */
    dueIn(){return Math.max(0,Math.max(lastChat+quietMs,lastRescue+everyMs)-now());},
    next({busy=false,sparse=false}={}){
      const t=now();if(busy||t-lastChat<quietMs||t-lastRescue<everyMs*(sparse?SPARSE_GAP_FACTOR:1))return null;
      // A festival question at most once an hour: two or three times a show, like the prompt asks of her replies.
      const today=season(),festiveDue=t-lastFestive>=FESTIVE_EVERY_MS,fresh=[...RESCUE_LINES,...SEASON_RESCUE_LINES].map((line,index)=>({line,index})).filter(({line,index})=>!used.has(index)&&(!line.season||line.season===today&&festiveDue)&&!(sparse&&(line.rollCall||line.songPoll)));
      const timely=fresh.filter(({line})=>inHours(line.hours,hour())),festive=timely.filter(({line})=>line.season);
      const pool=festive.length?festive:timely; // 用完了就不问；不拿别的时段的句子凑（下午三点问「还醒着的扣个1」）
      if(!pool.length)return null;
      // 节日问题本来就一小时最多一次（FESTIVE_EVERY_MS），不算进「一场一遍」。
      const {line,index}=pool[serial++%pool.length];if(!line.season)used.add(index);lastRescue=t;if(line.season)lastFestive=t;return line;
    },
  };
}

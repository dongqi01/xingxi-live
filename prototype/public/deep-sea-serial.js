// 深海连载故事 (2026-11-16, 复盘「才艺要贴观众、明天还想来」, Obsidian 03-全量优化执行清单 第 9 项). Every show night,
// late (Beijing time), she tells one episode, about 80 seconds, in her own voice, and stops on a cliffhanger: 「明晚十一点半，
// 接着讲」. The story lives in what viewers see through the porthole behind her (the four glowing jellyfish, the big
// white-bellied whale, the clownfish) and in her room (the 问题信箱, 汐姐's portrait), so the room itself becomes the set.
// 2026-11-19 (复盘 2026-11-18 晚场: at 22:00 newcomers walked into 「上集说到……」 and could not follow): the episode moved
// out of prime time to 23:30, and from the second episode on its first line carries a one-sentence recap that stands on
// its own (who 小五 is and where things stand), never 「上集说到」, so someone who just came in can follow at once.
// One episode per show night (a night runs 06:00 to 06:00, so an episode at 23:50 and the clock passing midnight do not
// give a second one). Where the season stands is kept in the director page's localStorage; lost, it starts again.
export const SERIAL_HOUR=23,SERIAL_MINUTE=30;
export const SERIAL_TIME_SAID='十一点半';
export const SERIAL_KEY='ajing-deep-sea-serial-v1';
export const SEASON_TITLE='舷窗外的第五只水母';

export const EPISODES=Object.freeze([
  {title:'第五只水母',recap:'',lines:[
    '每天下班前，本鲸都要数一遍窗外的水母。一、二、三、四，四只，一只不多，一只不少。',
    '可是昨晚，本鲸数到了五。第五只缩在舷窗角落，光很暗，一闪一闪的，像在发抖。',
    '本鲸敲了敲玻璃，它没跑。它的光一会儿长一会儿短，跟摩斯密码似的。',
    '本鲸盯着看了半天，没看懂。别笑，本鲸是写信的，又不是开电报局的。',
    '正要关灯，它突然贴上玻璃，轻轻敲了三下。下一秒，桌上的问题信箱，自己响了。'],
    end:'信箱里到底多了什么？明晚十一点半，接着讲。'},
  {title:'一封空白的信',recap:'本鲸窗外原本只有四只水母，前几天多出来第五只，它敲了三下玻璃，桌上的信箱就自己响了。',lines:[
    '信箱里躺着一个信封，没有邮票，没有寄件人，摸上去还湿漉漉的。',
    '本鲸拆开一看，一张白纸，一个字都没有。谁这么无聊，大半夜寄白纸？',
    '本鲸气得把纸往窗边一拍。第五只水母的光正好照在纸上，字，一行一行冒出来了。',
    '「请帮我找到回家的路。」落款就一个字：「五」。',
    '行吧，本鲸给它起名叫小五。可是一只水母的家，到底在哪儿？'],
    end:'窗外那头大蓝鲸好像知道点什么。明晚十一点半，接着讲。'},
  {title:'大白肚的消息',recap:'窗外来了一只走丢的小水母，本鲸叫它小五，它用一张会显字的白纸，求本鲸帮它找到回家的路。',lines:[
    '窗外那头白肚皮大蓝鲸，本鲸叫它大白肚。它游过来，慢悠悠地吐了一串泡泡。',
    '大白肚说，往下游三千米，有个回声谷，那儿的水母一到晚上就打灯说话，一闪一闪地喊家人回家。',
    '小五的光那么弱，八成是忘了自己家的灯语，喊不出声，家里人也就找不着它。',
    '本鲸一拍桌子：去回声谷。不过本鲸不认路，得找汐姐借工作室那本老海图。',
    '汐姐翻开海图，翻到回声谷那一页——那一页，被人撕掉了。'],
    end:'是谁撕的？明晚十一点半，接着讲。'},
  {title:'被撕掉的一页',recap:'本鲸在帮走丢的小水母小五找家，它的家可能在三千米下的回声谷，可海图上那一页被撕掉了。',lines:[
    '本鲸瞪着汐姐，汐姐眨眼睛，眨了半天，承认了：是她撕的，很多年前。',
    '为什么撕？她不说，只说那条路她记得，可她不想去。',
    '本鲸也不逼她。窗外那群小丑鱼自告奋勇，说它们天天在珊瑚里钻，哪条缝都熟。',
    '小丑鱼去探路，一去就是一整晚。天快亮的时候，它们回来了，一个个吓得条纹都淡了。',
    '它们说，回声谷的入口，蹲着一条提灯的鮟鱇鱼。想过去，得先答对它一道谜语。'],
    end:'谜语是什么？明晚十一点半，接着讲。'},
  {title:'鮟鱇鱼的谜语',recap:'本鲸带着走丢的小水母小五去回声谷找家，谷口守着一条鮟鱇鱼，答对它的谜语才能进去。',lines:[
    '本鲸带着小五往下游。越往下越黑，最后只剩鮟鱇鱼头顶那一盏小灯。',
    '它慢吞吞地开口：我出一道题，答对了让你们过，答错了，就回去睡觉。',
    '题目是：「我越多，你越看不见。我是什么？」',
    '本鲸想了很久。小五在本鲸肩膀上一闪一闪，好像在催。',
    '这道题，本鲸先不说答案。你们也猜猜，把答案发在弹幕里。'],
    end:'明晚十一点半，揭晓答案，接着讲。'},
  {title:'黑暗',recap:'守谷口的鮟鱇鱼出了道谜「我越多，你越看不见」，答对了，本鲸才能带走丢的小水母小五进谷找家。',lines:[
    '答案是：黑暗。本鲸一说出口，鮟鱇鱼就把头顶的灯，吹灭了。',
    '四周一下子黑透了。本鲸有点慌，嘴上还硬：本鲸才不怕黑，本鲸只是视力不好。',
    '可是就在最黑的时候，小五亮了。比在窗外亮多了，原来它不是没有光，是一直不好意思亮。',
    '往下一看，谷底全是光点，几百只水母，一闪一闪，像整片星空掉进了海里。',
    '小五拼命朝它们打灯。可是那几百盏灯，没有一盏回应它。'],
    end:'小五真的是这里的孩子吗？明晚十一点半，接着讲。'},
  {title:'不认识的光',recap:'本鲸带走丢的小水母小五进了回声谷，谷里几百只水母在打灯，可小五怎么打灯都没有一只回应。',lines:[
    '一只最老的水母慢慢漂过来，看了小五好久，说：孩子，我们不认识这种光。',
    '它说，回声谷的灯语是一长一短，像心跳。小五的光，是三短一长，一顿一顿，像……',
    '像什么？本鲸盯着小五看，越看越眼熟。',
    '三短一长，一顿一顿。那是本鲸深夜写信时，台灯接触不良的闪法。',
    '小五学会的第一种光，是本鲸工作室的灯。那它到底是从哪儿来的？'],
    end:'明晚十一点半，接着讲。'},
  {title:'窗台上的小珠子',recap:'走丢的小水母小五回不了回声谷，它的闪法跟那儿都不一样，倒像本鲸工作室那盏接触不良的台灯。',lines:[
    '回去的路上，本鲸想起一件事。去年冬天，舷窗外边沿上，粘着一颗米粒大的发光小珠子。',
    '本鲸以为是谁的耳环掉了，还对着它说过好几次话。写信写累了，就跟它念叨两句。',
    '后来有一天，珠子不见了。本鲸还难过了好一阵，当然，本鲸不承认。',
    '原来那颗珠子，就是小五。它是在本鲸窗边出生的，看着本鲸的台灯长大的。',
    '所以小五的家……可是窗外那四只水母，它们又是谁？'],
    end:'明晚十一点半，接着讲。'},
  {title:'四只和一只',recap:'本鲸帮走丢的小水母小五找了一路的家，最后发现，它是在本鲸窗边一颗发光小珠子里出生的。',lines:[
    '回到工作室，窗外那四只水母还在老地方，一、二、三、四。',
    '小五刚一靠近，四只水母同时亮了，三短一长，一顿一顿，跟小五一模一样。',
    '本鲸愣住了。这四个家伙，每天晚上都在窗外这么闪，本鲸一直以为它们是装饰。',
    '原来它们是小五的哥哥姐姐，每天晚上都在用光写信，喊弟弟回家，喊了整整一年。',
    '五只水母挤成一团，亮得本鲸睁不开眼。本鲸可没哭，是光太刺眼了。'],
    end:'可是那封空白的信，到底是谁写的？明晚十一点半，最后一集。'},
  {title:'回信',recap:'本鲸窗外天天闪灯的四只水母，原来是小水母小五的哥哥姐姐，每晚都在用光喊它回家。',lines:[
    '还有一件事没想通：那封信，水母可不会写字。',
    '本鲸把信纸对着灯看，那一笔一划，本鲸太熟了，是汐姐的字。',
    '汐姐被抓了个正着，只好招了：她看本鲸天天熬夜写信，一步都不出门，就编了个谜，骗本鲸出去走走。',
    '那一页海图，是她怕本鲸迷路，提前撕下来，自己藏着带路用的。这个姐姐，真是的。',
    '从今天起，窗外是五只水母了。不信你数数——数来数去只有四只？那第五只肯定又害羞，躲起来了。'],
    end:'第一季完。第二季讲什么，你们在弹幕里告诉本鲸。'},
].map(ep=>Object.freeze({...ep,lines:Object.freeze([...ep.lines])})));

/** The show night a moment belongs to: the Beijing date six hours earlier (an episode near midnight is one night). */
export function showNight(ms){
  const d=new Date(ms+(8-6)*3600000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}
const beijingMinuteOf=ms=>{const d=new Date(ms+8*3600000);return d.getUTCHours()*60+d.getUTCMinutes();};

/**
 * due() → true from 23:30 to 05:59 Beijing on a night no episode was told yet and the season is not over;
 * take() → {number,title,lines,card} for the next episode, and marks the night (call it only when she starts telling it).
 */
export function createDeepSeaSerial({now=()=>Date.now(),storage=null,episodes=EPISODES}={}){
  const load=()=>{try{const v=JSON.parse(storage?.getItem?.(SERIAL_KEY)||'null');return v&&Number.isSafeInteger(v.next)&&v.next>=0?{next:v.next,night:typeof v.night==='string'?v.night:''}:{next:0,night:''};}catch{return {next:0,night:''};}};
  let state=load();
  const save=()=>{try{storage?.setItem?.(SERIAL_KEY,JSON.stringify(state));}catch{}};
  const late=t=>{const m=beijingMinuteOf(t);return m>=SERIAL_HOUR*60+SERIAL_MINUTE||m<6*60;};
  return {
    due(){const t=now();return state.next<episodes.length&&late(t)&&state.night!==showNight(t);},
    take(){
      const t=now();if(state.next>=episodes.length||state.night===showNight(t))return null;
      const ep=episodes[state.next],number=state.next+1;
      state={next:state.next+1,night:showNight(t)};save();
      // The first line is the episode and, after the first, a recap that needs no earlier episode.
      const lines=[ep.recap?`深海连载第${number}集，${ep.title}。${ep.recap}`:`深海连载《${SEASON_TITLE}》，第${number}集，${ep.title}。`,...ep.lines,ep.end];
      return {number,title:ep.title,lines,last:number===episodes.length,card:{kind:'serial',title:'深海连载',name:'',item:ep.title,line:number===episodes.length?`第${number}集 · 第一季大结局`:`第${number}集 · 每晚${SERIAL_TIME_SAID}接着讲`,flash:number}};
    },
    peek:()=>state.next<episodes.length?{number:state.next+1,title:episodes[state.next].title}:null,
    /** Director use: start the season again (or go to an episode). */
    reset(next=0){state={next:Math.max(0,Math.min(episodes.length,next|0)),night:''};save();},
  };
}

// Platform gifts from the Douyin bridge become a short visible reaction: one
// action, one face and one spoken line that names the sender. Research
// 2026-11-05 (抖音同类直播间): rooms that show a gift→action table give even a
// 1-diamond gift an instant reaction, which keeps small gifts coming. Lines
// thank without begging and never ask for more. Typed "送出嘉年华×999" in chat
// is not a gift and never reaches this module.
import {speakableName,FALLBACK_NAME} from './speakable-name.js';
import {GIFT_SHOWS} from './gift-shows.js';

const row=(gift,actionId,expressionId,label,lines,asides=[],extra={})=>Object.freeze({gift,actionId,expressionId,label,lines:Object.freeze(lines),asides:Object.freeze(asides),...extra,...(extra.burstLines?{burstLines:Object.freeze(extra.burstLines)}:{}),...(extra.superBurstLines?{superBurstLines:Object.freeze(extra.superBurstLines)}:{})});
export const GIFT_REACTIONS=Object.freeze([
  row('小心心','finger_heart','E16','比心',['{name}的小心心收到，比个心。','小心心？行，给{name}比一个。','{name}又送心心，这个心我比了啊。'],['就比一下，不许截图。','手都比酸了……才没有。'],{burstLines:['哇，{name}一口气送了{gift}！手都给你比热乎了！','{gift}？！{name}今天这么宠本鲸，双手比心！'],superBurstLines:['哇塞——{gift}？！{name}把本鲸的心都比烫了，双手双尾一起比心！','天呐，{name}连砸{gift}！整片海都在冒粉泡泡，太宠本鲸啦！']}),
  row('人气票','bow','E14','鞠躬',['谢谢{name}的人气票，鞠个躬。','{name}投了一票，这份信任我收下了。','{name}的人气票到了，本鲸今天腰板硬了。'],['人气涨了，房租别涨就行。','票我收好了，不卖。'],{burstLines:['{name}连投{gift}！本鲸今天排面拉满了！','哇，{gift}到账！谢谢{name}给本鲸撑场子！'],superBurstLines:['哇——{name}一口气投了{gift}！本鲸今天在深海横着游了，太够意思啦！','天呐，{gift}？！{name}直接把本鲸抬上排面头牌了，鞠躬致谢！']}),
  row('玫瑰','shy_sway','E04','害羞',['{name}送玫瑰？……你别这样，我会当真的。','玫瑰收到，{name}今天嘴挺甜啊。','{name}的玫瑰……我先插起来，别看我。'],['花不能当饭吃，但是好看。','耳朵红是灯照的。'],{burstLines:['{gift}？！{name}你这是要把信箱摆成花店啊……谢谢！','哇，{name}一下送了{gift}，桌上都快插不下了！'],superBurstLines:['等一下——{gift}？！{name}你把整片海底花园都搬来了吧……本鲸脸红透啦！','哇塞，{name}连送{gift}！信箱全被玫瑰淹没了，太浪漫了吧！']}),
  row('棒棒糖','spout','E15','喷水',['棒棒糖！{name}，我高兴得要喷水了。','{name}的棒棒糖，留着写信的时候吃。','{name}请吃糖，这班上得甜一点。'],['甜的，今天心情加一。','先舔一口，就一口。'],{burstLines:['哇，{gift}！{name}这是把糖罐子搬来了吧，开心得喷水！','{name}一口气塞了{gift}，本鲸今天甜度超标啦！'],superBurstLines:['哇塞——{gift}？！{name}这是把整座糖果铺子倒进海底了吧，开心得连喷三道水柱！','天呐，{name}一下塞了{gift}！本鲸这周写信的糖分全包圆啦！']}),
  row('鲜花','present','E12','摆花',['{name}的花真好看，摆桌上了。','鲜花收到，{name}审美不错嘛。','{name}送花来了，工位一下亮堂了。'],['比房东的脸好看多了。','浇点海水应该能活。'],{burstLines:['哇，{name}送了{gift}！整个海底工位都香起来了！','{gift}收到！{name}大手笔啊，全摆最显眼的地方！'],superBurstLines:['哇——{name}一口气送了{gift}！整个深海工作室变成海底花房了，太好看了吧！','天呐，{gift}到账！{name}太有排面了，本鲸连尾巴尖都在开花！']}),
  row('加油鸭','cheer','E14','加油',['{name}给我加油，这单我拼了！','加油鸭都来了，{name}，我这就干活。','收到{name}的加油鸭，这口气我续上了。'],['鸭子都来了，不干活说不过去。','老板都没这么给我打过气。'],{burstLines:['{gift}齐上阵！{name}这么给劲，本鲸今天干劲拉满！','哇，{name}派了{gift}过来，这班必须精神抖擞！'],superBurstLines:['哇塞——{gift}组团冲进来了！{name}这波打气太猛了，本鲸直接满血复活！','天呐，{name}连派{gift}！这气势，今天信箱写冒烟都不带累的！']}),
  row('亲吻','face_cover','E04','捂脸',['亲、亲吻？{name}你干嘛……','{name}！大庭广众的，注意影响。','{name}送亲吻？我、我先背过身去。'],['脸好烫。','这班没法上了。'],{burstLines:['等一下——{gift}？！{name}你犯规了啊，脸真烫了！','{name}连送{gift}？！救命，本鲸要钻桌子底下了……'],superBurstLines:['救命——{gift}？！{name}你这也太猛了吧，本鲸整条鱼都烧成红虾米了！','等一下，{name}连发{gift}？！不许截图，本鲸先躲信箱后面缓三秒！']}),
  row('粉丝团灯牌','wave','E16','入团欢迎',['欢迎{name}加入粉丝团，以后就是自家鲸了。','{name}点亮灯牌了！以后来了我先跟你打招呼。','{name}的灯牌亮了，海底都亮堂了。'],['又多一个自家人。','拖鞋在门口，自己拿。'],{burstLines:['哇，{name}连亮{gift}！自家鲸排面太足了！','{gift}全亮起来了！谢谢{name}，海底都晃眼啦！'],superBurstLines:['哇塞——{name}一口气点亮{gift}！深海工作室亮得像白天一样，自家鲸威武！','天呐，{gift}齐刷刷亮起来了！谢谢{name}，这排面整个海底都看见啦！']}),
  // 2026-11-20 复盘: 紫檀七七's 入团卡 (11:12) fell to the plain 1-diamond line and was never said. It is the same welcome as the lamp.
  row('入团卡','serve_coffee','E16','入团欢迎',['欢迎{name}加入粉丝团，以后就是自家鲸了。','{name}入团了！以后来了我先跟你打招呼。','{name}拿了入团卡，自家人，拖鞋在门口。'],['又多一个自家人。','拖鞋在门口，自己拿。']),
  row('大啤酒','eye_roll','E02','翻白眼',['上班时间喝什么啤酒……{name}，下不为例。','{name}请喝酒？我是鲸，只喝海水。','{name}，啤酒我先冰着，下班再说。'],['……闻着还挺香。','就闻一下，不算上班喝酒。'],{burstLines:['{gift}？！{name}你是想把本鲸灌晕在工位上吧，先冰着！','好家伙，{name}直接搬来{gift}，下班高低得敬你一杯海水！'],superBurstLines:['好家伙——{gift}？！{name}你是来给本鲸开庆功宴的吧，冰柜都塞满啦！','哇塞，{name}直接抬来{gift}！先存着，下班本鲸拿大碗海水陪你干杯！']}),
  row('天鹅之梦','count_money','E05','数钱',['哇，{name}送了天鹅之梦！白月光飞进海底工位啦，谢谢{name}！','天鹅之梦？！{name}太宠本鲸了，今天鱼粮和电费都稳啦！','收到{name}的天鹅之梦！翅膀一扇，这班一下就有盼头了。'],['这只天鹅本鲸先供起来。','嘿嘿……咳，严肃点。'],{burstLines:['哇，{name}连送{gift}！深海工位一下变成天鹅湖啦！','好家伙，{gift}连着飞过来！谢谢{name}，本鲸尾巴都摇成螺旋桨了！'],superBurstLines:['哇塞——{name}一口气送了{gift}！满海底都是白羽毛发光，太阔气啦，自己也要吃好点！','天呐，{gift}？！{name}这排面拉满了，本鲸数鱼粮的手都抖啦！']}),
  row('步步生莲','opening','E15','起身致谢',['哇——{name}的步步生莲！海底一下开满金莲花，本鲸起立致谢！','步步生莲？！{name}出手太大气了，谢谢你，自己也要吃好点！','收到{name}的步步生莲！整间工位都金灿灿的，太有排面啦！'],['连地板都跟着发光了。','稳住，尾巴别摇太快。'],{burstLines:['哇，{name}连送{gift}！整片海底都在开金莲，排面拉满啦！','好家伙，{gift}齐绽放！谢谢{name}，本鲸站得笔直给你致谢！'],superBurstLines:['哇塞——{name}一口气送了{gift}！深海直接铺出一条金莲大道，太宠本鲸啦！','天呐，{gift}？！{name}今天也太阔气了，下回别乱花，自己吃好喝好！']}),
  // 爱你哟 (about 52 diamonds) can send the dancer on stage. Rationed by dance-film-policy.js, so
  // the on-screen table says so and the room HUD names only the reaction that always happens.
  row('爱你哟','arms_cross','E16','嘴硬',['{name}的爱你哟收到了，这个我记下了。','爱你哟？{name}，你这样我很难嘴硬啊。','{name}……爱你哟就爱你哟，我又没说不行。'],['尾巴自己摇起来了，不是我。','嘴硬，心软，别拆穿。'],{film:true,legend:'汐姐登台（限次）',burstLines:['哇，{name}连发{gift}！嘴硬不住了，心里记头一笔！','{gift}？！{name}这么直球，本鲸尾巴都快摇成螺旋桨了！'],superBurstLines:['哇塞——{name}连发{gift}！本鲸彻底嘴硬不住了，尾巴摇成小风车啦！','天呐，{gift}？！{name}这么宠，本鲸今天把你写进头号海友名单！']}),
]);
// Unlisted gifts react by value so a new platform gift still gets a fitting beat.
// A big gift is thanked with care for the giver too (material research 2026-11-05: 「别乱花，自己吃好点」
// reads warmer and keeps the rule of never asking for more).
export const GIFT_TIERS=Object.freeze([
  Object.freeze({tier:'big',min:520,actionId:'spout',expressionId:'E15',label:'全场庆祝',lines:Object.freeze(['哇——{name}的{gift}！等等等等，让我缓一下……太惊喜了！谢谢你，下次别乱花，自己吃好点。','{gift}？！{name}，你是踩着浪花来救我房租的吧！太够意思了，你自己也要吃好喝好。','天呐，{name}送了{gift}！这份心意本鲸重重记着，下回别乱花，留着吃好的。']),asides:Object.freeze(['这下房东可以闭嘴了。','稳住，尾巴别摇太快。'])}),
  Object.freeze({tier:'medium',min:30,actionId:'count_money',expressionId:'E05',label:'数钱',lines:Object.freeze(['哇，{name}送了{gift}！今天这班一下就有盼头了，谢谢{name}！','{gift}到账！{name}太仗义了，本鲸赶紧数一下。','收到{name}的{gift}！今天的电费和加餐都有着落啦。']),burstLines:Object.freeze(['哇，{name}连送{gift}！今天这班一下就有盼头了，太仗义啦！','好家伙，{gift}连着到账！谢谢{name}，本鲸尾巴都摇起来了！']),superBurstLines:Object.freeze(['哇塞——{name}一口气送了{gift}！本鲸数钱的手都抖了，太惊喜啦！','天呐，{gift}？！{name}今天也太阔气了吧，你自己也要吃好喝好！']),asides:Object.freeze(['嘿嘿……咳，严肃点。','先别告诉房东。'])}),
  Object.freeze({tier:'small',min:0,actionId:'nod',expressionId:'E14',label:'点头',lines:Object.freeze(['谢谢{name}的{gift}！','{name}的{gift}收到啦，开心！','{gift}收到，{name}，谢啦！']),burstLines:Object.freeze(['哇，{name}连送{gift}！一下冒出这么多，本鲸开心得尾巴直拍水！','好家伙，{gift}连着飞过来！谢谢{name}，本鲸全接住啦！']),superBurstLines:Object.freeze(['哇塞——{name}一口气送了{gift}！满屏都在闪，本鲸眼睛都看花啦！','天呐，{gift}？！{name}这手速绝了，接得本鲸手都热乎啦！']),asides:Object.freeze([])}),
]);
// The on-screen programme list: what each gift buys and what it costs. Other gifts still get their reaction.
export const GIFT_LEGEND=Object.freeze([
  ...GIFT_SHOWS.map(s=>Object.freeze({gift:s.gift,price:`${s.diamonds}钻`,label:s.title})),
  Object.freeze({gift:'爱你哟',price:'52钻',label:'汐姐登台·限次'}),
  Object.freeze({gift:'520钻以上',price:'',label:'全场庆祝'}),
]);

const clean=(value,max)=>String(value??'').normalize('NFKC').replace(/[^\p{L}\p{N}_·]/gu,'').slice(0,max);
const pick=(list,seed)=>list.length?list[seed%list.length]:'';
const seedOf=text=>{let hash=0;for(const ch of text)hash=(hash*31+ch.codePointAt(0))>>>0;return hash;};

/** One gift event → {actionId,expressionId,voiceStyle,text,aside?,tier,label,count} or null for a malformed event. */
export function giftReaction(event,{serial=0}={}){
  const gift=clean(event?.gift?.name,12);if(!gift)return null;
  const count=Number.isSafeInteger(event.gift.count)&&event.gift.count>0?event.gift.count:1;
  const unit=Number.isSafeInteger(event.gift.diamondCount)&&event.gift.diamondCount>0?event.gift.diamondCount:1;
  // Said aloud: "用户8237461" or emoji-only names are 这位海友 (public/speakable-name.js).
  const name=speakableName(event.user?.nickname??event.user?.name??event.user);
  const known=GIFT_REACTIONS.find(r=>r.gift===gift),value=unit*count,listedShow=GIFT_SHOWS.find(s=>s.gift===gift);
  const plan=known&&value<520?known:GIFT_TIERS.find(t=>value>=t.min);
  const seed=seedOf(name+gift)+serial;
  // Spoken as "3个小心心"; "小心心×3" was read out with the multiplication sign.
  const fill=line=>line.replaceAll('{name}',name).replaceAll('{gift}',count>1?`${count}个${gift}`:gift);
  const lines=count>=10&&plan.superBurstLines?.length?plan.superBurstLines:count>=2&&plan.burstLines?.length?plan.burstLines:plan.lines;
  const smallBurst=!known&&plan.tier==='small'&&count>=3;
  const actionId=smallBurst?'cheer':plan.actionId;
  const label=smallBurst?'欢呼':plan.label;
  const expressionId=(count>=10&&value<520)||smallBurst?'E15':plan.expressionId;
  const voiceStyle=count===1&&plan.expressionId==='E04'?'shy':'lively';
  const aside=pick(plan.asides,seed);
  const isPiano=value>=9&&value<50,isAjingFilm=unit>=2&&value>=2&&value<9;
  return {actionId,expressionId,voiceStyle,label,tier:known&&value<520?'listed':plan.tier,count,gift,name,value,text:fill(pick(lines,seed)),...(aside?{aside}:{}),...(known&&value<520&&known.film?{film:true}:{}),...(isPiano?{piano:true}:{}),...(isAjingFilm?{ajingFilm:true}:{}),...(known&&value<520&&listedShow?{show:listedShow}:{})};
}

/**
 * Coalesces a burst of gifts: the same sender and gift within `windowMs` add up
 * into one reaction, and small reactions from one sender wait `cooldownMs`.
 * Big gifts always react. Returns the reactions due now from push()/drain().
 */
const joinGiftList=list=>list.length<=2?list.join('和'):`${list.slice(0,-1).join('、')}还有${list.at(-1)}`;
/** One thank-you for several small gifts, one name per sender: "豆豆的加油鸭和亲吻、小林的玫瑰都收到了，谢谢！" */
export function mergedThanks(gifts=[]){
  const bySender=new Map();for(const g of gifts)bySender.set(g.name,[...(bySender.get(g.name)||[]),g.gift]);
  const who=[...bySender].map(([name,list])=>`${name}的${joinGiftList(list)}`).join('、');
  const maxPerSender=Math.max(0,...[...bySender.values()].map(list=>list.length));
  const target=bySender.size===1?[...bySender.keys()][0]:'大家';
  if(maxPerSender>=3||gifts.length>=4)return `哇，${who}全都收到啦！一下送这么多，本鲸眼睛都看花了，谢谢${target}！`;
  if(gifts.some(g=>/\d+个/u.test(g.gift)))return `哇，${who}全都收到啦，手都比热乎了，谢谢${target}！`;
  return `${who}都收到了，谢谢！`;
}

// Stage 3.3 thank-you card: the speech bubble's label while she thanks, "@豆豆 · 小心心×3 · 带薪比心".
// One sender names the gifts and what they bought (a show, a dedication); several senders are just named.
// The name is the sayable one, so a rude or default nickname never reaches the screen. The viewer page
// styles a label that starts with "@" as a thank-you card.
export const THANKS_MARK='@';
const cardName=name=>name===FALLBACK_NAME?'海友':name;
export function thanksLabel(gifts=[]){
  const names=[...new Set(gifts.map(g=>cardName(g.name)).filter(Boolean))];
  if(!names.length)return '';
  if(names.length>1)return `${names.slice(0,2).map(n=>THANKS_MARK+n).join(' ')}${names.length>2?` 等${names.length}人`:''}`;
  const items=[...new Set(gifts.flatMap(g=>[g.card||g.gift,g.show,g.pool].filter(Boolean)))];
  return [THANKS_MARK+names[0],...items.slice(0,3)].join(' · ');
}

const STREAK_LINES=Object.freeze([
  '哇塞——{name}这手速绝了，连着投喂停不下来，{gift}本鲸全接住啦！',
  '好家伙，{name}一连串砸过来，{gift}也稳稳接住，本鲸尾巴都摇麻啦！',
]);

export function createGiftReactor({now=()=>Date.now(),windowMs=2500,cooldownMs=6000,streakWindowMs=10000,maxPending=6,includeQuiet=false}={}){
  const pending=new Map(),lastBySender=new Map(),streakBySender=new Map();let serial=0;
  // Within the cooldown a sender's repeat or cheaper gift is skipped, but a step up
  // is still thanked (rehearsal 2026-11-05: 亲吻 99 was dropped right after 加油鸭 15),
  // and a rapid multi-gift streak (combo >=3 or 5+ items in 10s) breaks through once with extra excitement.
  // Rank by diamond value: stepping up across our 4 quick-bar tiers (1 → 2 → 9 → 50 → 520) always breaks cooldown.
  const rankOf=reaction=>reaction.value>=520?4:reaction.value>=50?3:reaction.value>=9?2:reaction.ajingFilm?1:0;
  const key=event=>`${clean(event.user?.id??event.user?.nickname??event.user,40)}|${clean(event.gift?.name,12)}`;
  function push(event){
    const reaction=giftReaction(event);if(!reaction)return [];
    const id=key(event),at=now(),open=pending.get(id);
    if(open){open.count+=reaction.count;open.event={...open.event,gift:{...open.event.gift,count:open.count}};return drain();}
    // A burst past the limit thanks the longest-waiting group early; it used to be dropped unthanked (2026-11-10).
    if(pending.size>=maxPending)pending.values().next().value.at=-Infinity;
    pending.set(id,{event,count:reaction.count,at});
    return drain();
  }
  function drain(){
    const at=now(),due=[];
    for(const [id,item] of pending){
      if(at-item.at<windowMs)continue;
      pending.delete(id);
      const currentSerial=serial++;
      let reaction=giftReaction(item.event,{serial:currentSerial});
      const sender=id.split('|')[0],last=lastBySender.get(sender)??{at:-Infinity,rank:-1};
      const prevStreak=streakBySender.get(sender);
      const streak=!prevStreak||at-prevStreak.since>streakWindowMs
        ?{since:at,items:reaction.count,streakUsed:false}
        :{...prevStreak,items:prevStreak.items+reaction.count};
      streakBySender.set(sender,streak);
      const rank=rankOf(reaction);
      const inCooldown=rank<4&&at-last.at<cooldownMs&&rank<=last.rank;
      if(inCooldown){
        const streakBreak=!streak.streakUsed&&rank>=last.rank&&(reaction.count>=3||streak.items>=5);
        if(!streakBreak){
          if(includeQuiet)due.push({...reaction,receiptOnly:true});
          continue;
        }
        streak.streakUsed=true;
        const giftLabel=reaction.count>1?`${reaction.count}个${reaction.gift}`:reaction.gift;
        reaction={
          ...reaction,
          streak:true,
          expressionId:'E15',
          voiceStyle:'lively',
          ...(reaction.count<2?{text:pick(STREAK_LINES,currentSerial).replaceAll('{name}',reaction.name).replaceAll('{gift}',giftLabel)}:{}),
        };
      }
      lastBySender.set(sender,{at,rank});due.push(reaction);
    }
    return due;
  }
  return {push,drain,pendingCount:()=>pending.size};
}

// Big gifts (V27): after the thank-you she dances one routine for the sender, at
// most one dedication per cooldown. Another big gift while the dedication still
// waits for its thank-you lines joins it ("献给豆豆和小林"); once the dance is
// handed to the stage, later big gifts in the cooldown are thanked only.
export const DEDICATION_MIN_VALUE=GIFT_TIERS.find(t=>t.tier==='big').min;
const DEDICATION_LINES=Object.freeze(['这支舞，献给{name}。','来，给{name}跳一支。']);
const joinNames=names=>names.length<2?names.join(''):`${names.slice(0,-1).join('、')}和${names.at(-1)}`;
/** The stage credit for a dance: "小林 点舞", or "献给豆豆" for a dedication. */
export const danceCredit=requester=>/^献给/u.test(String(requester??''))?String(requester):`${requester} 点舞`;
/** The spoken name a gift reaction uses for a nickname, so chat and gifts can be matched. */
export const giftSenderName=nickname=>speakableName(nickname);
export function createGiftDedications({now=()=>Date.now(),cooldownMs=180000,maxNames=3}={}){
  let pending=null,lastAt=-Infinity,serial=0;
  return {
    /** A drained gift reaction → {status:'pending'|'merged'|'thanks-only',line?}, or null for a gift below the big tier. */
    offer(reaction,{minor=false}={}){
      if(!reaction||!(reaction.value>=DEDICATION_MIN_VALUE))return null;
      // Someone who said they are a minor is thanked, never rewarded with a show.
      if(minor)return {status:'thanks-only'};
      if(pending){
        if(pending.names.includes(reaction.name))return {status:'merged'};
        if(pending.names.length>=maxNames)return {status:'thanks-only'};
        pending.names.push(reaction.name);return {status:'merged',line:`这支舞也献给${reaction.name}。`};
      }
      if(now()-lastAt<cooldownMs)return {status:'thanks-only'};
      pending={names:[reaction.name]};
      return {status:'pending',line:DEDICATION_LINES[serial++%DEDICATION_LINES.length].replace('{name}',reaction.name)};
    },
    /** Hands the waiting dedication to the stage exactly once: {names,displayName:'献给豆豆和小林'}. */
    take(){if(!pending)return null;const names=pending.names;pending=null;lastAt=now();return {names,displayName:`献给${joinNames(names)}`};},
    waiting:()=>!!pending,
  };
}

// What she adds to the thank-you when a gift sends the dancer on stage. She hands over, she does not dance it.
const AJING_GIFT_FILM_LINES=Object.freeze(['这支《{title}》，本鲸亲自跳给你。','《{title}》给你留好了，看本鲸的脚步。']);
const GIFT_PIANO_LINES=Object.freeze(['来深海琴房，本鲸亲自给你弹一首《{title}》。','琴盖打开啦，这首《{title}》弹给你听。']);
export function filmGiftLegend(films){
  if(!films.some(clip=>clip.performer==='ajing'))return GIFT_LEGEND;
  const hasXijie=films.some(clip=>clip.performer!=='ajing');
  const ajingLabel=hasXijie?'阿鲸小短腿/肥鱼舞':'阿鲸登台·限次';
  return Object.freeze([
    Object.freeze({gift:'小心心',price:'1钻',label:'演小才艺·攒10钻加跳'}),
    Object.freeze({gift:'玫瑰',price:'1钻',label:'演小才艺·攒10钻加跳'}),
    Object.freeze({gift:'人气票',price:'1钻',label:'演小才艺·攒10钻加跳'}),
    Object.freeze({gift:'大啤酒',price:'2钻',label:ajingLabel}),
    Object.freeze({gift:'棒棒糖',price:'9钻',label:'弹钢琴曲'}),
    ...(hasXijie?[
      Object.freeze({gift:'天鹅之梦',price:'50钻',label:'汐姐登台压轴（限次）'}),
      Object.freeze({gift:'步步生莲',price:'99钻',label:'汐姐登台压轴（限次）'}),
    ]:[]),
  ]);
}
const GIFT_FILM_LINES=Object.freeze(['我先下班，汐姐给你跳{title}。','汐姐上台，这支{title}献给你。']);
export function giftFilmLine(title,serial=0,performer='xijie'){const lines=performer==='ajing'?AJING_GIFT_FILM_LINES:GIFT_FILM_LINES;return lines[serial%lines.length].replace('{title}',title);}
export function giftPianoLine(title,serial=0){return GIFT_PIANO_LINES[serial%GIFT_PIANO_LINES.length].replace('{title}',title);}

// Small gifts accumulate toward a room-wide wish-pool dance ("心愿池"): 10 diamonds (e.g. 10 hearts or 2×5 hearts)
// unlocks a full dance for everyone without begging or making any minor's gift unlock a show.
const POOL_LINES=Object.freeze(['全房小礼物攒满一轮啦，本鲸加跳一支舞献给大家！','心愿池攒够啦，来，这支舞跳给全房的海友！']);
export function createSmallGiftPool({target=10,maxUnitValue=DEDICATION_MIN_VALUE-1,cooldownMs=120000,now=()=>Date.now()}={}){
  let current=0,lastAt=-Infinity,serial=0;
  return {
    offer(reaction,{minor=false,skip=false}={}){
      const value=Number.isSafeInteger(reaction?.value)?reaction.value:0;
      if(!value||value>maxUnitValue||reaction?.film||minor||skip)return null;
      current+=value;
      if(current>=target){
        if(now()-lastAt<cooldownMs){current=target;return {unlocked:false,current,target,remaining:0,hint:'心愿池已满'};}
        current%=target;lastAt=now();
        return {unlocked:true,current,target,remaining:target-current,line:POOL_LINES[serial++%POOL_LINES.length]};
      }
      return {unlocked:false,current,target,remaining:target-current,hint:`心愿池 ${current}/${target}`};
    },
    snapshot:()=>({current,target,remaining:Math.max(0,target-current)}),
  };
}

// V32 深海盲盒 (live-room review 2026-11-08, operator: 「依次都去做优化」). A viewer sends 「开盲盒」 and opens a sea
import {formFor,TIER_TITLE,TIER_EN} from './blind-box-forms.js';
// creature with a playful line about today (「海獭：今天适合抱着喜欢的东西睡觉，手别松」). It replaces the 抽签
// idea from the review: Douyin's rules keep fortune-telling (算命、占卜、运势) off live streams, so there is no luck,
// money or love in any card, and 「抽签」「算命」 open a box with 「抽签我不会，盲盒倒能开一个」.
// Each viewer gets one creature a day (asking again shows the same one); a burst of requests is opened in one line.

// 2026-11-16 稀有度（播主：「做成 SR、SSR、SSSR……不能 SSR、SSSR 的图比 R 和 SR 都丑」）. A tier is a property of
// each opening, like a card's foil, not of the species: any creature can come out as R (the plain form), SR (闪光版:
// a special trait and a sparkle rim), SSR (华丽版: a full illustrated scene, animated) or SSSR (传说版: a one-of-a-kind
// design, only for the creatures in LEGENDS). Rates per opening: R 78% · SR 18% · SSR 3% · SSSR 1%; she says them
// when asked (lib/reply-planning.mjs), as the 盲盒 rules ask. 保底: after nine openings without SSR or SSSR the tenth is one.
// 2026-11-16 播主：「稀有度级别按照这个来」(NFT 常见的五级): 普通 Common · 优秀 Uncommon · 稀有 Rare · 史诗 Epic · 传奇 Legendary.
// 普通 is the plain form, 优秀 the plain form with a light rim, 稀有 the shimmer form (was SR) after a card, 史诗 an illustrated
// card (was SSR; 凤级), 传奇 the 至尊 card (was SSSR; 龙级, 万鱼朝拜), only for the creatures in LEGENDS.
// Rates 60 / 25 / 10 / 4 / 1; 保底: nine openings without 史诗 or 传奇, the tenth is one (传奇 one time in four).
export const TIERS=Object.freeze(['common','uncommon','rare','epic','legendary']);
export const RARITY_RATES=Object.freeze({common:60,uncommon:25,rare:10,epic:4,legendary:1});
/** Old saved albums and frames used R / SR / SSR / SSSR. */
export const LEGACY_TIERS=Object.freeze({R:'common',SR:'rare',SSR:'epic',SSSR:'legendary'});
export const tierCode=value=>TIERS.includes(value)?value:LEGACY_TIERS[value]||'common';
export const PITY_AFTER=9;
/** The creatures that have a 传奇 design; a 传奇 opening is always one of these. */
export const LEGENDS=Object.freeze(['蓝鲸']);
const TOP=tier=>tier==='epic'||tier==='legendary';
/** A tier from a 0..99 roll. */
export const tierOfRoll=roll=>{let edge=0;for(const tier of [...TIERS].reverse()){edge+=RARITY_RATES[tier];if(roll<edge)return tier;}return 'common';};
export const CREATURES=Object.freeze([
  ['海獭','今天适合抱着喜欢的东西睡觉，手别松。'],
  ['章鱼','八只手都在忙，记得留一只给自己。'],
  ['小丑鱼','今天适合躲进海葵里摸鱼，被发现就说在巡逻。'],
  ['海胆','外面扎人里面软，嘴硬的话今天少说两句。'],
  ['灯笼鱼','今天你负责发光，别人负责夸。'],
  ['寄居蟹','换个壳不丢人，换完记得夸自己。'],
  ['海马','今天慢慢来，慢也是一种游法。'],
  ['河豚','生气会鼓起来，鼓完记得消气。'],
  ['海星','今天不用跑，躺着也闪闪发光。'],
  ['水母','今天适合飘着，别想太多。'],
  ['企鹅','走路摇摇晃晃没关系，到了就行。'],
  ['海豚','今天笑点低，适合找人聊天。'],
  ['鲨鱼','看着凶，其实今天只想吃顿好的。'],
  ['蓝鲸','跟本鲸一个品种，今天适合当主角。'],
  ['海龟','今天不着急，慢慢游也能到。'],
  ['螃蟹','今天适合横着走，不用跟别人一个方向。'],
  ['乌贼','遇到麻烦就喷点墨，先溜为敬。'],
  ['小虾米','个子小，今天的存在感可不小。'],
  ['海豹','今天适合翻个身，换个姿势接着躺。'],
  ['鲸鲨','个子大脾气好，今天谁都想靠着你。'],
  ['比目鱼','今天看事情角度刁钻，适合吐槽。'],
  ['蝠鲼','今天适合优雅地滑过所有烦心事。'],
  ['海参','今天能量省着用，摊着就是你的工作。'],
  ['飞鱼','今天适合冲一下，跳出水面看看。'],
  ['磷虾','小小一只，今天也有人惦记你。'],
  ['海葵','今天适合收留一个想躲一躲的朋友。'],
  ['鹦鹉螺','今天适合把事情一圈一圈理清楚。'],
  ['翻车鱼','今天就算翻车，也翻得很可爱。'],
  ['海狮','今天适合鼓掌，给自己也鼓两下。'],
  ['虎鲸','今天适合组队，一个人不如一群。'],
  ['帝王蟹','今天适合摆点架子，排面拉满。'],
  ['沙丁鱼','今天跟着大家走，挤一挤更暖和。'],
  ['海兔','今天颜色鲜亮一点，不怕被看见。'],
  ['独角鲸','今天你最特别，头上那根角是限量款。'],
  ['叶海龙','今天适合打扮一下，出门回头率高。'],
  ['抹香鲸','今天适合憋一口气，把一件事做完。'],
  ['鮟鱇鱼','长得怪也没关系，今天你自带灯光。'],
  ['电鳗','今天电量满格，适合干点大事。'],
  // 2026-11-16 播主：「海洋中还有各种鲸鱼……各种体型、形状不一样的鲸鱼」.
  ['座头鲸','今天适合张开翅膀，唱首长长的歌。'],
  ['白鲸','大脑门装满好心情，今天适合笑。'],
  ['小须鲸','个子小游得快，烦恼追不上你。'],
  ['灰鲸','斑点都是攒下的故事，慢慢讲。'],
  ['露脊鲸','嘴巴弯弯，今天就适合笑着过。'],
  ['弓头鲸','脑袋大好办事，再厚的冰也顶开。'],
  ['领航鲸','今天你来带路，大家跟着走。'],
  ['布氏鲸','今天吃饭别挑，一口一个香。'],
  ['喙鲸','今天适合往深处走走，看得更远。'],
  ['小抹香鲸','个子小也有绝招，先藏起来再说。'],
].map(([name,line])=>Object.freeze({name,line})));

const norm=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,'').trim();
const CALL=/^(?:阿鲸|主播|鲸鲸|大肥鱼|姐姐)?[，,]?/u;
const BOX=/^(?:我要|给我|帮我|来|想)?(?:开(?:个|一个)?盲盒|抽(?:个|一个|一张|张)?(?:盲盒|卡)|深海盲盒|盲盒|我(?:今天)?是什么(?:鱼|海洋生物|生物))/u;
// Fortune words open a box too, with a line that says she does not tell fortunes.
const FORTUNE=/^(?:我要|给我|帮我|来|想)?(?:抽(?:个|一个|一支)?签|求(?:个|一个)?签|算(?:个|一)?命|算一卦|占卜(?:一下)?|测(?:一)?测|(?:今日|今天的?)运势)/u;
const TAIL=/^(?:一下|一个|吧|呗|呀|啊|嘛|!|！|。|~|～|\?|？)*$/u;
/** 'box' | 'fortune' | null: a bare request to open a box (「开盲盒」「抽卡」「我是什么鱼」), or a fortune word. */
export function blindBoxRequest(text){
  // 2026-11-19 直播实测：「我想要开盲盒。」「[开盲盒]」都没接住，观众连发三次才开成。去掉抖音表情方括号，「我(也)想(要)」「我也要」算想要。
  const value=norm(text).replace(/[\[\]【】]/gu,'').replace(/^我(?:也)?(?:想要|想|要)(?=开|抽)/u,'').replace(CALL,'');if(!value||value.length>14)return null;
  for(const [kind,pattern] of [['box',BOX],['fortune',FORTUNE]]){const match=pattern.exec(value);if(match&&TAIL.test(value.slice(match[0].length)))return kind;}
  return null;
}

const hash=value=>[...String(value)].reduce((h,ch)=>Math.imul(h^ch.codePointAt(0),16777619)>>>0,2166136261);
const legendIndexes=()=>CREATURES.map((c,i)=>LEGENDS.includes(c.name)?i:-1).filter(i=>i>=0);
/** The tier of a viewer's opening on a day (without an album: no 保底). */
export function tierFor(viewer,day){return tierOfRoll(hash(`${viewer}|${day}|tier`)%100);}
/** The creature a viewer opens on a given day (Beijing date string); a 传奇 day is one of the LEGENDS. */
export function creatureFor(viewer,day){
  const h=hash(`${viewer}|${day}`);
  if(tierFor(viewer,day)==='legendary'){const legends=legendIndexes();if(legends.length)return CREATURES[legends[h%legends.length]];}
  return CREATURES[h%CREATURES.length];
}

// 图鉴 (2026-11-10, operator: 「阔以，按这个顺序依次都去做」, item 5): nothing in the room carried over to the next
// day. With an album, a viewer opens a creature they do not have yet each day (while any is left), the card shows
// 「图鉴 5/38」 and she says how far along they are: a reason to come back tomorrow that costs nothing.
// The album is kept on the director's machine (localStorage), by the bridge's hashed viewer key.
export function createCreatureAlbum({storage=null,storageKey='ajing_blindbox_album_v1',maxViewers=3000}={}){
  let book=null;const serials=new Map();
  const all=()=>CREATURES.map((_,index)=>index);
  function load(){
    if(book)return book;
    book=new Map();
    try{
      const raw=JSON.parse(storage?.getItem(storageKey)||'{}');
      for(const [key,page] of Object.entries(raw&&typeof raw==='object'?raw:{}))if(key!=='__serial'&&page&&Array.isArray(page.own))book.set(key,{day:String(page.day??''),last:Number(page.last),tier:tierCode(page.tier),...(typeof page.free==='string'&&Number.isInteger(page.freeLast)?{free:page.free,freeLast:page.freeLast,freeTier:tierCode(page.freeTier)}:{}),own:[...new Set(page.own.filter(index=>Number.isInteger(index)&&index>=0&&index<CREATURES.length))],dry:Number.isSafeInteger(page.dry)&&page.dry>=0?page.dry:0});
      // 全场编号: how many viewers have opened each creature so far (「全直播间第 3 只虎鲸」).
      if(raw&&typeof raw.__serial==='object')for(const [k,count] of Object.entries(raw.__serial))if(Number.isSafeInteger(count)&&count>0&&/^\d+\|(?:SSR|SSSR|epic|legendary)$/.test(k)&&CREATURES[k.split('|')[0]]){const [i,t]=k.split('|'),nk=`${i}|${tierCode(t)}`;serials.set(nk,(serials.get(nk)??0)+count);}
    }catch{}
    return book;
  }
  const save=()=>{try{storage?.setItem(storageKey,JSON.stringify({...Object.fromEntries(book),__serial:Object.fromEntries(serials)}));}catch{}};
  return {
    /** Today's creature for a viewer: {creature, count, total, isNew, again}. The same one again the same day. */
    // 2026-11-16 送礼加抽: `day` is the show night for the free opening, or a draw's own key for a gift draw
    // (free:false), which never counts as this night's free one. page.free / freeLast / freeTier remember the free one.
    open(viewer,day,{free=true}={}){
      const pages=load(),key=String(viewer),page=pages.get(key)??{day:'',last:-1,own:[],dry:0};
      const usedFree=page.free!==undefined?page.free===day:page.day===day,freeLast=page.free!==undefined?page.freeLast:page.last,freeTier=page.free!==undefined?page.freeTier:page.tier;
      if(free&&usedFree&&CREATURES[freeLast])return {creature:CREATURES[freeLast],tier:tierCode(freeTier),count:page.own.length,total:CREATURES.length,isNew:false,again:true};
      const left=all().filter(index=>!page.own.includes(index)),pool=left.length?left:all(),h=hash(`${key}|${day}`);
      // 保底: the tenth opening without 史诗 or 传奇 is one (传奇 one time in four).
      const pity=(page.dry??0)>=PITY_AFTER;
      let tier=pity?((h>>>8)%4===0?'legendary':'epic'):tierOfRoll(hash(`${key}|${day}|tier`)%100);
      let index=pool[h%pool.length];
      if(tier==='legendary'){const legends=legendIndexes();if(legends.length)index=legends.find(i=>!page.own.includes(i))??legends[h%legends.length];else tier='epic';}
      const isNew=!page.own.includes(index),pityUsed=pity;
      page.dry=TOP(tier)?0:(page.dry??0)+1;
      if(isNew)page.own.push(index);
      // 全场编号: how many 史诗 / 传奇 of this creature the room has opened (「史诗虎鲸 · 全场第 3 只」).
      const serialKey=`${index}|${tier}`;if(TOP(tier))serials.set(serialKey,(serials.get(serialKey)??0)+1);
      page.day=day;page.last=index;page.tier=tier;
      if(free){page.free=day;page.freeLast=index;page.freeTier=tier;}
      pages.delete(key);pages.set(key,page);
      while(pages.size>maxViewers)pages.delete(pages.keys().next().value);
      save();
      return {creature:CREATURES[index],tier,count:page.own.length,total:CREATURES.length,isNew,again:false,...(TOP(tier)?{serial:serials.get(serialKey)}:{}),...(pityUsed?{pity:true}:{})};
    },
    count:viewer=>load().get(String(viewer))?.own.length??0,
    /** What this viewer opened on this day, without opening anything: {creature, tier} or null. */
    today(viewer,day){const page=load().get(String(viewer));return page&&page.day===day&&CREATURES[page.last]?{creature:CREATURES[page.last],tier:tierCode(page.tier)}:null;},
  };
}
/** What she adds after a newly opened creature. */
export function albumLine(page){
  if(!page||page.again||!(page.count>0))return '';
  if(!page.isNew)return `这只你有了，图鉴还是${page.count}种。`;
  if(page.count>=page.total)return `${page.total}种全齐了，本鲸服气。`;
  if(page.count===1)return `图鉴开张，一共${page.total}种，下一场再来开。`;
  return `图鉴第${page.count}种了。`;
}

/**
 * open({viewer, name, kind}) records a request; take() returns the line to say now for the requests so far,
 * or null: {text, card:{title, name, item, line}, opened:[...]} — one viewer gets the creature and its line,
 * several are named with their creatures in one breath. A viewer asking again the same day gets the same
 * creature (「这场开过啦」, one free opening per show night); asking again within five minutes is ignored.
 */
// 送礼加抽 (2026-11-16, 播主：「不应该都免费……按照礼物的钻来设置阔以抽取盲盒的次数」; 播主选了「送礼当谢礼加抽」):
// everyone opens one box free each show; a viewer who gives anything is given extra openings as her thank-you, by the
// gift's diamonds (unit price × count), any Douyin gift. She says it after a gift (「送你多开 3 次」); since 2026-11-18 (播主：
// 观众不知道送多少礼物能抽多少次) the stage shows the table on the 「盲盒谢礼」 card (public/stage-perk-card.js), and her
// ordinary talk quotes it only when asked, never pushing gifts. At most BATCH_MAX are
// opened in one go; the rest wait for the next round. She turns into the rarest one of the round. Minors get none.
export const GIFT_DRAW_TIERS=Object.freeze([[520,20],[99,15],[50,10],[9,5],[2,3],[1,2]].map(row=>Object.freeze(row)));
/** Extra openings for a gift worth `diamonds` (unit price × count): 1 → 2, 2 → 3, 9 → 5, 50 → 10, 99 → 15, 520 → 20. */
export const drawsForDiamonds=diamonds=>{const d=Number(diamonds);if(!Number.isFinite(d)||d<1)return 0;for(const [min,n] of GIFT_DRAW_TIERS)if(d>=min)return n;return 0;};
export const BATCH_MAX=10,BANK_MAX=60,BATCH_GAP_MS=20000;
const TIER_RANK={common:0,uncommon:1,rare:2,epic:3,legendary:4},TIER_WORD=TIER_TITLE;
export function createBlindBox({now=()=>Date.now(),day=()=>new Date(now()+8*3600000).toISOString().slice(0,10),repeatMs=5*60000,album=null,batchGapMs=BATCH_GAP_MS}={}){
  const pending=[],seen=new Map(),bank=new Map(),lastBatch=new Map();let serial=0,drawSerial=0;
  return {
    /** After a gift: bank the extra openings it earns; returns how many (0 for nothing). */
    gift({viewer,name,diamonds}={}){
      const key=String(viewer||name||''),n=drawsForDiamonds(diamonds);if(!key||!n)return 0;
      const row=bank.get(key)??{name:'',left:0,given:0};row.name=String(name||'').slice(0,12)||row.name;
      const add=Math.min(n,BANK_MAX-row.left);if(add<=0)return 0;row.left+=add;row.given+=add;
      bank.delete(key);bank.set(key,row);while(bank.size>300)bank.delete(bank.keys().next().value);
      return add;
    },
    giftPending:()=>[...bank.values()].reduce((n,row)=>n+row.left,0),
    /** The next round of gift openings: {text, card, opened} for one viewer, or null (none waiting, or too soon after theirs). */
    giftTake(){
      const t=now(),night=day();
      for(const [key,row] of bank){
        if(row.left<=0){bank.delete(key);continue;}
        if(t-(lastBatch.get(key)??-Infinity)<batchGapMs)continue;
        const n=Math.min(BATCH_MAX,row.left);row.left-=n;lastBatch.set(key,t);if(row.left<=0)bank.delete(key);
        while(lastBatch.size>300)lastBatch.delete(lastBatch.keys().next().value);
        const results=[];
        for(let i=0;i<n;i++){
          const drawKey=`${night}#g${++drawSerial}@${t}`;
          const page=album?album.open(key,drawKey,{free:false}):null;
          results.push({creature:page?page.creature:creatureFor(key,drawKey),tier:page?page.tier:tierFor(key,drawKey),page});
        }
        const best=results.reduce((a,b)=>TIER_RANK[b.tier]>TIER_RANK[a.tier]?b:a,results[0]);
        const form=formFor(best.creature.name,best.tier),who=row.name||'这位海友';
        const rare=[...results].filter(r=>TIER_RANK[r.tier]>=2).sort((a,b)=>TIER_RANK[b.tier]-TIER_RANK[a.tier]);
        const plain=results.length-rare.length,newOnes=results.filter(r=>r.page?.isNew).length;
        const named=rare.slice(0,3).map(r=>`${TIER_EN[r.tier]} ${r.creature.name}`);
        const list=rare.length?`${named.join('、')}${rare.length>3?`等${rare.length}只稀有款`:''}${plain?`，还有${plain}只普通款`:''}`:`${results.slice(0,3).map(r=>r.creature.name).join('、')}${n>3?`等${n}只`:''}`;
        const nth=best.page?.serial,top=TOP(best.tier)&&nth?`全直播间第${nth}只！`:'';
        const pity=results.some(r=>r.page?.pity)?'保底到啦——':'';
        const last=results.at(-1)?.page,albumNote=last&&last.count>0?(last.count>=last.total?`${last.total}种全齐了，本鲸服气。`:newOnes?`新收${newOnes}种，图鉴${last.count}种了。`:''):'';
        const turn=form?`本鲸变身${TIER_RANK[best.tier]>=2?TIER_WORD[best.tier]:''}${best.creature.name}！${form.sound}`:'';
        serial++;
        return {text:`谢谢${who}！送你多开${n}次盲盒——${pity}开出${list}！${top}${turn}${albumNote}`,viewer:key,name:row.name,opened:results.map(r=>({creature:r.creature.name,tier:r.tier,...(r.page?.isNew?{isNew:true}:{}),...(r.page?.pity?{pity:true}:{}),...(Number.isSafeInteger(r.page?.serial)?{serial:r.page.serial}:{})})),
          card:{title:'深海盲盒 · 加抽',name:row.name,item:best.creature.name,line:`连开${n}次${newOnes?` · 新收${newOnes}种`:''}`,flash:serial,...(form?{transform:true}:{}),rarity:best.tier,...(TOP(best.tier)&&nth?{serial:nth}:{}),...(last?{album:{count:last.count,total:last.total}}:{})}};
      }
      return null;
    },
    open({viewer,name,kind='box'}={}){
      const key=String(viewer||name||'');if(!key)return false;
      const t=now(),today=day(),last=seen.get(key);
      if(last&&last.day===today&&t-last.at<repeatMs)return false;
      if(pending.some(item=>item.key===key))return false;
      const page=album?album.open(key,today):null;
      pending.push({key,name:String(name||'').slice(0,12),kind,again:page?page.again:!!last&&last.day===today,creature:page?page.creature:creatureFor(key,today),tier:page?page.tier:tierFor(key,today),page});
      seen.set(key,{day:today,at:t});while(seen.size>500)seen.delete(seen.keys().next().value);
      return true;
    },
    pending:()=>pending.length,
    take(){
      if(!pending.length)return null;
      const opened=pending.splice(0,4),first=opened[0],who=item=>item.name||'这位海友';
      const lead=opened.some(item=>item.kind==='fortune')?'抽签我不会，盲盒倒能开一个。':'';
      let text;
      // 2026-11-16 盲盒变身: a first opening says she turns into it and imitates its sound (public/blind-box-forms.js).
      const form=!first.again?formFor(first.creature.name,first.tier):null;
      const nth=first.page?.serial,top=TOP(first.tier)&&nth?`全直播间第${nth}只！`:'';
      const rare=first.tier!=='common'?`${TIER_EN[first.tier]} ${TIER_TITLE[first.tier]}，`:'',extra=({epic:top,legendary:`本鲸的真身！${top}`}[first.tier]||'');
      const pityLead=first.page?.pity?'保底到啦——':'';
      if(opened.length===1)text=first.again?`${lead}${who(first)}这场开过啦，还是${first.creature.name}——${first.creature.line}`:form?`${lead}${pityLead}${who(first)}开出了——${rare}${first.creature.name}！${extra}本鲸变身！${form.sound}${first.creature.line}${albumLine(first.page)}`:`${lead}${who(first)}开出了——${first.creature.name}！${first.creature.line}${albumLine(first.page)}`;
      else text=`${lead}${opened.map(item=>`${who(item)}开出${item.creature.name}`).join('，')}——今天这片海挺热闹。`;
      serial++;
      // opened: one row per viewer for the 开盒记录 (lib/blindbox-log.mjs); `again` (asked twice in a show) is not a new opening.
      return {text,opened:opened.map(item=>({name:item.name,creature:item.creature.name,viewer:item.key,tier:item.tier,again:Boolean(item.again),...(item.page?.isNew?{isNew:true}:{}),...(item.page?.pity?{pity:true}:{}),...(Number.isSafeInteger(item.page?.serial)?{serial:item.page.serial}:{})})),card:{title:'深海盲盒',name:first.name,item:first.creature.name,line:first.creature.line.replace(/[。！]$/u,''),flash:serial,...(opened.length===1&&!first.again&&form?{transform:true}:{}),rarity:first.tier,...(TOP(first.tier)&&first.page?.serial?{serial:first.page.serial}:{}),...(first.page?{album:{count:first.page.count,total:first.page.total}}:{})}};
    },
  };
}

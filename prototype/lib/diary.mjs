import {cleanDiaryFacts,diaryPromptFacts,templateDiary,diaryTitle,DIARY_PRIVATE} from '../public/payslip.js';
import {isUnsafeName} from '../public/speakable-name.js';
import {GIFT_REACTIONS} from '../public/gift-reactions.js';

// V29 「阿鲸的今日日记」: after the payslip she reads three short lines about the
// session. DeepSeek writes them in her voice from the facts the page collected
// (public/payslip.js); a missing key, a slow answer or a line that adds anything
// the facts do not hold returns the template instead, so the ritual never waits.
export const DIARY_SYSTEM=`你是抖音 AI 虚拟主播「阿鲸」：深海信箱的值班员，一条傲娇、嘴硬心软的打工鲸。今天的直播刚下班，你要写一篇很短的「今日日记」，马上念给直播间的海友听。
用户消息是 facts：今天直播里真实发生过的事。
规则：
- 一共三句，每句不超过20个字（标点也算），三句加起来不超过60个字，第一人称，可以自称“本鲸”；
- 事情多就只挑最难忘的一两件写，其余的不写；只写 facts 里有的事：名字、礼物、歌名、舞名、数字原样照抄，facts 里没有的人、事、礼物、数字一个都不许编；
- 不知道海友是男是女，别用“他”“她”，直接叫名字或者说“你”；
- 歌名、舞名写在《》里，数字用阿拉伯数字；
- 嘴上傲娇、心里感激：可以嘴硬半句，但要让被写到的人觉得被记住、被谢谢了；
- 第三句温柔收尾，用“明天见。”结束；
- 不催礼物、点赞、关注，不写难过或隐私的事，不提弹幕里谁说了什么；
- 不用表情符号、颜文字和引号；示例只示范语气和长短，别照抄示例里的句子；
- 只输出 JSON：{"lines":["第一句","第二句","第三句"]}
示例：{"今天上班":"35分钟","过生日的海友":["橘子汽水（12个人发了生日快乐）"],"被观众砰":"6次"}
→ {"lines":["橘子汽水过生日，12个人陪着说了生日快乐。","本鲸被砰了6次，次次爬起来，敬业吧。","……才没有舍不得你们呢，明天见。"]}
示例：{"今天上班":"50分钟","送了大礼物":["阿树送了嘉年华"],"唱了":["《小幸运》（阿树点的）"]}
→ {"lines":["阿树送了嘉年华，本鲸嘴上不说，心里记着。","还唱了阿树点的《小幸运》，跑调不许问。","今天辛苦你们陪着本鲸，明天见。"]}`;
// Names and titles from the examples above are never real unless the facts hold them.
const EXAMPLE_WORDS=['橘子汽水','阿树','小幸运'];
// 加油鸭 is also how people cheer each other on, so it is not taken for a gift.
const GIFT_WORDS=[...new Set([...GIFT_REACTIONS.map(r=>r.gift).filter(gift=>gift!=='加油鸭'),'嘉年华','火箭','跑车','飞机','游艇','城堡','直升机','热气球','摩天轮','礼花筒','灯牌','钻戒','皇冠','啤酒','墨镜'])];
const BEG=/记得(?:关注|点赞|点关注|送|来)|求(?:关注|礼物|点赞|打赏)|多送|刷(?:个|点|波)礼物|点个赞|点点赞|帮忙点赞|多点赞|加入?粉丝团|点亮灯牌|充值|上票|打赏一下|送个礼物/u;
const SAD=/难过|伤心|哭了|想哭|孤单|寂寞|心碎|绝望|崩溃/u;
const CHAT=/有人(?:说|问|夸|骂|讲|吐槽|喊)|弹幕|评论/u;
// A viewer's gender is never known ("其他" is not a pronoun).
const GENDERED=/(?<!其)[他她](?!们)/u;
const FAREWELL=/明天见|明晚见|明儿见|下次见|回头见|明天再见|晚安/u;
const QUOTES=/^[「『“"'\s]+|[」』”"'\s]+$/gu;
// A moment named in the diary must be one the facts hold.
const TOPICS=[[/生日|寿星|蛋糕/u,f=>f.birthdays.length],[/停电|断电|没电|摸黑|黑灯|来电/u,f=>f.powerCuts],[/敲门|催租|房东来|房东上门/u,f=>f.knocks],[/砰|中枪|装死/u,f=>f.bangs],
  [/唱|歌/u,f=>f.songs.length],[/舞|跳了|跳一|跳支|跳完|跳得/u,f=>f.dances.length],[/探班|老朋友|老熟人|常客|老海友/u,f=>f.regulars.length],[/点赞|个赞|赞数/u,f=>f.likeGoals.length],[/礼物|投喂|打赏|大礼/u,f=>f.gifts||f.bigGifts.length]];
const CN_DIGITS={零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
function chineseNumber(text){
  let total=0,section=0,digit=0;
  for(const ch of text){
    if(ch in CN_DIGITS)digit=CN_DIGITS[ch];
    else if(ch==='十'){section+=(digit||1)*10;digit=0;}
    else if(ch==='百'||ch==='千'){section+=digit*(ch==='百'?100:1000);digit=0;}
    else if(ch==='万'){total+=(section+digit)*10000;section=0;digit=0;}
  }
  return total+section+digit;
}
/** Every count the diary may say: the facts' numbers, list sizes and the session length in round figures. */
function allowedNumbers(f){
  const values=[f.minutes,Math.round(f.minutes/5)*5,Math.round(f.minutes/10)*10,Math.round(f.minutes/60),Math.ceil(f.minutes/60),f.letters,f.gifts,f.givers,f.bangs,f.powerCuts,f.knocks,...f.likeGoals,...f.birthdays.map(b=>b.wishes),
    f.birthdays.length,f.bigGifts.length,f.regulars.length,f.songs.length,f.dances.length,f.songs.length+f.dances.length,f.likeGoals.length];
  return new Set(values.filter(Number.isFinite));
}
function numbersIn(text){
  const out=[];
  for(const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(万|千)?/gu))out.push(Math.round(Number(m[1])*(m[2]==='万'?10000:m[2]==='千'?1000:1)));
  for(const m of text.matchAll(/([零〇一二两三四五六七八九十百千万]+)(?=次|回|下|首|支|个|位|份|单|封|分钟|小时|遍|声|场|件|块|朵|只|句|岁|天|名)/gu))out.push(chineseNumber(m[1]));
  return out;
}

// About 20–25 characters a line and 60 in all, so the page is read in under 20 s
// (rehearsal 2026-11-05: 82 characters took 24 s in the gentle voice). Latin letters
// and digits count half ("Lucky Star" is a short name).
const width=line=>[...line].reduce((n,ch)=>n+(/[\x20-\x7e]/u.test(ch)?.5:1),0);
const MAX_WIDTH=26,TOTAL_WIDTH=66;
/** A long line keeps its clauses that fit (the goodbye keeps its last ones): words are only ever dropped. */
function fitLine(line,{last=false}={}){
  if(width(line)<=MAX_WIDTH)return line;
  const parts=line.split(/(?<=，)/u);if(last)parts.reverse();let out='';
  for(const part of parts){const next=last?part+out:out+part;if(width(next)>MAX_WIDTH)break;out=next;}
  out=out.replace(/，$/u,'。');return width(out)>=6?out:null;
}

/** The model's lines when they hold only the facts and end warmly; null otherwise. */
export function acceptDiary(value,factsInput){
  const f=cleanDiaryFacts(factsInput);
  const raw=Array.isArray(value?.lines)?value.lines:null;if(!raw)return null;
  let lines=raw.map(line=>typeof line==='string'?line.replace(QUOTES,'').replace(/\s+/gu,' ').replace(/(?<=[^\x00-\x7f]) | (?=[^\x00-\x7f])/gu,'').trim():'').filter(Boolean).map(line=>/[。！？!?…~]$/u.test(line)?line:line+'。');
  // More than three: the first two and the goodbye.
  if(lines.length>3&&FAREWELL.test(lines.at(-1)))lines=[lines[0],lines[1],lines.at(-1)];
  lines=lines.map((line,i)=>fitLine(line,{last:i===lines.length-1}));
  if(lines.length<2||lines.length>3||lines.some(line=>!line))return null;
  // Too long to read in time: the middle line goes.
  if(lines.length===3&&width(lines.join(''))>TOTAL_WIDTH)lines=[lines[0],lines[2]];
  if(width(lines.join(''))>TOTAL_WIDTH)return null;
  const text=lines.join('');
  if(BEG.test(text)||SAD.test(text)||CHAT.test(text)||GENDERED.test(text)||DIARY_PRIVATE.test(text)||isUnsafeName(text)||/\p{Extended_Pictographic}|https?:|[<>{}\[\]\\@#]/u.test(text))return null;
  if(!FAREWELL.test(lines.at(-1)))return null;
  // Titles in 《》 are this session's songs and dances.
  const titles=[...f.songs,...f.dances].map(s=>s.title),gifts=f.bigGifts.map(g=>g.gift);
  for(const m of text.matchAll(/《([^》]{1,30})》/gu)){const t=diaryTitle(m[1]);if(!t||!titles.some(k=>k===t||k.length>=2&&t.includes(k)||t.length>=2&&k.includes(t)))return null;}
  const known=JSON.stringify(f);if(EXAMPLE_WORDS.some(word=>text.includes(word)&&!known.includes(word)))return null;
  // The rest is read without the facts' own names and titles ("唱歌的鱼" is a name, not a song).
  let plain=text.replace(/《[^》]*》/gu,'＿');
  for(const word of [...f.birthdays.map(b=>b.name),...f.bigGifts.map(g=>g.name),...f.regulars,...[...f.songs,...f.dances].flatMap(s=>[s.who,s.title])].filter(Boolean).sort((a,b)=>b.length-a.length))plain=plain.replaceAll(word,'＿');
  if(TOPICS.some(([words,held])=>words.test(plain)&&!held(f)))return null;
  // Gift names are this session's big gifts.
  if(GIFT_WORDS.some(word=>plain.includes(word)&&!gifts.some(g=>g.includes(word)||word.includes(g))))return null;
  const allowed=allowedNumbers(f);if(numbersIn(plain).some(n=>n>1&&!allowed.has(n)))return null;
  return lines;
}

/**
 * request(messages,{timeoutMs,attempt}) resolves to the parsed JSON object from the model.
 * write(facts) → {lines,source:'model'|'cache'} or {lines,source:'template',reason}.
 */
export function createDiaryWriter({request=null,timeoutMs=8000,maxCache=20,now=Date.now}={}){
  const cache=new Map(),pending=new Map();
  async function ask(facts){
    const messages=[{role:'system',content:DIARY_SYSTEM},{role:'user',content:JSON.stringify(diaryPromptFacts(facts))}],started=now();
    // A rejected draft gets one more try while there is time; a timeout ends it.
    for(let attempt=0;attempt<2;attempt++){
      const left=timeoutMs-(now()-started);if(left<1500)break;
      let timer;const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('diary timeout'),{code:'TIMEOUT'})),left);timer.unref?.();});
      try{const lines=acceptDiary(await Promise.race([request(messages,{timeoutMs:left,attempt}),timeout]),facts);if(lines)return lines;}
      finally{clearTimeout(timer);}
    }
    return null;
  }
  async function write(input){
    const facts=cleanDiaryFacts(input),key=JSON.stringify(facts);
    const fallback=reason=>({lines:templateDiary(facts),source:'template',reason});
    if(cache.has(key))return {lines:cache.get(key),source:'cache'};
    if(typeof request!=='function')return fallback('not-configured');
    if(!pending.has(key))pending.set(key,ask(facts).finally(()=>pending.delete(key)));
    try{
      const lines=await pending.get(key);if(!lines)return fallback('rejected');
      cache.set(key,lines);while(cache.size>maxCache)cache.delete(cache.keys().next().value);
      return {lines,source:'model'};
    }catch(error){return fallback(error?.code==='TIMEOUT'?'timeout':'unavailable');}
  }
  return {write};
}

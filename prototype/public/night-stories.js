// 深夜故事会（2026-11-23 播主：「每天晚上通宵直播……没人进来也要一直说话，避免互动率过低被强制停播」
// 「保持一定频率不要一直说」「多讲些故事，中国、国外都可以，多讲中国的；观众 15 到 28 岁，年轻人多」）
//
// 夜里（北京时间 NIGHT_STORY_HOURS）房间安静时，她把一个故事分几段讲完（public/night-stories-library.js，每段一句台词，
// 不调模型），段与段之间留口气；讲完抛一个「扣1 / 扣2」的问题，然后歇 breakMs，空档交给自言自语、冷场问题这些原有的来源。
// 观众来信永远先回（调用方在有信时传 busy）；故事停在哪段就从哪段接，隔久了先说一句「刚才讲到……」。
// 2026-11-24 播主：「讲故事只是为了直播间没有人互动……优先回复观众问题特别是关注和送礼物的观众，即使在讲故事也需要立马停下来」。
// 讲到一半也要等观众安静 midQuietMs 才接下一段（quietFor 由调用方按最后一次说话 / 关注 / 送礼算）；
// 念到一半被掐断的那段用 rewind() 退回，下次从这段开头重讲。
// 一个故事讲过后 forgetMs 内不再讲（全讲过了就挑最久没讲的）；讲到哪、讲过哪些记在 storage 里，刷新导演台不丢。
export const NIGHT_STORY_HOURS=Object.freeze({from:23,to:8});
export const NIGHT_STORY_PACE=Object.freeze({
  startQuietMs:45000,      // 这么久没有观众来信才开新故事（有人在聊就先陪聊）
  partGapMs:4000,          // 同一个故事两段之间（上一段念完后）
  midQuietMs:20000,        // 讲到一半：观众最后一次说话 / 关注 / 送礼之后安静这么久才接着讲（故事只是冷场时的填充）
  breakMs:4*60000,         // 两个故事之间歇这么久，让别的台词和观众互动有空间
  resumeAfterMs:25000,     // 中途停下（回观众来信）超过这么久，接着讲时先提一句讲到哪了（播主：「有人回复也要停下来回答，回答完后继续接着讲」）
  forgetMs:10*24*3600000,  // 讲过的故事这么久内不重讲（除非全讲过了）
  serialEveryMs:45*60000,  // 言情连载大约这么久讲一集（几部轮流），一晚五六集，第二晚接着追
});
export const NIGHT_STORY_KEY='ajing-night-stories-v1';
// 2026-11-24 白天场复盘：白天在线少于 3 人时，冷场救场的话几小时就说完了，52% 的时间不出声（每人只待 1.1 分钟）；
// 同一天夜里讲故事时停留 2.3 分钟。播主拍板：白天人少、45 秒没人说话也讲（next 的 sparse）。白天不讲志怪，标签不叫「深夜」。
const DAY_SKIP_TAGS=/志怪/u;
const RESUME_LINES=['刚才的《{t}》还没讲完，接着说。','接着讲《{t}》，刚才停在关键处。','回到《{t}》，我们讲到哪了……对，接着来。'];

// 2026-11-24 通宵场复盘：「我想听灵异故事」被当成点歌，没人回。观众点故事：按类型挑一篇（库里的 tag），白天也讲。
// label 是她嘴里说的类型名（观众打的字不念出来）。
export const STORY_GENRES=Object.freeze([
  {key:'ghost',label:'灵异',words:/灵异|鬼|恐怖|吓人|惊悚|志怪|聊斋|悬疑|诡异/u,tags:/志怪/u},
  {key:'love',label:'恋爱',words:/恋爱|爱情|言情|甜|浪漫|情侣|暗恋|心动/u,tags:/恋爱/u},
  {key:'campus',label:'校园',words:/校园|学校|青春|同学|上学|高中|大学/u,tags:/校园/u},
  {key:'myth',label:'神话传说',words:/神话|神仙|传说|仙/u,tags:/神话|传说/u},
  {key:'history',label:'历史',words:/历史|古代|古人|成语|典故|诗人|皇帝/u,tags:/历史|成语/u},
  {key:'world',label:'国外',words:/童话|寓言|外国|国外|西方/u,tags:/童话|经典短篇|寓言/u},
].map(Object.freeze));
const STORY_ASK=/^(?:我|我们)?(?:还)?(?:想|要)?(?:再)?(?:听|讲|说|来|有没有|会不会讲|会讲)(?:讲|一?个|一?段|点|些)?(?<kind>[^，,。！!？?]{0,8}?)的?故事$/u;
/** 观众要听故事：{genre}（genre 是 STORY_GENRES 的一项，没说类型是 null；说了库里没有的类型 other:true）；不是就 null。 */
export function storyRequest(text){
  const raw=String(text??'').normalize('NFKC').trim().replace(/(?:\s*\[[^\]]{1,6}\])+$/u,'').replace(/(?:吧|呗|呀|啊|嘛|吗|么|好不好|可以吗|行吗|听听)?[\s，,。.！!？?~～…]*$/u,'');
  if(!raw||raw.length>20)return null;
  const found=STORY_ASK.exec(raw);if(!found)return null;
  const kind=found.groups.kind.replace(/^(?:一?个|一?段|点|些)/u,'');
  // 「讲讲你的故事」「说说我们的故事」问的是她自己 / 聊天，不是点故事。
  if(/你|我|他|她|它|自己|小时候|以前|过去|背后|真实|这个|那个/u.test(kind))return null;
  if(!kind)return {genre:null};
  const genre=STORY_GENRES.find(item=>item.words.test(kind));
  return genre?{genre}:{genre:null,other:true};
}
/** 早上五点到傍晚，故事稿里的「今晚」「这么晚」说成白天的话（复盘：05:12、07:20 还在说「今晚讲一个」）。 */
export function dayWording(text,hour){
  const h=Number(hour);if(!Number.isFinite(h)||h<5||h>=18)return text;
  return String(text).replace(/今晚/gu,'今天').replace(/这么晚/gu,'这个点').replace(/大半夜/gu,'这会儿');
}

export function isNightHour(hour,hours=NIGHT_STORY_HOURS){
  const h=Number(hour);if(!Number.isFinite(h))return false;
  return hours.from>hours.to?h>=hours.from||h<hours.to:h>=hours.from&&h<hours.to;
}

function validStory(story){
  if(story?.series!==undefined&&(typeof story.series!=='string'||!Number.isInteger(story.episode)))return false;
  return story&&typeof story.id==='string'&&typeof story.title==='string'&&Array.isArray(story.parts)&&story.parts.length>0&&story.parts.every(part=>typeof part==='string'&&part.trim()&&part.length<=240)&&(story.ask===undefined||typeof story.ask==='string'&&story.ask.length<=240);
}

export function createNightStories({library=[],now=()=>Date.now(),hour=()=>0,storage=null,pace=NIGHT_STORY_PACE,hours=NIGHT_STORY_HOURS,random=Math.random}={}){
  const stories=new Map(library.filter(validStory).map(story=>[story.id,story]));
  let told={},current=null,lastLineAt=-Infinity,storyEndAt=-Infinity,resumeSerial=0,requested=null;
  try{
    const saved=JSON.parse(storage?.getItem?.(NIGHT_STORY_KEY)||'null');
    if(saved&&typeof saved==='object'){
      if(saved.told&&typeof saved.told==='object')for(const [id,at] of Object.entries(saved.told))if(stories.has(id)&&Number.isFinite(at))told[id]=at;
      const c=saved.current;if(c&&stories.has(c.id)&&Number.isInteger(c.part)&&c.part>=0&&c.part<=stories.get(c.id).parts.length)current={id:c.id,part:c.part,resumed:true};
    }
  }catch{}
  const save=()=>{try{storage?.setItem?.(NIGHT_STORY_KEY,JSON.stringify({told,current:current?{id:current.id,part:current.part}:null}));}catch{}};
  // 连载（series + episode）按集讲：一部连载只有「下一集」能被挑中；全讲过一遍后从第一集重来。
  function nextEpisode(series){
    const eps=[...stories.values()].filter(story=>story.series===series).sort((a,b)=>a.episode-b.episode);
    const lastTold=eps.reduce((best,story)=>Number.isFinite(told[story.id])&&told[story.id]>(best?.at??-Infinity)?{episode:story.episode,at:told[story.id]}:best,null);
    return (lastTold&&eps.find(story=>story.episode>lastTold.episode))||eps[0];
  }
  function pick(t,night=true){
    const every=[...stories.values()].filter(story=>night||!DAY_SKIP_TAGS.test(story.tag||''));
    const lastSerialAt=Math.max(-Infinity,...every.filter(story=>story.series).map(story=>told[story.id]??-Infinity));
    if(t-lastSerialAt>=pace.serialEveryMs){
      // 轮到连载：挑最久没讲的那一部的下一集。
      const due=[...new Set(every.filter(story=>story.series).map(story=>story.series))].map(nextEpisode).filter(Boolean)
        .sort((a,b)=>Math.max(-Infinity,...every.filter(s=>s.series===a.series).map(s=>told[s.id]??-Infinity))-Math.max(-Infinity,...every.filter(s=>s.series===b.series).map(s=>told[s.id]??-Infinity)));
      if(due.length)return due[0];
    }
    const all=every.filter(story=>!story.series);if(!all.length)return null;
    const fresh=all.filter(story=>!(t-(told[story.id]??-Infinity)<pace.forgetMs));
    // 没讲过的里随便挑；都讲过就挑最久没讲的那几个里的一个。
    const pool=fresh.length?fresh:[...all].sort((a,b)=>(told[a.id]??0)-(told[b.id]??0)).slice(0,Math.max(1,Math.ceil(all.length/4)));
    return pool[Math.floor(random()*pool.length)%pool.length];
  }
  const show=()=>isNightHour(hour(),hours)?'深夜故事会':'故事会';
  const label=(story,part)=>`阿鲸 · ${show()} ·《${story.title}》${part+1}/${story.parts.length}`;
  return {
    /** 现在是不是故事会的时段。 */
    active(){return isNightHour(hour(),hours);},
    /** 正在讲的故事（没有就是 null）。 */
    snapshot(){const story=current&&stories.get(current.id);return {active:isNightHour(hour(),hours),current:story?{id:story.id,title:story.title,part:current.part,parts:story.parts.length}:null,told:Object.keys(told).length,library:stories.size};},
    /**
     * 下一句故事台词，或 null。busy：舞台被占（回信、唱歌、演出、来信在排队）；quietFor：多久没有观众来信；
     * sparse：房间人少（在线少于 3 人，拿不到在线数也算）——白天只有人少时才开新故事，夜里不看。
     * 返回的台词念完后要调用 spoken()，段间隔从念完算起。
     */
    next({busy=false,quietFor=Infinity,sparse=false}={}){
      if(busy||!stories.size)return null;
      const t=now();
      // 观众点的故事：不等安静、不看钟点、不歇场，正在讲的那个放下（它只是冷场填充）。点了 10 分钟还没开讲就作废。
      if(requested&&t-requested.at>10*60000)requested=null;
      if(requested&&t-lastLineAt>=pace.partGapMs){
        const story=stories.get(requested.id);requested=null;
        if(story){told[story.id]=t;current={id:story.id,part:1};lastLineAt=t;save();return {kind:'part',storyId:story.id,part:0,parts:story.parts.length,text:story.parts[0],who:label(story,0),requested:true};}
      }
      if(current){
        const story=stories.get(current.id);
        if(t-lastLineAt<pace.partGapMs||quietFor<(pace.midQuietMs??0))return null;
        if(current.part>=story.parts.length){
          // 故事讲完了，最后抛一个问题。
          const ask=story.ask;current=null;storyEndAt=t;lastLineAt=t;save();
          return ask?{kind:'ask',storyId:story.id,text:ask,who:`阿鲸 · ${show()} ·《${story.title}》`}:null;
        }
        const part=current.part,gap=t-lastLineAt;
        let text=story.parts[part];
        if(part>0&&(current.resumed||gap>=pace.resumeAfterMs&&Number.isFinite(lastLineAt)))text=RESUME_LINES[resumeSerial++%RESUME_LINES.length].replace('{t}',story.title)+text;
        current={id:story.id,part:part+1};lastLineAt=t;save();
        return {kind:'part',storyId:story.id,part,parts:story.parts.length,text,who:label(story,part)};
      }
      const night=isNightHour(hour(),hours);
      if(!night&&!sparse||t-storyEndAt<pace.breakMs||quietFor<pace.startQuietMs)return null;
      const story=pick(t,night);if(!story)return null;
      told[story.id]=t;current={id:story.id,part:1};lastLineAt=t;save();
      return {kind:'part',storyId:story.id,part:0,parts:story.parts.length,text:story.parts[0],who:label(story,0)};
    },
    /** 这一段没念完（观众来信、关注、送礼把它掐断，或排队时被丢掉）：退回这段，下次从这段开头讲，前面带一句「刚才讲到」。 */
    rewind(storyId,part){
      if(!current||current.id!==storyId||current.part!==part+1)return false;
      current={id:storyId,part,resumed:part>0};save();return true;
    },
    /**
     * 观众点故事（storyRequest 的 genre，null 是随便哪种）：挑一篇这类里最久没讲的（连载不挑，不从中间插进去），
     * 下一次 next() 就讲它。返回 {id,title,label}；库里没有就 null。
     */
    request(genre=null){
      const t=now(),pool=[...stories.values()].filter(story=>!story.series&&(!genre?.tags||genre.tags.test(story.tag||''))&&story.id!==current?.id);
      if(!pool.length)return null;
      const fresh=pool.filter(story=>!(t-(told[story.id]??-Infinity)<pace.forgetMs));
      const choices=fresh.length?fresh:[...pool].sort((a,b)=>(told[a.id]??0)-(told[b.id]??0)).slice(0,Math.max(1,Math.ceil(pool.length/3)));
      const story=choices[Math.floor(random()*choices.length)%choices.length];
      requested={id:story.id,at:t};
      return {id:story.id,title:story.title,label:genre?.label||null};
    },
    /** 有没有观众点了故事还没开讲。 */
    pending(){return Boolean(requested);},
    /** 上一句念完（或被丢掉）了：段间隔从这里算。 */
    spoken(){lastLineAt=now();},
  };
}

/**
 * 故事结尾的问题「……？等扣1，走扣2」做成一键回复（audience-greeter.js createWelcomeChoices 的格式）：
 * 观众回 1 / 2，她点名接一句。问句里读不出两个选项就返回 null（只念不接）。
 */
export function storyChoice(story){
  const ask=typeof story?.ask==='string'?story.ask:'';
  const found=/([^，。？！,.?!\s]{1,8})扣\s*1[，,、；;\s]*([^，。？！,.?!\s]{1,8})扣\s*2/u.exec(ask);
  if(!found)return null;
  const [one,two]=[found[1],found[2]].map(label=>label.replace(/^(?:选|是|要|会|就)/u,'')||label);
  const lines=label=>[`{name}选了「${label}」，本鲸记下了。`,`{name}站「${label}」这边，有想法。`,`「${label}」？{name}跟我想的一样。`];
  return Object.freeze({id:`story-${story.id}`,ask,periods:Object.freeze(['night','morning','day','evening']),options:Object.freeze([{label:one,lines:Object.freeze(lines(one))},{label:two,lines:Object.freeze(lines(two))}].map(Object.freeze))});
}

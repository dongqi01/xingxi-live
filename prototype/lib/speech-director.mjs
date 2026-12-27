// Trusted delivery instructions, never supplied by audience text or a model.
// This changes pacing only: no added jokes, laughter, breaths or voice cloning.
import {splitSpeechByLanguage, voiceLanguageCode} from '../public/speech-language.js';

export const DELIVERY_VERSION = 1;
// More stretches than this and the shortest joins its neighbour: each one is a request to the voice service.
const LANGUAGE_SEGMENTS = 6;
export const TALK_PROFILE = 'ajing-talk-v2';
// V32: a written 「哈哈」「嘿嘿」「噗」 is laughed, not read out syllable by syllable (live-room review 2026-11-08).
const BASE = '保留音色本来的音高，年轻成年、圆润、亲近。像小小深海工作室的嘴硬老板在聊天，不像客服或播音员；不夹嗓，不尖叫，不全句气声，不额外添加台词里没有的笑声或台词，也不甜不嗲；台词里写了「哈哈」「嘿嘿」「噗」「哼哼」这类声音时，就真的短短地轻笑一声、哼一声，别一个字一个字地念。整体要有起伏：一句话里有高有低，别用同一个调子平着念完。';
// 才艺短片里演一句台词（阿鲸）/ 搭档橘姐的戏：情绪要演满，各自不带聊天时的嘴硬老板基调。
const ACT = '保留音色本来的音高，年轻成年、圆润。这是在小剧场里演一句台词：情绪要饱满、演出来，像动画片配音，不像念稿，也不像客服或播音员；一句话里要有明显的高低快慢起伏；不尖叫、不破音，不额外添加台词里没有的笑声或字。';
const PARTNER = '成熟女声，像精明的老板娘在小剧场里演戏：情绪饱满、演出来，不像念稿；不尖叫、不额外添加台词里没有的笑声或字。';
const DIRECTIONS = Object.freeze({
  gentle: BASE+'主基调是傲娇加腹黑：表面顺着对方、把事办得漂亮，语气里却带着「我早知道你会这么说」的得意。先把调子压低一点说铺垫，说到关键处把重点词单独拔高半度再砸下来，句尾轻轻一挑就收，不上扬成撒娇长音，也不拖长尾字；拆穿对方小心思时语速突然加快、咬字更清楚，说完立刻停，不解释也不找补，留半拍让对方自己品。中间可以有一下很短的气口，但句与句之间干脆接上，不拖沓；被夸时直接嘴硬接话。音量不大，越平静越有压迫感。',
  lively: BASE+'占了上风时的得意和欠揍。快慢交替：铺陈压着调子说，包袱突然提速，关键数字和结论单独放慢加重，像故意说给对方听；句尾往上挑一下立刻收住，可以轻轻一声「啧」，但不喊、不笑场、不拖长音。句间留一百到二百毫秒。',
  serious: BASE+'认真、清楚、轻松，句子有重音和短停顿，关键结论稍慢。不要刻意卖萌，不给严肃问题配笑声或夸张笑腔。',
  whisper: BASE+'这是说完正事后压低嗓子的小声嘀咕，几乎贴着话筒说给自己听，不是讲给观众。音量压到最低、接近气声但字还要听得清；语速偏快、咬字放松，句尾往下掉、尾字化掉；开头先轻轻叹一口气，整句透着一股不服气和委屈。',
  shy: BASE+'被夸、被冷不丁关心时的害羞：开口就接，声音放轻放软、有点发虚，语速比平常慢一些；句尾不自觉软下来、轻轻上扬带一点撒娇，像没忍住露出来的；说完马上急急忙忙补一句嘴硬的话把场子找回来。不要拖长每个字，也不要一直气声耳语，可爱但不黏。',
  // V32: keeping a sad, sick, lonely or worn-out viewer company. Under gentle these lines were read
  // with 「越平静越有压迫感」 smugness (live-room review 2026-11-08), so warm drops the 嘴硬老板 too.
  warm: '保留音色本来的音高，年轻成年、圆润、亲近。不夹嗓，不尖叫，不全句气声，不额外添加笑声或台词，也不甜不嗲。这是在陪一个正难过、生病、孤单或累坏了的观众：像坐在他旁边小声陪他说话，放慢、放软、离话筒近一点；先说出他的处境时语气往下落、带一点心疼，陪他的那句放轻、句尾慢慢收住。不带得意、不嘴硬、不拆穿、不撒娇，也不像念安慰稿；句子之间留一点停顿，让人觉得她在认真听。',
  // V32 换腔挑战 (public/voice-bit.js): a voice a viewer asked for, played on purpose and said as a show. These
  // break BASE on purpose (夹嗓, 播音), so each stands alone; the lines are written in voice-bit.js, never the model's.
  anchor: '保留音色本来的音高，年轻成年。像电视新闻播音员一样字正腔圆、庄重平稳，每个字咬清楚，重音落在关键词上，语速适中，句尾稳稳下沉收住；越正经越好笑，但不要笑场，不额外添加台词。',
  boss: '保留音色本来的音高，年轻成年。像偶像剧里的霸道总裁：声音压低、放慢、笃定，每个字都很有分量，停顿拉长，句尾带一点不屑的轻哼；不喊、不额外添加台词。',
  cutesy: '年轻成年的声音。故意夹着嗓子撒娇卖萌：声音提亮变甜，句尾拖长上扬，带一点鼻音，可爱到有点做作，像是在故意表演夹子音给观众看；不尖叫、不额外添加台词。',
  hawker: '保留音色本来的音高，年轻成年。像直播间带货主播：语速飞快、热情高涨、音量提高，节奏一句比一句紧，倒数的数字一个一个砸下来；兴奋但不破音、不尖叫，不额外添加台词。',
  commentator: '保留音色本来的音高，年轻成年。像体育比赛解说：激动、语速快，音调随着动作一路升高，喊“漂亮”时到最高点，有现场感；不尖叫、不额外添加台词。',
  bedtime: '保留音色本来的音高，年轻成年。像在被窝边哄人睡觉讲故事：很轻、很慢、很软，气息多一点，句尾慢慢收没，省略号处停一停；不额外添加台词或笑声。',
  strict: '成熟严厉、不留情面的女房东催租语气：声音压稳偏冷、干脆利落，重音狠狠砸在「房租」「少装傻」「马上交租」等关键词上，像拿着算盘堵在门口当面敲桌催租，威严压迫感强、毫不客气，句尾果断下沉收住；绝不破音尖叫、不笑场、不卖萌、不额外添加台词。',
  // The fixed crisis line drops the "嘴硬老板" persona from BASE entirely.
  care:'保留音色本来的音高，年轻成年、圆润、亲近。不夹嗓，不尖叫，不全句气声，不额外添加笑声或台词。这是对一个正难受、说不想活的观众说的话：真诚、温柔、放慢，像蹲下来认真跟他说；不带任何玩笑、得意、嘴硬或撒娇。热线号码一个字一个字说清楚，最后一句轻轻说完。',
  // 2026-11-19 才艺短片配音（tools/stage-clips/dub.mjs）：小剧场里演一句台词，一句一种情绪。只由台词文件指定，模型选不到。
  teasing: ACT+'这句是在逗对方、催对方：带着坏笑明知故问，像抱着胳膊斜眼看人；开头轻快地起，问号那里往上一挑、拖半拍，带一点不耐烦的催促。',
  grumble: ACT+'这句是小声嘟囔着抱怨：替对方打抱不平又有点嫌弃，声音压低、往下沉，嘴里像含着不服气，语速略慢，句尾往下一撇，带一点鼻音的小怨气。',
  firm: ACT+'这句是一锤定音的命令，又凶又可爱：短促、干脆、斩钉截铁，字字有力、重音砸实，句尾果断收住不拖音，像叉腰跺一下脚宣布决定。',
  hopeful: ACT+'这句是一下子眼睛亮了：惊喜又将信将疑，声音提亮、语调明显往上扬，句尾高高挑起带点期待的颤，像突然凑上前去追问。',
  indignant: ACT+'这句是气鼓鼓地翻脸拍板：被耍了之后又气又坚决，音量明显放大、语速加快，咬字用力、重音狠狠砸下来，句尾干脆收住，像拍桌起身转头就走；可以凶，但不破音、不尖叫。',
  excited: ACT+'这句是兴奋地大声宣布、在耍宝：情绪高涨、声音明亮、音量放大，拟声词（嘟嘟、哇）要拖长要响亮、像小朋友玩游戏，后半句一路往上扬，得意又开心，不尖叫不破音。',
  pouty: ACT+'这句是被拆穿以后嘟着嘴委屈地辩解、撒娇耍赖：开头有点急，后面声音软下来、带点哭腔和鼻音，句尾拖长、往下撒娇地落，像跺脚又不服气。',
  sheepish: ACT+'这句是心虚地小声装傻：声音放轻放小、有点发虚，语速慢、眼神躲闪的感觉，省略号那里声音越说越小、慢慢拖没，像缩着脖子嘀咕。',
  sly: PARTNER+'这句是狡猾地设套：先慢悠悠反问、带一点意味深长的笑意，后半句故意放软放甜像在哄人，「奖励」两个字拖长加重，听起来不怀好意。',
  smug: PARTNER+'这句是得逞后的得意和揶揄：慢条斯理、居高临下，每个字都带着笑，「明天继续加班」一字一顿往下压，句尾带一声轻哼似的得意，像看着对方上当。',
});

export function planSpeechDelivery(plan) {
  if (!Object.hasOwn(DIRECTIONS,plan?.style) || typeof plan.spokenText!=='string' || !plan.spokenText.trim() || plan.spokenText.length>250) throw new RangeError('invalid speech delivery plan');
  if (!Number.isInteger(plan.rate) || plan.rate < -20 || plan.rate > 20) throw new RangeError('invalid delivery rate');
  const text=plan.spokenText, candidates=[];
  // 2026-11-18: a line with another language in it is voiced stretch by stretch, each with its language named
  // (lib/doubao-tts.mjs); the Chinese pacing below is for Chinese lines and stays exactly as it was.
  const runs=splitSpeechByLanguage(text);
  if(runs.some(run=>run.language)) {
    const parts=runs.map(run=>({...run}));
    while(parts.length>LANGUAGE_SEGMENTS) {
      let at=0;for(let i=1;i<parts.length;i++)if(parts[i].text.length<parts[at].text.length)at=i;
      const into=at===0?1:at===parts.length-1?at-1:parts[at-1].text.length<=parts[at+1].text.length?at-1:at+1,low=Math.min(at,into);
      parts.splice(low,2,{text:parts[low].text+parts[low+1].text,language:parts[into].language});
    }
    const rate=Math.max(-20,Math.min(20,plan.rate));
    const segments=parts.map((part,index)=>{
      const code=part.language?voiceLanguageCode(part.language):null;
      return {text:part.text,rate,pauseAfterMs:index===parts.length-1?0:/[。！？；….!?]["”」』）)]*\s*$/u.test(part.text)?240:120,role:'setup',...(code?{language:code}:{})};
    });
    return {version:DELIVERY_VERSION,style:plan.style,segments,context:DIRECTIONS[plan.style],provisional:true,voiceApproved:false};
  }
  const natural=plan.profile==='ajing-natural-v3';
  for(const match of text.matchAll(/……|[。！？；]/gu)) {
    const end=match.index+match[0].length;
    if(end<text.length && /[\p{L}\p{N}]/u.test(text.slice(end))) candidates.push({end,ellipsis:match[0]==='……'});
  }
  // Prefer a written comic beat over arbitrary sentence boundaries. At most
  // four calls, with short fragments kept together to avoid chopped delivery.
  const selected=[];
  for(const point of [...candidates.filter(p=>p.ellipsis),...candidates.filter(p=>!p.ellipsis)]) {
    const sorted=[0,...selected.map(p=>p.end),text.length].sort((a,b)=>a-b);
    const before=sorted.filter(p=>p<point.end).at(-1),after=sorted.find(p=>p>point.end);
    if(point.end-before<(natural?12:5) || after-point.end<(natural?8:4) || selected.length===(natural?2:3)) continue;
    selected.push(point);
  }
  selected.sort((a,b)=>a.end-b.end);
  const bounds=[...selected,{end:text.length,ellipsis:false}];let start=0;
  const base=plan.rate+(plan.style==='gentle'||plan.style==='shy'?(natural?6:4):0);
  const steady=['serious','strict','care','warm','anchor','boss','bedtime','cutesy'].includes(plan.style);
  const count=bounds.length;
  const segments=bounds.map((point,index)=>{
    const part=text.slice(start,point.end);start=point.end;
    const previous=selected[index-1];
    const counting=!steady && /让本鲸算算|加急|得加钱|钱呢/.test(part);
    const payoff=!steady && (previous?.ellipsis || (plan.style==='lively'&&index===count-1));
    // 多段时首句压慢、末句加快：保证任何长回复都有快慢对比，而不是一句匀速。
    const wobble=steady||natural||count<2?0:index===0?-3:index===count-1?3:0;
    const rate=Math.max(-20,Math.min(20,base+(counting?(natural?2:5):payoff?(natural?2:3):0)+wobble));
    const pauseAfterMs=index===count-1?0:point.ellipsis?(plan.style==='shy'||plan.style==='warm'?(natural?380:500):(natural?300:360)):plan.style==='lively'?220:plan.style==='warm'?420:natural?220:280;
    return {text:part,rate,pauseAfterMs,role:counting?'counting':payoff?'payoff':'setup'};
  });
  return {version:DELIVERY_VERSION,style:plan.style,segments,context:DIRECTIONS[plan.style],provisional:true,voiceApproved:false};
}

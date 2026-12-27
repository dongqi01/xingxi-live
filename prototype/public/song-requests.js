import {performanceRequestText,performanceRequestTitle} from './performance-command.js';
import {singingRequestOptions,isFullSongAsk,stripSingingWords} from './singing-style.js';
import {simplifyHan} from './han-simplify.js';

// Viewer identities stay in this module. UI snapshots contain display names only.
const ACTIVE=new Set(['resolving','generating','preparing','waiting-for-render','needs_selection','queued','starting','playing']);
const PROGRESS=new Set(['resolving','generating','preparing','waiting-for-render']);
// 2026-11-21 播主：「当前只能点一首歌，观众不能连续点两首歌……排队只能排一首没有意义」. A viewer may have up to
// SONG_REQUESTS_PER_VIEWER songs waiting at once (the director's own local: requests are not counted), the room up to
// SONG_QUEUE_LIMIT, and the queue takes turns by viewer (A1 B1 A2 B2 …): the next song is a ready one whose requester
// was served longest ago (never served first), so one viewer's three songs never play back to back while others wait.
// A song still being made keeps its turn; a ready song behind it is sung first. SONG_REQUEST_GAP_MS only stops a double send.
// 2026-11-21 早场播主定「聊天陪伴为主，唱歌降权」（问卷「少而短」）：每人只排 1 首、全场最多 5 首，两首开唱之间至少
// SONG_GAP_MS（约 8 分钟，中间她专心聊天）。导演台（local:）点的歌不占名额也不等间隔。
export const SONG_REQUESTS_PER_VIEWER=1,SONG_QUEUE_LIMIT=5,SONG_REQUEST_GAP_MS=8000,SONG_GAP_MS=8*60*1000;
const SOURCES={original:'原唱音源',licensed_cover:'授权翻唱音源','character-cover':'阿鲸角色声线翻唱',unknown:'音源类型待确认'};
let instanceSequence=0;
const copy=value=>JSON.parse(JSON.stringify(value));
const key=value=>String(value||'').normalize('NFKC').toLocaleLowerCase().replace(/[\s《》「」『』“”"']/gu,'');
const text=value=>typeof value==='string'?value.trim():'';
const limit=(value,fallback,min=1,max=10000)=>Number.isFinite(value)?Math.max(min,Math.min(max,Math.floor(value))):fallback;
// Nobody is at the director desk while the room is on air: one song that cannot be played is skipped and the queue goes
// on. Only this many in a row stop the automatic playing (a broken audio path would otherwise fail every song for ever).
// The pause reason is 'failure_streak', not 'playback_failed': live-studio.js's guardStage() turns the queue back on 2 s
// after a 'playback_failed' pause, which would loop here.
export const SONG_FAILURE_STREAK_LIMIT=3;
const audioKinds=new Set(['mix','vocal','instrumental','original']);
export function isSongAudioUrl(value,kind){return typeof value==='string'&&audioKinds.has(kind)&&new RegExp(`^/api/songs/audio/cover_[a-f0-9]{24}_${kind}$`).test(value);}
const mixDefaults=value=>Object.fromEntries(Object.entries({instrumental:.75,original:.85,ai:.15}).map(([name,fallback])=>[name,Number.isFinite(value?.[name])?Math.max(0,Math.min(1,value[name])):fallback]));

// V31: "你唱两句呗""给我们唱一首""来唱两句""随机点歌""随便唱一首" are the same ask; the whole message must still be the ask, so
// "你唱的歌真好听" stays chat.
const PICK_RANDOM=/^(?:随机|随便|随意)[\s，,]*(?:点(?:一?首(?:歌|曲目)?|个歌|歌)|唱(?:唱歌|(?:两|几|一|俩)(?:句|嗓子|段)|一?首(?:歌)?|个歌|歌)?|来(?:(?:两|几|一|俩)(?:句|嗓子|段)|一?首(?:歌)?|个歌))(?:好不好|可以吗|行吗|好吗|吗|吧|呗|呀|啊|嘛|呢|听听|来听听)?[？?！!~～。.]*$/u;
const PICK=/^(?:(?:随便|随意|随机|就|再|先|你|来|你来|给我们|给大家|为我们)*(?:唱(?:唱歌|(?:两|几|一|俩)(?:句|嗓子|段)|一?首(?:歌)?|个歌|一个|歌|点(?:什么|啥))|来(?:(?:两|几|一|俩)(?:句|嗓子)|一?首(?:歌)?))|(?:点|唱|来)一?首(?:随机|随便|任意)的?(?:歌|歌曲)?|(?:你|你来|快|先|再)?唱(?:吧|呗|啊|呀|嘛)(?:听听|来听听)?)[！!~～。.]*$/u;

/** Explicit commands only; ordinary questions about singing remain chat. */
export function parseSongRequest(input){
 if(typeof input!=='string'||/[\r\n\x00-\x1f]/u.test(input))return null;
 let raw=input.trim();if(!raw||raw.length>140||/https?:\/\//iu.test(raw))return null;
 // Douyin appends bracketed sticker codes like [看][玫瑰][泣不成声] when viewers tap quick-emojis after typing.
 raw=raw.replace(/(?:\s*\[(?:[\p{Script=Han}]{1,6}|666)\])+\s*$/u,'').trim();
 if(!raw)return null;
 raw=performanceRequestText(raw);
 // "想听你说故事" remains conversation; a named singing request is explicit.
 raw=raw.replace(/^(?:我)?(?:想|要)听你唱/u,'唱');
 if(/^(?:点歌|我想听|想听|我要听|要听)$/u.test(raw))return {command:raw,title:'',artist:'',query:'',requiresSelection:true};
 // "唱两句""随便唱一首""唱首歌吧""唱唱歌""随机点歌""你唱啊" name no song: she picks a ready one and sings a part of it,
 // like "跳个舞" (retention eval 2026-11-05: "唱两句" searched for a song called 《两句》).
 const opt=singingRequestOptions(raw),strippedPick=opt.style?stripSingingWords(raw):'';
 if(PICK_RANDOM.test(raw)||PICK.test(raw)||strippedPick&&(PICK_RANDOM.test(strippedPick)||PICK.test(strippedPick)))return {command:'唱',title:'',artist:'',query:'',requiresSelection:true,pick:true,excerpt:true,...(opt.style?{style:opt.style}:{})};
 // 2026-11-20 晚场复盘: a whole song keeps people (整首《茶汤》 +1 online, 整首《9420》 10 gifts), a 50-second part mostly does not.
 // 「随机点歌完整版」「随便唱一首整首的」: she picks a ready song and sings all of it (the quiet-room rescue sends this).
 const pickFull=isFullSongAsk(raw)?raw.replace(/[\s，,]*(?:的)?(?:完整版|整首(?:的)?|全曲)(?:吧|呗|呀|好吗|好不好)?[！!。~～]*$/u,'').trim():'';
 if(pickFull&&(PICK_RANDOM.test(pickFull)||PICK.test(pickFull)))return {command:'唱',title:'',artist:'',query:'',requiresSelection:true,pick:true,wantsFull:true,...(opt.style?{style:opt.style}:{})};
 // V27: "歌单 / 会唱什么" lists the ready songs instead of searching for one.
 if(/^(?:歌单|点歌单|可唱曲目|(?:你|阿鲸)?(?:都|现在)?(?:会|能)唱(?:哪些|什么)(?:歌)?(?:呀|啊|呢)?|有(?:哪些|什么)歌(?:可以)?(?:点|唱)?(?:呀|啊|呢)?)[？?！!。~～]*$/u.test(raw))return {command:'catalog',title:'',artist:'',query:'',catalog:true};
 // 2026-11-24 通宵场复盘：「能点歌吗？阿鲸」被当成点一首叫《吗？阿鲸》的歌，没人回。问能不能点歌，就报她会唱的歌。
 if(/^(?:(?:阿鲸|鲸鲸|大肥鱼|小肥鱼|主播)[，,\s]*)?(?:我|我们)?(?:(?:能|可以|能不能|可不可以|怎么|咋|在哪)(?:点歌|点首歌|点一首歌)(?:吗|么|嘛|不|呀|啊|呢)?|(?:点歌|点首歌|点一首歌)(?:吗|么|嘛|不|呢|呀|啊))[？?！!。~～\s]*(?:阿鲸|鲸鲸|大肥鱼|小肥鱼|主播)?[？?！!。~～\s]*$/u.test(raw))return {command:'catalog',title:'',artist:'',query:'',catalog:true};
 // V52: "你唱一个我走后" / "你唱一首晴天" -> strip leading "你" only before explicit measure-word song commands so "你唱歌跑调了" stays chat.
 raw=raw.replace(/^你(?:先|再|来|给我)?(?=唱(?:一首|首|一段|一?个)\S)/u,'');
 // V51: "唱歌无畏契约21" / "唱歌朋友的酒曼波版" / "唱歌吧 雨爱aj版" must strip "歌(吧)" instead of searching 《歌无畏契约21》,
 // while preserving "可以唱歌吗" (chat), "唱歌给我听" (pick:true), and disyllabic titles like "唱歌唱祖国".
 raw=raw.replace(/^唱歌(?:吧)?(?:\s+|[:：]\s*)(?!(?:给我听|给大家听|真|好|是|太|很|挺|不|没)(?:$|\S))(?=\S)/u,'唱 ')
   .replace(/^唱歌(?:吧(?=\S))?(?!(?:唱|剧|声|谣|颂|者|姬|舞|是|真|好(?:听|看|棒)?|太|很|挺|超|贼|不|没|会|能|的|怎么|如何|跑调|走调|难听|给我|给大家|[吗么吧呗呀啊嘛呢？?！!。.~～\s]|$))/u,'唱 ');
 const command=raw.match(/^(点歌|我想听|想听|我要听|要听|唱一首|唱首|来一首|来首|唱一段|来一段|唱)/u);
 let body=command?raw.slice(command[0].length).trim():raw;
 if(!command&&!/^.+\s+[-—–]\s+.+$/u.test(body))return null;
 // 2026-11-20 晚场: 「点歌，《快乐小跳蛙》」 was not taken as a song request because of the comma.
 if(command)body=performanceRequestTitle(body.replace(/^[:：，,、]\s*/u,''));
 // 2026-11-24 通宵场复盘：「我想听灵异故事」去找了一首叫《灵异故事》的歌。想听 / 要听……故事是要听故事（night-stories.js storyRequest）。
 if(command&&/^(?:我想听|想听|我要听|要听)$/u.test(command[1])&&!/[《》]/u.test(body)&&/故事(?:吧|呗|呀|啊|嘛|吗)?$/u.test(body))return null;
 // "唱个生日快乐" / "唱一个我走后" names 《生日快乐》 / 《我走后》, while preserving real titles like 《一个人生活》《一个像夏天一个像秋天》.
 if(command?.[1]==='唱')body=body.replace(/^一?个(?=\s*《)/u,'').replace(/^(?:个(?=\S)|一个(?!(?:人|像|深爱|傻瓜|吻|字|梦|月|星期|礼拜|季节|世界|地球|宇宙|身体|灵魂|眼神))(?=\S))/u,'').trim();
 let title,artist='',quoted=false;
 const artistTitle=command&&body.match(/^([^《》]+?)(?:演唱的|唱的|的)\s*《([^《》]+)》$/u);
 if(artistTitle){artist=artistTitle[1];title=artistTitle[2];quoted=true;}
 else if(body.startsWith('《')){
  const work=body.match(/^《([^《》]+)》(.*)$/u);if(!work)return null;
  title=work[1];quoted=true;
  if(work[2].trim()){
   const suffix=work[2].match(/^\s*(?:[-—–]\s*(.+)|[，,]\s*(.+?)(?:演唱的|唱的|的))$/u);
   const bareSuffix=!suffix&&command&&!/[《》？?！!。；;，,]/u.test(work[2])&&!/(?:多少|多久|会不会|能不能|好听|难听|跑调|怎么|如何|为什么|是什么|是啥)/u.test(work[2])?work[2].trim():'';
   if(!suffix&&(!bareSuffix||bareSuffix.length>20))return null;
   artist=suffix?(suffix[1]||suffix[2]):bareSuffix;
  }
 }else{
  if(/[《》]/u.test(body))return null;
  const sungBy=command&&body.match(/^(.+?)(?:演唱|唱)的\s*(.+)$/u),pair=body.match(/^(.+?)\s+[-—–]\s+(.+)$/u);
  if(sungBy){artist=sungBy[1];title=sungBy[2];if(/^(?:你|我|他|她|它|我们|你们|他们|她们|大家|阿鲸|大肥鱼)$/u.test(artist.trim()))return null;}
  else{title=pair?pair[1]:body;artist=pair?pair[2]:'';}
 }
 title=title.trim();artist=artist.trim();
 // Style and excerpt words ("晚安版""rap""唱一段") pick how she sings, not what.
 const options=singingRequestOptions(raw),wantsFull=!options.excerpt&&isFullSongAsk(raw);
 // 「唱一段 甜甜的」 has no style word in its title: only its closing 的 would go, and that 的 is part of the name.
 if(command&&!quoted&&(options.style||options.excerpt||wantsFull)){const cleaned=stripSingingWords(title);if(cleaned&&cleaned!==title.replace(/^的+|的+$/gu,''))title=cleaned;}
 // V39: 「可以唱歌吗」「能唱歌吗？」 ask whether she sings at all, so chat answers and says how to ask (first live
 // show 2026-11-10: the question was taken as a request). Without the question (「唱歌」「唱歌吧」) or with a
 // measure word (「可以唱首歌吗」) it is still a request for a song.
 if(command?.[1]==='唱'&&!quoted&&/^歌[吗么]?$/u.test(title)&&/(?:吗|么)[？?！!。.~～\s]*$|[？?][！!。.~～\s]*$/u.test(input.trim()))return null;
 if(command&&!quoted&&/^(?:歌给我|歌|一首歌)$/u.test(title))return command[1].startsWith('唱')?{command:command[1],title:'',artist:'',query:'',requiresSelection:true,pick:true,excerpt:true,...(options.style?{style:options.style}:{})}:null;
 if(command&&!quoted&&/^(?:随机(?:的|一首|首歌|歌曲|歌|曲目)?|随便(?:的|一首|首歌|歌曲|歌|曲目|来一首|唱一首)?|任意(?:的|一首|首歌|歌曲|歌)?)$/u.test(title))return {command:command[1],title:'',artist:'',query:'',requiresSelection:true,pick:true,excerpt:true,...(options.style?{style:options.style}:{})};
 if(command?.[1]==='点歌'&&!quoted&&!artist&&/^点歌$/u.test(title))return {command:'点歌',title:'',artist:'',query:'',requiresSelection:true};
 if(!title||title.length>80||artist.length>50||!command&&/[?？!！。；;]/u.test(title+artist))return null;
 if(/^(?:歌|歌曲|一首歌|音乐|随便|随便一首|什么歌|你会唱歌吗)$/u.test(title))return null;
 if(command&&!quoted&&/^(?:(?:听)?你(?:对|说|讲|聊|谈|分析|评价|解释|唱|跳|会|能|觉得|回答|怎么看|的(?:看法|想法|观点|意见|建议|评价|心里话|真心话))|得|歌(?:是|真|好|会|能|的|怎么|如何)|可以|好不好|能不能|怎么点歌|(?:讲个?)?(?:故事|笑话|八卦|心里话|真心话|实话|真话|道理|建议|意见|看法|解释))/u.test(title))return null;
 if(command&&!quoted&&/(?:对于?|关于).+(?:看法|想法|观点|评价|理解|意义|态度)/u.test(title))return null;
 if(command&&!quoted&&/^(?:怎么|如何)|(?:多少\s*(?:tokens?|钱|费用)|要(?:练|学|花)?多久|需要多久|能不能|会不会)/iu.test(title))return null;
 return {command:command?.[1]||'title-artist',title,artist,query:artist?`${title} - ${artist}`:title,...(options.style?{style:options.style}:{}),...(options.excerpt?{excerpt:true}:{}),...(wantsFull?{wantsFull:true}:{})};
}

const GENERIC_SONG_ASK=/^(?:歌|歌曲|唱歌|一首歌|首歌|个歌|两句|几句|一段|什么|哪些|啥|什么歌|哪些歌|啥歌|戏|京剧|黄梅戏|rap|说唱|高音|低音|美声|好听|跑调)$/iu;
const SONG_ASK_SING=/^(?:(?:阿鲸|鲸鲸|大肥鱼|小肥鱼|主播|你)[，,\s]*)*(?:现在|平时|到底)?(?:会(?:不会)?|能(?:不能)?|可(?:以|不可以))唱(?<excerpt>一段|两句|几句)?(?:一首|首|个)?\s*(?:《(?<quoted>[^《》]{1,60})》|(?<plain>[^？?！!。，,~～《》]{1,40}?))(?:这首歌)?(?:吗|么|嘛|不|呀|啊|呢|呗)?[？?！!。~～\s]*$/u;
const SONG_ASK_HAVE_QUOTED=/^(?:(?:阿鲸|鲸鲸|大肥鱼|小肥鱼|主播|你(?:们)?|(?:曲库|歌单|歌本)里?)[，,\s]*)*(?:有(?:没有)?|备了)\s*《(?<quoted>[^《》]{1,60})》\s*(?:这首歌)?(?:吗|么|嘛|不|呀|啊|呢|呗)?[？?！!。~～\s]*$/u;
const SONG_ASK_HAVE_SONG=/^(?:(?:阿鲸|鲸鲸|大肥鱼|小肥鱼|主播|你(?:们)?|(?:曲库|歌单|歌本)里?)[，,\s]*)*有(?:没有)?\s*(?<plain>[^？?！!。，,~～《》]{1,32}?)(?:这首歌)(?:吗|么|嘛|不|呀|啊|呢|呗)?[？?！!。~～\s]*$/u;
const SONG_ASK_CATALOG=/^(?:(?:阿鲸|鲸鲸|大肥鱼|小肥鱼|主播|你(?:们)?的?)?[，,\s]*)(?:曲库|歌单|歌本)里?有(?:没有)?\s*(?:《(?<quoted>[^《》]{1,60})》|(?<plain>[^？?！!。，,~～《》]{1,32}?))(?:这首歌)?(?:吗|么|嘛|不|呀|啊|呢|呗)?[？?！!。~～\s]*$/u;
/**
 * Natural availability questions about a specific song ("你会唱9420吗", "有《泡沫》吗", "歌单里有晴天吗").
 * Callers only auto-queue when the asked title is already `singReady` in the local catalog; otherwise chat answers.
 */
export function parseConversationalSongAsk(input){
 if(typeof input!=='string'||/[\r\n\x00-\x1f]/u.test(input))return null;
 const raw=input.trim();if(!raw||raw.length>80||/https?:\/\//iu.test(raw))return null;
 if(parseSongRequest(raw))return null;
 const m=SONG_ASK_SING.exec(raw)||SONG_ASK_HAVE_QUOTED.exec(raw)||SONG_ASK_HAVE_SONG.exec(raw)||SONG_ASK_CATALOG.exec(raw);
 if(!m?.groups)return null;
 const candidate=String(m.groups.quoted||m.groups.plain||'').trim().replace(/(?:吗|么|嘛|不|呀|啊|呢|呗)+$/u,'').trim();
 if(!candidate||candidate.length>60||GENERIC_SONG_ASK.test(candidate)||/(?:什么|哪些|啥|多少|怎么|为什么)/u.test(candidate))return null;
 const sungBy=candidate.match(/^(.+?)(?:演唱|唱)?的\s*(.+)$/u);
 const artist=sungBy&&!/^(?:你|我|他|她|它|我们|你们|阿鲸|大肥鱼|好听|伤感|欢快)$/u.test(sungBy[1].trim())?sungBy[1].trim():'';
 const title=(artist?sungBy[2]:candidate).trim();
 if(!title||GENERIC_SONG_ASK.test(title))return null;
 return {title,artist,query:artist?`${title} - ${artist}`:title,...(m.groups.excerpt?{excerpt:true}:{})};
}

// V39 (first live show 2026-11-10: 「点歌 9421」 for 《9420》 got no song). A title is compared without width,
// case, traditional characters, spaces, punctuation and 《》; 九四二零 is 9420, as in lib/song-library.mjs.
const HAN_DIGITS={'零':'0','〇':'0','一':'1','二':'2','两':'2','三':'3','四':'4','五':'5','六':'6','七':'7','八':'8','九':'9'};
// 2026-11-15: a viewer sent 「东行苦难山」 twice, just the name, and nothing happened. A short message that is only a
// song's name (4–12 letters or digits, stickers aside) is offered to the ready catalog; the caller sings it only
// when it names exactly one ready song, so ordinary chat stays chat.
// 2026-11-24 通宵场复盘：观众只发「小半」（她报给他的歌名），两个字认不出来，交给模型，模型说「收到，排到就唱」却没唱。
// 2–3 个字的歌名也拿去对已备好的歌，但只认一模一样的歌名（short:true，调用方不做近似匹配），
// 也不认这些平常聊天就会说的词（曲库里正好有同名歌）；加了书名号《》的照认。
const CHAT_WORD_TITLES=/^(?:爱你|喜欢你|表白|点歌|后来|少年|唯一|偏爱|遇见|甜甜的|演员|心爱|过火|预谋|逆光|破茧|茶汤|我走后|坏女孩|晚安|你好|早安|想你|再见|告白|陪你|等你|sad)$/iu;
export function parseBareSongTitle(input){
 if(typeof input!=='string'||/[\r\n\x00-\x1f]/u.test(input))return null;
 const raw=input.trim().replace(/(?:\s*\[(?:[\p{Script=Han}]{1,6}|666)\])+\s*$/u,'').trim().replace(/^《(.+)》$/u,'$1');
 const points=[...raw];
 if(points.length<4||points.length>12||!/^[\p{L}\p{N}]+$/u.test(raw))return null;
 return {title:raw,artist:'',query:raw,bare:true};
}
/** 2–3 个字的歌名（见上）：只给一模一样的已备好歌名用（short:true），平常聊天的词不算。 */
export function parseShortSongTitle(input){
 if(typeof input!=='string'||/[\r\n\x00-\x1f]/u.test(input))return null;
 const trimmed=input.trim().replace(/(?:\s*\[(?:[\p{Script=Han}]{1,6}|666)\])+\s*$/u,'').trim(),quoted=/^《.+》$/u.test(trimmed);
 const raw=trimmed.replace(/^《(.+)》$/u,'$1'),points=[...raw];
 if(points.length<2||points.length>3||!/^[\p{L}\p{N}]+$/u.test(raw)||!quoted&&CHAT_WORD_TITLES.test(raw))return null;
 return {title:raw,artist:'',query:raw,bare:true,short:true};
}
export function songTitleKey(value){
 return simplifyHan(String(value??'').normalize('NFKC').toLowerCase()).replace(/[零〇一二两三四五六七八九]{2,}/gu,word=>[...word].map(c=>HAN_DIGITS[c]).join('')).replace(/[^\p{L}\p{N}]/gu,'');
}
// 2026-11-15: 「东行苦难山」 for 《东南苦行山》 (a homophone and a swapped character) found nothing. A title of five or
// more characters may be two characters away when it uses the same letters but one, in another order, and exactly one
// ready song is that near.
function editDistance(a,b,cap=3){
 let prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const row=[i];let best=i;for(let j=1;j<=b.length;j++){row[j]=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));best=Math.min(best,row[j]);}if(best>cap)return cap+1;prev=row;}
 return prev[b.length];
}
// The same letters in another order, with at most one of them different (红色高根靴 is two letters off 红色高跟鞋: no).
function sameLettersButOne(a,b){
 const count=new Map();for(const ch of a)count.set(ch,(count.get(ch)||0)+1);
 let missing=0;for(const ch of b){const n=count.get(ch)||0;if(n)count.set(ch,n-1);else missing++;}
 return missing<=1;
}
// One character changed, missing or extra. Two characters swapped count as two.
function oneEditApart(a,b){
 if(a.length>b.length)[a,b]=[b,a];
 if(b.length-a.length>1)return false;
 let i=0;while(i<a.length&&a[i]===b[i])i++;
 for(let j=a.length===b.length?i+1:i,k=i+1;k<b.length;j++,k++)if(a[j]!==b[k])return false;
 return true;
}
/**
 * The ready song a viewer means. tracks is the GET /api/songs list ({title,artist,aliases,singReady}).
 * {kind:'exact',title,query}: the words are a ready song's title, alias or artist with title.
 * {kind:'near',title,query}: one character or digit away from exactly one ready song; both the typed words and
 *   the song's name are at least three characters, so 《夜色》 is never taken for 《夜曲》.
 * {kind:'none'}: anything else: two ready songs equally near, a name further away, or a song the library holds
 *   but cannot sing yet (the server decides about that one). title is the library's own spelling; query is what
 *   to send to /api/songs/resolve so that it finds this song.
 */
export function matchReadySong(request,tracks){
 const none={kind:'none'},wanted=songTitleKey(request?.query||request?.title);
 if(!wanted||!Array.isArray(tracks))return none;
 const rows=[];
 for(const track of tracks){
  const title=text(track?.title);if(!title)continue;
  const names=[title,...(Array.isArray(track.aliases)?track.aliases.filter(alias=>typeof alias==='string'):[])];
  rows.push({title,artist:text(track.artist),titleKey:songTitleKey(title),ready:track.singReady===true,names:new Map(names.map(name=>[songTitleKey(name),name]))});
 }
 // An alias that songs with different titles share (every downloaded source is also called "source") names none of them.
 const owners=new Map();
 for(const row of rows)for(const name of row.names.keys()){if(!owners.has(name))owners.set(name,new Set());owners.get(name).add(row.titleKey);}
 for(const row of rows){
  for(const name of [...row.names.keys()])if(!name||name!==row.titleKey&&owners.get(name).size>1)row.names.delete(name);
  row.full=new Set(row.artist?[...row.names.values()].flatMap(name=>[row.artist+name,name+row.artist,row.artist+'的'+name]).map(songTitleKey):[]);
 }
 const answer=(kind,hits)=>{
  if(new Set(hits.map(row=>row.titleKey)).size!==1)return none;
  // Two versions under one title: the artist tells the server which one; without it the server lists both.
  const row=hits[0],shared=rows.filter(other=>other.titleKey===row.titleKey).length>1;
  return {kind,title:row.title,query:hits.length===1&&shared&&row.artist?`${row.title} - ${row.artist}`:row.title};
 };
 const exact=rows.filter(row=>row.names.has(wanted)||row.full.has(wanted));
 if(exact.length){const ready=exact.filter(row=>row.ready);return ready.length?answer('exact',ready):none;}
 const typed=[...wanted];if(typed.length<3)return none;
 // 2026-11-20 晚场: 「点歌小跳蛙」 played 《跳跳蛙》 twice and the viewer left in tears. In a short name (four characters
 // or fewer) a different first character is another song, not a typo (七里乡 → 七里香 still works).
 const near=rows.filter(row=>row.ready&&[...row.names.keys()].some(name=>{const points=[...name];return points.length>=3&&oneEditApart(typed,points)&&(Math.min(points.length,typed.length)>4||points[0]===typed[0]);}));
 if(near.length)return answer('near',near);
 if(typed.length>=5){
  const far=rows.filter(row=>row.ready&&[...row.names.keys()].some(name=>{const points=[...name];return points.length>=5&&points.length===typed.length&&sameLettersButOne(typed,points)&&editDistance(typed,points)<=2;}));
  if(far.length)return answer('near',far);
 }
 // Viewer asked for a version prefix ("KPL版的百战成诗", "DJ版青花瓷") or suffix ("雨爱dj版", "稻香remix版"): offer the ready base song as a guess.
 const strippedPrefix=wanted.replace(/^[a-z0-9\u4e00-\u9fff]{1,8}版(?:的|本)?/u,'');
 const strippedSuffix=wanted.replace(/(?:(?:dj|aj|bgm|kpl|remix|live|伴奏|纯享|慢摇|加快|加速|降调|升调|女声|男声|烟嗓|吉他|钢琴|抒情|摇滚|说唱|电音)版(?:的|本)?|(?:dj|remix|live))$/u,'');
 for(const stripped of [strippedPrefix,strippedSuffix]){
  if(stripped!==wanted&&stripped.length>=2){
   const base=rows.filter(row=>row.ready&&(row.names.has(stripped)||row.full.has(stripped)));
   if(base.length)return answer('near',base);
  }
 }
 return none;
}

function normalizeSong(value){
 if(!value||typeof value!=='object')return null;
 const id=String(value.id??value.songId??'').trim(),title=text(value.title)||text(value.name);
 if(!id||id.length>200||!title)return null;
 const rawArtist=value.artist??value.singer??'';
 const artist=Array.isArray(rawArtist)?rawArtist.map(v=>typeof v==='string'?v:v?.name||'').filter(Boolean).join(' / '):String(rawArtist);
 const sourceType=Object.hasOwn(SOURCES,value.sourceType)?value.sourceType:'unknown';
 const song={id,songId:id,title,artist,sourceType,sourceLabel:text(value.sourceLabel)||SOURCES[sourceType]};
 for(const name of ['duration','bpm','beatOffset','tempoConfidence','sourceMedianF0Hz'])if(Number.isFinite(value[name]))song[name]=value[name];
 for(const name of ['provisional','available','playable','singReady'])if(typeof value[name]==='boolean')song[name]=value[name];
 for(const name of ['kind','tempoSource'])if(typeof value[name]==='string')song[name]=value[name].slice(0,120);
 // Resolve responses are data, never arbitrary media locations or HTML settings.
 if(sourceType==='character-cover'){
  const fields={audioUrl:'mix',vocalUrl:'vocal',instrumentalUrl:'instrumental',originalVocalUrl:'original'};
  for(const [name,kind]of Object.entries(fields))if(value[name]!==undefined){if(!isSongAudioUrl(value[name],kind))return null;song[name]=value[name];}
  if(value.mixMode==='ktv'){
   if(!song.instrumentalUrl||!song.originalVocalUrl||!song.vocalUrl)return null;
   const versions=[song.instrumentalUrl,song.originalVocalUrl,song.vocalUrl].map(url=>url.replace(/_(instrumental|original|vocal)$/,''));
   if(new Set(versions).size!==1)return null;
   song.mixMode='ktv';song.mixDefaults=mixDefaults(value.mixDefaults);song.sourceLabel='KTV合唱';
   // Sung in Ajing's trained voice and her own key: the original singer is never laid under it.
   if(value.leadOnly===true){song.leadOnly=true;song.sourceLabel='阿鲸专属唱声';}
  }else if(!song.audioUrl||!song.vocalUrl)return null;
  // A song made as an excerpt (lib/song-excerpt.mjs) says which stretch of the original it is.
  if(value.excerpt&&typeof value.excerpt==='object'&&Number.isFinite(value.excerpt.start)&&Number.isFinite(value.excerpt.duration)&&value.excerpt.start>=0&&value.excerpt.duration>0)song.excerpt={start:value.excerpt.start,duration:value.excerpt.duration};
  // Loudness trim measured on the server (lib/song-loudness.mjs), bounded here too.
  if(Number.isFinite(value.gainDb))song.gainDb=Math.max(-12,Math.min(12,value.gainDb));
 }
 return song;
}

/**
 * resolveSong(query,{signal,requestId,selectedSong,onProgress}) returns:
 * {status:'found',song}, {status:'candidates',candidates}, or
 * {status:'unavailable',reason}. A deferred render may return a progress status.
 * Only a finished character-cover is playable by default; a matching original
 * is a reference, never silently substituted for the character's singing voice.
 */
export function createSongRequestQueue({
 resolveSong,onChange,onReady,onError,now=Date.now,enabled=false,autoPlay=false,
 maxQueue=SONG_QUEUE_LIMIT,maxHistory=100,maxRequestersPerSong=50,cooldownMs=SONG_REQUEST_GAP_MS,maxPerViewer=SONG_REQUESTS_PER_VIEWER,
 maxSeenMessages=2000,messageTtlMs=1800000,resolveTimeoutMs=300000,songGapMs=0,later=(fn,ms)=>setTimeout(fn,ms),
 playableSourceTypes=['character-cover'],
}={}){
 if(typeof resolveSong!=='function')throw new TypeError('resolveSong is required');
 maxQueue=limit(maxQueue,SONG_QUEUE_LIMIT);maxHistory=limit(maxHistory,100,maxQueue);maxPerViewer=limit(maxPerViewer,SONG_REQUESTS_PER_VIEWER);
 maxRequestersPerSong=limit(maxRequestersPerSong,50);maxSeenMessages=limit(maxSeenMessages,2000);
 cooldownMs=limit(cooldownMs,SONG_REQUEST_GAP_MS,0,86400000);messageTtlMs=limit(messageTtlMs,1800000,1,86400000);
 resolveTimeoutMs=limit(resolveTimeoutMs,300000,1,3600000);songGapMs=limit(songGapMs,0,0,86400000); // the live room passes SONG_GAP_MS (audience-performance.js)
 // When the last song started (any song): a viewer's song waits until songGapMs after it.
 let lastStartAt=null,gapTimer=null;
 const gapLeft=()=>lastStartAt===null?0:Math.max(0,songGapMs-(timestamp()-lastStartAt));
 const allowedSources=new Set(playableSourceTypes),entries=[],seen=new Map(),lastAccepted=new Map(),jobs=new Map(),listeners=new Set();
 // V39: viewers whose last request found no song. Told 「这首还不会，会唱的有…」, such a viewer may ask for a song
 // that is ready without waiting out the cooldown (handleMessage afterMiss); a second search still waits.
 const missed=new Set();
 const setMissed=(entry,value)=>{for(const requester of entry.requesters){missed.delete(requester.viewerKey);if(value)missed.add(requester.viewerKey);}while(missed.size>maxSeenMessages)missed.delete(missed.values().next().value);};
 if(typeof onChange==='function')listeners.add(onChange);
 const instance=++instanceSequence;let sequence=0,playSequence=0,isEnabled=!!enabled,autoplay=!!enabled&&!!autoPlay,pauseReason='',disposed=false,notifyPending=false,lastReadyId=null,failureStreak=0;
 const timestamp=()=>Number(now());
 const active=()=>entries.find(e=>e.status==='starting'||e.status==='playing');
 // Turn order: whose requester was served longest ago goes first (never served = first), then who asked first.
 const served=new Map();let serveTick=0;
 function turnOrder(list){
  const last=new Map(served),left=[...list],order=[];let tick=serveTick;
  while(left.length){
   let best=0;for(let i=1;i<left.length;i++){const a=left[i],b=left[best],ta=last.get(a.viewerKey)??0,tb=last.get(b.viewerKey)??0;if(ta<tb||ta===tb&&a.sequence<b.sequence)best=i;}
   const [pick]=left.splice(best,1);order.push(pick);last.set(pick.viewerKey,++tick);
  }
  return order;
 }
 const next=()=>turnOrder(entries.filter(e=>e.status==='queued'))[0];
 const entryFor=id=>entries.find(e=>e.requestId===id);
 const held=(viewer,except)=>entries.filter(e=>e!==except&&ACTIVE.has(e.status)&&e.requesters.some(r=>r.viewerKey===viewer));
 const unlimited=viewer=>/^local:/u.test(String(viewer));
 const overLimit=(viewer,except)=>!unlimited(viewer)&&held(viewer,except).length>=maxPerViewer;
 const safeCall=(fn,...args)=>{try{const result=fn?.(...args);if(result?.catch)result.catch(error=>onError?.(error));}catch(error){onError?.(error);}};
 function snapshotEntry(entry,includePrivate=false){
  const result=copy(entry);delete result.sequence;
  if(!includePrivate){delete result.viewerKey;delete result.playbackToken;for(const requester of result.requesters)delete requester.viewerKey;}
  result.requesterCount=result.requesters.length;return result;
 }
 function getState({includePrivate=false}={}){
  // position: this song's place among the songs still waiting (1 = next), in the turn order above.
  const waiting=turnOrder(entries.filter(e=>ACTIVE.has(e.status)&&!['starting','playing','needs_selection'].includes(e.status))),place=new Map(waiting.map((e,i)=>[e,i+1]));
  return {enabled:isEnabled,autoPlay:autoplay,pauseReason,failureStreak,failureLimit:SONG_FAILURE_STREAK_LIMIT,activeRequestId:active()?.requestId||null,
   perViewerLimit:maxPerViewer,queueLimit:maxQueue,songGapMs,nextSongInMs:gapLeft(),order:waiting.map(e=>e.requestId),
   requests:entries.map(e=>{const row=snapshotEntry(e,includePrivate);if(place.has(e))row.position=place.get(e);return row;}),
   pendingCount:entries.filter(e=>ACTIVE.has(e.status)).length,missingCount:entries.filter(e=>e.status==='unavailable').length};
 }
 function notifyReady(){
  if(disposed||notifyPending)return;notifyPending=true;
  queueMicrotask(()=>{
   notifyPending=false;if(disposed)return;
   const candidate=isEnabled&&autoplay&&!active()?next():null;
   if(!candidate){lastReadyId=null;return;}
   const wait=unlimited(candidate.viewerKey)?0:gapLeft();
   if(wait>0){lastReadyId=null;if(!gapTimer){gapTimer=later(()=>{gapTimer=null;notifyReady();},wait+50);gapTimer?.unref?.();}return;}
   if(candidate.requestId===lastReadyId)return;lastReadyId=candidate.requestId;
   safeCall(onReady,snapshotEntry(candidate),getState());
  });
 }
 function emit(){
  while(entries.length>maxHistory){const index=entries.findIndex(e=>!ACTIVE.has(e.status));if(index<0)break;entries.splice(index,1);}
  const state=getState();for(const listener of listeners)safeCall(listener,state);notifyReady();
 }
 function pause(reason){autoplay=false;pauseReason=reason||'host';lastReadyId=null;}
 function acceptViewer(viewer,time){lastAccepted.delete(viewer);lastAccepted.set(viewer,time);while(lastAccepted.size>maxSeenMessages)lastAccepted.delete(lastAccepted.keys().next().value);}
 function result(entry,extra={}){return {handled:true,accepted:true,requestId:entry.requestId,status:entry.status,songId:entry.songId,...extra};}
 function refuse(reason,extra={}){return {handled:true,accepted:false,reason,...extra};}
 function mergeInto(destination,source){
  for(const requester of source.requesters)if(!destination.requesters.some(r=>r.viewerKey===requester.viewerKey))destination.requesters.push(requester);
  source.status='merged';source.mergedInto=destination.requestId;source.completedAt=timestamp();
  return destination;
 }
 function applyFound(entry,song){
  entry.song=copy(song);entry.songId=song.id;
  if(song.available===false||song.playable===false||!allowedSources.has(song.sourceType)){
   entry.status='unavailable';entry.reason=!allowedSources.has(song.sourceType)?'character_cover_required':'audio_unavailable';return entry;
  }
  entry.status='queued';delete entry.reason;
  const duplicate=entries.find(e=>e!==entry&&e.songId===song.id&&ACTIVE.has(e.status));
  if(!duplicate)return entry;
  const destination=['starting','playing'].includes(duplicate.status)||duplicate.sequence<entry.sequence?duplicate:entry;
  const source=destination===entry?duplicate:entry;
  if(destination.requesters.length+source.requesters.length>maxRequestersPerSong){entry.status='unavailable';entry.reason='song_supporter_limit';return entry;}
  if(destination.status!=='starting'&&destination.status!=='playing'){destination.song=copy(song);destination.songId=song.id;destination.status='queued';}
  return mergeInto(destination,source);
 }
 async function resolveEntry(entry,selectedSong){
  const job={controller:new AbortController()};jobs.set(entry.requestId,job);
  entry.status='resolving';entry.songId=null;entry.attempts=(entry.attempts||0)+1;delete entry.reason;
  const current=()=>!disposed&&jobs.get(entry.requestId)===job&&PROGRESS.has(entry.status);
  const progress=(status,details={})=>{
   if(!current()||!PROGRESS.has(status))return false;
   entry.status=status;entry.progressMessage=text(typeof details==='string'?details:details.message).slice(0,240);emit();return true;
  };
  emit();let timer,abortListener,canonical=entry;
  try{
   const cancelled=new Promise((_,reject)=>{
    abortListener=()=>reject(Object.assign(new Error('Song lookup cancelled'),{name:'AbortError'}));
    if(job.controller.signal.aborted)abortListener();else job.controller.signal.addEventListener('abort',abortListener,{once:true});
    timer=setTimeout(()=>{job.timedOut=true;job.controller.abort();},resolveTimeoutMs);timer.unref?.();
   });
   const resolution=await Promise.race([Promise.resolve().then(()=>{
    if(job.controller.signal.aborted)throw Object.assign(new Error('Song lookup cancelled'),{name:'AbortError'});
    return resolveSong(entry.query,{signal:job.controller.signal,requestId:entry.requestId,viewerKey:entry.viewerKey,displayName:entry.displayName,selectedSong:selectedSong?copy(selectedSong):undefined,wantsFull:entry.wantsFull===true,onProgress:progress});
   }),cancelled]);
   if(!current())return refuse('cancelled',{requestId:entry.requestId});
   if(resolution?.status==='found'){
    const song=normalizeSong(resolution.song);
    if(song)canonical=applyFound(entry,song);else{entry.status='unavailable';entry.reason='invalid_song';}
   }else if(resolution?.status==='candidates'){
    const candidates=(Array.isArray(resolution.candidates)?resolution.candidates:[]).map(normalizeSong).filter(Boolean);
    entry.candidates=[...new Map(candidates.map(s=>[s.id,s])).values()].slice(0,12);
    entry.status=entry.candidates.length?'needs_selection':'unavailable';if(!entry.candidates.length)entry.reason='not_found';
   }else if(PROGRESS.has(resolution?.status)){
    entry.status=resolution.status;entry.progressMessage=text(resolution.message).slice(0,240);
   }else{
    entry.status='unavailable';entry.reason=text(resolution?.reason)||'not_found';
   }
  }catch(error){
   if(!current())return refuse('cancelled',{requestId:entry.requestId});
   entry.status='unavailable';entry.reason=job.timedOut?'lookup_timeout':'lookup_failed';
  }finally{
   clearTimeout(timer);job.controller.signal.removeEventListener('abort',abortListener);
   if(jobs.get(entry.requestId)===job)jobs.delete(entry.requestId);
  }
  if(!PROGRESS.has(entry.status))delete entry.progressMessage;
  if(entry.status==='unavailable')setMissed(entry,true);else if(!PROGRESS.has(entry.status)&&entry.status!=='needs_selection')setMissed(entry,false);
  emit();return result(canonical,{merged:canonical!==entry});
 }
 function checkRetry(entry){
  if(!entry)return 'not_found';if(disposed||!isEnabled)return 'disabled';if(jobs.has(entry.requestId))return 'busy';
  if(!['unavailable','failed','stopped',...PROGRESS].includes(entry.status))return 'invalid_status';
  if(entry.requesters.some(r=>overLimit(r.viewerKey,entry)))return 'viewer_queue_full';
  if(!ACTIVE.has(entry.status)&&entries.filter(e=>ACTIVE.has(e.status)).length>=maxQueue)return 'queue_full';
  return null;
 }
 function validPlayback(id,token,playingOnly=false){
  const entry=entryFor(id);return entry&&token&&entry.playbackToken===token&&(entry.status==='playing'||!playingOnly&&entry.status==='starting')?entry:null;
 }
 const api={
  getState,
  subscribe(listener){if(typeof listener!=='function')throw new TypeError('listener must be a function');listeners.add(listener);safeCall(listener,getState());return()=>listeners.delete(listener);},
  setEnabled(value){if(disposed)return false;isEnabled=!!value;if(!isEnabled)pause('disabled');emit();return true;},
  setAutoPlay(value){if(disposed||value&&!isEnabled)return false;autoplay=!!value;pauseReason=autoplay?'':'host';if(autoplay)failureStreak=0;lastReadyId=null;emit();return true;},
  pauseAutoplay(reason='host'){if(disposed)return false;pause(reason);emit();return true;},
  // request: what the caller already worked out from the message (a song she picked herself, or the ready song a
  // misspelt title means), in the shape parseSongRequest returns; guessed marks a title that is not the viewer's own words.
  async handleMessage(message={},{manual=false,request=null,afterMiss=false}={}){
   const given=request&&typeof request==='object'&&typeof request.query==='string'&&request.query.trim()&&request.query.length<=140&&typeof request.title==='string';
   const parsed=given?{...request,artist:text(request.artist)}:parseSongRequest(message.text);if(!parsed)return {handled:false,accepted:false,reason:'not_command'};
   if(parsed.requiresSelection)return refuse('song_required');
   if(parsed.catalog)return refuse('catalog');
   if(disposed||!isEnabled)return refuse('disabled');
   const messageId=text(message.messageId),viewerKey=text(message.viewerKey),displayName=(text(message.displayName)||'观众').slice(0,60);
   if(!messageId||!viewerKey||messageId.length>200||viewerKey.length>200)return refuse('invalid_message');
   const time=timestamp();for(const [id,at]of seen)if(time-at>=messageTtlMs)seen.delete(id);
   for(const [viewer,at]of lastAccepted)if(time-at>=cooldownMs)lastAccepted.delete(viewer);
   if(seen.has(messageId))return refuse('duplicate_message');seen.set(messageId,time);
   while(seen.size>maxSeenMessages)seen.delete(seen.keys().next().value);
   if(!manual&&overLimit(viewerKey)){const mine=held(viewerKey);return refuse('viewer_queue_full',{requestId:mine[0]?.requestId,held:mine.length,limit:maxPerViewer});}
   const acceptedAt=lastAccepted.get(viewerKey);if(!manual&&!(afterMiss&&missed.has(viewerKey))&&acceptedAt!==undefined&&time-acceptedAt<cooldownMs)return refuse('cooldown',{retryAfterMs:cooldownMs-(time-acceptedAt)});
   const duplicate=entries.find(e=>ACTIVE.has(e.status)&&key(e.query)===key(parsed.query));
   if(duplicate){
    if(duplicate.requesters.some(r=>r.viewerKey===viewerKey))return result(duplicate,{merged:true,already:true});
    if(duplicate.requesters.length>=maxRequestersPerSong)return refuse('song_supporter_limit');
    duplicate.requesters.push({viewerKey,displayName,timestamp:time});acceptViewer(viewerKey,time);emit();return result(duplicate,{merged:true});
   }
   if(entries.filter(e=>ACTIVE.has(e.status)).length>=maxQueue)return refuse('queue_full');
   const entry={requestId:`song-${instance}-${++sequence}`,sequence,viewerKey,displayName,query:parsed.query,title:parsed.title,artist:parsed.artist,...(parsed.style?{style:parsed.style}:{}),...(parsed.excerpt?{excerpt:true}:{}),...(parsed.wantsFull?{wantsFull:true}:{}),...(parsed.guessed===true?{guessed:true}:{}),songId:null,status:'resolving',timestamp:time,requesters:[{viewerKey,displayName,timestamp:time}]};
   entries.push(entry);acceptViewer(viewerKey,time);return resolveEntry(entry);
  },
  async chooseSong(requestId,songId){
   const entry=entryFor(requestId);if(disposed||!isEnabled)return refuse('disabled');
   if(entry?.status!=='needs_selection')return refuse('invalid_status');
   const song=entry.candidates.find(s=>s.id===String(songId));if(!song)return refuse('invalid_candidate');
   entry.selectedSong=copy(song);return resolveEntry(entry,song);
  },
  async retry(requestId){const entry=entryFor(requestId),reason=checkRetry(entry);return reason?refuse(reason):resolveEntry(entry,entry.selectedSong);},
  startNext({manual=false}={}){
   if(disposed||!isEnabled||!manual&&!autoplay||active())return null;
   const entry=next();if(!entry)return null;
   if(!manual&&!unlimited(entry.viewerKey)&&gapLeft()>0){notifyReady();return null;}
   entry.status='starting';entry.playbackToken=`play-${instance}-${++playSequence}`;entry.startedAt=timestamp();
   served.delete(entry.viewerKey);served.set(entry.viewerKey,++serveTick);while(served.size>maxSeenMessages)served.delete(served.keys().next().value);emit();
   return {requestId:entry.requestId,playbackToken:entry.playbackToken,song:copy(entry.song),displayName:entry.displayName,title:entry.title,...(unlimited(entry.viewerKey)?{director:true}:{}),...(entry.guessed?{guessed:true}:{}),...(entry.style?{style:entry.style}:{}),...(entry.excerpt?{excerpt:true}:{}),...(entry.wantsFull?{wantsFull:true}:{})};
  },
  markPlaying(requestId,token){const entry=validPlayback(requestId,token);if(!entry||disposed)return false;failureStreak=0;if(entry.status==='playing')return true;entry.status='playing';if(!unlimited(entry.viewerKey))lastStartAt=timestamp();/* the gap counts from a song that really played */emit();return true;},
  finish(requestId,token){const entry=validPlayback(requestId,token,true);if(!entry||disposed)return false;entry.status='finished';entry.completedAt=timestamp();delete entry.playbackToken;emit();return true;},
  fail(requestId,token,reason='playback_failed'){const entry=validPlayback(requestId,token);if(!entry||disposed)return false;entry.status='failed';entry.reason=text(reason)||'playback_failed';entry.completedAt=timestamp();delete entry.playbackToken;if(++failureStreak>=SONG_FAILURE_STREAK_LIMIT)pause('failure_streak');emit();return true;},
  stop(requestId,token){const entry=validPlayback(requestId,token);if(!entry||disposed)return false;entry.status='stopped';entry.completedAt=timestamp();delete entry.playbackToken;pause('stopped');emit();return true;},
  skip(requestId,{advance=true}={}){
   const entry=entryFor(requestId);if(disposed||!entry||!ACTIVE.has(entry.status))return false;
   entry.status='skipped';entry.completedAt=timestamp();delete entry.playbackToken;jobs.get(requestId)?.controller.abort();if(!advance)pause('skipped');emit();return true;
  },
  remove(requestId){
   const entry=entryFor(requestId);if(disposed||!entry||entry.status==='removed'||entry.status==='merged')return false;
   if(entry.status==='starting'||entry.status==='playing')pause('removed');
   if(entry.status==='needs_selection')setMissed(entry,true);
   entry.status='removed';entry.completedAt=timestamp();delete entry.playbackToken;jobs.get(requestId)?.controller.abort();emit();return true;
  },
  dispose(){if(disposed)return;disposed=true;pause('disposed');if(gapTimer)clearTimeout(gapTimer);gapTimer=null;for(const job of jobs.values())job.controller.abort();listeners.clear();},
 };
 return api;
}

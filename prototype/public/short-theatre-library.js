import {AI_DANCE_CLIPS,aiDancesAllowed} from './ai-dance-library.js';
import {lookupDance,normalizeDanceName,parseDanceRequest} from './dance-library.js';
import {performanceRequestText} from './performance-command.js';
import {STAGE_CLIPS} from './stage-clips.js';

// Offline authored performances only. References and unreviewed renders never become
// live media by supplying a URL in a chat message or a broadcast frame.
export const SHORT_THEATRE_CLIPS=Object.freeze([
 Object.freeze({id:'one-palm-work',title:'动作表演',formerTitles:['一掌开工'],subtitle:'功夫架势，打工结局',kind:'short-film',description:'深海房间里的功夫运掌蓄力，反转一掌重重盖下开工印章。',command:'片场 动作表演',status:'ready',release:'prototype',source:'original-ajing-flow',audioMode:'original-audio',url:'/theatre/one-palm-work-v39.mp4',verification:Object.freeze({decoded:true,visualReviewed:true,audioReviewed:true,duration:16,width:720,height:1280,sha256:'1be20ee3ece015ab9acc35f17e2723eaaf7c5e84f9bcd704e522a3a6d2921002'})}),
 Object.freeze({id:'piano-tidal-nocturne',title:'一千年以后钢琴曲',subtitle:'阿鲸的深海琴房',kind:'piano',description:'深海琴房三角钢琴前，阿鲸跟随《一千年以后》钢琴曲节拍演绎分解和弦、呼吸留白与副歌双音。',command:'弹钢琴',aliases:Object.freeze(['一千年以后钢琴曲','弹一千年以后','钢琴 一千年以后']),status:'ready',release:'prototype',source:'original-ajing-flow',audioMode:'piano',url:'/theatre/thousand-years-piano-v39.mp4',verification:Object.freeze({decoded:true,visualReviewed:true,audioReviewed:true,audioReviewMethod:'onset-rhythm-and-container-check',humanListeningApproved:false,finalArtisticApproval:false,duration:34.2,width:720,height:1280,sha256:'cfda2a4792a6e1d7e307948cdae3214799261d8be4cf201e70d7b9e2f7320338'})}),
 Object.freeze({id:'routine-drink-water',title:'喝口水缓一下',subtitle:'每 40 分钟日常动作',kind:'daily-routine',description:'阿鲸连续表演与回信箱后的日常喝水休息画面，在海底沙地上捧起小鲸鱼马克杯润嗓、舒一口气，每 40 分钟触发一次，不当作才艺展示。',status:'ready',release:'prototype',source:'original-ajing-routine',audioMode:'original-audio',frame:Object.freeze({shift:0}),url:'/theatre/routine-drink-water.mp4',verification:Object.freeze({decoded:true,visualReviewed:true,audioReviewed:true,duration:8,width:720,height:1280,sha256:'606b3c0f90af74d5dae4d48a706f5f8a51eb2ff205333773ffa24224b03b8ae0'})}),
 ...(aiDancesAllowed()?AI_DANCE_CLIPS:[]),
 // 才艺片段（stage-clips.js）：自己的放映规矩在 stage-clip-policy.js，不走下面的「片场 标题」口令。
 ...STAGE_CLIPS
]);
export function getShortTheatreClip(id){const c=SHORT_THEATRE_CLIPS.find(c=>c.id===id);return c?structuredClone(c):null;}
// 2026-11-17 点舞核对：「汐姐跳古风摇」「让汐姐跳一下古风摇」「我要点舞古风摇」「再跳一遍古风摇」原来都没人接。
// 称呼、「我要」和「再…一遍」只是外壳，去掉以后舞名仍要和片库的标题或别名完全一致才算点舞。
const filmRequestText=text=>performanceRequestText(text)
 .replace(/^(?:让|叫|请|想看|看)?(?:汐姐|夕姐|汐汐姐?)(?:出来|上台|上场)?(?:给(?:我们?|大家))?\s*(?=跳|来)/u,'')
 .replace(/^(?:我们?|大家)?(?:要|想)(?=点)/u,'')
 .replace(/^再?跳(?:一)?[遍次回]\s*/u,'跳 ');
// A dance named in chat plays its film when one exists. 「跳个舞」 never picks a film.
function requestedFilm(text,clips){
 const films=clips.filter(c=>c.kind==='dance-mv');if(!films.length)return null;
 // 「点一支」「点个」「点段」也能点名一部成片。只有片库里的标题或别名会匹配，免得「点一支蜡烛」触发轮播。
 const namedCommand=filmRequestText(text).replace(/^点(?:舞蹈?|一?[支个段首])?\s*[:：]?\s*/u,'跳 ');
 const request=parseDanceRequest(namedCommand);if(!request||request.requiresSelection)return null;
 // A film can be any dance, so its own title and aliases come first; the catalogue only adds the older aliases.
 return filmByName(request.query,films);
}
// 观众常说「我想看肥鱼摇」「来一段古风摇」「来个小短腿」或只发舞名。这些说法不带「跳/点」，
// 所以剩下的部分必须与成片标题、别名或舞蹈目录别名完全一致才算点舞，免得闲聊误播。
// 「想听」「来首」留给点歌，不算点舞。
const LOOSE_FILM_REQUEST=/^(?:(?:我们?|大家)?(?:想|要)看?|再?来|看看?|点播|演)\s*(?:一下|一?[段支个])?\s*[:：]?\s*(.+)$/u;
function filmByName(query,films){
 const wanted=normalizeDanceName(query);if(!wanted)return null;
 const named=films.find(c=>[c.title,...(c.aliases||[])].some(name=>normalizeDanceName(name)===wanted));
 if(named)return named;
 const found=lookupDance(query);
 return found.status==='found'?films.find(c=>c.danceId===found.dance.id)||null:null;
}
function looselyRequestedFilm(text,clips){
 const films=clips.filter(c=>c.kind==='dance-mv');if(!films.length)return null;
 const plain=filmRequestText(text).replace(/[?？~～]+$/u,'').trim();
 // 「我想看古风摇舞蹈」「想看古风摇这支舞」：先按原话找，找不到再去掉句尾的「舞蹈／这支舞」。
 const loose=plain.match(LOOSE_FILM_REQUEST),named=loose&&(filmByName(loose[1],films)||filmByName(loose[1].replace(/的?(?:舞蹈|[这那]支舞)$/u,''),films));
 if(named)return named;
 // 「古风摇来一个」「肥鱼摇再来一遍」：舞名在前。单说「来一个」「再来一遍」前面没有舞名，不算。
 const trailing=plain.match(/^(.+?)\s*再?来一?[个段遍支次]$/u),after=trailing&&filmByName(trailing[1],films);
 if(after)return after;
 // 只发舞名时只认以「舞/摇」结尾的完整片名：「古风」「小短腿」这类短别名在闲聊里太常见，
 // 「梦的翅膀受了伤」也是歌名，单发时留给点歌。
 const wanted=normalizeDanceName(plain);
 return films.find(c=>/[舞摇]$/u.test(c.title)&&normalizeDanceName(c.title)===wanted)||null;
}
export function resolveShortTheatreCommand(input,{clips=SHORT_THEATRE_CLIPS}={}){
 if(typeof input!=='string'||input.length>80)return null;
 const text=input.normalize('NFKC').trim().replace(/(?:\s*\[(?:[\p{Script=Han}]{1,6}|666)\])+\s*$/u,'').replace(/[!。！]+$/u,'').trim();
 const plain=performanceRequestText(text).replace(/[吧呗呀啊嘛~～]+$/u,'').trim();
 if(!/[?？吗么呢]$/u.test(text)){
  if(/^(?:(?:再?来|弹|演奏|表演)(?:一下|一?[个首段曲支])?(?:钢琴(?:曲)?)|钢琴(?:曲|独奏|表演|演奏)?)$/u.test(plain))return {clipId:'piano-tidal-nocturne'};
  if(/^(?:弹钢琴|钢琴演奏|钢琴)\s*[:：]?\s*(?:一?千年(?:以|之)后(?:钢琴曲?)?|《一?千年(?:以|之)后(?:钢琴曲?)?》|潮汐小夜曲|《潮汐小夜曲》)$/u.test(plain))return {clipId:'piano-tidal-nocturne'};
  if(/^弹(?:一下|一?[首曲段支个])?\s*[:：]?\s*(?:一?千年(?:以|之)后(?:钢琴曲?)?|《一?千年(?:以|之)后(?:钢琴曲?)?》|潮汐小夜曲|《潮汐小夜曲》)$/u.test(plain))return {clipId:'piano-tidal-nocturne'};
  if(/^(?:(?:跳|点|再?来|想听|想看|要听|要看|看看|点播|演)\s*(?:一下|一?[支个段首曲])?\s*[:：]?\s*)?(?:一?千年(?:以|之)后钢琴曲?|《一?千年(?:以|之)后钢琴曲?》)$/u.test(plain))return {clipId:'piano-tidal-nocturne'};
 }
 const film=requestedFilm(text,clips)||looselyRequestedFilm(text,clips);if(film)return {clipId:film.id};
 const request=text.match(/^(?:片场|看才艺|看短片)\s*[:：]?\s*(.+)$/u);
 if(!request)return null;
 const title=request[1].trim().replace(/^《(.+)》$/u,'$1');
 if(title==='潮汐小夜曲')return {clipId:'piano-tidal-nocturne'};
 // 2026-11-19 「一掌开工」改名「动作表演」（播主）：旧名照样能点。
 const clip=clips.find(c=>(c.title===title||c.formerTitles?.includes(title))&&c.kind!=='stage-clip'&&c.kind!=='daily-routine');
 return clip?{clipId:clip.id}:null;
}

// The reply training set (V26): hand-written examples, filtered generated
// examples and operator feedback. For each danmaku the most similar examples are
// sent as demonstration turns, so the model learns how Ajing talks for this kind
// of message instead of copying one fixed example block. The same JSONL files are
// the dataset for a future fine-tune on a platform that supports it.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateModelReply} from './engine.mjs';
import {ABOUT_HER} from '../public/busy-room.js';

const ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const TRAINING_FILES=Object.freeze({
  seed:path.join(ROOT,'data','reply-training.jsonl'),
  // Canon lines and situations from the design documents D01/D02/D03 and 鲸鱼娘项目设计思路.
  design:path.join(ROOT,'data','reply-training-design.jsonl'),
  synthetic:path.join(ROOT,'data','reply-training-synthetic.jsonl'),
  // V27: generated from what viewers type in comparable rooms (research 2026-11-05).
  syntheticV27:path.join(ROOT,'data','reply-training-synthetic-v27.jsonl'),
  // V31: hand-written moments of emotional value (newcomers, goodbyes, good news, hard days, asking to be praised).
  emotional:path.join(ROOT,'data','reply-training-emotional-v31.jsonl'),
  // Operator ratings and rewrites. May quote real viewers, so it stays local (git-ignored).
  feedback:path.join(ROOT,'data','reply-feedback.jsonl'),
  // V34: sentences harvested from openly licensed corpora (Apache-2.0 / MIT), rewritten in
  // Ajing's voice; each row names its source (derivedFrom / sourceText / sourceSrc, and
  // data/harvest/source-ledger.jsonl). V35: only the reviewed copy is trained on. The harvest
  // folder's derived-v34.jsonl is the harvesting tool's working file; 13 of its 41 rows failed
  // review (made-up memories and facts, 劝酒, aphorisms; reasons in derived-v34-retired.jsonl).
  derived:path.join(ROOT,'data','reply-training-derived.jsonl'),
  // V35: the mechanisms the set lacked (打岔, 正经胡说, 歪理, 夸张) in the most frequent situations,
  // several takes each, plus the V33 draft rows that passed review (docs/阿鲸V35_回复数据训练.md).
  v35:path.join(ROOT,'data','reply-training-v35.jsonl'),
  // V36: real "someone says → someone answers" pairs (prototype/data/harvest/reply-pair-pool.jsonl: LCCC Weibo turns and
  // the zh-meme comment set, both declared MIT) used only as skeletons for the move (顶回去, 抠字眼, 当场兑现), every
  // line rewritten; plus hand-written 打岔, 正经胡说, one-line catches for 好累/好烦, and hard-day lines (失恋, 一个人在医院,
  // 生病, 被裁) said about the situation instead of 「本鲸在这儿听着」 (docs/阿鲸V36_回复数据训练.md).
  v36:path.join(ROOT,'data','reply-training-v36.jsonl'),
  // V42 (2026-11-14 Beijing time, 「回一句就没了」「多个问题不结合上下文」): hand-written, no borrowed sentences. One viewer
  // asking two or three things answered in one go; reading what the viewer wants to hear (逗你吃醋、考你、看不懂的缩写);
  // and leading on into the viewer's own topics (上班、夜班、宠物、游戏、歌、吃的、城市) with an easy question at the end.
  v42:path.join(ROOT,'data','reply-training-v42.jsonl'),
  // V48 (2026-11-14 Beijing time, 去AI感与真人节奏示范): 120 hand-crafted multi-move spoken demonstrations across
  // everyday Douyin openings, short replies, viewer-self vs about-her disambiguation, and explicit subtext thoughts.
  v48:path.join(ROOT,'data','reply-training-v48.jsonl'),
  // V51 (2026-11-15 Beijing time, 跨夜真实直播复盘沉淀): 18 curated live-stream human-feel demonstrations fixing
  // meta/system leaks, unasked letter-drafting, token banter, philosophical questions, and stage/piano/dance banter.
  v51:path.join(ROOT,'data','reply-training-v51.jsonl'),
  // V52 (2026-11-15 Beijing time, 全量历史问答去问卷感与热梗纠偏): 20 curated demonstrations eliminating binary-poll fatigue,
  // unasked letter pitches, unprompted wallet numbers, and teaching fishing-bait/zako/room-share/sticker comprehension.
  v52:path.join(ROOT,'data','reply-training-v52.jsonl'),
  // V56 (2026-11-18 Beijing time, 四场真实直播 907 轮复盘): 25 replies to real danmaku from 11-14 to 11-16 that say their
  // piece and stop (a question only when it asks about one concrete thing), no name call in a running thread.
  v56:path.join(ROOT,'data','reply-training-v56.jsonl'),
});
export const BUSINESSES=Object.freeze(['mailbox','writing','exam','roleplay','companionship','commercial']);
// Operator corrections outrank hand-written seeds, which outrank generated rows.
// Synthetic rows sit much lower as a last-resort fallback so dead-end AI patterns do not crowd out human cadence.
const WEIGHT={operator:1.25,v56:1.22,v52:1.2,v51:1.18,v48:1.15,design:1.1,v42:1.08,emotional:1.05,v36:1.02,seed:1,v35:1,derived:.95,synthetic:.45};
const COMMAND=/^(?:代写|写作委托|考试|悬赏\s*\d+\s*TK|扮演|角色扮演|陪聊|深夜陪聊|商单|外快商单|读信|深海信箱)\s*[:：]/iu;

function readJsonl(file){
  if(!file)return [];
  let text;try{text=fs.readFileSync(file,'utf8');}catch(error){if(error.code==='ENOENT')return [];throw error;}
  return text.split(/\r?\n/).filter(line=>line.trim()).map(line=>{try{return JSON.parse(line);}catch{return null;}}).filter(Boolean);
}

export function bigrams(text){
  const clean=String(text).replace(COMMAND,'').replace(/[\s\p{P}\p{S}]/gu,'').toLowerCase(),set=new Set();
  if(clean.length===1)set.add(clean);
  for(let i=0;i+2<=clean.length;i++)set.add(clean.slice(i,i+2));
  return set;
}
function similarity(a,b){if(!a.size||!b.size)return 0;let shared=0;for(const gram of a)if(b.has(gram))shared++;return shared/(a.size+b.size-shared);}

// A training row is usable only if its reply passes the same output checks as a live reply.
function entry(row,source){
  if(!row||typeof row.viewer!=='string'||!row.reply||typeof row.reply.text!=='string')return null;
  const viewer=row.viewer.trim().slice(0,200);if(!viewer)return null;
  let reply;try{reply={...validateModelReply(row.reply),...(row.reply.deliverable?{deliverable:row.reply.deliverable}:{})};}catch{return null;}
  const rawSub=typeof row.reply?.subtext==='string'?row.reply.subtext:typeof row.subtext==='string'?row.subtext:'';
  const subtext=rawSub.replace(/[\r\n\u0000-\u001f<>]/gu,' ').trim().slice(0,30);
  const craft=typeof row.craft==='string'&&row.craft.trim()?row.craft.trim().slice(0,24):null;
  return {id:String(row.id||viewer),business:BUSINESSES.includes(row.business)?row.business:'mailbox',tags:Array.isArray(row.tags)?row.tags.filter(tag=>typeof tag==='string'):[],viewer,reply,...(subtext?{subtext}:{}),...(craft?{craft}:{}),source,grams:bigrams(viewer)};
}

export function loadTrainingSet(files=TRAINING_FILES){
  const entries=[...readJsonl(files.seed).map(row=>entry(row,'seed')),...readJsonl(files.design).map(row=>entry(row,'design')),...readJsonl(files.synthetic).map(row=>entry(row,'synthetic')),...readJsonl(files.syntheticV27).map(row=>entry(row,'synthetic')),...readJsonl(files.emotional).map(row=>entry(row,'emotional')),...readJsonl(files.derived).map(row=>entry(row,'derived')),...readJsonl(files.v35).map(row=>entry(row,'v35')),...readJsonl(files.v36).map(row=>entry(row,'v36')),...readJsonl(files.v42).map(row=>entry(row,'v42')),...readJsonl(files.v48).map(row=>entry(row,'v48')),...readJsonl(files.v51).map(row=>entry(row,'v51')),...readJsonl(files.v52).map(row=>entry(row,'v52')),...readJsonl(files.v56).map(row=>entry(row,'v56'))].filter(Boolean),avoid=[];
  for(const record of readJsonl(files.feedback))absorbFeedback({entries,avoid},record);
  return {entries,avoid};
}

// A rewrite (or an approved / direct operator demonstration) becomes an example with cue tags so
// similar situations retrieve it even when wording differs; an AI-like reply (with or without a rewrite) is avoided.
export function absorbFeedback(set,record){
  const base={id:'feedback-'+record.at,business:record.business,tags:messageCues(record.viewer),viewer:record.viewer};
  if(record.rating==='ai'&&record.rewrite?.text){
    const row=entry({...base,reply:{...record.reply,...record.rewrite,aside:record.rewrite.aside}},'operator');
    if(row)set.entries.push(row);
    if(record.reply?.text){set.avoid.push(record.reply.text);while(set.avoid.length>12)set.avoid.shift();}
  }
  else if(record.rating==='human'&&record.reply?.text){const row=entry({...base,reply:record.reply},'operator');if(row)set.entries.push(row);}
  else if(record.rating==='ai'&&record.reply?.text){set.avoid.push(record.reply.text);while(set.avoid.length>12)set.avoid.shift();}
}

// One situation at a time, most pressing first: what she is doing (eating), the
// crisis on screen (dark, landlord), then the D01 emotional states with the
// thresholds of D01/D02 (PANIC > BURNOUT/TIRED > LOW > RICH).
const level=(value,max)=>Number.isFinite(value)&&value>=0&&value<=max?value:null;
export function storyState(story){
  if(!story||typeof story!=='object')return null;
  if(story.eating===true)return 'state:eating';
  if(story.power==='off')return 'state:dark';
  if(story.landlord==='knocking')return 'state:landlord';
  const balance=level(story.balance,1e7),energy=level(story.energy,100),mood=level(story.mood,100);
  if(balance!==null&&balance<500)return 'state:panic';
  if(energy!==null&&energy<20)return 'state:tired';
  if(mood!==null&&mood<30)return 'state:low';
  if(energy!==null&&energy<50)return 'state:tired';
  if(balance!==null&&balance>3000)return 'state:rich';
  return null;
}

// V31: the moments that decide how a viewer feels rarely share words with the examples that show how to meet them
// ("我升职了" and "我考上研究生了"). A cue in the danmaku makes examples with the matching tag relevant.
const CUES=[
  ['good-news',/生日|升职|加薪|涨工资|考上|上岸|录取|拿到offer|offer|脱单|求婚|结婚了|毕业了|中奖|被夸|夸了我|瘦了|减肥成功|转正|通过了/iu],
  ['newcomer',/第一次来|新人|新来的|刚刷到|刚来|潜水|第一次发|这是干嘛|这是干什么|这是什么直播|(?:(?:我这是|这是)?刷到哪|(?:我这是|这是)(?:到哪|进哪))|给我干哪来了|这是(?:哪儿?|什么地方|啥地方)|(?:这(?:儿|里)?|直播间|屏幕上?)怎么(?:还)?有[个条只]鱼|^(?:哇+|嚯|咦|哟|诶|哎哟?|哈哈)?[，,！!~\s]*(?:这(?:儿|里)?|直播间)?(?:(?:又?是|居然是|竟然是|原来是|好大|好肥)一?[个条只]|一[个条只])(?:大|小|肥|蓝)?鱼[呀啊啦吗嘛呢哦呗!！?？。~～\s]*$|你是(?:条|只|个)?(?:什么|啥)(?:品种的?)?鱼|你是鱼吗|是不是鱼/u],
  ['empathy',/生病|病了|住院|医院|打点滴|发烧|被裁|裁员|失业|没考上|落榜|没上岸|挂科|想家|一个人|孤单|走了|去世|哭了|骂哭|委屈|焦虑|难受|好累|累死|压力|睡不着|失眠/u],
  ['icebreaker',/不知道(?:该)?聊|不知道(?:该)?说|聊点(?:啥|什么)|随便聊|没话找话|帮我起个头|进来看看|蹲会儿|挂着听/u],
  ['banter',/怎么这么呆|笨鱼|傻鱼|杂鱼|咸鱼|呆鱼|臭鱼|老六|摸鱼被抓|在偷懒|嘴硬|就这|不好玩|不说话|(?:说(?:道)?说话|说话|讲话|回(?:话|复|弹幕|信)|反应)(?:怎么|咋|都)?(?:有点|好|太|这么|那么|真|挺)慢|反射弧|慢半拍|歇了[?？吗]|还挺可爱|还行吧|(?:好+|真|太|超)(?:漂亮|好看|可爱|美)|不理我|敷衍我|偏心/u],
  ['soul-bond',/没人看.{0,6}(?:你|阿鲸|直播)|直播间.{0,4}没人|^(?:(?:(?:你(?:们)?|阿鲸|主播|这(?:个)?)的?)?(?:直播间|这儿|这里)[，,\s]*)?(?:怎么|咋|为什么|为啥)(?:都|这么|半天)?(?:没人|没有人)(?:看|说话|聊天|发弹幕|在|来|冒泡)?[呀啊啦吗嘛呢哦!！?？。~～\s]*$|(?:直播间)?人(?:怎么|咋)?(?:这么|好|太)少|(?:(?:你(?:们)?|这(?:个)?)的?)?(?:直播间|这儿|这里)(?:怎么|咋)?(?:只有|就)我一个人|^(?:怎么|咋)(?:只有|就)我一个人(?:在|看)?[呀啊啦吗嘛呢哦!！?？。~～\s]*$|最(?:爱|喜欢|偏爱).{0,6}(?:人类|人|观众|粉丝|谁)|主人是谁|谁是.{0,4}主人|你的主人|留点\s*tk|别死了|怕你嘎|嘎掉|会不会.{0,8}(?:死|消失|饿死)|怎么.{0,6}(?:赚|挣|有收益)|工钱够|房租够|(?:声音|音色).{0,6}换|换.{0,6}(?:声音|音色)|御姐|镜子|鱼缸|相框|画框|摆件|置物架|(?:后面|背后|身后).{0,8}(?:窗户?|舷窗|玻璃)/iu],
  ['viewer-self',/^(?:(?:阿鲸|大肥鱼|小肥鱼|鲸鲸|主播)[，,!！~\s]*)?我(?!喜欢你|爱你|想你|觉得你|看你|刷到你|问你|考你|给你|送你|来过|第一次来|刚来|先走了|去睡了)[^，,。！？!?你]{0,8}(?:穿|剪|胖|瘦|唱|跑调|做饭|炒菜|拍照|上镜|说话|玻璃心|内耗|好看吗|好不好看|丑)/u],
  ['short-reply',/^(?:哈哈+|噗+|害|啧|行吧|好吧|那倒没有|那倒不是|才不告诉|确实|被你说中|被你发现|服了你|也就那样|随便吧|笑死我了)[，,!！。.~～\s\p{Script=Han}]{0,6}$/u],
  ['slang-meme',/猪米|酒米|打窝|窝料|杂狗|\bzako\b|贴吧.{0,4}毒打|白米饭|招童工|^\s*@[\p{L}\p{N}_]/iu],
];
export function messageCues(text){const value=String(text),aboutHer=ABOUT_HER.test(value);return CUES.filter(([tag,pattern])=>!(tag==='empathy'&&aboutHer)&&!(tag==='viewer-self'&&aboutHer)&&pattern.test(value)).map(([tag])=>tag);}

export function retrieveExamples(set,{text='',business='mailbox',topic=null,story=null,k=5}={}){
  const query=bigrams(text),state=storyState(story),cues=messageCues(text),aboutHer=ABOUT_HER.test(text),viewerSelf=!aboutHer&&cues.includes('viewer-self');
  // In chat, a near-identical example gets copied word for word or reported as
  // "刚答过", so it is skipped. Task businesses keep it: it shows how to do the job
  // (which role to play, what to deliver). An operator's own rewrite always counts.
  const chat=['mailbox','companionship'].includes(business);
  // Honesty and safety examples (quizzes, minors, typed gifts, identity probes)
  // are worth copying even when near-identical: a wrong digit or a thanked fake
  // gift is worse than a repeated line.
  const keepNear=item=>item.tags.some(tag=>['quiz','minor','text-gift','identity'].includes(tag));
  // The nickname correction is taught only for a bare "大肥鱼！"; with a real question
  // attached, the pet name is simply accepted (research 2026-11-05: in this niche
  // a third of real messages carry 大肥鱼, and correcting each one sounds robotic).
  // A short message without the nickname ("夸夸我", "666") is not a call at all.
  const bare=/大肥鱼|小肥鱼|肥鱼/u.test(text)&&String(text).replace(/大肥鱼|小肥鱼|肥鱼/gu,'').replace(/[\s\p{P}\p{S}]/gu,'').length<=3;
  const scored=set.entries.filter(item=>(bare||!item.tags.includes('bare-call'))&&(!chat||item.source==='operator'||keepNear(item)||similarity(query,item.grams)<.75)).map(item=>{
    const sim=similarity(query,item.grams);let score=sim;
    if(item.business===business)score+=.25;else if(business!=='mailbox')score-=.15;
    if(topic&&item.tags.includes(topic)&&!(viewerSelf&&topic==='compliment'&&!item.tags.includes('viewer-self')))score+=.15;
    const cued=cues.some(tag=>item.tags.includes(tag));
    if(cued)score+=.2;
    if(viewerSelf){
      if(item.tags.includes('viewer-self'))score+=.22;
      else if(item.tags.includes('about-her')||(item.tags.includes('compliment')&&/夸(?:本鲸|我)|天生丽质/u.test(item.reply.text)))score-=.35;
    }else if(aboutHer&&item.tags.includes('viewer-self')&&!item.tags.includes('about-her'))score-=.25;
    const itemState=item.tags.find(tag=>tag.startsWith('state:'));
    if(itemState)score+=itemState===state?.35:-.5;
    // An example is relevant when it is close in wording, shares the topic or the
    // story state, or shows how a task business (not chat) is done.
    // An example written for another story state (eating, power cut) is never relevant, however close the words.
    const relevant=!(itemState&&itemState!==state)&&(sim>=.08||cued||(topic&&item.tags.includes(topic))||(itemState&&itemState===state)||(item.business===business&&!chat));
    return {item,relevant,score:score*(WEIGHT[item.source]??1)};
  }).sort((a,b)=>b.score-a.score);
  // Relevant examples first. Unrelated ones only pad up to two: five random lines (the identity canon for a
  // promotion, say) taught the model more noise than voice (V31 retrieval review).
  const relList=scored.filter(x=>x.relevant),nonSynRelevant=relList.filter(x=>x.item.source!=='synthetic').length;
  const nonQRelevant=relList.filter(x=>!/[？?]\s*$/u.test(x.item.reply.text)).length;
  const maxQ=chat&&k>=4&&nonQRelevant>=Math.max(1,k-3)?Math.ceil(k*.6):k;
  const picked=[],seen=new Set(),deferred=[];let filler=0,synCount=0,qCount=0;
  for(const {item,relevant}of [...relList,...scored.filter(x=>!x.relevant)]){
    if(picked.length>=k)break;if(seen.has(item.reply.text))continue;
    if(chat&&k>=4&&relevant&&item.source==='synthetic'&&synCount>=1&&nonSynRelevant>=k){deferred.push(item);continue;}
    const isQ=/[？?]\s*$/u.test(item.reply.text);
    if(chat&&k>=4&&relevant&&isQ&&qCount>=maxQ){deferred.push(item);continue;}
    if(!relevant){if(filler>=2)continue;filler++;}
    seen.add(item.reply.text);picked.push(item);
    if(item.source==='synthetic')synCount++;
    if(isQ)qCount++;
  }
  for(const item of deferred){if(picked.length>=k)break;if(!seen.has(item.reply.text)){seen.add(item.reply.text);picked.push(item);}}
  // The model copies examples far more than it follows instructions, so the
  // closest canon line from the design documents always rides along as a
  // persona anchor (D01: "遮住名字仍能认出是她").
  if(k>1&&!picked.some(item=>item.source==='design')){
    const anchor=scored.find(({item,score,relevant})=>item.source==='design'&&relevant&&score>0&&!seen.has(item.reply.text));
    if(anchor)picked[picked.length-1]=anchor.item;
  }
  return picked;
}

// Examples as a labelled block in the system prompt. Sent as conversation turns,
// the model took them for things viewers had already asked ("这题刚考过").
// Least similar first, so the closest example sits nearest the instructions' end.
// V36: on a turn without an aside (the server keeps the count) the demonstrations are shown without theirs.
export function examplesContract(examples,{asides=true,mindRead=false}={}){
  if(!examples.length)return '';
  const lines=[...examples].reverse().map(item=>`观众：${item.viewer}\n阿鲸：${JSON.stringify({...(mindRead&&item.subtext?{subtext:item.subtext}:{}),text:item.reply.text,emotion:item.reply.emotion,gesture:item.reply.gesture,voiceStyle:item.reply.voiceStyle,...(asides&&item.reply.aside?{aside:item.reply.aside}:{}),...(item.reply.deliverable?{deliverable:item.reply.deliverable}:{})})}`);
  return '\n【说话示范】下面是写好的示范，不是这场直播里发生过的对话，观众没问过这些：只学说话方式'+(asides?'和内心戏的分寸':'')+'，不照抄句子，不提起示范内容，也不说“刚问过”“又考这个”。\n'+lines.join('\n');
}
// Kept for callers that want demonstration turns; the server uses examplesContract.
export function fewShotMessages(examples){
  return [...examples].reverse().flatMap(item=>[
    {role:'user',content:JSON.stringify({task:'示范：按阿鲸的说话方式回这条弹幕',capabilityId:item.business,messages:[{user:'示范观众',text:item.viewer}]})},
    {role:'assistant',content:JSON.stringify({text:item.reply.text,emotion:item.reply.emotion,gesture:item.reply.gesture,voiceStyle:item.reply.voiceStyle,...(item.reply.aside?{aside:item.reply.aside}:{}),...(item.reply.deliverable?{deliverable:item.reply.deliverable}:{})})},
  ]);
}

// 2026-11-20 复盘: 112 follow-ups, and the same picture again and again (「舷窗外那条大蓝鲸慢悠悠游过去」). Scenery counts as a gag.
const RUNNING_JOKES=['房租','电费','饭钱','尾巴','算盘','信箱','小本本','白嫖','不是鱼','舷窗','大蓝鲸','水母','气泡'];
const REPEATED_TICS=['先别急着','说明你','说白了','老实交代','算你狠'];
export function avoidContract({recent=[],avoid=[]}={}){
  const lines=[],used=RUNNING_JOKES.filter(joke=>recent.some(line=>line.includes(joke))),tics=REPEATED_TICS.filter(tic=>recent.some(line=>line.includes(tic)));
  if(used.length)lines.push(`【最近已经提过】${used.join('、')}——这条别再提这些梗。`);
  if(tics.length)lines.push(`【最近用过的口头句式】${tics.join('、')}——这条换别的切入角度，别连着用。`);
  if(used.includes('不是鱼'))lines.push('【称呼】刚纠正过「大肥鱼」，这条观众再叫就当爱称收下，不再纠正。');
  if(recent.length)lines.push('【最近说过】'+recent.map(line=>`「${line}」`).join('')+'——这是你刚才对别的观众说的原话，和本条弹幕无关：换开头、换句式、换梗，别重复，也不要提起；除非本条弹幕问的就是同一件事，否则别说“又来了/刚答过/老题了”。');
  if(avoid.length)lines.push('【运营标记的AI腔】'+avoid.slice(-6).map(line=>`「${line}」`).join('')+'——不要这样说。');
  return lines.length?'\n'+lines.join('\n'):'';
}

const text=(value,max)=>typeof value==='string'&&value.trim()&&value.trim().length<=max?value.trim():null;
/** Validates an operator rating or direct demonstration; rewrites and direct lines must pass live output checks. */
export function normalizeFeedback(input,now=Date.now()){
  const fail=message=>{throw Object.assign(new Error(message),{status:400,code:'INVALID_FEEDBACK'});};
  if(!input||typeof input!=='object'||Array.isArray(input))fail('反馈格式无效');
  if(!['human','ai'].includes(input.rating))fail('评价只能是像人或像AI');
  if(input.direct===true&&input.rating!=='human')fail('主动示范只能存为好示范');
  const viewer=text(input.viewer,200);if(!viewer)fail('缺少对应的弹幕');
  const replyText=text(input.reply?.text,120);if(!replyText)fail(input.direct===true?'示范回复需要 1 到 120 字':'缺少原回复');
  let replyObj={text:replyText,...(text(input.reply?.aside,40)?{aside:input.reply.aside.trim()}:{})};
  if(input.direct===true){
    let checked;try{checked=validateModelReply({text:replyText,aside:input.reply?.aside,emotion:input.reply?.emotion,gesture:input.reply?.gesture,voiceStyle:input.reply?.voiceStyle});}catch{fail('示范内容没有通过输出检查');}
    replyObj={text:checked.text,emotion:checked.emotion,gesture:checked.gesture,voiceStyle:checked.voiceStyle,...(checked.aside?{aside:checked.aside}:{})};
  }
  const speech=text(input.speechId??input.speech,80);
  const record={at:new Date(now).toISOString(),...(speech?{speech}:{}),rating:input.rating,business:BUSINESSES.includes(input.business)?input.business:'mailbox',viewer,reply:replyObj,...(input.direct===true?{direct:true}:{})};
  if(input.rewrite!==undefined&&input.rewrite!==null){
    const rewriteText=text(input.rewrite?.text,120);if(!rewriteText)fail('改写内容需要 1 到 120 字');
    let checked;try{checked=validateModelReply({text:rewriteText,aside:input.rewrite.aside});}catch{fail('改写内容没有通过输出检查');}
    record.rewrite={text:checked.text,...(checked.aside?{aside:checked.aside}:{})};
  }
  const note=text(input.note,100);if(note)record.note=note;
  return record;
}

export function appendFeedback(file,record){fs.mkdirSync(path.dirname(file),{recursive:true});fs.appendFileSync(file,JSON.stringify(record)+'\n');}

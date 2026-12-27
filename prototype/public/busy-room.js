// V31 busy room. Rehearsal 2026-11-07 (100 viewers, 0.75 comments a second, 7 minutes): one reply
// at a time, oldest letter first, gave 3.8 replies a minute, one viewer each; every answered letter
// had waited about 47 s and four in five viewers were never answered. When several viewers are
// waiting (the operator's choice, 2026-11-07: 一句话点好几个人 · 画面显示已读 · 优先回新人和诉苦的):
//  - hellos, 666s and 打卡s from several viewers become one line naming them (local, no model);
//  - two or more newcomers are welcomed together (local);
//  - someone having a hard time, and newcomers, go first;
//  - plain chat is answered two or three viewers in one line (the model, `roundup`);
//  - the letters she has read but not answered yet are named on the stage as 已读.
// Quiet rooms keep the old order and one answer per letter.
import {detectSpeechLanguage} from './speech-language.js';
import {nameInfo} from './speakable-name.js';
import {routeCapability} from './live-capabilities.js';
import {viewerChatKey,VIEWER_BUNDLE_MAX} from './reply-selection.js';
import {WELCOME_CHOICES} from './audience-greeter.js';
import {fanClubBonus,fanLevelOf} from './fan-club.js';

/** Distinct letters waiting before the room counts as busy. */
export const BUSY_AT=6;

const norm=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,' ').trim();
const CALL=/^(?:(?:阿鲸|主播|大家|各位|姐姐|鲸鲸|大肥鱼|家人们|宝子们)[，,!！\s]*)?/u;
// A hello, a cheer or a check-in that needs nothing but to be seen.
const PARTICLES='[呀啊啦哦嘛了喔!！。,.，~～\s]*';
const HELLO=new RegExp(`^(?:你好|您好|大家好|凌晨好|半夜好|早上好|早安|中午好|午安|下午好|晚上好|晚好|晚安|哈喽|嗨|hello|hi|来了|来啦|我来了|又来了|报到|打卡|签到|冒个泡|冒泡|在吗|在不在|好耶|耶|嘿嘿|嘻嘻|6{2,}|哈{2,}|h{3,}|[!！]+)(?:${PARTICLES}(?:你好|凌晨好|晚上好|早上好|来了|来啦|主播|阿鲸|打卡|6{2,}|哈{2,}))*${PARTICLES}$`,'iu');
// 「主播好」「阿鲸好呀」: a bare 好 after a call is a hello; a bare 好 on its own answers something she said.
const CALL_HELLO=new RegExp(`^(?:阿鲸|主播|姐姐|鲸鲸|大家|各位)好${PARTICLES}$`,'u');
const NEWCOMER=/第一次来|第一次看|新人报到|新人|新来的|新粉|刚刷到|刚来|刚进来|潜水好久|潜水很久|第一次发言|第一次发|刚关注|已关注|这是干嘛|这是干什么|这是什么直播|这直播间(?:是)?干嘛|(?:(?:我这是|这是)?刷到哪|(?:我这是|这是)(?:到哪|进哪))|给我干哪来了|这是(?:哪儿?|什么地方|啥地方)|(?:这(?:儿|里)?|直播间|屏幕上?)怎么(?:还)?有[个条只]鱼|^(?:哇+|嚯|咦|哟|诶|哎哟?|哈哈)?[，,！!~\s]*(?:这(?:儿|里)?|直播间)?(?:(?:又?是|居然是|竟然是|原来是|好大|好肥)一?[个条只]|一[个条只])(?:大|小|肥|蓝)?鱼[呀啊啦吗嘛呢哦呗!！?？。~～\s]*$/u;
const CRISIS=/想死|不想活|活不下去|自杀|轻生|结束生命|活着没意思/u;
const SAD=/好累|太累|累死|累了|心累|加班到|才下班|被骂|骂了|挨骂|失恋|分手|难受|难过|伤心|没过|挂科|没考上|落榜|想家|一个人|好孤单|孤独|寂寞|睡不着|失眠|发烧|感冒|生病|病了|住院|压力|甩锅|委屈|焦虑|想哭|哭了|被裁|裁员|失业|emo|不开心|心情不好|崩溃|撑不住|被甩|被分手|离婚|冷战|胃疼|胃痛|牙疼|(?<!笑得?)肚子疼|(?<!笑)疼死|手术|陪床|急诊|输液|打点滴|没上岸|考砸|没考好|面试挂|被拒|(?:猫|狗|宠物|狗狗|猫咪)(?:走了|没了|去世)|去世|好丧|很丧/iu;
// Asked about her ("你累吗", "你会不会难过", "要是没人看你的直播，你会难过么") is a question, not someone having a hard time.
export const ABOUT_HER=/^(?:阿鲸|主播|大肥鱼|鲸鲸|小肥鱼)?[，,\s]*你|(?:你|阿鲸|主播|大肥鱼|鲸鲸)(?:要是|如果)?(?:会|会不会|是|是不是|觉得|感到|怕不怕|怕|真的)?[^，,。！？!?我]{0,8}(?:难过|伤心|难受|孤单|孤独|寂寞|委屈|想哭|哭|不开心|焦虑|累|心情不好|心情差|烦|郁闷|失眠)|(?:(?:你(?:们)?|这(?:个)?)的?)?(?:直播间|这儿|这里)(?:怎么|咋)?(?:只有|就)我一个人|^(?:怎么|咋)(?:只有|就)我一个人(?:在|看)?[呀啊啦吗嘛呢哦!！?？。~～\s]*$/u;
// Asking for real advice (「如何准备自我介绍」) deserves a whole answer, never one clause in a shared line.
// V32: a case for her to judge (判案、评评理) gets a whole verdict, never one clause in a shared line.
const ADVICE=/判案|断案|评理|升堂|如何|怎么(?:办|准备|安排|做|写|比较|规划|开口|选|处理|面对|调整|复习)|怎样|该怎么|有什么(?:办法|建议)|给点建议|求建议|帮我/u;
const QUESTION=/[?？]|吗|么$|呢$|什么|怎么|为什么|几|哪|谁|推荐|多少|是不是|会不会|能不能|有没有|可以/u;
// V32 吐槽合集 (live-room review 2026-11-08): jabs and compliments about her (笨鱼, 你好丑, 跑调了, 你好可爱,
// 声音好听) are where her character shows, yet in the 100-viewer rehearsal only 4% were answered: they sat in
// the chat pool behind every question. They stay in that pool (its turns are what the replays were tuned on) but
// go into a shared line first, and a line made mostly of them is answered as a 吐槽合集 (server BANTER_CONTRACT).
const BANTER=/笨|丑|胖|跑调|肥鱼|杂鱼|咸鱼|呆鱼|臭鱼|老六|傻|菜鸡|难听|不好玩|不说话|哑巴|(?:说(?:道)?说话|说话|讲话|回(?:话|复|弹幕|信)|反应)(?:怎么|咋|都)?(?:有点|好|太|这么|那么|真|挺)慢|反射弧|慢半拍|装什么|就这|可爱|好看|漂亮|好萌|好听|喜欢你|爱你|厉害|最棒|真棒|好美|宝藏/u;
const ABOUT_YOU=/你|阿鲸|主播|鲸鲸|姐姐|本鲸|肥鱼|鱼鱼|这条鱼|笨鱼|傻鱼|杂鱼|咸鱼|呆鱼|臭鱼|老六|大鲸鱼|不说话|哑巴|直播间/u;

// V50/V52 本场观众上下文回顾检测：观众询问「读取我的上下文」「我刚才都问了什么」「上次你为什么让我抹油」「历史信箱里没有…吗」「我是谁大肥鱼」等，直接走单人完整上下文回答，绝不拼进多人合集。
const VIEWER_CONTEXT_ASK=/(?:(?:我(?:有关|相关)?的?|跟?我(?:有关|相关)?的?|咱们?的?|咱俩的?|本场|今天|今晚|刚才|之前|直播间|工作区).{0,6}上下文|(?:读(?:取|一下)?|看(?:看|一下)?|查(?:看|一下)?|调(?:取|出)?|翻(?:翻|一下)?|说(?:说|一下)?|讲(?:讲|一下)?|背(?:一下)?|总结|回顾|汇总|复述|记得|压缩).{0,10}上下文|上下文.{0,8}(?:读|看|查|调|说|总结|回顾|记得|别压缩|还在吗|有啥|有什么)|(?:我|俺)(?:在?(?:这(?:儿|里|个直播间)?|直播间|本场|今天|今晚|刚刚?|刚才|之前|前面|最近|前面几句|从进来到现在))(?:都|一共|总共|先后|到底|究竟|还)?(?:问|说|聊|发|提|点)(?:了|过)(?:些|点)?(?:什么|啥|哪些|哪几句)|(?:我|俺)(?:都|一共|总共|先后)(?:问|说|聊|提)(?:了|过)(?:些|点)?(?:什么|啥|哪些|哪几句)|(?:你还记得|记不记得|考考你|抽查(?:一下)?你?).{0,8}我(?:刚才|刚刚|今天|今晚|之前|前面|最近|上次|上回)?(?:都)?(?:问|说|聊|发|提|干|做)(?:了|过)(?:什么|啥|哪些)|(?:总结|回顾|盘点|复述|说说|背一下)(?:一下)?我(?:今天|今晚|刚才|刚刚|之前|本场|最近)?(?:都)?(?:问|说|聊|发)(?:了|过)?(?:什么|啥|哪些|(?:的)?(?:话|问题|弹幕|内容|记录))|(?:查看|看看|读取|调取|翻翻)(?:一下)?(?:我(?:的)?|跟?我有关的?)(?:聊天记录|发言记录|弹幕记录|互动记录|历史记录|对话记录)|(?:上次|上回|刚才|刚刚|之前|前面).{0,6}(?:你|阿鲸|鲸鲸|大肥鱼|小肥鱼|主播)(?:为什么|为啥|怎么|咋)(?:让我|叫我|劝我|教我|说让我)|(?:你|阿鲸|鲸鲸|大肥鱼|小肥鱼|主播)(?:上次|上回|刚才|刚刚|之前|前面)(?:为什么|为啥|怎么|咋)?(?:让我|叫我|劝我|教我).{1,16}[?？吗嘛呢]|(?:你(?:的)?|深海)?(?:历史信箱|信箱记录|历史记录|小本本)里?(?:难道|怎么)?(?:没有|没记|找不到|没写).{1,24}|(?:看看|测测|考考)你(?:聪不聪明|记性(?:好不好|怎么样|行不行)?).{0,6}(?:上次|上回|刚才|之前|记得|我是谁)|(?:还?记得|认得|认识)我是谁|^(?:阿鲸|大肥鱼|鲸鲸|小肥鱼|鱼鱼|主播)?[，,~\s]*我是谁(?:呀|啊|呢)?[，,~\s]*(?:阿鲸|大肥鱼|鲸鲸|小肥鱼|鱼鱼|主播)?[？?！!~～\s]*$)/u;
const SCHOOL_CONTEXT_FALSE_POSITIVE=/阅读理解|完形填空|课文|文章.{0,4}上下文|段落.{0,4}上下文|联系上下文(?:理解|猜词|填空|解释)/u;
export function asksViewerContext(text){
  const value=norm(text);
  if(!value||value.length>90||SCHOOL_CONTEXT_FALSE_POSITIVE.test(value))return false;
  return VIEWER_CONTEXT_ASK.test(value);
}

// V50 观众询问来访天数/陪伴时长检测（「我来多少天了」「我们认识几天了」「我陪你多久了」「这是我第几次来」）。
const VISIT_TENURE_ASK=/(?:我(?:在?(?:这(?:儿|里|个直播间)?|直播间|深海))?(?:已经|一共|总共|都|断断续续|差不多)?(?:来|到|进|看|陪|蹲|守|打卡|签到)(?:了|过|你|阿鲸|鲸鲸|大肥鱼|主播|直播间?|这(?:儿|里|个直播间)?)?.{0,6}(?:多少天|几天|多久|多长时间)|(?:咱们?|咱俩|我们|我(?:跟|和)(?:你|阿鲸|鲸鲸|大肥鱼|主播))(?:已经|一共|都)?(?:认识|相识|相遇|相伴).{0,6}(?:多少天|几天|多久|多长时间)|(?:今天|这)(?:是|算)?我(?:(?:来(?:直播间|这儿|这里)?|看你|陪你)(?:的)?第\s*[几多少]+\s*(?:天|次|回)|第\s*[几多少]+\s*(?:天|次|回)(?:来|到|进|看|陪))|我(?:在?(?:这(?:儿|里|个直播间)?|直播间))?(?:一共|总共|已经|都)?来(?:过|了)\s*[几多少]+\s*(?:次|回|天)(?:了|啦|呀|吗|呢)?)/u;
const VISIT_TENURE_FALSE_POSITIVE=/(?:你|主播|阿鲸|大肥鱼|今天|今晚|本场)(?:已经)?(?:开?播|直播|营业)了?(?:多久|多长时间|几个小时)|来(?:例假|大姨妈|事了|北京|上海|广州|深圳|杭州|成都|武汉|重庆|南京|西安|长沙|公司|学校|医院|中国)/u;
export function asksVisitTenure(text){
  const value=norm(text);
  if(!value||value.length>80||CRISIS.test(value)||VISIT_TENURE_FALSE_POSITIVE.test(value))return false;
  return VISIT_TENURE_ASK.test(value);
}

// V50 观众给直播间/阿鲸提建议检测（「给你提个建议…」「建议你以后…」「希望直播间能…」），排除观众向阿鲸求个人建议（「面试求建议」）。
const VIEWER_SUGGESTION=/(?:给(?:你|主播|阿鲸|鲸鲸|大肥鱼|鱼鱼|直播间)?提(?:一?[个点条些])?(?:小|真诚的)?(?:建议|意见|想法)|我(?:给(?:你|主播|阿鲸|直播间)?)?(?:有|提)(?:一?[个点条])?(?:小)?(?:建议|意见)|^(?:阿鲸|鲸鲸|大肥鱼|主播)?[，,~\s]*(?:提个|有个|说个)(?:小)?(?:建议|意见)|建议(?:你|主播|阿鲸|鲸鲸|大肥鱼|鱼鱼|直播间|以后|下次|多|少|把|加个?|增加|改|换|调)|希望(?:(?:你|主播|阿鲸|鲸鲸|大肥鱼|鱼鱼|直播间)[，,\s]*(?:以后|下次|后面|往后)?|(?:以后|下次))(?:能|可以|能够|多|少|加个?|增加|改进|优化|换个?|学)|(?:要是|如果)(?:你|主播|阿鲸|直播间)(?:以后|下次)?(?:能|可以|有|会).{1,26}就好了|(?:以后|下次|直播间)(?:能不能|可不可以|可以)(?:加个?|增加|加上|弄个|做个|改进|优化|多唱|多跳)|(?:字幕|背景|声音|语速|音量|灯光|画面|歌单|点歌|看板|特效)(?:能不能|可不可以|建议|最好)(?:调|改|换|放大|缩小|慢一?点|快一?点|亮一?点|暗一?点|大一?点|小一?点|优化))/u;
const ASK_FOR_SELF_ADVICE=/(?:给(?:我|俺|孩子|朋友)|帮(?:我|俺)|求(?:个|点)?|有没有(?:什么|啥)|能给(?:我|点))(?:一?[个点条些好])?(?:建议|意见|办法|主意)|怎么(?:准备|复习|面试|选|办).{0,8}建议/u;
export function isViewerSuggestion(text){
  const value=norm(text);
  if(!value||value.length>160||CRISIS.test(value))return false;
  if(ASK_FOR_SELF_ADVICE.test(value)&&!/给(?:你|主播|阿鲸|鲸鲸|大肥鱼|直播间)提/u.test(value))return false;
  return VIEWER_SUGGESTION.test(value);
}

// V54 对标高在线直播间【大肥鱼的鱼缸】最高优流失拦截：观众发弹幕抱怨「怎么不读我的回复？」「怎么不回我」「看不见我吗」「把我漏了」「没礼物都不回吗」时，5 秒内得不到回应就会划走；直接走最高优单人插队（仅次于危机与榜首大哥），绝不拼进多人合集或排在慢队列后面。
const IGNORED_COMPLAINT=/(?:(?:怎么|咋|为什么|为啥|干嘛|都)(?:也|一直|半天|老是|还|总)?(?:不|没)(?:读|念|回|理|搭理|看|翻牌?)(?:我(?:的?(?:回复|弹幕|评论|话|消息|问题|信))?|咱(?:们)?)|(?:看不见|看不到|无视|忽略|跳过|漏掉?|漏看|漏了)我(?:吗|呀|啊|了|的?(?:弹幕|回复|评论|话|信))?|把我(?:给)?(?:漏|跳过|无视|忽略|忘)(?:了|掉)|(?:读|念|回|看)(?:一下|一念|一眼)?我(?:的)?(?:弹幕|回复|评论|消息)|(?:不刷礼物|没刷礼物|不送礼|没礼物|白嫖|没关注|不关注)(?:就|都)?不(?:回|理|读|念|看)(?:我|人)?)/u;
const THIRD_PARTY_IGNORED=/(?:老板|领导|主管|客户|同事|前任|男朋友|女朋友|对象|老公|老婆|相亲|暗恋|喜欢的人|他|她|室友|朋友|闺蜜|爸|妈|家里|老师|导师|HR|面试官)[^，,。！？!?]{0,8}(?:不回|不理|没回|无视|看不见)/iu;
// 2026-11-20 晚场: K.K.「还有你不回我上一条」 was not caught (nor 「你没回我刚才那条」「我上一条你还没回」「不回我是吧」).
const IGNORED_COMPLAINT_MORE=/(?:^|你|阿鲸|主播|还|又|都|也|就)(?:还|又|都|也|就)?(?:不|没)(?:回|回复|回答|理|搭理|念|读)(?:我|咱)(?!们?(?:的?)?(?:消息|微信|电话))|(?:我的?)?(?:上一?条|刚才(?:那条|说的|问的|问你的|跟你说的|的)?|刚刚(?:那条|问的|问你的|说的)?|前面(?:那条|问的)|之前(?:那条|问的))(?:弹幕|问题|话|评论)?你?(?:还|都|也)?(?:没|不)(?:回|回复|回答|理|念|读|看)|没人(?:理|回|搭理)我/u;
export function isIgnoredComplaint(text){
  const value=norm(text);
  if(!value||value.length>70||CRISIS.test(value)||THIRD_PARTY_IGNORED.test(value))return false;
  return IGNORED_COMPLAINT.test(value)||IGNORED_COMPLAINT_MORE.test(value);
}

/** 'crisis' | 'task' | 'sad' | 'newcomer' | 'hello' | 'banter' | 'question' | 'chat' */
export function letterKind(text){
  const value=norm(text);
  if(!value)return 'chat';
  if(CRISIS.test(value))return 'crisis';
  const route=routeCapability(value);
  if(route.kind!=='capability'||route.id!=='mailbox')return 'task';
  if(SAD.test(value)&&!ABOUT_HER.test(value))return 'sad';
  if(NEWCOMER.test(value)&&value.length<=30)return 'newcomer';
  if(CALL_HELLO.test(value)||HELLO.test(value.replace(CALL,'')))return 'hello';
  if(value.length<=20&&BANTER.test(value)&&(ABOUT_YOU.test(value)||value.length<=6)&&!ADVICE.test(value)&&!/推荐|哪里|哪个|电影|剧集|歌单/u.test(value))return 'banter';
  // 2026-11-18: a line in another language (「こんにちは」「안녕하세요」) is answered aloud in that language, on its own:
  // it ranks as a question, never as chat that a shared line sweeps up.
  return QUESTION.test(value)||detectSpeechLanguage(value)?'question':'chat';
}

// Playful chat (你好可爱, 笨鱼, 夸夸我) is where her character shows: close behind a question.
const KIND_WEIGHT={crisis:3,sad:1.2,newcomer:.9,task:.4,question:.3,banter:.28,chat:.25,hello:-.4};
export function vipRankBonus(vipInfo){
  if(!vipInfo)return 0;
  const rank=Number(vipInfo.rank)||0;
  if((vipInfo.pinned&&vipInfo.pinnedTier==='top1')||rank===1)return 2.25;
  if(rank===2)return 2.05;
  if(rank===3)return 1.9;
  if(rank>=4&&rank<=10)return Number((1.7-(rank-4)*.04).toFixed(2));
  return 1.3;
}

/**
 * A letter's place in a busy queue (InteractionQueue's `priority`): what kind of letter it is, and
 * how long it has waited: a letter a few seconds old is still on everyone's screen; one about to
 * expire has usually lost its moment, though a sad one keeps most of its weight.
 * V50/V51: all-stream ranked gift supporters (VIP #1 > #2 > #3 > #4..10 > #11+) and context-recall requests receive immediate priority focus.
 */
export function letterPriority(event,{ageMs=0,heard=null,vip=null}={}){
  const kind=letterKind(event?.text),age=Math.max(0,ageMs)/1000;
  const vipInfo=vip?.lookup?.(event)||null;
  // 2026-11-19 粉丝团: a badge holder's letter goes ahead of a stranger's newcomer letter, never ahead of a gift supporter's.
  const vipBonus=Math.max(vipRankBonus(vipInfo),fanClubBonus(fanLevelOf(event)));
  const complaintBonus=isIgnoredComplaint(event?.text)?1.45:0;
  const contextBonus=asksViewerContext(event?.text)?.95:(asksVisitTenure(event?.text)||isViewerSuggestion(event?.text)?.65:0);
  return KIND_WEIGHT[kind]+vipBonus+complaintBonus+contextBonus+Math.min(age,12)/12*.6-Math.max(0,age-30)/15*(kind==='sad'||kind==='crisis'?.3:.8)+(heard&&event&&!heard.has(event)?UNHEARD_BONUS:0)
    -(kind==='sad'||kind==='crisis'||!heard?.recent?0:Math.min(REPEAT_CAP,Math.max(0,heard.recent(event)-REPEAT_FREE)*REPEAT_STEP));
}

const identity=message=>message.viewerKey?`v:${message.viewerKey}`:`n:${norm(message.user)}`;
// 还没被回到过的人先回 (2026-11-10): in a busy room a viewer she has not answered yet this show goes ahead of one
// she has: being answered once is what makes a newcomer stay, a second answer to the same person can wait.
// The size is tuned on the offline replays (tools/rehearsal/replay.mjs); the turn rules below still apply.
export const UNHEARD_BONUS=.35;
/** The viewers she has answered this show: mark(messages) after a plan, has(message) for the priority. */
// 一个人不占满全场 (2026-11-16 复盘: one viewer had 38% of the comments and was answered faster than anyone else).
// After two answers within five minutes, each further answer lowers that viewer's place by REPEAT_STEP (at most
// REPEAT_CAP), so others waiting go first; with nobody else waiting they are still answered. Hard days never wait.
export const REPEAT_FREE=2,REPEAT_STEP=.15,REPEAT_CAP=.6,REPEAT_WINDOW_MS=5*60000;
export function createHeardViewers({max=5000,now=()=>Date.now()}={}){
  const heard=new Set(),times=new Map();
  return {recent(message,windowMs=REPEAT_WINDOW_MS){const list=message?times.get(identity(message)):null;if(!list)return 0;const t=now();return list.filter(at=>t-at<windowMs).length;},
    mark(messages){const t=now();for(const message of Array.isArray(messages)?messages:[]){if(!message)continue;if(heard.size>=max)heard.delete(heard.values().next().value);const key=identity(message);heard.add(key);const list=(times.get(key)||[]).filter(at=>t-at<REPEAT_WINDOW_MS);list.push(t);times.delete(key);times.set(key,list.slice(-12));while(times.size>max)times.delete(times.keys().next().value);}},has:message=>!!message&&heard.has(identity(message)),size:()=>heard.size};
}
const sayable=message=>{const info=nameInfo(message.user);return info.kind==='name'?info.say:'';};
function distinctViewers(list){const seen=new Set();return list.filter(message=>{const key=identity(message);if(seen.has(key))return false;seen.add(key);return true;});}

// Turns (rehearsals 2026-11-07): with hard days first, two sad letters shared nearly every model line and
// ordinary questions went unanswered (1 of 80); making the last kind wait one turn was not enough, because
// a roll call or a welcome came in between. Now a kind that took several of the last answers steps back,
// and a kind whose letters have waited long without a turn steps up; a crisis never waits.
// `history`: the kinds planned so far in this busy spell, oldest first, as {pool, at}.
// Tuned on an offline replay of the 100-viewer script (output/ajing-v31/burst/simulate.mjs).
export const TURNS=Object.freeze({recent:4,share:.6,starveMs:30000,starveMax:1.5});
function turnAdjustment(option,history,now){
  const recent=history.slice(-TURNS.recent).filter(turn=>turn.pool===option.pool).length;
  const lastAt=[...history].reverse().find(turn=>turn.pool===option.pool)?.at;
  const oldest=Math.max(0,...option.messages.map(message=>now-(message.receivedAt??now)));
  // How long its letters have waited without a turn (the replay favoured this over the time since its last turn).
  const waited=lastAt===undefined?oldest:Math.min(now-lastAt,oldest);
  return Math.min(TURNS.starveMax,waited/TURNS.starveMs)-TURNS.share*recent;
}
/**
 * What to answer next from the queue's candidates (already in queue order):
 *   {kind:'single', messages}            one letter (or the old partition group), the model as before;
 *   {kind:'rollcall'|'welcome', messages} one local line naming several viewers;
 *   {kind:'roundup', messages}           two or three viewers' letters, one model line naming each.
 * single: a quiet room, a crisis, a task (writing, an exam), or nothing better to group.
 */
export function planBatch(messages,{busy=false,now=Date.now(),fallback=list=>list.slice(0,1),history=[],heard=null,vip=null}={}){
  const list=Array.isArray(messages)?messages.filter(message=>message&&typeof message.text==='string'):[];
  if(!list.length)return {kind:'single',messages:[]};
  if(!busy)return {kind:'single',messages:fallback(list)};
  const typed=list.map(message=>({message,kind:letterKind(message.text),value:letterPriority(message,{ageMs:now-(message.receivedAt??now),heard,vip})}));
  const crisis=typed.find(item=>item.kind==='crisis');
  if(crisis)return {kind:'single',pool:'crisis',messages:[crisis.message]};
  const isVipItem=item=>Boolean(vip?.isVip?.(item.message));
  const isComplaintItem=item=>isIgnoredComplaint(item.message.text);
  const isContextItem=item=>asksViewerContext(item.message.text)||asksVisitTenure(item.message.text)||isViewerSuggestion(item.message.text);
  const isDedicated=item=>isVipItem(item)||isComplaintItem(item)||isContextItem(item);
  const options=[];
  // A shared local line gets the not-yet-answered bonus by the share of its viewers she has not answered.
  const unheard=group=>heard&&group.length?UNHEARD_BONUS*group.filter(message=>!heard.has(message)).length/group.length:0;
  const hellos=distinctViewers(typed.filter(item=>item.kind==='hello'&&!isDedicated(item)).map(item=>item.message));
  if(hellos.length>=2){
    const oldest=Math.max(...hellos.map(message=>now-(message.receivedAt??now)))/1000;
    options.push({kind:'rollcall',pool:'hello',messages:hellos.slice(0,6),value:.3*Math.min(5,hellos.length)+(oldest>20?.4:0)+unheard(hellos.slice(0,6))});
  }
  const newcomers=distinctViewers(typed.filter(item=>item.kind==='newcomer'&&!isDedicated(item)).map(item=>item.message));
  if(newcomers.length>=2)options.push({kind:'welcome',pool:'newcomer',messages:newcomers.slice(0,4),value:.9+.35*Math.min(4,newcomers.length)+unheard(newcomers.slice(0,4))});
  for(const item of typed){
    if(isDedicated(item))options.push({kind:'single',pool:isVipItem(item)?'vip':isComplaintItem(item)?'complaint':'context',messages:[item.message],value:item.value});
    else if(item.kind==='task'||item.kind==='newcomer'&&newcomers.length<2)options.push({kind:'single',pool:item.kind,messages:[item.message],value:item.value});
  }
  // Sad letters: one at a time while there is one; two people having a hard time share a line, each
  // spoken to on their own. Plain chat: two or three viewers in one line.
  for(const kinds of [['sad'],['banter','question','chat']]){
    const pool=typed.filter(item=>kinds.includes(item.kind)&&!isDedicated(item)).sort((a,b)=>b.value-a.value);
    if(!pool.length)continue;
    const seen=new Set(),eligible=[];
    for(const item of pool){const key=identity(item.message);if(seen.has(key)||!sayable(item.message)||norm(item.message.text).length>30||ADVICE.test(norm(item.message.text)))continue;seen.add(key);eligible.push(item);}
    // V32: after the most pressing letter, a shared line alternates jabs/compliments with questions while both wait,
    // so neither starves the other (offline replay: banter first took questions to 5% at 0.75 a second).
    const picked=eligible.length?[eligible.shift()]:[];
    while(picked.length<(kinds[0]==='sad'?2:3)&&eligible.length){const last=picked.at(-1).kind==='banter';let at=eligible.findIndex(item=>(item.kind==='banter')!==last);if(at<0)at=0;picked.push(eligible.splice(at,1)[0]);}
    const name=kinds[0]==='sad'?'sad':'chat';
    if(picked.length>=2)options.push({kind:'roundup',pool:name,messages:picked.map(item=>item.message),value:picked[0].value+.25*(picked.length-1),...(picked.filter(item=>item.kind==='banter').length>=2?{banter:true}:{})});
    else options.push({kind:'single',pool:name,messages:[pool[0].message],value:pool[0].value});
  }
  const turns=Array.isArray(history)?history.filter(turn=>turn&&typeof turn.pool==='string'&&Number.isFinite(turn.at)):[];
  for(const option of options){
    const adj=turnAdjustment(option,turns,now);
    option.value+=(option.pool==='vip'||option.pool==='complaint')?Math.max(0,adj):adj;
  }
  // A lone hello in a busy room waits for company (or for the room to quieten).
  if(!options.length)return {kind:'single',messages:fallback(list)};
  options.sort((a,b)=>b.value-a.value);
  const {kind,pool,messages:chosen,banter}=options[0];
  // V42 同人连发多句: a single letter takes its viewer's other plain chat letters along (at most VIEWER_BUNDLE_MAX).
  if(kind==='single'&&chosen.length===1&&pool!=='crisis'){
    const key=viewerChatKey(chosen[0]);
    if(key){const others=list.filter(message=>message!==chosen[0]&&viewerChatKey(message)===key&&letterKind(message.text)!=='crisis').slice(0,VIEWER_BUNDLE_MAX-1);if(others.length)return {kind,pool,messages:[chosen[0],...others].sort((a,b)=>list.indexOf(a)-list.indexOf(b))};}
  }
  return {kind,pool,messages:chosen,...(banter?{banter}:{})};
}

const PERIOD=hour=>hour<5?'night':hour<11?'morning':hour<14?'noon':hour<18?'day':hour<23?'evening':'night';
const HELLO_OPEN={morning:'早啊',noon:'中午好',day:'下午好',evening:'晚上好',night:'这么晚还在'};
const pick=(list,seed)=>list[Math.abs(seed)%list.length];
// "小林、阿杰、豆豆，还有两位": four names at most; viewers whose names cannot be said are counted.
function sayNames(messages,max=4){
  const names=[...new Set(messages.map(sayable).filter(Boolean))],shown=names.slice(0,max),rest=messages.length-shown.length;
  const count=['','一','两','三','四','五','六','七','八','九'][rest]||String(rest);
  if(!shown.length)return rest>1?`${count}位海友`:'这位海友';
  return rest>0?`${shown.join('、')}，还有${count}位`:shown.join('、');
}

/** One local line for several hellos, cheers and check-ins. */
export function rollCallLine(messages,{hour=new Date().getHours(),seed=0}={}){
  const texts=messages.map(message=>norm(message.text)),names=sayNames(messages),period=PERIOD(hour);
  const cheer=texts.some(text=>/6{2,}|好耶|耶/u.test(text)),laugh=texts.some(text=>/哈{2,}|h{3,}|嘿嘿|嘻嘻/iu.test(text)),checkin=texts.some(text=>/打卡|签到|报到|冒泡|冒个泡/u.test(text));
  const extra=[cheer?'666收到':'',checkin?'打卡都记上了':'',laugh?'笑这么开心，捡到钱了？':''].filter(Boolean).join('，');
  const open=period==='night'?`${names}，${HELLO_OPEN.night}？`:`${HELLO_OPEN[period]}，${names}！`;
  const end=extra.endsWith('？')?'':'。';
  const close=pick(extra?[`${extra}${end}`,end?`${extra}，坐稳了。`:`${extra}`]:['都看见了，找个位置坐。','都看见了，信一封封来。','来了就坐，信箱今天挺热闹。'],seed);
  return {text:`${open}${close}`,emotion:'happy',gesture:'wave',voiceStyle:'lively',source:'local-rollcall',replyTo:messages.map(message=>message.id)};
}

/**
 * One local welcome for two or more newcomers: what the room is, and how to join in.
 * 2026-11-19 一键回复 (audience-greeter.js WELCOME_CHOICES): it ends on a 1-or-2 question; `choice` is that question,
 * for the page to catch the answers once the line has been said.
 */
export function welcomeLine(messages,{seed=0}={}){
  const names=sayNames(messages),index=Math.abs(seed)%2,choice=WELCOME_CHOICES.find(item=>item.id===(index?'talent-box':'chat-box')); // 2026-11-21: chat first, no 听歌 question
  const text=[
    `${names}，第一次来？欢迎！这儿是深海信箱，弹幕当信写，本鲸挑着回。${choice.ask}`,
    `欢迎新来的${names}！这里是本鲸的深海工作室，想聊什么直接发。${choice.ask}`,
  ][index];
  return {text,emotion:'happy',gesture:'wave',voiceStyle:'lively',source:'local-welcome',replyTo:messages.map(message=>message.id),choice};
}

/**
 * 已读 for the stage: who is waiting for an answer, newest first, names only (never what they wrote).
 * Shown only when several viewers are waiting; null otherwise.
 */
export function readReceipts(pending,{min=3,max=4,now=null,maxAgeMs=240000}={}){
  const waiting=distinctViewers((Array.isArray(pending)?pending:[]).filter(event=>event&&event.status!=='active'&&event.origin!=='demo'&&(!Number.isFinite(now)||!Number.isFinite(event.receivedAt)||now-event.receivedAt<=maxAgeMs)).sort((a,b)=>(b.receivedAt??0)-(a.receivedAt??0)));
  if(waiting.length<min)return null;
  const names=[...new Set(waiting.map(sayable).filter(Boolean))].slice(0,max);
  return {names,count:waiting.length};
}

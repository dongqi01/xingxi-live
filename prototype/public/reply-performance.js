import { ACTION_BY_ID, EMOTION_TO_EXPRESSION } from './character-catalog.js';

// This module only selects a finite body performance. Call it once when the
// matching audio starts; it must never start a timer, TTS, viseme or money event.
// Must match lib/engine.mjs REPLY_MOVES (money, food, sleep and story props are never picked by the model).
const MODEL_MOVES = new Set(['ponder','shrug','arms_cross','face_cover','eye_roll','cheer','shy_sway','finger_heart','bow','listen','present','stretch','spout','rub_eyes','desk_slap']);
const REQUESTS = [
  {id:'listen',pattern:/侧耳(?:听信|倾听)?|认真听(?:信|我说)/u},
  {id:'ponder',pattern:/托(?:一下)?腮(?:思考)?/u},
  {id:'bow',pattern:/鞠(?:一个|个|一下)?躬(?:致谢)?/u},
  {id:'cheer',pattern:/握拳(?:加油)?|加油(?:动作|手势)/u},
  {id:'finger_heart',pattern:/比(?:一个|个|一下|下)?(?:爱)?心/u},
  {id:'shy_sway',pattern:/害羞扭扭|害羞(?:的)?(?:动作|表演)/u},
  {id:'present',pattern:/摊手介绍|介绍(?:的)?(?:动作|手势)/u},
  {id:'shrug',pattern:/无奈摊手|耸(?:一下)?肩/u},
  {id:'stretch',pattern:/伸(?:一个|个|一下)?懒腰/u},
  { id: 'wave', pattern: /挥(?:一挥|挥|一下|下)?手|招(?:一招|招|一下|下)?手/u },
  { id: 'arms_cross', pattern: /抱(?:一下|下)?臂|抱(?:一下)?胳膊|(?:双手)?抱胸/u },
  { id: 'face_cover', pattern: /捂(?:一下|下)?脸/u },
  { id: 'eye_roll', pattern: /翻(?:一个|个|一下|下)?白眼/u },
  { id: 'desk_slap', pattern: /拍(?:一下|下)?桌(?:子)?/u },
  { id: 'calculator', pattern: /(?:掏出?|拿出?|按|用)(?:一[个台]|个|台|一下)?计算器|计算器(?:动作|演示|展示)/u },
  { id: 'count_money', pattern: /数(?:一下|下)?钱|点(?:一下|下)?钞|数钞票/u },
  { id: 'read_letter', pattern: /(?:读|念|抽)(?:一封|一下|这封|那封|封|个|下)?(?:信件|信)(?!号|息|任|用)/u },
  { id: 'spout', pattern: /喷(?:一下|下)?水(?:花)?/u },
  { id: 'desk_rest', pattern: /趴(?:一下|一会儿?|下)?(?:在)?桌(?:子)?(?:上)?/u },
  { id: 'rub_eyes', pattern: /揉(?:一揉|揉|一下|下)?眼(?:睛)?/u },
  {id:'eat',pattern:/吃(?:一口|口|个|顿)?饭|开饭|干饭/u},
  {id:'serve_coffee',pattern:/(?:给我|帮我)?(?:递|倒|端|冲|泡)(?:一|个|杯|上)*咖啡/u},
  { id: 'kick_box', pattern: /踢(?:一脚|一下|下)?(?:泡面(?:纸)?箱|纸箱|箱子)/u },
  { id: 'nod', pattern: /点(?:一点|点|一下|下)?头/u },
  { id: 'talk', pattern: /说话(?:动作|试演|演示|展示)/u },
  { id: 'opening', pattern: /开场(?:动作|试演|演示|展示)|开场起身/u },
  { id: 'goodbye', pattern: /告别(?:动作|试演|演示|展示)|收工(?:动作|试演|演示|展示)/u },
];
const PREFIX = /^(?:(?:阿鲸|鲸鱼娘|你|请问|请|麻烦|拜托|给我|帮我|给大家|让大家看|让我看看|让我看|我想看|我想让|想让|我要看|想看|可以|能否|可否|能|要|来|做|表演|演示|试演|展示|试着|试试|一下|一遍|一个|个|再|先|现在|立刻|马上|那|好|帮忙)\s*)*$/u;
const SUFFIX = /^(?:(?:动作|表情|模式|试演|演示|展示|给我看看|给大家看看|让我看看|让我看|一下|一遍|试试|看看|吧|呗|呀|啊|哦|啦|呢|好吗|好不好|可以吗|行吗|嘛|吗)\s*)*$/u;
const NEGATIVE = /不要|别|不用|不许|不准|禁止|停止|不能|不必|不想|不需要|无需|莫/u;
const INFORMATION = /什么意思|是什么意思|含义|定义|怎么写|怎么读|怎么翻译|为什么|有什么区别|的时候|意味着|代表什么/u;
const EXPRESSIVE = /请|麻烦|拜托|给我|帮我|让我看|我想看|想看|能|可以|可否|表演|演示|试演|展示|来|做|要/u;
const normalise = text => text.normalize('NFKC').replace(/能不能/gu, '能').replace(/可不可以/gu, '可以').replace(/[“”「」『』"']/gu, '').trim();
const clauses = text => normalise(text).split(/[，,。！？!?；;\n]+|但是|(?<!不)但|而是|然后|接着/u).map(part => part.trim()).filter(Boolean);

function selectedMessages(reply, messages) {
  if (!Array.isArray(messages)) return [];
  let candidates = messages.slice(0, 30).filter(message => message && typeof message.text === 'string');
  if (Array.isArray(reply.replyTo)) {
    const ids = new Set(reply.replyTo.filter(id => typeof id === 'string' || typeof id === 'number').map(String));
    candidates = candidates.filter(message => message.id != null && ids.has(String(message.id)));
  }
  return candidates.map(message => message.text.slice(0, 600));
}

function inspectRequest(clause, definition) {
  const match = definition.pattern.exec(clause);
  if (!match) return null;
  const prefix = clause.slice(0, match.index).trim();
  const suffix = clause.slice(match.index + match[0].length).trim();
  const denied = NEGATIVE.test(prefix) || /(?:不用|不要|不需要|不必|取消|算了|免了|别做)(?:了|吧|啊|呀)?$/u.test(suffix);
  if (denied) return { id: definition.id, denied: true };
  if (INFORMATION.test(clause) || !PREFIX.test(prefix)) return null;
  if (!SUFFIX.test(suffix) && !EXPRESSIVE.test(prefix)) return null;
  return { id: definition.id, index: match.index, denied: false };
}

function requestedSleep(clause) {
  if (NEGATIVE.test(clause) || INFORMATION.test(clause)) return false;
  // A casual goodnight, tired reply or model-generated emotion never enables
  // persistent sleep. Only an explicitly requested pretend-sleep demonstration.
  return /^(?:(?:阿鲸|你|请|麻烦|给我|帮我|来|做|可以|能|让我看|我想看|一个|个|一下)\s*)*(?:演示|展示|表演|试演)(?:一下|一个|个|一遍)?睡(?:觉|着)(?:的)?(?:表情|动作|模式)?(?:吧|吗|好吗)?$/u.test(clause) ||
    /^(?:(?:阿鲸|你|请|麻烦|给我|可以|能)\s*)*(?:装|假装)睡(?:觉|着)?(?:给我看看|一下|吧|吗)?$/u.test(clause) ||
    /^(?:(?:阿鲸|你|请|麻烦|给我|帮我|来|做|一个|个)\s*)*睡(?:觉|着)(?:表情|动作|试演|演示|展示)(?:给我看看|看看|一下|吧|吗)?$/u.test(clause);
}

// V27: the face follows what she says, using more of the sixteen drawn faces.
// Smug lines keep the 得意 face; real joy, gratitude, comfort, puzzlement and
// money panic each get their own. Unknown emotions keep the catalogue mapping.
const SMUG = /那是|当然|厉害吧|小意思|识货|算你|哼|本鲸/u;
const JOY = /哈哈|嘿嘿|好耶|太好了|开心|高兴/u;
const CONGRATS = /恭喜|祝贺|行啊你|可以啊|不错啊|牛啊|真行|真棒|太棒|好样的|生日快乐|替你高兴|熬出头|厉害|太好了|真不容易|发光/u;
const GOOD_NEWS = /考上|上岸|脱单|升职|加薪|offer|中奖|被夸|生日|好消息|结婚|毕业|通过了|过了考试|瘦了|减肥成功|转正|录取|涨工资/iu;
const SAD = /没人|难过|伤心|孤单|一个人|不开心|哭|生病|病了|医院|打点滴|住院|被裁|裁员|失业|没上岸|没考上|落榜|挂科|委屈|焦虑|难受|想家|走了|去世|失恋|分手|好累|压力|睡不着|失眠|失败|没人陪|有个人陪|寂寞|想哭|空落落/u;
const FAREWELL = /晚安|拜拜|再见|下线|下播了|去睡|睡了|先撤|走了|我先走|去上班|晚上见|明天见/u;
const SEE_OFF = /晚安|去吧|明天见|睡吧|拜拜|再见|回见|路上慢点|早点睡|晚上见|留着灯/u;
const FOND = /喜欢你|爱你|想你|抱抱|贴贴|宝贝/u;
const THANKED = /谢谢|收到|记住你|记住了/u;
const CARED = /注意身体|保重身体|别太累|不要太累|别累着|别太拼|休息(?:一下|一会儿?|会儿?|下)|歇(?:一会儿?|会儿?|一下)|辛苦(?:了|啦)|累不累|累了吧|累坏了|早点休息|多喝水/u;
const CARE_THANKS = /谢谢|谢啦|多谢|关心|撑得住|还好|不累|没事/u;
// V29 陪加班、陪学习: a viewer still at work or at their books (加班、还在上班、通宵、赶工、熬夜写代码、
// 复习、写作业、备考、刷题, and the slang: 搬砖、996、值班、写论文、做实验、考证) whose answer
// keeps them company gets a coffee handed to the camera.
// Finished, cancelled or her own work, an all-night game, a request for cheering (the fist
// pump below) or an answer sending them to bed stays ordinary chat.
const GRINDING = /加班|加着班|还在(?:上班|公司|工位|干活|忙|改|赶|写|做|学|复习|刷题)|在上班|上着班|还没下班|(?:上|值)夜班|通宵|赶(?:工|稿|活|进度|方案|报告|论文|作业|ddl|due)|熬夜(?:写|改|做|赶|学|复习|加班|干活|工作|画|剪)|(?:写|敲|改)(?:代码|bug|论文|方案|报告)|复习|写作业|做作业|备考|刷题|考研|考证|期末周|考试周|背单词|自习|(?:在|正在|还在)学习|搬砖|(?:在|正在|还在)打工|打工中|996|值班|(?:写|改)论文|(?:做|跑)实验/iu;
const GRIND_OVER = /(?:(?<!得)不|没|别|无需|不用|不必|免)(?:有|用|再|在|想|要|必|去)?(?:加班|上班|通宵|赶工|熬夜|复习|写作业|做作业|备考|刷题|学习|搬砖|打工|值班|写论文|做实验)|(?:加|上|值)完(?:了)?班|下班了|(?:复习|作业|题|代码|稿|活|工|班|论文|实验)(?:都|也|终于)?(?:写|做|刷|赶|干|改|加|跑)?完|(?:写|做|刷|赶|干|改|复习|考)完|考(?:过|上)了|上岸了|你(?:们|也|今天|今晚|晚上|还|在|要|得|会|天天|经常)*(?:加班|上班|通宵|熬夜|复习|备考|刷题)|(?:加班|上班|通宵|熬夜|复习|备考|刷题|学习)(?:了)?(?:吗|么|嘛|没|不)$|通宵(?:打|玩|看|追|蹦|开黑|游戏|唱)/iu;
const KEEP_COMPANY = /咖啡|热(?:茶|水|牛奶)|陪|一起|你(?:写|忙|干|学|改|做|刷|算|敲)你的|辛苦|加油|撑住|慢慢来|加班|上班|夜班|通宵|赶工|赶稿|熬|代码|复习|作业|备考|刷题|考研|考试|论文|ddl/iu;
const SEND_TO_BED = /快(?:点)?(?:去)?睡|赶(?:紧|快)(?:去)?睡|去睡觉|睡觉去|别熬了|不许熬|不要熬了/u;
const FONDNESS = /喜欢|爱你|关注|晚安|欢迎|可爱/u;
const PANIC = /房租|电费|房东|没钱|欠着|穷|等等等等/u;
const AMAZED = /哇|真的假的|天呐|好厉害|太厉害/u;
// V31 round 2.
const COMFORT = /陪你|陪着|我在|在这儿|听着|想说就说|说说|抱抱|别怕|辛苦了|难受|委屈|心疼|揪心|别急|慢慢|缓缓|熬人|空落落|不丢人|不等于|不怪你|会好的|好起来|没事的|先歇|先瘫着|别硬撑/u;
// V32: 「菜」 alone is a dish (「推荐个下饭的菜」 got the deadpan shrug); only 菜鸡/好菜/太菜 is a jab.
const TEASED = /笨鱼|胖鱼|丑|跑调|难听|笨蛋|傻|菜鸡|好菜|真菜|太菜/u;
const REFUSE = /^(?:不骂|少来|想得美|才懒得|不给|不行|没门|休想)/u;
const ROLE = /^(?:扮演|角色扮演)\s*[:：]/u;
const ROLE_STRICT = /严厉|教导主任|班主任|训话|骂人|凶/u;
const ROLE_TIRED = /很累|累瘫|累死|下班|打工人|加班/u;
const NEWCOMER = /第一次来|新来的|新人|刚刷到|刚来|潜水|这是干嘛|这是干什么|这是什么直播|干嘛的直播间|有人吗/u;
const INTRODUCE = /点歌|点舞|回信|信箱|写信/u;
const COAX = /哄哄我|哄我|摸摸头|摸头|抱抱|贴贴|安慰我|求安慰/u;
const PRAISE_ME = /夸夸我|夸我|说句好听的|说点好听的|求夸/u;
// She calls herself 本鲸 all the time: only the cocky words, not her name, make a calm line smug.
const NEUTRAL_SMUG = /那是|当然|厉害吧|小意思|识货|算你|哼/u;
const DEADPAN = /行吧|无语|又来|啧|随便你|……$/u;
export function expressionFor(reply = {}, heard = []) {
  const said = typeof reply.text === 'string' ? reply.text : '', asked = heard.join(' ');
  switch (reply.emotion) {
    case 'happy': return CONGRATS.test(said) ? 'E14' : SMUG.test(said) ? 'E05' : JOY.test(said) ? 'E14' : 'E05';
    case 'shy': return THANKED.test(said) && FONDNESS.test(asked) ? 'E16' : 'E04';
    case 'thinking': return /[?？]|吗|几|多少|为什么|怎么/u.test(asked) ? 'E13' : 'E11';
    case 'warm': return 'E12';
    case 'surprised': return PANIC.test(said) ? 'E07' : AMAZED.test(said) ? 'E15' : 'E07';
    // 2026-11-15 复盘: a third of the lines were 'neutral' and all wore the calm face. A line that asks back gets the
    // puzzled face, a cocky one the smug face; the rest stay calm.
    case 'neutral': return DEADPAN.test(said) ? 'E02' : NEUTRAL_SMUG.test(said) ? 'E05' : /[?？]\s*$/u.test(said) ? 'E13' : 'E01';
    default: return Object.hasOwn(EMOTION_TO_EXPRESSION, reply.emotion) ? EMOTION_TO_EXPRESSION[reply.emotion] : 'E01';
  }
}

function result(actionId, expressionId) {
  return { expressionId, actionId, simulation: actionId === 'count_money' };
}

// V32 一句话换表情 (live-room review 2026-11-08): one face held for a whole line looks pasted on. When a line
// opens with a short beat of its own — 「哈？」「可爱？」「真的假的？」「等等等等——」, or 「……」/「哼」 when she
// is caught out by a compliment — that beat gets its own face and the line's face comes in with the next
// sentence: puzzled, then smug; flustered, then deadpan. The turn is where the caption reaches the end of
// the opening (openingTurn), so it follows the voice.
const OPENING_END = /……|——|[。！？!?]/u;
/** Index just after a short opening beat (at most six characters before its mark), or -1. */
export function openingTurn(text) {
  const value = typeof text === 'string' ? text : '';
  // Leading dots or a dash belong to the beat: 「……哦。」 is one beat.
  const lead = /^[\s…—~～。！？!?]*/u.exec(value)[0].length;
  const match = OPENING_END.exec(value.slice(lead));
  if (!match) return -1;
  let end = lead + match.index + match[0].length;
  while (end < value.length && /[。！？!?…—~～]/u.test(value[end])) end++;
  const opening = value.slice(0, end).replace(/[\s\p{P}\p{S}]/gu, '');
  // Only a beat: the rest of the line has to say something.
  if (opening.length > 6 || value.slice(end).replace(/[\s\p{P}\p{S}]/gu, '').length < 4) return -1;
  return end;
}
const BEAT_AMAZED = /^(?:哇|天呐|天哪|我的天|好家伙)/u;
const BEAT_FLUSTER = /^(?:等等|完了|糟了|啊这)/u;
const BEAT_CAUGHT = /^(?:……|哼|少来|才没|才不)/u;
function openingFace(said, asked, emotion, mainFace) {
  if (openingTurn(said) < 0) return null;
  const head = said.slice(0, openingTurn(said));
  let face = null;
  // 「考上了？」 at good news is delight, not doubt: the starry eyes, then the smile.
  if (BEAT_AMAZED.test(head) || GOOD_NEWS.test(asked) && !SAD.test(asked) && /[？?！!]/u.test(head)) face = 'E15';
  else if (BEAT_FLUSTER.test(head)) face = 'E07';
  // Caught out by a compliment: the blush first, the composure after.
  else if (BEAT_CAUGHT.test(head) && /可爱|好看|漂亮|好听|喜欢你|爱你|夸/u.test(asked) && emotion !== 'shy') face = 'E04';
  // 「哈？」「诶？」「可爱？」「跑调？」: a puzzled look at what she just read.
  else if (/[？?]/u.test(head)) face = 'E13';
  return face && face !== mainFace ? face : null;
}
/** A selected performance with its opening beat: the opening face first, `then` the line's own face. */
function withOpening(plan, reply, texts) {
  if (!plan || ['local-care', 'local-boundary', 'local-firewall'].includes(reply.source)) return plan;
  const said = typeof reply.text === 'string' ? reply.text : '';
  // Someone having a hard time keeps the one gentle face throughout.
  if (plan.expressionId === 'E12' || SAD.test(texts.join(' '))) return plan;
  const face = openingFace(said, texts.join(' '), reply.emotion, plan.expressionId);
  return face ? { ...plan, expressionId: face, then: { expressionId: plan.expressionId } } : plan;
}

export function selectReplyPerformance({ reply = {}, messages = [] } = {}) {
  reply = reply && typeof reply === 'object' ? reply : {};
  const plan = choosePerformance(reply, messages);
  // An explicitly requested action keeps its own face.
  return plan.requested ? (({ requested, ...rest }) => rest)(plan) : withOpening(plan, reply, selectedMessages(reply, messages));
}

function choosePerformance(reply, messages) {
  const texts = selectedMessages(reply, messages);
  const segments = texts.flatMap(clauses);
  const expression = expressionFor(reply, texts);
  const denied = new Set();
  const requests = [];
  for (let order = 0; order < segments.length; order++) {
    const clause = segments[order];
    if (requestedSleep(clause)) requests.push({ id: 'desk_rest', expression: 'E10', order, index: 0 });
    for (const definition of REQUESTS) {
      const request = inspectRequest(clause, definition);
      if (request?.denied) denied.add(request.id);
      else if (request) requests.push({ ...request, order });
    }
  }
  // A negative request wins within this batch; never resurrect it from an old
  // gesture or another selected viewer's otherwise compatible command.
  const explicit = requests.sort((a, b) => a.order - b.order || a.index - b.index).find(request => !denied.has(request.id));
  if (explicit) return { ...result(explicit.id, explicit.expression ?? ACTION_BY_ID[explicit.id].recommendedExpression), requested: true };

  // Only a bare "大肥鱼！" or calling her fat earns the crossed arms; the pet name
  // in front of a real question is accepted (research 2026-11-05).
  const teasing = texts.some(text => /大肥鱼/u.test(text) && !/(?:叫我|说我|我被叫|他们叫我|别|不要).{0,8}大肥鱼/u.test(text) && (text.replace(/大肥鱼|小肥鱼|肥鱼/gu, '').replace(/[\s\p{P}\p{S}]/gu, '').length <= 3 || /胖|好肥|体重|几斤/u.test(text)));
  const noAnger = segments.some(clause => /(?:不要|别|不用|不许|不准).{0,8}(?:炸毛|生气|发火)/u.test(clause));
  if (teasing && !noAnger && !denied.has('arms_cross')) return result('arms_cross', 'E03');

  const arithmetic = texts.some(text => /\d+(?:\.\d+)?\s*(?:[+\-*/×÷xX]|加|减|乘以?|除以?)\s*[-+]?\d/u.test(text));
  if (reply.source === 'local-fact' && (reply.topic === 'math' || reply.topic == null) && arithmetic && !denied.has('calculator')) {
    return result('calculator', expression);
  }

  // V31: 「主播晚上好」「大家好」「我来了」 are greetings too.
  const greeting = texts.some(text => /^(?:(?:阿鲸|主播|大家|各位|姐姐|鲸鲸|大肥鱼)[，,\s]*)?(?:你好|大家好|早上好|晚上好|中午好|下午好|早安|哈喽|嗨|hello|hi|再见|拜拜|下次见|我来了|来了|来啦|报到|新人报到)[呀啊啦哦!！。,.，~\s]*$/iu.test(text.trim()));
  const compliment = texts.some(text => /(?:你|阿鲸|声音).{0,5}(?:好看|可爱|漂亮|好萌|好听)|(?:好可爱|真漂亮|声音好听)/u.test(text));
  const gesture = reply.gesture;
  if (gesture === 'wave' && greeting && !denied.has('wave')) return result('wave', expression);
  // V31: a greeting answered with a greeting waves even when the model picked a nod.
  if (greeting && /你好|晚上好|早上好|来啦|欢迎|晚安|来了/u.test(typeof reply.text === 'string' ? reply.text : '') && !denied.has('wave')) return result('wave', expression);
  if (gesture === 'blush' && compliment && !denied.has('face_cover')) return result('face_cover', expression);
  // Celebrate stays a small proud nod. Mentioning money, gifts, profit, salary
  // or even a model-generated income claim can never produce count_money.
  // V27: a few content beats get a matching small action — a tsundere "哼/才不"
  // crosses her arms, a puzzled answer puts a hand on her chin, real amazement
  // makes the blowhole spout. Everything else keeps the quiet talk/nod.
  const said = typeof reply.text === 'string' ? reply.text : '', asked = texts.join(' ');
  if (/(?:^|[，。！!？?…])(?:哼|才不|才没|谁稀罕)/u.test(said) && ['happy', 'shy', 'neutral'].includes(reply.emotion) && !denied.has('arms_cross')) return result('arms_cross', expression);
  if (reply.emotion === 'thinking' && /[?？]|吗|怎么|为什么|几|推荐|有没有|哪/u.test(asked) && !denied.has('ponder')) return result('ponder', expression);
  // V31: insulted (笨鱼, 丑, 跑调) and she shrugs it off with the deadpan face; a flat refusal (不骂, 想得美) crosses her arms.
  if (TEASED.test(asked) && ['neutral', 'happy'].includes(reply.emotion) && !denied.has('shrug')) return result('shrug', 'E02');
  if (REFUSE.test(said) && ['neutral', 'happy'].includes(reply.emotion) && !denied.has('arms_cross')) return result('arms_cross', expression);
  // V32 阿鲸判案: the verdict comes with a slap on the desk, the smug face.
  if (texts.some(text => /^(?:阿鲸|主播|法官)?[，,\s]*(?:判案|断案|评理|评评理|给我评评理|帮我评(?:评)?理|你来评(?:评)?理|阿鲸法官|请法官|升堂)/u.test(text.normalize('NFKC').trim())) && /本庭|判决|宣判|判你|罚/u.test(said) && !denied.has('desk_slap')) return result('desk_slap', 'E05');
  // V31: in role play the strict teacher slaps the desk and the worn-out worker slumps on it.
  if (texts.some(text => ROLE.test(text) && ROLE_STRICT.test(text)) && !denied.has('desk_slap')) return result('desk_slap', 'E03');
  if (texts.some(text => ROLE.test(text) && ROLE_TIRED.test(text)) && !denied.has('desk_rest')) return result('desk_rest', 'E06');
  if (reply.emotion === 'surprised' && AMAZED.test(said) && !PANIC.test(said) && !denied.has('spout')) return result('spout', expression);
  // V27 night (emotional-value replay): good news answered with congratulations
  // gets a fist pump, a goodbye a small wave back, fondness answered shyly a shy
  // sway, and a request for encouragement the fist pump too. Each needs both the
  // viewer's words and her answer, so ordinary chat keeps its quiet talk/nod.
  if (GOOD_NEWS.test(asked) && !SAD.test(asked) && CONGRATS.test(said) && !denied.has('cheer')) return result('cheer', expression);
  if (FAREWELL.test(asked) && SEE_OFF.test(said) && !denied.has('wave')) return result('wave', expression);
  // V29: the coffee goes with the gentle face, whatever the wording of the answer.
  const grinding = segments.some(clause => GRINDING.test(clause) && !GRIND_OVER.test(clause));
  if (grinding && !/加(?:个|点)?油|打气|鼓励/u.test(asked) && KEEP_COMPANY.test(said) && !SEND_TO_BED.test(said) && !denied.has('serve_coffee')) return result('serve_coffee', 'E12');
  // V28: a viewer caring for her ("注意身体""别太累""辛苦了""累不累") answered with thanks gets the
  // shy sway; the shy face when she is shy, the warm thank-you face otherwise.
  if (CARED.test(asked) && CARE_THANKS.test(said) && !denied.has('shy_sway')) return result('shy_sway', reply.emotion === 'shy' ? 'E04' : 'E16');
  if (FOND.test(asked) && reply.emotion === 'shy' && !denied.has('shy_sway')) return result('shy_sway', expression);
  if (/加(?:个|点)?油|打气|鼓励/u.test(asked) && /加油/u.test(said) && !denied.has('cheer')) return result('cheer', reply.emotion === 'happy' ? 'E14' : expression);
  // V31 round 2 (eight in ten replies nodded): a few more moments get a body to match.
  // Someone having a hard time, answered with company: she leans in and listens, the gentle face.
  if (SAD.test(asked) && !GOOD_NEWS.test(asked) && ['warm', 'tired', 'neutral'].includes(reply.emotion) && COMFORT.test(said) && !denied.has('listen')) return result('listen', 'E12');
  // A newcomer, or anyone asking what this room is, answered with what it offers: the presenting hand.
  if (NEWCOMER.test(asked) && INTRODUCE.test(said) && !denied.has('present')) return result('present', reply.emotion === 'happy' ? 'E14' : expression);
  // Asked to be coaxed, patted or hugged, and she goes along: the shy sway.
  if (COAX.test(asked) && !NEGATIVE.test(said.slice(0, 4)) && !denied.has('shy_sway')) return result('shy_sway', reply.emotion === 'shy' ? 'E04' : 'E12');
  // Asked to be praised, and she does: the hand points to them, a smile.
  if (PRAISE_ME.test(asked) && !denied.has('present')) return result('present', 'E14');
  // 2026-11-15 复盘: the body action the model picked for this line, where she would otherwise just nod or talk.
  if (MODEL_MOVES.has(reply.move) && ACTION_BY_ID[reply.move] && !denied.has(reply.move)) {
    return result(reply.move, expression === 'E01' ? ACTION_BY_ID[reply.move].recommendedExpression ?? expression : expression);
  }
  const defaultAction = gesture === 'nod' || gesture === 'celebrate' ? 'nod' : 'talk';
  const actionId = !denied.has(defaultAction) ? defaultAction : !denied.has('talk') ? 'talk' : !denied.has('nod') ? 'nod' : 'idle';
  return result(actionId, expression);
}

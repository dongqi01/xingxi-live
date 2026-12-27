// Original rehearsal scripts. Stage metadata never belongs in spoken text.
// Durations are editorial estimates, not measured audio or an execution clock.
const freeze = value => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};
const beat = (id, text, pauseAfterMs, emotion, gesture, delivery) =>
  ({id, text, pauseAfterMs, emotion, gesture, delivery});

const ORIGINAL_BITS = freeze([
  {
    id: 'ajing-work-button', title: '下班按钮', theme: '打工', source: 'original-script',
    estimatedDurationSec: 43,
    beats: [
      beat('setup', '今天本鲸给工作室装了个下班按钮，特别大。', 300, 'happy', 'nod', '认真介绍，重音只落在“特别大”'),
      beat('question', '六点一到，本鲸按下去。它问：确定下班吗？', 350, 'neutral', 'nod', '按钮问句用公事公办的语气，不模仿真人'),
      beat('save', '我说确定。它又问：是否保存未完成的工作？', 450, 'thinking', 'think', '前半句干脆；后半句稍慢，先不露笑意'),
      beat('reveal', '本鲸点保存。按钮立刻变成了：明天继续。', 850, 'surprised', 'shrug', '“明天继续”四字落稳，停顿留给反应'),
      beat('realize', '这东西不负责下班。它负责把今天，复制到明天。', 900, 'neutral', 'shrug', '低一点、平说，不主动解释笑点'),
      beat('turn', '所以本鲸把它换成了门铃。工作要进来，先敲门。', 800, 'happy', 'cheer', '先平静，最后一句略得意；动作只做一次'),
      beat('tag', '当然，敲了也不一定开。本鲸可能在吃饭。', 700, 'warm', 'nod', '轻轻收尾，不大笑、不补音效'),
    ],
  },
  {
    id: 'ajing-todo-notebook', title: '待办本的第一天', theme: '拖延', source: 'original-script',
    estimatedDurationSec: 42,
    beats: [
      beat('setup', '本鲸买了个漂亮的待办本，准备告别拖延。', 300, 'happy', 'nod', '有一点对新本子的期待，别装幼童'),
      beat('first', '第一项：研究怎样高效使用待办本。', 400, 'neutral', 'nod', '像认真汇报，节奏整齐'),
      beat('second', '第二项：给第一项挑一支合适的笔。', 500, 'thinking', 'think', '一本正经地把任务变复杂'),
      beat('third', '第三项：等笔到了，再开始第一项。', 850, 'neutral', 'shrug', '最后四字落稳，留一点空白'),
      beat('ready', '现在快递都到齐了，本鲸终于可以开始了。', 450, 'happy', 'cheer', '短暂振作，不能提前演出反转'),
      beat('reveal', '结果本子太厚，被本鲸拿去垫了桌脚。', 950, 'surprised', 'shrug', '低声承认自己的小失误，不嘲笑观众'),
      beat('tag', '它确实让生活稳定了。是桌子不晃的那种稳定。', 850, 'warm', 'nod', '前半句认真，后半句轻轻补刀后结束'),
    ],
  },
]);

// V32 (live-room review 2026-11-08): the stream had three bits, enough for one evening. Thirteen more original
// bits, same rules: her own small life (房东, 停电, 信箱, 深海邻居, 加班, 早起, 夜宵, 网购, 下雨, 做饭, 记账, 周一),
// self-mocking, never about viewers, never asking for anything. A topic vote offers two to four bits
// (comedy-show.js createComedyVote) and the viewer page accepts exactly COMEDY_BITS as its options
// (lib/live-hub.mjs), so COMEDY_BITS stays the three-bit menu; COMEDY_LIBRARY holds all sixteen, and
// getComedyBit and 「开麦：话题」 reach every one. topicChoices() picks a rotating menu from the library.
const MORE_COMEDY_BITS = freeze([
  {
    id: 'ajing-landlord-rules', title: '房东的三条规定', theme: '房东', source: 'original-script',
    estimatedDurationSec: 43,
    beats: [
      beat('setup', '房东今天在本鲸门上贴了三条新规定。', 300, 'neutral', 'nod', '像念通知，平平地开头'),
      beat('one', '第一条：晚上十点以后，不许在屋里唱歌。', 350, 'neutral', 'nod', '一本正经地照念'),
      beat('two', '第二条：不许在屋里吐泡泡，泡泡会漏到楼上去。', 400, 'thinking', 'think', '念到“漏到楼上”稍微停顿，像在琢磨'),
      beat('three', '第三条：房租，每月一号，准时。', 850, 'neutral', 'shrug', '三个短句一顿一顿，最后两个字落稳'),
      beat('reveal', '前两条字都写得歪歪扭扭，只有第三条，是红笔写的，还描了两遍。', 950, 'surprised', 'shrug', '前半句轻描淡写，“描了两遍”放慢'),
      beat('turn', '本鲸也拿出红笔，在日历上把一号圈了起来。', 650, 'happy', 'cheer', '有点赌气的认真，动作只做一次'),
      beat('tag', '圈完才发现，从那天起，本鲸再也不敢翻日历了。', 750, 'warm', 'nod', '轻轻自嘲收尾，不卖惨'),
    ],
  },
  {
    id: 'ajing-candle-letter', title: '停电写情书', theme: '停电', source: 'original-script',
    estimatedDurationSec: 39,
    beats: [
      beat('setup', '工作室又停电了，本鲸摸黑点了一根蜡烛。', 300, 'neutral', 'nod', '平静交代处境，不抱怨'),
      beat('one', '烛光一晃一晃，信纸上的字都像在跳舞。', 350, 'warm', 'nod', '稍微放软，带一点浪漫'),
      beat('two', '本鲸心想，这么有气氛，干脆写封情书练练手。', 400, 'happy', 'nod', '有点得意的小主意'),
      beat('three', '刚写三行，蜡烛滴了两滴，正好滴在“喜欢”两个字上。', 850, 'surprised', 'shrug', '“正好”稍重，后面留白'),
      beat('reveal', '现在这句话读起来是：我很，你。', 950, 'neutral', 'shrug', '原样平念，别解释笑点'),
      beat('tag', '其实这样也挺好。空着的地方，让收信的人自己填，本鲸嘴硬，正好不用写。', 750, 'warm', 'nod', '嘴硬地圆回来，最后半句小声'),
    ],
  },
  {
    id: 'ajing-letter-loop', title: '没有地址的信', theme: '怪信', source: 'original-script',
    estimatedDurationSec: 41,
    beats: [
      beat('setup', '昨天信箱里来了一封怪信，信封上没名字，也没地址。', 300, 'thinking', 'think', '像讲一件小悬案'),
      beat('open', '拆开一看，里面就一行字：请务必回信。', 400, 'neutral', 'nod', '“请务必回信”用一本正经的口气'),
      beat('reply', '本鲸很负责，认真写好回信，装回同一个信封，投进了信箱。', 850, 'happy', 'nod', '理直气壮，节奏整齐'),
      beat('reveal', '今天一开门，信箱里又来了一封怪信。', 900, 'surprised', 'shrug', '“又来了”三个字放慢'),
      beat('turn', '拆开一看：请务必回信。下面还多了一行：写得不错。', 750, 'thinking', 'think', '前半句重复，后半句忍住不笑'),
      beat('tag', '行吧，本鲸跟自己通了一晚上信。至少这位笔友，从来不迟回。', 750, 'warm', 'nod', '温柔收尾，略带自嘲'),
    ],
  },
  {
    id: 'ajing-octopus-neighbor', title: '热心的章鱼', theme: '章鱼邻居', source: 'original-script',
    estimatedDurationSec: 44,
    beats: [
      beat('setup', '隔壁新搬来一只章鱼，人挺好，就是太热心了。', 300, 'neutral', 'nod', '像跟朋友聊邻居八卦'),
      beat('one', '本鲸说要搬个箱子，他一下就伸过来八只手。', 350, 'happy', 'nod', '“八只手”稍强调'),
      beat('two', '箱子搬完，本鲸跟他道谢，他八只手一起来握。', 400, 'thinking', 'think', '有点哭笑不得'),
      beat('three', '握完手，本鲸的工作室已经被他顺手打扫了一遍。', 450, 'surprised', 'shrug', '惊讶但不夸张'),
      beat('four', '连本鲸藏在柜子后面的泡面，都被他码得整整齐齐。', 850, 'surprised', 'shrug', '“整整齐齐”慢一点'),
      beat('turn', '本鲸决定，把泡面藏到他够不着的地方。', 750, 'happy', 'cheer', '下定决心的小得意'),
      beat('tag', '找了一下午。深海里，没有章鱼够不着的地方。', 800, 'neutral', 'shrug', '平平说出结论，不加笑'),
    ],
  },
  {
    id: 'ajing-hermit-crab', title: '寄居蟹看房', theme: '寄居蟹邻居', source: 'original-script',
    estimatedDurationSec: 39,
    beats: [
      beat('setup', '楼下的寄居蟹又在看房了，这个月已经第三次。', 300, 'neutral', 'nod', '像在汇报邻居动态'),
      beat('one', '第一个壳，他嫌太小，转个身都费劲。', 350, 'neutral', 'nod', '学他挑剔的口气，但不模仿真人'),
      beat('two', '第二个壳，他嫌太大，晚上睡觉有回声。', 400, 'thinking', 'think', '“有回声”稍微停一下'),
      beat('three', '第三个壳大小正好，他住进去，满意得不得了。', 850, 'happy', 'nod', '替他高兴，铺垫反转'),
      beat('reveal', '本鲸过去一看，那是本鲸上个月扔掉的咖啡杯。', 950, 'surprised', 'shrug', '“咖啡杯”落稳'),
      beat('tag', '现在他天天来问，还有没有同款。为了邻居的房源，本鲸只好每天喝一杯。', 750, 'warm', 'nod', '无奈又纵容地收尾'),
    ],
  },
  {
    id: 'ajing-desk-lamp', title: '会催人睡觉的台灯', theme: '加班', source: 'original-script',
    estimatedDurationSec: 35,
    beats: [
      beat('setup', '加班到半夜，本鲸的台灯先撑不住了，一闪一闪的。', 300, 'neutral', 'nod', '有点困的语气'),
      beat('one', '本鲸拍了它一下，它亮了。', 350, 'happy', 'nod', '短句，小小得意'),
      beat('two', '过了十分钟，它又开始闪。本鲸又拍了一下。', 400, 'thinking', 'think', '耐心快用完'),
      beat('three', '拍到第五次，本鲸终于明白了，它不是坏了。', 850, 'thinking', 'think', '恍然大悟前的停顿'),
      beat('reveal', '它是在提醒本鲸：该睡了。', 900, 'surprised', 'shrug', '“该睡了”轻轻落下'),
      beat('turn', '本鲸很听劝，关灯睡觉。', 600, 'happy', 'nod', '干脆利落'),
      beat('tag', '第二天客户来催稿，本鲸说：台灯不让写。', 750, 'neutral', 'shrug', '理直气壮地甩锅，别笑场'),
    ],
  },
  {
    id: 'ajing-five-alarms', title: '五个闹钟', theme: '早起', source: 'original-script',
    estimatedDurationSec: 41,
    beats: [
      beat('setup', '本鲸定了五个闹钟，决心明天一定早起。', 300, 'happy', 'cheer', '信心满满'),
      beat('one', '第一个响了，本鲸说：还早。', 350, 'neutral', 'nod', '迷迷糊糊'),
      beat('two', '第二个响了，本鲸说：再睡五分钟。', 350, 'neutral', 'nod', '更迷糊一点'),
      beat('three', '第三个响了，本鲸翻了个身，把它调成了静音。', 450, 'thinking', 'shrug', '一本正经地交代罪行'),
      beat('four', '第四个响了，本鲸已经想不起来，自己为什么要早起。', 850, 'thinking', 'think', '真诚地困惑'),
      beat('reveal', '第五个响的时候，本鲸已经在吃午饭了。那是本鲸定的饭点闹钟。', 950, 'surprised', 'shrug', '前半句平，后半句揭底'),
      beat('tag', '所以今天本鲸只准时了一次，是吃饭。', 750, 'warm', 'nod', '坦然认了，轻轻收'),
    ],
  },
  {
    id: 'ajing-midnight-snack', title: '戒夜宵', theme: '夜宵', source: 'original-script',
    estimatedDurationSec: 41,
    beats: [
      beat('setup', '本鲸宣布，从今晚开始，戒夜宵。', 300, 'happy', 'cheer', '郑重宣布'),
      beat('one', '十一点，本鲸饿了，喝了一杯水。', 350, 'neutral', 'nod', '咬牙坚持'),
      beat('two', '十二点，本鲸更饿了，又喝了一杯水。', 400, 'neutral', 'nod', '同样句式，稍慢'),
      beat('half', '十二点半，本鲸认真思考了一个问题：喝水，算不算吃夜宵。', 450, 'thinking', 'think', '一本正经地钻牛角尖'),
      beat('three', '一点钟，本鲸打开柜子，只是想看看泡面还在不在。', 850, 'thinking', 'think', '“只是想看看”心虚地说'),
      beat('reveal', '它在。它一直都在。它看起来特别需要被煮一下。', 950, 'surprised', 'shrug', '三个短句越说越动摇'),
      beat('tag', '所以本鲸没有破戒。本鲸只是，帮了它一个忙。', 750, 'warm', 'nod', '嘴硬到底，理直气壮'),
    ],
  },
  {
    id: 'ajing-storage-box', title: '收纳箱', theme: '网购', source: 'original-script',
    estimatedDurationSec: 39,
    beats: [
      beat('setup', '本鲸在网上买了个收纳箱，准备把工作室收拾整齐。', 300, 'happy', 'nod', '对整洁生活的期待'),
      beat('one', '快递到了，收纳箱装在一个大纸箱里。', 350, 'neutral', 'nod', '平铺直叙'),
      beat('two', '大纸箱里还塞满了泡沫，生怕它磕着碰着。', 400, 'thinking', 'think', '开始察觉不对'),
      beat('three', '本鲸拆完一看，收纳箱是空的，纸箱和泡沫堆了半屋子。', 850, 'surprised', 'shrug', '“半屋子”稍重'),
      beat('reveal', '现在本鲸需要一个更大的收纳箱，来装这些包装。', 950, 'thinking', 'shrug', '认真得有点荒唐'),
      beat('tag', '已经下单了。希望它别再装在纸箱里寄过来。', 750, 'warm', 'nod', '轻轻许愿，结束'),
    ],
  },
  {
    id: 'ajing-sea-umbrella', title: '海底的伞', theme: '下雨', source: 'original-script',
    estimatedDurationSec: 41,
    beats: [
      beat('setup', '天气预报说今天有大雨，提醒大家出门带伞。', 300, 'neutral', 'nod', '像在复述新闻'),
      beat('one', '本鲸认真想了想，翻出了一把伞。', 350, 'thinking', 'think', '认真准备的样子'),
      beat('shoes', '还特意换了双不怕湿的鞋，把窗户也关得严严实实。', 400, 'happy', 'nod', '越准备越起劲'),
      beat('two', '撑开往工作室门口一站，很有出门的感觉。', 850, 'happy', 'nod', '有点享受这份仪式感'),
      beat('reveal', '然后本鲸想起来，工作室在海底。', 950, 'surprised', 'shrug', '“海底”两个字落稳'),
      beat('turn', '雨下得再大，落到这儿，也就是多了一点水。', 700, 'neutral', 'shrug', '平静地接受现实'),
      beat('tag', '但伞本鲸还是撑着。有些仪式感，跟天气没关系。', 750, 'warm', 'nod', '嘴硬又温柔'),
    ],
  },
  {
    id: 'ajing-recipe-amount', title: '适量是多少', theme: '做饭', source: 'original-script',
    estimatedDurationSec: 39,
    beats: [
      beat('setup', '本鲸今天学做番茄炒蛋，照着菜谱一步一步来。', 300, 'happy', 'nod', '认真开工'),
      beat('one', '菜谱说：盐适量。本鲸不知道适量是多少，就放了一点点。', 400, 'thinking', 'think', '照本宣科'),
      beat('two', '菜谱说：糖少许。本鲸想，少许比适量少，就放了半点点。', 400, 'thinking', 'think', '自己发明的逻辑，说得很笃定'),
      beat('three', '菜谱说：火候自己把握。本鲸把握了，把握得很稳。', 850, 'neutral', 'nod', '“很稳”稍得意'),
      beat('reveal', '稳稳地，糊了。', 1000, 'surprised', 'shrug', '四个字，慢、轻'),
      beat('tag', '本鲸决定给菜谱写封投诉信。它什么都说适量，就是不说适量是多少。', 750, 'neutral', 'shrug', '委屈的嘴硬'),
    ],
  },
  {
    id: 'ajing-ledger-egg', title: '账本上的鸡蛋', theme: '记账', source: 'original-script',
    estimatedDurationSec: 38,
    beats: [
      beat('setup', '本鲸开始记账了，每一笔都老老实实写下来。', 300, 'happy', 'nod', '认真宣布'),
      beat('one', '周一，泡面一包。周二，泡面一包。周三，还是泡面一包。', 400, 'neutral', 'nod', '同样的节奏念三遍'),
      beat('two', '记到周五，本鲸发现，账本比本鲸吃得还单调。', 850, 'thinking', 'think', '恍然大悟'),
      beat('three', '周六本鲸咬咬牙，给泡面加了个蛋。', 850, 'happy', 'cheer', '下了很大的决心'),
      beat('reveal', '账本上终于出现了新的一行：鸡蛋，奢侈。', 950, 'surprised', 'shrug', '“奢侈”郑重地说'),
      beat('tag', '记账真有用。它让本鲸知道，一个蛋，就能开心一整天。', 750, 'warm', 'nod', '开心地收尾，不卖惨'),
    ],
  },
  {
    id: 'ajing-monday-mirror', title: '镜子里的周一', theme: '周一', source: 'original-script',
    estimatedDurationSec: 42,
    beats: [
      beat('setup', '周一早上，本鲸站在镜子前面，准备给自己打打气。', 300, 'happy', 'nod', '元气满满'),
      beat('one', '本鲸说：新的一周，新的开始，冲！', 400, 'happy', 'cheer', '用力喊出口号'),
      beat('two', '镜子里的本鲸，慢慢打了个哈欠。', 850, 'neutral', 'shrug', '平平地说，像旁白'),
      beat('three', '本鲸又说：这周一定把信全回完，一封都不拖！', 400, 'happy', 'cheer', '再鼓一次劲'),
      beat('four', '镜子里的本鲸点了点头，眼睛却已经闭上了一半。', 850, 'thinking', 'think', '察觉不妙'),
      beat('reveal', '然后镜子里的本鲸，翻了个身，又睡着了。', 950, 'surprised', 'shrug', '“又睡着了”放轻'),
      beat('tag', '算了，本鲸先去回信。镜子里那位，就让她睡到周二吧。', 750, 'warm', 'nod', '大度地放过自己'),
    ],
  },
]);
// V32: 「省字计划」 (a joke about burning tokens) is retired: under the operator's lucky rule (2026-11-07) she
// never jokes about being an AI. The library is the two original bits and the thirteen V32 ones.
export const COMEDY_LIBRARY = freeze([...ORIGINAL_BITS, ...MORE_COMEDY_BITS]);
// The three-bit starter menu (the 开麦 show's own list and fallback); the topic vote itself rotates through the
// library with topicChoices().
export const COMEDY_BITS = freeze([ORIGINAL_BITS[0], MORE_COMEDY_BITS.find(bit => bit.id === 'ajing-landlord-rules'), ORIGINAL_BITS[1]]);

export const COMEDY_SHOWS = freeze([{
  id: 'ajing-after-hours', title: '阿鲸下班开麦', source: 'original-script',
  bitIds: COMEDY_BITS.map(bit => bit.id), fallbackBitId: 'ajing-work-button',
  topicVoteDurationMs: 20000, reactionVoteDurationMs: 12000,
  reactionOptions: [{id: 'funny', label: '好笑'}, {id: 'cold', label: '冷'}],
  durationBasis: 'editorial-estimate',
}]);

// The exact same text/style is used for prewarming and the actual rating close.
// Vote outcomes describe observed counts, never presumed audience approval.
export const COMEDY_CLOSINGS = freeze([
  {id:'no-votes',text:'这轮还没收到评价。本鲸先把稿子收好，下一段再试试。',feedback:'还没有收到评价'},
  {id:'tie',text:'一半觉得好笑，一半觉得冷。正好，海底空调省电了。',feedback:'好笑与冷票数相同'},
  {id:'funny',text:'这回接住啦。本鲸记下这个节奏，下次继续磨。',feedback:'好笑票更多'},
  {id:'cold',text:'收到，有点冷。本鲸先改稿，不把空调费算你们头上。',feedback:'冷票更多'},
].map(item=>({...item,source:'comedy-original',emotion:'warm',gesture:'nod',voiceStyle:'gentle'})));

export function getComedyClosing(result){
  const id=result?.outcome==='tie'?'tie':result?.outcome==='winner'&&['funny','cold'].includes(result.winnerId)?result.winnerId:'no-votes';
  return {...COMEDY_CLOSINGS.find(item=>item.id===id)};
}

const bits = new Map(COMEDY_LIBRARY.map(bit => [bit.id, bit]));
const copy = value => JSON.parse(JSON.stringify(value));
export function getComedyBit(id) { return bits.has(id) ? copy(bits.get(id)) : null; }

/**
 * A topic menu of `count` bits from the whole library: the selected bit first, then the bits not performed
 * lately in library order, then the least recent of those (`recent`: performed ids, oldest first).
 */
export function topicChoices(selectedId, {recent = [], count = 3} = {}) {
  const ids = COMEDY_LIBRARY.map(bit => bit.id), played = (Array.isArray(recent) ? recent : []).filter(id => bits.has(id));
  const first = bits.has(selectedId) ? [selectedId] : [];
  const fresh = ids.filter(id => !first.includes(id) && !played.includes(id));
  const stale = [...new Set(played)].filter(id => !first.includes(id)).sort((a, b) => played.lastIndexOf(a) - played.lastIndexOf(b));
  return [...first, ...fresh, ...stale].slice(0, Math.max(2, Math.min(4, count)));
}

const aliases = new Map([
  ['下班按钮', 'ajing-work-button'], ['打工', 'ajing-work-button'], ['下班', 'ajing-work-button'],
  ['待办本的第一天', 'ajing-todo-notebook'], ['待办本', 'ajing-todo-notebook'], ['拖延', 'ajing-todo-notebook'],
  // V32 library bits: the title and a topic word or two each.
  ['房东的三条规定', 'ajing-landlord-rules'], ['房东', 'ajing-landlord-rules'], ['房租', 'ajing-landlord-rules'],
  ['停电写情书', 'ajing-candle-letter'], ['停电', 'ajing-candle-letter'], ['情书', 'ajing-candle-letter'],
  ['没有地址的信', 'ajing-letter-loop'], ['怪信', 'ajing-letter-loop'], ['信箱', 'ajing-letter-loop'],
  ['热心的章鱼', 'ajing-octopus-neighbor'], ['章鱼', 'ajing-octopus-neighbor'], ['邻居', 'ajing-octopus-neighbor'],
  ['寄居蟹看房', 'ajing-hermit-crab'], ['寄居蟹', 'ajing-hermit-crab'], ['看房', 'ajing-hermit-crab'],
  ['会催人睡觉的台灯', 'ajing-desk-lamp'], ['台灯', 'ajing-desk-lamp'], ['加班', 'ajing-desk-lamp'],
  ['五个闹钟', 'ajing-five-alarms'], ['闹钟', 'ajing-five-alarms'], ['早起', 'ajing-five-alarms'],
  ['戒夜宵', 'ajing-midnight-snack'], ['夜宵', 'ajing-midnight-snack'], ['泡面', 'ajing-midnight-snack'],
  ['收纳箱', 'ajing-storage-box'], ['网购', 'ajing-storage-box'], ['快递', 'ajing-storage-box'],
  ['海底的伞', 'ajing-sea-umbrella'], ['下雨', 'ajing-sea-umbrella'], ['雨伞', 'ajing-sea-umbrella'],
  ['适量是多少', 'ajing-recipe-amount'], ['做饭', 'ajing-recipe-amount'], ['菜谱', 'ajing-recipe-amount'],
  ['账本上的鸡蛋', 'ajing-ledger-egg'], ['记账', 'ajing-ledger-egg'], ['账本', 'ajing-ledger-egg'],
  ['镜子里的周一', 'ajing-monday-mirror'], ['周一', 'ajing-monday-mirror'], ['星期一', 'ajing-monday-mirror'],
]);

/** Only explicit, fully matched known commands. No arbitrary text becomes a script. */
export function resolveComedyCommand(input) {
  if (typeof input !== 'string' || input.length > 160) return null;
  const text = input.normalize('NFKC').trim().replace(/[。！!]+$/u, '')
    .replace(/^(?:阿鲸[，,\s]*)?(?:请\s*)?/u, '');
  const match = /^(?:下班开麦|开麦|来(?:一)?段脱口秀|脱口秀|讲(?:个)?段子)(?:\s*[:：]?\s*(.*))?$/u.exec(text);
  if (!match) return null;
  const query = (match[1] || '').trim();
  const bitId = query ? aliases.get(query.toLowerCase()) : null;
  if (query && !bitId) return null;
  return {kind: 'comedy', showId: 'ajing-after-hours', bitId: bitId || null, requiresSelection: !bitId};
}

import {mindustryPresentation} from './mindustry-presentation.js';
import {getShortTheatreClip} from './short-theatre-library.js';
import {getStageClip} from './stage-clips.js';
import {buildTalentStageCues} from './talent-stage-cues.js';
import {arrivalLine} from './arrivals.js';
import {hintLine} from './show-rotation.js';
// Read-only projection of the existing live frame. No polling, clocks, invented
// viewers, game inference, prices, or account usage estimates belong here.
const record = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const format = value => value === null ? '—' : value.toLocaleString('en-US');
const segmenter = new Intl.Segmenter('zh-CN', {granularity: 'grapheme'});
function plain(value) {
  return typeof value === 'string' ? value.slice(0, 2000).normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f]/g, ' ')
    .replace(/\s+/gu, ' ').trim() : '';
}
function short(value, limit = 28) {
  const text = plain(value), parts = Array.from(segmenter.segment(text), part => part.segment);
  return parts.length > limit ? parts.slice(0, limit - 1).join('') + '…' : text;
}
function captionPreview(frame) {
  const source = typeof frame.subtitle === 'string' ? frame.subtitle : '';
  const offset = Number.isInteger(frame.subtitleOffset) && frame.subtitleOffset >= 0 && frame.subtitleOffset < source.length ? frame.subtitleOffset : 0;
  // A UTF-16 speech cursor must not split an emoji or a combining sequence.
  let start = 0;
  for (const part of segmenter.segment(source)) { if (part.index > offset) break; start = part.index; }
  return short(source.slice(start) || frame.caption, 26);
}
export const STAGE_GOAL_LADDER = Object.freeze([600, 1500, 3000]);
export function nextStageGoal(gained, goal) {
  if (gained === null || goal === null || !(goal > 0)) return null;
  for (const step of STAGE_GOAL_LADDER) if (step < goal && gained < step) return step;
  return goal;
}
function storyModel(input) {
  const state = record(input), earned = count(state.earned), goal = count(state.goal), completed = count(state.completed), balance = count(state.balance);
  const todayIn = count(state.todayIn), gained = earned !== null ? Math.max(earned, todayIn ?? 0) : null;
  const stageGoal = nextStageGoal(gained, goal);
  return {
    available: [earned, goal, completed, balance].some(value => value !== null),
    label: '剧情目标', goalText: earned !== null && goal !== null ? `${format(earned)} / ${format(goal)} TK` : '等待目标同步',
    stageGoalText: gained !== null && stageGoal !== null ? `${format(gained)} / ${format(stageGoal)} TK` : '等待目标同步',
    completedText: completed === null ? '完成单数待同步' : `已完成 ${format(completed)} 单`,
    balanceText: balance === null ? '剧情余额未同步' : `剧情余额 ${format(balance)} TK`,
    progress: earned !== null && goal !== null && goal > 0 ? Math.min(1, earned / goal) : null,
    stageProgress: gained !== null && stageGoal !== null && stageGoal > 0 ? Math.min(1, gained / stageGoal) : null,
  };
}
// V30 wallet (operator feedback 2026-11-05「不知道他在花钱还是怎么的」): the balance with a
// colour for how low it is, today's money in and out, and today's latest entries.
const KINDS = ['work', 'gift', 'meal', 'daily', 'rent', 'power'];
const signed = amount => `${amount < 0 ? '−' : '+'}${format(Math.abs(amount))}`;
export function moneyModel(input) {
  const state = record(input), balance = count(state.balance), spent = count(state.todayOut), earned = count(state.todayIn);
  const entries = (Array.isArray(state.todayLog) ? state.todayLog : []).filter(item => item && Number.isSafeInteger(item.seq) && Number.isSafeInteger(item.amount) && item.amount !== 0 && KINDS.includes(item.kind))
    .slice(-8).map(item => ({seq: item.seq, amount: item.amount, kind: item.kind, label: short(item.label, 10) || '开销', text: `${signed(item.amount)} TK ${short(item.label, 10)}`.trim()}));
  const level = balance === null ? 'unknown' : balance === 0 ? 'empty' : balance < 150 ? 'critical' : balance < 500 ? 'low' : 'ok';
  const meal = record(state.meal), dish = short(meal.dish, 12), duration = count(meal.durationMs), remaining = count(meal.remainingMs);
  return {
    available: balance !== null, balance, balanceText: balance === null ? '—' : format(balance), level,
    levelText: {empty: '见底了', critical: '快见底', low: '偏紧', ok: '', unknown: ''}[level],
    todayText: spent ? `今日支出 ${format(spent)}` : earned ? `今日进账 ${format(earned)}` : '', todayIn: earned ?? 0, todayOut: spent ?? 0,
    todaySummary: `今日收入 +${format(earned ?? 0)} TK · 支出 −${format(spent ?? 0)} TK`,
    entries, lastSeq: entries.length ? entries.at(-1).seq : count(state.ledgerSeq) ?? 0,
    meal: dish ? {label: short(meal.label, 4) || '开饭', dish, price: count(meal.price) ?? 0, full: meal.phase === 'full',
      progress: duration && remaining !== null ? Math.min(1, Math.max(0, 1 - remaining / duration)) : 0, remainingSeconds: remaining === null ? 0 : Math.ceil(remaining / 1000)} : null,
  };
}
function ledgerModel(input) {
  const usage = record(input), reported = count(usage.reportedRequests), pending = count(usage.pendingRequests), missing = count(usage.unreportedRequests);
  const partial = usage.status === 'partial' || missing > 0;
  const measured = reported > 0 && count(usage.total) !== null;
  return {
    available: Object.keys(usage).length > 0,
    totalText: measured ? `已返回 ${format(count(usage.total))} tokens` : pending > 0 ? '等待接口用量回执' : '尚无已返回用量',
    breakdown: measured ? `输入 ${format(count(usage.input))} · 输出 ${format(count(usage.output))}` : '',
    note: partial ? '部分请求未返回；仅计已返回部分' : pending > 0 ? '含待返回请求，合计尚未完整' : '本页回复的接口回执，不是账户账单',
    scope: '剧情 TK 与实际 tokens 分开记账',
  };
}
// 点了才艺、还在候场：「马上表演：标题」，标题取自清单，不取自帧里的自由文本。
function clipSoonLine(id) {
  const clip = typeof id === 'string' ? getStageClip(id) : null;
  return clip ? `马上表演：${clip.title}` : '';
}
function voteHint(poll) {
  const options = Array.isArray(poll?.options) ? poll.options.length : 0;
  if (!poll || poll.finished === true || !(poll.remainingMs > 0) || options < 2) return '';
  return '发 '+poll.options.map((label,i)=>`${i+1} ${short(label,options>2?4:7)}`).join(' / ');
}
function chatModel(frame) {
  return {
    title: '深海信箱', status: frame.pose?.speaking === true ? '正在回信' : /暂停|本次未完成/u.test(plain(frame.caption)) ? '稍歇一会儿' : '信箱营业中',
    objective: '把问题写进弹幕，阿鲸点名回应',
    attribution: short(frame.who, 22) || '阿鲸值班中', preview: captionPreview(frame),
    participation: voteHint(frame.poll) || arrivalLine(frame.arrivals) || clipSoonLine(frame.clipSoon) || hintLine(frame.hint, frame.upNext), tone: 'calm',
  };
}
function musicModel(frame) {
  const media = record(frame.media), dance = record(frame.dance), current = record(frame.songRequests?.current);
  const isDance = Boolean(plain(dance.title));
  const title = short(isDance ? dance.showTitle || dance.title : current.title || media.title, 23);
  const requester = short(isDance ? dance.requester : current.requester, 18);
  const state = isDance ? dance.playing ? 'playing' : 'paused' : media.state;
  const status = ({playing: isDance || media.performanceKind === 'dance' ? '正在起舞' : media.performanceKind === 'singing' ? '正在演唱' : '正在表演', paused: '演出暂停',
    starting: '即将开演', buffering: '缓冲中', loading: '正在备歌', ready: '曲目就绪', ended: '这一场结束啦',
    stopped: '演出已停止', error: '演出待恢复'})[state] || (title ? '等待开演' : '等待选曲');
  return {
    title: title ? `${isDance ? '舞蹈' : '♪'} ${title}` : '月潮音乐会', status: dance.showTitle && state === 'playing' && requester ? requester : status,
    objective: state === 'paused' ? '停在这一刻，稍后接着表演' : isDance ? '跟着这一支舞，轻轻摇摆' : title ? '随音乐轻轻摇摆' : '下一首想听什么？把歌名告诉阿鲸',
    attribution: requester ? `${requester} ${isDance ? '点舞' : '点歌'}` : '阿鲸的音乐时间',
    preview: short(frame.caption, 26),
    participation: isDance ? '发「来个才艺」· 看阿鲸表演一段' : '发「歌单」· 看这场能唱什么', tone: 'calm',
  };
}
function localGameModel(frame) {
  const game = record(frame.game);
  // 2026-11-18 深海灯塔 (public/lighthouse-game.js) is the local game now.
  if (game.kind === 'lighthouse') {
    const pilots = Array.isArray(game.pilots) ? game.pilots.filter(n => typeof n === 'string' && n).slice(0, 2) : [];
    return {
      title: '深海灯塔', status: ({running: '正在闯关', paused: '暂停一下', finished: '本局结束', ready: '等待开局'})[game.status] || '等待开局',
      objective: game.status === 'finished' ? (game.roundResult?.reason === 'lit' ? '灯塔点亮了' : '潜艇没电了，下一局再来') : `爬到第 ${count(game.row) ?? 0} / ${count(game.goal) ?? 30} 层`,
      attribution: '阿鲸开潜艇 · 观众带路', preview: pilots.length ? `${pilots.join('、')} 带路` : '',
      participation: game.status === 'running' ? '发「1 / 2 / 3」· 带阿鲸往上跳' : '等本局开始，再发「1 / 2 / 3」',
      tone: game.status === 'running' && count(game.lives) !== null && game.lives <= 1 ? 'crisis' : 'calm',
    };
  }
  const remaining = Number.isFinite(game.timeRemaining) && game.timeRemaining >= 0 ? Math.ceil(game.timeRemaining) : null;
  return {
    title: '漂流信笺救援', status: ({running: '正在巡航', paused: '巡航暂停', finished: '本局结束', ready: '等待起航'})[game.status] || '等待起航',
    objective: game.status === 'finished' ? '本局结束，稍候再出发' : `接住信笺，避开礁石${game.status === 'running' && remaining !== null ? ` · 剩 ${remaining} 秒` : ''}`,
    attribution: '阿鲸领航 · 观众选路', preview: short(game.lastDecision?.reason, 26),
    participation: game.status === 'running' ? '发「左 / 中 / 右」· 每 2 秒一起选路' : '等本局开始，再发「左 / 中 / 右」',
    tone: game.status === 'running' && count(game.lives) !== null && game.lives <= 1 ? 'crisis' : 'calm',
  };
}
function externalGameModel(frame) {
  const game = record(frame.externalGame);
  if (game.mode === 'local') return localGameModel(frame);
  const phase = ['准备', '进行', '危机', '胜利', '失败', '局间'].includes(game.phase) ? game.phase : '准备';
  const vote = record(game.vote), open = vote.status === 'open' && game.connection !== 'ended';
  const option = id => short(Array.isArray(vote.options) ? vote.options.find(item => item?.id === id)?.label : '', 8);
  const a = option('a'), b = option('b');
  const live=mindustryPresentation(frame.gameTelemetry);
  return {
    title: live?.title||short(game.title, 24) || '阿鲸游戏时间',
    status: game.connection === 'ended' ? '画面暂断' : live?.status||`${phase} · 导演标记`,
    objective: live?.objective||short(game.objective, 31) || '等待导演设置本局目标',
    attribution: open ? '观众战术建议' : '陪阿鲸一起闯关',
    preview: short(open ? vote.question : game.event?.text, 26),
    participation: open && a && b ? `发 1 ${a} / 2 ${b} · 提供建议` : game.connection === 'ended' ? '画面暂时中断 · 等阿鲸回来' : '弹幕聊聊你的打法 · 陪阿鲸一起玩',
    tone: live?.tone|| (game.connection !== 'ended' && phase === '危机' ? 'crisis' : 'calm'),
  };
}

/** Accepts the same whole snapshot used by live-studio.frame / live-hub. */
export function buildLiveShowModel(snapshot) {
  const frame = record(snapshot), programme = ['chat', 'music', 'game','comedy','theatre'].includes(frame.programme) ? frame.programme : 'chat';
  const hero = programme === 'theatre' ? theatreModel(frame) : programme === 'comedy' ? comedyModel(frame) : programme === 'music' ? musicModel(frame) : programme === 'game' ? externalGameModel(frame) : chatModel(frame);
  if (!snapshot) Object.assign(hero, {status: '等待节目连接', objective: '阿鲸稍后回来', attribution: '', preview: '', participation: '稍等一会儿 · 节目连接中', tone: 'calm'});
  const money = moneyModel(frame.workshop);
  // V30 开饭: the meal is the programme for a minute — what she eats, what it cost, how long left.
  if (snapshot && programme === 'chat' && money.meal) {
    const m = money.meal, resting = /暂停|本次未完成/u.test(plain(frame.caption));
    Object.assign(hero, {status: m.full ? '吃饱了' : '干饭中', objective: `${m.label}：${m.dish} · −${format(m.price)} TK`,
      participation: resting ? `先扒两口饭 · 稍歇片刻再回信${m.remainingSeconds ? ` · ${m.remainingSeconds}秒` : ''}` : m.full ? '吃饱了，接着回信 · 发一条问题或心事' : `边吃边营业 · 发句话她就放下碗回你${m.remainingSeconds ? ` · ${m.remainingSeconds}秒` : ''}`});
  }
  return {programme, ...hero, talent: buildTalentStageCues(frame), story: storyModel(frame.workshop), ledger: ledgerModel(frame.workshop?.tokens), money};
}

function comedyModel(frame){
 const c=record(frame.comedy),v=record(c.vote),open=v.status==='open'&&((c.phase==='topic'&&v.type==='topic')||(c.phase==='rating'&&v.type==='rating'));
 return {title:'阿鲸下班开麦',status:({topic:'观众选题',preparing:'备好声音再开麦',performing:'本鲸开麦中',rating:'这段怎么样？',closing:'听听观众的实话',completed:'本场已结束',cancelled:'稍歇一会儿',error:'等声音准备好'})[c.phase]||'今晚聊点小烦恼',
 objective:short(c.title,30)||'嘴硬的小老板，下班后的五分钟',attribution:'原创短段子',preview:short(c.feedback,28),tone:'calm',
 participation:open?(v.type==='rating'?'发「好笑 / 冷」· 一人一票，听你的真话':'发 1 / 2 / 3 · 你选话题，本鲸开麦'):c.phase==='performing'?'包袱讲完，再投一票 · 好笑还是有点冷？':'发「开麦 打工 / 拖延 / token」· 点一个话题'};
}
// 含有跑开、下班、睡觉桥段的才艺小片：演完立刻回信箱营业，避免观众误以为真下播。
const SKIT_CLIP_IDS=new Set(['show-sleep-now','show-off-work']);
function theatreModel(frame){
 const t=record(frame.theatre),clip=getShortTheatreClip(t.id),piano=clip?.kind==='piano',film=clip?.kind==='dance-mv';
 // 才艺片段与日常动作：标题字来自清单，不来自帧。
 if(clip?.kind==='daily-routine')return {title:`阿鲸日常 · ${short(clip.title,12)}`,status:({playing:'喝口水润润嗓子',waiting:'缓冲中',paused:'已暂停',ended:'喝完啦',stopped:'本场已停止',failed:'稍歇片刻',blocked:'准备中'})[t.state]||'喝口水缓一下',objective:'',attribution:'',preview:'',tone:'calm',participation:'刚忙完一轮回信 · 喝口水接着陪你'};
 if(clip?.kind==='stage-clip')return {title:`阿鲸才艺 · ${short(clip.title,12)}`,status:({playing:short(t.credit,18)||'正在表演',waiting:'缓冲中',paused:'已暂停',ended:'演完啦',stopped:'本场已停止',failed:'等节目准备好',blocked:'播放尚未开始'})[t.state]||'准备开场',objective:'',attribution:'',preview:'',tone:'calm',participation:SKIT_CLIP_IDS.has(clip.id)?'小剧场短片 · 演完回信箱继续收信':'发「来个才艺」· 再看一段'};
 return {title:piano?'阿鲸的深海琴房':film?(clip.layered===false?short(clip.title,12):'海底舞台'):'海底小剧场',status:({playing:piano?'正在演奏':film?short(t.credit,22)||'正在放送':'正在试映',waiting:'缓冲中',paused:'已暂停',ended:'演出结束',stopped:'本场已停止',failed:'等节目准备好',blocked:'播放尚未开始'})[t.state]||'准备开场',objective:clip?.title||'一段小戏，一首琴曲',attribution:piano?'原创钢琴短曲':film?'点舞 MV':clip?.audioMode==='silent'?'原创三维 · 无声动作样片':'阿鲸的才艺时间',preview:'',tone:'calm',participation:film?'':clip?`发「${clip.command}」· ${piano?'听阿鲸弹琴':'看阿鲸出演'}`:'发「弹钢琴」或「片场 一掌开工」'};
}

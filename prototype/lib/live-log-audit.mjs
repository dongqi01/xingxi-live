// 下播核对（2026-11-20 播主：「每场直播我们需要全面的拉出所有有价值的数据来做直播复盘」）。
// 同一份直播记录（lib/live-log.mjs）里，逐条核对她答应观众的事有没有做到：点歌、开盲盒、才艺/跳舞、许愿有没有兑现，
// 礼物和入团有没有谢，白天有没有说「今晚」，快问有几轮没人投，她主动说的和回观众的比例，连发表情没人理，观众说卡。
// 这些是 11-20 早场靠手工翻日志才发现的问题（入团没谢、点舞没演、上午说今晚 80 句），以后每场自动列出来。
import {routeCapability} from '../public/live-capabilities.js';
import {resolveStageClipCommand} from '../public/stage-clips.js';
import {blindBoxRequest} from '../public/blind-box.js';
import {wishRequest} from '../public/wish-bottle.js';
import {speakableName} from '../public/speakable-name.js';
import {albumAsk} from '../public/pfp-box.js';
import {starWallAskKind} from '../public/star-wall.js';
import {commandText} from '../public/viewer-intent.js';

const T = record => Date.parse(record?.t);
const hourOf = record => { const t = T(record); return Number.isFinite(t) ? new Date(t + 8 * 3600000).getUTCHours() : null; };
const clock = t => (typeof t === 'string' ? t.slice(11, 16) : '—');
const nameKey = name => String(name ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2);
// 2026-11-24 通宵场复盘：她念的是能念出来的名字（「༺ཌ༈ℳ๓₯㎕稚梦🐾༈ད༻」念「稚梦」），全是符号的名字念「这位海友」。
// 按原名核对，开盲盒和谢礼物都被报成「没做」。核对时用她会念的名字；念不出来的，台词里有「海友」就算。
const sayKey = name => { const said = speakableName(String(name ?? ''), {fallback: ''}); return said ? nameKey(said) : '海友'; };
const median = list => { if (!list.length) return null; const s = [...list].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };
const FAN_JOIN = new Set(['入团卡', '粉丝团灯牌']);
const SHOW_STAGES = new Set(['clip', 'theatre', 'dance', 'film']);
const NIGHT_WORDS = /今晚|这么晚|晚上好|大半夜/u;
const COMPLAINT = /卡了|好卡|有点卡|卡顿|没声|没有声音|听不见|听不到|声音小|黑屏|不动了|延迟|不回我|不理我|怎么不回/u;
const EMOJI_ONLY = /^(?:\[[^\]]{1,6}\]\s*)+$/u;

/** Which promise a comment asks for, by the room's own routers: 'sing' | 'blindbox' | 'show' | 'wish' | 'album' | 'starwall' | null. */
export function askKind(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  // 2026-11-24 白天场复盘：「我的图鉴」「星光墙」「我在哪」她用本地播报回（谁·我的图鉴 / 深海星光墙），报告却列成没回到。
  // 繁体、句尾称呼按直播间同一套口令认法（viewer-intent.js）。
  try { if (albumAsk(commandText(text, albumAsk))) return 'album'; } catch {}
  try { if (starWallAskKind(commandText(text, t => starWallAskKind(t) !== null))) return 'starwall'; } catch {}
  try { if (blindBoxRequest(commandText(text, blindBoxRequest))) return 'blindbox'; } catch {}
  try { if (wishRequest(text)) return 'wish'; } catch {}
  try { if (resolveStageClipCommand(commandText(text, resolveStageClipCommand))) return 'show'; } catch {}
  let route = null; try { route = routeCapability(text); } catch {}
  if (route?.kind === 'tool' && route.id === 'dance') return 'show';
  if (route?.kind === 'tool' && route.id === 'sing' && !/^(?:歌单|点歌单|看歌单)[。！!？?]*$/u.test(text.trim())) return 'sing';
  return null;
}

const PROMISES = {
  sing: {label: '点歌/唱歌', withinMs: 10 * 60000, kept: (r, c) => r.kind === 'stage' && r.stage === 'song'},
  blindbox: {label: '开盲盒', withinMs: 3 * 60000, kept: (r, c) => r.kind === 'beat' && /盲盒/u.test(r.who || '') && (`${r.who}${r.text}`.includes(sayKey(c.name)) || /大家|全房/u.test(r.text || ''))},
  show: {label: '才艺/跳舞', withinMs: 5 * 60000, kept: r => r.kind === 'stage' && SHOW_STAGES.has(r.stage)},
  wish: {label: '许愿', withinMs: 3 * 60000, kept: r => r.kind === 'beat' && /许愿|漂流瓶|心愿/u.test(`${r.who || ''}`)},
  // 两分钟内再问，她不再念一遍（只弹墙），所以问之前两分钟内已经念过也算回到。
  album: {label: '我的图鉴', withinMs: 2 * 60000, lookBackMs: 2 * 60000, kept: (r, c) => r.kind === 'beat' && /我的图鉴/u.test(r.who || '') && (`${r.text || ''}`.includes(sayKey(c.name)) || /海友/u.test(r.text || ''))},
  starwall: {label: '星光墙/我在哪', withinMs: 2 * 60000, lookBackMs: 60000, kept: r => r.kind === 'beat' && /星光墙/u.test(r.who || '')},
};

const findAfter = (list, from, ms, pred) => { const t0 = T(from); for (const r of list) { const t = T(r); if (t > t0 && t - t0 <= ms && pred(r)) return r; if (t - t0 > ms) { if (t > t0) break; } } return null; };
const findBefore = (list, from, ms, pred) => { const t0 = T(from); let hit = null; for (const r of list) { const t = T(r); if (t > t0) break; if (t0 - t <= ms && pred(r)) hit = r; } return hit; };
/** The record that kept this ask: after it, or (lookBackMs) just before it, when the answer was already on screen. */
const keptBy = (list, c, rule) => findAfter(list, c, rule.withinMs, r => rule.kept(r, c)) || (rule.lookBackMs ? findBefore(list, c, rule.lookBackMs, r => rule.kept(r, c)) : null);
/**
 * 观众要的事她用节目兑现了的弹幕（开盲盒、才艺、点歌、许愿）：comment id → 兑现时刻。
 * 2026-11-24 通宵场复盘：开盲盒她不另外回话、直接播开盒结果，报告「没回到的弹幕」里列了 9 条开盲盒，其实都开了。
 */
export function keptAsks(records) {
  const list = (Array.isArray(records) ? records : []).filter(r => r && typeof r === 'object' && Number.isFinite(T(r)));
  const kept = new Map();
  for (const c of list) {
    if (c.kind !== 'comment') continue;
    const kind = askKind(c.text); if (!kind) continue;
    const rule = PROMISES[kind], hit = keptBy(list, c, rule);
    if (hit && c.id) kept.set(c.id, T(hit) > T(c) ? hit.t : c.t);
  }
  return kept;
}

/**
 * 点歌没唱成、但她当场用「阿鲸 · 点歌」答了的弹幕（歌单里没有、问怎么点）：comment id → 开口时刻。
 * 只算「回到了」，不算兑现（答应的事表里照样列没唱）。
 */
export function songAnswers(records) {
  const list = (Array.isArray(records) ? records : []).filter(r => r && typeof r === 'object' && Number.isFinite(T(r)));
  const answered = new Map();
  for (const c of list) {
    if (c.kind !== 'comment' || !c.id || askKind(c.text) !== 'sing') continue;
    const hit = findAfter(list, c, 90000, r => r.kind === 'beat' && /点歌/u.test(r.who || ''));
    if (hit) answered.set(c.id, hit.t);
  }
  return answered;
}

/** The audit of one show's records. */
export function auditShow(records) {
  const list = (Array.isArray(records) ? records : []).filter(r => r && typeof r === 'object' && Number.isFinite(T(r)));
  const after = (from, ms, pred) => { const t0 = T(from); for (const r of list) { const t = T(r); if (t > t0 && t - t0 <= ms && pred(r)) return r; if (t - t0 > ms) { if (t > t0) break; } } return null; };
  const comments = list.filter(r => r.kind === 'comment');
  // 1. Promises: everything a viewer asked for, kept or not.
  const asks = {};
  for (const c of comments) {
    const kind = askKind(c.text); if (!kind) continue;
    const rule = PROMISES[kind], row = asks[kind] ||= {kind, label: rule.label, asked: 0, kept: 0, waits: [], misses: []};
    row.asked++;
    const hit = keptBy(list, c, rule);
    if (hit) { row.kept++; row.waits.push(Math.max(0, Math.round((T(hit) - T(c)) / 1000))); } else row.misses.push({t: c.t, name: c.name, text: c.text});
  }
  const promises = Object.values(asks).map(({waits, ...row}) => ({...row, waitP50: median(waits), waitMax: waits.length ? Math.max(...waits) : null}));
  // 2. Gifts and fan-club joins: was the sender thanked out loud within six minutes?
  const gifts = list.filter(r => r.kind === 'gift'), giftMisses = [];
  let thanked = 0;
  for (const g of gifts) {
    const key = sayKey(g.name);
    const hit = after(g, 6 * 60000, r => r.kind === 'beat' && `${r.who || ''}${r.text || ''}`.includes(key));
    if (hit) thanked++; else giftMisses.push({t: g.t, name: g.name, gift: g.gift, count: g.count || 1, fanJoin: FAN_JOIN.has(g.gift) || g.fanclub === 'join'});
  }
  const fanJoins = gifts.filter(g => FAN_JOIN.has(g.gift) || g.fanclub === 'join');
  // 3. Night words said in the daytime (05:00–17:59 Beijing).
  const night = list.filter(r => (r.kind === 'beat' || r.kind === 'reply') && NIGHT_WORDS.test(r.text || '') && hourOf(r) >= 5 && hourOf(r) < 18);
  // 4. Quick polls and the landlord's grade.
  const polls = list.filter(r => r.kind === 'beat' && /投票结果/u.test(r.who || ''));
  // 5. What she says on her own vs answers to viewers.
  const beats = list.filter(r => r.kind === 'beat'), replies = list.filter(r => r.kind === 'reply');
  const byWho = {};
  for (const b of beats) { const who = String(b.who || '主动闲聊/欢迎').replace(/^@[^·]*·\s*/u, '').replace(/^阿鲸 · /u, '').replace(/^回复 .*/u, '回复（播报）').replace(/^感谢 @.* 的关注$/u, '关注致谢'); byWho[who] = (byWho[who] || 0) + 1; }
  const talk = {beats: beats.length, replies: replies.length, toViewers: replies.filter(r => Array.isArray(r.to) && r.to.length).length,
    followUps: replies.filter(r => !Array.isArray(r.to) || !r.to.length).length, byWho: Object.entries(byWho).sort((a, b) => b[1] - a[1]).slice(0, 10)};
  // 6. Emoji-only bursts (three or more from one viewer within five minutes) nobody answered.
  const bursts = [], open = new Map();
  for (const c of comments) {
    if (!EMOJI_ONLY.test(String(c.text || '').trim())) continue;
    const key = c.viewer || c.name, run = open.get(key);
    if (run && T(c) - T(run.last) <= 5 * 60000) { run.count++; run.last = c; } else { const fresh = {name: c.name, viewer: key, first: c, last: c, count: 1, text: c.text}; open.set(key, fresh); bursts.push(fresh); }
  }
  const emojiBursts = bursts.filter(b => b.count >= 3).map(b => {
    const from = T(b.first), to = T(b.last) + 60000;
    const answered = replies.some(r => T(r) >= from && T(r) <= to && (r.to || []).some(x => x.name === b.name));
    return {name: b.name, from: b.first.t, to: b.last.t, count: b.count, text: b.text, answered};
  }).filter(b => !b.answered);
  // 7. Viewers saying it stutters, is silent, or she does not answer.
  const complaints = comments.filter(c => COMPLAINT.test(c.text || '')).map(c => ({t: c.t, name: c.name, text: c.text}));
  return {promises, gifts: {total: gifts.length, thanked, misses: giftMisses, fanJoins: fanJoins.length},
    nightWords: {count: night.length, replies: night.filter(r => r.kind === 'reply').length, samples: night.slice(0, 5).map(r => ({t: r.t, text: r.text}))},
    polls: {closed: polls.length, empty: polls.filter(r => /没人投|没人打分|票不够|都不表态/u.test(r.text || '')).length},
    talk, emojiBursts, complaints};
}

const cell = value => String(value ?? '').replace(/\|/g, '｜').replace(/\n/g, ' ');
const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 + '%' : '—');

/** The audit as report sections, in Chinese. */
export function auditMarkdown(a) {
  const out = ['', '## 答应的事做到没有', ''];
  if (a.promises.length) {
    out.push('| 观众要的 | 次数 | 兑现 | 等待中位 | 最长 |', '|---|---|---|---|---|');
    for (const p of a.promises) out.push(`| ${p.label} | ${p.asked} | ${p.kept}（${pct(p.kept, p.asked)}） | ${p.waitP50 ?? '—'} 秒 | ${p.waitMax ?? '—'} 秒 |`);
    const misses = a.promises.flatMap(p => p.misses.map(m => ({...m, label: p.label})));
    if (misses.length) out.push('', '没兑现的：', '', ...misses.slice(0, 30).map(m => `- ${clock(m.t)} ${cell(m.name)}（${m.label}）：${cell(m.text)}`));
  } else out.push('这场没有点歌、开盲盒、才艺或许愿的请求。');
  out.push('', '## 礼物和入团有没有谢', '',
    `- 礼物 ${a.gifts.total} 笔，6 分钟内开口谢到 ${a.gifts.thanked} 笔（${pct(a.gifts.thanked, a.gifts.total)}）；入团 ${a.gifts.fanJoins} 笔`);
  if (a.gifts.misses.length) out.push(...a.gifts.misses.map(m => `- **没谢**：${clock(m.t)} ${cell(m.name)} ${cell(m.gift)}×${m.count}${m.fanJoin ? '（加入粉丝团）' : ''}`));
  out.push('', '## 她说了什么', '',
    `- 主动说 ${a.talk.beats} 句，回复 ${a.talk.replies} 句（对着观众的 ${a.talk.toViewers} 句，没有对象的闲聊 ${a.talk.followUps} 句）`,
    `- 主动说的按类：${a.talk.byWho.map(([k, v]) => `${k} ${v}`).join('，') || '—'}`,
    `- 快问/打分开奖 ${a.polls.closed} 次，其中没人投 ${a.polls.empty} 次`,
    `- 白天说夜里的词（今晚、这么晚、晚上好）：${a.nightWords.count} 句（模型回复 ${a.nightWords.replies} 句）${a.nightWords.samples.length ? '，例：' + a.nightWords.samples.slice(0, 3).map(s => `${clock(s.t)}「${cell(String(s.text).slice(0, 30))}」`).join(' ') : ''}`);
  out.push('', '## 观众的信号', '');
  if (a.emojiBursts.length) out.push(...a.emojiBursts.map(b => `- 连发表情没人理：${clock(b.from)}–${clock(b.to)} ${cell(b.name)} ${b.count} 次 ${cell(b.text)}`));
  if (a.complaints.length) out.push(...a.complaints.map(c => `- 说卡/没声/不回：${clock(c.t)} ${cell(c.name)}：${cell(c.text)}`), '  （对照同时段的资源监控：`node tools/live-log/resource-report.mjs`）');
  if (!a.emojiBursts.length && !a.complaints.length) out.push('没有。');
  out.push('', '## 直播伴侣数据（下播页截图后填）', '', '| 音浪 | 新增粉丝 | 观众人数 | 送礼人数 | 评论人数 | 点赞 | 直播诊断 |', '|---|---|---|---|---|---|---|', '|  |  |  |  |  |  |  |',
    '', '「查看详细复盘」页（播主手动打开后截图）：平均停留、进房率、流量来源。', '');
  return out.join('\n');
}

/** Show-over-show table from summarize() results, newest last; shows under 20 minutes are left out. */
export function compareMarkdown(rows) {
  const shows = rows.filter(r => r && r.minutes >= 20);
  if (shows.length < 2) return '';
  const perHour = (n, m) => (m > 0 ? Math.round(n / (m / 60) * 10) / 10 : '—');
  return ['', '## 和前几场比（日志口径，按小时折算）', '', '| 场次 | 分钟 | 进场/小时 | 开口率 | 被回到 | 等开口中位/九成 | 礼物（钻） | 关注/小时 |', '|---|---|---|---|---|---|---|---|',
    ...shows.map(s => `| ${cell(s.name.slice(0, 13))} | ${s.minutes} | ${perHour(s.enters, s.minutes)} | ${s.speakShare ?? '—'}% | ${s.coverage ?? '—'}% | ${s.waitP50 ?? '—'}/${s.waitP90 ?? '—'} 秒 | ${s.gifts}（${s.diamonds ?? 0}） | ${perHour(s.follows, s.minutes)} |`),
    ''].join('\n');
}

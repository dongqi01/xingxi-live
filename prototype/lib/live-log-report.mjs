// V37 下播复盘: what a show record (lib/live-log.mjs) says about the show. Used by the review page
// (public/review.html through /api/live-log/*) and by `node tools/live-log/report.mjs`. Numbers only from the record.
import fs from 'node:fs';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {createWageBoard,MINOR_HINT} from '../public/wage-board.js';
import {scoreHighlight, formatReplayOffset, highlightTitle, highlightTags} from '../public/highlights.js';
import {LOG_NAME} from './live-log.mjs';
import {keptAsks, songAnswers} from './live-log-audit.mjs';
import {longestShared} from './reply-style.mjs';

/** The records of one show; a torn last line (the server stopped mid-write) is skipped. */
export function readLog(file) {
  const records = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { const record = JSON.parse(line); if (record && typeof record === 'object' && typeof record.kind === 'string' && typeof record.t === 'string') records.push(record); } catch {}
  }
  return records;
}

const at = record => Date.parse(record.t);

// A previous room leaderboard is read once when a new session receives its
// first visit. Stream the log so a long show does not block incoming events.
export async function previousBoardKeys(currentFile, room) {
  if (!currentFile || !room) return new Set();
  const dir = path.dirname(currentFile), current = path.basename(currentFile);
  const suffix = current.slice('YYYYMMDD-HHMMSS'.length);
  const files = (await fs.promises.readdir(dir)).filter(name=>LOG_NAME.test(name) && name<current && name.endsWith(suffix)).sort().reverse();
  for (const file of files) {
    const board = createWageBoard(), minors = new Set();
    let sameRoom = false, ended = false;
    const stream = fs.createReadStream(path.join(dir,file),{encoding:'utf8'});
    const lines = createInterface({input:stream,crlfDelay:Infinity});
    try {
      for await (const line of lines) {
        let row;
        try { row=JSON.parse(line); } catch { continue; }
        if (!row || typeof row!=='object') continue;
        if (row.kind==='session' && row.action==='start') {
          sameRoom=row.room===room;
          if (!sameRoom) break;
        }
        if (!sameRoom) continue;
        if (row.kind==='comment' && MINOR_HINT.test(row.text)) minors.add(row.name);
        if (row.kind==='session' && row.action==='end') ended=true;
        if (row.kind==='gift') board.add({viewerKey:row.viewer,user:{nickname:row.name,identityScope:row.eventScoped?'event':'viewer'},gift:{count:row.count,diamondCount:row.diamonds}});
      }
    } finally { lines.close(); stream.destroy(); }
    if (sameRoom && ended) return board.returningKeys(name=>minors.has(name));
  }
  return new Set();
}

const isRealViewerKey = key => typeof key === 'string' && key.length >= 4 && !key.startsWith('anonymous:') && !key.startsWith('local:');

/**
 * V50 上一场直播活跃熟人识别：流式读取同一房间上一场真实直播日志（自动跳过误触秒断的空日志），
 * 找出上一场互动达到 minInteractions（默认 3 次：评论/送礼/关注合计）以上的观众及其上下文摘要。
 */
export async function previousStreamRegulars(currentFile, room, {minInteractions = 3} = {}) {
  if (!currentFile) return new Map();
  const dir = path.dirname(currentFile), current = path.basename(currentFile);
  const suffix = current.slice('YYYYMMDD-HHMMSS'.length);
  let files = [];
  try {
    files = (await fs.promises.readdir(dir))
      .filter(name => LOG_NAME.test(name) && name < current && (!room || name.endsWith(suffix)))
      .sort()
      .reverse();
  } catch { return new Map(); }

  for (const file of files) {
    const byViewer = new Map(), byCommentId = new Map(), minors = new Set();
    let sameRoom = !room, totalEvents = 0;
    const stream = fs.createReadStream(path.join(dir, file), {encoding: 'utf8'});
    const lines = createInterface({input: stream, crlfDelay: Infinity});
    try {
      for await (const line of lines) {
        let row;
        try { row = JSON.parse(line); } catch { continue; }
        if (!row || typeof row !== 'object') continue;
        if (row.kind === 'session' && row.action === 'start') {
          sameRoom = !room || row.room === room;
          if (!sameRoom) break;
        }
        if (!sameRoom) continue;
        if (row.kind === 'comment') {
          totalEvents++;
          if (!isRealViewerKey(row.viewer)) continue;
          if (MINOR_HINT.test(String(row.text ?? ''))) { minors.add(row.viewer); continue; }
          let v = byViewer.get(row.viewer);
          if (!v) { v = {interactions: 0, comments: [], gifts: new Map(), followed: false}; byViewer.set(row.viewer, v); }
          v.interactions++;
          const item = {id: String(row.id || ''), q: String(row.text || '').trim().slice(0, 60), a: ''};
          if (item.q) {
            v.comments.push(item);
            if (v.comments.length > 12) v.comments.shift();
            if (item.id) byCommentId.set(item.id, item);
          }
        } else if (row.kind === 'gift' && !row.eventScoped) {
          totalEvents++;
          if (!isRealViewerKey(row.viewer)) continue;
          let v = byViewer.get(row.viewer);
          if (!v) { v = {interactions: 0, comments: [], gifts: new Map(), followed: false}; byViewer.set(row.viewer, v); }
          v.interactions++;
          const g = String(row.gift || '').trim().slice(0, 12);
          if (g) v.gifts.set(g, (v.gifts.get(g) || 0) + Math.max(1, Number(row.count) || 1));
        } else if (row.kind === 'follow') {
          totalEvents++;
          if (!isRealViewerKey(row.viewer)) continue;
          let v = byViewer.get(row.viewer);
          if (!v) { v = {interactions: 0, comments: [], gifts: new Map(), followed: false}; byViewer.set(row.viewer, v); }
          v.interactions++;
          v.followed = true;
        } else if (row.kind === 'reply' && Array.isArray(row.to) && typeof row.text === 'string') {
          const replyText = row.text.trim().slice(0, 80);
          for (const target of row.to) {
            const hit = target?.id ? byCommentId.get(String(target.id)) : null;
            if (hit && !hit.a) hit.a = replyText;
          }
        }
      }
    } catch { continue; } finally { lines.close(); stream.destroy(); }

    if (!sameRoom || totalEvents === 0) continue;
    const regulars = new Map();
    for (const [viewerKey, info] of byViewer) {
      if (minors.has(viewerKey) || info.interactions < minInteractions) continue;
      const meaningful = info.comments.filter(c => !trivialComment(c.q));
      const picked = (meaningful.length ? meaningful : info.comments).slice(-5).map(c => ({q: c.q, ...(c.a ? {a: c.a} : {})}));
      const gifts = [...info.gifts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g, n]) => n > 1 ? `${g}×${n}` : g);
      regulars.set(viewerKey, {interactions: info.interactions, turns: picked, gifts, followed: info.followed});
    }
    return regulars;
  }
  return new Map();
}

/**
 * V50 本场直播全量单观众上下文读取：当观众在直播间提出「读取我的上下文」「我刚才都问了什么」时，
 * 直接从本场 live-log JSONL 提取该 viewerKey 今晚从进场到现在的所有弹幕提问、阿鲸已回内容、送礼与关注记录，
 * 即便中途刷新过导演台页面或间隔数小时也能完整找回，且严格按 viewerKey 隔离绝不串人。
 */
export function readViewerSessionContext(file, {viewerKey, excludeIds = []} = {}) {
  if (!file || !isRealViewerKey(viewerKey)) return null;
  let records;
  try { records = readLog(file); } catch { return null; }
  const exclude = new Set((Array.isArray(excludeIds) ? excludeIds : []).map(String));
  const comments = [], byId = new Map(), gifts = new Map();
  let giftPoints = 0, followed = false, enters = 0, minor = false;

  for (const row of records) {
    if (row.kind === 'comment' && row.viewer === viewerKey) {
      if (MINOR_HINT.test(String(row.text ?? ''))) minor = true;
      if (row.id && exclude.has(String(row.id))) continue;
      const text = String(row.text ?? '').trim().slice(0, 120);
      if (!text) continue;
      const entry = {id: String(row.id || ''), t: row.t, text, reply: ''};
      comments.push(entry);
      if (entry.id) byId.set(entry.id, entry);
    } else if (row.kind === 'gift' && row.viewer === viewerKey && !row.eventScoped) {
      const g = String(row.gift ?? '').trim().slice(0, 12);
      const count = Math.max(1, Number(row.count) || 1);
      const unit = Number.isSafeInteger(row.diamonds) && row.diamonds > 0 ? row.diamonds : 1;
      giftPoints += count * unit;
      if (g) gifts.set(g, (gifts.get(g) || 0) + count);
    } else if (row.kind === 'follow' && row.viewer === viewerKey) {
      followed = true;
    } else if (row.kind === 'enter' && row.viewer === viewerKey) {
      enters++;
    } else if (row.kind === 'reply' && Array.isArray(row.to) && typeof row.text === 'string') {
      const replyText = row.text.trim().slice(0, 120);
      for (const target of row.to) {
        const hit = target?.id ? byId.get(String(target.id)) : null;
        if (hit && !hit.reply) hit.reply = replyText;
      }
    }
  }

  return {
    comments: comments.slice(-30),
    gifts: [...gifts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([g, n]) => n > 1 ? `${g}×${n}` : g),
    giftPoints,
    followed,
    enters,
    minor,
  };
}
const round1 = value => value === null ? null : Math.round(value * 10) / 10;
/** Nearest-rank quantile. */
const quantile = (list, q) => { if (!list.length) return null; const sorted = [...list].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))]; };
/** 666, 哈哈哈, emoji and punctuation: nothing to answer. */
export const trivialComment = text => { const value = String(text ?? '').trim(); return value.length <= 1 || /^[\s\p{P}\p{S}\d哈啊呀嗯哦噢草]*$/u.test(value); };

/**
 * The viewers of the shows recorded before this one in the same directory (the bridge's hashed keys, which stay the
 * same for one room), so a show can say how many of its viewers had come before.
 */
export function earlierViewers(dir, name, {limit = 30} = {}) {
  const seen = new Set();
  let names = [];
  try { names = fs.readdirSync(dir).filter(other => LOG_NAME.test(other) && other < name).sort().slice(-limit); } catch { return {seen, shows: 0}; }
  let shows = 0;
  for (const other of names) {
    let text = '';
    try { text = fs.readFileSync(path.join(dir, other), 'utf8'); } catch { continue; }
    shows++;
    for (const match of text.matchAll(/"viewer":"([^"\\]{1,80})"/g)) seen.add(match[1]);
  }
  return {seen, shows};
}

const STAGE_LABELS = {chat: '聊天', dance: '跳舞', song: '唱歌', theatre: '小剧场', clip: '才艺片段', comedy: '下班开麦', game: '游戏', meal: '吃饭'};
/** The shortest show whose online count before and after says anything: online is sampled every 15 seconds. */
const MEASURABLE_MS = 60000;

/**
 * What each show did for the room: how long it ran, the danmaku and gifts during it, and the online count from its
 * start to its end (only for runs of a minute or more).
 */
function stageTable(list, end) {
  const marks = list.filter(r => r.kind === 'stage' && typeof r.stage === 'string'), samples = list.filter(r => r.kind === 'stats' && Number.isFinite(r.online));
  const onlineAt = ms => { let value = null; for (const s of samples) { if (at(s) > ms) break; value = s.online; } return value; };
  const rows = new Map();
  marks.forEach((mark, i) => {
    const from = at(mark), to = i + 1 < marks.length ? at(marks[i + 1]) : end;
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return;
    const key = mark.stage + ':' + (mark.title ?? '');
    const row = rows.get(key) ?? {stage: mark.stage, label: STAGE_LABELS[mark.stage] ?? mark.stage, title: mark.title ?? '', times: 0, ms: 0, comments: 0, gifts: 0, measured: 0, onlineDelta: 0};
    rows.set(key, row);
    row.times++; row.ms += to - from;
    for (const r of list) {
      const t = at(r); if (!(t >= from && t < to)) continue;
      if (r.kind === 'comment') row.comments++; else if (r.kind === 'gift') row.gifts += r.count || 1;
    }
    const before = onlineAt(from), after = onlineAt(to);
    if (to - from >= MEASURABLE_MS && before !== null && after !== null) { row.measured++; row.onlineDelta += after - before; }
  });
  return [...rows.values()].sort((a, b) => b.ms - a.ms).slice(0, 30).map(({ms, measured, onlineDelta, ...row}) => ({...row, minutes: round1(ms / 60000),
    commentsPerMinute: ms >= 30000 ? round1(row.comments / (ms / 60000)) : null, measured, onlineDelta: measured ? onlineDelta : null}));
}

const TRIGGER_LABELS = {viewer: '点播', gift: '送礼', like: '点赞', auto: '自动', signoff: '收工'};

/**
 * 单条才艺/歌舞留人榜：不设 60 秒门槛（5 秒以上即计入），按播前 30 秒 → 播后 30 秒的在线采样对比留人涨跌，
 * 并统计播中+播后 15 秒尾窗内的弹幕与礼物，解决 10–25 秒短才艺在总表里看不到在线变化的问题。
 */
function clipRetentionTable(list, end) {
  const marks = list.filter(r => r.kind === 'stage' && typeof r.stage === 'string');
  const samples = list.filter(r => r.kind === 'stats' && Number.isFinite(r.online)).map(s => ({ms: at(s), online: s.online})).filter(s => Number.isFinite(s.ms));
  const sampleBefore = ms => {
    let pick = null;
    for (const s of samples) { if (s.ms > ms) break; if (s.ms >= ms - 30000) pick = s; }
    if (!pick) for (const s of samples) if (s.ms >= ms && s.ms <= ms + 15000) { pick = s; break; }
    return pick;
  };
  const sampleAfter = ms => {
    let pick = null;
    for (const s of samples) if (s.ms >= ms && s.ms <= ms + 30000) pick = s;
    return pick;
  };
  const rows = new Map();
  marks.forEach((mark, i) => {
    if (!['clip', 'theatre', 'dance', 'song'].includes(mark.stage)) return;
    const from = at(mark), to = i + 1 < marks.length ? at(marks[i + 1]) : end;
    if (!Number.isFinite(from) || !Number.isFinite(to) || to - from < 5000) return;
    const key = mark.stage + ':' + (mark.clipId || mark.title || '');
    const row = rows.get(key) ?? {stage: mark.stage, label: STAGE_LABELS[mark.stage] ?? mark.stage, clipId: mark.clipId || null, title: mark.title || mark.clipId || '', times: 0, ms: 0, comments: 0, gifts: 0, measured: 0, onlineDelta: 0, triggers: {}};
    rows.set(key, row);
    row.times++; row.ms += to - from;
    const trig = mark.trigger && TRIGGER_LABELS[mark.trigger] ? mark.trigger : 'other';
    row.triggers[trig] = (row.triggers[trig] ?? 0) + 1;
    const tail = Math.min(to + 15000, i + 1 < marks.length && marks[i + 1].stage !== 'chat' ? to : to + 15000);
    for (const r of list) {
      const t = at(r); if (!(t >= from && t < tail)) continue;
      if (r.kind === 'comment') row.comments++; else if (r.kind === 'gift') row.gifts += r.count || 1;
    }
    const before = sampleBefore(from), after = sampleAfter(to);
    if (before && after && after.ms > before.ms) { row.measured++; row.onlineDelta += after.online - before.online; }
  });
  return [...rows.values()]
    .map(({ms, measured, onlineDelta, triggers, ...row}) => {
      const triggerText = Object.entries(triggers).filter(([k]) => k !== 'other').map(([k, n]) => `${TRIGGER_LABELS[k]} ${n}`).join(' · ') || '未标';
      const avgOnlineDelta = measured ? round1(onlineDelta / measured) : null;
      return {...row, avgSeconds: Math.round(ms / row.times / 1000), measured, onlineDelta: measured ? onlineDelta : null, avgOnlineDelta, triggerText};
    })
    .sort((a, b) => (b.avgOnlineDelta ?? -999) - (a.avgOnlineDelta ?? -999) || b.comments - a.comments || b.times - a.times)
    .slice(0, 30);
}

const HIGH_GIFT = /天鹅|嘉年华|跑车|火箭|飞机|游艇|城堡|抖音[一1]号|热气球|礼花|钞票枪|爱你哟|亲吻/u;
const highlightSourceLabel = kind => kind === 'manual' ? '手动打标' : kind === 'gift' ? '礼物高光' : '自动高光';

/**
 * 切片素材标点（对应直播回放进度）：把直播中导演一键打标（kind='mark'）、高能礼物爆发窗（kind='gift'）
 * 与自动挑出的「问她X：神回复」（kind='auto'）统一折算为距开播起点的回放进度（提前 3 秒预留切入缓冲），
 * 下播复盘直接拖动回放进度条或导出 CSV/MD 清单即可剪辑。
 */
function highlightMarks(list, spoken, start) {
  if (start === null) return [];
  const commentsById = new Map(list.filter(r => r.kind === 'comment' && r.id).map(r => [r.id, r]));
  const manuals = [];
  for (const m of list) {
    if (m.kind !== 'mark') continue;
    const markMs = at(m);
    if (!Number.isFinite(markMs)) continue;
    const near = spoken
      .filter(r => Number.isFinite(at(r)) && at(r) >= markMs - 25000 && at(r) <= markMs + 15000)
      .sort((a, b) => Math.abs(at(a) - markMs) - Math.abs(at(b) - markMs))[0] || null;
    const nearQuestion = near?.to?.find(x => x?.text)?.text || '';
    manuals.push({
      kind: 'manual',
      time: m.t ? m.t.slice(11, 19) : '',
      atOffset: formatReplayOffset(Math.max(0, markMs - start)),
      cutOffset: formatReplayOffset(Math.max(0, markMs - start - 3000)),
      question: nearQuestion,
      answer: m.note || (near ? near.text : ''),
      title: m.label || (nearQuestion && near?.text ? highlightTitle(nearQuestion, near.text) : '手动标记名场面'),
      tags: ['#鲸鱼娘', '#大肥鱼', '#直播切片'],
    });
  }
  const giftWindows = [];
  for (const g of list) {
    if (g.kind !== 'gift' || !g.gift) continue;
    const ms = at(g);
    if (!Number.isFinite(ms)) continue;
    const giftName = String(g.gift).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 24);
    if (!giftName) continue;
    const count = Math.max(1, Number(g.count) || 1);
    const value = Number.isFinite(g.diamonds) ? g.diamonds * count : 0;
    const prev = giftWindows.at(-1);
    if (prev && ms - prev.lastMs <= 15000) {
      prev.lastMs = ms;
      prev.items += count;
      prev.diamonds += value;
      if (value > prev.topValue || (!prev.topValue && count > prev.topCount)) {
        prev.topGift = giftName;
        prev.topValue = value;
        prev.topCount = count;
      }
    } else {
      giftWindows.push({firstMs: ms, lastMs: ms, firstT: g.t || '', items: count, diamonds: value, topGift: giftName, topValue: value, topCount: count});
    }
  }
  const gifts = giftWindows
    .filter(w => w.diamonds >= 50 || w.items >= 5 || HIGH_GIFT.test(w.topGift))
    .sort((a, b) => b.diamonds - a.diamonds || b.items - a.items)
    .slice(0, 8)
    .sort((a, b) => a.firstMs - b.firstMs)
    .map(w => ({
      kind: 'gift',
      time: w.firstT ? w.firstT.slice(11, 19) : '',
      atOffset: formatReplayOffset(Math.max(0, w.firstMs - start)),
      cutOffset: formatReplayOffset(Math.max(0, w.firstMs - start - 3000)),
      question: '',
      answer: `${w.topGift} ×${w.items}${w.diamonds ? `（${w.diamonds} 钻）` : ''}`,
      title: w.diamonds >= 520 ? `全场庆祝高光：收到${w.topGift}反应实录` : `礼物高光：连收${w.topGift}名场面`,
      tags: ['#鲸鱼娘', '#大肥鱼', '#直播高光'],
    }));
  const seen = new Set(), autos = [];
  for (const r of spoken) {
    if (r.topic === 'roundup' || typeof r.text !== 'string' || !['deepseek', 'local-fact'].includes(r.source)) continue;
    const toItem = (r.to ?? []).find(x => x?.text || commentsById.get(x?.id)?.text);
    if (!toItem) continue;
    const commentRec = toItem.id ? commentsById.get(toItem.id) : null;
    const rawQ = String(toItem.text || commentRec?.text || '').replace(/\s+/g, '').trim();
    const question = rawQ.length > 24 ? rawQ.slice(0, 23) + '…' : rawQ;
    const answer = r.text.trim();
    const score = scoreHighlight(question, answer);
    if (!score || seen.has(question)) continue;
    seen.add(question);
    const askMs = commentRec && Number.isFinite(at(commentRec)) ? at(commentRec) : at(r);
    autos.push({
      kind: 'auto',
      score,
      time: (commentRec?.t || r.t || '').slice(11, 19),
      atOffset: formatReplayOffset(Math.max(0, askMs - start)),
      cutOffset: formatReplayOffset(Math.max(0, askMs - start - 3000)),
      question,
      answer,
      title: highlightTitle(question, answer),
      tags: highlightTags(question, answer),
    });
  }
  return [...manuals, ...gifts, ...autos.sort((a, b) => b.score - a.score).slice(0, 10)];
}

export function summarize(records, {seenBefore = null, earlierShows = 0} = {}) {
  const list = Array.isArray(records) ? records : [];
  const comments = list.filter(r => r.kind === 'comment'), replies = list.filter(r => r.kind === 'reply');
  const playedAt = new Map();
  // 2026-11-20 晚场复盘: the wait is to the moment she starts answering (played.started), not to the end of her line —
  // 「等回 20 秒」 was half her own talking (speech median 10.4 s). Older logs without `started` keep the end time.
  const startedAt = new Map();
  for (const r of list) if (r.kind === 'played' && !playedAt.has(r.speech)) { playedAt.set(r.speech, r.t); startedAt.set(r.speech, r.started && Number.isFinite(Date.parse(r.started)) ? r.started : r.t); }
  // Older or interrupted records may lack played marks: then every reply counts as said.
  const knowsPlayed = playedAt.size > 0, spoken = replies.filter(r => !knowsPlayed || playedAt.has(r.speech));
  const answeredAt = new Map();
  for (const r of spoken) for (const to of r.to ?? []) if (to?.id && !answeredAt.has(to.id)) answeredAt.set(to.id, startedAt.get(r.speech) ?? r.t);
  // 开盲盒、才艺、点歌这些她用节目回的（开盒结果、开演）也算回到了，时间按兑现那一刻（live-log-audit.mjs keptAsks）。
  for (const [id, t] of keptAsks(list)) if (!answeredAt.has(id)) answeredAt.set(id, t);
  // 2026-11-24 白天场复盘：歌单里没有的歌、「怎么点歌」，她用「阿鲸 · 点歌」当场答了，也算回到。
  for (const [id, t] of songAnswers(list)) if (!answeredAt.has(id)) answeredAt.set(id, t);
  const real = comments.filter(c => !trivialComment(c.text)), answered = real.filter(c => answeredAt.has(c.id));
  const waits = comments.filter(c => answeredAt.has(c.id)).map(c => (Date.parse(answeredAt.get(c.id)) - at(c)) / 1000).filter(x => Number.isFinite(x) && x >= 0);
  const who = c => c.viewer || c.name || '';
  const solo = spoken.filter(r => r.topic !== 'roundup');
  const modelMs = replies.filter(r => r.source === 'deepseek' && Number.isFinite(r.ms)).map(r => r.ms);
  const sources = {};
  for (const r of replies) sources[r.source || 'unknown'] = (sources[r.source || 'unknown'] ?? 0) + 1;
  const repeats = [];
  for (let i = 0; i < spoken.length && repeats.length < 12; i++) for (let j = i + 1; j < spoken.length && repeats.length < 12; j++) {
    const run = longestShared(spoken[i].text, spoken[j].text);
    if (run >= 8) repeats.push({first: spoken[i].text, second: spoken[j].text, shared: run});
  }
  const times = list.map(at).filter(Number.isFinite), start = times.length ? Math.min(...times) : null, end = times.length ? Math.max(...times) : null;
  const online = list.filter(r => r.kind === 'stats' && Number.isFinite(r.online)).map(r => r.online);
  const buckets = [];
  if (start !== null) for (const r of list) {
    const field = {comment: 'comments', played: 'played', enter: 'enters', gift: 'gifts', stats: 'online'}[r.kind]; if (!field) continue;
    const index = Math.floor((at(r) - start) / 600000);
    const bucket = buckets[index] ??= {comments: 0, played: 0, enters: 0, gifts: 0, onlineSum: 0, onlineCount: 0};
    if (field === 'online') { if (Number.isFinite(r.online)) { bucket.onlineSum += r.online; bucket.onlineCount++; } }
    else bucket[field] += field === 'gifts' ? r.count || 1 : 1;
  }
  // 留人和转化 (2026-11-10): the record could say how well she answered, not whether people stayed, gave or came back.
  // A person is the bridge's viewer key; rates are over everyone seen in the record (came in, spoke, gave or followed).
  const enterRecords = list.filter(r => r.kind === 'enter'), giftRecords = list.filter(r => r.kind === 'gift'), followRecords = list.filter(r => r.kind === 'follow');
  const people = group => new Set(group.map(who).filter(Boolean));
  const audience = people([...enterRecords, ...comments, ...giftRecords, ...followRecords]), givers = people(giftRecords), speakers = people(comments);
  const share = (part, whole) => whole ? round1(part / whole * 100) : null;
  const priced = giftRecords.filter(g => Number.isFinite(g.diamonds));
  const minutes = start === null ? 0 : (end - start) / 60000;
  const avgOnline = online.length ? online.reduce((sum, value) => sum + value, 0) / online.length : null;
  const giftKinds = new Map();
  for (const g of giftRecords) {
    const row = giftKinds.get(g.gift) ?? {gift: g.gift, count: 0, diamonds: null, people: new Set()};
    giftKinds.set(g.gift, row); row.count += g.count || 1; if (who(g)) row.people.add(who(g));
    if (Number.isFinite(g.diamonds)) row.diamonds = (row.diamonds ?? 0) + g.diamonds * (g.count || 1);
  }
  const keyed = new Set([...enterRecords, ...comments, ...giftRecords, ...followRecords].map(r => r.viewer).filter(Boolean));
  const returning = seenBefore instanceof Set ? [...keyed].filter(key => seenBefore.has(key)).length : null;
  return {
    audience: audience.size, speakers: speakers.size, speakShare: share(speakers.size, audience.size),
    givers: givers.size, giftShare: share(givers.size, audience.size), followShare: share(people(followRecords).size, audience.size),
    diamonds: priced.length ? priced.reduce((sum, g) => sum + g.diamonds * (g.count || 1), 0) : null, unpricedGifts: giftRecords.length - priced.length,
    avgOnline: avgOnline === null ? null : Math.round(avgOnline),
    // The benchmark's estimate (知识库 哈基鱼调研): online ÷ entries per minute.
    stayMinutes: avgOnline !== null && enterRecords.length && minutes > 0 ? round1(avgOnline * minutes / enterRecords.length) : null,
    returning, returningShare: returning === null ? null : share(returning, keyed.size), earlierShows: seenBefore instanceof Set ? earlierShows : null,
    giftKinds: [...giftKinds.values()].sort((a, b) => (b.diamonds ?? 0) - (a.diamonds ?? 0) || b.count - a.count).slice(0, 12).map(({people: givers, ...row}) => ({...row, givers: givers.size})),
    stages: stageTable(list, end),
    clips: clipRetentionTable(list, end),
    highlights: highlightMarks(list, spoken, start),
    start: list[0]?.t ?? null, end: list.at(-1)?.t ?? null, minutes: start === null ? 0 : round1((end - start) / 60000),
    room: list.find(r => r.kind === 'session' && r.action === 'start')?.room ?? null,
    comments: comments.length, realComments: real.length,
    viewers: new Set(real.map(who)).size, answeredViewers: new Set(answered.map(who)).size,
    gifts: list.filter(r => r.kind === 'gift').reduce((n, r) => n + (r.count || 1), 0),
    enters: list.filter(r => r.kind === 'enter').length, follows: list.filter(r => r.kind === 'follow').length,
    likes: list.filter(r => r.kind === 'likes').reduce((n, r) => n + (r.count || 0), 0), maxOnline: online.length ? Math.max(...online) : null,
    replies: replies.length, played: knowsPlayed ? spoken.length : null, roundups: spoken.filter(r => r.topic === 'roundup').length,
    answered: answered.length, coverage: real.length ? round1(answered.length / real.length * 100) : null,
    waitP50: round1(quantile(waits, .5)), waitP90: round1(quantile(waits, .9)),
    modelP50: round1(quantile(modelMs, .5) === null ? null : quantile(modelMs, .5) / 1000), modelP90: round1(quantile(modelMs, .9) === null ? null : quantile(modelMs, .9) / 1000),
    asides: solo.filter(r => r.aside).length, asideShare: solo.length ? round1(solo.filter(r => r.aside).length / solo.length * 100) : null,
    sources, repeats,
    errors: list.filter(r => r.kind === 'error').map(({t, where, code, message}) => ({t, where, code, message})),
    unanswered: real.filter(c => !answeredAt.has(c.id)).slice(-60).map(({t, name, text}) => ({t, name, text})),
    buckets: Array.from(buckets, (b, i) => ({minute: i * 10, comments: b?.comments ?? 0, played: b?.played ?? 0, enters: b?.enters ?? 0, gifts: b?.gifts ?? 0,
      online: b?.onlineCount ? Math.round(b.onlineSum / b.onlineCount) : null})),
  };
}

/** The replies of a show for the review page: what she said, to whom, whether it was played. */
export function replyRows(records) {
  const played = new Set(records.filter(r => r.kind === 'played').map(r => r.speech));
  return records.filter(r => r.kind === 'reply').map(r => ({t: r.t, speech: r.speech, source: r.source, topic: r.topic, business: r.business,
    to: r.to ?? [], text: r.text, ...(r.aside ? {aside: r.aside} : {}), ms: r.ms ?? null, played: played.size ? played.has(r.speech) : null}));
}

/** The show records in a directory, newest first, with a few counts. */
export function listSessions(dir, {limit = 40} = {}) {
  let names = [];
  try { names = fs.readdirSync(dir).filter(name => LOG_NAME.test(name)).sort().reverse().slice(0, limit); } catch { return []; }
  return names.map(name => {
    const file = path.join(dir, name);
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch { return {name, bytes: 0}; }
    const lines = text.split('\n').filter(Boolean), first = lines[0] ?? '', last = lines.at(-1) ?? '';
    const t = line => /"t":"([^"]+)"/.exec(line)?.[1] ?? null;
    return {name, bytes: Buffer.byteLength(text), start: t(first), end: t(last), ended: last.includes('"action":"end"'),
      comments: lines.filter(line => line.includes('"kind":"comment"')).length, replies: lines.filter(line => line.includes('"kind":"reply"')).length};
  });
}

/** 近期多场直播横向对比摘要（最新在前）。 */
export function compareSessions(dir, {limit = 8} = {}) {
  let names = [];
  try { names = fs.readdirSync(dir).filter(name => LOG_NAME.test(name)).sort().reverse().slice(0, limit); } catch { return []; }
  return names.map(name => {
    try {
      const records = readLog(path.join(dir, name));
      const earlier = earlierViewers(dir, name, {limit: 15});
      const s = summarize(records, {seenBefore: earlier.seen, earlierShows: earlier.shows});
      return {name, start: s.start, minutes: s.minutes, audience: s.audience, avgOnline: s.avgOnline, maxOnline: s.maxOnline,
        stayMinutes: s.stayMinutes, speakShare: s.speakShare, giftShare: s.giftShare, diamonds: s.diamonds,
        coverage: s.coverage, waitP50: s.waitP50, clipsPlayed: (s.clips || []).reduce((n, row) => n + row.times, 0)};
    } catch { return null; }
  }).filter(Boolean);
}

const clock = t => t ? t.slice(11, 16) : '—';
const number = value => value === null || value === undefined ? '—' : Number(value).toLocaleString('en-US');
const pct = value => value === null || value === undefined ? '—' : value + '%';
const signed = value => value === null || value === undefined ? '—' : (value > 0 ? '+' : '') + value;
const cell = value => String(value ?? '').replace(/\|/g, '｜').replace(/\n/g, ' ');

/** The show report, in Chinese. */
export function reportMarkdown(name, s) {
  const lines = [`# 直播复盘 ${name}`, '',
    `- 时间：${s.start ? s.start.slice(0, 10) + ' ' + clock(s.start) : '—'} – ${clock(s.end)}（北京时间），共 ${s.minutes} 分钟`,
    `- 弹幕 ${number(s.comments)} 条（有内容的 ${number(s.realComments)} 条），发言 ${number(s.viewers)} 人；进场 ${number(s.enters)}，关注 ${number(s.follows)}，点赞 ${number(s.likes)}，礼物 ${number(s.gifts)} 个；最高在线 ${number(s.maxOnline)}`,
    `- 她回了 ${number(s.replies)} 条${s.played === null ? '' : `，播出 ${number(s.played)} 条`}，其中一句话回几个人 ${number(s.roundups)} 次`,
    `- 有内容的弹幕被回到 ${s.coverage === null ? '—' : s.coverage + '%'}（${number(s.answered)}/${number(s.realComments)}）；发过言的 ${number(s.viewers)} 人里 ${number(s.answeredViewers)} 人被点到`,
    `- 从弹幕到她开口回：中位 ${s.waitP50 ?? '—'} 秒，九成在 ${s.waitP90 ?? '—'} 秒内`,
    `- 模型耗时：中位 ${s.modelP50 ?? '—'} 秒，九成在 ${s.modelP90 ?? '—'} 秒内`,
    `- 嘀咕：单独回复里 ${s.asideShare === null ? '—' : s.asideShare + '%'} 带嘀咕（${s.asides} 条）`,
    `- 回复来源：${Object.entries(s.sources).map(([k, v]) => `${k} ${v}`).join('，') || '—'}`,
    '', '## 留人和转化', '',
    `- 看到的观众 ${number(s.audience)} 人（进过场、说过话、送过礼或点过关注）；平均在线 ${number(s.avgOnline)}，估算每人停留 ${s.stayMinutes ?? '—'} 分钟（平均在线 ÷ 每分钟进场）`,
    `- 说过话的 ${number(s.speakers)} 人（${pct(s.speakShare)}）；送过礼的 ${number(s.givers)} 人（${pct(s.giftShare)}）；点关注的占 ${pct(s.followShare)}`,
    `- 礼物合计 ${s.diamonds === null ? '—' : number(s.diamonds) + ' 钻'}${s.unpricedGifts ? `（另有 ${s.unpricedGifts} 笔没有钻数）` : ''}`,
    `- 回访：${s.returning === null ? '—' : `${number(s.returning)} 人在之前 ${s.earlierShows} 场里来过（${pct(s.returningShare)}）`}`,
    '', '## 哪个节目留人', '', '在线变化只算演了 1 分钟以上的那几次，从开演到结束。', '',
    ...(s.stages.length ? ['| 节目 | 次数 | 分钟 | 弹幕/分钟 | 礼物 | 在线变化 |', '|---|---|---|---|---|---|',
      ...s.stages.map(x => `| ${cell(x.label)}${x.title ? '《' + cell(x.title) + '》' : ''} | ${x.times} | ${x.minutes} | ${x.commentsPerMinute ?? '—'} | ${x.gifts} | ${signed(x.onlineDelta)} |`)] : ['这场没有节目标记（开始画面输出后才有）。']),
    '', '## 单条才艺与歌舞留人榜（播前→播后 30 秒）', '',
    ...((s.clips || []).length ? ['| 节目 | 次数 | 均长(秒) | 触发来源 | 弹幕 | 礼物 | 播后30s均变 |', '|---|---|---|---|---|---|---|',
      ...s.clips.map(x => `| ${cell(x.label)}${x.title ? '《' + cell(x.title) + '》' : ''} | ${x.times} | ${x.avgSeconds} | ${cell(x.triggerText)} | ${x.comments} | ${x.gifts} | ${signed(x.avgOnlineDelta)} |`)] : ['这场没有单条才艺、舞蹈或歌曲记录。']),
    '', '## 切片素材标点（对应直播回放进度）', '',
    ...((s.highlights || []).length ? ['| 回放切入点 | 北京时间 | 来源 | 建议标题 | 问答 / 备注 |', '|---|---|---|---|---|',
      ...s.highlights.map(h => `| ${cell(h.cutOffset)} | ${cell(h.time)} | ${highlightSourceLabel(h.kind)} | ${cell(h.title)} | ${cell(h.question ? `${h.question} → ${h.answer}` : h.answer || '—')} |`)] : ['这场还没有切片标点或高光问答。']),
    '', '## 礼物', '',
    ...(s.giftKinds.length ? ['| 礼物 | 个数 | 人数 | 钻 |', '|---|---|---|---|', ...s.giftKinds.map(g => `| ${cell(g.gift)} | ${g.count} | ${g.givers} | ${g.diamonds ?? '—'} |`)] : ['没有。']),
    '', '## 节奏（每 10 分钟）', '', '| 开播后 | 在线 | 进场 | 弹幕 | 播出 | 礼物 |', '|---|---|---|---|---|---|',
    ...s.buckets.map(b => `| ${b.minute}–${b.minute + 10} 分钟 | ${b.online ?? '—'} | ${b.enters} | ${b.comments} | ${b.played} | ${b.gifts} |`),
    '', '## 重复的句子', '', ...(s.repeats.length ? s.repeats.map(r => `- 「${r.first}」／「${r.second}」（共用 ${r.shared} 字）`) : ['没有。']),
    '', '## 出错', '', ...(s.errors.length ? s.errors.map(e => `- ${clock(e.t)} ${e.where} ${e.code}：${e.message}`) : ['没有。']),
    '', '## 没回到的弹幕（最近 60 条，不含 666、哈哈哈这类）', '', ...(s.unanswered.length ? ['| 时间 | 昵称 | 弹幕 |', '|---|---|---|', ...s.unanswered.map(c => `| ${clock(c.t)} | ${cell(c.name)} | ${cell(c.text)} |`)] : ['没有。']), ''];
  return lines.join('\n');
}

/** 整场切片清单（Markdown，可直接复制到飞书 / 微信 / Obsidian 剪辑表）。 */
export function highlightsToMarkdown(name, highlights = []) {
  const list = Array.isArray(highlights) ? highlights : [];
  const lines = [
    `# 直播切片清单 ${name}`,
    '',
    '> 按「回放切入点」（已提前 3 秒预留缓冲）拖动抖音直播回放进度条，直接剪 30–50 秒竖屏短视频。',
    '',
    ...(list.length ? [
      '| 回放切入点 | 原事件点 | 北京时间 | 来源 | 建议标题 | 话题标签 | 问答 / 备注 |',
      '|---|---|---|---|---|---|---|',
      ...list.map(h => `| ${cell(h.cutOffset)} | ${cell(h.atOffset || h.cutOffset)} | ${cell(h.time)} | ${highlightSourceLabel(h.kind)} | ${cell(h.title)} | ${cell((h.tags || []).join(' '))} | ${cell(h.question ? `${h.question} → ${h.answer}` : h.answer || '—')} |`),
    ] : ['这场还没有切片标点或高光问答。']),
    '',
  ];
  return lines.join('\n');
}

function csvCell(value) {
  let text = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = "'" + text;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 整场切片表格（UTF-8 BOM CSV，Excel / WPS 直接双击打开不乱码，并防公式注入）。 */
export function highlightsToCsv(highlights = []) {
  const list = Array.isArray(highlights) ? highlights : [];
  const header = ['回放切入点', '原事件点', '北京时间', '来源', '建议标题', '话题标签', '观众提问', '阿鲸回复或备注'];
  const rows = [header, ...list.map(h => [
    h.cutOffset ?? '',
    h.atOffset ?? '',
    h.time ?? '',
    highlightSourceLabel(h.kind),
    h.title ?? '',
    (h.tags || []).join(' '),
    h.question ?? '',
    h.answer ?? '',
  ])];
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

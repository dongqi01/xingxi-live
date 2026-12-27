// V48 直播间评论持久化与问答实时监控复盘 (2026-11-14, Beijing time).
// Persists every incoming comment (both Douyin bridge danmaku and studio/rehearsal chat) and every Ajing reply
// (including internal `subtext` thought, spoken `text`, `aside`, `played` confirmation, and operator feedback/rewrites)
// to `.runtime/qa-monitor/<port>/qa-YYYYMMDD.jsonl` (git-ignored, Beijing date), and seamlessly reads `.runtime/live-logs/<port>/*.jsonl`.
import fs from 'node:fs';
import path from 'node:path';
import {beijingIso, maskContact, LOG_NAME, stageOf} from './live-log.mjs';
import {readLog, trivialComment} from './live-log-report.mjs';
import {longestShared} from './reply-style.mjs';
import {parseSongRequest} from '../public/song-requests.js';
import {parseDanceRequest} from '../public/dance-library.js';
import {resolveShortTheatreCommand} from '../public/short-theatre-library.js';
import {resolveStageClipCommand} from '../public/stage-clips.js';

const BEIJING = 8 * 3600e3;
const STAGE_SETTLE = 3000;
const pad = n => String(n).padStart(2, '0');
export const QA_FILE_NAME = /^qa-\d{8}\.jsonl$/;

/** qa-20261114.jsonl in Beijing time. */
export function beijingDayFile(ms) {
  const d = new Date(ms + BEIJING);
  return `qa-${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}.jsonl`;
}

const clip = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/gu, ' ').trim().slice(0, max);
const bare = value => String(value ?? '').normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '').replace(/本鲸/gu, '我');
const round1 = value => value === null || value === undefined ? null : Math.round(value * 10) / 10;
const quantile = (list, q) => {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
};

const FAREWELL_RE = /(?:晚安|先睡了?|去睡了?|困了睡|拜拜|再见|先走了?|撤了|溜了|下次再来)[呀啊啦哦喔吖咯!！。.~～\s]*$/u;
const STOCK_CLICHE_RE = /先别急着|说明你(?:在乎|还没|心里|是个)|在(?:这儿|这里)(?:陪你|陪着你|听着)|想说就说|慢慢来不着急|一切都会好起来|抱抱你|有我在呢|随时(?:来|可以)?找我|希望(?:这|对)?你(?:有帮助|有用)/u;
const ASSISTANT_LIST_RE = /首先[，,、]|其次[，,、]|最后[，,、]|第一[，,、]|第二[，,、]|总而言之|综上所述|(?:^|\s)[123][.、]\s*\S/u;
const META_LEAK_RE = /录好的(?:视频)?成片|预录(?:好的)?视频|不是(?:本鲸|我)?当场现编|系统(?:里|那头)?没给|系统(?:里|上)?没(?:有)?这(?:个|项)?(?:按钮|功能|开关)|(?:这个|本次|当前)会话(?:里|中)|本地数据库/u;
const UNASKED_DRAFT_RE = /(?:帮|替|给)你(?:把信)?(?:起个?草|拟(?:一?(?:段|封|句|个)))|拟(?:一?(?:段|封|个))[^。！？!?]{0,10}信头|(?:这封信的正文|收件人(?:写谁|你定|栏我这就写))/u;
const ASKED_WRITING_RE = /代写|写信|写封|文案|情书|道歉信|辞职信|请假条|祝福语|怎么写|帮我写|替我写|起草/u;
const SURVEY_CHOICE_RE = /还是[^。！？!?]{1,18}[？?]/u;
const COMMAND_QUOTE_RE = /[「」《》]/u;

export function classifyInteractiveCommand(rawText) {
  const s = String(rawText ?? '').trim();
  if (!s || s.length > 140) return null;
  if (/^[123]$/u.test(s)) return {kind: 'vote', label: '投票互动'};
  if (resolveStageClipCommand(s)) return {kind: 'clip', label: '才艺口令'};
  if (resolveShortTheatreCommand(s)) return {kind: 'theatre', label: '点舞/琴房口令'};
  if (parseDanceRequest(s)) return {kind: 'dance', label: '点舞口令'};
  if (parseSongRequest(s)) return {kind: 'song', label: '点歌口令'};
  if (/^(?:开盲盒|抽盲盒|盲盒|猜歌|用.{1,6}腔说.+)$/u.test(s)) return {kind: 'game', label: '小玩法口令'};
  return null;
}

/**
 * Persistent real-time comment & Q&A recorder.
 * Without `dir`, all write calls safely no-op so unit tests without directories leave zero files on disk.
 */
export function createQaMonitor({dir = null, now = Date.now} = {}) {
  let room = null, connected = false, stageKey = null, pendingKey = null, pendingSince = 0;
  const seenComments = new Set();
  const rememberComment = id => {
    if (!id) return false;
    if (seenComments.has(id)) return true;
    if (seenComments.size >= 4000) seenComments.delete(seenComments.values().next().value);
    seenComments.add(id);
    return false;
  };
  function currentFile() {
    if (!dir) return null;
    try { fs.mkdirSync(dir, {recursive: true}); } catch { return null; }
    return path.join(dir, beijingDayFile(now()));
  }
  function append(record) {
    const file = currentFile();
    if (!file) return false;
    try {
      fs.appendFileSync(file, JSON.stringify({t: beijingIso(now()), ...record}) + '\n');
      return true;
    } catch { return false; }
  }
  return {
    get dir() { return dir; },
    get currentFile() { return dir ? path.join(dir, beijingDayFile(now())) : null; },
    status(state) {
      if (!state || typeof state !== 'object') return;
      if (state.status === 'connected') { connected = true; room = state.roomId ? clip(state.roomId, 32) : null; }
      else if (state.active === false) { connected = false; room = null; stageKey = null; pendingKey = null; }
    },
    stage(frame) {
      if (!dir) return;
      const next = stageOf(frame); if (!next) return;
      const clipId = frame?.programme === 'theatre' && typeof frame.theatre?.id === 'string' ? clip(frame.theatre.id, 60) : '';
      const credit = frame?.programme === 'theatre' && typeof frame.theatre?.credit === 'string' ? frame.theatre.credit : '';
      const trigger = next.stage === 'clip' || next.stage === 'theatre'
        ? (credit === '自动轮播' ? 'auto' : credit === '点赞目标达成' ? 'like' : credit === '下班收工礼' ? 'signoff' : /^献给|送礼加演$/u.test(credit) ? 'gift' : /点播$|点舞$/u.test(credit) ? 'viewer' : '')
        : next.stage === 'dance' ? (/^献给/u.test(String(frame?.dance?.requester || '')) ? 'gift' : frame?.dance?.requester && frame.dance.requester !== '大家' && !/^local:/u.test(String(frame.dance.requester)) ? 'viewer' : '')
        : next.stage === 'song' && frame?.songRequests?.current?.requester ? 'viewer' : '';
      const key = next.stage + ':' + next.title + (clipId ? ':' + clipId : '');
      if (key === stageKey) { pendingKey = null; return; }
      if (stageKey !== null) {
        if (key !== pendingKey) { pendingKey = key; pendingSince = now(); return; }
        if (now() - pendingSince < STAGE_SETTLE) return;
      }
      stageKey = key; pendingKey = null;
      append({kind: 'stage', ...(room ? {room} : {}), stage: next.stage, ...(next.title ? {title: next.title} : {}), ...(clipId ? {clipId} : {}), ...(trigger ? {trigger} : {})});
    },
    /** Records a live bridge comment immediately on arrival (masked, no raw platform ID). */
    event(event) {
      if (!dir || !event || typeof event !== 'object' || event.type !== 'comment') return;
      const text = maskContact(clip(event.comment?.text, 1000));
      if (!text) return;
      const id = clip(event.queueId, 80) || `c-${now()}-${Math.random().toString(36).slice(2, 7)}`;
      if (rememberComment(id)) return;
      const viewer = typeof event.viewerKey === 'string' ? clip(event.viewerKey, 80) : null;
      const name = maskContact(clip(event.user?.nickname || '观众', 40));
      append({kind: 'comment', origin: 'bridge', ...(room ? {room} : {}), id, ...(viewer ? {viewer} : {}), name, text});
    },
    /**
     * Records a reply turn AND backfills any manual/studio messages that did not arrive via Douyin bridge,
     * so rehearsal chats and live Douyin streams are both 100% captured.
     */
    reply({messages = [], followUp = null, result, subtext = '', ms = null} = {}) {
      if (!dir || !result || typeof result !== 'object') return;
      const msgList = Array.isArray(messages) ? messages.filter(m => m && typeof m === 'object' && typeof m.text === 'string') : [];
      for (const [idx, m] of msgList.entries()) {
        const text = maskContact(clip(m.text, 1000));
        if (!text) continue;
        const id = clip(m.id || `${result.speechId || 'sp'}-m${idx}`, 80);
        if (rememberComment(id)) continue;
        const viewer = typeof m.viewerKey === 'string' ? clip(m.viewerKey, 80) : null;
        const name = maskContact(clip(m.user ?? m.displayName ?? m.name ?? '观众', 40));
        append({kind: 'comment', origin: connected ? 'bridge' : 'studio', ...(room ? {room} : {}), id, ...(viewer ? {viewer} : {}), name, text});
      }
      const byId = new Map(msgList.map((m, idx) => [clip(m.id || `${result.speechId || 'sp'}-m${idx}`, 80), m]));
      let to = (Array.isArray(result.replyTo) ? result.replyTo : []).slice(0, 12).map(rawId => {
        const id = clip(rawId, 80), m = byId.get(id);
        if (!m) return {id};
        const viewer = typeof m.viewerKey === 'string' ? clip(m.viewerKey, 80) : null;
        return {id, ...(viewer ? {viewer} : {}), name: maskContact(clip(m.user ?? m.displayName ?? m.name ?? '观众', 40)), text: maskContact(clip(m.text, 1000))};
      });
      if (!to.length && followUp && typeof followUp === 'object') {
        const viewer = typeof followUp.viewerKey === 'string' ? clip(followUp.viewerKey, 80) : null;
        const label = followUp.kind === 'after-welcome' ? '（进房未开口·主动二搭）' : '（答后沉默·主动追聊）';
        to = [{id: 'follow-up', ...(viewer ? {viewer} : {}), name: maskContact(clip(followUp.user || '观众', 40)), text: label}];
      }
      const cleanSub = maskContact(clip(subtext, 60));
      append({
        kind: 'reply',
        ...(room ? {room} : {}),
        session: clip(result.sessionId, 80),
        speech: clip(result.speechId, 80),
        source: clip(result.source, 40),
        ...(result.model ? {model: clip(result.model, 40)} : {}),
        topic: clip(result.topic, 40),
        business: clip(result.capability?.id || 'mailbox', 40),
        ...(result.followUp ? {followUp: clip(result.followUp, 24)} : {}),
        to,
        ...(cleanSub ? {subtext: cleanSub} : {}),
        text: maskContact(clip(result.text, 1000)),
        ...(result.aside ? {aside: maskContact(clip(result.aside, 200))} : {}),
        emotion: clip(result.emotion, 20),
        ...(result.gesture ? {gesture: clip(result.gesture, 20)} : {}),
        voiceStyle: clip(result.voiceStyle, 20),
        ...(Number.isFinite(ms) ? {ms: Math.round(ms)} : {}),
        ...(Number.isFinite(result.usage?.total_tokens) ? {tokens: result.usage.total_tokens} : {}),
      });
    },
    played({sessionId, speechId, startedAt} = {}) {
      if (!dir || typeof speechId !== 'string' || !speechId) return;
      append({kind: 'played', session: clip(sessionId, 80), speech: clip(speechId, 80), ...(startedAt instanceof Date && Number.isFinite(startedAt.getTime()) ? {started: beijingIso(startedAt.getTime())} : {})});
    },
    feedback({speechId = '', record} = {}) {
      if (!dir || !record || typeof record !== 'object') return;
      append({
        kind: 'feedback',
        ...(speechId ? {speech: clip(speechId, 80)} : {}),
        rating: record.rating,
        business: clip(record.business || 'mailbox', 40),
        viewer: maskContact(clip(record.viewer, 200)),
        reply: {text: maskContact(clip(record.reply?.text, 200)), ...(record.reply?.aside ? {aside: maskContact(clip(record.reply.aside, 80))} : {})},
        ...(record.rewrite ? {rewrite: {text: maskContact(clip(record.rewrite.text, 200)), ...(record.rewrite.aside ? {aside: maskContact(clip(record.rewrite.aside, 80))} : {})}} : {}),
        ...(record.direct ? {direct: true} : {}),
        ...(record.note ? {note: maskContact(clip(record.note, 100))} : {}),
      });
    },
  };
}

/** Reads local `reply-feedback*.jsonl` safely. */
export function readFeedbackFile(file) {
  if (!file) return [];
  let raw = '';
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const out = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { const item = JSON.parse(line); if (item && typeof item === 'object' && item.rating) out.push(item); } catch {}
  }
  return out;
}

/**
 * Diagnoses a single reply for AI-smelling patterns ("套话安抚", "客服分点", "撞句复读", "连环问卷", "过短冷场", "本鲸过密").
 */
export function diagnoseReplyQuality(reply, {priorSpoken = [], questionTexts = []} = {}) {
  const text = String(reply?.text ?? '').trim();
  const aside = String(reply?.aside ?? '').trim();
  const combined = `${text} ${aside}`.trim();
  const flags = [];
  if (!text) return {aiFlags: flags, aiRisk: 'good'};

  const isModel = !reply?.source || reply.source === 'deepseek';
  if (STOCK_CLICHE_RE.test(combined)) flags.push({code: 'stock-comfort', label: '套话安抚', level: 'high'});
  if (ASSISTANT_LIST_RE.test(text)) flags.push({code: 'assistant-list', label: '客服分点', level: 'high'});
  if (META_LEAK_RE.test(combined)) flags.push({code: 'meta-leak', label: '后台词穿帮', level: 'high'});
  if (UNASKED_DRAFT_RE.test(text) && !ASKED_WRITING_RE.test(questionTexts.join(' '))) {
    flags.push({code: 'pushy-draft', label: '强推代写信头', level: 'warn'});
  }

  if (priorSpoken.length && !COMMAND_QUOTE_RE.test(text)) {
    const recentSlice = priorSpoken.slice(-25);
    const maxRun = recentSlice.reduce((best, prev) => Math.max(best, longestShared(text, prev.text || '')), 0);
    if (maxRun >= 8) flags.push({code: 'repeat-phrase', label: `撞句复读(${maxRun}字)`, level: 'high'});
  }

  const realQuestion = questionTexts.some(q => !trivialComment(q));
  const bLen = bare(text).length;
  if (isModel && realQuestion && bLen > 0 && bLen < 14 && !/[？?！!…~～]\s*$/u.test(text)) {
    flags.push({code: 'dead-end-short', label: '过短冷场', level: 'warn'});
  }

  const qMarks = (text.match(/[？?]/gu) || []).length;
  const recentSurveyCount = priorSpoken.slice(-3).filter(prev => SURVEY_CHOICE_RE.test(prev.text || '')).length;
  if (qMarks >= 3 || (SURVEY_CHOICE_RE.test(text) && recentSurveyCount >= 2)) {
    flags.push({code: 'survey-bot', label: '连环问卷感', level: 'warn'});
  }

  const selfCount = (text.match(/本鲸/gu) || []).length;
  const recentSelf = priorSpoken.slice(-3).filter(prev => /本鲸/u.test(prev.text || '')).length;
  if (selfCount >= 2 || (selfCount >= 1 && recentSelf >= 2)) {
    flags.push({code: 'self-name-dense', label: '自称过密', level: 'warn'});
  }

  const aiRisk = flags.some(f => f.level === 'high') ? 'high' : flags.length ? 'warn' : 'good';
  return {aiFlags: flags, aiRisk};
}

/**
 * Lists unified sessions across `qaMonitorDir` (`qa:qa-YYYYMMDD.jsonl`) and `liveLogDir` (`live:YYYYMMDD-HHMMSS*.jsonl`).
 */
export function listQaSessions({qaMonitorDir = null, liveLogDir = null, limit = 40} = {}) {
  const items = [];
  const inspectFile = (prefix, dir, name) => {
    const file = path.join(dir, name);
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
    const lines = text.split('\n').filter(Boolean);
    if (!lines.length) return null;
    const tOf = line => /"t":"([^"]+)"/.exec(line)?.[1] ?? null;
    const start = tOf(lines[0]), end = tOf(lines.at(-1));
    const comments = lines.filter(l => l.includes('"kind":"comment"')).length;
    const replies = lines.filter(l => l.includes('"kind":"reply"')).length;
    const feedbacks = lines.filter(l => l.includes('"kind":"feedback"')).length;
    const ended = prefix === 'live' ? lines.at(-1).includes('"action":"end"') : false;
    const label = prefix === 'qa'
      ? `全量落盘 · ${name.slice(3, 7)}-${name.slice(7, 9)}-${name.slice(9, 11)}（评论 ${comments} · 回复 ${replies}）`
      : `开播场次 · ${name.slice(0, 4)}-${name.slice(4, 6)}-${name.slice(6, 8)} ${name.slice(9, 11)}:${name.slice(11, 13)}（弹幕 ${comments} · 回复 ${replies}${ended ? '' : ' · 直播中'}）`;
    return {
      id: `${prefix}:${name}`,
      kind: prefix,
      name,
      label,
      start,
      end,
      ended,
      comments,
      replies,
      feedbacks,
      sortKey: end || start || name,
    };
  };

  if (qaMonitorDir) {
    try {
      for (const name of fs.readdirSync(qaMonitorDir).filter(n => QA_FILE_NAME.test(n)).sort().reverse().slice(0, limit)) {
        const info = inspectFile('qa', qaMonitorDir, name);
        if (info) items.push(info);
      }
    } catch {}
  }
  if (liveLogDir) {
    try {
      for (const name of fs.readdirSync(liveLogDir).filter(n => LOG_NAME.test(n)).sort().reverse().slice(0, limit)) {
        const info = inspectFile('live', liveLogDir, name);
        if (info) items.push(info);
      }
    } catch {}
  }
  return items.sort((a, b) => String(b.sortKey).localeCompare(String(a.sortKey))).slice(0, limit);
}

/** Resolves a validated session id (`qa:qa-YYYYMMDD.jsonl` or `live:YYYYMMDD-HHMMSS*.jsonl`) to a local file path, or null. */
export function resolveQaSessionFile(sessionId, {qaMonitorDir = null, liveLogDir = null} = {}) {
  const raw = String(sessionId ?? '').trim();
  if (raw.startsWith('qa:')) {
    const name = raw.slice(3);
    return qaMonitorDir && QA_FILE_NAME.test(name) ? path.join(qaMonitorDir, name) : null;
  }
  if (raw.startsWith('live:')) {
    const name = raw.slice(5);
    return liveLogDir && LOG_NAME.test(name) ? path.join(liveLogDir, name) : null;
  }
  if (QA_FILE_NAME.test(raw) && qaMonitorDir) return path.join(qaMonitorDir, raw);
  if (LOG_NAME.test(raw) && liveLogDir) return path.join(liveLogDir, raw);
  return null;
}

const atMs = r => Date.parse(r?.t || '');
const viewerIdOf = item => (item?.viewer ? `k:${item.viewer}` : item?.name ? `n:${item.name}` : '');

/**
 * Enriches a `live:` session's records (including cross-midnight streams spanning 2+ Beijing days)
 * with `subtext`, `model`, `followUp`, `gesture`, `viewer` keys, and inline `feedback` from `qa-YYYYMMDD.jsonl`.
 */
export function enrichLiveRecordsWithQa(records, qaMonitorDir = null) {
  const list = Array.isArray(records) ? records : [];
  if (!qaMonitorDir || !list.length) return list;
  const days = new Set();
  for (const r of list) {
    const iso = typeof r?.t === 'string' ? r.t : '';
    if (/^\d{4}-\d{2}-\d{2}/u.test(iso)) days.add(iso.slice(0, 10).replace(/-/gu, ''));
  }
  if (!days.size) return list;

  const qaComments = new Map();
  const qaReplies = new Map();
  const qaFeedbacks = [];
  for (const day of [...days].sort()) {
    const qaFile = path.join(qaMonitorDir, `qa-${day}.jsonl`);
    if (!fs.existsSync(qaFile)) continue;
    for (const row of readLog(qaFile)) {
      if (row.kind === 'comment' && row.id && !qaComments.has(row.id)) qaComments.set(row.id, row);
      else if (row.kind === 'reply' && row.speech && !qaReplies.has(row.speech)) qaReplies.set(row.speech, row);
      else if (row.kind === 'feedback') qaFeedbacks.push(row);
    }
  }
  if (!qaComments.size && !qaReplies.size && !qaFeedbacks.length) return list;

  const sessionSpeeches = new Set();
  const existingFbKeys = new Set();
  const enriched = list.map(r => {
    if (!r || typeof r !== 'object') return r;
    if (r.kind === 'comment' && r.id) {
      const qc = qaComments.get(r.id);
      if (!qc) return r;
      return {
        ...r,
        ...(qc.viewer && !r.viewer ? {viewer: qc.viewer} : {}),
        ...(qc.origin && !r.origin ? {origin: qc.origin} : {}),
      };
    }
    if (r.kind === 'reply' && r.speech) {
      sessionSpeeches.add(r.speech);
      const qr = qaReplies.get(r.speech);
      if (!qr) return r;
      const qrToById = new Map((Array.isArray(qr.to) ? qr.to : []).filter(x => x?.id).map(x => [x.id, x]));
      const mergedTo = Array.isArray(r.to)
        ? r.to.map(item => {
          const qt = item?.id ? qrToById.get(item.id) : null;
          const qc = item?.id ? qaComments.get(item.id) : null;
          const viewer = item?.viewer || qt?.viewer || qc?.viewer || '';
          return viewer && !item?.viewer ? {...item, viewer} : item;
        })
        : r.to;
      return {
        ...r,
        ...(qr.subtext && !r.subtext ? {subtext: qr.subtext} : {}),
        ...(qr.model && !r.model ? {model: qr.model} : {}),
        ...(qr.followUp && !r.followUp ? {followUp: qr.followUp} : {}),
        ...(qr.gesture && !r.gesture ? {gesture: qr.gesture} : {}),
        ...(mergedTo ? {to: mergedTo} : {}),
      };
    }
    if (r.kind === 'feedback') {
      existingFbKeys.add(`${r.speech || ''}|${r.rating || ''}|${r.rewrite?.text || ''}`);
    }
    return r;
  });

  for (const fb of qaFeedbacks) {
    if (!fb.speech || !sessionSpeeches.has(fb.speech)) continue;
    const k = `${fb.speech}|${fb.rating || ''}|${fb.rewrite?.text || ''}`;
    if (existingFbKeys.has(k)) continue;
    existingFbKeys.add(k);
    enriched.push(fb);
  }
  return enriched;
}

/**
 * Backfills stage transitions from `liveLogDir` into historical `qa-YYYYMMDD.jsonl` ledgers recorded before V51.
 * Deduplicates by second-level timestamp + stage + title so a later V51 restart on the same day never hides earlier hours.
 */
export function backfillQaStages(records, liveLogDir = null) {
  const list = Array.isArray(records) ? records : [];
  if (!liveLogDir || !list.length) return list;
  const days = new Set();
  const seenStageKeys = new Set();
  for (const r of list) {
    const iso = typeof r?.t === 'string' ? r.t : '';
    if (/^\d{4}-\d{2}-\d{2}/u.test(iso)) days.add(iso.slice(0, 10));
    if (r?.kind === 'stage' && iso) {
      seenStageKeys.add(`${iso.slice(0, 19)}|${r.stage || ''}|${r.title || ''}`);
    }
  }
  if (!days.size) return list;
  let names = [];
  try { names = fs.readdirSync(liveLogDir).filter(n => LOG_NAME.test(n)).sort(); } catch { return list; }
  const extraStages = [];
  for (const name of names) {
    for (const row of readLog(path.join(liveLogDir, name))) {
      if (row.kind === 'stage' && typeof row.t === 'string' && days.has(row.t.slice(0, 10))) {
        const key = `${row.t.slice(0, 19)}|${row.stage || ''}|${row.title || ''}`;
        if (!seenStageKeys.has(key)) {
          seenStageKeys.add(key);
          extraStages.push(row);
        }
      }
    }
  }
  if (!extraStages.length) return list;
  return [...list, ...extraStages].sort((a, b) => (atMs(a) || 0) - (atMs(b) || 0));
}

export const AGGREGATE_SESSION_IDS = new Set(['all', 'all-live', 'all-qa']);

/**
 * Loads and deduplicates records across all historical `live:` broadcast sessions (`all` / `all-live`)
 * or all daily `qa:` ledgers (`all-qa`), sorted chronologically.
 */
export function loadAggregatedQaRecords(mode = 'all-live', {qaMonitorDir = null, liveLogDir = null} = {}) {
  const wantQa = mode === 'all-qa';
  const merged = [];
  if (!wantQa && liveLogDir) {
    let liveNames = [];
    try { liveNames = fs.readdirSync(liveLogDir).filter(n => LOG_NAME.test(n)).sort(); } catch {}
    for (const name of liveNames) {
      let rows = [];
      try { rows = readLog(path.join(liveLogDir, name)); } catch { continue; }
      const enriched = qaMonitorDir ? enrichLiveRecordsWithQa(rows, qaMonitorDir) : rows;
      merged.push(...enriched);
    }
    if (merged.length || !qaMonitorDir) {
      return merged.sort((a, b) => (atMs(a) || 0) - (atMs(b) || 0));
    }
  }
  if (qaMonitorDir) {
    let qaNames = [];
    try { qaNames = fs.readdirSync(qaMonitorDir).filter(n => QA_FILE_NAME.test(n)).sort(); } catch {}
    for (const name of qaNames) {
      let rows = [];
      try { rows = readLog(path.join(qaMonitorDir, name)); } catch { continue; }
      merged.push(...rows);
    }
    const withStages = liveLogDir ? backfillQaStages(merged, liveLogDir) : merged;
    return withStages.sort((a, b) => (atMs(a) || 0) - (atMs(b) || 0));
  }
  return [];
}

const STAGE_TYPE_LABELS = {
  chat: '聊天待机',
  song: '唱歌',
  dance: '舞蹈',
  clip: '才艺短片',
  theatre: '小剧场/琴房',
  comedy: '下班脱口秀',
  game: '互动小玩法',
  meal: '干饭时刻',
};

const STAGE_TRIGGER_LABELS = {
  viewer: '观众点播',
  gift: '礼物加演',
  like: '点赞达成',
  auto: '自动暖场',
  signoff: '收工谢幕',
};

/**
 * Builds the complete real-time monitoring & post-stream review snapshot from log records + feedback ledger.
 */
export function buildQaSnapshot(records, {feedbackRecords = [], nowMs = Date.now(), isLive = false, corpusStats = null} = {}) {
  const list = Array.isArray(records) ? records : [];
  const comments = list.filter(r => r.kind === 'comment');
  const replies = list.filter(r => r.kind === 'reply');
  const inLogFeedback = list.filter(r => r.kind === 'feedback');
  const playedAt = new Map();
  for (const r of list) if (r.kind === 'played' && r.speech && !playedAt.has(r.speech)) playedAt.set(r.speech, r.t);
  // V56: when she started saying it (played records since V56 carry `started`); older ledgers only know when she finished.
  const startedAt = new Map();
  for (const r of list) if (r.kind === 'played' && r.speech && typeof r.started === 'string' && !startedAt.has(r.speech)) startedAt.set(r.speech, r.started);

  const knowsPlayed = playedAt.size > 0;
  const commentById = new Map(comments.filter(c => c.id).map(c => [c.id, c]));

  // Index feedback by speech id first, then by normalized (viewer + reply.text)
  const feedbackBySpeech = new Map();
  const feedbackBySig = new Map();
  const sigOf = (viewer, replyText) => `${bare(viewer).slice(0, 60)}||${bare(replyText).slice(0, 80)}`;
  for (const fb of [...feedbackRecords, ...inLogFeedback]) {
    if (!fb || typeof fb !== 'object') continue;
    const entry = {
      rating: fb.rating,
      ...(fb.rewrite?.text ? {rewrite: {text: fb.rewrite.text, ...(fb.rewrite.aside ? {aside: fb.rewrite.aside} : {})}} : {}),
      ...(fb.direct ? {direct: true} : {}),
      ...(fb.at || fb.t ? {at: fb.at || fb.t} : {}),
      ...(fb.note ? {note: fb.note} : {}),
    };
    if (fb.speech) feedbackBySpeech.set(fb.speech, entry);
    if (fb.viewer && fb.reply?.text) feedbackBySig.set(sigOf(fb.viewer, fb.reply.text), entry);
  }

  // Group comments by viewer identity for O(1) multi-turn continuation lookup
  const commentsByViewer = new Map();
  for (const c of comments) {
    const vid = viewerIdOf(c);
    if (!vid) continue;
    let arr = commentsByViewer.get(vid);
    if (!arr) { arr = []; commentsByViewer.set(vid, arr); }
    arr.push(c);
  }

  const lastEventMs = list.reduce((mx, r) => { const ms = atMs(r); return Number.isFinite(ms) && ms > mx ? ms : mx; }, 0);
  const horizonMs = isLive ? Math.max(nowMs, lastEventMs) : lastEventMs;

  const answeredCommentStatus = new Map(); // comment.id -> {status: 'played'|'replied', speech}
  const priorSpoken = [];
  const flagCounts = new Map();
  const waits = [];
  const firstSoundWaits = [];
  const modelLatencies = [];

  const pairs = replies.map(r => {
    const played = knowsPlayed ? playedAt.has(r.speech) : true;
    const spokenTimeIso = playedAt.get(r.speech) || r.t;
    const spokenMs = Date.parse(spokenTimeIso || '');
    if (r.source === 'deepseek' && Number.isFinite(r.ms)) modelLatencies.push(r.ms);

    const enrichedTo = (Array.isArray(r.to) ? r.to : []).map(item => {
      const orig = item?.id ? commentById.get(item.id) : null;
      const status = played ? 'played' : 'replied';
      if (item?.id) {
        const prev = answeredCommentStatus.get(item.id);
        if (!prev || status === 'played') answeredCommentStatus.set(item.id, {status, speech: r.speech});
      }
      if (orig && played && Number.isFinite(spokenMs) && Number.isFinite(atMs(orig)) && spokenMs >= atMs(orig)) {
        waits.push((spokenMs - atMs(orig)) / 1000);
        const startedMs = Date.parse(startedAt.get(r.speech) || '');
        if (Number.isFinite(startedMs) && startedMs >= atMs(orig)) firstSoundWaits.push((startedMs - atMs(orig)) / 1000);
      }
      return {
        id: item?.id || '',
        viewer: item?.viewer || orig?.viewer || null,
        name: item?.name || orig?.name || '观众',
        text: item?.text || orig?.text || '',
        t: orig?.t || r.t,
      };
    });

    const primary = enrichedTo[0] || null;
    const viewerKey = primary ? viewerIdOf(primary) : '';
    const viewerName = enrichedTo.length > 1
      ? [...new Set(enrichedTo.map(x => x.name).filter(Boolean))].join('、')
      : (primary?.name || '观众');
    const questionTexts = enrichedTo.map(x => x.text).filter(Boolean);
    const questionText = questionTexts.join(' / ');

    const {aiFlags, aiRisk} = diagnoseReplyQuality(r, {priorSpoken, questionTexts});
    if (played) {
      priorSpoken.push(r);
      for (const f of aiFlags) {
        const cur = flagCounts.get(f.code) || {code: f.code, label: f.label.replace(/\(\d+字\)$/u, ''), count: 0};
        cur.count++;
        flagCounts.set(f.code, cur);
      }
    }

    // Check if the viewer sent another comment within 180s after Ajing answered
    let continuation = {status: 'not-applicable', continued: null};
    const isRoundup = r.topic === 'roundup' || new Set(enrichedTo.map(viewerIdOf).filter(Boolean)).size > 1;
    const isFarewell = questionTexts.length > 0 && questionTexts.every(q => FAREWELL_RE.test(q.trim()));
    if (played && !isRoundup && viewerKey && Number.isFinite(spokenMs)) {
      const timeline = commentsByViewer.get(viewerKey) || [];
      const answeredIds = new Set(enrichedTo.map(x => x.id).filter(Boolean));
      const nextMsg = timeline.find(c => !answeredIds.has(c.id) && Number.isFinite(atMs(c)) && atMs(c) > spokenMs && atMs(c) - spokenMs <= 180000);
      if (nextMsg) {
        continuation = {
          status: 'continued',
          continued: true,
          afterSec: Math.max(1, Math.round((atMs(nextMsg) - spokenMs) / 1000)),
          nextText: nextMsg.text,
          nextTime: nextMsg.t,
        };
      } else if (isFarewell) {
        continuation = {status: 'farewell', continued: null};
      } else if (horizonMs - spokenMs < 45000 && isLive) {
        continuation = {status: 'waiting', continued: null};
      } else {
        continuation = {status: 'dropoff', continued: false};
      }
    }

    const fb = (r.speech && feedbackBySpeech.get(r.speech)) || feedbackBySig.get(sigOf(questionText, r.text)) || null;

    return {
      speech: r.speech || '',
      session: r.session || '',
      t: r.t,
      playedAt: playedAt.get(r.speech) || null,
      startedAt: startedAt.get(r.speech) || null,
      played: knowsPlayed ? played : true,
      source: r.source || 'unknown',
      model: r.model || '',
      topic: r.topic || '',
      business: r.business || 'mailbox',
      followUp: r.followUp || '',
      to: enrichedTo,
      viewerKey,
      viewerName,
      questionText,
      subtext: r.subtext || '',
      text: r.text || '',
      aside: r.aside || '',
      emotion: r.emotion || 'neutral',
      gesture: r.gesture || '',
      voiceStyle: r.voiceStyle || 'gentle',
      ms: r.ms ?? null,
      tokens: r.tokens ?? null,
      aiFlags,
      aiRisk,
      continuation,
      feedback: fb,
    };
  });

  // Build comment stream rows + viewer leaderboard
  const viewerMap = new Map();
  const commentRows = comments.map(c => {
    const trivial = trivialComment(c.text);
    const ans = c.id ? answeredCommentStatus.get(c.id) : null;
    const cmd = !ans && !trivial ? classifyInteractiveCommand(c.text) : null;
    const status = ans ? ans.status : (cmd ? 'command' : (trivial ? 'trivial' : 'unanswered'));
    const vid = viewerIdOf(c);
    if (vid) {
      const v = viewerMap.get(vid) || {key: vid, name: c.name || '观众', comments: 0, realComments: 0, answered: 0, continued: 0, lastAt: c.t};
      v.comments++;
      if (!trivial) v.realComments++;
      if (ans?.status === 'played' || cmd) v.answered++;
      v.lastAt = c.t;
      if (c.name && v.name === '观众') v.name = c.name;
      viewerMap.set(vid, v);
    }
    return {
      id: c.id || '',
      t: c.t,
      origin: c.origin || 'bridge',
      viewerKey: vid,
      name: c.name || '观众',
      text: c.text || '',
      trivial,
      status,
      ...(cmd ? {commandKind: cmd.kind, commandLabel: cmd.label} : {}),
      speech: ans?.speech || '',
    };
  });

  for (const p of pairs) {
    if (p.continuation.continued === true && p.viewerKey && viewerMap.has(p.viewerKey)) {
      viewerMap.get(p.viewerKey).continued++;
    }
  }

  // Build stage performance timeline (songs, dances, short clips, piano/theatre, etc.)
  const rawStages = list
    .filter(r => r && r.kind === 'stage' && typeof r.stage === 'string')
    .slice()
    .sort((a, b) => (atMs(a) || 0) - (atMs(b) || 0));
  const stagePerformances = [];
  const stageBreakdown = {};
  for (let i = 0; i < rawStages.length; i++) {
    const cur = rawStages[i];
    if (cur.stage === 'chat') continue;
    const startMs = atMs(cur);
    const next = rawStages[i + 1] || null;
    const endMs = next ? atMs(next) : lastEventMs;
    const durationSec = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
      ? Math.round((endMs - startMs) / 1000)
      : null;
    stageBreakdown[cur.stage] = (stageBreakdown[cur.stage] || 0) + 1;
    stagePerformances.push({
      t: cur.t,
      endT: next?.t || null,
      stage: cur.stage,
      stageLabel: STAGE_TYPE_LABELS[cur.stage] || cur.stage,
      title: cur.title || STAGE_TYPE_LABELS[cur.stage] || cur.stage,
      clipId: cur.clipId || '',
      trigger: cur.trigger || '',
      triggerLabel: STAGE_TRIGGER_LABELS[cur.trigger] || (cur.trigger || '系统排播'),
      durationSec,
    });
  }

  const realComments = commentRows.filter(c => !c.trivial);
  const commandComments = realComments.filter(c => c.status === 'command').length;
  const handledReal = realComments.filter(c => c.status === 'played' || c.status === 'command' || (!knowsPlayed && c.status === 'replied'));
  const spokenPairs = pairs.filter(p => p.played);
  const eligibleCont = spokenPairs.filter(p => p.continuation.continued !== null);
  const continuedPairs = eligibleCont.filter(p => p.continuation.continued === true);
  const dropoffPairs = eligibleCont.filter(p => p.continuation.continued === false);
  const aiSuspectPairs = spokenPairs.filter(p => p.aiFlags.length > 0);
  const aiHighPairs = spokenPairs.filter(p => p.aiRisk === 'high');

  const ratedHumanCount = pairs.filter(p => p.feedback?.rating === 'human').length;
  const ratedAiCount = pairs.filter(p => p.feedback?.rating === 'ai' && !p.feedback?.rewrite).length;
  const rewrittenCount = pairs.filter(p => p.feedback?.rewrite?.text).length;

  const pct = (num, den) => den > 0 ? round1(num / den * 100) : null;

  return {
    summary: {
      start: list[0]?.t || null,
      end: list.at(-1)?.t || null,
      totalComments: commentRows.length,
      realComments: realComments.length,
      trivialComments: commentRows.length - realComments.length,
      commandComments,
      unansweredReal: realComments.length - handledReal.length,
      uniqueSpeakers: viewerMap.size,
      answeredSpeakers: [...viewerMap.values()].filter(v => v.answered > 0).length,
      totalReplies: pairs.length,
      playedReplies: spokenPairs.length,
      unplayedReplies: pairs.length - spokenPairs.length,
      coveragePct: pct(handledReal.length, realComments.length),
      stagePerformances: stagePerformances.length,
      stageBreakdown,
      eligibleContinuation: eligibleCont.length,
      continuedCount: continuedPairs.length,
      dropoffCount: dropoffPairs.length,
      continuationPct: pct(continuedPairs.length, eligibleCont.length),
      aiSuspectCount: aiSuspectPairs.length,
      aiHighCount: aiHighPairs.length,
      aiSuspectPct: pct(aiSuspectPairs.length, spokenPairs.length),
      subtextCount: pairs.filter(p => p.subtext).length,
      ratedHumanCount,
      ratedAiCount,
      rewrittenCount,
      waitP50Sec: round1(quantile(waits, 0.5)),
      // V56: 弹幕到她开口（不含念这句话本身的时长）; null for ledgers recorded before V56.
      firstSoundP50Sec: round1(quantile(firstSoundWaits, 0.5)),
      firstSoundP90Sec: round1(quantile(firstSoundWaits, 0.9)),
      firstSoundSamples: firstSoundWaits.length,
      modelP50Sec: round1(quantile(modelLatencies, 0.5) === null ? null : quantile(modelLatencies, 0.5) / 1000),
      aiFlagBreakdown: [...flagCounts.values()].sort((a, b) => b.count - a.count),
      ...(corpusStats ? {corpus: corpusStats} : {}),
    },
    comments: commentRows.slice(-5000).reverse(),
    pairs: [...pairs].reverse().slice(0, 5000),
    stages: [...stagePerformances].reverse().slice(0, 1000),
    viewers: [...viewerMap.values()]
      .sort((a, b) => b.continued - a.continued || b.realComments - a.realComments || b.comments - a.comments)
      .slice(0, 200),
  };
}

function csvCell(value) {
  let text = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = "'" + text;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Exports full Q&A + AI-diagnosis review sheet as UTF-8 BOM CSV for Excel/WPS. */
export function exportQaCsv(snapshot) {
  const header = [
    '北京时间', '观众昵称', '观众提问', '阿鲸读心潜台词(subtext)', '大肥鱼回答(text)', '小声嘀咕(aside)',
    '情绪(emotion)', '动作(gesture)', '声线(voiceStyle)', '是否实播', '模型耗时(ms)',
    '后续接话状态', '观众下一句反馈', 'AI腔自动诊断', '人工打标', '人工改写示范',
  ];
  const pairsChrono = [...(snapshot?.pairs || [])].reverse();
  const rows = [header, ...pairsChrono.map(p => [
    p.t ? p.t.slice(0, 19).replace('T', ' ') : '',
    p.viewerName || '',
    p.questionText || '',
    p.subtext || '',
    p.text || '',
    p.aside || '',
    p.emotion || '',
    p.gesture || '',
    p.voiceStyle || '',
    p.played ? '已播出' : '未播出',
    p.ms ?? '',
    p.continuation?.continued === true ? `${p.continuation.afterSec}秒后接话` : p.continuation?.continued === false ? '单轮沉默' : (p.continuation?.status || ''),
    p.continuation?.nextText || '',
    (p.aiFlags || []).map(f => f.label).join(' | ') || '自然',
    p.feedback?.rewrite ? '已改写(DPO)' : p.feedback?.rating === 'human' ? '像真人' : p.feedback?.rating === 'ai' ? '像AI' : '',
    p.feedback?.rewrite?.text ? `${p.feedback.rewrite.text}${p.feedback.rewrite.aside ? ` （小声：${p.feedback.rewrite.aside}）` : ''}` : '',
  ])];
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const mdCell = v => String(v ?? '').replace(/\|/g, '｜').replace(/\r?\n/g, ' ');

/** Exports structured Markdown post-stream reply quality & anti-AI review report. */
export function exportQaMarkdown(title, snapshot) {
  const s = snapshot?.summary || {};
  const pairs = snapshot?.pairs || [];
  const stages = [...(snapshot?.stages || [])].reverse();
  const suspects = pairs.filter(p => p.played && p.aiFlags.length > 0).slice(0, 25);
  const dropoffs = pairs.filter(p => p.played && p.continuation?.continued === false && !p.aiFlags.length).slice(0, 20);
  const wins = pairs.filter(p => p.played && p.continuation?.continued === true).slice(0, 15);
  const rewrites = pairs.filter(p => p.feedback?.rewrite?.text);
  const missed = (snapshot?.comments || []).filter(c => c.status === 'unanswered' && !c.trivial).slice(0, 30);

  const lines = [
    `# 大肥鱼问答质量与去AI化复盘报告 · ${title}`,
    '',
    `- **评论落盘**：总计 ${s.totalComments ?? 0} 条（有效提问/口令 ${s.realComments ?? 0} 条，其中才艺/点歌口令 ${s.commandComments ?? 0} 条，纯互动刷屏 ${s.trivialComments ?? 0} 条），发言观众 ${s.uniqueSpeakers ?? 0} 人`,
    `- **问答接住率**：生成回复 ${s.totalReplies ?? 0} 条，实播 ${s.playedReplies ?? 0} 条，有效覆盖率 **${s.coveragePct === null ? '—' : s.coveragePct + '%'}**（未接住 ${s.unansweredReal ?? 0} 条）`,
    `- **舞台歌舞才艺**：共演出 ${s.stagePerformances ?? 0} 次（唱歌 ${s.stageBreakdown?.song ?? 0} · 跳舞 ${s.stageBreakdown?.dance ?? 0} · 才艺短片 ${s.stageBreakdown?.clip ?? 0} · 琴房/小剧场 ${s.stageBreakdown?.theatre ?? 0}）`,
    `- **真人感核心北极星 · 观众二次接话率**：**${s.continuationPct === null ? '—' : s.continuationPct + '%'}**（${s.continuedCount ?? 0} / ${s.eligibleContinuation ?? 0} 轮在阿鲸回完 3 分钟内继续发言）`,
    `- **疑似 AI 腔检出**：${s.aiSuspectCount ?? 0} 条（${s.aiSuspectPct === null ? '—' : s.aiSuspectPct + '%'}）${(s.aiFlagBreakdown || []).length ? ' —— ' + s.aiFlagBreakdown.map(f => `${f.label} ${f.count}`).join('、') : ''}`,
    `- **速度指标**：弹幕到开口中位 ${s.firstSoundP50Sec ?? '—'} 秒（p90 ${s.firstSoundP90Sec ?? '—'} 秒）· 弹幕到念完中位 ${s.waitP50Sec ?? '—'} 秒 · 模型推理中位 ${s.modelP50Sec ?? '—'} 秒`,
    `- **本场训练反哺**：标「像真人」 ${s.ratedHumanCount ?? 0} 条 · 标「像AI」 ${s.ratedAiCount ?? 0} 条 · 现场改写 DPO 对 ${s.rewrittenCount ?? 0} 组`,
    '',
    '## 1. 疑似 AI 腔重点待改回合',
    '',
    ...(suspects.length ? [
      '| 时间 | 观众提问 | 大肥鱼原回复 | 检出问题 | 后续接话 |',
      '|---|---|---|---|---|',
      ...suspects.map(p => `| ${p.t?.slice(11, 19) || '—'} | ${mdCell(p.viewerName)}：${mdCell(p.questionText)} | ${mdCell(p.text)}${p.aside ? ` *(小声：${mdCell(p.aside)})*` : ''} | ${mdCell(p.aiFlags.map(f => f.label).join('、'))} | ${p.continuation?.continued ? `✅ +${p.continuation.afterSec}s 续聊` : p.continuation?.continued === false ? '💔 沉默' : '—'} |`),
    ] : ['本场未检出明显套话、复读或客服腔。']),
    '',
    '## 2. 单轮沉默流失点（观众听完未再接话）',
    '',
    ...(dropoffs.length ? [
      '| 时间 | 观众提问 | 阿鲸潜台词 | 大肥鱼回复 |',
      '|---|---|---|---|',
      ...dropoffs.map(p => `| ${p.t?.slice(11, 19) || '—'} | ${mdCell(p.viewerName)}：${mdCell(p.questionText)} | ${mdCell(p.subtext || '—')} | ${mdCell(p.text)} |`),
    ] : ['暂无单轮沉默记录。']),
    '',
    '## 3. 多轮聊热好样本（观众快速追评接梗）',
    '',
    ...(wins.length ? [
      '| 时间 | 观众首句 | 大肥鱼回复 | 观众追评反应 |',
      '|---|---|---|---|',
      ...wins.map(p => `| ${p.t?.slice(11, 19) || '—'} | ${mdCell(p.viewerName)}：${mdCell(p.questionText)} | ${mdCell(p.text)} | +${p.continuation.afterSec}s：「${mdCell(p.continuation.nextText)}」 |`),
    ] : ['暂无多轮续聊样本。']),
    '',
    '## 4. 已人工改写沉淀的训练对（DPO / 示范库）',
    '',
    ...(rewrites.length ? [
      '| 观众提问 | 原 AI 腔回复 (Rejected) | 人工改写示范 (Chosen) |',
      '|---|---|---|',
      ...rewrites.map(p => `| ${mdCell(p.questionText)} | ${mdCell(p.text)} | ${mdCell(p.feedback.rewrite.text)}${p.feedback.rewrite.aside ? ` *(小声：${mdCell(p.feedback.rewrite.aside)})*` : ''} |`),
    ] : ['本场暂未提交改写示范。']),
    '',
    '## 5. 舞台歌舞与才艺演出明细（最近 40 次）',
    '',
    ...(stages.length ? [
      '| 时间 | 类型 | 节目名称 | 触发来源 | 时长(秒) |',
      '|---|---|---|---|---|',
      ...stages.slice(-40).map(st => `| ${st.t?.slice(11, 19) || '—'} | ${mdCell(st.stageLabel)} | ${mdCell(st.title)} | ${mdCell(st.triggerLabel)} | ${st.durationSec ?? '—'} |`),
    ] : ['本场暂无歌舞才艺演出记录。']),
    '',
    '## 6. 未接住的有效观众评论（最近 30 条）',
    '',
    ...(missed.length ? [
      '| 时间 | 观众 | 评论内容 |',
      '|---|---|---|',
      ...missed.map(c => `| ${c.t?.slice(11, 19) || '—'} | ${mdCell(c.name)} | ${mdCell(c.text)} |`),
    ] : ['有效提问均已回复。']),
    '',
  ];
  return lines.join('\n');
}

/**
 * Exports DPO preference pairs (`chosen` vs `rejected`) + approved human SFT rows as JSONL
 * from both session pairs and the global local `reply-feedback.jsonl` file.
 */
export function exportDpoJsonl({pairs = [], feedbackRecords = []} = {}) {
  const out = [];
  const seen = new Set();
  for (const fb of feedbackRecords) {
    if (!fb || typeof fb !== 'object' || !fb.viewer || !fb.reply?.text) continue;
    const key = `${bare(fb.viewer)}||${bare(fb.reply.text)}||${bare(fb.rewrite?.text || '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (fb.rating === 'ai' && fb.rewrite?.text) {
      out.push(JSON.stringify({
        kind: 'dpo-pair',
        at: fb.at || null,
        business: fb.business || 'mailbox',
        viewer: maskContact(fb.viewer),
        chosen: {text: maskContact(fb.rewrite.text), ...(fb.rewrite.aside ? {aside: maskContact(fb.rewrite.aside)} : {})},
        rejected: {text: maskContact(fb.reply.text), ...(fb.reply.aside ? {aside: maskContact(fb.reply.aside)} : {})},
      }));
    } else if (fb.rating === 'human') {
      out.push(JSON.stringify({
        kind: fb.direct ? 'operator-direct' : 'human-approved',
        at: fb.at || null,
        business: fb.business || 'mailbox',
        viewer: maskContact(fb.viewer),
        chosen: {text: maskContact(fb.reply.text), ...(fb.reply.aside ? {aside: maskContact(fb.reply.aside)} : {})},
      }));
    }
  }
  for (const p of pairs) {
    if (!p?.feedback || !p.questionText || !p.text) continue;
    const key = `${bare(p.questionText)}||${bare(p.text)}||${bare(p.feedback.rewrite?.text || '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (p.feedback.rewrite?.text) {
      out.push(JSON.stringify({
        kind: 'dpo-pair',
        at: p.feedback.at || p.t || null,
        business: p.business || 'mailbox',
        viewer: maskContact(p.questionText),
        ...(p.subtext ? {subtext: maskContact(p.subtext)} : {}),
        chosen: {text: maskContact(p.feedback.rewrite.text), ...(p.feedback.rewrite.aside ? {aside: maskContact(p.feedback.rewrite.aside)} : {})},
        rejected: {text: maskContact(p.text), ...(p.aside ? {aside: maskContact(p.aside)} : {})},
      }));
    } else if (p.feedback.rating === 'human') {
      out.push(JSON.stringify({
        kind: 'human-approved',
        at: p.feedback.at || p.t || null,
        business: p.business || 'mailbox',
        viewer: maskContact(p.questionText),
        ...(p.subtext ? {subtext: maskContact(p.subtext)} : {}),
        chosen: {text: maskContact(p.text), ...(p.aside ? {aside: maskContact(p.aside)} : {})},
      }));
    }
  }
  return out.length ? out.join('\n') + '\n' : '';
}

export {readLog};

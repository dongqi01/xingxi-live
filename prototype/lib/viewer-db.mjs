// V50 本地观众关系与上下文数据库（SQLite WAL 引擎）
// 采用 Node 内置 node:sqlite（WAL 模式 + 复合索引），替代全量覆写 JSON 与逐文件扫描 JSONL：
//   1. viewers / viewer_days：精确计算「我来多少天了」（到场天数 visitDays + 相识跨度天数 spanDays + 首次日期 firstDay）
//   2. streams / viewer_streams：识别「上次直播间互动 ≥ 3 次」的活跃老熟人及上下文摘要，进房精准打招呼
//   3. viewer_events：按场次与观众索引全量互动（弹幕提问、阿鲸回复、送礼、关注），支撑「读取我的上下文 / 最近都问了什么」
//   4. viewer_suggestions：结构化落盘观众在直播间提出的建议，供下播复盘与阿鲸自我进化追踪
// 隐私与安全边界：仅保存在本机 data/*.sqlite（git 忽略），只存桥接层脱敏哈希 viewerKey 与公开昵称，绝不存平台原始 UID，脱敏联系方式，未成年人标记后零画像/零打榜/零暧昧。
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {LOG_NAME, maskContact} from './live-log.mjs';
import {MINOR_HINT} from '../public/wage-board.js';
import {FACT_PRIVATE} from './reply-style.mjs';
import {resolveGiftDiamonds} from '../public/star-wall.js';

const BEIJING_OFFSET_MS = 8 * 3600 * 1000;
const DAY_MS = 86400 * 1000;
const SAME_DAY_RETURN_MS = 2 * 3600 * 1000;
const VALID_DAY = /^\d{4}-\d{2}-\d{2}$/;
const VALID_VIEWER_KEY = /^[A-Za-z0-9:_-]{4,120}$/;

export function beijingDay(ms = Date.now()) {
  const t = Number.isFinite(ms) ? ms : Date.now();
  return new Date(t + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

function dayToUtcMs(dayStr) {
  if (typeof dayStr !== 'string' || !VALID_DAY.test(dayStr)) return null;
  const [y, m, d] = dayStr.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d);
  return Number.isFinite(ms) ? ms : null;
}

/** 计算从 firstDay 到 todayDay 的自然日跨度（含首尾当天，如 11-10 到 11-14 为第 5 天）。 */
export function calendarSpanDays(firstDay, todayDay) {
  const start = dayToUtcMs(firstDay), end = dayToUtcMs(todayDay);
  if (start === null || end === null || end < start) return 1;
  return Math.max(1, Math.round((end - start) / DAY_MS) + 1);
}

export function isTrackableViewerKey(viewerKey) {
  return typeof viewerKey === 'string'
    && VALID_VIEWER_KEY.test(viewerKey)
    && !viewerKey.startsWith('anonymous:')
    && !viewerKey.startsWith('local:');
}

const cleanNick = value => String(value ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}_·]/gu, '').slice(0, 20);
const cleanText = (value, max = 160) => maskContact(
  String(value ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f<>【】]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim(),
).slice(0, max);

const trivialTurn = text => {
  const s = String(text ?? '').trim();
  return s.length <= 1 || /^[\s\p{P}\p{S}\d哈啊呀嗯哦噢草hH]+$/u.test(s);
};

function formatGiftMap(rawJson) {
  let obj = {};
  try { obj = typeof rawJson === 'string' ? JSON.parse(rawJson || '{}') : (rawJson || {}); } catch { obj = {}; }
  return Object.entries(obj)
    .filter(([g, n]) => g && Number(n) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 4)
    .map(([g, n]) => (Number(n) > 1 ? `${g}×${Number(n)}` : g));
}

function mergeGiftJson(rawJson, giftName, count) {
  let obj = {};
  try { obj = JSON.parse(rawJson || '{}') || {}; } catch { obj = {}; }
  const g = cleanNick(giftName);
  if (g) obj[g] = Math.min(999999, (Number(obj[g]) || 0) + Math.max(1, Math.trunc(Number(count) || 1)));
  return JSON.stringify(obj);
}

export function deriveViewerDbFile(audienceFile) {
  if (!audienceFile || audienceFile === ':memory:') return ':memory:';
  return String(audienceFile).replace(/\.json$/i, '') + '.sqlite';
}

export function createViewerDb({file = ':memory:', now = () => Date.now(), hotCacheMax = 512, hotCacheTtlMs = 45 * 60 * 1000} = {}) {
  const dbPath = file || ':memory:';
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), {recursive: true});
  const db = new DatabaseSync(dbPath);
  let closed = false;
  const maxHot = Math.max(16, Math.min(5000, Math.trunc(Number(hotCacheMax) || 512)));
  const ttlHotMs = Math.max(5000, Math.trunc(Number(hotCacheTtlMs) || 45 * 60 * 1000));

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 3000;
    PRAGMA cache_size = -8000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS viewers (
      viewer_key TEXT PRIMARY KEY,
      nickname TEXT NOT NULL DEFAULT '',
      first_day TEXT NOT NULL,
      last_day TEXT NOT NULL,
      last_seen_at INTEGER NOT NULL DEFAULT 0,
      legacy_extra_days INTEGER NOT NULL DEFAULT 0,
      visit_days INTEGER NOT NULL DEFAULT 1,
      total_streams INTEGER NOT NULL DEFAULT 0,
      total_interactions INTEGER NOT NULL DEFAULT 0,
      total_gift_points INTEGER NOT NULL DEFAULT 0,
      is_minor INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS viewer_days (
      viewer_key TEXT NOT NULL,
      day TEXT NOT NULL,
      first_at INTEGER NOT NULL DEFAULT 0,
      interactions INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (viewer_key, day)
    );

    CREATE TABLE IF NOT EXISTS streams (
      stream_id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL DEFAULT '',
      day TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      event_count INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_streams_room_time ON streams(room_id, started_at DESC);

    CREATE TABLE IF NOT EXISTS viewer_streams (
      viewer_key TEXT NOT NULL,
      stream_id TEXT NOT NULL,
      room_id TEXT NOT NULL DEFAULT '',
      day TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      interactions INTEGER NOT NULL DEFAULT 0,
      gift_points INTEGER NOT NULL DEFAULT 0,
      gifts_json TEXT NOT NULL DEFAULT '{}',
      followed INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (viewer_key, stream_id)
    );
    CREATE INDEX IF NOT EXISTS idx_viewer_streams_lookup ON viewer_streams(viewer_key, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_viewer_streams_stream ON viewer_streams(stream_id);

    CREATE TABLE IF NOT EXISTS viewer_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      viewer_key TEXT NOT NULL,
      stream_id TEXT NOT NULL,
      event_id TEXT NOT NULL DEFAULT '',
      day TEXT NOT NULL,
      ts INTEGER NOT NULL,
      kind TEXT NOT NULL,
      text TEXT NOT NULL DEFAULT '',
      reply TEXT NOT NULL DEFAULT '',
      gift_name TEXT NOT NULL DEFAULT '',
      gift_count INTEGER NOT NULL DEFAULT 0,
      gift_diamonds INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_viewer_events_stream ON viewer_events(viewer_key, stream_id, id);
    CREATE INDEX IF NOT EXISTS idx_viewer_events_viewer ON viewer_events(viewer_key, id DESC);
    CREATE INDEX IF NOT EXISTS idx_viewer_events_eid ON viewer_events(stream_id, event_id) WHERE event_id != '';

    CREATE TABLE IF NOT EXISTS viewer_suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      viewer_key TEXT NOT NULL,
      nickname TEXT NOT NULL DEFAULT '',
      stream_id TEXT NOT NULL DEFAULT '',
      event_id TEXT NOT NULL DEFAULT '',
      day TEXT NOT NULL,
      ts INTEGER NOT NULL,
      suggestion TEXT NOT NULL,
      reply TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open'
    );
    CREATE INDEX IF NOT EXISTS idx_viewer_suggestions_ts ON viewer_suggestions(ts DESC);
    CREATE INDEX IF NOT EXISTS idx_viewer_suggestions_eid ON viewer_suggestions(stream_id, event_id) WHERE event_id != '';

    CREATE TABLE IF NOT EXISTS vip_pins (
      match_key TEXT PRIMARY KEY,
      viewer_key TEXT NOT NULL DEFAULT '',
      nickname TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'top1',
      priority_points INTEGER NOT NULL DEFAULT 10000,
      note TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_viewers_gifts ON viewers(total_gift_points DESC) WHERE total_gift_points > 0 AND is_minor = 0;
    CREATE INDEX IF NOT EXISTS idx_viewers_active ON viewers(total_interactions DESC, last_seen_at DESC) WHERE total_interactions >= 3 AND is_minor = 0;
    CREATE INDEX IF NOT EXISTS idx_viewers_nick ON viewers(nickname) WHERE nickname != '';
  `);

  const stmts = {
    getMeta: db.prepare('SELECT value FROM meta WHERE key = ?'),
    setMeta: db.prepare('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
    getViewer: db.prepare('SELECT * FROM viewers WHERE viewer_key = ?'),
    // 粉丝团 (2026-11-16): joining or levelling up the fan club arrives as a 粉丝团灯牌 gift (lib/douyin-bridge.mjs); 入团卡 too.
    fanClubSeen: db.prepare("SELECT 1 AS hit FROM viewer_streams WHERE viewer_key = ? AND (gifts_json LIKE '%粉丝团灯牌%' OR gifts_json LIKE '%入团卡%') LIMIT 1"),
    upsertViewerBase: db.prepare(`
      INSERT INTO viewers (viewer_key, nickname, first_day, last_day, last_seen_at, legacy_extra_days, visit_days, is_minor)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(viewer_key) DO UPDATE SET
        nickname = CASE WHEN excluded.nickname != '' THEN excluded.nickname ELSE viewers.nickname END,
        first_day = CASE WHEN excluded.first_day < viewers.first_day THEN excluded.first_day ELSE viewers.first_day END,
        last_day = CASE WHEN excluded.last_day > viewers.last_day THEN excluded.last_day ELSE viewers.last_day END,
        last_seen_at = CASE WHEN excluded.last_seen_at > viewers.last_seen_at THEN excluded.last_seen_at ELSE viewers.last_seen_at END,
        legacy_extra_days = CASE WHEN excluded.legacy_extra_days > viewers.legacy_extra_days THEN excluded.legacy_extra_days ELSE viewers.legacy_extra_days END,
        is_minor = CASE WHEN excluded.is_minor = 1 THEN 1 ELSE viewers.is_minor END
    `),
    upsertDay: db.prepare(`
      INSERT INTO viewer_days (viewer_key, day, first_at, interactions)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(viewer_key, day) DO UPDATE SET
        first_at = CASE WHEN excluded.first_at > 0 AND (viewer_days.first_at = 0 OR excluded.first_at < viewer_days.first_at) THEN excluded.first_at ELSE viewer_days.first_at END,
        interactions = viewer_days.interactions + excluded.interactions
    `),
    countDays: db.prepare('SELECT COUNT(*) AS cnt, MIN(day) AS min_day, MAX(day) AS max_day FROM viewer_days WHERE viewer_key = ?'),
    countDaysUpTo: db.prepare('SELECT COUNT(*) AS cnt FROM viewer_days WHERE viewer_key = ? AND day <= ?'),
    syncViewerAggregates: db.prepare(`
      UPDATE viewers SET
        first_day = COALESCE((SELECT MIN(day) FROM viewer_days WHERE viewer_key = @k), first_day),
        last_day = COALESCE((SELECT MAX(day) FROM viewer_days WHERE viewer_key = @k), last_day),
        visit_days = (SELECT COUNT(*) FROM viewer_days WHERE viewer_key = @k) + legacy_extra_days,
        total_streams = (SELECT COUNT(*) FROM viewer_streams WHERE viewer_key = @k AND interactions > 0),
        total_interactions = COALESCE((SELECT SUM(interactions) FROM viewer_streams WHERE viewer_key = @k), 0),
        total_gift_points = COALESCE((SELECT SUM(gift_points) FROM viewer_streams WHERE viewer_key = @k), 0)
      WHERE viewer_key = @k
    `),
    upsertStream: db.prepare(`
      INSERT INTO streams (stream_id, room_id, day, started_at, updated_at, event_count)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(stream_id) DO UPDATE SET
        room_id = CASE WHEN excluded.room_id != '' THEN excluded.room_id ELSE streams.room_id END,
        started_at = CASE WHEN excluded.started_at < streams.started_at THEN excluded.started_at ELSE streams.started_at END,
        updated_at = CASE WHEN excluded.updated_at > streams.updated_at THEN excluded.updated_at ELSE streams.updated_at END,
        event_count = streams.event_count + excluded.event_count
    `),
    getViewerStream: db.prepare('SELECT * FROM viewer_streams WHERE viewer_key = ? AND stream_id = ?'),
    upsertViewerStream: db.prepare(`
      INSERT INTO viewer_streams (viewer_key, stream_id, room_id, day, started_at, updated_at, interactions, gift_points, gifts_json, followed)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(viewer_key, stream_id) DO UPDATE SET
        room_id = CASE WHEN excluded.room_id != '' THEN excluded.room_id ELSE viewer_streams.room_id END,
        updated_at = CASE WHEN excluded.updated_at > viewer_streams.updated_at THEN excluded.updated_at ELSE viewer_streams.updated_at END,
        interactions = viewer_streams.interactions + excluded.interactions,
        gift_points = viewer_streams.gift_points + excluded.gift_points,
        gifts_json = excluded.gifts_json,
        followed = CASE WHEN excluded.followed = 1 THEN 1 ELSE viewer_streams.followed END
    `),
    findEventByEid: db.prepare(`
      SELECT id, reply, kind, viewer_key FROM viewer_events
      WHERE stream_id = ? AND event_id = ? AND event_id != ''
      LIMIT 1
    `),
    findRecentUnrepliedComment: db.prepare(`
      SELECT id FROM viewer_events
      WHERE viewer_key = ? AND stream_id = ? AND kind = 'comment' AND text = ? AND reply = ''
      ORDER BY id DESC LIMIT 1
    `),
    insertEvent: db.prepare(`
      INSERT INTO viewer_events (viewer_key, stream_id, event_id, day, ts, kind, text, reply, gift_name, gift_count, gift_diamonds)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    updateEventReply: db.prepare('UPDATE viewer_events SET reply = ? WHERE id = ?'),
    selectSessionEvents: db.prepare(`
      SELECT id, event_id, day, ts, kind, text, reply, gift_name, gift_count, gift_diamonds
      FROM viewer_events
      WHERE viewer_key = ? AND stream_id = ?
      ORDER BY id ASC
    `),
    selectLastViewerStreams: db.prepare(`
      SELECT * FROM viewer_streams
      WHERE viewer_key = ? AND interactions > 0 AND stream_id != ?
      ORDER BY updated_at DESC, started_at DESC
      LIMIT 3
    `),
    selectCommentsForStream: db.prepare(`
      SELECT id, event_id, ts, text, reply
      FROM viewer_events
      WHERE viewer_key = ? AND stream_id = ? AND kind = 'comment' AND text != ''
      ORDER BY id ASC
    `),
    findSuggestionByEid: db.prepare(`
      SELECT id FROM viewer_suggestions
      WHERE stream_id = ? AND event_id = ? AND event_id != ''
      LIMIT 1
    `),
    insertSuggestion: db.prepare(`
      INSERT INTO viewer_suggestions (viewer_key, nickname, stream_id, event_id, day, ts, suggestion, reply, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')
    `),
    updateSuggestionReply: db.prepare('UPDATE viewer_suggestions SET reply = ? WHERE id = ?'),
    listSuggestions: db.prepare(`
      SELECT id, viewer_key AS viewerKey, nickname, stream_id AS streamId, day, ts, suggestion, reply, status
      FROM viewer_suggestions
      ORDER BY ts DESC, id DESC
      LIMIT ?
    `),
    upsertVipPin: db.prepare(`
      INSERT INTO vip_pins (match_key, viewer_key, nickname, tier, priority_points, note, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(match_key) DO UPDATE SET
        viewer_key = CASE WHEN excluded.viewer_key != '' THEN excluded.viewer_key ELSE vip_pins.viewer_key END,
        nickname = CASE WHEN excluded.nickname != '' THEN excluded.nickname ELSE vip_pins.nickname END,
        tier = excluded.tier,
        priority_points = excluded.priority_points,
        note = CASE WHEN excluded.note != '' THEN excluded.note ELSE vip_pins.note END,
        updated_at = excluded.updated_at
    `),
    listVipPins: db.prepare('SELECT * FROM vip_pins ORDER BY priority_points DESC, updated_at DESC'),
    selectGiftViewers: db.prepare(`
      SELECT * FROM viewers
      WHERE total_gift_points > 0 AND is_minor = 0
      ORDER BY total_gift_points DESC, total_interactions DESC, last_seen_at DESC
      LIMIT ?
    `),
    selectViewersByNick: db.prepare(`
      SELECT * FROM viewers
      WHERE nickname = ? AND is_minor = 0
      ORDER BY total_gift_points DESC, total_interactions DESC, last_seen_at DESC
      LIMIT 4
    `),
    selectViewerGiftStreams: db.prepare(`
      SELECT gifts_json FROM viewer_streams
      WHERE viewer_key = ? AND gifts_json != '{}'
      ORDER BY updated_at DESC
      LIMIT 12
    `),
    selectRecentCommentsAcrossStreams: db.prepare(`
      SELECT stream_id, event_id, day, ts, text, reply
      FROM viewer_events
      WHERE viewer_key = ? AND kind = 'comment' AND text != ''
      ORDER BY id DESC
      LIMIT ?
    `),
    selectRecentViewerStreams: db.prepare(`
      SELECT * FROM viewer_streams
      WHERE viewer_key = ? AND interactions > 0
      ORDER BY updated_at DESC, started_at DESC
      LIMIT 4
    `),
    selectHotActiveViewers: db.prepare(`
      SELECT viewer_key FROM viewers
      WHERE (total_gift_points > 0 OR total_interactions >= 3) AND is_minor = 0
      ORDER BY total_gift_points DESC, total_interactions DESC, last_seen_at DESC
      LIMIT ?
    `),
    statsCounts: db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM viewers) AS totalViewers,
        (SELECT COUNT(*) FROM streams WHERE event_count > 0) AS totalStreams,
        (SELECT COUNT(*) FROM viewer_events) AS totalEvents,
        (SELECT COUNT(*) FROM viewer_suggestions) AS totalSuggestions,
        (SELECT COUNT(*) FROM viewers WHERE total_gift_points > 0 AND is_minor = 0) AS totalGifters,
        (SELECT COUNT(*) FROM viewers WHERE total_interactions >= 3 AND is_minor = 0) AS activeRegulars
    `),
  };

  // L1 进程内热点观众 LRU 内存缓存（微秒级 ~0.002ms 命中，写穿失效，二级落盘 SQLite WAL）：
  // 专为高频活跃观众（互动 >= 3 次老熟人）与全直播间刷礼 VIP 大哥设计，免除外部 Redis 进程依赖与本地 TCP 序列化开销。
  const hotViewers = new Map();
  const nickResolveCache = new Map();
  let vipBoardSnapshot = null;
  let viewerHits = 0, viewerMisses = 0, vipHits = 0, vipMisses = 0, prewarmedViewers = 0;

  function invalidateHotViewer(viewerKey, {invalidateVip = false, nick = ''} = {}) {
    if (viewerKey) hotViewers.delete(viewerKey);
    if (nick) nickResolveCache.delete(nick);
    if (invalidateVip) {
      vipBoardSnapshot = null;
      nickResolveCache.clear();
    }
  }

  function clearHotCache() {
    hotViewers.clear();
    nickResolveCache.clear();
    vipBoardSnapshot = null;
  }

  function aggregateViewerGifts(viewerKey) {
    if (!viewerKey) return [];
    const merged = {};
    for (const row of stmts.selectViewerGiftStreams.all(viewerKey)) {
      let obj = {};
      try { obj = JSON.parse(row.gifts_json || '{}') || {}; } catch { obj = {}; }
      for (const [g, cnt] of Object.entries(obj)) {
        if (g && Number(cnt) > 0) merged[g] = Math.min(999999, (merged[g] || 0) + Number(cnt));
      }
    }
    return formatGiftMap(merged);
  }

  function getHotViewerBundle(viewerKey, {countStats = true} = {}) {
    if (closed || !isTrackableViewerKey(viewerKey)) return null;
    const nowAt = now();
    const cached = hotViewers.get(viewerKey);
    if (cached && (nowAt - cached.cachedAt) <= ttlHotMs) {
      if (countStats) viewerHits++;
      hotViewers.delete(viewerKey);
      hotViewers.set(viewerKey, cached);
      return cached;
    }
    if (cached) hotViewers.delete(viewerKey);
    if (countStats) viewerMisses++;

    const viewer = stmts.getViewer.get(viewerKey);
    if (!viewer) return null;

    let entry;
    if (viewer.is_minor) {
      entry = {
        cachedAt: nowAt,
        viewer,
        gifts: [],
        recentComments: [],
        recentStreams: [],
        sessionByStream: new Map(),
      };
    } else {
      const gifts = viewer.total_gift_points > 0 ? aggregateViewerGifts(viewerKey) : [];
      const recentComments = stmts.selectRecentCommentsAcrossStreams.all(viewerKey, 80).reverse();
      const recentStreams = stmts.selectRecentViewerStreams.all(viewerKey).map(st => {
        const commentRows = stmts.selectCommentsForStream.all(viewerKey, st.stream_id);
        const meaningful = commentRows.filter(r => !trivialTurn(r.text));
        const turns = (meaningful.length ? meaningful : commentRows).slice(-5).map(r => ({
          q: r.text.slice(0, 60),
          ...(r.reply ? {a: r.reply.slice(0, 80)} : {}),
        }));
        return {
          stream_id: st.stream_id,
          day: st.day,
          interactions: Number(st.interactions) || 0,
          gift_points: Number(st.gift_points) || 0,
          followed: Boolean(st.followed),
          turns,
          gifts: formatGiftMap(st.gifts_json),
        };
      });
      entry = {
        cachedAt: nowAt,
        viewer,
        gifts,
        recentComments,
        recentStreams,
        sessionByStream: new Map(),
      };
    }

    if (hotViewers.size >= maxHot) {
      const oldestKey = hotViewers.keys().next().value;
      if (oldestKey !== undefined) hotViewers.delete(oldestKey);
    }
    hotViewers.set(viewerKey, entry);
    return entry;
  }

  function inTransaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      throw err;
    }
  }

  function recordVisit({viewerKey, name = '', nowMs = now()} = {}) {
    if (closed) return null;
    if (typeof viewerKey !== 'string' || !VALID_VIEWER_KEY.test(viewerKey)) {
      throw Object.assign(new Error('观众标识无效'), {status: 400, code: 'INVALID_VIEWER'});
    }
    const time = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
    const today = beijingDay(time);
    const nick = cleanNick(name);

    return inTransaction(() => {
      const prev = stmts.getViewer.get(viewerKey);
      const previousLastDay = prev?.last_day ?? null;
      const prevSeenAt = prev && Number.isFinite(prev.last_seen_at) && prev.last_seen_at > 0 ? prev.last_seen_at : null;
      const sameDayReturn = previousLastDay === today && prevSeenAt !== null && (time - prevSeenAt) >= SAME_DAY_RETURN_MS;
      const returning = Boolean(previousLastDay && previousLastDay !== today);

      stmts.upsertViewerBase.run(viewerKey, nick, today, today, time, 0, 0);
      stmts.upsertDay.run(viewerKey, today, time, 0);
      stmts.syncViewerAggregates.run({'@k': viewerKey});

      const updated = stmts.getViewer.get(viewerKey);
      invalidateHotViewer(viewerKey, {nick});
      const firstDay = updated?.first_day || today;
      const visitDays = Math.max(1, Number(updated?.visit_days) || 1);
      const spanDays = calendarSpanDays(firstDay, today);
      return {
        visits: visitDays,
        visitDays,
        spanDays,
        firstDay,
        lastDay: previousLastDay,
        totalStreams: Number(updated?.total_streams) || 0,
        totalInteractions: Number(updated?.total_interactions) || 0,
        returning,
        ...(sameDayReturn ? {sameDayReturn: true} : {}),
      };
    });
  }

  function recordEvent({
    viewerKey,
    name = '',
    streamId = '',
    roomId = '',
    eventId = '',
    kind = 'comment',
    text = '',
    reply = '',
    gift = '',
    count = 1,
    diamonds = 0,
    nowMs = now(),
  } = {}) {
    if (closed || !isTrackableViewerKey(viewerKey)) return false;
    const time = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
    const today = beijingDay(time);
    const sid = String(streamId || `day:${today}`).slice(0, 80);
    const rid = String(roomId || '').slice(0, 40);
    const eid = String(eventId || '').trim().slice(0, 96);
    const nick = cleanNick(name);
    // 2026-11-16: health, money, family loss and break-ups are not kept on disk word for word (see audience-visits.mjs).
    const cleanedText = kind === 'comment' ? (FACT_PRIVATE.test(String(text ?? '')) ? '（私事，未记录）' : cleanText(text, 200)) : '';
    const cleanedReply = cleanText(reply, 200);
    const minorHit = kind === 'comment' && MINOR_HINT.test(String(text ?? '')) ? 1 : 0;

    return inTransaction(() => {
      stmts.upsertViewerBase.run(viewerKey, nick, today, today, time, 0, minorHit);
      stmts.upsertDay.run(viewerKey, today, time, 0);

      if (kind === 'enter') {
        stmts.syncViewerAggregates.run({'@k': viewerKey});
        invalidateHotViewer(viewerKey, {invalidateVip: minorHit > 0, nick});
        return true;
      }

      const existing = eid ? stmts.findEventByEid.get(sid, eid) : null;
      if (existing) {
        if (cleanedReply && !existing.reply) {
          stmts.updateEventReply.run(cleanedReply, existing.id);
          invalidateHotViewer(viewerKey, {invalidateVip: minorHit > 0, nick});
        }
        return true;
      }

      const giftCount = kind === 'gift' ? Math.max(1, Math.trunc(Number(count) || 1)) : 0;
      const unitDiamonds = kind === 'gift' ? resolveGiftDiamonds(gift, diamonds) : 0;
      const giftPoints = kind === 'gift' ? giftCount * unitDiamonds : 0;
      const giftName = kind === 'gift' ? cleanNick(gift) : '';
      const followed = kind === 'follow' ? 1 : 0;

      stmts.upsertStream.run(sid, rid, today, time, time, 1);

      const curVs = stmts.getViewerStream.get(viewerKey, sid);
      const nextGiftsJson = kind === 'gift' && giftName
        ? mergeGiftJson(curVs?.gifts_json || '{}', giftName, giftCount)
        : (curVs?.gifts_json || '{}');

      stmts.upsertViewerStream.run(viewerKey, sid, rid, today, time, time, 1, giftPoints, nextGiftsJson, followed);
      stmts.upsertDay.run(viewerKey, today, time, 1);
      stmts.insertEvent.run(
        viewerKey,
        sid,
        eid,
        today,
        time,
        kind,
        cleanedText,
        cleanedReply,
        giftName,
        giftCount,
        unitDiamonds,
      );
      stmts.syncViewerAggregates.run({'@k': viewerKey});
      invalidateHotViewer(viewerKey, {invalidateVip: kind === 'gift' || minorHit > 0, nick});
      return true;
    });
  }

  /**
   * 绑定或补录一轮问答回复：
   * 若桥接层已写入同 (streamId, eventId) 的弹幕，则只补全 reply 不重复累加互动次数；
   * 若是导演台/测试直发弹幕尚未入库，则自动补写事件并计入本场互动。
   */
  function recordReplyTurn({viewerKey, name = '', streamId = '', roomId = '', eventId = '', text = '', reply = '', nowMs = now()} = {}) {
    if (closed || !isTrackableViewerKey(viewerKey)) return false;
    const sid = String(streamId || `day:${beijingDay(nowMs)}`).slice(0, 80);
    const eid = String(eventId || '').trim().slice(0, 96);
    const cleanedReply = cleanText(reply, 200);
    const cleanedText = cleanText(text, 200);

    const existing = eid ? stmts.findEventByEid.get(sid, eid) : null;
    if (existing) {
      if (cleanedReply) {
        stmts.updateEventReply.run(cleanedReply, existing.id);
        invalidateHotViewer(viewerKey, {nick: cleanNick(name)});
      }
      return true;
    }
    if (!eid && cleanedText && cleanedReply) {
      const unreplied = stmts.findRecentUnrepliedComment.get(viewerKey, sid, cleanedText);
      if (unreplied) {
        stmts.updateEventReply.run(cleanedReply, unreplied.id);
        invalidateHotViewer(viewerKey, {nick: cleanNick(name)});
        return true;
      }
    }
    return recordEvent({viewerKey, name, streamId: sid, roomId, eventId: eid, kind: 'comment', text: cleanedText, reply: cleanedReply, nowMs});
  }

  /** 读取本场直播某位观众从进场到现在的所有上下文（弹幕提问、阿鲸回复、送礼、关注）。优先命中 L1 热点缓存。 */
  function getSessionContext(viewerKey, {streamId = '', excludeEventIds = []} = {}) {
    if (closed || !isTrackableViewerKey(viewerKey) || !streamId) return null;
    const sid = String(streamId).slice(0, 80);
    const bundle = getHotViewerBundle(viewerKey);
    const viewer = bundle?.viewer || null;
    let sessionSnap = bundle?.sessionByStream.get(sid) || null;
    if (!sessionSnap) {
      const vs = stmts.getViewerStream.get(viewerKey, sid);
      const rows = stmts.selectSessionEvents.all(viewerKey, sid);
      sessionSnap = {vs, rows};
      if (bundle) {
        if (bundle.sessionByStream.size >= 3) {
          const firstSid = bundle.sessionByStream.keys().next().value;
          if (firstSid !== undefined) bundle.sessionByStream.delete(firstSid);
        }
        bundle.sessionByStream.set(sid, sessionSnap);
      }
    }
    const {vs, rows} = sessionSnap;
    if (!rows.length && !vs) return null;

    const exclude = new Set((Array.isArray(excludeEventIds) ? excludeEventIds : []).map(String));
    const comments = [];
    for (const row of rows) {
      if (row.kind !== 'comment') continue;
      if (row.event_id && exclude.has(String(row.event_id))) continue;
      if (!row.text) continue;
      comments.push({
        id: row.event_id || String(row.id),
        ts: row.ts,
        text: row.text,
        reply: row.reply || '',
      });
    }

    return {
      comments: comments.slice(-36),
      gifts: formatGiftMap(vs?.gifts_json || '{}'),
      giftPoints: Number(vs?.gift_points) || 0,
      interactions: Number(vs?.interactions) || 0,
      followed: Boolean(vs?.followed),
      minor: Boolean(viewer?.is_minor),
    };
  }

  /**
   * 查询观众在上一场直播中是否达到活跃老熟人门槛（默认互动 ≥ 3 次：发言/送礼/关注合计），
   * 并提取其上一场的对话与送礼上下文摘要，供本次进房打招呼与首轮对话接续使用（直接命中 L1 热点缓存）。
   */
  function getPreviousStreamRegular(viewerKey, {currentStreamId = '', minInteractions = 3} = {}) {
    if (closed || !isTrackableViewerKey(viewerKey)) return null;
    const bundle = getHotViewerBundle(viewerKey);
    const viewer = bundle?.viewer;
    if (!viewer || viewer.is_minor) return null;

    const sid = String(currentStreamId || '').slice(0, 80);
    const prev = bundle.recentStreams.find(s => s.stream_id !== sid);
    if (!prev || Number(prev.interactions) < minInteractions) return null;

    return {
      streamId: prev.stream_id,
      day: prev.day,
      interactions: Number(prev.interactions) || 0,
      turns: prev.turns,
      gifts: prev.gifts,
      giftPoints: Number(prev.gift_points) || 0,
      followed: Boolean(prev.followed),
    };
  }

  /**
   * 精确查询「我来多少天了」所需全套指标：
   *  - visitDays：实际到场打卡的不同北京自然日天数（含今天）
   *  - spanDays：从首次来访日 firstDay 到今天跨越的自然日天数（认识第几天）
   *  - firstDay / today / totalStreams / totalInteractions / totalGiftPoints
   */
  function getTenure(viewerKey, {name = '', includeToday = true, nowMs = now()} = {}) {
    const time = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
    const today = beijingDay(time);
    if (closed || !isTrackableViewerKey(viewerKey)) {
      return {known: false, visitDays: 1, spanDays: 1, firstDay: today, today, totalStreams: 1, totalInteractions: 1, totalGiftPoints: 0};
    }
    if (includeToday) {
      try { recordVisit({viewerKey, name, nowMs: time}); } catch {}
    }
    const row = getHotViewerBundle(viewerKey)?.viewer;
    if (!row) {
      return {known: false, visitDays: 1, spanDays: 1, firstDay: today, today, totalStreams: 1, totalInteractions: 1, totalGiftPoints: 0};
    }
    const firstDay = VALID_DAY.test(row.first_day) ? row.first_day : today;
    const visitDays = Math.max(1, Number(row.visit_days) || 1);
    const spanDays = Math.max(visitDays, calendarSpanDays(firstDay, today));
    return {
      known: true,
      visitDays,
      spanDays,
      firstDay,
      lastDay: row.last_day || today,
      today,
      totalStreams: Math.max(1, Number(row.total_streams) || 1),
      totalInteractions: Math.max(1, Number(row.total_interactions) || 1),
      totalGiftPoints: Math.max(0, Number(row.total_gift_points) || 0),
      isMinor: Boolean(row.is_minor),
    };
  }

  const fanClubCache = new Map();
  /** Whether this viewer has ever joined the fan club (a 粉丝团灯牌 or 入团卡 in any show). */
  function isFanClub(viewerKey) {
    if (closed || !isTrackableViewerKey(viewerKey)) return false;
    if (fanClubCache.get(viewerKey) === true) return true;
    let hit = false;
    try { hit = Boolean(stmts.fanClubSeen.get(viewerKey)?.hit); } catch {}
    if (hit) { fanClubCache.set(viewerKey, true); while (fanClubCache.size > 2000) fanClubCache.delete(fanClubCache.keys().next().value); }
    return hit;
  }

  function isMinor(viewerKey) {
    if (closed || !isTrackableViewerKey(viewerKey)) return false;
    return Boolean(getHotViewerBundle(viewerKey)?.viewer?.is_minor);
  }

  function recordSuggestion({viewerKey = '', name = '', streamId = '', eventId = '', text = '', reply = '', nowMs = now()} = {}) {
    if (closed) return null;
    const suggestion = cleanText(text, 240);
    if (!suggestion) return null;
    const time = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
    const today = beijingDay(time);
    const nick = cleanNick(name);
    const key = isTrackableViewerKey(viewerKey) ? viewerKey : `nick:${nick || '海友'}`;
    const sid = String(streamId || `day:${today}`).slice(0, 80);
    const eid = String(eventId || '').trim().slice(0, 96);
    const cleanedReply = cleanText(reply, 200);

    return inTransaction(() => {
      if (eid) {
        const found = stmts.findSuggestionByEid.get(sid, eid);
        if (found) {
          if (cleanedReply) stmts.updateSuggestionReply.run(cleanedReply, found.id);
          return Number(found.id);
        }
      }
      const res = stmts.insertSuggestion.run(key, nick, sid, eid, today, time, suggestion, cleanedReply);
      return Number(res.lastInsertRowid);
    });
  }

  function listSuggestions({limit = 50} = {}) {
    if (closed) return [];
    const n = Math.min(200, Math.max(1, Math.trunc(Number(limit) || 50)));
    return stmts.listSuggestions.all(n);
  }

  /**
   * 登记重点榜一大哥/历史核心支持海友（例如日志落盘前已刷过礼物的老榜一「示例观众甲」「示例观众乙」），
   * 与所有直播间自动记录的刷礼用户统一纳入跨场总榜排序与上下文召回。
   */
  function pinVip({viewerKey = '', name = '', tier = 'top1', priorityPoints = 10000, note = '', nowMs = now()} = {}) {
    if (closed) return null;
    const nick = cleanNick(name);
    const vk = isTrackableViewerKey(viewerKey) ? viewerKey : '';
    if (!vk && !nick) return null;
    if (vk && getHotViewerBundle(vk, {countStats: false})?.viewer?.is_minor) return null;
    const matchKey = vk ? `vk:${vk}` : `nick:${nick}`;
    const safeTier = tier === 'top1' ? 'top1' : 'vip';
    const pts = Math.max(1, Math.min(1e8, Math.trunc(Number(priorityPoints) || 10000)));
    const safeNote = cleanText(note, 48);
    const time = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
    stmts.upsertVipPin.run(matchKey, vk, nick, safeTier, pts, safeNote, time);
    invalidateHotViewer(vk, {invalidateVip: true, nick});
    return {matchKey, viewerKey: vk, nickname: nick, tier: safeTier, priorityPoints: pts, note: safeNote};
  }

  function ensureVipBoardSnapshot({countStats = true} = {}) {
    if (vipBoardSnapshot) {
      if (countStats) vipHits++;
      return vipBoardSnapshot;
    }
    if (countStats) vipMisses++;

    const pins = stmts.listVipPins.all();
    const giftRows = stmts.selectGiftViewers.all(500);

    const byKey = new Map();
    const nickToKey = new Map();

    for (const v of giftRows) {
      if (v.is_minor) continue;
      const entry = {
        viewerKey: v.viewer_key,
        nickname: v.nickname || '',
        totalGiftPoints: Math.max(0, Number(v.total_gift_points) || 0),
        priorityPoints: 0,
        pinned: false,
        pinnedTier: '',
        note: '',
        visitDays: Math.max(1, Number(v.visit_days) || 1),
        totalStreams: Math.max(0, Number(v.total_streams) || 0),
        totalInteractions: Math.max(0, Number(v.total_interactions) || 0),
        lastSeenAt: Number(v.last_seen_at) || 0,
      };
      byKey.set(v.viewer_key, entry);
      if (v.nickname && !nickToKey.has(v.nickname)) nickToKey.set(v.nickname, v.viewer_key);
    }

    for (const pin of pins) {
      let targetKey = pin.viewer_key && byKey.has(pin.viewer_key) ? pin.viewer_key : '';
      let viewerRow = null;
      if (!targetKey && pin.viewer_key) {
        viewerRow = stmts.getViewer.get(pin.viewer_key);
        if (viewerRow?.is_minor) continue;
        targetKey = pin.viewer_key;
      }
      if (!targetKey && pin.nickname) {
        if (nickToKey.has(pin.nickname)) {
          targetKey = nickToKey.get(pin.nickname);
        } else {
          const candidates = stmts.selectViewersByNick.all(pin.nickname);
          if (candidates[0]) {
            viewerRow = candidates[0];
            targetKey = viewerRow.viewer_key;
          }
        }
      }
      const mapKey = targetKey || pin.match_key;
      let entry = byKey.get(mapKey);
      if (!entry) {
        entry = {
          viewerKey: targetKey || '',
          nickname: viewerRow?.nickname || pin.nickname || '',
          totalGiftPoints: Math.max(0, Number(viewerRow?.total_gift_points) || 0),
          priorityPoints: 0,
          pinned: false,
          pinnedTier: '',
          note: '',
          visitDays: Math.max(1, Number(viewerRow?.visit_days) || 1),
          totalStreams: Math.max(0, Number(viewerRow?.total_streams) || 0),
          totalInteractions: Math.max(0, Number(viewerRow?.total_interactions) || 0),
          lastSeenAt: Number(viewerRow?.last_seen_at || pin.updated_at) || 0,
        };
        byKey.set(mapKey, entry);
      }
      entry.pinned = true;
      entry.pinnedTier = pin.tier === 'top1' || entry.pinnedTier === 'top1' ? 'top1' : (pin.tier || 'vip');
      entry.priorityPoints = Math.max(entry.priorityPoints, Number(pin.priority_points) || 0);
      if (pin.note && !entry.note) entry.note = pin.note;
      if (!entry.nickname && pin.nickname) entry.nickname = pin.nickname;
    }

    const sorted = [...byKey.values()].sort((a, b) => {
      const scoreA = a.totalGiftPoints + a.priorityPoints;
      const scoreB = b.totalGiftPoints + b.priorityPoints;
      if (scoreB !== scoreA) return scoreB - scoreA;
      if (b.totalGiftPoints !== a.totalGiftPoints) return b.totalGiftPoints - a.totalGiftPoints;
      if (b.totalInteractions !== a.totalInteractions) return b.totalInteractions - a.totalInteractions;
      return b.lastSeenAt - a.lastSeenAt;
    }).slice(0, 500);

    const items = sorted.map((item, idx) => {
      const cachedGifts = item.viewerKey && hotViewers.has(item.viewerKey)
        ? hotViewers.get(item.viewerKey).gifts
        : (item.viewerKey ? aggregateViewerGifts(item.viewerKey) : []);
      return {
        rank: idx + 1,
        viewerKey: item.viewerKey,
        nickname: item.nickname,
        totalGiftPoints: item.totalGiftPoints,
        effectivePoints: item.totalGiftPoints + item.priorityPoints,
        pinned: item.pinned,
        pinnedTier: item.pinnedTier,
        note: item.note,
        gifts: cachedGifts,
        visitDays: item.visitDays,
        totalStreams: item.totalStreams,
        totalInteractions: item.totalInteractions,
      };
    });

    const lookupByKey = new Map();
    const lookupByNick = new Map();
    for (const row of items) {
      if (row.viewerKey) lookupByKey.set(row.viewerKey, row);
      if (row.nickname && !lookupByNick.has(row.nickname)) lookupByNick.set(row.nickname, row);
    }
    vipBoardSnapshot = {items, lookupByKey, lookupByNick};
    return vipBoardSnapshot;
  }

  /**
   * 汇总所有直播刷过礼物的观众 + 重点标记榜一大哥，按排名返回总榜列表（自动剔除未成年人，L1 内存快照直出）。
   */
  function getVipLeaderboard({limit = 100} = {}) {
    if (closed) return [];
    const maxRows = Math.min(500, Math.max(1, Math.trunc(Number(limit) || 100)));
    return ensureVipBoardSnapshot().items.slice(0, maxRows);
  }

  /**
   * 融合本场实时刷礼（sessionVip）与历史全直播间刷礼总榜，返回该观众的 VIP 排名档案（O(1) 命中 L1 缓存）。
   */
  function getVipProfile({viewerKey = '', name = '', sessionVip = null} = {}) {
    if (closed) return sessionVip || null;
    const vk = isTrackableViewerKey(viewerKey) ? viewerKey : '';
    const nick = cleanNick(name || sessionVip?.name || '');
    if (vk && getHotViewerBundle(vk)?.viewer?.is_minor) return null;

    const snap = ensureVipBoardSnapshot();
    let hit = vk ? snap.lookupByKey.get(vk) || null : null;
    if (!hit && nick) {
      const candidate = snap.lookupByNick.get(nick) || null;
      if (candidate && (candidate.pinned || !vk || !candidate.viewerKey)) hit = candidate;
    }

    const sPoints = Math.max(0, Number(sessionVip?.points) || 0);
    const sRank = Number.isInteger(sessionVip?.rank) && sessionVip.rank > 0 ? sessionVip.rank : 0;
    const sGifts = Array.isArray(sessionVip?.gifts) ? sessionVip.gifts : [];

    if (!hit && sPoints <= 0) return null;

    const allTimeRank = hit?.rank || 0;
    const allTimePoints = Math.max(sPoints, Number(hit?.totalGiftPoints) || 0);
    const pinned = Boolean(hit?.pinned);
    const pinnedTier = hit?.pinnedTier || '';
    const effectiveRank = pinnedTier === 'top1'
      ? 1
      : (sRank > 0 && allTimeRank > 0 ? Math.min(sRank, allTimeRank) : (sRank || allTimeRank || 1));
    const mergedGifts = [...new Set([...sGifts, ...(hit?.gifts || [])])].slice(0, 5);

    return {
      name: nick || hit?.nickname || sessionVip?.name || '海友',
      viewerKey: vk || hit?.viewerKey || '',
      rank: effectiveRank,
      sessionRank: sRank,
      sessionPoints: sPoints,
      allTimeRank,
      allTimePoints,
      points: Math.max(sPoints, allTimePoints, hit?.effectivePoints || 0),
      pinned,
      pinnedTier,
      note: hit?.note || '',
      gifts: mergedGifts,
      visitDays: hit?.visitDays || 1,
      totalStreams: hit?.totalStreams || 0,
      totalInteractions: hit?.totalInteractions || 0,
    };
  }

  function resolveVipViewerKeyByNick(nick) {
    if (!nick) return '';
    if (nickResolveCache.has(nick)) return nickResolveCache.get(nick);
    const snap = ensureVipBoardSnapshot({countStats: false});
    const boardHit = snap.lookupByNick.get(nick);
    if (boardHit?.viewerKey) {
      nickResolveCache.set(nick, boardHit.viewerKey);
      return boardHit.viewerKey;
    }
    const byNick = stmts.selectViewersByNick.all(nick);
    const vipMatch = byNick.find(r => r.total_gift_points > 0) || (boardHit?.pinned ? byNick[0] : null);
    const resolved = vipMatch?.viewer_key || '';
    nickResolveCache.set(nick, resolved);
    return resolved;
  }

  /**
   * 拉取观众跨直播间历史上下文 + 本场前序上下文，用于在重点关注对象（刷过礼物的排名大哥）发言或进房时精准接话（直接命中 L1 热点缓存）。
   */
  function getCrossStreamContext({viewerKey = '', name = '', currentStreamId = '', excludeEventIds = [], limit = 12} = {}) {
    if (closed) return null;
    const sid = String(currentStreamId || '').slice(0, 80);
    const nick = cleanNick(name);
    let targetKey = isTrackableViewerKey(viewerKey) ? viewerKey : '';

    let bundle = targetKey ? getHotViewerBundle(targetKey) : null;
    if (bundle?.viewer?.is_minor) return null;
    if (!bundle && nick) {
      const resolved = resolveVipViewerKeyByNick(nick);
      if (resolved) {
        targetKey = resolved;
        bundle = getHotViewerBundle(targetKey);
      }
    }

    if (!bundle || !bundle.viewer || bundle.viewer.is_minor) return null;
    const {viewer, gifts, recentComments} = bundle;

    const exclude = new Set((Array.isArray(excludeEventIds) ? excludeEventIds : []).map(String));
    const maxFetch = Math.min(80, Math.max(20, limit * 4));
    const recentRows = recentComments.slice(-maxFetch);

    const previousTurns = [];
    const currentTurns = [];
    for (const row of recentRows) {
      if (row.event_id && exclude.has(String(row.event_id))) continue;
      if (!row.text || trivialTurn(row.text)) continue;
      const item = {
        day: row.day,
        streamId: row.stream_id,
        q: row.text.slice(0, 68),
        ...(row.reply ? {a: row.reply.slice(0, 84)} : {}),
      };
      if (sid && row.stream_id === sid) currentTurns.push(item);
      else previousTurns.push(item);
    }

    if (!previousTurns.length && !currentTurns.length && !gifts.length) return null;

    const today = beijingDay(now());
    const firstDay = VALID_DAY.test(viewer.first_day) ? viewer.first_day : today;
    const visitDays = Math.max(1, Number(viewer.visit_days) || 1);
    const spanDays = Math.max(visitDays, calendarSpanDays(firstDay, today));

    return {
      viewerKey: targetKey,
      nickname: viewer.nickname || nick,
      firstDay,
      visitDays,
      spanDays,
      totalStreams: Math.max(1, Number(viewer.total_streams) || 1),
      totalGiftPoints: Math.max(0, Number(viewer.total_gift_points) || 0),
      gifts,
      previousTurns: previousTurns.slice(-Math.max(4, Math.ceil(limit * 0.65))),
      currentTurns: currentTurns.slice(-Math.max(4, Math.floor(limit * 0.5))),
    };
  }

  /**
   * 预热热点用户上下文缓存：启动时把全直播间刷礼 VIP 大哥与高频互动老熟人（互动 >= 3 次）提前载入 L1 内存，
   * 确保开播后大哥或活跃常客第一句话/进房瞬间即享 ~0.002ms 零磁盘 I/O 命中。
   */
  function warmHotCache({limit = 160} = {}) {
    if (closed) return {warmed: 0, vipCount: 0};
    const cap = Math.min(maxHot, Math.max(1, Math.trunc(Number(limit) || 160)));
    const snap = ensureVipBoardSnapshot({countStats: false});
    const keys = new Set();
    for (const item of snap.items) {
      if (item.viewerKey) keys.add(item.viewerKey);
      if (keys.size >= cap) break;
    }
    if (keys.size < cap) {
      for (const row of stmts.selectHotActiveViewers.all(cap)) {
        if (row.viewer_key) keys.add(row.viewer_key);
        if (keys.size >= cap) break;
      }
    }
    let warmed = 0;
    for (const vk of keys) {
      if (getHotViewerBundle(vk, {countStats: false})) warmed++;
    }
    prewarmedViewers = Math.max(prewarmedViewers, warmed);
    return {warmed, vipCount: snap.items.length};
  }

  function hotCacheStats() {
    const totalLookups = viewerHits + viewerMisses + vipHits + vipMisses;
    const totalHits = viewerHits + vipHits;
    return {
      enabled: !closed,
      tier: 'L1-in-process-lru',
      persistenceTier: 'L2-sqlite-wal',
      maxViewers: maxHot,
      ttlMinutes: Math.round(ttlHotMs / 60000),
      warmViewers: hotViewers.size,
      prewarmedViewers,
      vipBoardCached: Boolean(vipBoardSnapshot),
      viewerHits,
      viewerMisses,
      vipHits,
      vipMisses,
      hitRate: totalLookups > 0 ? Number((totalHits / totalLookups).toFixed(4)) : 1,
    };
  }

  function stats() {
    if (closed) return {enabled: false, totalViewers: 0, totalStreams: 0, totalEvents: 0, totalSuggestions: 0, totalGifters: 0, activeRegulars: 0, hotCache: hotCacheStats()};
    const row = stmts.statsCounts.get() || {};
    return {
      enabled: true,
      engine: 'node:sqlite-wal+l1-lru',
      file: dbPath === ':memory:' ? ':memory:' : path.basename(dbPath),
      totalViewers: Number(row.totalViewers) || 0,
      totalStreams: Number(row.totalStreams) || 0,
      totalEvents: Number(row.totalEvents) || 0,
      totalSuggestions: Number(row.totalSuggestions) || 0,
      totalGifters: Number(row.totalGifters) || 0,
      activeRegulars: Number(row.activeRegulars) || 0,
      hotCache: hotCacheStats(),
    };
  }

  /**
   * 启动时无感增量迁移历史数据：
   *  1. 导入旧版 live-logs/*.jsonl 中的场次、发言、回复、礼物与到访日期（支持增量字节偏移，不重复导入）
   *  2. 导入旧版 audience-visits.json 中的累计到访天数、首访日期与历史场次摘要（自动补齐无日志早期的天数差额）
   */
  function hydrateFromLegacy({audienceFile = null, liveLogDir = null} = {}) {
    if (closed) return {importedLogs: 0, importedViewers: 0};
    let importedLogs = 0, importedViewers = 0;

    if (liveLogDir && fs.existsSync(liveLogDir)) {
      let names = [];
      try { names = fs.readdirSync(liveLogDir).filter(n => LOG_NAME.test(n)).sort(); } catch { names = []; }
      for (const fileName of names) {
        const fullPath = path.join(liveLogDir, fileName);
        let st;
        try { st = fs.statSync(fullPath); } catch { continue; }
        const metaKey = `log_size:${fileName}`;
        const prevSize = Number(stmts.getMeta.get(metaKey)?.value || 0);
        if (st.size <= prevSize) continue;

        let raw = '';
        try { raw = fs.readFileSync(fullPath, 'utf8'); } catch { continue; }
        const sid = fileName.replace(/\.jsonl$/i, '');
        const fallbackDay = `${sid.slice(0, 4)}-${sid.slice(4, 6)}-${sid.slice(6, 8)}`;

        inTransaction(() => {
          let roomId = '';
          const touchedViewers = new Set();
          const commentRowIds = new Map();

          for (const line of raw.split('\n')) {
            if (!line.trim()) continue;
            let row;
            try { row = JSON.parse(line); } catch { continue; }
            if (!row || typeof row !== 'object') continue;
            const parsedMs = typeof row.t === 'string' ? Date.parse(row.t) : NaN;
            const ts = Number.isFinite(parsedMs) ? parsedMs : Date.now();
            const rowDay = Number.isFinite(parsedMs) ? beijingDay(parsedMs) : (VALID_DAY.test(fallbackDay) ? fallbackDay : beijingDay(ts));

            if (row.kind === 'session' && row.action === 'start') {
              roomId = String(row.room || '').slice(0, 40);
              continue;
            }
            if (row.kind === 'enter' && isTrackableViewerKey(row.viewer)) {
              stmts.upsertViewerBase.run(row.viewer, cleanNick(row.name), rowDay, rowDay, ts, 0, 0);
              stmts.upsertDay.run(row.viewer, rowDay, ts, 0);
              touchedViewers.add(row.viewer);
              continue;
            }
            if ((row.kind === 'comment' || (row.kind === 'gift' && !row.eventScoped) || row.kind === 'follow') && isTrackableViewerKey(row.viewer)) {
              const eid = String(row.id || '').trim().slice(0, 96);
              if (eid && stmts.findEventByEid.get(sid, eid)) {
                const exist = stmts.findEventByEid.get(sid, eid);
                if (row.kind === 'comment' && exist) commentRowIds.set(eid, exist.id);
                continue;
              }
              const minor = row.kind === 'comment' && MINOR_HINT.test(String(row.text ?? '')) ? 1 : 0;
              stmts.upsertViewerBase.run(row.viewer, cleanNick(row.name), rowDay, rowDay, ts, 0, minor);
              stmts.upsertStream.run(sid, roomId, rowDay, ts, ts, 1);

              const giftCount = row.kind === 'gift' ? Math.max(1, Math.trunc(Number(row.count) || 1)) : 0;
              const unitDiamonds = row.kind === 'gift' && Number.isSafeInteger(row.diamonds) && row.diamonds > 0 ? row.diamonds : (row.kind === 'gift' ? 1 : 0);
              const giftPoints = row.kind === 'gift' ? giftCount * unitDiamonds : 0;
              const giftName = row.kind === 'gift' ? cleanNick(row.gift) : '';
              const curVs = stmts.getViewerStream.get(row.viewer, sid);
              const nextGiftsJson = row.kind === 'gift' && giftName
                ? mergeGiftJson(curVs?.gifts_json || '{}', giftName, giftCount)
                : (curVs?.gifts_json || '{}');

              stmts.upsertViewerStream.run(row.viewer, sid, roomId, rowDay, ts, ts, 1, giftPoints, nextGiftsJson, row.kind === 'follow' ? 1 : 0);
              stmts.upsertDay.run(row.viewer, rowDay, ts, 1);
              const ins = stmts.insertEvent.run(
                row.viewer,
                sid,
                eid,
                rowDay,
                ts,
                row.kind,
                row.kind === 'comment' ? cleanText(row.text, 200) : '',
                '',
                giftName,
                giftCount,
                unitDiamonds,
              );
              if (row.kind === 'comment' && eid) commentRowIds.set(eid, Number(ins.lastInsertRowid));
              touchedViewers.add(row.viewer);
            } else if (row.kind === 'reply' && Array.isArray(row.to) && typeof row.text === 'string') {
              const cleanedReply = cleanText(row.text, 200);
              if (!cleanedReply) continue;
              for (const target of row.to) {
                const tid = target?.id ? String(target.id) : '';
                if (!tid) continue;
                const rowId = commentRowIds.get(tid) ?? stmts.findEventByEid.get(sid, tid)?.id;
                if (rowId) stmts.updateEventReply.run(cleanedReply, rowId);
              }
            }
          }

          for (const key of touchedViewers) stmts.syncViewerAggregates.run({'@k': key});
          stmts.setMeta.run(metaKey, String(st.size));
        });
        importedLogs++;
      }
    }

    if (audienceFile && audienceFile !== ':memory:' && fs.existsSync(audienceFile)) {
      let st;
      try { st = fs.statSync(audienceFile); } catch { st = null; }
      const metaKey = 'legacy_audience_mtime';
      const stamp = st ? `${st.size}:${Math.trunc(st.mtimeMs)}` : '';
      if (stamp && stmts.getMeta.get(metaKey)?.value !== stamp) {
        let parsed = null;
        try { parsed = JSON.parse(fs.readFileSync(audienceFile, 'utf8')); } catch { parsed = null; }
        const entries = parsed?.viewers && typeof parsed.viewers === 'object' ? Object.entries(parsed.viewers) : [];
        if (entries.length) {
          inTransaction(() => {
            for (const [viewerKey, rec] of entries) {
              if (!isTrackableViewerKey(viewerKey) || !rec || typeof rec !== 'object') continue;
              const firstDay = VALID_DAY.test(rec.firstDay) ? rec.firstDay : beijingDay(now());
              const lastDay = VALID_DAY.test(rec.lastDay) ? rec.lastDay : firstDay;
              const lastSeenAt = Number.isFinite(rec.lastSeenAt) ? Math.trunc(rec.lastSeenAt) : (dayToUtcMs(lastDay) || 0);
              const legacyVisits = Math.max(1, Math.trunc(Number(rec.visits) || 1));
              const minor = rec.minor ? 1 : 0;

              stmts.upsertViewerBase.run(viewerKey, cleanNick(rec.name), firstDay, lastDay, lastSeenAt, 0, minor);
              stmts.upsertDay.run(viewerKey, firstDay, dayToUtcMs(firstDay) || 0, 0);
              if (lastDay !== firstDay) stmts.upsertDay.run(viewerKey, lastDay, lastSeenAt, 0);

              if (Array.isArray(rec.streams)) {
                for (const s of rec.streams) {
                  if (!s || typeof s !== 'object' || !s.id) continue;
                  const sDay = VALID_DAY.test(s.day) ? s.day : lastDay;
                  const sAt = Number.isFinite(s.at) ? Math.trunc(s.at) : lastSeenAt;
                  const sInteractions = Math.max(0, Math.trunc(Number(s.interactions) || 0));
                  stmts.upsertDay.run(viewerKey, sDay, sAt, 0);
                  if (sInteractions > 0 && !stmts.getViewerStream.get(viewerKey, String(s.id))) {
                    stmts.upsertStream.run(String(s.id), '', sDay, sAt, sAt, sInteractions);
                    stmts.upsertViewerStream.run(viewerKey, String(s.id), '', sDay, sAt, sAt, sInteractions, 0, JSON.stringify(s.gifts || {}), 0);
                    if (Array.isArray(s.turns)) {
                      for (const t of s.turns) {
                        if (t?.q) stmts.insertEvent.run(viewerKey, String(s.id), '', sDay, sAt, 'comment', cleanText(t.q, 200), cleanText(t.a || '', 200), '', 0, 0);
                      }
                    }
                  }
                }
              }

              const knownUpToLast = Number(stmts.countDaysUpTo.get(viewerKey, lastDay)?.cnt) || 1;
              const extraDays = Math.max(0, legacyVisits - knownUpToLast);
              if (extraDays > 0) {
                stmts.upsertViewerBase.run(viewerKey, cleanNick(rec.name), firstDay, lastDay, lastSeenAt, extraDays, minor);
              }
              stmts.syncViewerAggregates.run({'@k': viewerKey});
              importedViewers++;
            }
            stmts.setMeta.run(metaKey, stamp);
          });
        }
      }
    }

    clearHotCache();
    warmHotCache();
    return {importedLogs, importedViewers};
  }

  function close() {
    if (closed) return;
    closed = true;
    clearHotCache();
    try { db.close(); } catch {}
  }

  // 2026-11-20 深海星光墙: gift points from real rooms only (a Douyin room id is all digits; rehearsal and test rooms such as
  // demo1110a / wage-check-… / thanks-… once wrote into the live file), and never a viewer who said they are a minor.
  const starWallStmt = db.prepare(`SELECT v.viewer_key AS viewerKey, v.nickname AS nickname, SUM(s.gift_points) AS points
    FROM viewer_streams s JOIN viewers v ON v.viewer_key = s.viewer_key
    WHERE s.gift_points > 0 AND s.room_id GLOB '[0-9]*' AND s.room_id NOT GLOB '*[^0-9]*' AND v.is_minor = 0
    GROUP BY s.viewer_key ORDER BY points DESC LIMIT ?`);
  function starWallGifters({limit = 60} = {}) {
    const n = Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, 500) : 60;
    return starWallStmt.all(n).map(row => ({viewerKey: row.viewerKey, nickname: row.nickname, points: Number(row.points) || 0}));
  }

  return {
    file: dbPath,
    starWallGifters,
    recordVisit,
    recordEvent,
    recordReplyTurn,
    getSessionContext,
    getPreviousStreamRegular,
    getTenure,
    isMinor,
    isFanClub,
    recordSuggestion,
    listSuggestions,
    pinVip,
    getVipLeaderboard,
    getVipProfile,
    getCrossStreamContext,
    warmHotCache,
    hotCacheStats,
    stats,
    hydrateFromLegacy,
    close,
  };
}

import { safeAvatarUrl } from '../public/star-wall.js';
import { createHash } from 'node:crypto';

const SOURCE = 'douyin-local';
const TYPES = new Map([[1, 'comment'], [2, 'like'], [3, 'enter'], [4, 'follow'], [5, 'gift'], [6, 'stats'], [7, 'fansclub']]);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const hash = value => createHash('sha256').update(value).digest('hex');
const fault = (code, message) => Object.assign(new Error(message), { code });

/** Preserve unsafe JSON numeric tokens before parsing, without touching strings.
 * Both the outer envelope and its string-valued Data need this operation.
 * This is a lexer followed by native JSON validation, not regex over JSON strings.
 */
export function parseLosslessJson(text, { maxBytes = 65536 } = {}) {
  if (typeof text !== 'string') throw fault('INVALID_JSON', '消息必须是 JSON 文本。');
  if (Buffer.byteLength(text, 'utf8') > maxBytes) throw fault('INPUT_TOO_LARGE', '消息超过大小限制。');
  const chunks = [];
  for (let index = 0; index < text.length;) {
    const start = index, character = text[index];
    if (character === '"') {
      index++;
      while (index < text.length) {
        if (text[index] === '\\') { index += 2; continue; }
        if (text[index++] === '"') break;
      }
      chunks.push(text.slice(start, index));
    } else if (character === '-' || (character >= '0' && character <= '9')) {
      const token = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(index))?.[0];
      if (!token) { chunks.push(character); index++; continue; }
      const number = Number(token);
      chunks.push(Math.abs(number) > Number.MAX_SAFE_INTEGER ? JSON.stringify(token) : token);
      index += token.length;
    } else { chunks.push(character); index++; }
  }
  try { return JSON.parse(chunks.join('')); }
  catch { throw fault('INVALID_JSON', '消息 JSON 格式无效。'); }
}

function identifier(value) {
  const text = typeof value === 'string' ? value.trim() : Number.isSafeInteger(value) ? String(value) : '';
  return text !== '0' && /^[A-Za-z0-9_.:-]{1,160}$/.test(text) ? text : null;
}
function count(value, { positive = false, max = Number.MAX_SAFE_INTEGER } = {}) {
  return Number.isSafeInteger(value) && value >= (positive ? 1 : 0) && value <= max ? value : null;
}
// 2026-11-17 在线人数: the 11-15 show logged no stats at all. A head count may come as a number, a numeric string, or
// text like 「1.2万」 (OnlineUserCountStr); all three are read. Nothing else is loosened (the room check stays).
function headCount(...values) {
  for (const value of values) {
    if (Number.isSafeInteger(value) && value >= 0 && value <= 1e9) return value;
    if (typeof value !== 'string') continue;
    const m = /^\s*(\d+(?:\.\d+)?)\s*(万|w|W)?\s*\+?\s*$/u.exec(value);
    if (!m) continue;
    const n = Math.round(Number(m[1]) * (m[2] ? 10000 : 1));
    if (Number.isSafeInteger(n) && n <= 1e9) return n;
  }
  return null;
}
function label(value, fallback, max = 80) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) || fallback : fallback;
}
// 2026-11-19 粉丝团灯牌: DouyinBarrageGrab 2.8 fills every message's User.FansClub = {ClubName, Level} from the
// platform's user.fansClub.data (Level 0 and ClubName "" when the viewer wears no badge). Only a badge (Level >= 1) is
// carried: fanClub, fanLevel and the club's name (so the show log can tell whose club the badge belongs to).
function fanBadge(user) {
  const club = record(user.FansClub) ? user.FansClub : null;
  const level = club ? count(club.Level, { positive: true, max: 1000 }) : null;
  if (level === null) return {};
  const name = label(club.ClubName, '', 40);
  return { fanClub: true, fanLevel: level, ...(name ? { fanClubName: name } : {}) };
}
function connectionOptions(options) {
  const { url = 'ws://127.0.0.1:8888', roomId } = record(options) ? options : {};
  if (typeof roomId !== 'string' || !/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}$/.test(roomId.trim()) || roomId.trim() === '0') {
    throw fault('ROOM_REQUIRED', '请填写具体的直播间 RoomId 或 WebRoomId。');
  }
  if (typeof url !== 'string' || url.length > 240 || /[\u0000-\u0020\u007f]/.test(url)) {
    throw fault('INVALID_SOURCE_URL', '消息源地址必须是本机 WebSocket 地址。');
  }
  let target;
  try { target = new URL(url); } catch { throw fault('INVALID_SOURCE_URL', '消息源地址格式无效。'); }
  if (!['ws:', 'wss:'].includes(target.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
    || target.username || target.password || target.search || target.hash || target.pathname !== '/' || target.port === '0') {
    throw fault('INVALID_SOURCE_URL', '仅支持无账号、查询参数或自定义路径的 loopback WebSocket 地址。');
  }
  return { url: target.href, roomId: roomId.trim() };
}

// 2026-11-18 直播伴侣 13.3（11-17 自动更新）发来的消息不再带抖音号：WebRoomId 为空，只有每场都变的 19 位内部 RoomId。
// 填的是抖音号（8–14 位数字）时，没有 WebRoomId 的消息（只有挂钩的直播伴侣这样发；浏览器旁听带网页房间号）按本场房间收下：
// 第一条定下本场 RoomId，之后只认它；它静了 2 分钟以上才换成新的一场。观众编号仍按抖音号算，跨场认得出老观众。
const ACCOUNT_ROOM = /^\d{8,14}$/, SESSION_ROOM = /^\d{15,22}$/, SESSION_RELEARN_MS = 120000;
function normalizeEnvelope(envelope, selectedRoom, receivedAt, maxTextLength, maxInputBytes, sessionRoom = null) {
  if (!record(envelope)) throw fault('INVALID_EVENT', '消息封装无效。');
  const rawType = TYPES.get(envelope.Type);
  if (!rawType) throw fault('UNSUPPORTED_EVENT', '此消息类型未接入。');
  const type = rawType === 'fansclub' ? 'gift' : rawType;
  const data = typeof envelope.Data === 'string' ? parseLosslessJson(envelope.Data, { maxBytes: maxInputBytes }) : null;
  if (!record(data)) throw fault('INVALID_EVENT', '消息 Data 必须是 JSON 对象文本。');
  const roomId = identifier(data.RoomId), webRoomId = identifier(data.WebRoomId);
  if (selectedRoom !== roomId && selectedRoom !== webRoomId && !(webRoomId === null && roomId !== null && sessionRoom?.(roomId))) {
    throw fault('ROOM_MISMATCH', '消息不属于所选直播间。');
  }
  // A stats message without a MsgId is one reading at that moment (it only feeds the 15 s online sample).
  const msgId = identifier(data.MsgId) ?? (rawType === 'stats' ? `stats-${receivedAt}` : null);
  if (!msgId) throw fault('INVALID_EVENT', '消息缺少有效 MsgId。');
  const eventId = `${SOURCE}:${roomId ?? `web:${webRoomId}`}:${rawType}:${msgId}`;
  const queueId = `dy:${hash(JSON.stringify([SOURCE, roomId ?? `web:${webRoomId}`, rawType, msgId]))}`;
  const event = { v: 1, source: SOURCE, eventId, queueId, type, roomId: roomId ?? webRoomId,
    ...(webRoomId ? { webRoomId } : {}), receivedAt };
  if (type !== 'stats') {
    const user = record(data.User) ? data.User : {};
    const userId = identifier(user.Id) ?? identifier(user.SecUid);
    // Scope by the explicit connection selection, not optional Owner/WebRoomId
    // fields that may appear only after the collector fills its room cache.
    event.viewerKey = `dy:${hash(JSON.stringify([selectedRoom, userId ?? eventId]))}`;
    event.user = { id: userId ?? `anonymous:${hash(eventId)}`, nickname: label(user.Nickname, '匿名观众'),
      identityScope: userId ? 'viewer' : 'event', ...fanBadge(user),
      // 2026-11-20 星光墙: the viewer's own Douyin avatar address (lib/viewer-avatars.mjs); never sent on to the page.
      ...(userId && safeAvatarUrl(user.HeadImgUrl) ? { avatar: safeAvatarUrl(user.HeadImgUrl) } : {}) };
  }
  if (type === 'comment') {
    if (typeof data.Content !== 'string' || !data.Content.trim() || data.Content.length > maxTextLength) {
      throw fault('INVALID_EVENT', '评论内容为空或超过长度限制。');
    }
    event.comment = { text: data.Content.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() };
    if (!event.comment.text) throw fault('INVALID_EVENT', '评论内容为空。');
  } else if (type === 'like') {
    const delta = count(data.Count, { positive: true, max: 1e9 });
    if (delta === null) throw fault('INVALID_EVENT', '点赞数量无效。');
    event.like = { count: delta };
    const total = count(data.Total);
    if (total !== null) event.like.total = total;
  } else if (rawType === 'fansclub') {
    // DouyinBarrageGrab PackMsgType 7 (FansclubMsg): Type 1 = 粉丝团升级, Type 2 = 加入粉丝团 -> routes to 粉丝团灯牌 gift reaction.
    if (data.Type !== 1 && data.Type !== 2) throw fault('INVALID_EVENT', '粉丝团消息类型无效。');
    event.gift = { name: '粉丝团灯牌', count: 1, diamondCount: 1, fansclubType: data.Type === 1 ? 'upgrade' : 'join' };
    const level = count(data.Level, { positive: true, max: 1000 });
    if (level !== null) event.gift.level = level;
    // 2026-11-19 粉丝团: the notice itself says they are in the club now, whatever badge the User block still shows.
    event.user.fanClub = true;
    event.user.fanLevel = Math.max(event.user.fanLevel ?? 0, level ?? 1);
  } else if (type === 'gift') {
    const delta = count(data.GiftCount, { positive: true, max: 1e6 });
    const name = label(data.GiftName, '', 80);
    if (delta === null || !name) throw fault('INVALID_EVENT', '礼物名称或增量数量无效。');
    event.gift = { name, count: delta };
    const id = identifier(data.GiftId), groupId = identifier(data.GroupId);
    if (id) event.gift.id = id;
    if (groupId) event.gift.groupId = groupId;
    const repeatCount = count(data.RepeatCount), diamondCount = count(data.DiamondCount, { max: 1e9 });
    if (repeatCount !== null) event.gift.repeatCount = repeatCount;
    if (diamondCount !== null) event.gift.diamondCount = diamondCount;
    if (typeof data.Combo === 'boolean') event.gift.combo = data.Combo;
    // GiftCount is already an increment from this collector. RepeatCount is
    // only diagnostic combo context; do not add it or manufacture RMB/revenue.
  } else if (type === 'stats') {
    const online = headCount(data.OnlineUserCount, data.OnlineUserCountStr), total = headCount(data.TotalUserCount, data.TotalUserCountStr);
    if (online === null && total === null) throw fault('INVALID_EVENT', '统计数据无效。');
    event.stats = { ...(online === null ? {} : { online }), ...(total === null ? {} : { total }) };
  }
  return event;
}

const DROP_KEYS = { INPUT_TOO_LARGE: 'oversized', INVALID_JSON: 'invalid', INVALID_EVENT: 'invalid',
  UNSUPPORTED_EVENT: 'unsupported', ROOM_MISMATCH: 'roomMismatch' };

/** A consumer of an already-running local collector; never starts a collector.
 * The standard WebSocket implementation has no client ping API. "connected"
 * describes this local socket only, never whether Douyin is live or healthy.
 * No idle-message timeout is used: a quiet room is not evidence of disconnect.
 */
export function createDouyinBridge({ WebSocketImpl = globalThis.WebSocket, now = Date.now,
  onEvent = () => {}, onStatus = () => {}, setTimeoutImpl = setTimeout, clearTimeoutImpl = clearTimeout,
  maxInputBytes = 65536, maxEventsPerSecond = 120, dedupeTtlMs = 120000, maxDedupeEntries = 5000,
  connectTimeoutMs = 8000, retryBaseMs = 1000, retryMaxMs = 30000, statusIntervalMs = 1000,
  maxTextLength = 500 } = {}) {
  const bounds = { maxInputBytes: [1024, 1048576], maxEventsPerSecond: [1, 10000], dedupeTtlMs: [1, 3600000],
    maxDedupeEntries: [1, 50000], connectTimeoutMs: [1, 60000], retryBaseMs: [1, 60000],
    retryMaxMs: [1, 300000], statusIntervalMs: [0, 60000], maxTextLength: [1, 4000] };
  const settings = { maxInputBytes, maxEventsPerSecond, dedupeTtlMs, maxDedupeEntries,
    connectTimeoutMs, retryBaseMs, retryMaxMs, statusIntervalMs, maxTextLength };
  for (const [key, [min, max]] of Object.entries(bounds)) {
    if (!Number.isSafeInteger(settings[key]) || settings[key] < min || settings[key] > max) throw fault('INVALID_OPTIONS', `${key} 超出支持范围。`);
  }
  if (retryMaxMs < retryBaseMs || ![now, onEvent, onStatus, setTimeoutImpl, clearTimeoutImpl].every(value => typeof value === 'function')) {
    throw fault('INVALID_OPTIONS', '回调或重连参数无效。');
  }
  let desired = false, epoch = 0, socket = null, detach = () => {}, connectingTimer = null, retryTimer = null, statusTimer = null;
  let status = 'disconnected', config = null, retryAttempt = 0, nextRetryAt = null, connectedAt = null;
  let lastMessageAt = null, lastEventAt = null, lastError = null, lastStatusAt = -Infinity;
  let windowStart = null, windowCount = 0, sessionRoomId = null, sessionRoomAt = null;
  function acceptSessionRoom(roomId) {
    if (!ACCOUNT_ROOM.test(config?.roomId ?? '') || !SESSION_ROOM.test(roomId)) return false;
    const time = clock();
    if (sessionRoomId !== roomId && sessionRoomId !== null && time - sessionRoomAt < SESSION_RELEARN_MS) return false;
    sessionRoomId = roomId; sessionRoomAt = time; return true;
  }
  const seen = new Map();
  const counters = { receivedFrames: 0, events: 0, dropped: 0, duplicate: 0, roomMismatch: 0,
    invalid: 0, oversized: 0, rateLimited: 0, unsupported: 0, binary: 0, consumerError: 0, reconnects: 0 };
  // Why each collector message type was dropped (counts only, no content): 「6:roomMismatch」 = stats from another room.
  const dropsByType = {};
  const clock = () => { const value = now(); return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0; };
  const timer = (callback, ms) => { const id = setTimeoutImpl(callback, ms); id?.unref?.(); return id; };
  const clear = id => { if (id !== null) clearTimeoutImpl(id); };
  const getState = () => ({ status, source: SOURCE, socketOnly: true, available: typeof WebSocketImpl === 'function', active: desired, url: config?.url ?? null,
    roomId: config?.roomId ?? null, sessionRoomId, connectedAt, lastMessageAt, lastEventAt, retryAttempt, nextRetryAt,
    lastError: lastError ? { ...lastError } : null, counters: { ...counters }, dropsByType: { ...dropsByType }, dedupeEntries: seen.size });
  function publish(force = false) {
    const time = clock();
    if (!force && time - lastStatusAt < statusIntervalMs) {
      if (statusTimer === null) statusTimer = timer(() => { statusTimer = null; publish(true); }, statusIntervalMs - (time - lastStatusAt));
      return;
    }
    clear(statusTimer); statusTimer = null; lastStatusAt = time;
    try { onStatus(getState()); } catch { /* A UI observer cannot break transport cleanup. */ }
  }
  function drop(reason, type = null) {
    counters.dropped++; counters[reason]++;
    if (type !== null && Object.keys(dropsByType).length < 64) { const key = `${type}:${reason}`; dropsByType[key] = (dropsByType[key] ?? 0) + 1; }
    publish();
  }
  function releaseSocket() {
    const old = socket; socket = null; detach(); detach = () => {};
    clear(connectingTimer); connectingTimer = null;
    try { old?.close(); } catch { /* Already closed or failed during handshake. */ }
  }
  function receive(raw, generation, activeSocket) {
    if (!desired || generation !== epoch || activeSocket !== socket || status !== 'connected') return;
    const time = clock(); counters.receivedFrames++; lastMessageAt = time;
    if (windowStart === null || time < windowStart || time - windowStart >= 1000) { windowStart = time; windowCount = 0; }
    if (++windowCount > maxEventsPerSecond) return drop('rateLimited');
    if (typeof raw !== 'string') return drop('binary');
    let event, envelopeType = null;
    try {
      const envelope = parseLosslessJson(raw, { maxBytes: maxInputBytes });
      if (record(envelope) && Number.isSafeInteger(envelope.Type) && envelope.Type >= 0 && envelope.Type < 100) envelopeType = envelope.Type;
      event = normalizeEnvelope(envelope, config.roomId, time, maxTextLength, maxInputBytes, acceptSessionRoom);
    } catch (error) { return drop(DROP_KEYS[error.code] ?? 'invalid', envelopeType); }
    // Fixed TTL and FIFO eviction keep memory bounded, including after reconnect.
    for (const [id, at] of seen) { if (time >= at && time - at >= dedupeTtlMs) seen.delete(id); else break; }
    if (seen.has(event.eventId)) return drop('duplicate', null);
    seen.set(event.eventId, time);
    while (seen.size > maxDedupeEntries) seen.delete(seen.keys().next().value);
    lastEventAt = time;
    try { onEvent(event); counters.events++; } catch { drop('consumerError'); return; }
    publish();
  }
  function startSocket(generation) {
    if (!desired || generation !== epoch) return;
    nextRetryAt = null; status = retryAttempt ? 'reconnecting' : 'connecting'; publish(true);
    if (!desired || generation !== epoch) return;
    let current, finished = false;
    const currentAttempt = () => desired && generation === epoch && current === socket && !finished;
    function failed(code, message) {
      if (!currentAttempt()) return;
      finished = true; releaseSocket(); connectedAt = null;
      status = 'error'; lastError = { code, message }; publish(true);
      if (!desired || generation !== epoch) return;
      retryAttempt++;
      const delay = Math.min(retryMaxMs, retryBaseMs * 2 ** Math.min(retryAttempt - 1, 20));
      nextRetryAt = clock() + delay; status = 'reconnecting'; publish(true);
      retryTimer = timer(() => {
        retryTimer = null;
        if (!desired || generation !== epoch) return;
        counters.reconnects++; startSocket(generation);
      }, delay);
    }
    try { current = new WebSocketImpl(config.url); socket = current; }
    catch {
      // A failed constructor still uses the same bounded retry path.
      current = socket = {}; failed('SOURCE_CONNECT_FAILED', '无法连接本机消息源，请确认监听程序与端口。'); return;
    }
    const handlers = {
      open: () => {
        if (!currentAttempt()) return;
        clear(connectingTimer); connectingTimer = null;
        status = 'connected'; connectedAt = clock(); retryAttempt = 0; nextRetryAt = null; lastError = null; publish(true);
      },
      message: event => { if (currentAttempt()) receive(event?.data, generation, current); },
      error: () => failed('SOURCE_SOCKET_ERROR', '本机消息源连接发生错误，正在等待重连。'),
      close: () => failed('SOURCE_CLOSED', '本机消息源连接已断开，正在等待重连。'),
    };
    if (typeof current.addEventListener === 'function') {
      for (const [name, handler] of Object.entries(handlers)) current.addEventListener(name, handler);
      detach = () => { for (const [name, handler] of Object.entries(handlers)) current.removeEventListener?.(name, handler); };
    } else {
      for (const [name, handler] of Object.entries(handlers)) current[`on${name}`] = handler;
      detach = () => { for (const name of Object.keys(handlers)) current[`on${name}`] = null; };
    }
    connectingTimer = timer(() => failed('SOURCE_CONNECT_TIMEOUT', '连接本机消息源超时，正在等待重连。'), connectTimeoutMs);
  }
  function close() {
    desired = false; epoch++;
    clear(retryTimer); retryTimer = null; clear(statusTimer); statusTimer = null;
    releaseSocket(); status = 'disconnected'; connectedAt = null; nextRetryAt = null; retryAttempt = 0; lastError = null;
    publish(true); return getState();
  }
  function connect(options) {
    const next = connectionOptions(options);
    if (typeof WebSocketImpl !== 'function') throw fault('WEBSOCKET_UNAVAILABLE', '当前 Node 运行时没有 WebSocket 支持。');
    if (desired && next.url === config?.url && next.roomId === config?.roomId) return getState();
    close(); config = next; desired = true; retryAttempt = 0; nextRetryAt = null;
    lastMessageAt = null; lastEventAt = null; windowStart = null; windowCount = 0; sessionRoomId = null; sessionRoomAt = null;
    startSocket(epoch); return getState();
  }
  return Object.freeze({ connect, close, getState });
}

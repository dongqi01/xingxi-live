// V37 直播记录 (2026-11-08, Beijing time; operator: 「按这个顺序依次都去做」, recommendation 2). Every show leaves a local
// record: danmaku, gifts, entries and follows, each reply with the danmaku it answered and how long it took, what was
// actually played, and errors. A show is reviewed from it (public/review.html, tools/live-log/report.mjs), and it is
// the only source of real danmaku → reply pairs (V36: public corpora have none).
// Local only: .runtime/live-logs/<port>/, ignored by git. A viewer is the bridge's hashed key plus the public nickname,
// never the platform id; phone numbers and contact handles in danmaku are masked before anything is written.
// Writing a record never breaks the live room: every write is best effort.
import fs from 'node:fs';
import path from 'node:path';
import {getLiveShortTheatreClip as getShortTheatreClip} from './live-theatre-catalog.mjs';

const BEIJING = 8 * 3600e3, pad = n => String(n).padStart(2, '0');
/** 20261108-203015, Beijing time. */
export function beijingStamp(ms) {
  const d = new Date(ms + BEIJING);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}
/** 2026-11-08T20:30:15.123+08:00 */
export const beijingIso = ms => new Date(ms + BEIJING).toISOString().replace('Z', '+08:00');
/** A record file's name: Beijing start time, then the room. */
export const LOG_NAME = /^\d{8}-\d{6}(?:-room[\w-]{1,24})?\.jsonl$/;

const CONTACT = /(?:微信|威信|薇信|v信|vx|wx|weixin|qq|扣扣|手机号?|电话|tel)\s*(?:号码?|是)?\s*[:：]?\s*[a-z0-9_-]{5,}/giu;
const DIGITS = /\d(?:[\s-]?\d){6,}/gu;
/** Danmaku text with phone numbers and contact handles masked; a cheer such as 「6666666」 stays. */
export const maskContact = text => String(text ?? '').replace(CONTACT, '[联系方式]').replace(DIGITS, m => /^(\d)(?:[\s-]?\1)*$/u.test(m) ? m : '[号码]');

const clip = (value, max) => String(value ?? '').slice(0, max);
// Online is sampled every 15 seconds: a show is judged by the online count before and after it (review page).
const LIKES_EVERY = 60000, STATS_EVERY = 15000, STAGE_SETTLE = 3000;

/**
 * What is on stage in a director frame: chat, or a show and its title. The record marks every change, so the review
 * can say which show people stayed for (2026-11-10: the record had no way to tell).
 */
export function stageOf(frame) {
  if (!frame || typeof frame !== 'object' || Array.isArray(frame)) return null;
  if (frame.programme === 'theatre' && frame.theatre?.title) return {stage: getShortTheatreClip(frame.theatre.id)?.kind === 'stage-clip' ? 'clip' : 'theatre', title: clip(frame.theatre.title, 40)};
  if (frame.programme === 'comedy') return {stage: 'comedy', title: ''};
  if (frame.programme === 'game') return {stage: 'game', title: ''};
  if (frame.dance?.playing === true) return {stage: 'dance', title: clip(frame.dance.showTitle || frame.dance.title, 40)};
  if (frame.programme === 'music' && frame.media?.active === true && frame.media.performanceKind === 'singing') return {stage: 'song', title: clip(frame.media.title, 40)};
  if (frame.workshop?.meal?.dish) return {stage: 'meal', title: clip(frame.workshop.meal.dish, 40)};
  return {stage: 'chat', title: ''};
}

/**
 * The show record. Without a directory every call does nothing (tests, scripts). A show starts when the danmaku
 * bridge connects and ends when the operator disconnects it; reconnecting to the same room keeps the same file.
 */
export function createLiveLog({dir = null, now = Date.now} = {}) {
  let file = null, room = null, likes = 0, likesSince = 0, lastStats = -Infinity, stageKey = null, pendingKey = null, pendingSince = 0;
  let dropsSeen = '', dropsAt = -Infinity;
  const append = record => { if (!file) return; try { fs.appendFileSync(file, JSON.stringify({t: beijingIso(now()), ...record}) + '\n'); } catch {} };
  const flushLikes = () => { if (likes > 0) { const count = likes; likes = 0; append({kind: 'likes', count}); } likesSince = now(); };
  function open(roomId) {
    try { fs.mkdirSync(dir, {recursive: true}); } catch { return; }
    const tag = String(roomId ?? '').replace(/[^\w-]/g, '').slice(0, 24);
    file = path.join(dir, `${beijingStamp(now())}${tag ? `-room${tag}` : ''}.jsonl`);
    room = roomId ?? null; likes = 0; likesSince = now(); lastStats = -Infinity; stageKey = null; pendingKey = null;
    append({kind: 'session', action: 'start', room});
  }
  function close(reason = 'closed') { if (!file) return; flushLikes(); append({kind: 'session', action: 'end', reason}); file = null; room = null; }
  // 2026-11-19 粉丝团: a viewer wearing the room's fan badge is marked with its level (and the club's name), so a show's
  // record says how many badge holders came and spoke.
  const person = event => ({viewer: typeof event.viewerKey === 'string' ? clip(event.viewerKey, 80) : null, name: clip(event.user?.nickname, 40),
    ...(event.user?.fanClub === true && Number.isSafeInteger(event.user.fanLevel) ? {fan: event.user.fanLevel, ...(event.user.fanClubName ? {club: clip(event.user.fanClubName, 40)} : {})} : {})});
  return {
    get dir() { return dir; },
    get file() { return file; },
    /** The bridge's status: connected opens a record (a new one for another room); the operator's disconnect ends it. */
    status(state) {
      if (!dir || !state || typeof state !== 'object') return;
      if (state.status === 'connected') { if (!file || (state.roomId ?? null) !== room) { close('room-changed'); open(state.roomId); } }
      else if (state.active === false && file) close('disconnected');
      // 2026-11-17: why collector messages were dropped, by type (counts only), at most once a minute when it changed,
      // so a show without online numbers says why in its own record.
      const drops = state.dropsByType && typeof state.dropsByType === 'object' ? JSON.stringify(state.dropsByType) : '';
      if (file && drops && drops !== '{}' && drops !== dropsSeen && now() - dropsAt >= 60000) { dropsSeen = drops; dropsAt = now(); append({kind: 'drops', byType: JSON.parse(drops)}); }
    },
    /** A bridge event (before the server strips it for the director). */
    event(event) {
      if (!file || !event || typeof event !== 'object') return;
      if (likes && now() - likesSince >= LIKES_EVERY) flushLikes();
      if (event.type === 'comment') append({kind: 'comment', id: clip(event.queueId, 80), ...person(event), text: maskContact(clip(event.comment?.text, 1000))});
      else if (event.type === 'gift') append({kind: 'gift', id: clip(event.queueId, 80), ...person(event), gift: clip(event.gift?.name, 40), count: Math.max(1, Number(event.gift?.count) || 1),
        ...(event.user?.identityScope === 'event' ? {eventScoped: true} : {}),
        ...(event.gift?.fansclubType === 'join' || event.gift?.fansclubType === 'upgrade' ? {fanclub: event.gift.fansclubType} : {}),
        ...(Number.isSafeInteger(event.gift?.diamondCount) && event.gift.diamondCount > 0 ? {diamonds: event.gift.diamondCount} : {})});
      else if (event.type === 'enter' || event.type === 'follow') append({kind: event.type, ...person(event)});
      else if (event.type === 'like') { likes += Math.max(0, Number(event.like?.count) || 0); if (now() - likesSince >= LIKES_EVERY) flushLikes(); }
      else if (event.type === 'stats' && now() - lastStats >= STATS_EVERY) {
        lastStats = now();
        const online = Number(event.stats?.online), total = Number(event.stats?.total);
        append({kind: 'stats', ...(Number.isFinite(online) ? {online} : {}), ...(Number.isFinite(total) ? {total} : {})});
      }
    },
    /** A director frame: a change of what is on stage is marked once it has lasted three seconds (the first at once). */
    stage(frame) {
      if (!file) return;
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
      append({kind: 'stage', stage: next.stage, ...(next.title ? {title: next.title} : {}), ...(clipId ? {clipId} : {}), ...(trigger ? {trigger} : {})});
    },
    /** A reply the server made, with the danmaku it answered (result.replyTo against the request's messages). */
    reply({messages = [], result, ms = null} = {}) {
      if (!file || !result || typeof result !== 'object') return;
      const byId = new Map((Array.isArray(messages) ? messages : []).filter(m => m && typeof m.id === 'string').map(m => [m.id, m]));
      const to = (Array.isArray(result.replyTo) ? result.replyTo : []).slice(0, 12).map(id => {
        const m = byId.get(id);
        return m ? {id: clip(id, 80), name: clip(m.user ?? m.displayName ?? m.name, 40), text: maskContact(clip(m.text, 1000))} : {id: clip(id, 80)};
      });
      append({kind: 'reply', session: clip(result.sessionId, 80), speech: clip(result.speechId, 80), source: clip(result.source, 40),
        topic: clip(result.topic, 40), business: clip(result.capability?.id, 40), to, text: clip(result.text, 1000),
        ...(result.aside ? {aside: clip(result.aside, 200)} : {}), emotion: clip(result.emotion, 20), ...(result.gesture ? {gesture: clip(result.gesture, 20)} : {}), ...(result.move ? {move: clip(result.move, 20)} : {}), ...(result.tipNudge ? {tipNudge: true} : {}), voiceStyle: clip(result.voiceStyle, 20),
        ...(Number.isFinite(ms) ? {ms: Math.round(ms)} : {}), ...(Number.isFinite(result.usage?.total_tokens) ? {tokens: result.usage.total_tokens} : {})});
    },
    /** The director confirmed this reply was played. */
    // V56: startedAt is when she started saying it (the page reports how long the line took); 首响等待 is measured to it.
    played({sessionId, speechId, startedAt} = {}) { if (typeof speechId === 'string' && speechId) append({kind: 'played', session: clip(sessionId, 80), speech: clip(speechId, 80), ...(startedAt instanceof Date && Number.isFinite(startedAt.getTime()) ? {started: beijingIso(startedAt.getTime())} : {})}); },
    /** Operator clip mark during the live stream so post-show replay editing has exact timestamps. */
    mark({label = '', note = ''} = {}) {
      if (!file) return false;
      const cleanLabel = maskContact(clip(String(label ?? '').trim(), 60));
      const cleanNote = maskContact(clip(String(note ?? '').trim(), 200));
      append({kind: 'mark', ...(cleanLabel ? {label: cleanLabel} : {}), ...(cleanNote ? {note: cleanNote} : {})});
      return true;
    },
    /** 2026-11-15 复盘: a line she said from the page itself (a gift thank-you, a blind box, a greeting), which never
     * went through /api/reply, so the review could not tell whether a gift was thanked or a box opened. */
    beat({who = '', text = ''} = {}) {
      if (!file) return false;
      const line = maskContact(clip(String(text ?? '').trim(), 300));
      if (!line) return false;
      const label = clip(String(who ?? '').trim(), 40);
      append({kind: 'beat', ...(label ? {who: label} : {}), text: line});
      return true;
    },
    error({where, code, message} = {}) { append({kind: 'error', where: clip(where, 40), code: clip(code, 60), message: clip(message, 160)}); },
    close,
  };
}

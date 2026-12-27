// 直播间送礼亮眼看板 + 「感谢 · 爱你」爱心光雨动效（导演台 #stage 与 OBS 观众页 broadcast.html 同源渲染）。
// 所有观众昵称与礼物字段一律经安全清洗后仅通过 textContent 写入，绝不拼接 HTML。
import {boardName} from './wage-board.js';
import {isUnsafeName} from './speakable-name.js';

export const GIFT_SPOTLIGHT_TIERS = Object.freeze(['small', 'medium', 'vip', 'big', 'like', 'like-super', 'follow']);
const HEART_PATH = 'M12 21.2C8.8 18.2 2 13.1 2 7.4C2 2.9 5.6 1 8.6 1C10.4 1 11.4 2 12 3.3C12.6 2 13.6 1 15.4 1C18.4 1 22 2.9 22 7.4C22 13.1 15.2 18.2 12 21.2Z';
const SPARK_PATH = 'M12 1L14.6 9.4L23 12L14.6 14.6L12 23L9.4 14.6L1 12L9.4 9.4Z';
const LOVE_PILLS = Object.freeze(['感谢♡', '爱你哟♡', '比心♡', '超爱你♡']);
const LIKE_PILLS = Object.freeze(['感谢连赞♡', '手速拉满♡', '比心收到♡', '超感谢♡']);
const FOLLOW_PILLS = Object.freeze(['谢谢关注♡', '记小本本♡', '常驻鱼籍♡']);

const cleanText = (value, max) => String(value ?? '')
  .normalize('NFKC')
  .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f<>【】「」｜|]/gu, '')
  .trim()
  .slice(0, max);

const cleanGift = value => String(value ?? '')
  .normalize('NFKC')
  .replace(/[^\p{L}\p{N}_·]/gu, '')
  .slice(0, 12);

function baseSpotlightCopy({kind = 'gift', tier = 'small', rank = 0, minor = false, count = 1} = {}) {
  if (kind === 'follow' || tier === 'follow') {
    return {
      badge: '✨ 新关注特别致谢',
      tagline: '谢谢关注 · 记进小本本 ♡',
      subline: '阿鲸鞠躬致谢 · 赐你深海常驻鱼籍 ♡',
    };
  }
  if (kind === 'like' || tier === 'like' || tier === 'like-super') {
    if (tier === 'like-super' || count >= 30) {
      return {
        badge: '🔥 狂赞暴击致谢',
        tagline: '手速拉满 · 太感谢啦 ♡',
        subline: '阿鲸双手比心 · 你的连赞本鲸全看见啦 ♡',
      };
    }
    return {
      badge: '💗 连续点赞致谢',
      tagline: '小赞连击 · 比心感谢 ♡',
      subline: '阿鲸比心致谢 · 谢谢你一直点亮屏幕 ♡',
    };
  }
  if (minor) {
    return {
      badge: '💖 收到心意',
      tagline: '谢谢心意 · 零花钱留给自己',
      subline: '阿鲸比心致谢 · 好好读书天天开心 ♡',
    };
  }
  if (rank === 1) {
    return {
      badge: '👑 榜一重点关注',
      tagline: '感谢宠爱 · 超级爱你哟 ♡',
      subline: '阿鲸双手比心 · 本场发言享头号优先回应 ♡',
    };
  }
  if (rank === 2 || rank === 3) {
    return {
      badge: `💝 榜${rank === 2 ? '二' : '三'}重点关注`,
      tagline: '感谢偏爱 · 超爱你哟 ♡',
      subline: '阿鲸比心致谢 · 本场发言享贵宾优先回应 ♡',
    };
  }
  if (tier === 'big') {
    return {
      badge: '🌟 全场焦点投喂',
      tagline: '重重记下 · 超级爱你哟 ♡',
      subline: '阿鲸全场庆祝比心 · 本场重点关注回应 ♡',
    };
  }
  if (tier === 'medium') {
    return {
      badge: '💝 送礼重点关注',
      tagline: '心意收到 · 超爱你哟 ♡',
      subline: '阿鲸比心致谢 · 你的弹幕优先认真回 ♡',
    };
  }
  return {
    badge: '💖 送礼特别关注',
    tagline: '感谢投喂 · 爱你哟 ♡',
    subline: '阿鲸比心致谢 · 本场已加入重点关注 ♡',
  };
}
// 2026-11-21 播主：唱歌时有人送礼要等歌唱完才谢（清禾夏送了大啤酒没人理就走了）。唱歌时来的礼物，看板多停一会儿，
// 底行告诉送礼人「唱完马上谢你」；口头致谢照旧排在歌后。
export const SINGING_SUBLINE = '阿鲸正在唱歌 · 唱完马上谢你 ♡';
export const SINGING_HOLD_MS = 9000;
export function spotlightCopy({singing = false, ...opts} = {}) {
  const copy = baseSpotlightCopy(opts);
  return singing && (opts.kind ?? 'gift') === 'gift' && opts.tier !== 'like' && opts.tier !== 'follow' ? {...copy, subline: SINGING_SUBLINE} : copy;
}

export function encodeSpotlightCaption(spot) {
  if (!spot || typeof spot !== 'object') return '';
  const isFollow = spot.kind === 'follow' || spot.tier === 'follow';
  const isLike = !isFollow && (spot.kind === 'like' || spot.tier === 'like' || spot.tier === 'like-super');
  const tierCode = GIFT_SPOTLIGHT_TIERS.includes(spot.tier) ? spot.tier : (isFollow ? 'follow' : isLike ? 'like' : 'small');
  const rank = Number.isInteger(spot.rank) && spot.rank >= 1 && spot.rank <= 3 ? spot.rank : 0;
  const count = Math.max(1, Math.min(9999, Math.floor(Number(spot.count) || 1)));
  const icon = isFollow ? '✨' : isLike ? '💗' : '💖';
  return `${icon} ${cleanText(spot.name, 12) || '海友'} · ${cleanGift(spot.gift) || (isFollow ? '深海鱼籍' : isLike ? '小心心赞' : '礼物')}×${count}｜${tierCode}:${rank}:${Math.max(1, Math.floor(Number(spot.comboSeq) || 1))}｜${cleanText(spot.tagline, 16)}`;
}

export function decodeSpotlightReaction(reaction) {
  if (!reaction || typeof reaction !== 'object' || !['gift', 'like', 'follow', 'pet', 'finish'].includes(reaction.id) || typeof reaction.caption !== 'string') return null;
  const m = /^(💖|💗|✨)\s*([^·｜]{1,16})\s*·\s*([^×｜]{1,14})×(\d{1,4})｜(small|medium|vip|big|like|like-super|follow):([0-3]):(\d{1,6})｜(.{1,20})$/u.exec(reaction.caption.trim());
  if (!m) return null;
  const [, icon, rawName, rawGift, rawCount, tier, rawRank, rawCombo, rawTag] = m;
  const kind = icon === '✨' || tier === 'follow' ? 'follow' : (icon === '💗' || tier === 'like' || tier === 'like-super' ? 'like' : 'gift');
  const name = isUnsafeName(rawName) ? '海友' : cleanText(rawName, 12) || '海友';
  const gift = cleanGift(rawGift);
  if (!gift) return null;
  const count = Math.max(1, Math.min(9999, Number(rawCount) || 1));
  const rank = Number(rawRank) || 0;
  const minor = /零花钱/u.test(rawTag);
  const copy = spotlightCopy({kind, tier, rank, minor, count});
  return {
    serial: Math.max(1, Math.floor(Number(reaction.serial) || 1)),
    comboSeq: Math.max(1, Math.floor(Number(rawCombo) || 1)),
    kind,
    name,
    gift,
    count,
    tier,
    rank,
    badge: copy.badge,
    tagline: cleanText(rawTag, 18) || copy.tagline,
    subline: copy.subline,
    durationMs: Math.max(1200, Math.min(9000, Number(reaction.durationMs) || (kind === 'like' ? 4600 : 5200))),
    remainingMs: Math.max(200, Math.min(9000, Number(reaction.remainingMs) || Number(reaction.durationMs) || (kind === 'like' ? 4600 : 5200))),
  };
}

export function createGiftSpotlight({now = () => Date.now(), maxQueue = 8} = {}) {
  let active = null;
  const queue = [];
  const likesBySender = new Map();
  const followsSeen = new Set();
  let serial = 0, comboSeq = 0;

  function holdMsFor(tier) {
    if (tier === 'big') return 7600;
    if (tier === 'vip') return 6800;
    if (tier === 'medium') return 6000;
    if (tier === 'like-super') return 5200;
    if (tier === 'like' || tier === 'follow') return 4500;
    return 5200;
  }

  function advance(at = now()) {
    if (active) {
      const shortened = queue.length > 0 ? Math.min(active.until, active.startedAt + Math.max(2400, Math.round(active.durationMs * 0.6))) : active.until;
      if (at >= shortened) active = null;
    }
    if (!active && queue.length) {
      const next = queue.shift();
      active = {...next, startedAt: at, until: at + next.durationMs};
    }
  }

  function push(event, {rank = 0, minor = false, singing = false} = {}) {
    const gift = cleanGift(event?.gift?.name);
    if (event?.type !== 'gift' || !gift) return null;
    const at = now();
    advance(at);
    const delta = Number.isSafeInteger(event.gift?.count) && event.gift.count > 0 ? Math.min(9999, event.gift.count) : 1;
    const unit = Number.isSafeInteger(event.gift?.diamondCount) && event.gift.diamondCount > 0 ? event.gift.diamondCount : 1;
    const rawUser = String(event.user?.nickname ?? event.user?.name ?? event.user ?? '').trim();
    const senderKey = String(event.user?.identityScope === 'event' ? '' : (event.viewerKey || event.user?.id || '')).trim() || rawUser || '海友';
    const name = boardName(rawUser || '海友');
    const safeRank = !minor && Number.isInteger(rank) && rank >= 1 && rank <= 3 ? rank : 0;

    // Coalesce combo clicks if active or queued for the same sender + gift
    const sameTarget = item => item && item.kind !== 'like' && item.senderKey === senderKey && item.gift === gift;
    const target = sameTarget(active) ? active : queue.find(sameTarget);
    if (target) {
      if (name && name !== '海友') target.name = name;
      target.count = Math.min(9999, target.count + delta);
      target.value = Math.min(1e9, target.value + delta * unit);
      target.rank = safeRank || target.rank;
      target.minor = target.minor || minor;
      target.singing = target.singing || Boolean(singing);
      target.tier = target.value >= 520 ? 'big' : target.rank === 1 ? 'vip' : (target.value >= 9 || target.rank >= 2 || gift === '爱你哟' || gift === '亲吻' || gift === '天鹅之梦' || gift === '步步生莲') ? 'medium' : 'small';
      const copy = spotlightCopy({kind: 'gift', tier: target.tier, rank: target.rank, minor: target.minor, count: target.count, singing: target.singing});
      target.badge = copy.badge;
      target.tagline = copy.tagline;
      target.subline = copy.subline;
      target.durationMs = target.singing ? Math.max(SINGING_HOLD_MS, holdMsFor(target.tier)) : holdMsFor(target.tier);
      target.serial = ++serial;
      target.comboSeq = ++comboSeq;
      if (target === active) target.until = at + target.durationMs;
      return snapshot(at);
    }

    const value = delta * unit;
    const tier = value >= 520 ? 'big' : safeRank === 1 ? 'vip' : (value >= 9 || safeRank >= 2 || gift === '爱你哟' || gift === '亲吻' || gift === '天鹅之梦' || gift === '步步生莲') ? 'medium' : 'small';
    const copy = spotlightCopy({kind: 'gift', tier, rank: safeRank, minor, count: delta, singing: Boolean(singing)});
    const durationMs = singing ? Math.max(SINGING_HOLD_MS, holdMsFor(tier)) : holdMsFor(tier);
    const entry = {
      serial: ++serial,
      comboSeq: ++comboSeq,
      kind: 'gift',
      senderKey,
      name,
      gift,
      count: delta,
      value,
      tier,
      rank: safeRank,
      minor: Boolean(minor),
      singing: Boolean(singing),
      badge: copy.badge,
      tagline: copy.tagline,
      subline: copy.subline,
      durationMs,
    };

    if (!active || active.kind === 'like' || active.kind === 'follow') {
      active = {...entry, startedAt: at, until: at + durationMs};
    } else if (entry.value >= 520 && active.value < 520 && at - active.startedAt >= 900) {
      active = {...entry, startedAt: at, until: at + durationMs};
    } else {
      if (queue.length >= maxQueue) queue.shift();
      queue.push(entry);
      advance(at);
    }
    return snapshot(at);
  }

  /**
   * 连续点赞多次动效触发器：
   * 观众在滚动窗口内累计连赞 >= threshold（默认 6 次）即弹出连赞致谢看板与爱心闪光动效，
   * 持续连点会实时叠加 ×N 连击数；若当前正在播放真实礼物看板则礼让排队，绝不抢占送礼看板。
   */
  function pushLike(event, {threshold = 6, windowMs = 45000, cooldownMs = 26000, minor = false} = {}) {
    if (event?.type !== 'like') return null;
    const at = now();
    advance(at);
    const delta = Number.isSafeInteger(event.like?.count) && event.like.count > 0 ? Math.min(999, event.like.count) : 1;
    const rawUser = String(event.user?.nickname ?? event.user?.name ?? event.user ?? '').trim();
    const senderKey = String(event.user?.identityScope === 'event' ? '' : (event.viewerKey || event.user?.id || '')).trim() || rawUser;
    if (!senderKey) return null;
    const name = boardName(rawUser || '海友');

    if (likesBySender.size > 400) {
      for (const [k, rec] of likesBySender) {
        if (at - rec.updatedAt > windowMs * 2) likesBySender.delete(k);
      }
    }

    const sameLikeTarget = item => item && item.kind === 'like' && item.senderKey === senderKey;
    const target = sameLikeTarget(active) ? active : queue.find(sameLikeTarget);
    if (target) {
      if (name && name !== '海友') target.name = name;
      target.count = Math.min(9999, target.count + delta);
      target.minor = target.minor || Boolean(minor);
      target.tier = target.count >= 30 ? 'like-super' : 'like';
      const copy = spotlightCopy({kind: 'like', tier: target.tier, rank: 0, minor: target.minor, count: target.count});
      target.badge = copy.badge;
      target.tagline = copy.tagline;
      target.subline = copy.subline;
      target.durationMs = holdMsFor(target.tier);
      target.serial = ++serial;
      target.comboSeq = ++comboSeq;
      if (target === active) {
        target.until = Math.min(target.startedAt + 8000, at + target.durationMs);
      }
      const prevRec = likesBySender.get(senderKey);
      if (prevRec) {
        prevRec.updatedAt = at;
        prevRec.lastShownAt = at;
      }
      return target === active ? snapshot(at) : {
        serial: target.serial,
        comboSeq: target.comboSeq,
        kind: 'like',
        name: target.name,
        gift: target.gift,
        count: target.count,
        tier: target.tier,
        rank: 0,
        badge: target.badge,
        tagline: target.tagline,
        subline: target.subline,
        durationMs: target.durationMs,
        remainingMs: target.durationMs,
        queuedBehindGift: true,
      };
    }

    let rec = likesBySender.get(senderKey);
    if (!rec || (at - rec.windowStart) > windowMs) {
      rec = {sum: 0, windowStart: at, updatedAt: at, lastShownAt: rec?.lastShownAt ?? -Infinity};
      likesBySender.set(senderKey, rec);
    }
    rec.sum += delta;
    rec.updatedAt = at;

    const minNeeded = (at - rec.lastShownAt) < cooldownMs ? Math.max(threshold * 3, 24) : Math.max(2, threshold);
    if (rec.sum < minNeeded) return null;

    const totalBurst = Math.min(9999, rec.sum);
    rec.sum = 0;
    rec.windowStart = at;
    rec.lastShownAt = at;

    const tier = totalBurst >= 30 ? 'like-super' : 'like';
    const copy = spotlightCopy({kind: 'like', tier, rank: 0, minor, count: totalBurst});
    const durationMs = holdMsFor(tier);
    const entry = {
      serial: ++serial,
      comboSeq: ++comboSeq,
      kind: 'like',
      senderKey,
      name,
      gift: '小心心赞',
      count: totalBurst,
      value: 0,
      tier,
      rank: 0,
      minor: Boolean(minor),
      badge: copy.badge,
      tagline: copy.tagline,
      subline: copy.subline,
      durationMs,
    };

    if (!active) {
      active = {...entry, startedAt: at, until: at + durationMs};
      return snapshot(at);
    }
    if (queue.length >= maxQueue) return null;
    queue.push(entry);
    advance(at);
    return active === entry || (active && active.serial === entry.serial) ? snapshot(at) : {
      serial: entry.serial,
      comboSeq: entry.comboSeq,
      kind: 'like',
      name: entry.name,
      gift: entry.gift,
      count: entry.count,
      tier: entry.tier,
      rank: 0,
      badge: entry.badge,
      tagline: entry.tagline,
      subline: entry.subline,
      durationMs: entry.durationMs,
      remainingMs: entry.durationMs,
      queuedBehindGift: true,
    };
  }

  function pushFollow(event, {minor = false} = {}) {
    if (event?.type !== 'follow') return null;
    const at = now();
    advance(at);
    const rawUser = String(event.user?.nickname ?? event.user?.name ?? event.user ?? '').trim();
    const senderKey = String(event.user?.identityScope === 'event' ? '' : (event.viewerKey || event.user?.id || '')).trim() || rawUser;
    if (!senderKey || followsSeen.has(senderKey)) return null;
    if (followsSeen.size > 600) followsSeen.clear();
    followsSeen.add(senderKey);
    const name = boardName(rawUser || '海友');
    const copy = spotlightCopy({kind: 'follow', tier: 'follow', rank: 0, minor, count: 1});
    const durationMs = holdMsFor('follow');
    const entry = {
      serial: ++serial,
      comboSeq: ++comboSeq,
      kind: 'follow',
      senderKey,
      name,
      gift: '深海鱼籍',
      count: 1,
      value: 0,
      tier: 'follow',
      rank: 0,
      minor: Boolean(minor),
      badge: copy.badge,
      tagline: copy.tagline,
      subline: copy.subline,
      durationMs,
    };
    if (!active) {
      active = {...entry, startedAt: at, until: at + durationMs};
      return snapshot(at);
    }
    if (queue.length >= maxQueue) return null;
    queue.push(entry);
    advance(at);
    return active === entry || (active && active.serial === entry.serial) ? snapshot(at) : {
      serial: entry.serial,
      comboSeq: entry.comboSeq,
      kind: 'follow',
      name: entry.name,
      gift: entry.gift,
      count: 1,
      tier: 'follow',
      rank: 0,
      badge: entry.badge,
      tagline: entry.tagline,
      subline: entry.subline,
      durationMs,
      remainingMs: durationMs,
      queuedBehindGift: true,
    };
  }

  function snapshot(at = now()) {
    advance(at);
    if (!active) return null;
    const remainingMs = Math.max(0, Math.round(active.until - at));
    if (remainingMs <= 0) {
      active = null;
      return null;
    }
    return {
      serial: active.serial,
      comboSeq: active.comboSeq,
      kind: active.kind || 'gift',
      name: active.name,
      gift: active.gift,
      count: active.count,
      tier: active.tier,
      rank: active.rank,
      badge: active.badge,
      tagline: active.tagline,
      subline: active.subline,
      durationMs: active.durationMs,
      remainingMs,
    };
  }

  return {
    push,
    pushLike,
    pushFollow,
    current: snapshot,
    clear() { active = null; queue.length = 0; likesBySender.clear(); followsSeen.clear(); },
  };
}

function makeNode(doc, tag, className, text) {
  const el = doc.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function makeSvgIcon(doc, d, className) {
  if (typeof doc.createElementNS !== 'function') {
    return makeNode(doc, 'span', className, '♡');
  }
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  if (className) svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

function spawnLoveBurst(doc, container, spot) {
  const prev = typeof container.querySelector === 'function' ? container.querySelector('.stage-gift-love-fx') : null;
  prev?.remove?.();
  const isFollow = spot.kind === 'follow' || spot.tier === 'follow';
  const isLike = !isFollow && (spot.kind === 'like' || spot.tier === 'like' || spot.tier === 'like-super');
  const fx = makeNode(doc, 'div', 'stage-gift-love-fx');
  fx.setAttribute?.('aria-hidden', 'true');
  fx.dataset.tier = spot.tier || (isFollow ? 'follow' : isLike ? 'like' : 'small');
  fx.dataset.kind = isFollow ? 'follow' : isLike ? 'like' : 'gift';

  const aura = makeNode(doc, 'div', 'stage-gift-love-aura');
  fx.append(aura);

  const count = spot.tier === 'big' || spot.tier === 'vip' ? 14 : spot.tier === 'medium' || spot.tier === 'like-super' ? 11 : 9;
  for (let i = 0; i < count; i++) {
    const isSpark = i % 4 === 3;
    const item = makeSvgIcon(doc, isSpark ? SPARK_PATH : HEART_PATH, isSpark ? 'stage-love-particle is-spark' : 'stage-love-particle is-heart');
    item.style?.setProperty?.('--x', `${14 + ((i * 29 + 7) % 72)}%`);
    item.style?.setProperty?.('--y', `${54 - (i % 3) * 6}%`);
    item.style?.setProperty?.('--drift', `${((i * 37) % 34) - 17}px`);
    item.style?.setProperty?.('--delay', `${(i * 115) % 950}ms`);
    item.style?.setProperty?.('--scale', (0.78 + (i % 4) * 0.18).toFixed(2));
    fx.append(item);
  }

  const pills = isFollow ? FOLLOW_PILLS : isLike ? LIKE_PILLS : LOVE_PILLS;
  const pillCount = spot.tier === 'big' || spot.tier === 'vip' || spot.tier === 'like-super' ? 3 : 2;
  for (let i = 0; i < pillCount; i++) {
    const pill = makeNode(doc, 'span', 'stage-love-pill', pills[(spot.comboSeq + i) % pills.length]);
    pill.style?.setProperty?.('--x', `${24 + i * 26}%`);
    pill.style?.setProperty?.('--delay', `${120 + i * 260}ms`);
    fx.append(pill);
  }

  container.append(fx);
  const view = doc.defaultView || globalThis;
  const timer = view.setTimeout?.(() => fx.remove?.(), 3400) ?? null;
  return {fx, timer};
}

/**
 * 在舞台容器上渲染或更新亮眼送礼看板 / 连续点赞致谢看板 + 感谢爱你动效。
 * 返回可复用的句柄（传入下一次调用），当 spot 为空时自动清理。
 */
export function renderGiftSpotlight(container, spot, handle = null) {
  if (!container?.ownerDocument) return null;
  const doc = container.ownerDocument;
  const view = doc.defaultView || globalThis;
  if (!spot || !spot.gift) {
    if (handle) {
      if (handle.fxTimer) view.clearTimeout?.(handle.fxTimer);
      handle.fx?.remove?.();
      handle.card?.remove?.();
    }
    return null;
  }

  let state = handle;
  if (!state || !state.card?.isConnected) {
    state?.card?.remove?.();
    state?.fx?.remove?.();
    const card = makeNode(doc, 'section', 'stage-gift-spotlight');
    card.setAttribute?.('aria-live', 'polite');
    card.setAttribute?.('aria-label', '直播间互动致谢看板');

    const sheen = makeNode(doc, 'i', 'stage-gift-sheen');
    sheen.setAttribute?.('aria-hidden', 'true');

    const emblem = makeNode(doc, 'div', 'stage-gift-emblem');
    emblem.setAttribute?.('aria-hidden', 'true');
    emblem.append(
      makeSvgIcon(doc, HEART_PATH, 'stage-gift-heart-main'),
      makeSvgIcon(doc, HEART_PATH, 'stage-gift-heart-sub'),
    );

    const body = makeNode(doc, 'div', 'stage-gift-body');
    const topRow = makeNode(doc, 'div', 'stage-gift-top');
    const badgeEl = makeNode(doc, 'span', 'stage-gift-badge');
    const tagEl = makeNode(doc, 'span', 'stage-gift-love-tag');
    topRow.append(badgeEl, tagEl);

    const mainRow = makeNode(doc, 'p', 'stage-gift-main');
    const senderEl = makeNode(doc, 'strong', 'stage-gift-sender');
    const verbEl = makeNode(doc, 'span', 'stage-gift-verb', ' 送出 ');
    const giftEl = makeNode(doc, 'b', 'stage-gift-item');
    const countEl = makeNode(doc, 'em', 'stage-gift-count');
    mainRow.append(senderEl, verbEl, giftEl, countEl);

    const subEl = makeNode(doc, 'p', 'stage-gift-sub');
    body.append(topRow, mainRow, subEl);
    card.append(sheen, emblem, body);
    container.append(card);

    state = {
      card,
      badgeEl,
      tagEl,
      senderEl,
      verbEl,
      giftEl,
      countEl,
      subEl,
      lastSerial: null,
      lastCombo: null,
      fx: null,
      fxTimer: null,
    };
  }

  const isFollow = spot.kind === 'follow' || spot.tier === 'follow';
  const isLike = !isFollow && (spot.kind === 'like' || spot.tier === 'like' || spot.tier === 'like-super');
  const resolvedKind = isFollow ? 'follow' : isLike ? 'like' : 'gift';
  const tier = GIFT_SPOTLIGHT_TIERS.includes(spot.tier) ? spot.tier : (isFollow ? 'follow' : isLike ? 'like' : 'small');
  const safeCount = Math.max(1, Math.min(9999, Math.floor(Number(spot.count) || 1)));
  const copy = spotlightCopy({kind: resolvedKind, tier, rank: spot.rank, minor: /零花钱/u.test(spot.tagline || ''), count: safeCount});
  state.card.dataset.kind = resolvedKind;
  state.card.dataset.tier = tier;
  state.card.dataset.rank = String(spot.rank || 0);
  state.badgeEl.textContent = cleanText(spot.badge || copy.badge, 14);
  state.tagEl.textContent = cleanText(spot.tagline || copy.tagline, 18);
  state.senderEl.textContent = `@${isUnsafeName(spot.name) ? '海友' : (cleanText(spot.name, 12) || '海友')}`;
  state.verbEl.textContent = isFollow ? ' 点亮关注 · 加入 ' : isLike ? ' 连续点亮 ' : ' 送出 ';
  state.giftEl.textContent = cleanGift(spot.gift) || (isFollow ? '深海鱼籍' : isLike ? '小心心赞' : '礼物');
  state.countEl.hidden = isFollow;
  state.countEl.textContent = isFollow ? '' : `×${safeCount}`;
  state.subEl.textContent = cleanText(spot.subline || copy.subline, 28);

  if (spot.serial !== state.lastSerial || spot.comboSeq !== state.lastCombo) {
    state.lastSerial = spot.serial;
    state.lastCombo = spot.comboSeq;
    state.card.classList?.remove?.('is-pop');
    void state.card.offsetWidth;
    state.card.classList?.add?.('is-pop');
    if (state.fxTimer) view.clearTimeout?.(state.fxTimer);
    const burst = spawnLoveBurst(doc, container, {...spot, kind: resolvedKind, tier});
    state.fx = burst.fx;
    state.fxTimer = burst.timer;
  }

  return state;
}

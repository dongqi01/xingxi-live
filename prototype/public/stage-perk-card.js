// V52 右上黄金位常驻轮播卡（对标学习补齐）：在 V35 竖屏原本无礼期闲置的工资榜槽位（top:18.6%; right:4.5cqi; width:25.5cqi），
// 轮播展示真实生效的「1钻点节目 + 心愿池进度」与无门槛「海友捧场 · 互动榜」，有礼物时再加入「工资榜 · 本场」轮换；
// 同一时刻右上槽位最多只出一张卡，不挡脸、不挤字幕，零礼物冷启动期也能让进房观众一眼看懂 1 钻能干嘛、发言也能上墙。
import {boardName} from './wage-board.js';
import {isUnsafeName} from './speakable-name.js';
import {GIFT_DRAW_TIERS} from './blind-box.js';

// 2026-11-18 播主：「新增一个开盲盒礼物次数的介绍，不然观众不知道送多少礼物能抽多少次盲盒」. The 'box' card joins the
// rotation and lists the real thank-you table (GIFT_DRAW_TIERS in public/blind-box.js; one gift's diamonds = unit × count),
// cheapest first, so the screen always matches what blindBox.gift() banks.
export const BOX_CARD_ROWS = Object.freeze([...GIFT_DRAW_TIERS].sort((a, b) => a[0] - b[0]).map(([min, n]) => Object.freeze([`${min}钻`, `加开${n}次`])));

export const PERK_ROTATION_MS = 12000;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f]/g;
const CONTACT = /https?:|www\.|[a-z0-9-]+\.(?:com|cn|net|org|top|cc|xyz|io|me|tv|vip|site|link)\b|(?:^|\D)1[3-9]\d{9}(?:\D|$)|\d{7,}|微信|薇信|威信|vx|v信|wx\b|加我|扣扣|(?:^|[^a-z])qq(?:$|[^a-z])/iu;
const LOCAL_VIEWER = /^(?:local:|director$|demo$)/iu;
const SELF_NAME = /^(?:我|本地海友|观众|海友|导演|大家|阿鲸)$/u;

function cleanLine(value, max = 32) {
  if (typeof value !== 'string') return '';
  const plain = value.normalize('NFC').replace(CONTROL, ' ').replace(/[<>]/g, '').replace(/\s+/gu, ' ').trim();
  if (!plain || CONTACT.test(plain.normalize('NFKC')) || isUnsafeName(plain)) return '';
  const chars = Array.from(plain);
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : plain;
}

/**
 * Tracks non-monetary viewer interactions (comments, votes, song/dance/game requests)
 * for the session's "海友捧场 · 本场" recognition card. Minors and local/demo inputs are skipped.
 */
export function createEngagementBoard({size = 3, maxViewers = 4000} = {}) {
  const entries = new Map();
  let order = 0;
  function record({viewerKey = '', user = '', origin = 'douyin', weight = 1, skip = null} = {}) {
    if (origin === 'demo' || LOCAL_VIEWER.test(String(viewerKey || ''))) return false;
    const rawUser = String(user ?? '').trim();
    if (!rawUser || SELF_NAME.test(rawUser) || skip?.(rawUser)) return false;
    const clean = boardName(rawUser);
    if (!clean || SELF_NAME.test(clean)) return false;
    const key = (typeof viewerKey === 'string' && viewerKey.trim() && !LOCAL_VIEWER.test(viewerKey.trim()))
      ? viewerKey.trim().slice(0, 80)
      : `name:${clean}`;
    const step = Number.isSafeInteger(weight) && weight > 0 ? Math.min(5, weight) : 1;
    const prev = entries.get(key);
    if (prev) {
      prev.name = clean;
      prev.raw = rawUser;
      prev.count = Math.min(9999, prev.count + step);
    } else {
      if (entries.size >= maxViewers) entries.delete(entries.keys().next().value);
      entries.set(key, {name: clean, raw: rawUser, count: step, order: ++order});
    }
    return true;
  }
  function snapshot({skip = null} = {}) {
    return [...entries.values()]
      .filter(item => item.count > 0 && !skip?.(item.raw))
      .sort((a, b) => b.count - a.count || a.order - b.order)
      .slice(0, size)
      .map(({name, count}) => ({name, count}));
  }
  function clear() {
    entries.clear();
    order = 0;
  }
  return {record, snapshot, clear};
}

/** Picks which card owns the upper-right wall slot on this tick: 'menu' | 'wage' | 'active' | 'box'. */
export function selectPerkSlot({nowMs = Date.now(), hasGiftNext = false, hasWage = false, hasActive = false, recentGift = false, rotationMs = PERK_ROTATION_MS} = {}) {
  if (hasGiftNext) return 'menu';
  if (hasWage && recentGift) return 'wage';
  const slots = ['menu'];
  if (hasWage) slots.push('wage');
  if (hasActive) slots.push('active');
  slots.push('box');
  const period = Math.max(2000, Number(rotationMs) || PERK_ROTATION_MS);
  const index = Math.floor(Math.max(0, Number(nowMs) || 0) / period) % slots.length;
  return slots[index];
}

/** Sanitizes the frame's `perkCard` payload; idempotent and safe for untrusted frames. */
export function sanitizePerkCard(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  if (input.kind === 'menu') {
    const poolTarget = Number.isFinite(input.poolTarget) ? Math.max(1, Math.min(999, Math.floor(input.poolTarget))) : 10;
    const poolCurrent = Number.isFinite(input.poolCurrent) ? Math.max(0, Math.min(poolTarget, Math.floor(input.poolCurrent))) : 0;
    const stageClips = input.stageClips !== false;
    const next = cleanLine(input.next, 32);
    return {kind: 'menu', poolCurrent, poolTarget, stageClips, ...(next ? {next} : {})};
  }
  if (input.kind === 'active') {
    const rows = (Array.isArray(input.rows) ? input.rows : [])
      .slice(0, 6)
      .map(row => {
        if (!row || typeof row !== 'object') return null;
        const name = boardName(row.name);
        const count = Number.isFinite(row.count) ? Math.floor(Math.max(0, Math.min(9999, row.count))) : 0;
        return name && count > 0 ? {name, count} : null;
      })
      .filter(Boolean)
      .slice(0, 3);
    return rows.length ? {kind: 'active', rows} : null;
  }
  if (input.kind === 'box') return {kind: 'box'};
  return null;
}

/** Builds the `perkCard` frame field (returns null during the 'wage' slot so `.stage-wageboard` shows instead). */
export function buildPerkCardFrame({nowMs = Date.now(), wishPool = null, giftShowNext = '', wageRows = [], activeRows = [], recentGift = false, stageClips = true, rotationMs = PERK_ROTATION_MS} = {}) {
  const next = cleanLine(giftShowNext, 32);
  const slot = selectPerkSlot({
    nowMs,
    hasGiftNext: Boolean(next),
    hasWage: Array.isArray(wageRows) && wageRows.length > 0,
    hasActive: Array.isArray(activeRows) && activeRows.length > 0,
    recentGift: Boolean(recentGift),
    rotationMs,
  });
  if (slot === 'wage') return null;
  if (slot === 'active') return sanitizePerkCard({kind: 'active', rows: activeRows});
  if (slot === 'box') return {kind: 'box'};
  const poolTarget = Number.isFinite(wishPool?.target) && wishPool.target > 0 ? Math.floor(wishPool.target) : 10;
  const poolCurrent = Number.isFinite(wishPool?.current) && wishPool.current >= 0 ? Math.min(poolTarget, Math.floor(wishPool.current)) : 0;
  return sanitizePerkCard({kind: 'menu', poolCurrent, poolTarget, stageClips: stageClips !== false, next});
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Renders or updates `<section class="stage-perkcard">` on the broadcast/preview stage. */
export function renderPerkCard(container, perkCard, card = null) {
  if (!container) return null;
  const data = sanitizePerkCard(perkCard);
  if (!data) {
    card?.remove();
    return null;
  }
  const doc = container.ownerDocument || document;
  if (!card || !card.isConnected) {
    card = el(doc, 'section', 'stage-perkcard');
    card.setAttribute('aria-live', 'polite');
    card.append(el(doc, 'p', 'stage-perkcard-title'), el(doc, 'ol', 'stage-perkcard-list'), el(doc, 'p', 'stage-perkcard-foot'));
    container.append(card);
  }
  const key = JSON.stringify(data);
  if (card.dataset.key === key) return card;
  card.dataset.key = key;
  card.dataset.kind = data.kind;
  const [titleEl, listEl, footEl] = card.children;
  if (data.kind === 'menu') {
    titleEl.textContent = '点节目 · 1钻起';
    const menuRows = [
      ['小心心 1钻', data.stageClips ? '演小才艺' : '比心短舞'],
      ['大啤酒 2钻', '短腿/肥鱼舞'],
      ['棒棒糖 9钻', '弹钢琴曲'],
      ['天鹅 50钻+', '汐姐登台'],
    ];
    listEl.replaceChildren(...menuRows.map(([left, right]) => {
      const li = el(doc, 'li');
      li.append(el(doc, 'span', 'stage-perkcard-name', left), el(doc, 'b', '', right));
      return li;
    }));
    const remain = Math.max(0, data.poolTarget - data.poolCurrent);
    const footText = data.next || (data.poolCurrent > 0 && remain > 0 ? `还差 ${remain} 钻解锁全房加跳` : `心愿池 ${data.poolCurrent}/${data.poolTarget} · 满池加跳热舞`);
    footEl.textContent = footText;
    footEl.hidden = !footText;
  } else if (data.kind === 'box') {
    titleEl.textContent = '盲盒谢礼 · 送礼加开';
    listEl.replaceChildren(...BOX_CARD_ROWS.map(([left, right]) => {
      const li = el(doc, 'li');
      li.append(el(doc, 'span', 'stage-perkcard-name', left), el(doc, 'b', '', right));
      return li;
    }));
    footEl.textContent = '发「开盲盒」每人每场可开1次';
    footEl.hidden = false;
  } else {
    titleEl.textContent = '海友捧场 · 本场';
    listEl.replaceChildren(...data.rows.map(row => {
      const li = el(doc, 'li');
      li.append(el(doc, 'span', 'stage-perkcard-name', row.name), el(doc, 'b', '', `${row.count}次`));
      return li;
    }));
    footEl.textContent = '弹幕 · 点歌 · 投票上榜';
    footEl.hidden = false;
  }
  return card;
}

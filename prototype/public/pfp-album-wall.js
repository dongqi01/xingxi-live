// 深海个人盲盒图鉴墙（2026-11-21 播主：「我的图鉴需要像深海星光墙一样展示对应观众自己的盲盒图鉴」）。
// 9:16 竖屏舞台，严格收进 9:20 手机安全区（左右各留 11.8%，底部 68.5% 以上高于抖音 70% 评论区顶线）。
// 严守两条红线：
//   1. 盲盒神秘感（public/blind-box-privacy.js）：只展示该观众自己已点亮的款式与数量，绝不出现图鉴总数、分母、百分比、未解锁剪影或「还差几款」。
//   2. 平台合规与隐私：绝不出现钻石、礼物价格或诱导打赏字样；帧里不含 viewerKey，款式信息由服务端按固定 PFP_COLLECTION 白名单重查。
import {isUnsafeName} from './speakable-name.js';
import {safeAvatarUrl} from './star-wall.js';
import {PFP_COLLECTION} from './pfp-collection.js';
import {TIER_TITLE, TIER_EN} from './blind-box-forms.js';

export const ALBUM_WALL_TITLE = '深海盲盒图鉴';
export const ALBUM_WALL_FOOTER = '✦ 发「我的图鉴」点亮专属展柜 · 发「开盲盒」邂逅新造型 ✦';
export const ALBUM_WALL_SHOW_MS = 9500;
export const ALBUM_WALL_MAX_CARDS = 12;

const TIER_RANK = Object.freeze({common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4});
const PFP_REF = /^([a-z]\d{1,3})-([1-9])$/u;
const KIND_BY_ID = new Map(
  PFP_COLLECTION
    .filter(k => k && Object.hasOwn(TIER_RANK, k.tier) && Array.isArray(k.takes) && k.takes.length > 0)
    .map(k => [k.id, k]),
);

const cleanName = value => String(value ?? '').normalize('NFKC').replace(/[\u0000-\u001f<>]/gu, '').trim().slice(0, 10);
const kindTitle = kind => (kind.country && !['通用', '潮流'].includes(kind.country) ? `${kind.country}·` : '') + kind.name;

function resolvePfpRef(rawRef) {
  const m = PFP_REF.exec(String(rawRef ?? '').trim());
  if (!m) return null;
  const kind = KIND_BY_ID.get(m[1]);
  if (!kind) return null;
  const requestedTake = Number(m[2]);
  const take = kind.takes.includes(requestedTake) ? requestedTake : kind.takes[0];
  return {
    id: kind.id,
    pfp: `${kind.id}-${take}`,
    tier: kind.tier,
    tierCode: TIER_EN[kind.tier] || 'N',
    tierTitle: TIER_TITLE[kind.tier] || '普通',
    rank: TIER_RANK[kind.tier] ?? 0,
    name: kind.name,
    title: kindTitle(kind),
  };
}

/**
 * Builds a stage-safe personal blind-box showcase model for one viewer.
 * items: array of pfp refs ('l17-1') or objects ({pfp} / {id, take}).
 */
export function buildAlbumWall({name = '', avatar = null, items = [], count = 0, serial = 0} = {}) {
  const cleaned = cleanName(name);
  const safeName = cleaned && !isUnsafeName(cleaned) ? cleaned : '这位海友';
  const seenKinds = new Set();
  const resolved = [];
  for (const raw of Array.isArray(items) ? items : []) {
    const refStr = typeof raw === 'string'
      ? raw
      : (typeof raw?.pfp === 'string' ? raw.pfp : (raw?.id ? `${raw.id}-${raw.take || 1}` : ''));
    const entry = resolvePfpRef(refStr);
    if (!entry || seenKinds.has(entry.id)) continue;
    seenKinds.add(entry.id);
    resolved.push(entry);
  }
  if (!resolved.length) return null;
  // Sort rarest first (SSSR -> SSR -> SR -> R -> N), preserving recent-unlock order (reverse) within the same tier.
  const indexed = resolved.map((it, idx) => ({...it, idx}));
  indexed.sort((a, b) => (b.rank - a.rank) || (b.idx - a.idx));
  const cards = indexed.slice(0, ALBUM_WALL_MAX_CARDS).map(({id, pfp, tier, tierCode, tierTitle, name: itemName, title}, i) => ({
    id, pfp, tier, tierCode, tierTitle, name: itemName, title,
    ...(i === 0 ? {crown: true} : {}),
  }));
  const ownedCount = Math.max(resolved.length, Number.isSafeInteger(count) && count > 0 ? Math.min(999, count) : resolved.length);
  const safeAvatar = safeAvatarUrl(avatar);
  return {
    serial: Number.isSafeInteger(serial) && serial >= 0 && serial <= 1e9 ? serial : 0,
    name: safeName,
    count: ownedCount,
    ...(safeAvatar ? {avatar: safeAvatar} : {}),
    items: cards,
  };
}

/** Server & hub sanitizer: re-validates every pfp against PFP_COLLECTION and strips any untrusted fields. */
export function sanitizeAlbumWall(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.items)) return null;
  const name = cleanName(input.name);
  if (!name || isUnsafeName(name)) return null;
  const seenKinds = new Set();
  const items = [];
  for (const raw of input.items.slice(0, ALBUM_WALL_MAX_CARDS)) {
    const entry = resolvePfpRef(typeof raw === 'object' && raw ? raw.pfp : '');
    if (!entry || seenKinds.has(entry.id)) continue;
    seenKinds.add(entry.id);
    items.push({
      id: entry.id,
      pfp: entry.pfp,
      tier: entry.tier,
      tierCode: entry.tierCode,
      tierTitle: entry.tierTitle,
      name: entry.name,
      title: entry.title,
      ...(items.length === 0 ? {crown: true} : {}),
    });
  }
  if (!items.length) return null;
  const rawCount = Number.isSafeInteger(input.count) && input.count >= items.length && input.count <= 999 ? input.count : items.length;
  const safeAvatar = safeAvatarUrl(input.avatar);
  const serial = Number.isSafeInteger(input.serial) && input.serial >= 0 && input.serial <= 1e9 ? input.serial : 0;
  return {
    serial,
    name,
    count: rawCount,
    ...(safeAvatar ? {avatar: safeAvatar} : {}),
    items,
  };
}

export function createAlbumWallDirector({now = () => Date.now(), isMinor = () => false, showMs = ALBUM_WALL_SHOW_MS} = {}) {
  let serial = 0, active = null;
  return {
    show({name = '', avatar = null, items = [], count = 0, durationMs = showMs} = {}) {
      if (isMinor(name)) return null;
      const nextSerial = ++serial;
      const model = buildAlbumWall({name, avatar, items, count, serial: nextSerial});
      if (!model) return null;
      active = {serial: nextSerial, until: now() + durationMs, model};
      return {
        model,
        refreshShow: () => { if (active && active.serial === nextSerial) active.until = now() + durationMs; },
      };
    },
    frame() {
      if (!active) return null;
      if (now() >= active.until) { active = null; return null; }
      return active.model;
    },
    hide() { active = null; },
  };
}

const WHALE_EMBLEM = '<svg class="paw-emblem" viewBox="0 0 64 64" aria-hidden="true">'
  + '<circle cx="32" cy="32" r="24" fill="currentColor" opacity=".16"/>'
  + '<path d="M13 35c1-11 10-18 22-17 9 1 15 6 17 13 3-1 6-4 7-7 1 5-1 10-5 12 2 2 4 4 4 7-3 0-6-2-8-4-4 5-11 7-20 7-10 0-17-4-17-11z" fill="#8be6ff"/>'
  + '<circle cx="25" cy="31" r="2.6" fill="#0b2847"/><circle cx="24.2" cy="30.1" r="1" fill="#fff"/></svg>';

const CROWN_SVG = '<svg class="paw-crown-svg" viewBox="0 0 96 36" aria-hidden="true">'
  + '<path d="M12 30 L19 12 L34 22 L48 6 L62 22 L77 12 L84 30 Z" fill="#ffd666" stroke="#fff8d6" stroke-width="1.8" stroke-linejoin="round"/>'
  + '<circle cx="48" cy="6" r="3.2" fill="#fffbe6"/><circle cx="19" cy="12" r="2.2" fill="#9cf3ff"/><circle cx="77" cy="12" r="2.2" fill="#9cf3ff"/></svg>';

function layoutClass(n) {
  if (n <= 1) return 'paw-grid-1';
  if (n === 2) return 'paw-grid-2';
  if (n <= 4) return 'paw-grid-4';
  if (n <= 6) return 'paw-grid-6';
  if (n <= 9) return 'paw-grid-9';
  return 'paw-grid-12';
}

/** Renders the viewer's personal blind-box showcase wall onto the stage; model null removes it cleanly. */
export function renderAlbumWall(container, model, handle = null) {
  if (!container) return handle;
  if (!model) {
    if (handle?.root) {
      handle.root.classList.add('paw-leave');
      const old = handle.root;
      setTimeout(() => old.remove(), 520);
    }
    return null;
  }
  if (handle?.serial === model.serial && handle.root?.isConnected) return handle;
  handle?.root?.remove();

  const doc = container.ownerDocument;
  const el = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  const root = el('div', 'paw-root');
  root.setAttribute('aria-hidden', 'true');

  let seed = ((model.serial || 1) * 2654435761 + 54321) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const backdrop = el('div', 'paw-backdrop');
  const particles = el('div', 'paw-particles');
  for (let i = 0; i < 16; i++) {
    const dot = el('i', `paw-dot${i % 3 === 0 ? ' paw-gold' : ''}`);
    dot.style.setProperty('--x', `${13 + rnd() * 74}%`);
    dot.style.setProperty('--s', `${0.75 + rnd() * 1.35}cqw`);
    dot.style.setProperty('--d', `${6.5 + rnd() * 5.5}s`);
    dot.style.setProperty('--delay', `${-rnd() * 10}s`);
    particles.append(dot);
  }
  root.append(backdrop, particles);

  const topItem = model.items[0];
  const head = el('div', 'paw-head');
  const crest = el('div', 'paw-crest');
  crest.append(el('i', 'paw-crest-line'), el('span', 'paw-crest-tag', '✦ DEEP SEA BLINDBOX HALL ✦'), el('i', 'paw-crest-line'));

  const ownerRow = el('div', 'paw-owner');
  const avatarUrl = safeAvatarUrl(model.avatar) || (topItem?.pfp ? `/blindbox/pfp/${topItem.pfp}.webp` : null);
  if (avatarUrl) {
    const avWrap = el('span', 'paw-owner-av');
    const avImg = el('img');
    avImg.alt = ''; avImg.decoding = 'async'; avImg.referrerPolicy = 'no-referrer';
    avImg.onerror = () => avWrap.remove();
    avImg.src = avatarUrl;
    avWrap.append(avImg);
    ownerRow.append(avWrap);
  }
  ownerRow.append(el('div', 'paw-title', `${model.name}的深海图鉴`));

  const sub = el('div', 'paw-sub');
  const subText = topItem
    ? `已点亮 ${model.count} 款专属造型 · 镇馆珍藏 ${topItem.tierCode} ${topItem.title}`
    : `已点亮 ${model.count} 款专属造型`;
  sub.append(el('span', 'paw-sub-gem', '❖'), el('span', '', subText), el('span', 'paw-sub-gem', '❖'));
  head.append(crest, ownerRow, sub);

  const hall = el('div', `paw-hall ${layoutClass(model.items.length)}`);
  model.items.forEach((it, idx) => {
    const card = el('div', `paw-card paw-tier-${it.tier}${it.crown ? ' paw-flagship' : ''}`);
    card.style.setProperty('--delay', `${(idx * 0.045).toFixed(3)}s`);

    const art = el('div', 'paw-art');
    const img = el('img');
    img.alt = ''; img.decoding = 'async';
    img.onerror = () => { img.remove(); art.insertAdjacentHTML('afterbegin', WHALE_EMBLEM); };
    img.src = `/blindbox/pfp/${it.pfp}.webp`;
    art.append(img, el('div', 'paw-glass'));
    if (it.tier === 'legendary' || it.tier === 'epic' || it.crown) art.append(el('div', 'paw-shine'));

    const badge = el('span', 'paw-badge', it.tierCode);
    art.append(badge);
    if (it.crown) {
      const crown = el('div', 'paw-crown');
      crown.insertAdjacentHTML('beforeend', CROWN_SVG);
      card.append(crown);
    }

    const label = el('div', 'paw-name', model.items.length <= 4 ? it.title : it.name);
    card.append(art, label);
    if (model.items.length <= 2) {
      card.append(el('div', 'paw-tier-sub', `${it.tierCode} · ${it.tierTitle}珍藏`));
    }
    hall.append(card);
  });

  const extraCount = Math.max(0, model.count - model.items.length);
  const foot = el('div', 'paw-foot');
  const footText = extraCount > 0
    ? `✦ 另有 ${extraCount} 款专属造型已入册 · 发「我的图鉴」点亮你的展柜 ✦`
    : ALBUM_WALL_FOOTER;
  foot.append(el('span', 'paw-foot-pill', footText));

  root.append(head, hall, foot);
  container.append(root);
  return {root, serial: model.serial};
}

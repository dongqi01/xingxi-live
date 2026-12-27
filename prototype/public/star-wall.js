// 深海星光墙（2026-11-20 播主：「把所有直播间送过礼物的粉丝做成合集头像展示在海洋馆，礼物送得越多就越亮、越靠近中间，
// 让观众觉得有面子、有牌面」）。
// 圣殿星盘版 V2：9:20 手机安全区竖屏星盘构图，正中镇海星主王冠徽章，往外三圈错位星轨（零遮挡），五档深海宝石光效。
// 红线（抖音 2026 公告点名「卡通形象诱导打赏」）：画面不出现钻石数、名次数字、「再送几个就能进中心」，台词只感谢。
// 帧里只有昵称、圈、档、头像地址与盲盒编号，没有观众编号；服务端 lib/live-hub.mjs 用 sanitizeStarWall 逐项重查。
import {isUnsafeName} from './speakable-name.js';

export const STAR_WALL_TITLE = '深海星光墙';
export const STAR_WALL_FOOTER = '发「星光墙」或「我在哪」· 点亮你的专属星位';
// 累计送礼（钻）→ 光的档：微光、萤光、星光、月光、鲸光。
export const GLOW_STEPS = Object.freeze([1, 10, 50, 200, 520]);
export const GLOW_NAMES = Object.freeze(['微光', '萤光', '星光', '月光', '鲸光']);
// 每一圈放几颗：正中 1，往外 6、10、16，最多 33 颗。
export const RING_SIZES = Object.freeze([1, 6, 10, 16]);
export const STAR_WALL_MAX = RING_SIZES.reduce((a, b) => a + b, 0);
export const RING_NAMES = Object.freeze(['正中心', '最里圈', '第二圈', '最外圈']);
export const STAR_WALL_TOUR_EVERY_MS = 15 * 60 * 1000;
export const STAR_WALL_TOUR_SHOW_MS = 10000;
export const STAR_WALL_FOCUS_SHOW_MS = 8000;
export const STAR_WALL_ARRIVE_SHOW_MS = 6000;
export const STAR_WALL_FOCUS_VIEWER_CD_MS = 120000;
export const STAR_WALL_FOCUS_ROOM_CD_MS = 20000;
const MODES = new Set(['tour', 'focus', 'arrive']);

// Fallback unit diamond table when a collector packet omits DiamondCount (or sends 0) on a named gift.
export const KNOWN_GIFT_DIAMONDS = Object.freeze({
  小心心: 1, 玫瑰: 1, 人气票: 1, 粉丝团灯牌: 1, 入团卡: 1, 点赞: 1,
  大啤酒: 2, 棒棒糖: 9, 鲜花: 10, 加油鸭: 15, 天鹅之梦: 50, 爱你哟: 52,
  亲吻: 99, 墨镜: 99, 步步生莲: 99, 比心兔兔: 299, 真爱玫瑰: 366,
  热气球: 520, 神秘空投: 520, 跑车: 1200, 火箭: 10001, 嘉年华: 30000,
});
export function resolveGiftDiamonds(giftName, rawDiamonds) {
  if (Number.isSafeInteger(rawDiamonds) && rawDiamonds > 0) return rawDiamonds;
  const key = String(giftName ?? '').normalize('NFKC').trim();
  return KNOWN_GIFT_DIAMONDS[key] ?? 1;
}

// A viewer's Douyin avatar address (https on Douyin image CDN) or local gitignored screenshot crop (/viewer-avatars/<hex>.webp).
const AVATAR_HOSTS = /(?:^|\.)(?:douyinpic\.com|byteimg\.com|douyincdn\.com|pstatp\.com|amemv\.com)$/u;
const LOCAL_AVATAR = /^\/viewer-avatars\/[a-f0-9]{16,64}\.(?:webp|png|jpg)$/u;
export function safeAvatarUrl(value) {
  if (typeof value !== 'string' || value.length > 600) return null;
  if (LOCAL_AVATAR.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && AVATAR_HOSTS.test(url.hostname) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export const glowOf = points => { let g = -1; for (const [i, step] of GLOW_STEPS.entries()) if (points >= step) g = i; return g; };
const cleanName = value => String(value ?? '').normalize('NFKC').replace(/[\u0000-\u001f<>]/gu, '').trim().slice(0, 8);
const PFP = /^[a-z0-9][a-z0-9-]{0,39}$/u;

/**
 * entries: [{key, name, points, avatar?, pfp?}] (points = cumulative diamonds; key stays on the director page).
 * avatar: the viewer's own Douyin avatar (shown first); pfp: their blind-box picture (the fallback).
 * stream: keys that gave tonight (they sparkle). focus / arrive: one key to single out.
 * → {model, places: Map(key → {ring, glow})}; model is what the frame carries.
 */
export function buildStarWall(entries = [], {stream = new Set(), focus = null, arrive = null, mode = 'tour', serial = 0} = {}) {
  const rows = entries.filter(e => e && e.key && Number(e.points) > 0 && cleanName(e.name) && !isUnsafeName(e.name))
    .sort((a, b) => b.points - a.points || String(a.name).localeCompare(String(b.name), 'zh'))
    .slice(0, STAR_WALL_MAX);
  const places = new Map(), items = [];
  let index = 0;
  for (const [ring, size] of RING_SIZES.entries()) {
    const inRing = rows.slice(index, index + size);
    inRing.forEach((row, slot) => {
      const glow = Math.max(0, glowOf(row.points));
      places.set(row.key, {ring, glow});
      const avatar = safeAvatarUrl(row.avatar);
      items.push({
        name: cleanName(row.name), ring, slot, of: inRing.length, glow,
        ...(avatar ? {avatar} : {}),
        ...(PFP.test(row.pfp || '') ? {pfp: row.pfp} : {}),
        ...(stream.has(row.key) ? {fresh: true} : {}),
        ...(row.key === focus ? {focus: true} : {}),
        ...(row.key === arrive ? {arrive: true} : {}),
      });
    });
    index += size;
  }
  return {model: {serial, mode: MODES.has(mode) ? mode : 'tour', items}, places};
}

/** The frame field, re-checked on the server: names, rings, glows, picture ids and safe avatar addresses only. */
export function sanitizeStarWall(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.items)) return null;
  const int = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
  const items = input.items.slice(0, STAR_WALL_MAX).map(it => {
    if (!it || typeof it !== 'object') return null;
    const name = cleanName(it.name);
    if (!name || isUnsafeName(name) || !int(it.ring, 0, RING_SIZES.length - 1) || !int(it.glow, 0, GLOW_STEPS.length - 1)) return null;
    const of = int(it.of, 1, RING_SIZES[it.ring]) ? it.of : 1, slot = int(it.slot, 0, of - 1) ? it.slot : 0;
    const avatar = safeAvatarUrl(it.avatar);
    return {
      name, ring: it.ring, slot, of, glow: it.glow,
      ...(avatar ? {avatar} : {}),
      ...(typeof it.pfp === 'string' && PFP.test(it.pfp) ? {pfp: it.pfp} : {}),
      ...(it.fresh === true ? {fresh: true} : {}),
      ...(it.focus === true ? {focus: true} : {}),
      ...(it.arrive === true ? {arrive: true} : {}),
    };
  }).filter(Boolean);
  if (!items.length) return null;
  return {serial: int(input.serial, 0, 1e9) ? input.serial : 0, mode: MODES.has(input.mode) ? input.mode : 'tour', items};
}

// Portrait astrolabe geometry inside .sw-sea (x: 11.2%..88.8% of stage, y: 18%..66.8% of stage).
// Ring 1 avoids -90deg/+90deg so the center's crown and royal nameplate never collide with inner bubbles.
const RX = [0, 0.228, 0.352, 0.456];
const RY = [0, 0.232, 0.352, 0.448];
const START = [0, -60, -72, -78.75];
export function bubblePosition({ring, slot, of}) {
  if (ring === 0) return {x: 50, y: 49};
  const n = Math.max(1, of);
  const startDeg = ring === 1 && n === 2 ? 0 : START[ring];
  const angle = (startDeg + (360 / n) * slot) * Math.PI / 180;
  return {
    x: Math.round((50 + Math.cos(angle) * RX[ring] * 100) * 10) / 10,
    y: Math.round((49 + Math.sin(angle) * RY[ring] * 100) * 10) / 10,
  };
}

// Bubble diameters in cqw by ring & glow so all 33 seats stay crisp with clear breathing room between rings.
function bubbleSize(it) {
  if (it.ring === 0) return 15.0;
  const ringBase = [15.0, 8.6, 7.0, 5.8][it.ring] ?? 7;
  const glowBoost = [0, 0.25, 0.5, 0.75, 1.0][it.glow] ?? 0;
  return Math.round((ringBase + glowBoost) * 10) / 10;
}

// Adorable bioluminescent baby-whale & star-pearl emblem when neither Douyin avatar nor blind-box PFP is available yet.
const WHALE_EMBLEM = '<svg class="sw-emblem" viewBox="0 0 64 64" aria-hidden="true">'
  + '<defs><linearGradient id="swWhaleG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e8fbff"/><stop offset="55%" stop-color="#8be6ff"/><stop offset="100%" stop-color="#4bb8f5"/></linearGradient></defs>'
  + '<circle cx="32" cy="32" r="24" fill="currentColor" opacity=".14"/>'
  + '<path d="M13 35c1-11 10-18 22-17 9 1 15 6 17 13 3-1 6-4 7-7 1 5-1 10-5 12 2 2 4 4 4 7-3 0-6-2-8-4-4 5-11 7-20 7-10 0-17-4-17-11z" fill="url(#swWhaleG)"/>'
  + '<path d="M17 38c5 3 13 4 21 2-3 4-9 6-15 5-4-1-6-3-6-7z" fill="#fff" opacity=".65"/>'
  + '<circle cx="25" cy="31" r="2.6" fill="#0b2847"/><circle cx="24.2" cy="30.1" r="1" fill="#fff"/>'
  + '<circle cx="20" cy="35" r="2" fill="#ff9ec7" opacity=".65"/>'
  + '<path d="M31 13c0-3 2-5 4-6-1 2-1 4 0 6 1-2 3-3 5-3-2 1-3 3-3 5" stroke="#dff8ff" stroke-width="1.8" stroke-linecap="round" fill="none" opacity=".9"/>'
  + '<circle cx="48" cy="18" r="1.6" fill="#fff6c4"/></svg>';

const CROWN_SVG = '<svg class="sw-crown-svg" viewBox="0 0 120 44" aria-hidden="true">'
  + '<defs><linearGradient id="swCrownGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff7cf"/><stop offset="45%" stop-color="#ffd666"/><stop offset="100%" stop-color="#f0982b"/></linearGradient></defs>'
  + '<path d="M16 36 L24 16 L43 27 L60 7 L77 27 L96 16 L104 36 Z" fill="url(#swCrownGold)" stroke="#fff8d6" stroke-width="1.6" stroke-linejoin="round"/>'
  + '<path d="M22 36 H98" stroke="#ffeaa0" stroke-width="2.6" stroke-linecap="round"/>'
  + '<circle cx="60" cy="7" r="3.6" fill="#fffbe6"/><circle cx="24" cy="15" r="2.6" fill="#9cf3ff"/><circle cx="96" cy="15" r="2.6" fill="#9cf3ff"/>'
  + '<circle cx="60" cy="24" r="3.2" fill="#7cf2ff"/></svg>';

const ASTROLABE_SVG = '<svg class="sw-astrolabe" viewBox="0 0 400 420" preserveAspectRatio="none" aria-hidden="true">'
  + '<g fill="none" stroke-linecap="round">'
  + '<ellipse cx="200" cy="205.8" rx="91.2" ry="97.4" stroke="rgba(165,235,255,.34)" stroke-width="1.2"/>'
  + '<ellipse cx="200" cy="205.8" rx="96.8" ry="103.4" stroke="rgba(255,222,138,.22)" stroke-width=".9" stroke-dasharray="3 6"/>'
  + '<ellipse cx="200" cy="205.8" rx="140.8" ry="147.8" stroke="rgba(140,222,255,.24)" stroke-width="1.1"/>'
  + '<ellipse cx="200" cy="205.8" rx="182.4" ry="188.2" stroke="rgba(130,210,255,.18)" stroke-width="1" stroke-dasharray="5 7"/>'
  + '<line x1="200" y1="8" x2="200" y2="404" stroke="rgba(160,230,255,.08)" stroke-width="1"/>'
  + '<line x1="16" y1="205.8" x2="384" y2="205.8" stroke="rgba(160,230,255,.08)" stroke-width="1"/>'
  + '</g></svg>';

/** Draws the wall on the stage; model null removes it. Returns the handle for the next call. */
export function renderStarWall(container, model, handle = null) {
  if (!container) return handle;
  if (!model) {
    if (handle?.root) {
      handle.root.classList.add('sw-leave');
      const old = handle.root;
      setTimeout(() => old.remove(), 650);
    }
    return null;
  }
  if (handle?.serial === model.serial && handle.root?.isConnected) return handle;
  handle?.root?.remove();
  const doc = container.ownerDocument;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const root = el('div', `sw-root sw-${model.mode}`);
  root.setAttribute('aria-hidden', 'true');

  // Fixed seed per showing: identical deterministic starlight every frame of one showing.
  let seed = (model.serial * 2654435761 + 12345) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const backdrop = el('div', 'sw-backdrop');
  const rays = el('div', 'sw-rays');
  for (let i = 0; i < 6; i++) {
    const ray = el('div', `sw-ray${i % 2 ? ' sw-ray-gold' : ''}`);
    ray.style.setProperty('--l', `${10 + i * 15 + rnd() * 5}%`);
    ray.style.setProperty('--w', `${7 + rnd() * 7}%`);
    ray.style.setProperty('--r', `${-16 + rnd() * 14}deg`);
    ray.style.setProperty('--d', `${5.5 + rnd() * 4}s`);
    rays.append(ray);
  }
  const particles = el('div', 'sw-particles');
  for (let i = 0; i < 30; i++) {
    const dot = el('i', `sw-dot${i % 3 === 0 ? ' sw-gold' : i % 5 === 0 ? ' sw-violet' : ''}`);
    dot.style.setProperty('--x', `${12 + rnd() * 76}%`);
    dot.style.setProperty('--s', `${0.7 + rnd() * 1.6}cqw`);
    dot.style.setProperty('--d', `${6.5 + rnd() * 6.5}s`);
    dot.style.setProperty('--delay', `${-rnd() * 12}s`);
    dot.style.setProperty('--drift', `${(rnd() - 0.5) * 12}cqw`);
    particles.append(dot);
  }
  root.append(backdrop, rays, particles);

  const head = el('div', 'sw-head');
  const crest = el('div', 'sw-crest');
  crest.append(el('i', 'sw-crest-line'), el('span', 'sw-crest-tag', '✦ OCEAN STARLIGHT HALL ✦'), el('i', 'sw-crest-line'));
  const titleWrap = el('div', 'sw-title-wrap');
  titleWrap.append(el('div', 'sw-title', STAR_WALL_TITLE));
  const sub = el('div', 'sw-sub');
  sub.append(el('span', 'sw-sub-gem', '❖'), el('span', '', '谢谢每一位照亮这片深海的海友'), el('span', 'sw-sub-gem', '❖'));
  head.append(crest, titleWrap, sub);

  const sea = el('div', 'sw-sea');
  sea.insertAdjacentHTML('beforeend', ASTROLABE_SVG);
  for (let ring = 1; ring < RING_SIZES.length; ring++) {
    const orbit = el('div', `sw-orbit sw-orbit-${ring}`);
    orbit.style.setProperty('--rx', `${RX[ring] * 100}%`);
    orbit.style.setProperty('--ry', `${RY[ring] * 100}%`);
    orbit.append(el('div', 'sw-comet'));
    sea.append(orbit);
  }

  for (const it of model.items) {
    const {x, y} = bubblePosition(it), size = bubbleSize(it);
    const bubble = el('div', `sw-bubble sw-glow-${it.glow} sw-ring-${it.ring}${it.fresh ? ' sw-fresh' : ''}${it.focus ? ' sw-focus' : ''}${it.arrive ? ' sw-arrive' : ''}`);
    bubble.style.setProperty('--x', `${x}%`);
    bubble.style.setProperty('--y', `${y}%`);
    bubble.style.setProperty('--size', String(size));
    bubble.style.setProperty('--delay', `${(it.ring * 0.14 + (it.slot % 6) * 0.06).toFixed(2)}s`);
    // Keep focus zoom comfortably inside the 9:20 phone safe area even for outer-ring seats.
    const shiftX = it.focus ? (x < 26 ? 6 : x > 74 ? -6 : 0) : 0;
    if (shiftX) bubble.style.setProperty('--fx', `${shiftX}cqw`);

    const frameWrap = el('div', 'sw-frame');
    const face = el('div', 'sw-face');
    const pictures = [safeAvatarUrl(it.avatar), PFP.test(it.pfp || '') ? `/blindbox/pfp/${it.pfp}.webp` : null].filter(Boolean);
    const showPicture = index => {
      if (index >= pictures.length) { face.insertAdjacentHTML('afterbegin', WHALE_EMBLEM); return; }
      const img = el('img');
      img.alt = ''; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
      img.onerror = () => { img.remove(); showPicture(index + 1); };
      img.src = pictures[index];
      face.prepend(img);
    };
    showPicture(0);
    face.append(el('div', 'sw-glass'));
    if (it.glow >= 3 || it.ring === 0 || it.focus) face.append(el('div', 'sw-shine'));
    if (it.glow >= 2 || it.ring === 0 || it.focus) frameWrap.append(el('div', 'sw-halo'));
    if (it.glow >= 2 && it.ring !== 0) frameWrap.append(el('i', 'sw-gem', it.glow >= 3 ? '♛' : '✦'));
    frameWrap.append(face);

    if (it.ring === 0) {
      const crown = el('div', 'sw-crown');
      crown.insertAdjacentHTML('beforeend', CROWN_SVG);
      frameWrap.append(el('div', 'sw-halo sw-halo-b'), el('div', 'sw-rays-c'), crown);
      for (const [i, delay] of ['0s', '1.1s', '2.2s'].entries()) {
        const wave = el('div', 'sw-wave');
        wave.style.setProperty('--w', delay);
        frameWrap.append(wave);
        if (i < 2) {
          const star = el('div', 'sw-orbiter');
          star.style.setProperty('--d', `${6.5 + i * 3}s`);
          star.style.animationDirection = i ? 'reverse' : 'normal';
          frameWrap.append(star);
        }
      }
    }

    if (it.fresh) frameWrap.append(el('i', 'sw-spark-badge', '✦'));

    if (it.arrive) {
      const burst = el('div', 'sw-burst');
      for (let i = 0; i < 12; i++) {
        const spark = el('i', '', i % 2 ? '✦' : '✧');
        const a = (i / 12) * Math.PI * 2;
        const dist = i % 2 ? 13.5 : 9.5;
        spark.style.setProperty('--dx', `${(Math.cos(a) * dist).toFixed(1)}cqw`);
        spark.style.setProperty('--dy', `${(Math.sin(a) * dist).toFixed(1)}cqw`);
        burst.append(spark);
      }
      frameWrap.append(burst);
    }

    const namePlate = el('div', 'sw-name', it.ring === 0 ? `♛ ${it.name}` : it.name);
    bubble.append(frameWrap, namePlate);
    if (it.focus) {
      bubble.append(el('div', 'sw-seat-tag', `${RING_NAMES[it.ring]} · ${GLOW_NAMES[it.glow]}`));
    }
    sea.append(bubble);
  }

  const foot = el('div', 'sw-foot');
  foot.append(el('span', 'sw-foot-pill', STAR_WALL_FOOTER));
  root.append(head, sea, foot);
  container.append(root);
  return {root, serial: model.serial};
}

// What she says. Thanks only: no amounts, no numeric ranks, no "send X more".
export function starWallTourLine(names = []) {
  const list = names.filter(Boolean).slice(0, 3);
  if (!list.length) return '';
  return `深海星光墙亮着呢。谢谢${list.join('、')}一直照亮这片海，大家发「我在哪」就能点亮看自己的星位啦。`;
}
export function starWallFocusLine(name, place, {askKind = 'self'} = {}) {
  if (!place) {
    if (askKind === 'wall') return `${name}想看深海星光墙呀，这就亮出来啦！谢谢每一位照亮这片海的海友。`;
    return `${name}，你还没在星光墙上呢。常来陪本鲸唠唠，本鲸也记着你。`;
  }
  return `${name}在${RING_NAMES[place.ring]}，亮着${GLOW_NAMES[place.glow]}，本鲸一抬头就看见你了。`;
}
export function starWallArriveLine(name, before, after) {
  if (!after) return '';
  if (!before) return `${name}在星光墙上亮起来了，欢迎来到深海星光里，发「我在哪」随时能看你的专属星位。`;
  if (after.ring === 0 && before.ring > 0) return `${name}游到星光墙正中心了，整片深海都在看你发光！`;
  if (after.glow > before.glow && after.ring < before.ring) return `${name}往星光墙里游进了一圈，还升到了${GLOW_NAMES[after.glow]}！`;
  if (after.glow > before.glow) return `${name}在星光墙上又亮了一圈，现在是${GLOW_NAMES[after.glow]}。`;
  if (after.ring < before.ring) return `${name}往星光墙中间游了一圈。`;
  return '';
}
const ASK_SELF = /^(?:看看?|查查?|打开|点亮)?(?:我的)?(?:我在哪(?:一?圈|里|儿)?|我在(?:深海)?星光墙(?:哪|的哪|上吗)(?:一?圈|里|儿)?|(?:我的)?(?:专属)?星位(?:在哪)?|我的星光)[!！?？。~～]*$/u;
const ASK_WALL = /^(?:看看?|查查?|打开|点亮|怎么看|有)?(?:咱们的?|你们的?|我的)?(?:深海)?星光墙(?:在哪(?:里|儿)?|吗|呢)?[!！?？。~～]*$/u;
/** Classifies a viewer's Star Wall command: 'self' (asking their own seat) | 'wall' (asking to view the wall) | null. */
export function starWallAskKind(text) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  if (ASK_SELF.test(s)) return 'self';
  if (ASK_WALL.test(s)) return 'wall';
  return null;
}
/** 「星光墙」「我在哪」「我的星位」 and the like, typed alone. */
export const isStarWallAsk = text => starWallAskKind(text) !== null;

/**
 * Stateful director controller for the 3 live triggers (gift arrive, viewer focus command, 15-min idle tour).
 * Keeps viewer keys strictly on the director page; frame() outputs only sanitized display models.
 */
export function createStarWallDirector({
  now = () => Date.now(),
  isMinor = () => false,
  getPfp = () => null,
  tourEveryMs = STAR_WALL_TOUR_EVERY_MS,
  tourShowMs = STAR_WALL_TOUR_SHOW_MS,
  focusShowMs = STAR_WALL_FOCUS_SHOW_MS,
  arriveShowMs = STAR_WALL_ARRIVE_SHOW_MS,
  viewerCooldownMs = STAR_WALL_FOCUS_VIEWER_CD_MS,
  roomCooldownMs = STAR_WALL_FOCUS_ROOM_CD_MS,
} = {}) {
  let rawItems = [], loaded = false, serial = 0;
  const stream = new Set(), viewerAskedAt = new Map();
  let lastRoomAskAt = -Infinity, lastTourAt = null, wasLive = false;
  let active = null; // {mode, focus, arrive, serial, until}

  function currentEntries() {
    return rawItems
      .filter(it => it && it.viewerKey && Number(it.points) > 0 && !isMinor(it.name || ''))
      .map(it => {
        const pfp = getPfp(it.viewerKey) || it.pfp || null;
        return {key: it.viewerKey, name: it.name, points: Number(it.points), avatar: it.avatar || null, ...(pfp ? {pfp} : {})};
      });
  }

  function snapshotPlaces() {
    return buildStarWall(currentEntries(), {stream}).places;
  }

  function show({mode = 'tour', focus = null, arrive = null, durationMs = tourShowMs} = {}) {
    const entries = currentEntries();
    if (!entries.length) return null;
    const nextSerial = ++serial;
    const built = buildStarWall(entries, {stream, focus, arrive, mode, serial: nextSerial});
    if (!built.model.items.length) return null;
    const t = now();
    active = {mode, focus, arrive, serial: nextSerial, until: t + durationMs, model: built.model};
    if (lastTourAt !== null) lastTourAt = t;
    return built;
  }

  function buildTourResult(durationMs = tourShowMs) {
    const built = show({mode: 'tour', durationMs});
    if (!built) return null;
    const topNames = built.model.items.filter(i => i.ring <= 1).slice(0, 3).map(i => i.name);
    const names = topNames.length ? topNames : built.model.items.slice(0, 3).map(i => i.name);
    const heldSerial = built.model.serial;
    return {
      model: built.model,
      line: starWallTourLine(names),
      refreshShow: () => { if (active && active.serial === heldSerial) active.until = now() + durationMs; },
    };
  }

  return {
    hasLoaded: () => loaded,
    count: () => currentEntries().length,
    places: () => snapshotPlaces(),
    setItems(items = []) {
      rawItems = Array.isArray(items) ? items.slice(0, 120) : [];
      loaded = true;
      if (active && now() < active.until) {
        const built = buildStarWall(currentEntries(), {stream, focus: active.focus, arrive: active.arrive, mode: active.mode, serial: active.serial});
        active = built.model.items.length ? {...active, model: built.model} : null;
      }
      return snapshotPlaces();
    },
    /**
     * Marks a real gift this session, optimistically updates in-memory items so newcomers/regulars rank immediately,
     * and returns the viewer's previous {ring, glow} (or {unloadedAdded} if /api/star-wall hadn't loaded yet).
     */
    noteStreamGift(viewerKey, {name = '', diamonds = 0, avatar = null} = {}) {
      if (!viewerKey || String(viewerKey).startsWith('local-test:')) return null;
      const wasLoaded = loaded;
      const before = wasLoaded ? (snapshotPlaces().get(viewerKey) ?? null) : undefined;
      stream.add(viewerKey);
      const delta = Number.isFinite(diamonds) && diamonds > 0 ? Math.trunc(diamonds) : 0;
      if (delta > 0) {
        const idx = rawItems.findIndex(it => it?.viewerKey === viewerKey);
        const safeAv = safeAvatarUrl(avatar);
        if (idx >= 0) {
          const prev = rawItems[idx];
          rawItems[idx] = {
            ...prev,
            name: cleanName(name) || prev.name,
            points: (Number(prev.points) || 0) + delta,
            avatar: safeAv || prev.avatar || null,
          };
        } else if (cleanName(name)) {
          rawItems = [...rawItems, {viewerKey, name: cleanName(name), points: delta, avatar: safeAv || null}];
        }
      }
      return wasLoaded ? before : {__unloaded: true, addedDiamonds: Math.max(1, delta)};
    },
    clearStream() { stream.clear(); },
    /** Trigger 1: after a real gift refreshed /api/star-wall, show 'arrive' for 6s and compute newcomer/upgrade line. */
    arrive({viewerKey, name = '', before = null, durationMs = arriveShowMs} = {}) {
      if (!viewerKey || isMinor(name)) return null;
      stream.add(viewerKey);
      let resolvedBefore = before;
      if (before && typeof before === 'object' && before.__unloaded) {
        const added = Number(before.addedDiamonds) || 1;
        const prevEntries = currentEntries()
          .map(e => (e.key === viewerKey ? {...e, points: Math.max(0, e.points - added)} : e))
          .filter(e => e.points > 0);
        resolvedBefore = buildStarWall(prevEntries, {stream}).places.get(viewerKey) ?? null;
      }
      const built = show({mode: 'arrive', arrive: viewerKey, durationMs});
      if (!built) return null;
      const after = built.places.get(viewerKey) ?? null;
      const who = cleanName(name) || built.model.items.find(i => i.arrive)?.name || '这位海友';
      return {model: built.model, before: resolvedBefore, after, line: starWallArriveLine(who, resolvedBefore, after)};
    },
    /** Trigger 2: viewer typed 「星光墙」 / 「我在哪」 (2 min per viewer, 20 s room cooldown). */
    ask({viewerKey = '', name = '', askKind = 'self', allowNameFallback = false, durationMs = focusShowMs} = {}) {
      const t = now(), askKey = String(viewerKey || name || '').trim();
      if (!askKey) return {accepted: false, reason: 'invalid'};
      if (t - lastRoomAskAt < roomCooldownMs || t - (viewerAskedAt.get(askKey) ?? -Infinity) < viewerCooldownMs) {
        return {accepted: false, reason: 'cooldown'};
      }
      lastRoomAskAt = t;
      viewerAskedAt.set(askKey, t);
      while (viewerAskedAt.size > 500) viewerAskedAt.delete(viewerAskedAt.keys().next().value);

      const entries = currentEntries();
      const places = buildStarWall(entries, {stream}).places;
      let targetKey = viewerKey && places.has(viewerKey) ? viewerKey : null;
      const cleaned = cleanName(name);
      if (!targetKey && allowNameFallback && cleaned) {
        targetKey = entries.find(e => cleanName(e.name) === cleaned)?.key ?? null;
      }
      const place = targetKey ? places.get(targetKey) ?? null : null;
      const built = entries.length ? show({mode: place ? 'focus' : 'tour', focus: place ? targetKey : null, durationMs}) : null;
      const who = cleaned && !isUnsafeName(cleaned) ? cleaned : '这位海友';
      const heldSerial = built?.model.serial ?? null;
      return {
        accepted: true,
        onWall: Boolean(place),
        place,
        model: built?.model ?? null,
        line: starWallFocusLine(who, place, {askKind}),
        refreshShow: () => { if (active && active.serial === heldSerial) active.until = now() + durationMs; },
      };
    },
    /** Manual / rotation showcase: shows 'tour' immediately for 10s without waiting for the 15-min idle clock. */
    showTour({durationMs = tourShowMs} = {}) {
      return buildTourResult(durationMs);
    },
    /** Trigger 3: every 15 minutes when live & chat is completely idle, show 'tour' for 10s. */
    tourIfDue({live = false, idle = false, durationMs = tourShowMs} = {}) {
      const t = now();
      if (!live) { wasLive = false; lastTourAt = null; return null; }
      if (!wasLive || lastTourAt === null) { wasLive = true; lastTourAt = t; return null; }
      if (!idle || (active && t < active.until) || t - lastTourAt < tourEveryMs) return null;
      const res = buildTourResult(durationMs);
      if (!res) { lastTourAt = t; return null; }
      return res;
    },
    frame() {
      if (!active) return null;
      if (now() >= active.until) { active = null; return null; }
      return active.model;
    },
    hide() { active = null; },
  };
}

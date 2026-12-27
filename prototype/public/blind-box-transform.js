// 盲盒变身 on the viewer page (2026-11-16, docs: Obsidian 04-深海盲盒变身方案). When a box is opened for the first time
// today (stageBit.transform), a shell chest pops up and shakes (its glow tells the rarity: white, blue, gold), bursts
// in a puff of bubbles, and she becomes the creature for a few seconds — her own figure fades out and the drawn form
// (public/blind-box-forms.js) takes her place doing its move — then another puff and she is back. The layer sits on the
// whole stage (in chat she is the looping video, and the avatar window is hidden then); `bbf-on` on the stage fades
// her out, the room behind stays. The tier (R / SR / SSR / SSSR) picks the picture and its frame and glow.
// A form whose picture is missing or fails to load is skipped: the plain card still shows, nothing is left blank.
import {formFor, TIER_TITLE, TIER_EN} from './blind-box-forms.js';

export const TRANSFORM_TIMING = Object.freeze({chestMs: 1800, cardMs: 3200, holdMs: 8700, puffMs: 700, sssrCardMs: 4600});
/** How long the card stays before she turns: the 至尊 (SSSR) card is held longer, it is the moment of the show. */
export const cardMsFor = tier => tier === 'legendary' || tier === 'SSSR' ? TRANSFORM_TIMING.sssrCardMs : TRANSFORM_TIMING.cardMs;
const TIER_LIST = ['common', 'uncommon', 'rare', 'epic', 'legendary'], LEGACY = {R: 'common', SR: 'rare', SSR: 'epic', SSSR: 'legendary'};
const tierOf = value => TIER_LIST.includes(value) ? value : LEGACY[value] || 'common';
// 2026-11-16 播主：「SSSR 的卡牌有点感觉……再加强一下，更加高贵、有气质」: a crescent crown on top, engraved corners, a
// serif name plate, light rays and star dust behind it (public/blind-box-forms.css .bbf-card-noble).
const CROWN = '<svg viewBox="0 0 120 60" aria-hidden="true"><defs><linearGradient id="bbf-crown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#cfe6ff"/><stop offset="1" stop-color="#e9cf8f"/></linearGradient></defs>'
  + '<path d="M14 50 L22 18 L40 36 L60 6 L80 36 L98 18 L106 50 Z" fill="url(#bbf-crown)" stroke="#f3dca0" stroke-width="2.2" stroke-linejoin="round"/>'
  + '<path d="M52 30 a10 10 0 1 0 14 -8 a8 8 0 1 1 -14 8 z" fill="#5fa8ff"/><rect x="12" y="48" width="96" height="8" rx="4" fill="#e9cf8f"/>'
  + '<circle cx="22" cy="16" r="4" fill="#bfe3ff"/><circle cx="98" cy="16" r="4" fill="#bfe3ff"/><circle cx="60" cy="5" r="4.5" fill="#ffffff"/></svg>';
const CORNER = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M2 38 V12 Q2 2 12 2 H38" fill="none" stroke="#f1d79b" stroke-width="2"/>'
  + '<path d="M7 38 V15 Q7 7 15 7 H38" fill="none" stroke="#cfe6ff" stroke-width="1" opacity=".8"/><path d="M12 12 q6 -2 8 4 q-6 2 -8 -4z" fill="#f1d79b"/><circle cx="6" cy="6" r="2.6" fill="#ffffff"/></svg>';
const CHEST = '<svg viewBox="0 0 120 100" aria-hidden="true"><defs><linearGradient id="bbf-shell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdf2ff"/><stop offset="1" stop-color="#9fc6ff"/></linearGradient></defs>'
  + '<path d="M10 62 Q60 -8 110 62 Z" fill="url(#bbf-shell)" stroke="#5a7fd6" stroke-width="3"/>'
  + '<path d="M60 8 L60 62 M36 20 L46 62 M84 20 L74 62 M18 40 L32 62 M102 40 L88 62" stroke="#7a9be0" stroke-width="2.4" fill="none"/>'
  + '<rect x="12" y="60" width="96" height="30" rx="10" fill="#6f8fe0" stroke="#3f5fb8" stroke-width="3"/>'
  + '<circle cx="60" cy="74" r="8" fill="#ffe7a6" stroke="#d9a63a" stroke-width="2"/></svg>';

/**
 * Call on every frame with the latest stageBit. `view` keeps the overlay between calls; returns it.
 * `win` gives timers (tests pass a fake). The overlay lives inside the avatar window, so it follows her size and place.
 */
export function renderBlindBoxTransform(stage, bit, view = null, {win = globalThis} = {}) {
  const avatarWindow = stage;
  if (!avatarWindow) return view;
  view ??= {flash: null, timers: [], el: null};
  if (!bit || bit.kind !== 'blindbox' || bit.transform !== true || String(bit.flash) === view.flash) return view;
  view.flash = String(bit.flash);
  const tier = tierOf(bit.rarity), form = formFor(bit.item, tier);
  if (!form) return view;
  stop(avatarWindow, view, win);
  const doc = avatarWindow.ownerDocument;
  const el = doc.createElement('div');
  el.className = 'bbf-stage'; el.dataset.rarity = tier; el.dataset.phase = 'chest'; el.dataset.art = form.art;
  el.setAttribute('aria-hidden', 'true');
  const chest = doc.createElement('div'); chest.className = 'bbf-chest'; chest.innerHTML = CHEST;
  const puff = doc.createElement('div'); puff.className = 'bbf-puff';
  const body = doc.createElement('div'); body.className = `bbf-form bbf-${form.motion}`;
  const sparkle = doc.createElement('div'); sparkle.className = 'bbf-sparkle';
  const img = doc.createElement('img'); img.alt = ''; img.decoding = 'async'; img.src = form.src;
  body.append(img); el.append(chest, puff, sparkle, body);
  // SSR / SSSR: the collectible card is shown first, then she turns.
  let card = null;
  if (form.card) {
    card = doc.createElement('figure'); card.className = form.portrait ? 'bbf-card bbf-card-portrait' : 'bbf-card';
    const art = doc.createElement('img'); art.alt = ''; art.decoding = 'async'; art.src = form.card;
    const badge = doc.createElement('b'); badge.className = 'bbf-card-tier'; badge.textContent = `${TIER_EN[form.tier]} · ${TIER_TITLE[form.tier]}`;
    const caption = doc.createElement('figcaption'); caption.textContent = `${form.name}${Number.isSafeInteger(bit.serial) && bit.serial > 0 ? ` · No.${bit.serial}` : ''}`;
    const sheen = doc.createElement('i'); sheen.className = 'bbf-card-sheen';
    card.append(art, sheen, badge, caption);
    if (form.tier === 'legendary') {
      card.classList.add('bbf-card-noble');
      const rays = doc.createElement('i'); rays.className = 'bbf-card-rays';
      const dust = doc.createElement('i'); dust.className = 'bbf-card-dust';
      const crown = doc.createElement('i'); crown.className = 'bbf-card-crown'; crown.innerHTML = CROWN;
      for (const corner of ['tl', 'tr', 'bl', 'br']) { const c = doc.createElement('i'); c.className = `bbf-card-corner bbf-card-corner-${corner}`; c.innerHTML = CORNER; card.append(c); }
      badge.textContent = 'SSSR'; caption.textContent = `神话 · ${form.name}`;
      const no = doc.createElement('small'); no.textContent = Number.isSafeInteger(bit.serial) && bit.serial > 0 ? `No.${String(bit.serial).padStart(3, '0')}` : ''; caption.append(no);
      card.prepend(rays, dust); card.append(crown);
    }
    el.append(card);
  } avatarWindow.append(el); view.el = el;
  let ready = false, failed = false;
  img.addEventListener('load', () => { ready = true; }, {once: true});
  img.addEventListener('error', () => { failed = true; stop(avatarWindow, view, win); }, {once: true});
  const later = (fn, ms) => view.timers.push(win.setTimeout(fn, ms));
  const {chestMs, holdMs, puffMs} = TRANSFORM_TIMING, cardMs = card ? cardMsFor(form.tier) : 0;
  if (card) later(() => { el.dataset.phase = 'card'; replay(puff); }, chestMs);
  later(() => {
    if (failed || !(ready || img.complete)) { stop(avatarWindow, view, win); return; }
    el.dataset.phase = 'form'; replay(puff); avatarWindow.classList.add('bbf-on');
  }, chestMs + cardMs);
  later(() => { el.dataset.phase = 'back'; replay(puff); avatarWindow.classList.remove('bbf-on'); }, chestMs + cardMs + holdMs);
  later(() => stop(avatarWindow, view, win), chestMs + cardMs + holdMs + puffMs);
  return view;
}

function replay(node) { node.classList.remove('go'); void node.offsetWidth; node.classList.add('go'); }
function stop(avatarWindow, view, win) {
  for (const id of view.timers) win.clearTimeout(id);
  view.timers = []; view.el?.remove(); view.el = null; avatarWindow.classList.remove('bbf-on');
}

// 大肥鱼头像开盒动画 on the viewer page (2026-11-16, 播主：「开盲盒效果需要做好些，做的惊艳、丝滑些……不用先做视频和声音」).
// A new blind-box card with a `pfp` (public/pfp-box.js) plays, over the whole stage:
//   drop   a navy gift box with a gold ribbon falls in and bounces;
//   charge it shakes while light leaks from its seams; for rarer tiers the light climbs (white → blue → purple → gold),
//          the stage dims, and for SSSR a pillar of light comes down;
//   burst  a flash, a ring of sparks in the tier's colour;
//   card   the picture flips in on a tier frame (rays turn behind SR and up, gold dust rises for SSSR) with its tier,
//          name and who opened it, floating gently while a sheen crosses it;
//   fly    it shrinks into the corner where the stage card sits, which then shows.
// Only transform and opacity animate (public/pfp-box-reveal.css). No video, no sound here (the SSSR whale call is the
// director page's, timed with revealBurstMs). A picture that fails to load drops the show: the plain card stays.
import {TIER_TITLE, TIER_EN} from './blind-box-forms.js';
import {pfpSrc, PFP_REF} from './pfp-box.js';

const TIERS = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
export const REVEAL = Object.freeze({
  dropMs: 650, burstMs: 450, flyMs: 800,
  charge: Object.freeze({common: 900, uncommon: 1100, rare: 1700, epic: 2400, legendary: 3300}),
  hold: Object.freeze({common: 3000, uncommon: 3200, rare: 3800, epic: 4600, legendary: 5600}),
  // The light climbs while it charges: [fraction of the charge, colour].
  glow: Object.freeze({common: [[0, 'white']], uncommon: [[0, 'white'], [0.6, 'blue']], rare: [[0, 'white'], [0.4, 'blue'], [0.75, 'purple']],
    epic: [[0, 'white'], [0.35, 'purple'], [0.7, 'gold']], legendary: [[0, 'white'], [0.25, 'purple'], [0.5, 'gold'], [0.78, 'divine']]}),
});
const tierOf = value => TIERS.includes(value) ? value : 'common';
/** Milliseconds from the card arriving to the burst: she starts speaking, and the SSSR whale call plays, then. */
export const revealBurstMs = tier => REVEAL.dropMs + REVEAL.charge[tierOf(tier)];
export const revealTotalMs = tier => revealBurstMs(tier) + REVEAL.burstMs + REVEAL.hold[tierOf(tier)] + REVEAL.flyMs;

const BOX = '<svg viewBox="0 0 120 120" aria-hidden="true"><defs>'
  + '<linearGradient id="pfx-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f5fb3"/><stop offset="1" stop-color="#16306b"/></linearGradient>'
  + '<linearGradient id="pfx-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2b8"/><stop offset=".5" stop-color="#f2c24d"/><stop offset="1" stop-color="#c98a14"/></linearGradient></defs>'
  + '<rect x="16" y="50" width="88" height="62" rx="8" fill="url(#pfx-body)" stroke="#0d2350" stroke-width="2.5"/>'
  + '<rect x="10" y="36" width="100" height="20" rx="6" fill="#3b73cf" stroke="#0d2350" stroke-width="2.5"/>'
  + '<rect x="53" y="36" width="14" height="76" fill="url(#pfx-gold)"/>'
  + '<path d="M60 36 C44 14 26 20 34 32 C38 37 50 37 60 36 Z M60 36 C76 14 94 20 86 32 C82 37 70 37 60 36 Z" fill="url(#pfx-gold)" stroke="#a8740f" stroke-width="1.6"/>'
  + '<circle cx="60" cy="36" r="6" fill="#ffe7a0" stroke="#a8740f" stroke-width="1.6"/>'
  + '<path d="M30 86 q9 -9 18 0 q-9 8 -18 0 z M38 86 l-6 -6 M38 86 l-6 6" fill="#bfe3ff" opacity=".85"/></svg>';
const CROWN = '<svg viewBox="0 0 120 60" aria-hidden="true"><defs><linearGradient id="pfx-crown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffbe6"/><stop offset=".55" stop-color="#f2c24d"/><stop offset="1" stop-color="#b9820f"/></linearGradient></defs>'
  + '<path d="M14 50 L22 18 L40 36 L60 6 L80 36 L98 18 L106 50 Z" fill="url(#pfx-crown)" stroke="#8a5d08" stroke-width="2" stroke-linejoin="round"/>'
  + '<rect x="12" y="47" width="96" height="9" rx="4" fill="#f2c24d" stroke="#8a5d08" stroke-width="1.5"/><circle cx="60" cy="34" r="6" fill="#5fa8ff"/><circle cx="35" cy="40" r="3.5" fill="#ff6f91"/><circle cx="85" cy="40" r="3.5" fill="#ff6f91"/></svg>';

/**
 * Call on every frame with the latest stageBit (null off the chat stage). Returns the view to pass next time.
 * `win` gives timers and Image (tests pass fakes).
 */
export function renderPfpReveal(root, bit, view = null, {win = globalThis} = {}) {
  if (!root) return view;
  view ??= {flash: null, el: null, timers: []};
  if (!bit || bit.kind !== 'blindbox' || !PFP_REF.test(bit.pfp || '')) {
    stop(view, win);
    return view;
  }
  if (String(bit.flash) === view.flash) return view;
  view.flash = String(bit.flash);
  stop(view, win);
  const tier = tierOf(bit.rarity), doc = root.ownerDocument;
  const el = doc.createElement('div'); el.className = 'pfx'; el.dataset.tier = tier; el.dataset.phase = 'drop'; el.dataset.glow = 'white';
  el.setAttribute('aria-hidden', 'true');
  el.style.setProperty('--charge', `${REVEAL.charge[tier]}ms`);
  const part = (cls, html = '') => { const i = doc.createElement('i'); i.className = cls; if (html) i.innerHTML = html; return i; };
  const box = doc.createElement('div'); box.className = 'pfx-box'; box.innerHTML = BOX; box.append(part('pfx-leak'));
  const burst = part('pfx-burst');
  for (let i = 0; i < 16; i++) { const s = doc.createElement('b'); s.style.setProperty('--a', `${i * 22.5 + (i % 2 ? 8 : 0)}deg`); s.style.setProperty('--d', `${(i % 3) * 7 + 30}cqi`); burst.append(s); }
  const dust = part('pfx-dust');
  if (tier === 'legendary') for (let i = 0; i < 18; i++) { const s = doc.createElement('b'); s.style.setProperty('--x', `${(i * 37) % 100}%`); s.style.setProperty('--t', `${(i % 6) * 0.45}s`); dust.append(s); }
  const card = doc.createElement('figure'); card.className = 'pfx-card';
  const frame = doc.createElement('div'); frame.className = 'pfx-frame';
  const img = doc.createElement('img'); img.alt = ''; img.decoding = 'async'; img.src = pfpSrc(bit.pfp);
  frame.append(img, part('pfx-sheen'));
  if (tier === 'legendary') card.append(part('pfx-crown', CROWN));
  const cap = doc.createElement('figcaption');
  const badge = doc.createElement('b'); badge.className = 'pfx-tier'; badge.textContent = `${TIER_EN[tier]} · ${TIER_TITLE[tier]}`;
  const name = doc.createElement('strong'); name.textContent = bit.item || '';
  const who = doc.createElement('small');
  who.textContent = [bit.name ? `${bit.name} 开出` : '', Number.isSafeInteger(bit.serial) && bit.serial > 0 ? `全场第${bit.serial}只` : '', Number.isSafeInteger(bit.album?.count) && bit.album.count > 0 ? `已收藏 ${bit.album.count}款` : ''].filter(Boolean).join(' · ');
  cap.append(badge, name, who);
  card.append(frame, cap);
  el.append(part('pfx-dim'), part('pfx-pillar'), part('pfx-rays'), box, part('pfx-flash'), burst, dust, card);
  root.append(el); view.el = el;
  let failed = false;
  img.addEventListener?.('error', () => { failed = true; if (view.el === el) stop(view, win); }, {once: true});
  const later = (fn, ms) => view.timers.push(win.setTimeout(fn, ms));
  const chargeAt = REVEAL.dropMs, burstAt = revealBurstMs(tier), cardAt = burstAt + REVEAL.burstMs, flyAt = cardAt + REVEAL.hold[tier];
  later(() => { el.dataset.phase = 'charge'; }, chargeAt);
  for (const [f, glow] of REVEAL.glow[tier]) if (f > 0) later(() => { el.dataset.glow = glow; }, chargeAt + Math.round(REVEAL.charge[tier] * f));
  later(() => { if (failed) return; el.dataset.phase = 'burst'; }, burstAt);
  later(() => { el.dataset.phase = 'card'; }, cardAt);
  later(() => { el.dataset.phase = 'fly'; }, flyAt);
  later(() => stop(view, win), flyAt + REVEAL.flyMs);
  return view;
}

function stop(view, win) {
  for (const id of view.timers) win.clearTimeout(id);
  view.timers = []; view.el?.remove(); view.el = null;
}

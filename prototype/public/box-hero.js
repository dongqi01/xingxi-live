// 盲盒C位 (2026-11-18, 播主：「重新设计一下直播间的画面，需要有趣、背景简单些、然后突出盲盒重点，因为盲盒目前是我们一个
// 很有意思的功能和阔以最大收入得到礼物的动作」; chose 样稿 A 宝箱C位, output/blindbox-room-redesign/). On the look-boxroom
// stage the right column is the blind box: two showcase avatars flying out of a half-open chest, 「发『开盲盒』」, the five
// tiers and the gift thank-you table (GIFT_DRAW_TIERS, the same numbers blindBox.gift() banks), plus a ticker of the
// latest opening — shown only once its reveal has played, so it never spoils the chest.
// Mystery rules (blind-box-privacy.js): only these two fixed showcase avatars are shown, never a total or a stock.
import {PFP_COLLECTION} from './pfp-collection.js';
import {GIFT_DRAW_TIERS} from './blind-box.js';
import {boardName} from './wage-board.js';

export const BOX_TIER_LABEL = Object.freeze({common: 'N', uncommon: 'R', rare: 'SR', epic: 'SSR', legendary: 'SSSR'});
const TIERS = Object.keys(BOX_TIER_LABEL);
const showcase = (id, named) => {
  const kind = PFP_COLLECTION.find(k => k.id === id);
  return kind ? Object.freeze({src: `/blindbox/pfp/${kind.id}-${kind.takes[0]}.webp`, tier: kind.tier, ...(named ? {name: kind.name} : {})}) : null;
};
// 2026-11-19 播主：「从产品功能和直播间观众情绪、神秘感来考虑，为什么需要把我们的盲盒人物都给露出来了？」 The two showcase cards are
// mystery cards now: frosted (only the colours glow through), a big「？」 and the tier, never the picture or the name. What is
// in the box is first seen when someone opens one (the reveal and the ticker), so every opening is the room's moment.
export const BOX_HERO_SHOWCASE = Object.freeze([showcase('l4', false), showcase('l1', false)].filter(Boolean));
const MYSTERY_LABEL = Object.freeze({epic: '传奇款', legendary: '神话款'});
/** Cheapest first: 1钻 → 加开2次 … 520钻 → 加开20次. */
export const BOX_HERO_THANKS = Object.freeze([...GIFT_DRAW_TIERS].sort((a, b) => a[0] - b[0]).map(([d, n]) => Object.freeze([d, n])));
export const BOX_TICKER_MS = 15 * 60000;
// 2026-11-18 播主对标「礼物菜单」（左侧一列：礼物图标 + 一个好玩的动作）：「我们主要靠礼物来获得营收的……要带动观众情绪有盲盒和我们的才艺表演」。
// Every row is a reaction that really happens today (gift-reactions.js GIFT_REACTIONS / filmGiftLegend, like goals in
// app-v04.js reachLikeGoal, blindBox.gift()). Change a row only together with what the gift does.
export function giftMenuRows({stageClips = true} = {}) {
  return Object.freeze([
    Object.freeze({icon: '👍', gift: '点赞', price: '', act: '攒满目标加演'}),
    Object.freeze({icon: '💗', gift: '小心心', price: '1钻', act: stageClips ? '现场比心' : '比心短舞'}),
    Object.freeze({icon: '🌹', gift: '玫瑰', price: '1钻', act: '捂脸害羞'}),
    Object.freeze({icon: '🍺', gift: '大啤酒', price: '2钻', act: '小短腿舞'}),
    Object.freeze({icon: '🍭', gift: '棒棒糖', price: '9钻', act: '弹钢琴曲'}),
    Object.freeze({icon: '🦢', gift: '天鹅之梦', price: '50钻', act: '汐姐登台'}),
    Object.freeze({icon: '🎁', gift: '任意礼物', price: '', act: '加开盲盒', box: true}),
  ]);
}

const CONTROL = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯<>]/g;
function item(value) {
  if (typeof value !== 'string') return '';
  const text = value.normalize('NFC').replace(CONTROL, '').replace(/\s+/gu, ' ').trim();
  return /https?:|www\.|\d{7,}/iu.test(text) ? '' : Array.from(text).slice(0, 10).join('');
}

/** Frame field: {ticker: {name, item, tier, serial}} or null. Safe for untrusted frames and idempotent. */
export function sanitizeBoxHero(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const t = input.ticker;
  if (!t || typeof t !== 'object' || Array.isArray(t) || !TIERS.includes(t.tier)) return {ticker: null};
  const thing = item(t.item);
  if (!thing) return {ticker: null};
  return {ticker: {name: boardName(typeof t.name === 'string' ? t.name : ''), item: thing, tier: t.tier, serial: Number.isSafeInteger(t.serial) && t.serial > 0 ? t.serial : 1}};
}

/** Director side: the latest opening as a ticker once its reveal is over, for BOX_TICKER_MS. */
export function buildBoxHeroFrame({opening = null, nowMs = Date.now()} = {}) {
  if (!opening || !Number.isFinite(opening.showAt) || nowMs < opening.showAt || nowMs - opening.showAt > BOX_TICKER_MS) return sanitizeBoxHero({});
  return sanitizeBoxHero({ticker: {name: opening.name, item: opening.item, tier: opening.tier, serial: opening.serial}});
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function tag(doc, tier, extra = '') { return el(doc, 'span', `bh-tag bh-${tier}${extra}`, BOX_TIER_LABEL[tier]); }

/** Renders or updates `<section class="stage-boxhero">` (gift menu on the left, the box on the right); `visible:false` takes it down. */
export function renderBoxHero(container, data, node = null, {visible = true, stageClips = true} = {}) {
  if (!container || !visible) { node?.remove(); return null; }
  const doc = container.ownerDocument || document;
  if (!node || !node.isConnected) {
    node = el(doc, 'section', 'stage-boxhero');
    node.setAttribute('aria-label', '深海盲盒');
    const ticker = el(doc, 'p', 'bh-ticker'); ticker.hidden = true;
    node.append(ticker, el(doc, 'div', 'bh-glow'));
    BOX_HERO_SHOWCASE.forEach((s, i) => {
      const fig = el(doc, 'figure', `bh-card bh-card-${i} bh-mystery`);
      const img = el(doc, 'img'); img.src = s.src; img.alt = ''; img.decoding = 'async';
      const cap = el(doc, 'figcaption'); cap.append(tag(doc, s.tier), el(doc, 'span', 'bh-name', `${MYSTERY_LABEL[s.tier] || ''} ？？？`));
      fig.append(img, el(doc, 'b', 'bh-q', '？'), el(doc, 'i', 'bh-shine'), cap); node.append(fig);
    });
    const chest = el(doc, 'div', 'bh-chest');
    chest.append(el(doc, 'i', 'bh-lid'), el(doc, 'i', 'bh-body'), el(doc, 'i', 'bh-band'), el(doc, 'i', 'bh-lock', '?'));
    const cta = el(doc, 'p', 'bh-cta', '发「开盲盒」'); cta.append(el(doc, 'small', '', '每人每场可开 1 次'));
    const rates = el(doc, 'p', 'bh-rates'); for (const tier of TIERS) rates.append(tag(doc, tier));
    const thanks = el(doc, 'div', 'bh-thanks'); thanks.append(el(doc, 'b', 'bh-thanks-title', '送礼谢礼 · 加开盲盒'));
    const list = el(doc, 'ol', 'bh-thanks-list');
    for (const [d, n] of BOX_HERO_THANKS) { const li = el(doc, 'li'); li.append(el(doc, 'span', '', `${d}钻`), el(doc, 'b', '', `+${n}次`)); list.append(li); }
    thanks.append(list);
    node.append(chest, cta, rates, thanks);
    const menu = el(doc, 'div', 'bh-menu'); menu.append(el(doc, 'p', 'bh-menu-title', '送礼物 · 阿鲸马上演'), el(doc, 'ol', 'bh-menu-list'));
    // 2026-11-19 播主：「开一场直播这几个才艺视频观众都看不到」：告诉观众怎么点才艺。
    menu.append(el(doc, 'p', 'bh-menu-acts', '发「来个才艺」看阿鲸表演'));
    // 2026-11-21 播主：「深海星光墙为什么没有提示怎么触发」: this look hides the hint strip (its invitations live on this menu),
    // so the star wall's trigger goes here too.
    menu.append(el(doc, 'p', 'bh-menu-acts bh-menu-star', '发「星光墙」看你的星位'));
    // 2026-11-21 播主：「如果我想要看每个人的开盲盒展示给在直播间打什么字触发」: 「我的图鉴」 shows a viewer's own collection.
    menu.append(el(doc, 'p', 'bh-menu-acts bh-menu-album', '发「我的图鉴」看你的头像'));
    // 2026-11-19 播主：让观众知道阿鲸会多国语言。真实数字：中文 + speech-language.js 里能读的 15 门外语 = 16 种（不虚报）。
    const lang = el(doc, 'p', 'bh-menu-lang', '🌍 阿鲸会说 16 种语言'); lang.append(el(doc, 'small', '', '用外语发弹幕，她用你的语言回你')); menu.append(lang);
    node.append(menu);
    container.append(node);
  }
  const menuKey = stageClips ? 'clips' : 'plain', list = node.querySelector('.bh-menu-list');
  if (list.dataset.key !== menuKey) {
    list.dataset.key = menuKey;
    list.replaceChildren(...giftMenuRows({stageClips}).map(row => {
      const li = el(doc, 'li', row.box ? 'bh-menu-box' : '');
      li.append(el(doc, 'i', '', row.icon), el(doc, 'span', 'bh-menu-gift', row.gift));
      if (row.price) li.append(el(doc, 'small', '', row.price));
      li.append(el(doc, 'b', '', row.act)); return li;
    }));
  }
  const clean = sanitizeBoxHero(data), ticker = node.querySelector('.bh-ticker');
  const key = clean?.ticker ? JSON.stringify(clean.ticker) : '';
  if (ticker.dataset.key !== key) {
    ticker.dataset.key = key;
    if (clean?.ticker) {
      const t = clean.ticker;
      ticker.replaceChildren(el(doc, 'span', 'bh-party', '🎉'), el(doc, 'b', '', t.name), doc.createTextNode(' 刚开出 '), tag(doc, t.tier), doc.createTextNode(` ${t.item}`));
      ticker.hidden = false;
      // replay the pop-in for a new opening
      ticker.classList.remove('bh-new'); void ticker.offsetWidth; ticker.classList.add('bh-new');
    } else { ticker.replaceChildren(); ticker.hidden = true; }
  }
  return node;
}

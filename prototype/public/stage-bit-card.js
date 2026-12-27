// V32 节目卡: the card for 深海盲盒 and 换腔挑战 on the stage (viewer page and director preview). Plain text only,
// from a frame the server has already bounded (lib/live-hub.mjs): a title, a sayable name, a creature or a
// voice, and a short line. A new show (flash) replays the pop-in.
export function renderStageBitCard(container, state, card = null) {
  if (!container) return null;
  if (!state || typeof state.item !== 'string' || !state.item) { card?.remove(); return null; }
  const doc = container.ownerDocument;
  if (!card || !card.isConnected) {
    card = doc.createElement('div'); card.className = 'stage-bit';
    for (const part of ['title', 'who', 'item', 'line', 'album']) { const p = doc.createElement('p'); p.className = `stage-bit-${part}`; card.append(p); }
    container.append(card);
  }
  const [title, who, item, line, album] = card.children;
  const kind = ['voice', 'riddle', 'wish', 'serial', 'radio'].includes(state.kind) ? state.kind : 'blindbox';
  card.dataset.kind = kind;
  title.textContent = state.title || {voice: '换腔挑战', riddle: '猜歌谜', wish: '许愿漂流瓶', serial: '深海连载', radio: '深夜信箱电台', blindbox: '深海盲盒'}[kind];
  // 图鉴 on a line of its own: after the title it wrapped mid-word on the narrow card (browser check 2026-11-10).
  // 2026-11-16 稀有度: SR / SSR / SSSR (and the room-wide number of an SSR or SSSR) lead the album line.
  // 2026-11-16 高贵的词语: 臻藏 SSR, 至尊 SSSR (public/blind-box-forms.js TIER_TITLE).
  // 2026-11-16 五级稀有度: R / SR / SSR / SSSR lead the album line (N says nothing).
  const tier = kind === 'blindbox' && ['uncommon', 'rare', 'epic', 'legendary'].includes(state.rarity) ? {uncommon: 'R 稀有', rare: 'SR 史诗', epic: 'SSR 传奇', legendary: 'SSSR 神话'}[state.rarity] + (Number.isSafeInteger(state.serial) && state.serial > 0 ? ` · 第${state.serial}只` : '') : '';
  const pages = [tier, kind === 'blindbox' && Number.isSafeInteger(state.album?.count) && state.album.count > 0 ? `已收藏 ${state.album.count}款` : ''].filter(Boolean).join(' · ');
  card.dataset.rarity = kind === 'blindbox' && state.rarity ? state.rarity : '';
  album.textContent = pages; album.hidden = !pages;
  who.textContent = state.name ? `${state.name}${{voice: ' 点了', riddle: ' 猜中了', wish: '的愿望', serial: '', radio: '的来信', blindbox: ' 开出了'}[kind]}` : '';
  who.hidden = !state.name;
  // 2026-11-16 许愿漂流瓶: the wish in quotes (a secret one reads 悄悄话愿望, no quotes).
  item.textContent = kind === 'wish' && state.item !== '悄悄话愿望' ? `「${state.item}」` : state.item;
  line.textContent = state.line || '';
  line.hidden = !state.line;
  if (card.dataset.flash !== String(state.flash)) {
    card.dataset.flash = String(state.flash); card.classList.remove('is-new'); void card.offsetWidth; card.classList.add('is-new');
  }
  return card;
}

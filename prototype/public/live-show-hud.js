import {buildLiveShowModel} from './live-show-model.js';

const BEIJING_CLOCK = new Intl.DateTimeFormat('zh-CN', {timeZone: 'Asia/Shanghai', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit'});
export function formatBeijingLiveClock(nowMs = Date.now()) {
  const ms = Number.isFinite(nowMs) ? nowMs : Date.now();
  return `实时 ${BEIJING_CLOCK.format(new Date(ms))}`;
}

/** Overlay only. The host owns the stage, frame delivery and the CSS link.
 * Container must be positioned and have the exact capture aspect ratio.
 * No viewer strings are ever interpolated into markup. */
export function mountLiveShowHud(container, {variant = 'preview', now = () => Date.now()} = {}) {
  if (!container?.ownerDocument || typeof container.append !== 'function') throw new TypeError('Live show HUD needs a DOM container');
  const doc = container.ownerDocument, root = doc.createElement('section'), refs = {};
  root.className = 'live-show-hud'; root.dataset.variant = variant === 'output' ? 'output' : 'preview';
  root.setAttribute('aria-label', '阿鲸节目状态与参与方式');
  function node(tag, className, parent, key) {
    const el = doc.createElement(tag); el.className = className; parent.append(el); if (key) refs[key] = el; return el;
  }
  const header = node('header', 'live-show-heading', root);
  const story = node('div', 'live-show-story', header);
  node('span', 'live-show-goal-label', story).textContent = '剧情目标';
  node('span', 'live-show-goal', story, 'goal');
  node('span', 'live-show-stage-goal', story, 'stageGoal');
  node('span', 'live-show-completed', story, 'completed');
  // V30 wallet: the balance (rolls and flashes when it changes, coloured when low) and today's net.
  const wallet = node('span', 'live-show-wallet', story, 'wallet');
  node('span', 'live-show-wallet-label', wallet).textContent = '阿鲸的工钱';
  node('strong', 'live-show-wallet-value', wallet, 'walletValue');
  node('span', 'live-show-wallet-unit', wallet).textContent = 'TK';
  node('em', 'live-show-wallet-level', wallet, 'walletLevel');
  node('span', 'live-show-today', story, 'today');
  const ledger = node('details', 'live-show-ledger', header, 'ledger');
  node('summary', 'live-show-ledger-toggle', ledger).textContent = '账本';
  const ledgerBody = node('div', 'live-show-ledger-body', ledger);
  node('p', 'live-show-balance', ledgerBody, 'balance');
  node('p', 'live-show-today-summary', ledgerBody, 'todaySummary');
  node('ol', 'live-show-today-list', ledgerBody, 'todayList');
  node('strong', 'live-show-token-total', ledgerBody, 'tokenTotal');
  node('p', 'live-show-token-breakdown', ledgerBody, 'tokenBreakdown');
  node('p', 'live-show-token-note', ledgerBody, 'tokenNote');
  node('p', 'live-show-token-scope', ledgerBody, 'tokenScope');
  const line = node('div', 'live-show-hero', header);
  node('h2', 'live-show-title', line, 'title');
  node('time', 'live-show-clock', line, 'clock');
  node('span', 'live-show-status', line, 'status');
  node('p', 'live-show-objective', header, 'objective');
  const selection = node('div', 'live-show-selection', header);
  node('span', 'live-show-attribution', selection, 'attribution');
  node('span', 'live-show-preview', selection, 'preview');
  node('i', 'live-show-goal-fill', node('div', 'live-show-goal-track', header), 'progress');
  const talent = node('section', 'live-show-talent', root, 'talent');
  talent.setAttribute('aria-label', '才艺播放进度');
  const talentLine = node('div', 'live-show-talent-line', talent);
  node('span', 'live-show-talent-label', talentLine, 'talentLabel');
  node('span', 'live-show-talent-time', talentLine, 'talentTime');
  node('span', 'live-show-talent-next', talentLine, 'talentNext');
  const talentTrack = node('div', 'live-show-talent-track', talent, 'talentTrack');
  talentTrack.setAttribute('role', 'progressbar');
  talentTrack.setAttribute('aria-label', '本场才艺进度');
  talentTrack.setAttribute('aria-valuemin', '0'); talentTrack.setAttribute('aria-valuemax', '100');
  node('i', 'live-show-talent-fill', talentTrack, 'talentFill');
  node('p', 'live-show-participation', root, 'participation');
  // Money moving: 「−20 TK 晚饭·番茄鸡蛋饭」 floats down from the wallet and fades.
  const floats = node('div', 'live-show-floats', root, 'floats'); floats.setAttribute('aria-live', 'polite');
  container.append(root); let disposed = false;
  const view = doc.defaultView || globalThis, timers = new Set();
  const later = (fn, ms) => { const id = view.setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); };
  let seenSeq = null, shown = null, rolling = 0;
  function rollBalance(target) {
    if (shown === null || target === null || !view.requestAnimationFrame) { shown = target; put('walletValue', target === null ? '—' : target.toLocaleString('en-US')); return; }
    if (target === shown) return;
    const from = shown, start = view.performance?.now?.() ?? Date.now(), serial = ++rolling;
    refs.wallet.dataset.flash = target < from ? 'spend' : 'earn'; refs.wallet.classList.remove('flash'); void refs.wallet.offsetWidth; refs.wallet.classList.add('flash');
    shown = target;
    const step = now => { if (serial !== rolling || disposed) return; const k = Math.min(1, (now - start) / 900), eased = 1 - (1 - k) ** 3;
      put('walletValue', Math.round(from + (target - from) * eased).toLocaleString('en-US')); if (k < 1) view.requestAnimationFrame(step); };
    view.requestAnimationFrame(step);
  }
  function float(entry, delay) {
    later(() => { if (disposed) return; const el = doc.createElement('span'); el.className = `live-show-float ${entry.amount < 0 ? 'spend' : 'earn'}`; el.dataset.kind = entry.kind; el.textContent = entry.text;
      const holdMs = entry.kind === 'rent' || entry.kind === 'power' ? 6500 : 3200;
      floats.append(el); while (floats.children.length > 4) floats.firstElementChild.remove(); later(() => el.remove(), holdMs); }, delay);
  }
  function put(key, value) { if (refs[key].textContent !== value) refs[key].textContent = value; }
  function render(snapshot) {
    if (disposed) return;
    const model = buildLiveShowModel(snapshot); root.dataset.programme = model.programme; root.dataset.tone = model.tone;
    for (const key of ['title', 'status', 'objective', 'attribution', 'preview', 'participation']) put(key, model[key]);
    put('goal', model.story.goalText); put('stageGoal', model.story.stageGoalText); put('completed', model.story.completedText); put('balance', model.story.balanceText);
    put('tokenTotal', model.ledger.totalText); put('tokenBreakdown', model.ledger.breakdown); put('tokenNote', model.ledger.note); put('tokenScope', model.ledger.scope);
    refs.ledger.hidden = !model.story.available && !model.ledger.available;
    refs.progress.style.width = `${(model.story.progress ?? 0) * 100}%`;
    refs.progress.style.setProperty?.('--stage-goal-fill', `${(model.story.stageProgress ?? 0) * 100}%`);
    refs.progress.parentElement.hidden = model.story.progress === null;
    refs.attribution.hidden = !model.attribution; refs.preview.hidden = !model.preview; refs.participation.hidden = !model.participation;
    refs.tokenBreakdown.hidden = !model.ledger.breakdown;
    const money = model.money; refs.wallet.hidden = !money.available; refs.wallet.dataset.level = money.level; root.dataset.wallet = money.level;
    rollBalance(money.balance); put('walletLevel', money.levelText); refs.walletLevel.hidden = !money.levelText;
    put('today', money.todayText); refs.today.hidden = !money.todayText; refs.today.dataset.sign = money.todayOut ? 'spend' : 'earn';
    put('todaySummary', money.todaySummary);
    const listText = money.entries.map(item => item.text).join('|');
    if (refs.todayList.dataset.text !== listText) { refs.todayList.dataset.text = listText; refs.todayList.replaceChildren(...money.entries.slice().reverse().map(item => { const li = doc.createElement('li'); li.className = item.amount < 0 ? 'spend' : 'earn'; li.textContent = item.text; return li; })); }
    // First sight of the ledger only remembers where it is; later entries float.
    if (!money.available) {}
    else if (seenSeq === null || money.lastSeq < seenSeq) seenSeq = money.lastSeq;
    else { const fresh = money.entries.filter(item => item.seq > seenSeq).slice(-3); fresh.forEach((item, i) => float(item, i * 450)); seenSeq = Math.max(seenSeq, money.lastSeq); }
    root.dataset.meal = money.meal ? (money.meal.full ? 'full' : 'eating') : '';
    refs.participation.style.setProperty('--meal-progress', money.meal ? `${Math.round(money.meal.progress * 100)}%` : '0%');
    refs.talent.hidden = !model.talent.visible;
    put('talentLabel', model.talent.label); put('talentTime', model.talent.time); put('talentNext', model.talent.next);
    refs.talentNext.hidden = !model.talent.next;
    const percentage = Math.round((model.talent.progress ?? 0) * 100);
    refs.talentFill.style.width = `${percentage}%`;
    refs.talentTrack.setAttribute('aria-valuenow', String(percentage));
    refs.talentTrack.setAttribute('aria-valuetext', `${model.talent.label} ${model.talent.time}`.trim());
    return model;
  }
  const tickClock = () => { if (!disposed) put('clock', formatBeijingLiveClock(now())); };
  tickClock();
  const closeLedger = event => { if (event.key === 'Escape') { refs.ledger.open = false; refs.ledger.querySelector('summary').focus(); } };
  root.addEventListener('keydown', closeLedger); render(null);
  const clockTimer = variant === 'output' && typeof view.setInterval === 'function' ? view.setInterval(tickClock, 1000) : null;
  return {render, dispose() { if (disposed) return; disposed = true; if (clockTimer !== null) view.clearInterval?.(clockTimer); for (const id of timers) view.clearTimeout(id); timers.clear(); root.removeEventListener('keydown', closeLedger); root.remove(); }};
}

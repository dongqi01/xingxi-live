// 深海灯塔 · 弹幕闯关 (2026-11-18, 播主：「看下这种画面你觉得做我们直播间怎么样？」→「阔以」). A vertical climb for the 9:16
// stage: 阿鲸's submarine climbs the lighthouse one row per turn. Every TURN_MS the room's votes pick the column of the next
// row (「1/左」「2/中」「3/右」); nobody voting, she picks a safe one herself, so an empty room still sees a show.
// A pearl on the platform scores, a crab or an empty column costs a life (she stays on her row). Row GOAL lights the lamp.
// Local and deterministic like tide-game.js: no network, no gifts, no prizes. Votes never cost anything.
const COLS = 3, COL_NAMES = ['左', '中', '右'], CHECKPOINT = 10, VIEW_BELOW = 2, VIEW_ABOVE = 7, MAX_PILOTS = 3;
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function seedValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value >>> 0;
  if (typeof value === 'string' && value.length <= 256) { let hash = 2166136261; for (const char of value) { hash ^= char.codePointAt(0); hash = Math.imul(hash, 16777619); } return hash >>> 0; }
  throw new TypeError('游戏 seed 需为有限数字或不超过 256 字的字符串。');
}
// The row layout comes from (seed, row) alone, so any row can be rebuilt without keeping the whole tower.
function rowRandom(seed, row) {
  let state = (seed ^ Math.imul(row + 1, 0x9E3779B1)) >>> 0;
  return () => { let v = state += 0x6D2B79F5; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}

/** 「1」「左」「往左」「跳左」「3号」… → 0 / 1 / 2, anything else null (ordinary chat never steers). */
export function parseLighthouseVote(text) {
  if (typeof text !== 'string' || text.length > 20) return null;
  const command = text.trim().normalize('NFKC').replace(/[!！。.~～]+$/u, '').trim();
  const digit = /^([123])(?:号|号位)?$/u.exec(command);
  if (digit) return Number(digit[1]) - 1;
  const word = /^(?:往|向|去|跳|跳到)?(左|中|右)(?:边|间|面)?$/u.exec(command);
  return word ? COL_NAMES.indexOf(word[1]) : null;
}

/** Row `index` of the tower: platform columns, the pearl's column and the crab's column (-1 for none). */
export function lighthouseRow(seed, index, goal) {
  if (index <= 0 || index % CHECKPOINT === 0 || index >= goal) return {i: index, p: [0, 1, 2], pearl: index > 0 && index < goal ? 1 : -1, crab: -1};
  const rnd = rowRandom(seed, index), hard = index / goal;
  const count = rnd() < .45 + hard * .2 ? 1 : 2;
  const first = Math.floor(rnd() * COLS), second = (first + 1 + Math.floor(rnd() * 2)) % COLS;
  const p = (count === 1 ? [first] : [first, second]).sort((a, b) => a - b);
  let pearl = -1, crab = -1;
  if (p.length === 2 && rnd() < .3 + hard * .3) { crab = p[Math.floor(rnd() * 2)]; pearl = p.find(c => c !== crab); }
  else if (rnd() < .6) pearl = p[Math.floor(rnd() * p.length)];
  return {i: index, p, pearl, crab};
}

/** 阿鲸's own pick: a pearl without a crab, then any safe platform, staying put when it is as good. */
export function chooseLighthouseColumn(row, current = 1) {
  const safe = row.p.filter(c => c !== row.crab);
  const pool = safe.length ? safe : row.p;
  return [...pool].sort((a, b) => (b === row.pearl) - (a === row.pearl) || Math.abs(a - current) - Math.abs(b - current) || a - b)[0];
}

export function createLighthouseGame(options = {}) {
  let seed = seedValue(options.seed ?? '鲸隙-深海灯塔');
  const goal = Math.round(clamp(finite(options.goal, 30), 5, 200));
  const turnMs = Math.round(clamp(finite(options.turnMs, 2400), 800, 10000));
  const initialLives = Math.round(clamp(finite(options.lives, 3), 1, 9));
  const maxVoters = Math.round(clamp(finite(options.maxVoters, 2000), 1, 5000));
  let roundId = 0, status = 'ready', elapsedMs = 0, turnLeft = turnMs, turn = 0, row = 0, col = 1, lives = initialLives, pearls = 0, score = 0;
  let votes = new Map(), names = new Map(), leaders = new Map(), move = null, moveSerial = 0, pilots = [], control = 'auto', result = null, events = [], eventSerial = 0;
  const counts = () => { const out = [0, 0, 0]; for (const value of votes.values()) out[value]++; return out; };
  const at = () => Math.round(elapsedMs) / 1000;
  function event(type, detail = {}) { events.push({id: `${roundId}:${++eventSerial}`, type, time: at(), ...detail}); if (events.length > 24) events.shift(); }
  function finish(reason) {
    if (status === 'finished') return;
    status = 'finished'; result = {reason, row, pearls, score, elapsed: at()};
    event('round-end', {reason, row, pearls, score});
  }
  function resolveTurn() {
    turn++;
    const tally = counts(), most = Math.max(...tally), winners = [0, 1, 2].filter(c => tally[c] === most);
    const next = lighthouseRow(seed, row + 1, goal);
    let target;
    if (most > 0 && winners.length === 1) { target = winners[0]; control = 'audience'; }
    else if (most > 0) { target = winners.includes(chooseLighthouseColumn(next, col)) ? chooseLighthouseColumn(next, col) : winners.includes(col) ? col : winners[0]; control = 'audience'; }
    else { target = chooseLighthouseColumn(next, col); control = 'auto'; }
    pilots = [];
    if (control === 'audience') {
      for (const [user, choice] of votes) {
        if (choice !== target) continue;
        const name = names.get(user);
        const entry = leaders.get(user) ?? {name: name || '', count: 0}; entry.count++; if (name) entry.name = name;
        leaders.delete(user); leaders.set(user, entry); while (leaders.size > 500) leaders.delete(leaders.keys().next().value);
        if (name && pilots.length < MAX_PILOTS) pilots.push(name);
      }
    }
    votes.clear(); names.clear();
    const from = [row, col];
    let outcome;
    if (!next.p.includes(target)) { lives--; outcome = 'fall'; }
    else if (target === next.crab) { lives--; row = next.i; col = target; outcome = 'crab'; }
    else { row = next.i; col = target; if (target === next.pearl) { pearls++; score += 10; outcome = 'pearl'; } else outcome = 'land'; }
    if (outcome !== 'fall' && outcome !== 'crab') score += 2;
    move = {id: `${roundId}-${++moveSerial}`, from, to: [next.i, target], result: outcome, at: at(), votes: tally, control};
    event('move', {result: outcome, row, col, target, control});
    if (outcome !== 'fall' && row % CHECKPOINT === 0 && row > 0 && row < goal) event('checkpoint', {row});
    if (lives <= 0) finish('out-of-lives');
    else if (row >= goal) finish('lit');
  }
  const game = {
    kind: 'lighthouse',
    start() { if (status === 'finished') game.reset(); if (status === 'ready' || status === 'paused') { status = 'running'; event('start'); } return game.getState(); },
    pause() { if (status === 'running') { status = 'paused'; event('pause'); } return game.getState(); },
    resume() { if (status === 'paused') { status = 'running'; event('resume'); } return game.getState(); },
    reset(value = {}) {
      const replacement = typeof value === 'object' && value !== null ? value.seed : value;
      if (replacement !== undefined) seed = seedValue(replacement);
      roundId++; status = 'ready'; elapsedMs = 0; turnLeft = turnMs; turn = 0; row = 0; col = 1; lives = initialLives; pearls = 0; score = 0;
      votes = new Map(); names = new Map(); leaders = new Map(); move = null; moveSerial = 0; pilots = []; control = 'auto'; result = null; events = []; eventSerial = 0;
      event('ready'); return game.getState();
    },
    /** One viewer's vote for this turn; the last one counts. `name` is shown when their column wins. */
    vote(input = {}) {
      const {userId, text, name} = input && typeof input === 'object' ? input : {};
      if (status !== 'running') return {accepted: false, reason: status === 'paused' ? 'paused' : 'inactive'};
      const choice = parseLighthouseVote(text);
      if (choice === null) return {accepted: false, reason: 'not-a-column'};
      const user = typeof userId === 'string' ? userId.trim() : typeof userId === 'number' && Number.isFinite(userId) ? String(userId) : '';
      if (!user || user.length > 128) return {accepted: false, reason: 'invalid-user'};
      const replaced = votes.has(user);
      if (!replaced && votes.size >= maxVoters) return {accepted: false, reason: 'window-full'};
      votes.set(user, choice);
      if (typeof name === 'string' && name.trim()) names.set(user, name.trim().slice(0, 16));
      return {accepted: true, column: choice, replaced, voteCounts: counts()};
    },
    update(dt) {
      if (status !== 'running') return game.getState();
      let ms = clamp(finite(dt, 0), 0, .25) * 1000;
      while (ms > 0 && status === 'running') {
        const step = Math.min(ms, turnLeft); ms -= step; elapsedMs += step; turnLeft -= step;
        if (turnLeft <= 0) { turnLeft += turnMs; resolveTurn(); }
      }
      return game.getState();
    },
    getState() {
      const rows = [];
      for (let i = Math.max(0, row - VIEW_BELOW); i <= Math.min(goal, row + VIEW_ABOVE); i++) {
        const r = lighthouseRow(seed, i, goal);
        // Collected pearls are gone: rows below her and her own row show no pearl once she has been there.
        rows.push(i <= row ? {...r, pearl: -1} : r);
      }
      const board = [...leaders.values()].filter(e => e.name).sort((a, b) => b.count - a.count).slice(0, 3).map(e => ({name: e.name, count: e.count}));
      return {kind: 'lighthouse', roundId, status, active: status === 'running', row, col, goal, checkpoint: CHECKPOINT, lives, maxLives: initialLives, pearls, score,
        turn, turnMs, turnRemaining: Math.max(0, Math.round(turnLeft)) / 1000, elapsed: at(), control, voteCounts: counts(), voters: votes.size,
        rows, move: move && {...move, from: [...move.from], to: [...move.to], votes: [...move.votes]}, pilots: [...pilots], leaders: board,
        roundResult: result && {...result}, events: events.map(e => ({...e}))};
    },
  };
  game.reset(); return game;
}

// 阿鲸's game commentary: a few lines per moment, rotated so the same one does not come back twice in a row.
// `{who}` is a pilot's name (shown names only, already cleaned by the bridge and the frame sanitizer).
export const LIGHTHOUSE_LINES = Object.freeze({
  start: ['深海灯塔开张！弹幕发1、2、3，带本鲸往上跳。', '潜艇点火！发1左、2中、3右，你们说往哪跳本鲸就往哪跳。', '第一关，爬灯塔。带路的海友本鲸记名字的哦。'],
  crab: ['哎哟，被螃蟹夹了一口！', '谁带的路？这螃蟹记仇的。', '螃蟹！本鲸的潜艇凹进去一块。', '夹到了夹到了，下次看准再喊。'],
  fall: ['扑了个空，潜艇差点散架。', '那格是空的呀，本鲸又掉回来了。', '空的！带路的海友罚你多发两句弹幕。'],
  pearl: ['又一颗珍珠，本鲸发财了。', '珍珠到手，叮。', '这颗珍珠好圆，收下了。'],
  pilot: ['{who}带路带得好！', '跟着{who}走，稳了。', '{who}眼神真好。'],
  auto: ['没人带路，本鲸自己跳。', '你们不说话，本鲸就自己挑了啊。'],
  checkpoint: ['又一层窗户亮了，接着往上！', '这一层点亮了，离灯顶不远了。'],
  lit: ['灯塔点亮啦！谢谢各位领航员。', '亮了亮了！整片海都看得见咱们的灯。'],
  out: ['潜艇没电了……本鲸先充个电，下一局再来。', '三条命用完了，这关先记账，下一局翻盘。'],
});
export function createLighthouseCommentary({minGapMs = 5000, now = () => Date.now()} = {}) {
  const last = new Map(); let spokeAt = -Infinity, moves = 0;
  const pick = (kind, who = '') => {
    const pool = LIGHTHOUSE_LINES[kind]; if (!pool?.length) return null;
    let index = (last.get(kind) ?? -1) + 1 + Math.floor(Math.random() * Math.max(1, pool.length - 1)); index %= pool.length;
    if (pool.length > 1 && index === last.get(kind)) index = (index + 1) % pool.length;
    last.set(kind, index); return pool[index].replace('{who}', who);
  };
  return {
    /** The line for this new event, or null: big moments always, little ones only when she has been quiet a while. */
    line(event, state) {
      if (!event) return null;
      const t = now(), quiet = t - spokeAt >= minGapMs;
      let kind = null, emotion = 'happy', who = '';
      if (event.type === 'start') kind = 'start';
      else if (event.type === 'round-end') { kind = event.reason === 'lit' ? 'lit' : 'out'; emotion = event.reason === 'lit' ? 'happy' : 'sad'; }
      else if (event.type === 'checkpoint') kind = 'checkpoint';
      else if (event.type === 'move') {
        moves++;
        if (event.result === 'crab' || event.result === 'fall') { kind = event.result; emotion = 'surprised'; }
        else if (!quiet) return null;
        else if (state?.pilots?.length && moves % 3 === 0) { kind = 'pilot'; who = state.pilots[0]; }
        else if (event.result === 'pearl' && moves % 2 === 0) kind = 'pearl';
        else if (event.control === 'auto' && moves % 4 === 0) kind = 'auto';
      }
      if (!kind) return null;
      const text = pick(kind, who); if (!text) return null;
      spokeAt = t; return {text, emotion, voiceStyle: emotion === 'sad' ? 'gentle' : 'lively'};
    },
  };
}

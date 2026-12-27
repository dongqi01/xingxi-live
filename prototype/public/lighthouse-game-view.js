// 深海灯塔 · 弹幕闯关 on a 9:16 canvas (public/lighthouse-game.js). Original vector drawing plus 阿鲸's own head in the
// porthole (art/lighthouse/ajing-head.png, ajing-dizzy.png). Kept inside the Douyin safe area: 14 % at each side, the
// top ~9 % for the room bar, the bottom ~30 % for comments (only scenery there). The view animates each jump itself
// from `state.move`, so 10 frames a second from the director are enough for a smooth climb.
const COL_X = [.30, .50, .70], COL_NAMES = ['左', '中', '右'], JUMP_MS = 620, SHOW_MS = 1500;
const num = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, num(value, min)));
const now = () => globalThis.performance?.now?.() ?? Date.now();
const ease = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
const FONT = '"ZCOOL KuaiLe","Microsoft YaHei","PingFang SC",sans-serif';

function loadImage(src) {
  if (typeof Image !== 'function') return null;
  const img = new Image(); img.decoding = 'async'; img.src = src; return img;
}

export function mountLighthouseGame(canvas, game, {autoUpdate = true, interactive = true, onState = () => {}, voterId = 'local-viewer', assetBase = '/art/lighthouse/'} = {}) {
  const ctx = canvas?.getContext?.('2d');
  if (!ctx || typeof game?.getState !== 'function') throw new Error('深海灯塔需要 Canvas 2D 和游戏状态接口。');
  const head = loadImage(assetBase + 'ajing-head.png'), dizzy = loadImage(assetBase + 'ajing-dizzy.png');
  let W = 405, H = 720, ratio = 1, disposed = false, raf = 0, lastUpdate = null, lastRound = null;
  let cam = 0, camFrom = 0, camTo = 0, camAt = 0, jump = null, lastMoveId = null, shake = 0, flashes = [], banner = null, lastCheckpointEvent = null;
  const seen = new Set();
  const particles = Array.from({length: 46}, (_, i) => ({x: (i * 97 % 100) / 100, y: (i * 61 % 100) / 100, r: .6 + (i % 5) * .45, s: .004 + (i % 7) * .0016, p: i}));
  const jellies = [{x: .16, row: 3.4, s: 1}, {x: .83, row: 7.6, s: .8}, {x: .2, row: 13.2, s: .9}, {x: .78, row: 18.5, s: 1.1}, {x: .24, row: 24.4, s: .85}, {x: .8, row: 28.6, s: 1}];

  // --- drawing helpers -------------------------------------------------------------------------------------------
  function rr(x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function text(value, x, y, size, color, align = 'left', weight = 700, stroke = null) {
    ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
    if (stroke) { ctx.lineWidth = Math.max(2, size * .18); ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.strokeText(String(value), x, y); }
    ctx.fillStyle = color; ctx.fillText(String(value), x, y);
  }
  function glow(x, y, r, color, alpha = 1) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
  }
  const rowH = () => H * .145;
  const colX = c => W * COL_X[clamp(c, 0, 2)];
  // Her row sits at 66 % of the height; the next two rows are in clear view, older ones fade under the HUD.
  const rowY = r => H * .66 - (r - cam) * rowH();

  function background(time, state) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#04122e'); g.addColorStop(.45, '#0a2a5c'); g.addColorStop(1, '#0d3d6b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // light from the surface
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const x = W * (.18 + i * .22) + Math.sin(time * .0003 + i) * W * .03;
      const beam = ctx.createLinearGradient(x, 0, x + W * .1, H * .8); beam.addColorStop(0, 'rgba(120,190,255,.10)'); beam.addColorStop(1, 'rgba(120,190,255,0)');
      ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(x - W * .03, 0); ctx.lineTo(x + W * .05, 0); ctx.lineTo(x + W * .2, H * .85); ctx.lineTo(x - W * .02, H * .85); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // the lighthouse tower she is climbing, behind the platforms; its windows light at each floor she passes
    const goal = num(state.goal, 30), base = rowY(-1.2), top = rowY(goal - .2), tw = W * .30;
    const tg = ctx.createLinearGradient(W / 2 - tw / 2, 0, W / 2 + tw / 2, 0);
    tg.addColorStop(0, '#0b1f40'); tg.addColorStop(.5, '#16335e'); tg.addColorStop(1, '#0b1f40');
    ctx.fillStyle = tg; ctx.beginPath(); ctx.moveTo(W / 2 - tw / 2, base); ctx.lineTo(W / 2 - tw * .36, top); ctx.lineTo(W / 2 + tw * .36, top); ctx.lineTo(W / 2 + tw / 2, base); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(140,180,230,.13)'; ctx.lineWidth = 1;
    const course = rowH() / 3;
    for (let k = 0, y = base; y > Math.max(top, -course); k++, y -= course) {
      if (y > H + course) continue;
      ctx.beginPath(); ctx.moveTo(W / 2 - tw * .46, y); ctx.lineTo(W / 2 + tw * .46, y); ctx.stroke();
      for (let j = -2; j <= 2; j++) { const jx = W / 2 + (j + (k % 2) * .5) * tw * .2; ctx.beginPath(); ctx.moveTo(jx, y); ctx.lineTo(jx, y - course); ctx.stroke(); }
    }
    ctx.fillStyle = 'rgba(160,200,255,.07)'; ctx.fillRect(W / 2 - tw * .46, top, tw * .06, base - top);
    for (let f = 5; f < goal; f += 10) {
      const y = rowY(f), lit = num(state.row) >= f + 5 || state.roundResult?.reason === 'lit';
      if (y < -30 || y > H + 30) continue;
      rr(W / 2 - W * .022, y - W * .035, W * .044, W * .07, W * .02); ctx.fillStyle = lit ? '#ffd98a' : '#0a1830'; ctx.fill();
      if (lit) glow(W / 2, y, W * .09, 'rgba(255,214,130,.55)');
    }
    // far kelp at the sides (parallax: half speed)
    const drift = cam * rowH() * .5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const side = i % 2, x0 = side ? W * (.9 + (i % 3) * .035) : W * (.04 + (i % 3) * .035);
      const y0 = ((i * H * .41 + drift) % (H * 1.4)) - H * .05, len = H * (.22 + (i % 3) * .06);
      ctx.strokeStyle = ['rgba(40,120,120,.45)', 'rgba(60,90,160,.45)', 'rgba(30,140,110,.4)'][i % 3]; ctx.lineWidth = W * .016;
      ctx.beginPath(); ctx.moveTo(x0, y0);
      for (let k = 1; k <= 6; k++) ctx.lineTo(x0 + Math.sin(time * .0012 + k * .9 + i) * W * .02, y0 - len * k / 6);
      ctx.stroke();
    }
    // glowing corals fixed to the tower's sides, every few rows
    for (let r = -1; r <= num(state.goal, 30); r += 2) {
      const y = rowY(r + .4); if (y < -60 || y > H + 60) continue;
      const left = r % 4 === 1;
      coral(left ? W * .07 : W * .93, y, .8 + ((r * 7) % 5) * .1, ['#47e0ff', '#ff6fb5', '#b07bff', '#5cffc8'][((r + 9) * 3) % 4], time, left ? 1 : -1);
    }
    // the seabed under the first row
    const bed = rowY(-.35);
    if (bed < H + 40) {
      const sg = ctx.createLinearGradient(0, bed, 0, H); sg.addColorStop(0, '#16446a'); sg.addColorStop(1, '#0a2747');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(0, bed + H * .02);
      for (let k = 0; k <= 8; k++) ctx.lineTo(W * k / 8, bed + Math.sin(k * 1.7) * H * .012);
      ctx.lineTo(W, H + 10); ctx.lineTo(0, H + 10); ctx.closePath(); ctx.fill();
      coral(W * .2, bed + H * .01, 1.2, '#ff7a6b', time, 1); coral(W * .8, bed + H * .015, 1.1, '#47e0ff', time, -1); coral(W * .62, bed + H * .02, .7, '#ffd36b', time, 1);
    }
    // plankton
    ctx.fillStyle = 'rgba(190,230,255,.55)';
    for (const p of particles) {
      const y = ((p.y * H - time * p.s * 6 + cam * rowH() * .3) % H + H) % H, x = p.x * W + Math.sin(time * .001 + p.p) * 4;
      ctx.globalAlpha = .25 + .35 * Math.sin(time * .002 + p.p) ** 2; ctx.beginPath(); ctx.arc(x, y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function coral(x, y, s, color, time, dir) {
    // a branching fan coral with round glowing tips
    const sway = Math.sin(time * .0013 + x * .05) * .08;
    glow(x, y - H * .05 * s, W * .14 * s, color + '55');
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = 'round';
    const branch = (bx, by, ang, len, depth) => {
      const ex = bx + Math.sin(ang + sway) * len, ey = by - Math.cos(ang + sway) * len;
      ctx.lineWidth = Math.max(1.2, W * .007 * s * depth); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
      if (depth <= 1) { ctx.beginPath(); ctx.arc(ex, ey, W * .006 * s + 1, 0, Math.PI * 2); ctx.fill(); return; }
      branch(ex, ey, ang - .45 * dir, len * .72, depth - 1); branch(ex, ey, ang + .35 * dir, len * .68, depth - 1);
    };
    branch(x, y, .1 * dir, W * .045 * s, 4);
  }

  function jelly(x, y, s, time) {
    const r = W * .045 * s, bob = Math.sin(time * .0015 + x) * r * .25;
    glow(x, y + bob, r * 2.4, 'rgba(255,150,230,.35)');
    ctx.fillStyle = 'rgba(255,190,240,.85)'; ctx.beginPath(); ctx.ellipse(x, y + bob, r, r * .8, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,200,245,.6)'; ctx.lineWidth = 1.4;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(x + i * r * .35, y + bob); ctx.quadraticCurveTo(x + i * r * .35 + Math.sin(time * .003 + i) * r * .3, y + bob + r * 1.1, x + i * r * .3, y + bob + r * 1.9); ctx.stroke(); }
  }

  function platform(x, y, w, wide = false) {
    const h = H * .026;
    // drips under the slab
    ctx.fillStyle = 'rgba(120,150,120,.55)';
    for (let i = 0; i < (wide ? 9 : 4); i++) { const dx = x - w / 2 + w * (i + .5) / (wide ? 9 : 4); ctx.beginPath(); ctx.moveTo(dx - 3, y + h); ctx.lineTo(dx, y + h + 6 + (i % 3) * 4); ctx.lineTo(dx + 3, y + h); ctx.fill(); }
    rr(x - w / 2, y, w, h, h * .4); ctx.fillStyle = '#c9c39a'; ctx.fill();
    rr(x - w / 2, y, w, h * .42, h * .3); ctx.fillStyle = '#9fd3c0'; ctx.fill();   // mossy top
    rr(x - w / 2, y + h * .55, w, h * .35, h * .15); ctx.fillStyle = '#b8873d'; ctx.fill(); // brass band
    ctx.fillStyle = '#ffe2a0';
    for (let i = 0; i < (wide ? 6 : 2); i++) { const dx = x - w / 2 + w * (i + .5) / (wide ? 6 : 2); ctx.beginPath(); ctx.arc(dx, y + h * .72, h * .1, 0, Math.PI * 2); ctx.fill(); }
  }

  function pearl(x, y, time) {
    const bob = Math.sin(time * .004 + x) * 3;
    glow(x, y + bob, W * .05, 'rgba(255,250,230,.75)');
    const g = ctx.createRadialGradient(x - 3, y + bob - 3, 1, x, y + bob, W * .018); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#e9e2ff');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y + bob, W * .018, 0, Math.PI * 2); ctx.fill();
  }

  function crab(x, y, time) {
    const s = W * .045, snap = Math.sin(time * .008) * .25;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#e8473a';
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(side * s * 1.05, -s * .55); ctx.rotate(side * (.4 + snap));
      ctx.beginPath(); ctx.ellipse(0, 0, s * .38, s * .28, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffb3a8'; ctx.beginPath(); ctx.moveTo(side * s * .1, -s * .05); ctx.lineTo(side * s * .42, -s * .05); ctx.lineTo(side * s * .1, s * .08); ctx.fill(); ctx.fillStyle = '#e8473a';
      ctx.restore();
      for (let l = 0; l < 3; l++) { ctx.strokeStyle = '#c4362c'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(side * s * .5, -s * .1 + l * s * .14); ctx.lineTo(side * s * .95, s * .1 + l * s * .14); ctx.stroke(); }
    }
    const body = ctx.createRadialGradient(-s * .2, -s * .5, 2, 0, -s * .35, s * .8); body.addColorStop(0, '#ff7a5c'); body.addColorStop(1, '#d33a2f');
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, -s * .35, s * .72, s * .5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(side * s * .24, -s * .82, s * .14, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#222'; for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(side * s * .24 + 1, -s * .8, s * .07, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = '#7a1d18'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, -s * .3, s * .16, .2, Math.PI - .2); ctx.stroke();
    ctx.restore();
  }

  function submarine(x, y, time, hurt, tilt = 0) {
    const s = W * .072;
    ctx.save(); ctx.translate(x, y - s * .9 + Math.sin(time * .004) * 2); ctx.rotate(tilt);
    // propeller and fin
    ctx.fillStyle = '#9b6a2b'; ctx.beginPath(); ctx.moveTo(-s * .95, -s * .15); ctx.lineTo(-s * 1.3, -s * .45 + Math.sin(time * .03) * s * .2); ctx.lineTo(-s * 1.3, s * .15 - Math.sin(time * .03) * s * .2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c8954a'; ctx.beginPath(); ctx.moveTo(-s * .2, -s * .9); ctx.lineTo(s * .25, -s * .9); ctx.lineTo(s * .1, -s * 1.15); ctx.lineTo(-s * .15, -s * 1.15); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#c8954a'; ctx.lineWidth = s * .08; ctx.beginPath(); ctx.moveTo(s * .05, -s * 1.15); ctx.lineTo(s * .05, -s * 1.35); ctx.lineTo(s * .25, -s * 1.35); ctx.stroke();
    // body
    const body = ctx.createRadialGradient(-s * .35, -s * .45, s * .1, 0, 0, s * 1.05); body.addColorStop(0, '#fff1c8'); body.addColorStop(.55, '#e7c27c'); body.addColorStop(1, '#a8772f');
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 0, s * 1.0, s * .9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a5e22'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#8a5e22'; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * s * .86, Math.sin(a) * s * .76, s * .035, 0, Math.PI * 2); ctx.fill(); }
    // porthole with 阿鲸
    const pr = s * .58;
    ctx.fillStyle = '#c8954a'; ctx.beginPath(); ctx.arc(s * .12, -s * .02, pr + s * .1, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(s * .12, -s * .02, pr, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#9fd6ff'; ctx.fillRect(s * .12 - pr, -s * .02 - pr, pr * 2, pr * 2);
    const face = hurt && dizzy?.complete && dizzy.naturalWidth ? dizzy : head?.complete && head.naturalWidth ? head : null;
    if (face) ctx.drawImage(face, s * .12 - pr * 1.05, -s * .02 - pr * 1.0, pr * 2.1, pr * 2.1);
    const shine = ctx.createLinearGradient(0, -pr, 0, pr); shine.addColorStop(0, 'rgba(255,255,255,.35)'); shine.addColorStop(.4, 'rgba(255,255,255,0)');
    ctx.fillStyle = shine; ctx.fillRect(s * .12 - pr, -s * .02 - pr, pr * 2, pr * 2);
    ctx.restore();
    ctx.strokeStyle = '#7b5219'; ctx.lineWidth = s * .06; ctx.beginPath(); ctx.arc(s * .12, -s * .02, pr, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function lamp(x, y, lit, time) {
    // the lamp room at the top of the tower: glass orbs that light when she arrives
    const s = W * .06;
    ctx.fillStyle = '#2b3d5c'; rr(x - s * 1.4, y - s * .3, s * 2.8, s * .6, s * .2); ctx.fill();
    const orbs = [[-1, -.9], [0, -1.35], [1, -.9], [-.5, -.5], [.5, -.5]];
    for (const [ox, oy] of orbs) {
      const cx = x + ox * s * .9, cy = y + oy * s;
      if (lit) glow(cx, cy, s * 2.2, 'rgba(120,230,255,.55)', .8 + .2 * Math.sin(time * .004 + ox));
      const g = ctx.createRadialGradient(cx - s * .15, cy - s * .15, 1, cx, cy, s * .55);
      g.addColorStop(0, lit ? '#e8fdff' : '#6d8fb0'); g.addColorStop(1, lit ? '#3fc8f0' : '#24405f');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, s * .5, 0, Math.PI * 2); ctx.fill();
    }
  }

  // --- HUD -------------------------------------------------------------------------------------------------------
  function pill(x, y, w, h, fill, stroke) { rr(x, y, w, h, h / 2); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); } }
  function hud(state, time) {
    const L = W * .14, R = W * .86, f = W * .04;
    const scrim = ctx.createLinearGradient(0, 0, 0, H * .36);
    scrim.addColorStop(0, 'rgba(3,12,32,.95)'); scrim.addColorStop(.62, 'rgba(3,12,32,.78)'); scrim.addColorStop(1, 'rgba(3,12,32,0)');
    ctx.fillStyle = scrim; ctx.fillRect(0, 0, W, H * .36);
    text('深海灯塔', L, H * .105, f * 1.5, '#ffffff', 'left', 800, 'rgba(4,18,46,.8)');
    ctx.font = `800 ${f * 1.5}px ${FONT}`; const titleW = num(ctx.measureText?.('深海灯塔')?.width, f * 6);
    text('第一关', L + titleW + f * .4, H * .108, f * .78, '#a9d4ff', 'left', 700);
    // lives, and pearls just under them
    const lives = clamp(state.lives ?? 3, 0, 9), maxLives = clamp(state.maxLives ?? 3, 1, 9);
    for (let i = 0; i < maxLives; i++) heart(R - W * .02 - i * W * .045, H * .104, W * .019, i < lives);
    pill(L, H * .158, W * .2, H * .034, 'rgba(8,24,54,.75)', 'rgba(150,200,255,.35)');
    glow(L + W * .03, H * .175, W * .03, 'rgba(255,250,230,.7)');
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(L + W * .03, H * .175, W * .012, 0, Math.PI * 2); ctx.fill();
    text(`珍珠 ${num(state.pearls)}`, L + W * .055, H * .176, f * .78, '#ffffff', 'left', 800);
    // height meter
    const goal = num(state.goal, 30), row = clamp(state.row, 0, goal);
    pill(L, H * .135, R - L, H * .014, 'rgba(8,24,54,.75)');
    const fill = ctx.createLinearGradient(L, 0, R, 0); fill.addColorStop(0, '#47c6ff'); fill.addColorStop(1, '#ffe08a');
    rr(L, H * .135, (R - L) * Math.max(.04, row / goal), H * .014, H * .007); ctx.fillStyle = fill; ctx.fill();
    for (let c = num(state.checkpoint, 10); c < goal; c += num(state.checkpoint, 10)) { ctx.fillStyle = row >= c ? '#ffe08a' : 'rgba(200,220,255,.45)'; ctx.fillRect(L + (R - L) * c / goal - 1, H * .132, 2, H * .02); }
    text(`${row} / ${goal} 层`, R, H * .176, f * .78, '#cfe6ff', 'right', 700);
    // votes: one pill per column, right above the columns
    const counts = Array.isArray(state.voteCounts) ? state.voteCounts : [0, 0, 0], total = counts.reduce((a, b) => a + num(b), 0);
    const best = Math.max(...counts.map(n => num(n)));
    for (let c = 0; c < 3; c++) {
      const x = colX(c), w = W * .17, y = H * .2, h = H * .052, lead = total > 0 && num(counts[c]) === best;
      pill(x - w / 2, y, w, h, lead ? 'rgba(255,214,120,.95)' : 'rgba(8,24,54,.78)', lead ? '#fff0c4' : 'rgba(150,200,255,.4)');
      text(`${c + 1} ${COL_NAMES[c]}`, x, y + h * .36, f * .95, lead ? '#3b2608' : '#ffffff', 'center', 800);
      text(`${num(counts[c])} 票`, x, y + h * .74, f * .68, lead ? '#5c3b0c' : '#a9c8ee', 'center', 700);
    }
    // turn timer
    const left = clamp(num(state.turnRemaining) / (num(state.turnMs, 2400) / 1000), 0, 1);
    rr(W * .22, H * .26, W * .56, H * .007, H * .0035); ctx.fillStyle = 'rgba(8,24,54,.7)'; ctx.fill();
    rr(W * .22, H * .26, W * .56 * left, H * .007, H * .0035); ctx.fillStyle = left < .3 ? '#ff9a7a' : '#7fd6ff'; ctx.fill();
    const pilots = Array.isArray(state.pilots) ? state.pilots.filter(n => typeof n === 'string' && n).slice(0, 3) : [];
    const line = state.status !== 'running' ? '' : time < (banner?.until ?? 0) ? banner.text
      : pilots.length ? `${pilots.join('、')} 带路！` : state.control === 'auto' && state.turn > 0 ? '没人带路，本鲸自己跳～' : '弹幕发 1 / 2 / 3 带阿鲸往上跳';
    if (line) text(line, W / 2, H * .288, f * .9, '#ffe9b0', 'center', 800, 'rgba(4,18,46,.85)');
  }
  function heart(x, y, s, full) {
    ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.moveTo(0, s * .55); ctx.bezierCurveTo(-s * 1.2, -s * .25, -s * .5, -s, 0, -s * .42); ctx.bezierCurveTo(s * .5, -s, s * 1.2, -s * .25, 0, s * .55);
    ctx.fillStyle = full ? '#ff6b8a' : 'rgba(150,170,200,.35)'; ctx.fill(); ctx.restore();
  }
  function overlay(state, time) {
    if (state.status === 'running') return;
    const finished = state.status === 'finished', lit = state.roundResult?.reason === 'lit';
    ctx.fillStyle = 'rgba(3,12,32,.55)'; ctx.fillRect(0, 0, W, H);
    const x = W * .15, y = H * .33, w = W * .7, h = H * .26;
    rr(x, y, w, h, W * .05); ctx.fillStyle = 'rgba(10,30,66,.94)'; ctx.fill(); ctx.strokeStyle = lit ? '#ffe08a' : 'rgba(150,200,255,.5)'; ctx.lineWidth = 2; ctx.stroke();
    const f = W * .045;
    const title = finished ? (lit ? '灯塔点亮啦！' : '潜艇没电了') : state.status === 'paused' ? '暂停一下' : '深海灯塔 · 第一关';
    text(title, W / 2, y + h * .2, f * 1.4, lit ? '#ffe08a' : '#ffffff', 'center', 800);
    const detail = finished ? `爬到第 ${num(state.roundResult?.row ?? state.row)} 层 · 珍珠 ${num(state.roundResult?.pearls ?? state.pearls)} 颗` : '帮阿鲸爬上灯塔，把灯点亮';
    text(detail, W / 2, y + h * .42, f * .85, '#cfe6ff', 'center', 700);
    const board = Array.isArray(state.leaders) ? state.leaders.slice(0, 3) : [];
    if (finished && board.length) text(`领航员：${board.map(e => `${e.name}×${num(e.count)}`).join('  ')}`.slice(0, 30), W / 2, y + h * .62, f * .72, '#ffe9b0', 'center', 700);
    else text('弹幕发 1 / 2 / 3 选往哪跳', W / 2, y + h * .62, f * .78, '#ffe9b0', 'center', 700);
    text(interactive ? (finished ? '点一下再来一局' : '点一下开始') : '等阿鲸开局', W / 2, y + h * .84, f * .68, '#8fb3dd', 'center', 600);
  }

  // --- frame -----------------------------------------------------------------------------------------------------
  function render(timestamp = now()) {
    if (disposed) return null;
    const time = num(timestamp, now()), state = game.getState() ?? {};
    if (lastRound !== state.roundId) { lastRound = state.roundId; cam = camFrom = camTo = num(state.row); jump = null; lastMoveId = null; flashes = []; banner = null; seen.clear(); }
    const move = state.move && typeof state.move === 'object' ? state.move : null;
    if (move && move.id !== lastMoveId) {
      lastMoveId = move.id;
      const from = Array.isArray(move.from) ? move.from : [state.row, state.col], to = Array.isArray(move.to) ? move.to : [state.row, state.col];
      jump = {from, to, result: move.result, born: time};
      camFrom = cam; camTo = move.result === 'fall' ? num(from[0]) : num(to[0]); camAt = time;
      if (move.result === 'pearl') flashes.push({kind: 'pearl', col: to[1], row: to[0], born: time + JUMP_MS * .8});
      if (move.result === 'crab') { flashes.push({kind: 'crab', col: to[1], row: to[0], born: time + JUMP_MS * .8}); }
      if (move.result === 'fall') flashes.push({kind: 'fall', col: to[1], row: to[0], born: time + JUMP_MS * .5});
    }
    for (const e of Array.isArray(state.events) ? state.events : []) {
      if (!e || seen.has(e.id)) continue; seen.add(e.id);
      if (e.type === 'checkpoint' && e.id !== lastCheckpointEvent && num(state.elapsed) - num(e.time) < 2.5) { lastCheckpointEvent = e.id; banner = {text: `第 ${Math.round(num(e.row) / num(state.checkpoint, 10))} 层窗户亮了！`, until: time + 2200}; }
    }
    if (seen.size > 200) seen.clear();
    const camT = clamp((time - camAt) / (JUMP_MS + 120), 0, 1); cam = camFrom + (camTo - camFrom) * ease(camT);
    if (!jump && cam !== num(state.row) && camT >= 1) cam = camFrom = camTo = num(state.row);

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const hurtFlash = flashes.find(f => (f.kind === 'crab' || f.kind === 'fall') && time >= f.born && time - f.born < 300);
    if (hurtFlash) ctx.translate(Math.sin(time * .09) * 4, 0);
    background(time, state);
    for (const j of jellies) { const y = rowY(j.row); if (y > -60 && y < H + 60) jelly(W * j.x, y, j.s, time); }
    const goal = num(state.goal, 30);
    for (const r of Array.isArray(state.rows) ? state.rows : []) {
      const y = rowY(r.i); if (y < -80 || y > H + 80) continue;
      const wide = Array.isArray(r.p) && r.p.length === 3;
      if (r.i >= goal) { lamp(W / 2, y - H * .02, state.roundResult?.reason === 'lit', time); platform(W / 2, y, W * .56, true); continue; }
      if (wide) platform(W / 2, y, W * .56, true); else for (const c of r.p ?? []) platform(colX(c), y, W * .17);
      if (r.pearl >= 0) pearl(colX(r.pearl), y - H * .03, time);
      if (r.crab >= 0) crab(colX(r.crab), y, time);
    }
    // the next row's three spots, numbered as the votes are: a platform gets its number, an empty spot a dashed 「空」
    if (state.status === 'running' && !jump) {
      const next = (Array.isArray(state.rows) ? state.rows : []).find(r => r.i === num(state.row) + 1);
      if (next && next.i < goal) {
        const y = rowY(next.i) - H * .055, f = W * .036;
        for (let c = 0; c < 3; c++) {
          const x = colX(c), has = (next.p ?? []).includes(c);
          ctx.save(); ctx.globalAlpha = .55 + .25 * Math.sin(time * .006 + c);
          ctx.beginPath(); ctx.arc(x, y, f * .85, 0, Math.PI * 2);
          if (has) { ctx.fillStyle = 'rgba(255,224,138,.9)'; ctx.fill(); text(String(c + 1), x, y + 1, f, '#3b2608', 'center', 800); }
          else { ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(255,170,150,.9)'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.setLineDash([]); text('空', x, y + 1, f * .8, '#ffb4a0', 'center', 800); }
          ctx.restore();
        }
      }
    }
    // the submarine: resting on her row, or mid-jump
    let sx = colX(state.col), sy = rowY(num(state.row)), tilt = 0;
    const hurt = flashes.some(f => (f.kind === 'crab' || f.kind === 'fall') && time >= f.born && time - f.born < SHOW_MS);
    if (jump) {
      const t = clamp((time - jump.born) / JUMP_MS, 0, 1);
      const [fr, fc] = jump.from, [tr, tc] = jump.to;
      if (jump.result === 'fall') {
        // up to the empty spot, then back down to where she was
        const up = Math.min(1, t * 2), down = Math.max(0, t * 2 - 1);
        const peakX = colX(fc) + (colX(tc) - colX(fc)) * ease(up), peakY = rowY(fr) + (rowY(tr) - rowY(fr)) * Math.sin(up * Math.PI / 2) - H * .03;
        sx = peakX + (colX(fc) - peakX) * ease(down); sy = peakY + (rowY(fr) - peakY) * (down * down); tilt = down > 0 ? Math.sin(time * .04) * .25 : 0;
      } else {
        sx = colX(fc) + (colX(tc) - colX(fc)) * ease(t);
        sy = rowY(fr) + (rowY(tr) - rowY(fr)) * ease(t) - Math.sin(t * Math.PI) * H * .07;
        tilt = (colX(tc) - colX(fc)) / W * Math.sin(t * Math.PI) * .9;
      }
      if (t >= 1) jump = null;
    }
    submarine(sx, sy, time, hurt, tilt);
    for (const f of flashes) {
      const age = (time - f.born) / SHOW_MS; if (age < 0 || age > 1) continue;
      const x = colX(f.col), y = rowY(f.kind === 'fall' ? num(state.row) : f.row) - H * .1 - age * H * .05;
      ctx.save(); ctx.globalAlpha = 1 - age * age;
      if (f.kind === 'pearl') { glow(x, y + H * .05, W * .12 * (1 + age), 'rgba(255,250,220,.6)'); text('+10 珍珠', x, y, W * .05, '#fff6d0', 'center', 800, 'rgba(4,18,46,.85)'); }
      if (f.kind === 'crab') text('被螃蟹夹了！', x, y, W * .05, '#ffb0a0', 'center', 800, 'rgba(60,8,8,.85)');
      if (f.kind === 'fall') text('扑空啦！', x, y, W * .05, '#ffd0a0', 'center', 800, 'rgba(60,20,8,.85)');
      ctx.restore();
    }
    flashes = flashes.filter(f => time - f.born < SHOW_MS + 50);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    hud(state, time);
    overlay(state, time);
    onState(state); return state;
  }
  function resize() {
    if (disposed) return;
    const rect = canvas.getBoundingClientRect?.() ?? {};
    W = Math.max(180, num(rect.width, 0) || num(canvas.clientWidth, 0) || 405); H = Math.max(320, num(rect.height, 0) || num(canvas.clientHeight, 0) || 720);
    ratio = clamp(num(globalThis.devicePixelRatio, 1), .75, 2);
    canvas.width = Math.round(W * ratio); canvas.height = Math.round(H * ratio); render();
  }
  function submit(c) { game.vote?.({userId: voterId, text: String(c + 1), name: '我'}); }
  function activate() { const s = game.getState(); if (s.status === 'paused') game.resume?.(); else if (s.status !== 'running') game.start?.(); }
  function pointer(event) { const s = game.getState(); if (s.status !== 'running') { activate(); return; } const rect = canvas.getBoundingClientRect(); submit(Math.max(0, Math.min(2, Math.floor((event.clientX - rect.left) / rect.width * 3)))); }
  function keyboard(event) {
    const c = {'1': 0, '2': 1, '3': 2, ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2}[event.key];
    if (c !== undefined) { event.preventDefault(); activate(); submit(c); return; }
    if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); const s = game.getState(); if (s.status === 'running') game.pause?.(); else activate(); }
    else if (event.key.toLowerCase() === 'r') { event.preventDefault(); game.reset?.(); game.start?.(); }
  }
  function visibility() { lastUpdate = null; }
  // A hidden canvas (another programme on the stage) is not drawn: the stage machine is short of CPU and memory.
  const shown = () => canvas.offsetParent !== null || canvas.getClientRects?.().length > 0;
  function loop(timestamp) { if (disposed) return; const dt = lastUpdate === null ? 0 : (timestamp - lastUpdate) / 1000; lastUpdate = timestamp; if (autoUpdate) game.update?.(dt); if (autoUpdate || shown()) render(timestamp); raf = globalThis.requestAnimationFrame(loop); }
  if (interactive) { canvas.setAttribute?.('tabindex', '0'); canvas.addEventListener('pointerdown', pointer); canvas.addEventListener('keydown', keyboard); }
  const observer = typeof globalThis.ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  observer?.observe(canvas); globalThis.addEventListener?.('resize', resize); globalThis.document?.addEventListener?.('visibilitychange', visibility);
  resize();
  // The view always animates (jumps, bubbles); only an autoUpdate view advances game time itself.
  if (typeof globalThis.requestAnimationFrame === 'function') raf = globalThis.requestAnimationFrame(loop);
  return {render, resize, dispose() {
    if (disposed) return; disposed = true; if (raf) globalThis.cancelAnimationFrame?.(raf); observer?.disconnect();
    globalThis.removeEventListener?.('resize', resize); globalThis.document?.removeEventListener?.('visibilitychange', visibility);
    if (interactive) { canvas.removeEventListener('pointerdown', pointer); canvas.removeEventListener('keydown', keyboard); }
  }};
}

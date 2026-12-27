// 手机遥控台。地址本身就是钥匙（/r/<随机串>/），页面里不输入任何东西；接口都在本页地址下面的 api/remote/ 里。
// 只做白名单里的指令（remote-kinds.js）；按下 0.3 秒内给反馈，结果回来后在按钮上显示「已执行」或「没执行：原因」。
import {STAGE_CLIPS} from '/stage-clips.js';
import {AI_DANCE_CLIPS, aiDancesAllowed} from '/ai-dance-library.js';
import {STAGE_LIGHT_SCENES} from '/stage-light-scenes.js';
import {cleanSay, cleanMarkNote} from '/remote-kinds.js';

const $ = id => document.getElementById(id);
const BASE = location.pathname.replace(/[^/]*$/, '');

function newId() {
  const bytes = new Uint8Array(12);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(bytes); else bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256); });
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function call(path, options = {}) {
  const res = await fetch(BASE + path, {...options, cache: 'no-store', signal: AbortSignal.timeout(6000)});
  let data = null; try { data = await res.json(); } catch { /* empty */ }
  return {status: res.status, data};
}
function banner(text) { const b = $('banner'); b.hidden = !text; b.textContent = text || ''; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 一次指令：先在按钮上显示「发送中…」，再等结果。返回 {ok, reason}。
async function send(kind, value, button, fallbackSay) {
  const slot = button?.querySelector('.act-title') || button;
  const label = slot ? (slot.dataset.label ?? slot.textContent) : '';
  if (button && slot) { slot.dataset.label = label; button.classList.add('busy'); button.classList.remove('ok', 'bad'); slot.textContent = '发送中…'; }
  const finish = (ok, reason) => {
    if (!button || !slot) return;
    button.classList.remove('busy'); button.classList.add(ok ? 'ok' : 'bad');
    slot.textContent = ok ? '已执行' : `没执行：${reason}`;
    setTimeout(() => { button.classList.remove('ok', 'bad'); slot.textContent = label; }, 2600);
  };
  let id = newId();
  let result;
  try {
    let sent = await call('api/remote/command', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id, kind, ...(value === undefined ? {} : {value})})});
    if (sent.status === 400 && fallbackSay && /遥控台不支持/u.test(sent.data?.reason || '')) {
      id = newId();
      sent = await call('api/remote/command', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id, kind: 'say', value: fallbackSay})});
    }
    if (sent.status === 404) result = {ok: false, reason: '这个地址失效了，请向电脑旁的人要新的'};
    else if (sent.status === 502) result = {ok: false, reason: '连不上电脑'};
    else if (!sent.data?.accepted) result = {ok: false, reason: sent.data?.reason || '没被接受'};
    else {
      result = {ok: false, reason: '电脑上的导演页没响应'};
      for (let i = 0; i < 36; i++) {
        await sleep(500);
        const r = await call('api/remote/result?id=' + id);
        if (r.data?.state === 'done') { result = {ok: true}; break; }
        if (r.data?.state === 'refused') { result = {ok: false, reason: r.data.reason || '没执行'}; break; }
        if (r.data?.state === 'unknown') break;
      }
    }
  } catch { result = {ok: false, reason: '连不上电脑'}; }
  finish(result.ok, result.reason);
  refresh();
  return result;
}

for (const button of document.querySelectorAll('button[data-kind]')) {
  button.addEventListener('click', () => send(button.dataset.kind, button.dataset.say, button, button.dataset.fallback));
}
$('song-form').addEventListener('submit', async event => {
  event.preventDefault();
  const name = $('song').value.trim(); if (!name) return;
  const r = await send('say', `点歌 ${name}`, event.submitter || event.target.querySelector('button'));
  if (r.ok) $('song').value = '';
});
$('say-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter || event.target.querySelector('button');
  const text = cleanSay($('say').value);
  if (!text) { button.textContent = '1 到 60 个字'; setTimeout(() => { button.textContent = '发送'; }, 1600); return; }
  const r = await send('say', text, button);
  if (r.ok) $('say').value = '';
});
$('mark-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter || event.target.querySelector('button');
  const note = cleanMarkNote($('mark-note').value);
  if (note === null) { button.textContent = '最多 40 个字'; setTimeout(() => { button.textContent = '记一下'; }, 1600); return; }
  const r = await send('mark-clip', note || undefined, button);
  if (r.ok) $('mark-note').value = '';
});

// 点名舞蹈：与电脑导演台右侧「舞蹈与排队」一致，点哪支跳哪支（不占观众 5 分钟冷却，可连排）。
if ($('dances') && aiDancesAllowed()) {
  for (const film of AI_DANCE_CLIPS.filter(c => c.status === 'ready')) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'act dance-card';
    const title = document.createElement('span'); title.className = 'act-title'; title.textContent = film.title;
    const meta = document.createElement('small');
    const sec = Math.round(film.verification?.duration || 0);
    meta.textContent = `${sec ? sec + ' 秒 · ' : ''}${film.performer === 'ajing' ? '阿鲸登台' : '点舞 MV'} · ${film.layered ? '可切灯光' : '自带灯光'}`;
    b.append(title, meta);
    b.addEventListener('click', () => send('dance', film.id, b, film.command || `跳 ${film.title}`));
    $('dances').append(b);
  }
}

// 舞台灯光：与电脑导演台右侧「舞台灯光」一致。
if ($('lights')) {
  const lightItems = [['off', '灯光：关', '舞台灯光：关'], ...STAGE_LIGHT_SCENES.map(s => [s.id, s.label, `舞台灯光：${s.label}`])];
  for (const [val, text, fallback] of lightItems) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'act'; b.textContent = text;
    b.addEventListener('click', () => send('stage-light', val, b, fallback));
    $('lights').append(b);
  }
}

// 点名才艺：清单里所有「ready」的片段，标题做成小按钮。
for (const clip of STAGE_CLIPS.filter(c => c.status === 'ready')) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'act'; b.textContent = clip.title;
  b.addEventListener('click', () => send('act', clip.id, b));
  $('clips').append(b);
}

// 下班：页面里的确认条，不用系统弹窗。
$('signoff').addEventListener('click', () => { $('confirm').hidden = false; });
$('confirm-no').addEventListener('click', () => { $('confirm').hidden = true; });
$('confirm-yes').addEventListener('click', async () => { $('confirm').hidden = true; await send('sign-off', undefined, $('signoff')); });

// 画面：可以折叠。观众页本来就是手机能看的，不带遥控地址。
let viewOpen = true;
function setView(open) {
  viewOpen = open; $('view').hidden = !open; $('view-toggle').textContent = open ? '收起画面' : '看画面';
  $('view-toggle').setAttribute('aria-expanded', String(open));
  $('viewer').src = open ? '/broadcast.html' : 'about:blank';
  try { localStorage.setItem('ajing_remote_view', open ? '1' : '0'); } catch { /* private mode */ }
}
$('view-toggle').addEventListener('click', () => setView(!viewOpen));
let saved = '1'; try { saved = localStorage.getItem('ajing_remote_view') ?? '1'; } catch { /* none */ }
setView(saved !== '0');

let refreshing = false;
async function refresh() {
  if (refreshing || document.hidden) return;
  refreshing = true;
  try {
    const r = await call('api/remote/status');
    if (r.status === 404) { banner('这个地址失效了，请向电脑旁的人要新的遥控台地址'); $('state').textContent = '地址失效'; return; }
    if (r.status === 502) throw new Error('down');
    const s = r.data; if (!s || typeof s.live !== 'boolean') throw new Error('bad');
    $('dot').className = 'dot ' + (s.live ? 'on' : 'off');
    const prog = `${s.programme.kind}${s.programme.title ? '：' + s.programme.title : ''}`;
    $('state').textContent = s.live ? `直播中 · ${prog}` : '没在直播';
    banner(s.live ? '' : '电脑上的导演页没开着，或还没点「开始画面输出」');
    $('f-prog').textContent = `节目：${prog}`;
    $('f-queue').textContent = `点播：歌 ${s.songs} 首 · 舞 ${s.dances} 支`;
    $('f-songs').hidden = typeof s.readySongs !== 'number';
    if (typeof s.readySongs === 'number') $('f-songs').textContent = `曲库：可唱 ${s.readySongs} 首${s.ktvMix ? ' · ' + s.ktvMix : ''}`;
    $('f-story').textContent = s.story ? `剧情：${s.story.label}${s.story.inSec ? ' · 约 ' + (s.story.inSec >= 60 ? Math.round(s.story.inSec / 60) + ' 分钟' : s.story.inSec + ' 秒') + '后' : ' · 马上'}` : '剧情：暂时没有';
    $('patrol-bar').hidden = !(s.live && s.patrolDue);
    // 2026-11-21 午场「互动率低」被停播：观众 5 分钟没发弹幕就亮红条。
    const quiet = s.live && s.quietMin >= 5;
    $('quiet-bar').hidden = !quiet;
    if (quiet) $('quiet-text').textContent = `⚠ 已经 ${s.quietMin} 分钟没人发弹幕，平台会判互动率低：请上来互动（点才艺、点歌，或在直播间里聊两句）`;
    const list = $('recent'); list.replaceChildren();
    for (const row of [...s.recent].reverse()) { const li = document.createElement('li'); li.textContent = `${row.label}：${row.ok ? '已执行' : '没执行（' + row.reason + '）'}`; list.append(li); }
    if (!s.recent.length) { const li = document.createElement('li'); li.textContent = '还没有'; list.append(li); }
  } catch {
    $('dot').className = 'dot off'; $('state').textContent = '连不上电脑'; banner('连不上电脑：检查手机和电脑是不是在同一个 Wi-Fi，电脑上的转发还开着吗');
  } finally { refreshing = false; }
}
setInterval(refresh, 2500);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
refresh();

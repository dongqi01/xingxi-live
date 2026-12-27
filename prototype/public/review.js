// V37 下播复盘 (2026-11-08, Beijing time): pick a show, read its numbers, rate her lines. A rating goes to
// /api/reply-feedback (data/reply-feedback.jsonl on this machine): 像人 keeps the line as a demonstration, 像AI keeps
// it out of later replies, 改写 stores the operator's own line as a demonstration.
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const clock = t => t ? t.slice(11, 19) : '';
let current = null, replies = [], compareRows = [];

const ratedKey = name => 'review-rated:' + name;
function rated(name) { try { return new Set(JSON.parse(localStorage.getItem(ratedKey(name)) || '[]')); } catch { return new Set(); } }
function remember(name, speech) { try { const set = rated(name); set.add(speech); localStorage.setItem(ratedKey(name), JSON.stringify([...set])); } catch {} }

function toast(text) {
  const el = $('toast'); el.textContent = text; el.classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2400);
}
async function getJson(url) {
  const response = await fetch(url, {cache: 'no-store'});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || '读取失败（' + response.status + '）');
  return data;
}
const sessionLabel = s => `${s.name.slice(0, 4)}-${s.name.slice(4, 6)}-${s.name.slice(6, 8)} ${s.name.slice(9, 11)}:${s.name.slice(11, 13)}　弹幕 ${s.comments ?? 0}　回复 ${s.replies ?? 0}${s.ended ? '' : '　（进行中）'}`;

async function load() {
  const list = await getJson('/api/live-log/sessions');
  if (!list.enabled) { $('status').textContent = '这个端口没有开直播记录。正式直播间（18766）会自动记录每一场。'; return; }
  if (!list.sessions.length) { $('status').textContent = '还没有直播记录：在导演台连接弹幕源开播后，会自动开始记录。'; return; }
  $('session').innerHTML = list.sessions.map(s => `<option value="${esc(s.name)}">${esc(sessionLabel(s))}</option>`).join('');
  $('session').onchange = () => show($('session').value).catch(error => { $('status').textContent = error.message; });
  void getJson('/api/live-log/compare').then(renderCompare).catch(() => {});
  await show(list.sessions[0].name);
}

const shortSession = name => `${String(name).slice(0, 8)} ${String(name).slice(9, 11)}:${String(name).slice(11, 13)}`;

function formatDelta(cur, base, {unit = '', lowerBetter = false, digits = 1} = {}) {
  if (cur === null || cur === undefined || base === null || base === undefined) return {badge: '—', cls: ''};
  const diff = Number((cur - base).toFixed(digits));
  if (diff === 0) return {badge: '持平', cls: ''};
  const good = lowerBetter ? diff < 0 : diff > 0;
  return {badge: `${diff > 0 ? '+' : ''}${diff}${unit}`, cls: good ? 'up' : 'down'};
}

function renderPairDelta() {
  const deltaBox = $('compare-delta'), selA = $('compare-a'), selB = $('compare-b');
  if (!deltaBox || !selA || !selB || compareRows.length < 2) { if (deltaBox) deltaBox.innerHTML = ''; return; }
  const a = compareRows.find(r => r.name === selA.value) || compareRows[0];
  const b = compareRows.find(r => r.name === selB.value) || compareRows[1];
  const metrics = [
    ['估算停留', or(a.stayMinutes, ' 分钟'), formatDelta(a.stayMinutes, b.stayMinutes, {unit: ' 分钟'})],
    ['平均在线', or(a.avgOnline, ' 人'), formatDelta(a.avgOnline, b.avgOnline, {unit: ' 人', digits: 0})],
    ['发言率', or(a.speakShare, '%'), formatDelta(a.speakShare, b.speakShare, {unit: '%'})],
    ['礼物钻数', a.diamonds === null ? '—' : a.diamonds + ' 钻', formatDelta(a.diamonds, b.diamonds, {unit: ' 钻', digits: 0})],
    ['有效回复率', or(a.coverage, '%'), formatDelta(a.coverage, b.coverage, {unit: '%', digits: 0})],
    ['中位等待', or(a.waitP50, ' 秒'), formatDelta(a.waitP50, b.waitP50, {unit: ' 秒', lowerBetter: true})],
  ];
  deltaBox.innerHTML = metrics.map(([label, val, d]) =>
    `<div class="card"><b>${esc(val)}</b><span>${esc(label)} ${d.cls ? `<em class="tag ${esc(d.cls)}">${esc(d.badge)}</em>` : `(${esc(d.badge)})`}</span></div>`
  ).join('');
}

function renderCompare(data) {
  const box = $('compare'); if (!box) return;
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  compareRows = rows;
  box.innerHTML = rows.map(r => `<tr><td>${esc(r.name.slice(0, 8))} ${esc(r.name.slice(9, 11))}:${esc(r.name.slice(11, 13))}</td><td>${esc(r.minutes)} 分钟</td><td>${esc(or(r.avgOnline))} / ${esc(or(r.maxOnline))}</td><td>${esc(or(r.stayMinutes, ' 分钟'))}</td><td>${esc(or(r.speakShare, '%'))}</td><td>${esc(or(r.giftShare, '%'))} · ${esc(r.diamonds === null ? '—' : r.diamonds + '钻')}</td><td>${esc(or(r.coverage, '%'))}</td><td>${esc(or(r.waitP50, ' 秒'))}</td></tr>`).join('')
    || '<tr><td colspan="8" class="note">暂无多场对比数据。</td></tr>';
  const bar = $('compare-pair-bar'), selA = $('compare-a'), selB = $('compare-b');
  if (bar && selA && selB) {
    if (rows.length >= 2) {
      const opts = rows.map(r => `<option value="${esc(r.name)}">${esc(shortSession(r.name))}（${esc(r.minutes)}分）</option>`).join('');
      selA.innerHTML = opts; selB.innerHTML = opts;
      selA.value = rows[0].name; selB.value = rows[1].name;
      selA.onchange = renderPairDelta; selB.onchange = renderPairDelta;
      bar.hidden = false;
      renderPairDelta();
    } else {
      bar.hidden = true;
      if ($('compare-delta')) $('compare-delta').innerHTML = '';
    }
  }
}

const card = (value, text) => `<div class="card"><b>${esc(value ?? '—')}</b><span>${esc(text)}</span></div>`;
const or = (value, suffix = '') => value === null || value === undefined ? '—' : value + suffix;

async function show(name) {
  current = name; $('status').textContent = '读取中…';
  const data = await getJson('/api/live-log/session?name=' + encodeURIComponent(name));
  const s = data.summary;
  replies = data.replies;
  $('status').textContent = `${s.start ? s.start.slice(0, 10) + ' ' + s.start.slice(11, 16) : ''} – ${s.end ? s.end.slice(11, 16) : ''}（北京时间），共 ${s.minutes} 分钟`;
  $('cards').innerHTML = [
    card(s.comments, '弹幕'), card(s.viewers, '发言人数'),
    card(s.played === null ? s.replies : `${s.replies} / ${s.played}`, s.played === null ? '回复' : '回复 / 播出'),
    card(or(s.coverage, '%'), '有内容的弹幕被回到'), card(`${s.answeredViewers} / ${s.viewers}`, '被点到的人'),
    card(or(s.waitP50, ' 秒'), '等她回到（中位）'), card(or(s.modelP50, ' 秒'), '模型耗时（中位）'),
    card(or(s.asideShare, '%'), '单独回复带嘀咕'), card(s.gifts, '礼物'), card(or(s.maxOnline), '最高在线'),
  ].join('');
  const signed = value => value === null || value === undefined ? '—' : (value > 0 ? '+' : '') + value;
  $('keep').innerHTML = [
    card(or(s.stayMinutes, ' 分钟'), '估算每人停留'), card(or(s.avgOnline), '平均在线'), card(s.audience, '看到的观众'),
    card(`${s.speakers} 人 · ${or(s.speakShare, '%')}`, '说过话'), card(`${s.givers} 人 · ${or(s.giftShare, '%')}`, '送过礼'),
    card(s.diamonds === null ? '—' : s.diamonds + ' 钻', s.unpricedGifts ? `礼物合计（另 ${s.unpricedGifts} 笔没有钻数）` : '礼物合计'),
    card(or(s.followShare, '%'), '点了关注'),
    card(s.returning === null ? '—' : `${s.returning} 人 · ${or(s.returningShare, '%')}`, s.earlierShows ? `之前 ${s.earlierShows} 场来过` : '回访（这是第一场）'),
  ].join('');
  $('stages').innerHTML = s.stages.map(x => `<tr><td>${esc(x.label)}${x.title ? '《' + esc(x.title) + '》' : ''}</td><td>${esc(x.times)}</td><td>${esc(x.minutes)}</td><td>${esc(or(x.commentsPerMinute))}</td><td>${esc(x.gifts)}</td><td>${esc(signed(x.onlineDelta))}</td></tr>`).join('')
    || '<tr><td colspan="6" class="note">这场没有节目标记：开始画面输出后才会记。</td></tr>';
  if ($('clips')) $('clips').innerHTML = (s.clips || []).map(x => `<tr><td>${esc(x.label)}${x.title ? '《' + esc(x.title) + '》' : ''}</td><td>${esc(x.times)}</td><td>${esc(x.avgSeconds)} 秒</td><td>${esc(x.triggerText)}</td><td>${esc(x.comments)}</td><td>${esc(x.gifts)}</td><td>${esc(signed(x.avgOnlineDelta))}</td></tr>`).join('')
    || '<tr><td colspan="7" class="note">这场还没有单条才艺、舞蹈或歌曲播放记录。</td></tr>';
  if ($('download-highlights-csv')) $('download-highlights-csv').href = '/api/live-log/highlights.csv?name=' + encodeURIComponent(name);
  const sourceBadge = kind => kind === 'manual' ? '<span class="tag">手动打标</span>' : kind === 'gift' ? '<span class="tag gift">礼物高光</span>' : '自动高光';
  if ($('highlights')) $('highlights').innerHTML = (s.highlights || []).map(h => `<tr><td class="meta"><b>${esc(h.cutOffset)}</b></td><td class="meta hide-narrow">${esc(h.time)}</td><td>${sourceBadge(h.kind)}</td><td><b>${esc(h.title)}</b><div class="meta">${esc((h.tags || []).join(' '))}</div></td><td>${h.question ? `<div class="to">${esc(h.question)}</div>` : ''}${esc(h.answer || '—')}</td><td class="actions"><button data-copy="${esc(`${h.title} ${(h.tags || []).join(' ')}`.trim())}">复制标题</button></td></tr>`).join('')
    || '<tr><td colspan="6" class="note">这场还没有切片标点或高光问答。</td></tr>';
  $('gifts').innerHTML = s.giftKinds.map(g => `<tr><td>${esc(g.gift)}</td><td>${esc(g.count)}</td><td>${esc(g.givers)}</td><td>${esc(or(g.diamonds))}</td></tr>`).join('')
    || '<tr><td colspan="4" class="note">这场没有礼物。</td></tr>';
  $('pace').innerHTML = s.buckets.map(b => `<tr><td>${esc(b.minute)}–${esc(b.minute + 10)} 分钟</td><td>${esc(or(b.online))}</td><td>${esc(b.enters)}</td><td>${esc(b.comments)}</td><td>${esc(b.played)}</td><td>${esc(b.gifts)}</td></tr>`).join('');
  const done = rated(name);
  $('replies').innerHTML = replies.map((r, i) => row(r, i, done.has(r.speech))).join('') || '<tr><td colspan="4" class="note">这场还没有回复。</td></tr>';
  $('missed').innerHTML = s.unanswered.map(c => `<tr><td class="meta hide-narrow">${esc(clock(c.t))}</td><td>${esc(c.name)}</td><td>${esc(c.text)}</td></tr>`).join('') || '<tr><td colspan="3" class="note">都回到了。</td></tr>';
  $('issues').innerHTML = (s.repeats.length ? '<p>重复的句子：</p><ul>' + s.repeats.map(x => `<li>「${esc(x.first)}」／「${esc(x.second)}」</li>`).join('') + '</ul>' : '<p>没有重复的句子。</p>')
    + (s.errors.length ? '<p>出错：</p><ul>' + s.errors.map(e => `<li>${esc(clock(e.t))} ${esc(e.code)}：${esc(e.message)}</li>`).join('') + '</ul>' : '<p>没有出错。</p>');
}

function row(r, i, done) {
  const to = r.to.map(x => `${esc(x.name || '观众')}：${esc(x.text || '')}`).join('<br>');
  const ratable = r.topic !== 'roundup' && r.to.some(x => x.text);
  const meta = `${esc(clock(r.t))}${r.ms ? `<br>${(r.ms / 1000).toFixed(1)} 秒` : ''}${r.played === false ? '<br><span class="tag">没播出</span>' : ''}`;
  const actions = ratable ? '<button data-act="human">像人</button><button data-act="ai">像AI</button><button data-act="edit">改写</button>' : '<span class="note">一句话回几个人，不评</span>';
  return `<tr data-i="${i}" class="${done ? 'done' : ''}"><td class="meta hide-narrow">${meta}</td><td class="to">${to || '—'}</td>`
    + `<td>${esc(r.text)}${r.aside ? `<div class="aside">（小声）${esc(r.aside)}</div>` : ''}</td><td class="actions">${actions}</td></tr>`;
}

function openEditor(tr, r) {
  if (tr.querySelector('.rewrite')) return;
  const box = document.createElement('div'); box.className = 'rewrite';
  box.innerHTML = `<textarea maxlength="120" aria-label="改写她说的话">${esc(r.text)}</textarea>`
    + `<input maxlength="20" aria-label="小声嘀咕" placeholder="小声嘀咕（可不填，20 字以内）" value="${esc(r.aside || '')}">`
    + '<div><button data-act="save">保存改写</button></div>';
  tr.children[2].append(box);
  box.querySelector('textarea').focus();
}

async function send(tr, r, rating, rewrite) {
  const body = {rating, business: r.business || 'mailbox', viewer: r.to.map(x => x.text).filter(Boolean).join(' / ').slice(0, 200),
    reply: {text: r.text, ...(r.aside ? {aside: r.aside} : {})}, ...(rewrite ? {rewrite} : {}), note: '下播复盘 ' + current};
  const response = await fetch('/api/reply-feedback', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { toast(data.error || '没保存上，再试一次'); return; }
  remember(current, r.speech); tr.classList.add('done'); tr.querySelector('.rewrite')?.remove();
  toast(rating === 'human' ? '记下了：这句当好示范' : rewrite ? '改写存好了，以后照这个学' : '记下了：以后避开这种说法');
}

document.addEventListener('click', event => {
  if (event.target.closest('#copy-highlights-md')) {
    if (!current) { toast('请先选择一场直播记录'); return; }
    fetch('/api/live-log/highlights.md?name=' + encodeURIComponent(current), {cache: 'no-store'})
      .then(res => res.ok ? res.text() : Promise.reject(new Error('导出失败')))
      .then(md => navigator.clipboard?.writeText(md))
      .then(() => toast('整场切片单已复制'), () => toast('复制失败，请点右侧导出 CSV'));
    return;
  }
  const copyBtn = event.target.closest('button[data-copy]');
  if (copyBtn) {
    void navigator.clipboard?.writeText(copyBtn.dataset.copy || '').then(() => toast('标题与话题已复制'), () => toast('复制失败，请手动选中复制'));
    return;
  }
  const button = event.target.closest('button[data-act]'); if (!button) return;
  const tr = button.closest('tr'), r = replies[Number(tr?.dataset.i)]; if (!r) return;
  const act = button.dataset.act;
  if (act === 'edit') { openEditor(tr, r); return; }
  if (act === 'save') {
    const text = tr.querySelector('.rewrite textarea').value.trim(), aside = tr.querySelector('.rewrite input').value.trim();
    if (!text) { toast('先写一句她该说的话'); return; }
    send(tr, r, 'ai', {text, ...(aside ? {aside} : {})}).catch(() => toast('没保存上，再试一次'));
    return;
  }
  send(tr, r, act === 'human' ? 'human' : 'ai').catch(() => toast('没保存上，再试一次'));
});

$('teach-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const viewer = $('teach-viewer')?.value.trim(), text = $('teach-reply')?.value.trim(), aside = $('teach-aside')?.value.trim();
  const business = $('teach-business')?.value || 'mailbox';
  if (!viewer || !text) { toast('请填好观众弹幕和阿鲸的示范回复'); return; }
  try {
    const response = await fetch('/api/reply-feedback', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({direct: true, rating: 'human', business, viewer, reply: {text, emotion: 'happy', gesture: 'nod', voiceStyle: 'lively', ...(aside ? {aside} : {})}, note: '运营主动示范'}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { toast(data.error || '没保存上，请检查字数或格式'); return; }
    $('teach-viewer').value = ''; $('teach-reply').value = ''; $('teach-aside').value = '';
    toast('示范已入库（共 ' + data.examples + ' 条），下一条同类弹幕立即参考');
  } catch { toast('没保存上，再试一次'); }
});

load().catch(error => { $('status').textContent = error.message; });

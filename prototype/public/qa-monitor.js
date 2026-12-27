// V48 直播评论落盘与问答实时监控复盘大盘 (2026-11-14, Beijing time).
// Reads `/api/qa-monitor/sessions` and `/api/qa-monitor/snapshot`, renders live comment persistence,
// viewer question <-> Dafeiyu answer pairs, internal `subtext`, 3-minute viewer continuation, AI-smell diagnostics,
// and writes operator ratings/rewrites directly back to `/api/reply-feedback` + exports CSV / MD / DPO JSONL.

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const clock = iso => {
  if (!iso) return '—';
  const s = String(iso);
  return state.multiDay && s.length >= 19 ? `${s.slice(5, 10)} ${s.slice(11, 19)}` : s.slice(11, 19);
};
const fmtVal = (v, suffix = '') => (v === null || v === undefined ? '—' : `${v}${suffix}`);

const state = {
  session: typeof location !== 'undefined' ? (new URLSearchParams(location.search).get('session') || '') : '',
  sessionsList: [],
  liveRecording: false,
  activeLiveSession: null,
  activeQaSession: null,
  snapshot: null,
  multiDay: false,
  pairFilter: 'all',
  flagFilter: '',
  viewerKey: '',
  viewerName: '',
  search: '',
  leftTab: 'comments', // 'comments' | 'viewers'
  onlyMissed: false,
  interleaveStages: true,
  openEditors: new Map(), // speech -> {text, aside}
  loading: false,
};

function toast(text) {
  const el = $('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2600);
}

async function getJson(url) {
  const res = await fetch(url, {cache: 'no-store'});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `请求失败 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function isEditing() {
  if (state.openEditors.size > 0) return true;
  const active = document.activeElement;
  if (!active) return false;
  if (active.closest('#teach-form') && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT')) return true;
  return false;
}

function updateLivePill() {
  const pill = $('live-pill');
  if (!pill) return;
  const auto = $('auto-refresh')?.checked;
  if (isEditing()) {
    pill.className = 'pill paused';
    pill.textContent = '⏸ 编辑中 · 暂停自动刷新';
    return;
  }
  if (auto && state.snapshot?.isLive) {
    pill.className = 'pill live';
    pill.textContent = '🟢 实时监听中 · 2.5s 同步';
  } else if (auto) {
    pill.className = 'pill';
    pill.textContent = '🔄 自动监听待命中';
  } else {
    pill.className = 'pill';
    pill.textContent = '📋 静态复盘模式';
  }
}

function syncExportLinks() {
  const q = state.session ? `session=${encodeURIComponent(state.session)}&` : '';
  if ($('export-csv')) $('export-csv').href = `/api/qa-monitor/export?${q}format=csv`;
  if ($('export-dpo')) $('export-dpo').href = `/api/qa-monitor/export?${q}format=dpo`;
}

function round1(v) {
  return v === null || v === undefined ? null : Math.round(v * 10) / 10;
}

function mergeSnapshotsClientSide(sessionLabel, snaps, extraStages = []) {
  const commentMap = new Map();
  const pairMap = new Map();
  const stageMap = new Map();
  const viewerMap = new Map();
  let corpus = null;
  let isLive = false;

  for (const snap of snaps) {
    if (!snap) continue;
    if (snap.isLive) isLive = true;
    if (snap.summary?.corpus) corpus = snap.summary.corpus;
    for (const c of (snap.comments || [])) {
      const k = c.id || `${c.t}|${c.name}|${c.text}`;
      if (!commentMap.has(k)) commentMap.set(k, c);
    }
    for (const p of (snap.pairs || [])) {
      const k = p.speech || `${p.t}|${p.text}`;
      if (!pairMap.has(k)) pairMap.set(k, p);
    }
    for (const st of [...(snap.stages || []), ...extraStages]) {
      const k = `${String(st.t || '').slice(0, 19)}|${st.stage || ''}|${st.title || ''}`;
      if (!stageMap.has(k)) stageMap.set(k, st);
    }
    for (const v of (snap.viewers || [])) {
      const prev = viewerMap.get(v.key);
      if (!prev) {
        viewerMap.set(v.key, {...v});
      } else {
        prev.comments += v.comments || 0;
        prev.realComments += v.realComments || 0;
        prev.answered += v.answered || 0;
        prev.continued += v.continued || 0;
        if (String(v.lastAt || '') > String(prev.lastAt || '')) {
          prev.lastAt = v.lastAt;
          if (v.name) prev.name = v.name;
        }
      }
    }
  }

  const comments = [...commentMap.values()].sort((a, b) => String(b.t || '').localeCompare(String(a.t || '')));
  const pairs = [...pairMap.values()].sort((a, b) => String(b.t || '').localeCompare(String(a.t || '')));
  const stages = [...stageMap.values()].sort((a, b) => String(b.t || '').localeCompare(String(a.t || '')));
  const viewers = [...viewerMap.values()].sort((a, b) => b.continued - a.continued || b.realComments - a.realComments || b.comments - a.comments);

  const allTimes = [
    ...comments.map(x => x.t),
    ...pairs.map(x => x.t),
    ...stages.map(x => x.t),
  ].filter(Boolean).sort();

  const realComments = comments.filter(c => !c.trivial);
  const commandComments = realComments.filter(c => c.status === 'command').length;
  const handledReal = realComments.filter(c => c.status === 'played' || c.status === 'command' || c.status === 'replied');
  const spokenPairs = pairs.filter(p => p.played);
  const eligibleCont = spokenPairs.filter(p => p.continuation && p.continuation.continued !== null && p.continuation.continued !== undefined);
  const continuedPairs = eligibleCont.filter(p => p.continuation.continued === true);
  const dropoffPairs = eligibleCont.filter(p => p.continuation.continued === false);
  const aiSuspectPairs = spokenPairs.filter(p => (p.aiFlags || []).length > 0);
  const aiHighPairs = spokenPairs.filter(p => p.aiRisk === 'high');
  const flagCounts = new Map();
  for (const p of spokenPairs) {
    for (const f of (p.aiFlags || [])) {
      const cur = flagCounts.get(f.code) || {code: f.code, label: f.label, count: 0};
      cur.count++;
      flagCounts.set(f.code, cur);
    }
  }
  const stageBreakdown = {};
  for (const st of stages) {
    stageBreakdown[st.stage] = (stageBreakdown[st.stage] || 0) + 1;
  }
  const modelLatencies = pairs.map(p => p.ms).filter(v => typeof v === 'number' && v >= 0).sort((a, b) => a - b);
  const modelP50 = modelLatencies.length ? round1(modelLatencies[Math.floor(modelLatencies.length * 0.5)] / 1000) : null;
  const waits = snaps.map(s => s?.summary?.waitP50Sec).filter(v => typeof v === 'number');
  const waitP50 = waits.length ? round1(waits.reduce((a, b) => a + b, 0) / waits.length) : null;
  // V56: 弹幕到她开口 from each pair's startedAt (ledgers since V56).
  const firstSound = pairs.filter(p => p.played && p.startedAt).flatMap(p => {
    const startedMs = Date.parse(p.startedAt), heardMs = Math.min(...(p.to || []).map(t => Date.parse(t.t)).filter(Number.isFinite));
    return Number.isFinite(startedMs) && Number.isFinite(heardMs) && startedMs >= heardMs ? [(startedMs - heardMs) / 1000] : [];
  }).sort((a, b) => a - b);
  const firstSoundAt = q => firstSound.length ? round1(firstSound[Math.min(firstSound.length - 1, Math.floor(firstSound.length * q))]) : null;
  const pct = (n, d) => d > 0 ? round1(n / d * 100) : null;

  return {
    enabled: true,
    session: sessionLabel,
    isLive,
    summary: {
      start: allTimes[0] || null,
      end: allTimes.at(-1) || null,
      totalComments: comments.length,
      realComments: realComments.length,
      trivialComments: comments.length - realComments.length,
      commandComments,
      unansweredReal: realComments.length - handledReal.length,
      uniqueSpeakers: viewers.length,
      answeredSpeakers: viewers.filter(v => v.answered > 0).length,
      totalReplies: pairs.length,
      playedReplies: spokenPairs.length,
      unplayedReplies: pairs.length - spokenPairs.length,
      coveragePct: pct(handledReal.length, realComments.length),
      stagePerformances: stages.length,
      stageBreakdown,
      eligibleContinuation: eligibleCont.length,
      continuedCount: continuedPairs.length,
      dropoffCount: dropoffPairs.length,
      continuationPct: pct(continuedPairs.length, eligibleCont.length),
      aiSuspectCount: aiSuspectPairs.length,
      aiHighCount: aiHighPairs.length,
      aiSuspectPct: pct(aiSuspectPairs.length, spokenPairs.length),
      subtextCount: pairs.filter(p => p.subtext).length,
      ratedHumanCount: pairs.filter(p => p.feedback?.rating === 'human').length,
      ratedAiCount: pairs.filter(p => p.feedback?.rating === 'ai' && !p.feedback?.rewrite).length,
      rewrittenCount: pairs.filter(p => p.feedback?.rewrite?.text).length,
      waitP50Sec: waitP50,
      firstSoundP50Sec: firstSoundAt(0.5),
      firstSoundP90Sec: firstSoundAt(0.9),
      firstSoundSamples: firstSound.length,
      modelP50Sec: modelP50,
      aiFlagBreakdown: [...flagCounts.values()].sort((a, b) => b.count - a.count),
      ...(corpus ? {corpus} : {}),
    },
    comments,
    pairs,
    stages,
    viewers,
  };
}

async function fetchLiveStagesForDays(daysSet) {
  const liveTargets = (state.sessionsList || []).filter(s => s.kind === 'live');
  if (!liveTargets.length || !daysSet.size) return [];
  const snaps = await Promise.all(liveTargets.map(s => getJson(`/api/qa-monitor/snapshot?session=${encodeURIComponent(s.id)}`).catch(() => null)));
  const out = [];
  for (const ls of snaps) {
    for (const st of (ls?.stages || [])) {
      if (st?.t && daysSet.has(String(st.t).slice(0, 10))) out.push(st);
    }
  }
  return out;
}

async function refreshSessions(preserveSelection = true) {
  const meta = await getJson('/api/qa-monitor/sessions');
  state.liveRecording = Boolean(meta.liveRecording);
  state.activeLiveSession = meta.activeLiveSession || null;
  state.activeQaSession = meta.activeQaSession || null;
  const sel = $('session');
  if (!sel) return meta;

  const sessions = Array.isArray(meta.sessions) ? meta.sessions : [];
  state.sessionsList = sessions;
  if (!sessions.length) {
    sel.innerHTML = '<option value="">（等待第一条评论或对话落盘）</option>';
    state.session = '';
  } else {
    const liveSessions = sessions.filter(s => s.kind === 'live');
    const qaSessions = sessions.filter(s => s.kind === 'qa');
    const aggOptions = [];
    if (liveSessions.length) {
      const cSum = liveSessions.reduce((a, s) => a + (s.comments || 0), 0);
      const rSum = liveSessions.reduce((a, s) => a + (s.replies || 0), 0);
      aggOptions.push({
        id: 'all-live',
        label: `📊 全部开播场次汇总（共 ${liveSessions.length} 场 · 弹幕 ${cSum} · 回复 ${rSum}）`,
      });
    }
    if (qaSessions.length) {
      const cSum = qaSessions.reduce((a, s) => a + (s.comments || 0), 0);
      const rSum = qaSessions.reduce((a, s) => a + (s.replies || 0), 0);
      aggOptions.push({
        id: 'all-qa',
        label: `🗂️ 全量落盘按日汇总（共 ${qaSessions.length} 天 · 含演播室测试 · 评论 ${cSum} · 回复 ${rSum}）`,
      });
    }

    let prev = preserveSelection ? state.session : '';
    if (prev === 'all') prev = liveSessions.length ? 'all-live' : 'all-qa';

    const validIds = new Set([...aggOptions.map(o => o.id), ...sessions.map(s => s.id)]);
    sel.innerHTML = [
      ...aggOptions.map(o => `<option value="${esc(o.id)}">${esc(o.label)}</option>`),
      ...sessions.map(s => `<option value="${esc(s.id)}">${esc(s.label)}</option>`),
    ].join('');

    const defaultOffAir = liveSessions.length ? 'all-live' : (meta.activeQaSession || sessions[0].id);
    const preferred = prev && validIds.has(prev)
      ? prev
      : (meta.liveRecording ? (meta.activeLiveSession || meta.activeQaSession || sessions[0].id) : defaultOffAir);
    state.session = preferred;
    sel.value = preferred;
  }

  const latestTarget = meta.activeQaSession || meta.activeLiveSession || '';
  const followBtn = $('follow-live');
  if (followBtn) followBtn.hidden = !latestTarget || state.session === latestTarget;
  syncExportLinks();
  return meta;
}

async function refreshSnapshot() {
  if (state.loading) return;
  state.loading = true;
  try {
    await refreshSessions(true);
    let snap = null;
    if (state.session === 'all-live' || state.session === 'all-qa') {
      try {
        snap = await getJson(`/api/qa-monitor/snapshot?session=${encodeURIComponent(state.session)}`);
      } catch (err) {
        if (err.status !== 400) throw err;
        const kind = state.session === 'all-qa' ? 'qa' : 'live';
        const targets = (state.sessionsList || []).filter(s => s.kind === kind);
        const partSnaps = await Promise.all(targets.map(s => getJson(`/api/qa-monitor/snapshot?session=${encodeURIComponent(s.id)}`)));
        let extraStages = [];
        if (kind === 'qa') {
          const days = new Set(targets.map(s => s.name.replace(/^qa-(\d{4})(\d{2})(\d{2})\.jsonl$/, '$1-$2-$3')));
          extraStages = await fetchLiveStagesForDays(days);
        }
        snap = mergeSnapshotsClientSide(state.session, partSnaps, extraStages);
      }
    } else {
      const url = state.session
        ? `/api/qa-monitor/snapshot?session=${encodeURIComponent(state.session)}`
        : '/api/qa-monitor/snapshot';
      snap = await getJson(url);
      if (state.session?.startsWith('qa:') && (!snap.stages || !snap.stages.length)) {
        const dayMatch = /^qa:qa-(\d{4})(\d{2})(\d{2})\.jsonl$/.exec(state.session);
        if (dayMatch) {
          const extraStages = await fetchLiveStagesForDays(new Set([`${dayMatch[1]}-${dayMatch[2]}-${dayMatch[3]}`]));
          if (extraStages.length) snap = mergeSnapshotsClientSide(state.session, [snap], extraStages);
        }
      }
    }
    state.snapshot = snap;
    if (snap.session && !state.session) {
      state.session = snap.session;
      syncExportLinks();
    }
    renderAll();
  } catch (error) {
    if ($('status-line')) $('status-line').textContent = `读取提示：${error.message}`;
  } finally {
    state.loading = false;
    updateLivePill();
  }
}

function kpiCard(val, label, sub, tone = '') {
  return `<div class="card ${esc(tone)}"><b>${esc(val)}</b><span class="label">${esc(label)}</span><span class="sub">${esc(sub)}</span></div>`;
}

function renderKpis(s = {}) {
  const box = $('kpi-cards');
  if (!box) return;
  const corpusTotal = s.corpus?.totalExamples ?? '—';
  const avoidCount = s.corpus?.avoidCount ?? 0;
  const contTone = s.continuationPct !== null && s.continuationPct >= 30 ? 'good' : '';
  const aiTone = (s.aiHighCount || 0) > 0 ? 'alert' : '';
  box.innerHTML = [
    kpiCard(`${s.totalComments ?? 0} / ${s.realComments ?? 0}`, '累计评论 / 有效提问与口令', `发言观众 ${s.uniqueSpeakers ?? 0} 人 · 口令 ${s.commandComments ?? 0} 条 · 刷屏 ${s.trivialComments ?? 0} 条`),
    kpiCard(`${s.totalReplies ?? 0} / ${s.playedReplies ?? 0}`, '大肥鱼生成 / 已实播', `含读心潜台词 ${s.subtextCount ?? 0} 轮 · 舞台节目 ${s.stagePerformances ?? 0} 次`),
    kpiCard(fmtVal(s.coveragePct, '%'), '有效提问与口令接住率', `未接住有效提问 ${s.unansweredReal ?? 0} 条`),
    kpiCard(fmtVal(s.continuationPct, '%'), '观众二次接话率（北极星）', `${s.continuedCount ?? 0} / ${s.eligibleContinuation ?? 0} 轮 3 分钟内续聊`, contTone),
    kpiCard(`${s.aiSuspectCount ?? 0} 条`, '疑似 AI 腔自动检出', `占实播 ${fmtVal(s.aiSuspectPct, '%')} · 高危 ${s.aiHighCount ?? 0} 条`, aiTone),
    typeof s.firstSoundP50Sec === 'number'
      ? kpiCard(`${fmtVal(s.firstSoundP50Sec, 's')} / ${fmtVal(s.modelP50Sec, 's')}`, '首响等待 / 模型中位耗时', `弹幕到开口中位（p90 ${fmtVal(s.firstSoundP90Sec, 's')}，念完 ${fmtVal(s.waitP50Sec, 's')}）/ DeepSeek 推理`)
      : kpiCard(`${fmtVal(s.waitP50Sec, 's')} / ${fmtVal(s.modelP50Sec, 's')}`, '念完等待 / 模型中位耗时', '弹幕到这句念完（旧记录没有开口时刻）/ DeepSeek 推理'),
    kpiCard(`👍${s.ratedHumanCount ?? 0} · 🤖${s.ratedAiCount ?? 0} · ✏️${s.rewrittenCount ?? 0}`, '本场人工打标与改写', '改写立即沉淀为正负样本对'),
    kpiCard(`${corpusTotal} 条`, '本机生效示范库总量', `避坑黑名单 ${avoidCount} 条`),
  ].join('');
}

function matchesSearchText(fields, keyword) {
  if (!keyword) return true;
  const q = keyword.toLowerCase();
  return fields.some(f => String(f ?? '').toLowerCase().includes(q));
}

function filterPairs(pairs) {
  return pairs.filter(p => {
    if (state.viewerKey && p.viewerKey !== state.viewerKey && !(p.to || []).some(t => (t.viewer ? `k:${t.viewer}` : `n:${t.name}`) === state.viewerKey)) {
      return false;
    }
    if (state.flagFilter && !(p.aiFlags || []).some(f => f.code === state.flagFilter)) {
      return false;
    }
    if (state.pairFilter === 'ai' && !(p.aiFlags && p.aiFlags.length > 0)) return false;
    if (state.pairFilter === 'dropoff' && p.continuation?.continued !== false) return false;
    if (state.pairFilter === 'continued' && p.continuation?.continued !== true) return false;
    if (state.pairFilter === 'unplayed' && p.played !== false) return false;
    if (state.pairFilter === 'unrated' && Boolean(p.feedback)) return false;
    if (state.pairFilter === 'rated' && !p.feedback) return false;
    if (state.search && !matchesSearchText([
      p.viewerName, p.questionText, p.subtext, p.text, p.aside,
      p.continuation?.nextText, p.feedback?.rewrite?.text,
      ...(p.aiFlags || []).map(f => f.label),
    ], state.search)) {
      return false;
    }
    return true;
  });
}

function renderFilters(snap) {
  const pairs = snap?.pairs || [];
  const stages = snap?.stages || [];
  const counts = {
    all: pairs.length,
    stages: stages.length,
    ai: pairs.filter(p => (p.aiFlags || []).length > 0).length,
    dropoff: pairs.filter(p => p.continuation?.continued === false).length,
    continued: pairs.filter(p => p.continuation?.continued === true).length,
    unplayed: pairs.filter(p => p.played === false).length,
    unrated: pairs.filter(p => !p.feedback).length,
    rated: pairs.filter(p => Boolean(p.feedback)).length,
  };
  const defs = [
    ['all', `全部问答 (${counts.all})`],
    ['stages', `💃 舞台歌舞 (${counts.stages})`],
    ['ai', `🚨 疑似 AI 腔 (${counts.ai})`],
    ['dropoff', `💔 单轮沉默 (${counts.dropoff})`],
    ['continued', `✨ 多轮聊热 (${counts.continued})`],
    ['unplayed', `⏳ 未实播 (${counts.unplayed})`],
    ['unrated', `📝 待打标 (${counts.unrated})`],
    ['rated', `✅ 已打标/改写 (${counts.rated})`],
  ];
  const box = $('pair-filters');
  if (box) {
    box.innerHTML = defs.map(([id, label]) =>
      `<button type="button" class="chip ${state.pairFilter === id ? 'active' : ''}" data-pfilter="${esc(id)}">${esc(label)}</button>`
    ).join('');
  }

  const flagBox = $('ai-flag-chips');
  if (flagBox) {
    const breakdown = snap?.summary?.aiFlagBreakdown || [];
    flagBox.innerHTML = breakdown.map(f =>
      `<button type="button" class="chip flag ${state.flagFilter === f.code ? 'active' : ''}" data-ffilter="${esc(f.code)}">${esc(f.label)} ×${esc(f.count)}</button>`
    ).join('');
  }

  const vChip = $('viewer-chip'), vLabel = $('viewer-chip-label');
  if (vChip && vLabel) {
    if (state.viewerKey) {
      vChip.hidden = false;
      vLabel.textContent = `聚焦观众：${state.viewerName || state.viewerKey}`;
    } else {
      vChip.hidden = true;
    }
  }
}

function commentBadge(c) {
  if (c.status === 'played') return '<span class="tag played">已播回</span>';
  if (c.status === 'replied') return '<span class="tag replied">已生成</span>';
  if (c.status === 'command') return `<span class="tag command">${esc(c.commandLabel || '才艺/点歌口令')}</span>`;
  if (c.status === 'trivial') return '<span class="tag trivial">互动刷屏</span>';
  return '<span class="tag missed">未接住</span>';
}

function renderLeftPane(snap) {
  const comments = snap?.comments || [];
  const viewers = snap?.viewers || [];
  const missedCount = comments.filter(c => c.status === 'unanswered' && !c.trivial).length;
  if ($('tab-comments')) {
    $('tab-comments').textContent = `实时评论流 (${comments.length})`;
    $('tab-comments').classList.toggle('active', state.leftTab === 'comments');
  }
  if ($('tab-viewers')) {
    $('tab-viewers').textContent = `多轮互动榜 (${viewers.length})`;
    $('tab-viewers').classList.toggle('active', state.leftTab === 'viewers');
  }
  if ($('comment-filter-wrap')) {
    $('comment-filter-wrap').style.display = state.leftTab === 'comments' ? '' : 'none';
  }

  const box = $('left-list');
  if (!box) return;

  if (state.leftTab === 'viewers') {
    const list = viewers.filter(v => !state.search || matchesSearchText([v.name], state.search));
    if (!list.length) {
      box.innerHTML = '<div class="empty">暂无发言观众数据</div>';
      return;
    }
    box.innerHTML = list.map(v => `
      <div class="c-row">
        <div class="c-meta">
          <button type="button" class="v-btn" data-viewer="${esc(v.key)}" data-vname="${esc(v.name)}">${esc(v.name)}</button>
          <span>最近 ${esc(clock(v.lastAt))}</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
          <span class="tag trivial">评论 ${esc(v.comments)}（有效 ${esc(v.realComments)}）</span>
          <span class="tag played">被回 ${esc(v.answered)}</span>
          ${v.continued > 0 ? `<span class="tag cont">✨ 二次接话 ${esc(v.continued)} 次</span>` : ''}
        </div>
      </div>
    `).join('');
    return;
  }

  const filteredComments = comments.filter(c => {
    if (state.onlyMissed && (c.status !== 'unanswered' || c.trivial)) return false;
    if (state.viewerKey && c.viewerKey !== state.viewerKey) return false;
    if (state.search && !matchesSearchText([c.name, c.text], state.search)) return false;
    return true;
  });

  if (!filteredComments.length) {
    box.innerHTML = `<div class="empty">${state.onlyMissed ? `太棒了，当前没有漏掉的有效提问（共未接 ${esc(missedCount)} 条）` : '暂无匹配的直播间评论记录'}</div>`;
    return;
  }

  box.innerHTML = filteredComments.map(c => `
    <div class="c-row ${c.status === 'unanswered' && !c.trivial ? 'unanswered' : ''}">
      <div class="c-meta">
        <span>
          ${esc(clock(c.t))} · ${esc(c.origin === 'studio' ? '演播室' : '抖音弹幕')} ·
          <button type="button" class="v-btn" data-viewer="${esc(c.viewerKey)}" data-vname="${esc(c.name)}">${esc(c.name)}</button>
        </span>
        <span>
          ${commentBadge(c)}
          ${c.status === 'unanswered' && !c.trivial ? ` <button type="button" class="mini-link" data-teach="${esc(c.text)}">写示范</button>` : ''}
        </span>
      </div>
      <div class="c-text">${esc(c.text)}</div>
    </div>
  `).join('');
}

function continuationBadge(cont) {
  if (!cont) return '';
  if (cont.continued === true) return `<span class="tag cont">✨ +${esc(cont.afterSec)}s 观众追评</span>`;
  if (cont.continued === false) return '<span class="tag drop">💔 单轮沉默</span>';
  if (cont.status === 'waiting') return '<span class="tag replied">⏳ 观察接话中…</span>';
  if (cont.status === 'farewell') return '<span class="tag trivial">👋 晚安收尾</span>';
  return '';
}

function feedbackBadge(fb) {
  if (!fb) return '';
  if (fb.rewrite?.text) return '<span class="tag fb">✏️ 已改写沉淀 DPO</span>';
  if (fb.rating === 'human') return '<span class="tag played">👍 已标像真人</span>';
  if (fb.rating === 'ai') return '<span class="tag high">🤖 已拉黑句式</span>';
  return '';
}

function renderQaCard(p, idx) {
  const riskCls = p.aiRisk === 'high' ? 'risk-high' : p.aiRisk === 'warn' ? 'risk-warn' : p.continuation?.continued === true ? 'continued' : '';
  const aiBadges = (p.aiFlags || []).length
    ? p.aiFlags.map(f => `<span class="tag ${f.level === 'high' ? 'high' : 'warn'}">${f.level === 'high' ? '🚨 ' : '⚠️ '}${esc(f.label)}</span>`).join('')
    : '<span class="tag natural">🌿 语感自然</span>';

  const toLines = (p.to || []).length
    ? p.to.map(x => {
      const vKey = x.viewer ? `k:${x.viewer}` : x.name ? `n:${x.name}` : '';
      return `<div><button type="button" class="v-btn" data-viewer="${esc(vKey)}" data-vname="${esc(x.name || '观众')}">${esc(x.name || '观众')}</button>：<b>${esc(x.text || '—')}</b></div>`;
    }).join('')
    : '<div><span style="color:var(--muted)">（无对应单条弹幕）</span></div>';

  const ratable = p.topic !== 'roundup' && Boolean(p.questionText);
  const draft = state.openEditors.get(p.speech || `idx-${idx}`);
  const key = p.speech || `idx-${idx}`;

  const editorHtml = draft ? `
    <div class="editor" data-editor="${esc(key)}">
      <textarea maxlength="120" aria-label="改写大肥鱼的回答" placeholder="写一句更有活人感、能勾住对方接着聊的回答（1–120字）">${esc(draft.text)}</textarea>
      <div class="editor-row">
        <input type="text" maxlength="20" aria-label="改写小声嘀咕" placeholder="小声嘀咕（选填，20字内）" value="${esc(draft.aside)}">
        <button type="button" class="btn primary" data-act="save" data-idx="${esc(idx)}">保存改写并立即生效</button>
        <button type="button" class="btn" data-act="cancel" data-idx="${esc(idx)}">取消</button>
      </div>
    </div>
  ` : '';

  return `
    <article class="qa-card ${esc(riskCls)}" data-idx="${esc(idx)}" data-speech="${esc(key)}">
      <div class="qa-meta">
        <span>
          <b>${esc(clock(p.t))}</b>
          · ${p.played ? '<span class="tag played">已实播</span>' : '<span class="tag missed">未播出</span>'}
          · ${esc(p.source || 'unknown')}${p.model ? ` (${esc(p.model)})` : ''}
          ${p.ms !== null && p.ms !== undefined ? ` · ${esc((p.ms / 1000).toFixed(1))}s` : ''}
          · ${esc(p.business || 'mailbox')}${p.topic ? `/${esc(p.topic)}` : ''}
        </span>
        <div class="qa-badges">
          ${aiBadges}
          ${continuationBadge(p.continuation)}
          ${feedbackBadge(p.feedback)}
        </div>
      </div>

      <div class="qa-q">${toLines}</div>

      ${p.subtext ? `<div class="qa-subtext">💭 <b>开口前读心潜台词</b>：${esc(p.subtext)}</div>` : ''}

      <div class="qa-a">
        🐟 <b>大肥鱼回答</b>（${esc(String(p.text || '').length)}字）：${esc(p.text)}
        ${p.aside ? `<div class="qa-aside">（小声嘀咕）${esc(p.aside)}</div>` : ''}
      </div>

      ${p.feedback?.rewrite?.text ? `
        <div class="qa-rewrite-saved">
          ✅ <b>人工改写示范（已入库）</b>：${esc(p.feedback.rewrite.text)}
          ${p.feedback.rewrite.aside ? ` <span style="opacity:.85">（小声：${esc(p.feedback.rewrite.aside)}）</span>` : ''}
        </div>
      ` : ''}

      ${p.continuation?.continued === true ? `
        <div class="qa-next">
          ↪ <b>观众 +${esc(p.continuation.afterSec)} 秒后接着聊</b>：「${esc(p.continuation.nextText)}」
        </div>
      ` : ''}

      <div class="qa-foot">
        <span style="font-size:12px;color:var(--muted)">情绪：${esc(p.emotion || 'neutral')} · 动作：${esc(p.gesture || '—')} · 声线：${esc(p.voiceStyle || 'gentle')}</span>
        <div class="qa-actions">
          ${ratable ? `
            <button type="button" data-act="human" data-idx="${esc(idx)}">👍 像真人</button>
            <button type="button" data-act="ai" data-idx="${esc(idx)}">🤖 像AI</button>
            <button type="button" data-act="edit" data-idx="${esc(idx)}">✏️ 现场改写</button>
          ` : '<span style="font-size:12px;color:var(--muted)">打包合答回合不单条入库</span>'}
        </div>
      </div>
      ${editorHtml}
    </article>
  `;
}

function stageIcon(stage) {
  if (stage === 'song') return '🎵';
  if (stage === 'dance') return '💃';
  if (stage === 'clip') return '🎬';
  if (stage === 'theatre') return '🎹';
  if (stage === 'comedy') return '🎙️';
  if (stage === 'game') return '🎲';
  if (stage === 'meal') return '🍱';
  return '✨';
}

function renderStageCard(st) {
  const icon = stageIcon(st.stage);
  const dur = st.durationSec !== null && st.durationSec !== undefined ? `${st.durationSec}s` : '';
  return `
    <div class="stage-card">
      <span>
        <b>${esc(clock(st.t))}</b>
        · <span class="tag stage">${icon} ${esc(st.stageLabel || st.stage)}</span>
        <b>「${esc(st.title || st.stageLabel || st.stage)}」</b>
        ${st.clipId ? `<span style="color:var(--muted);font-size:12px">(${esc(st.clipId)})</span>` : ''}
      </span>
      <span style="font-size:12px;color:var(--muted)">
        触发：${esc(st.triggerLabel || '系统排播')}${dur ? ` · 时长 ${esc(dur)}` : ''}
      </span>
    </div>
  `;
}

function filterStages(stages) {
  return stages.filter(st => {
    if (state.search && !matchesSearchText([st.title, st.stageLabel, st.triggerLabel, st.clipId], state.search)) {
      return false;
    }
    return true;
  });
}

function renderQaPane(snap) {
  const allPairs = snap?.pairs || [];
  const allStages = snap?.stages || [];
  const box = $('qa-list');
  if (!box) return;

  if (state.pairFilter === 'stages') {
    const filteredStages = filterStages(allStages);
    state.renderedPairs = [];
    if ($('qa-count-note')) {
      $('qa-count-note').textContent = `当前展示 ${filteredStages.length} / 共 ${allStages.length} 次舞台歌舞才艺`;
    }
    if (!filteredStages.length) {
      box.innerHTML = '<div class="empty">当前筛选条件下暂无舞台歌舞或才艺短片记录。</div>';
      return;
    }
    box.innerHTML = filteredStages.map(st => renderStageCard(st)).join('');
    return;
  }

  const filtered = filterPairs(allPairs);
  state.renderedPairs = filtered;
  const shouldInterleave = state.interleaveStages && state.pairFilter === 'all' && !state.viewerKey && !state.flagFilter;
  const filteredStages = shouldInterleave ? filterStages(allStages) : [];

  if ($('qa-count-note')) {
    const stageSuffix = shouldInterleave && filteredStages.length ? ` · 穿插 ${filteredStages.length} 次舞台节目` : '';
    $('qa-count-note').textContent = `当前展示 ${filtered.length} / 共 ${allPairs.length} 轮问答${stageSuffix}`;
  }

  if (!filtered.length && !filteredStages.length) {
    box.innerHTML = '<div class="empty">当前筛选条件下没有匹配的观众提问与大肥鱼回答记录。</div>';
    return;
  }

  if (shouldInterleave && filteredStages.length) {
    const timeline = [
      ...filtered.map((p, idx) => ({kind: 'pair', t: p.t || '', p, idx})),
      ...filteredStages.map(st => ({kind: 'stage', t: st.t || '', st})),
    ].sort((a, b) => String(b.t).localeCompare(String(a.t)));
    box.innerHTML = timeline.map(item => item.kind === 'stage' ? renderStageCard(item.st) : renderQaCard(item.p, item.idx)).join('');
    return;
  }

  box.innerHTML = filtered.map((p, idx) => renderQaCard(p, idx)).join('');
}

function renderAll() {
  const snap = state.snapshot;
  if (!snap) return;
  const s = snap.summary || {};
  const startDay = s.start ? s.start.slice(0, 10) : '';
  const endDay = s.end ? s.end.slice(0, 10) : '';
  state.multiDay = Boolean((startDay && endDay && startDay !== endDay) || state.session === 'all-live' || state.session === 'all-qa');
  const endText = s.end ? (endDay !== startDay ? `${endDay} ${s.end.slice(11, 19)}` : s.end.slice(11, 19)) : '现在';
  const range = s.start
    ? `${startDay} ${s.start.slice(11, 19)} 至 ${endText}（北京时间）`
    : '当前账本尚无记录（在演播台发一句话或连接抖音弹幕后立即落盘展示）';
  const labelMap = {'all-live': '全部历史开播场次汇总', 'all-qa': '全量落盘按日汇总（含本地测试）'};
  const sessionTitle = labelMap[snap.session] || snap.session || '';
  if ($('status-line')) {
    $('status-line').textContent = `${sessionTitle ? `当前数据源：${sessionTitle} · ` : ''}${range}`;
  }
  renderKpis(s);
  renderFilters(snap);
  renderLeftPane(snap);
  renderQaPane(snap);
  updateLivePill();
}

function csvCellClient(value) {
  let text = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = "'" + text;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildClientCsv(snap) {
  const header = [
    '北京时间', '观众昵称', '观众提问', '阿鲸读心潜台词(subtext)', '大肥鱼回答(text)', '小声嘀咕(aside)',
    '情绪(emotion)', '动作(gesture)', '声线(voiceStyle)', '是否实播', '模型耗时(ms)',
    '后续接话状态', '观众下一句反馈', 'AI腔自动诊断', '人工打标', '人工改写示范',
  ];
  const pairsChrono = [...(snap?.pairs || [])].reverse();
  const rows = [header, ...pairsChrono.map(p => [
    p.t ? p.t.slice(0, 19).replace('T', ' ') : '',
    p.viewerName || '',
    p.questionText || '',
    p.subtext || '',
    p.text || '',
    p.aside || '',
    p.emotion || '',
    p.gesture || '',
    p.voiceStyle || '',
    p.played ? '已播出' : '未播出',
    p.ms ?? '',
    p.continuation?.continued === true ? `${p.continuation.afterSec}秒后接话` : p.continuation?.continued === false ? '单轮沉默' : (p.continuation?.status || ''),
    p.continuation?.nextText || '',
    (p.aiFlags || []).map(f => f.label).join(' | ') || '自然',
    p.feedback?.rewrite ? '已改写(DPO)' : p.feedback?.rating === 'human' ? '像真人' : p.feedback?.rating === 'ai' ? '像AI' : '',
    p.feedback?.rewrite?.text ? `${p.feedback.rewrite.text}${p.feedback.rewrite.aside ? ` （小声：${p.feedback.rewrite.aside}）` : ''}` : '',
  ])];
  return '\uFEFF' + rows.map(row => row.map(csvCellClient).join(',')).join('\r\n') + '\r\n';
}

function buildClientMarkdown(snap) {
  const s = snap?.summary || {};
  return [
    `# 大肥鱼问答质量与去AI化复盘报告 · ${state.session || '汇总'}`,
    '',
    `- **评论落盘**：总计 ${s.totalComments ?? 0} 条（有效提问/口令 ${s.realComments ?? 0} 条，其中才艺/点歌口令 ${s.commandComments ?? 0} 条，纯互动刷屏 ${s.trivialComments ?? 0} 条），发言观众 ${s.uniqueSpeakers ?? 0} 人`,
    `- **问答接住率**：生成回复 ${s.totalReplies ?? 0} 条，实播 ${s.playedReplies ?? 0} 条，有效覆盖率 **${fmtVal(s.coveragePct, '%')}**（未接住 ${s.unansweredReal ?? 0} 条）`,
    `- **舞台歌舞才艺**：共演出 ${s.stagePerformances ?? 0} 次`,
    `- **真人感核心北极星 · 观众二次接话率**：**${fmtVal(s.continuationPct, '%')}**（${s.continuedCount ?? 0} / ${s.eligibleContinuation ?? 0} 轮在 3 分钟内继续发言）`,
    `- **疑似 AI 腔检出**：${s.aiSuspectCount ?? 0} 条（${fmtVal(s.aiSuspectPct, '%')}）`,
    '',
  ].join('\n');
}

function downloadClientBlob(filename, mime, content) {
  const blob = new Blob([content], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function submitFeedback(pair, rating, rewrite = null) {
  const body = {
    speechId: pair.speech || '',
    rating,
    business: pair.business || 'mailbox',
    viewer: String(pair.questionText || '').slice(0, 200),
    reply: {text: pair.text, ...(pair.aside ? {aside: pair.aside} : {})},
    ...(rewrite ? {rewrite} : {}),
    note: `问答监控大盘 ${state.session || ''}`.trim(),
  };
  const res = await fetch('/api/reply-feedback', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '反馈保存失败');
  return data;
}

// Event bindings
$('session')?.addEventListener('change', e => {
  state.session = e.target.value;
  syncExportLinks();
  void refreshSnapshot();
});

$('follow-live')?.addEventListener('click', () => {
  state.session = state.activeQaSession || state.activeLiveSession || '';
  syncExportLinks();
  void refreshSnapshot();
});

$('auto-refresh')?.addEventListener('change', () => updateLivePill());
$('btn-refresh')?.addEventListener('click', () => void refreshSnapshot());

$('search')?.addEventListener('input', e => {
  state.search = e.target.value.trim();
  renderAll();
});

$('only-missed')?.addEventListener('change', e => {
  state.onlyMissed = e.target.checked;
  renderLeftPane(state.snapshot);
});

$('interleave-stages')?.addEventListener('change', e => {
  state.interleaveStages = e.target.checked;
  renderQaPane(state.snapshot);
});

$('tab-comments')?.addEventListener('click', () => {
  state.leftTab = 'comments';
  renderLeftPane(state.snapshot);
});

$('tab-viewers')?.addEventListener('click', () => {
  state.leftTab = 'viewers';
  renderLeftPane(state.snapshot);
});

$('clear-viewer')?.addEventListener('click', () => {
  state.viewerKey = '';
  state.viewerName = '';
  renderAll();
});

$('export-csv')?.addEventListener('click', async e => {
  if (state.session !== 'all-live' && state.session !== 'all-qa') return;
  e.preventDefault();
  try {
    const res = await fetch(`/api/qa-monitor/export?session=${encodeURIComponent(state.session)}&format=csv`, {cache: 'no-store'});
    if (res.ok) {
      downloadClientBlob(`qa-review-${state.session}.csv`, 'text/csv;charset=utf-8', await res.text());
      return;
    }
  } catch {}
  if (state.snapshot) downloadClientBlob(`qa-review-${state.session}.csv`, 'text/csv;charset=utf-8', buildClientCsv(state.snapshot));
});

$('export-dpo')?.addEventListener('click', async e => {
  if (state.session !== 'all-live' && state.session !== 'all-qa') return;
  e.preventDefault();
  try {
    const res = await fetch(`/api/qa-monitor/export?session=${encodeURIComponent(state.session)}&format=dpo`, {cache: 'no-store'});
    if (res.ok) {
      downloadClientBlob(`dpo-training-${state.session}.jsonl`, 'application/x-ndjson;charset=utf-8', await res.text());
      return;
    }
    const fallback = await fetch('/api/qa-monitor/export?format=dpo', {cache: 'no-store'});
    if (fallback.ok) {
      downloadClientBlob(`dpo-training-${state.session}.jsonl`, 'application/x-ndjson;charset=utf-8', await fallback.text());
      return;
    }
  } catch {}
  toast('导出训练对失败，请重试');
});

$('copy-md')?.addEventListener('click', async () => {
  try {
    const q = state.session ? `session=${encodeURIComponent(state.session)}&` : '';
    const res = await fetch(`/api/qa-monitor/export?${q}format=md`, {cache: 'no-store'});
    const md = res.ok ? await res.text() : (state.snapshot ? buildClientMarkdown(state.snapshot) : '');
    if (!md) throw new Error('导出失败');
    await navigator.clipboard?.writeText(md);
    toast('问答质量与去 AI 化复盘报告（MD）已复制到剪贴板');
  } catch {
    toast('复制失败，请使用左侧导出 CSV 或检查浏览器剪贴板权限');
  }
});

$('teach-form')?.addEventListener('submit', async e => {
  e.preventDefault();
  const viewer = $('teach-viewer')?.value.trim();
  const text = $('teach-reply')?.value.trim();
  const aside = $('teach-aside')?.value.trim();
  const business = $('teach-business')?.value || 'mailbox';
  if (!viewer || !text) {
    toast('请先填好观众提问和大肥鱼的示范回答');
    return;
  }
  try {
    const res = await fetch('/api/reply-feedback', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        direct: true,
        rating: 'human',
        business,
        viewer,
        reply: {text, emotion: 'happy', gesture: 'nod', voiceStyle: 'lively', ...(aside ? {aside} : {})},
        note: '问答监控大盘主动示范',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '提交失败');
    $('teach-viewer').value = '';
    $('teach-reply').value = '';
    $('teach-aside').value = '';
    toast(`已存入本机示范库（共 ${data.examples} 条），下一轮立即参考`);
    void refreshSnapshot();
  } catch (err) {
    toast(err.message || '保存失败，请重试');
  }
});

document.addEventListener('input', e => {
  const editor = e.target.closest('.editor');
  if (!editor) return;
  const key = editor.dataset.editor;
  if (!key) return;
  const text = editor.querySelector('textarea')?.value ?? '';
  const aside = editor.querySelector('input')?.value ?? '';
  state.openEditors.set(key, {text, aside});
});

document.addEventListener('focusin', updateLivePill);
document.addEventListener('focusout', () => setTimeout(updateLivePill, 50));

document.addEventListener('click', async e => {
  const pBtn = e.target.closest('button[data-pfilter]');
  if (pBtn) {
    state.pairFilter = pBtn.dataset.pfilter || 'all';
    renderAll();
    return;
  }
  const fBtn = e.target.closest('button[data-ffilter]');
  if (fBtn) {
    const code = fBtn.dataset.ffilter || '';
    state.flagFilter = state.flagFilter === code ? '' : code;
    renderAll();
    return;
  }
  const vBtn = e.target.closest('button[data-viewer]');
  if (vBtn && vBtn.dataset.viewer) {
    if (state.viewerKey === vBtn.dataset.viewer) {
      state.viewerKey = '';
      state.viewerName = '';
    } else {
      state.viewerKey = vBtn.dataset.viewer;
      state.viewerName = vBtn.dataset.vname || '';
    }
    renderAll();
    return;
  }
  const teachBtn = e.target.closest('button[data-teach]');
  if (teachBtn) {
    const drawer = $('teach-drawer');
    if (drawer) drawer.open = true;
    if ($('teach-viewer')) $('teach-viewer').value = teachBtn.dataset.teach || '';
    $('teach-reply')?.focus();
    return;
  }

  const actBtn = e.target.closest('button[data-act]');
  if (!actBtn) return;
  const idx = Number(actBtn.dataset.idx);
  const pair = (state.renderedPairs || [])[idx];
  if (!pair) return;
  const key = pair.speech || `idx-${idx}`;
  const act = actBtn.dataset.act;

  if (act === 'edit') {
    state.openEditors.set(key, {
      text: pair.feedback?.rewrite?.text || pair.text || '',
      aside: pair.feedback?.rewrite?.aside ?? pair.aside ?? '',
    });
    renderQaPane(state.snapshot);
    const box = document.querySelector(`.editor[data-editor="${CSS.escape(key)}"] textarea`);
    box?.focus();
    updateLivePill();
    return;
  }
  if (act === 'cancel') {
    state.openEditors.delete(key);
    renderQaPane(state.snapshot);
    updateLivePill();
    return;
  }
  if (act === 'save') {
    const draft = state.openEditors.get(key);
    const text = String(draft?.text ?? '').trim();
    const aside = String(draft?.aside ?? '').trim();
    if (!text) {
      toast('请先填写改写后的大肥鱼台词');
      return;
    }
    try {
      const res = await submitFeedback(pair, 'ai', {text, ...(aside ? {aside} : {})});
      state.openEditors.delete(key);
      toast(`改写已入库（当前示范库 ${res.examples} 条），同类提问立即参考`);
      await refreshSnapshot();
    } catch (err) {
      toast(err.message || '保存改写失败');
    }
    return;
  }
  if (act === 'human' || act === 'ai') {
    try {
      const res = await submitFeedback(pair, act);
      toast(act === 'human' ? `👍 已收进正例示范库（共 ${res.examples} 条）` : '🤖 已记入避坑黑名单，后续不再复读该说法');
      await refreshSnapshot();
    } catch (err) {
      toast(err.message || '打标失败');
    }
  }
});

// Start initial load + 2.5s non-intrusive live polling
void refreshSnapshot();
setInterval(() => {
  if (!$('auto-refresh')?.checked) return;
  if (document.hidden) return;
  if (isEditing()) {
    updateLivePill();
    return;
  }
  void refreshSnapshot();
}, 2500);

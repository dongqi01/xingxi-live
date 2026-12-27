import {SHORT_THEATRE_CLIPS} from './short-theatre-library.js';
import {STAGE_CLIP_POOLS, STAGE_CLIP_MIN_SHOW_SECONDS, stageClipIsLong, stageClipTimeRule, stageClipAutoAllowed} from './stage-clip-policy.js';
import {STAGE_LOOPS} from './stage-loops.js';

export const DISABLED_CLIPS_KEY = 'ajing_disabled_clips_v1';
const SAFE_MEDIA_URL = /^\/theatre\/[a-z0-9._-]+\.(?:mp4|webm)$/iu;

const AUDIO_LABELS = Object.freeze({
  'bgm-and-original': '配乐 + 原声',
  'original-audio': '角色原声',
  'bgm-only': '纯背景配乐',
  dub: '后期配音',
  'original-song': '完整原曲 MV',
  piano: '原创钢琴曲',
  silent: '无声短片',
  'loop-silent': '静音常驻底片',
});

const GROUP_LABELS = Object.freeze({
  dance: 'dance · 舞蹈',
  nag: 'nag · 叮嘱提醒',
  duo: 'duo · 双人互动',
  cute: 'cute · 可爱日常',
  gag: 'gag · 搞笑短梗',
  thanks: 'thanks · 礼物谢礼',
  signoff: 'signoff · 下班收工',
});

const LOOP_PURPOSE_LABELS = Object.freeze({
  singing: '唱歌时铺满舞台（握麦演唱）',
  'chat-idle': '日常聊天 · 待机呼吸（透明通道叠房间）',
  'chat-think': '日常聊天 · 读信思考（透明通道叠房间）',
  'chat-talk': '日常聊天 · 开口说话（透明通道叠房间）',
});

export const CATEGORY_DEFS = Object.freeze([
  Object.freeze({id: 'active', label: '全部在册节目'}),
  Object.freeze({id: 'show', label: '★ 精品才艺 show-*'}),
  Object.freeze({id: 'clip', label: '⚡ 10秒短才艺 clip-*'}),
  Object.freeze({id: 'dance-mv', label: '💃 点舞 MV'}),
  Object.freeze({id: 'theatre', label: '🎹 小剧场与钢琴'}),
  Object.freeze({id: 'routine', label: '💧 日常状态动作'}),
  Object.freeze({id: 'loop', label: '🎞 舞台常驻底片'}),
  Object.freeze({id: 'orphan', label: '📦 未引用冗余文件'}),
  Object.freeze({id: 'all', label: '全部汇总'}),
]);

const esc = value => String(value ?? '').replace(/[&<>"']/gu, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '时长未知';
  return `${seconds.toFixed(1)}s`;
}

function defaultCuration() {
  return {enabled: true, decision: 'keep', note: '', updatedAt: 0};
}

export function buildTalentCatalog({
  theatreClips = SHORT_THEATRE_CLIPS,
  stageLoops = STAGE_LOOPS,
  files = [],
} = {}) {
  const fileByUrl = new Map();
  for (const f of Array.isArray(files) ? files : []) {
    if (f && typeof f.url === 'string') fileByUrl.set(f.url, f);
  }
  const referencedUrls = new Set();
  const catalog = [];
  let order = 0;

  const sortedTheatre = [...theatreClips].sort((a, b) => {
    const rank = clip => {
      if (clip.kind === 'stage-clip') return stageClipIsLong(clip) ? 1 : 2;
      if (clip.kind === 'dance-mv') return 3;
      if (clip.kind === 'daily-routine') return 5;
      return 4;
    };
    return rank(a) - rank(b);
  });

  for (const clip of sortedTheatre) {
    referencedUrls.add(clip.url);
    const fileInfo = fileByUrl.get(clip.url) || null;
    const isStage = clip.kind === 'stage-clip';
    const isRoutine = clip.kind === 'daily-routine';
    const isLong = isStage && stageClipIsLong(clip);
    const manualOnly = isStage && !stageClipAutoAllowed(clip.id);
    const inRandomPool = isStage && isLong && STAGE_CLIP_POOLS.request.includes(clip.group);
    const timeRule = isStage ? stageClipTimeRule(clip.id) : null;
    const category = isStage ? (isLong ? 'show' : 'clip') : isRoutine ? 'routine' : clip.kind === 'dance-mv' ? 'dance-mv' : 'theatre';
    const categoryLabel = {
      show: manualOnly ? '精品才艺 · 仅点名触发' : '精品才艺 · 轮播主力',
      clip: '10s 短才艺 · 功能/点名',
      routine: '阿鲸日常 · 每 40 分钟触发',
      'dance-mv': '点舞 MV 成片',
      theatre: clip.kind === 'piano' ? '深海琴房 · 钢琴' : '海底小剧场 · 短片',
    }[category];

    const triggers = [];
    if (isRoutine) triggers.push('每 40 分钟自动触发日常喝水（先开口说累了喝口水缓一下，不进才艺池）');
    if (inRandomPool && !manualOnly) triggers.push('「表演个才艺 / 来个才艺」随机池', '（自动放映已关）');
    if (manualOnly) triggers.push('仅限观众点名口令或下播收工触发（不进中场自动轮播）');
    if (timeRule) triggers.push(timeRule.label);
    if (isStage && clip.group === 'thanks') triggers.push('收到礼物自动谢礼');
    if (isStage && clip.group === 'signoff') triggers.push('下班收工仪式专用');
    if (isStage && STAGE_CLIP_POOLS.like.includes(clip.group) && clip.group !== 'thanks') triggers.push('点赞目标达成 / 礼物后备');
    if (clip.kind === 'dance-mv') triggers.push('送礼解锁：爱你哟/心愿池满池（阿鲸）· 520钻+献舞（汐姐）');

    const commandWords = [];
    if (clip.command) {
      if (clip.id === 'show-off-work') commandWords.push('催下班 / 催我下班（「下班」二字留给收工流程）');
      else commandWords.push(clip.command);
    }
    if (Array.isArray(clip.aliases) && clip.aliases.length) {
      commandWords.push(...clip.aliases.filter(a => a !== clip.command));
    }

    const fullStage = isStage || isRoutine;
    const shift = fullStage ? (Number.isFinite(clip.frame?.shift) ? clip.frame.shift : 6) : 0;
    const scale = fullStage ? (Number.isFinite(clip.frame?.scale) ? clip.frame.scale : 1) : 1;
    const backdrop = fullStage ? 'stage-clip' : clip.layered ? 'layered-dance' : 'raw';
    const crop = fullStage ? 'cover' : 'contain';

    catalog.push({
      order: order++,
      id: clip.id,
      title: clip.title,
      subtitle: clip.subtitle || '',
      category,
      categoryLabel,
      activeCatalog: true,
      canMuteLive: true,
      kind: clip.kind,
      group: clip.group || (clip.kind === 'dance-mv' ? 'dance' : ''),
      inRandomPool,
      timeWindowLabel: timeRule?.shortLabel || '',
      timeWindowDetail: timeRule?.label || '',
      reviewPending: clip.reviewPending === true || clip.verification?.humanListeningApproved === false,
      reviewScore: Number.isFinite(clip.reviewScore) ? clip.reviewScore : null,
      performer: clip.performer || (clip.layered ? 'xijie' : 'ajing'),
      audioMode: clip.audioMode || 'unknown',
      audioLabel: AUDIO_LABELS[clip.audioMode] || clip.audioMode || '未知音轨',
      url: SAFE_MEDIA_URL.test(clip.url || '') ? clip.url : '',
      playbackUrl: SAFE_MEDIA_URL.test(clip.url || '') ? `${clip.url}?v=${encodeURIComponent(clip.verification?.sha256 || '1')}` : '',
      fileName: (clip.url || '').replace('/theatre/', ''),
      duration: Number(clip.verification?.duration) || 0,
      width: Number(clip.verification?.width) || 0,
      height: Number(clip.verification?.height) || 0,
      bytes: fileInfo?.bytes || 0,
      triggers,
      commandText: isRoutine ? '非才艺展示（每 40 分钟日常自动喝水）' : (commandWords.join(' / ') || '无点名口令'),
      description: clip.description || '',
      backdrop,
      crop,
      shift,
      scale,
      loop: false,
    });
  }

  for (const loop of stageLoops) {
    referencedUrls.add(loop.url);
    const fileInfo = fileByUrl.get(loop.url) || null;
    const isChat = String(loop.purpose || '').startsWith('chat-');
    catalog.push({
      order: order++,
      id: loop.id,
      title: loop.title,
      subtitle: '舞台常驻底片',
      category: 'loop',
      categoryLabel: '日常常驻底片',
      activeCatalog: false,
      canMuteLive: false,
      kind: 'stage-loop',
      group: '',
      inRandomPool: false,
      reviewPending: false,
      reviewScore: null,
      performer: 'ajing',
      audioMode: 'loop-silent',
      audioLabel: AUDIO_LABELS['loop-silent'],
      url: SAFE_MEDIA_URL.test(loop.url || '') ? loop.url : '',
      playbackUrl: SAFE_MEDIA_URL.test(loop.url || '') ? `${loop.url}?v=${encodeURIComponent(loop.verification?.sha256 || '1')}` : '',
      fileName: (loop.url || '').replace('/theatre/', ''),
      duration: Number(loop.verification?.duration) || 0,
      width: Number(loop.verification?.width) || 0,
      height: Number(loop.verification?.height) || 0,
      bytes: fileInfo?.bytes || 0,
      triggers: [LOOP_PURPOSE_LABELS[loop.purpose] || `舞台常驻（${loop.purpose}）`],
      commandText: '非点播节目（由 stage-loops.js 自动铺底）',
      description: isChat ? '透明 WebM 人物层，直播时叠在 4K 深海房间背景前无缝切换。' : '唱歌时铺满 9:16 舞台的静音演唱画面。',
      backdrop: isChat ? 'chat-room' : 'stage-clip',
      crop: 'cover',
      shift: 0,
      scale: 1,
      loop: true,
    });
  }

  for (const file of Array.isArray(files) ? files : []) {
    if (!file || typeof file.url !== 'string' || referencedUrls.has(file.url) || !SAFE_MEDIA_URL.test(file.url)) continue;
    const safeId = `orphan--${file.name}`.slice(0, 95);
    catalog.push({
      order: order++,
      id: safeId,
      title: file.name.replace(/\.(?:mp4|webm)$/iu, ''),
      subtitle: '未引用冗余文件',
      category: 'orphan',
      categoryLabel: '未引用旧版 / 候选废片',
      activeCatalog: false,
      canMuteLive: false,
      kind: 'orphan-file',
      group: '',
      inRandomPool: false,
      reviewPending: false,
      reviewScore: null,
      performer: 'ajing',
      audioMode: 'unknown',
      audioLabel: '未接入片库',
      url: file.url,
      playbackUrl: `${file.url}?v=${encodeURIComponent(String(file.mtimeMs || 1))}`,
      fileName: file.name,
      duration: 0,
      width: 0,
      height: 0,
      bytes: Number(file.bytes) || 0,
      triggers: ['当前未接入任何清单，直播间不会播放'],
      commandText: '可在此试看确认，若无保留价值可标「待删除」统一清理',
      description: '存在于 prototype/public/theatre/ 目录中，但未被 stage-clips.js / ai-dance-library.js / stage-loops.js 引用。',
      backdrop: 'raw',
      crop: 'contain',
      shift: 0,
      scale: 1,
      loop: false,
    });
  }

  return catalog;
}

export function getItemCuration(curationMap, item) {
  const entry = curationMap?.[item.id];
  if (!entry) return defaultCuration();
  return {
    enabled: entry.enabled !== false,
    decision: ['keep', 'optimize', 'delete'].includes(entry.decision) ? entry.decision : 'keep',
    note: typeof entry.note === 'string' ? entry.note : '',
    updatedAt: Number(entry.updatedAt) || 0,
  };
}

export function filterTalentItems(catalog, curationMap, {
  category = 'active',
  pool = 'all',
  decision = 'all',
  query = '',
} = {}) {
  const needle = String(query || '').trim().toLowerCase();
  return catalog.filter(item => {
    if (category === 'active' && !item.activeCatalog) return false;
    if (category !== 'active' && category !== 'all' && item.category !== category) return false;

    if (pool === 'random-show' && !item.inRandomPool) return false;
    if (pool !== 'all' && pool !== 'random-show' && item.group !== pool) return false;

    const cur = getItemCuration(curationMap, item);
    if (decision === 'enabled' && (!item.canMuteLive || !cur.enabled)) return false;
    if (decision === 'disabled' && (!item.canMuteLive || cur.enabled)) return false;
    if (decision === 'optimize' && cur.decision !== 'optimize') return false;
    if (decision === 'delete' && cur.decision !== 'delete') return false;
    if (decision === 'keep' && cur.decision !== 'keep') return false;
    if (decision === 'noted' && !cur.note.trim()) return false;

    if (needle) {
      const hay = [
        item.id,
        item.title,
        item.subtitle,
        item.fileName,
        item.commandText,
        item.categoryLabel,
        item.group,
        ...item.triggers,
        cur.note,
      ].join(' ').toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

export function sortTalentItems(items, curationMap, sortOrder = 'catalog') {
  const copy = [...items];
  if (sortOrder === 'duration-desc') return copy.sort((a, b) => b.duration - a.duration || a.order - b.order);
  if (sortOrder === 'duration-asc') return copy.sort((a, b) => (a.duration || 9999) - (b.duration || 9999) || a.order - b.order);
  if (sortOrder === 'size-desc') return copy.sort((a, b) => b.bytes - a.bytes || a.order - b.order);
  if (sortOrder === 'review-first') {
    const rank = item => {
      const cur = getItemCuration(curationMap, item);
      if (cur.decision === 'delete') return 0;
      if (cur.decision === 'optimize') return 1;
      if (item.canMuteLive && !cur.enabled) return 2;
      if (cur.note) return 3;
      return 4;
    };
    return copy.sort((a, b) => rank(a) - rank(b) || a.order - b.order);
  }
  return copy.sort((a, b) => a.order - b.order);
}

export function formatCurationMarkdown(catalog, curationMap) {
  const rows = [];
  for (const item of catalog) {
    const cur = getItemCuration(curationMap, item);
    const flagged = cur.decision !== 'keep' || (item.canMuteLive && !cur.enabled) || Boolean(cur.note.trim());
    if (!flagged) continue;
    rows.push({item, cur});
  }
  if (!rows.length) {
    return '# 阿鲸直播间才艺视频审片清单\n\n当前尚未标记任何「待优化」「待删除」或问题备注。';
  }
  const toDelete = rows.filter(r => r.cur.decision === 'delete');
  const toOptimize = rows.filter(r => r.cur.decision === 'optimize');
  const mutedOnly = rows.filter(r => r.cur.decision === 'keep');

  const lines = ['# 阿鲸直播间才艺视频审片清单', ''];
  const section = (title, list) => {
    if (!list.length) return;
    lines.push(`## ${title}（${list.length} 条）`);
    for (const {item, cur} of list) {
      const statusTag = item.canMuteLive ? (cur.enabled ? '直播启用中' : '已屏蔽下架') : item.categoryLabel;
      const noteText = cur.note.trim() ? ` — 备注：${cur.note.trim()}` : '';
      lines.push(`- **《${item.title}》** (\`${item.id}\`, \`${item.fileName}\`, ${formatDuration(item.duration)}, ${statusTag})${noteText}`);
    }
    lines.push('');
  };
  section('🗑️ 待删除', toDelete);
  section('🛠️ 待优化', toOptimize);
  section('🚫 仅临时屏蔽 / 保留备注', mutedOnly);
  return lines.join('\n').trim() + '\n';
}

function stateBadgeInfo(item, cur) {
  if (!item.canMuteLive) {
    if (cur.decision === 'delete') return {tone: 'disabled', text: '🗑️ 待删除'};
    if (cur.decision === 'optimize') return {tone: 'optimize', text: '🛠️ 待优化'};
    return {tone: 'passive', text: item.category === 'loop' ? '常驻底片' : '未引用'};
  }
  if (!cur.enabled) return {tone: 'disabled', text: cur.decision === 'delete' ? '🗑️ 待删除 · 已屏蔽' : '🚫 已屏蔽'};
  if (cur.decision === 'optimize') return {tone: 'optimize', text: '🛠️ 待优化 · 启用中'};
  return {tone: 'ok', text: '🟢 启用中'};
}

function renderCardHtml(item, cur) {
  const stateBadge = stateBadgeInfo(item, cur);
  const metaTags = [];
  if (item.kind === 'daily-routine') metaTags.push({text: '💧 日常动作 · 每 40 分钟（非才艺）', hi: 'routine'});
  else if (item.inRandomPool) metaTags.push({text: `✓ 进「来个才艺」池（≥${STAGE_CLIP_MIN_SHOW_SECONDS}s）`, hi: 'pool'});
  else if (item.kind === 'stage-clip') metaTags.push({text: '仅点名/收礼/下班（不进随机池）', hi: 'short'});
  if (item.timeWindowLabel) metaTags.push({text: item.timeWindowLabel, hi: 'time'});
  if (item.group && GROUP_LABELS[item.group]) metaTags.push({text: GROUP_LABELS[item.group], hi: ''});
  metaTags.push({text: item.audioLabel, hi: ''});
  if (item.reviewScore !== null) metaTags.push({text: `评分 ${item.reviewScore}`, hi: ''});
  if (item.reviewPending) metaTags.push({text: '待人工终审', hi: 'warn'});

  const dim = item.width && item.height ? `${item.width}×${item.height}` : '';
  const size = formatBytes(item.bytes);
  const fileParts = [item.fileName, dim, size].filter(Boolean).join(' · ');

  const liveButtonHtml = item.canMuteLive
    ? `<button type="button" class="live-toggle-btn" data-action="toggle-enabled" data-enabled="${cur.enabled ? 'true' : 'false'}">
        <span>${cur.enabled ? '🟢 直播启用中' : '🚫 已从直播间屏蔽'}</span>
        <small>${cur.enabled ? '点击立即屏蔽' : '点击恢复启用'}</small>
      </button>`
    : '';

  return `<article class="talent-card" data-card-id="${esc(item.id)}" data-enabled="${cur.enabled ? 'true' : 'false'}" data-decision="${esc(cur.decision)}">
    <div class="video-stage" data-backdrop="${esc(item.backdrop)}" data-crop="${esc(item.crop)}" style="--clip-shift:${Number(item.shift) || 0}%;--clip-scale:${Number(item.scale) || 1}">
      <div class="stage-badges">
        <span class="kind-pill" data-cat="${esc(item.category)}">${esc(item.categoryLabel)}</span>
        <span class="state-pill" data-role="state-pill" data-tone="${esc(stateBadge.tone)}">${esc(stateBadge.text)}</span>
      </div>
      <div class="safe-guide" aria-hidden="true">
        <div class="safe-guide-top">直播顶栏标题 / TK 挂件区</div>
        <div class="safe-guide-comment">↓ 手机端评论区遮挡参考线（约 72%–78%）</div>
      </div>
      <video controls preload="metadata" playsinline ${item.loop ? 'loop' : ''} src="${esc(item.playbackUrl)}" aria-label="${esc(item.title)} 视频预览"></video>
    </div>
    <div class="card-body">
      <div class="card-head">
        <div class="card-title-wrap">
          <h3 class="card-title">《${esc(item.title)}》</h3>
          <code class="card-id">${esc(item.id)}</code>
        </div>
        <span class="card-duration" data-role="duration">${esc(formatDuration(item.duration))}</span>
      </div>
      <div class="meta-tags">
        ${metaTags.map(t => `<span class="tag"${t.hi ? ` data-highlight="${esc(t.hi)}"` : ''}>${esc(t.text)}</span>`).join('')}
      </div>
      <div class="trigger-box">
        <div><b>触发方式：</b>${esc(item.triggers.join('；') || '点名触发')}</div>
        <div><b>口令 / 别名：</b>${esc(item.commandText)}</div>
      </div>
      <p class="file-meta">${esc(fileParts)}</p>
      <div class="curation-box">
        ${liveButtonHtml}
        <div class="decision-group" role="group" aria-label="审片结论">
          <button type="button" class="decision-btn" data-action="decision" data-decision="keep" aria-pressed="${cur.decision === 'keep'}">✓ 保留</button>
          <button type="button" class="decision-btn" data-action="decision" data-decision="optimize" aria-pressed="${cur.decision === 'optimize'}">🛠️ 待优化</button>
          <button type="button" class="decision-btn" data-action="decision" data-decision="delete" aria-pressed="${cur.decision === 'delete'}">🗑️ 待删除</button>
        </div>
        <div class="note-wrap">
          <div class="note-label-row">
            <span>问题与修改备注</span>
            <span class="save-hint" data-role="save-hint"></span>
          </div>
          <textarea class="note-input" rows="2" maxlength="300" placeholder="记录需要优化或删除的原因（如：手部穿模、动作僵硬、节奏慢、构图偏下…）">${esc(cur.note)}</textarea>
        </div>
      </div>
    </div>
  </article>`;
}

export function mountTalentsPage({
  doc = globalThis.document,
  fetchImpl = globalThis.fetch,
  storage = globalThis.localStorage,
  clipboard = globalThis.navigator?.clipboard,
} = {}) {
  const el = id => doc.getElementById(id);
  let curationMap = {};
  let files = [];
  let catalog = buildTalentCatalog({files});
  let state = {
    category: 'active',
    pool: 'all',
    decision: 'all',
    sort: 'catalog',
    query: '',
  };
  const noteTimers = new Map();

  function syncDisabledToLocalStorage() {
    const disabledIds = catalog
      .filter(item => item.canMuteLive && !getItemCuration(curationMap, item).enabled)
      .map(item => item.id);
    try {
      storage?.setItem(DISABLED_CLIPS_KEY, JSON.stringify(disabledIds));
    } catch {}
  }

  function updateStatsAndTabs() {
    const activeItems = catalog.filter(i => i.activeCatalog);
    const randomPoolItems = activeItems.filter(i => i.inRandomPool);
    const randomEnabled = randomPoolItems.filter(i => getItemCuration(curationMap, i).enabled);
    const enabledCount = activeItems.filter(i => getItemCuration(curationMap, i).enabled).length;
    const disabledCount = activeItems.length - enabledCount;
    const optimizeCount = catalog.filter(i => getItemCuration(curationMap, i).decision === 'optimize').length;
    const deleteCount = catalog.filter(i => getItemCuration(curationMap, i).decision === 'delete').length;

    const showCount = activeItems.filter(i => i.category === 'show').length;
    const clipCount = activeItems.filter(i => i.category === 'clip').length;
    const routineCount = activeItems.filter(i => i.category === 'routine').length;
    const mvCount = activeItems.filter(i => i.category === 'dance-mv').length;
    const theatreCount = activeItems.filter(i => i.category === 'theatre').length;

    el('stat-active-total').textContent = String(activeItems.length);
    if (el('stat-active-sub')) el('stat-active-sub').textContent = `${showCount + clipCount} 才艺 · ${routineCount} 日常 · ${mvCount} 舞蹈MV · ${theatreCount} 小剧场`;
    if (el('hero-tag-show')) el('hero-tag-show').textContent = `「表演个才艺」仅抽 ≥18s 的 ${showCount} 条 show-*`;
    if (el('rule-show-count')) el('rule-show-count').textContent = `show-*（${showCount} 条，20–30s）`;
    if (el('rule-show-inline')) el('rule-show-inline').textContent = String(showCount);
    if (el('rule-clip-count')) el('rule-clip-count').textContent = `clip-*（${clipCount} 条，~10s）`;
    el('stat-random-pool').textContent = `${randomEnabled.length} / ${randomPoolItems.length}`;
    el('stat-enabled').textContent = String(enabledCount);
    el('stat-disabled').textContent = String(disabledCount);
    el('stat-optimize').textContent = String(optimizeCount);
    el('stat-delete').textContent = String(deleteCount);

    const tabsWrap = el('category-tabs');
    tabsWrap.innerHTML = CATEGORY_DEFS.map(cat => {
      const count = filterTalentItems(catalog, curationMap, {category: cat.id}).length;
      return `<button type="button" class="category-tab" data-category="${esc(cat.id)}" aria-pressed="${state.category === cat.id}">
        <span>${esc(cat.label)}</span>
        <span class="count">${count}</span>
      </button>`;
    }).join('');
  }

  function refreshCardDom(cardEl, item) {
    const cur = getItemCuration(curationMap, item);
    cardEl.dataset.enabled = cur.enabled ? 'true' : 'false';
    cardEl.dataset.decision = cur.decision;
    const pill = cardEl.querySelector('[data-role="state-pill"]');
    if (pill) {
      const info = stateBadgeInfo(item, cur);
      pill.dataset.tone = info.tone;
      pill.textContent = info.text;
    }
    const toggleBtn = cardEl.querySelector('[data-action="toggle-enabled"]');
    if (toggleBtn) {
      toggleBtn.dataset.enabled = cur.enabled ? 'true' : 'false';
      const spans = toggleBtn.children;
      if (spans[0]) spans[0].textContent = cur.enabled ? '🟢 直播启用中' : '🚫 已从直播间屏蔽';
      if (spans[1]) spans[1].textContent = cur.enabled ? '点击立即屏蔽' : '点击恢复启用';
    }
    for (const btn of cardEl.querySelectorAll('[data-action="decision"]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.decision === cur.decision));
    }
  }

  function renderGrid() {
    updateStatsAndTabs();
    const filtered = sortTalentItems(filterTalentItems(catalog, curationMap, state), curationMap, state.sort);
    el('result-count').textContent = `当前显示 ${filtered.length} 个视频`;
    const grid = el('video-grid');
    const empty = el('empty-state');
    if (!filtered.length) {
      grid.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    grid.innerHTML = filtered.map(item => renderCardHtml(item, getItemCuration(curationMap, item))).join('');
  }

  async function saveItemPatch(item, patch, cardEl) {
    const prior = getItemCuration(curationMap, item);
    const optimistic = {
      ...prior,
      ...patch,
      ...(patch.decision === 'delete' && patch.enabled === undefined ? {enabled: false} : {}),
      ...(patch.decision && patch.decision !== 'delete' && prior.decision === 'delete' && patch.enabled === undefined ? {enabled: true} : {}),
    };
    curationMap[item.id] = optimistic;
    syncDisabledToLocalStorage();
    if (cardEl) refreshCardDom(cardEl, item);
    updateStatsAndTabs();

    const hintEl = cardEl?.querySelector('[data-role="save-hint"]');
    if (hintEl) {
      hintEl.dataset.state = 'saving';
      hintEl.textContent = '保存中…';
    }
    try {
      const res = await fetchImpl('/api/talents', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({id: item.id, enabled: optimistic.enabled, decision: optimistic.decision, note: optimistic.note}),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      curationMap = data.items || {};
      syncDisabledToLocalStorage();
      if (cardEl) refreshCardDom(cardEl, item);
      updateStatsAndTabs();
      if (hintEl) {
        hintEl.dataset.state = 'saved';
        hintEl.textContent = '✓ 已同步';
      }
      el('sync-status').textContent = '审片修改已实时保存并同步直播间';
    } catch (err) {
      if (hintEl) {
        hintEl.dataset.state = 'error';
        hintEl.textContent = '仅暂存浏览器';
      }
      el('load-notice').hidden = false;
      el('load-notice').textContent = `后台接口暂未响应（${err.message || '请重启或更新本地服务'}）；屏蔽状态已通过浏览器同步给同源直播间页。`;
    }
  }

  async function loadServerState() {
    el('load-notice').hidden = true;
    try {
      const res = await fetchImpl('/api/talents', {credentials: 'same-origin', cache: 'no-store'});
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      curationMap = data?.items && typeof data.items === 'object' ? data.items : {};
      files = Array.isArray(data?.files) ? data.files : [];
      catalog = buildTalentCatalog({files});
      syncDisabledToLocalStorage();
      const orphanCount = catalog.filter(i => i.category === 'orphan').length;
      el('sync-status').textContent = `已连接本地片库 · 共 ${files.length || catalog.length} 个视频文件`;
      el('sync-detail').textContent = orphanCount > 0
        ? `在册节目 20 条 + 常驻底片 4 条；另检出 ${orphanCount} 个未引用的历史残留视频文件。`
        : '全部目录视频均已在册受控，审片标注实时落盘。';
    } catch {
      try {
        const raw = storage?.getItem(DISABLED_CLIPS_KEY);
        const ids = raw ? JSON.parse(raw) : [];
        if (Array.isArray(ids)) {
          for (const id of ids) {
            if (typeof id === 'string') curationMap[id] = {...defaultCuration(), enabled: false};
          }
        }
      } catch {}
      catalog = buildTalentCatalog({files: []});
      el('sync-status').textContent = '已载入前端在册片单（等待服务接口更新）';
      el('load-notice').hidden = false;
      el('load-notice').textContent = '当前运行的本地服务尚未加载最新 /api/talents 接口，重启服务后即可持久化落盘并扫描未引用冗余文件。';
    }
    renderGrid();
  }

  function pauseAllVideos(except = null) {
    for (const v of doc.querySelectorAll('#video-grid video')) {
      if (v !== except && !v.paused) v.pause();
    }
  }

  function applyFramingMode() {
    const on = el('stage-framing').checked;
    doc.body.dataset.stageFraming = on ? 'on' : 'off';
  }

  el('stage-framing').addEventListener('change', applyFramingMode);
  applyFramingMode();

  el('category-tabs').addEventListener('click', ev => {
    const btn = ev.target.closest?.('[data-category]');
    if (!btn) return;
    state.category = btn.dataset.category;
    renderGrid();
  });

  el('search-input').addEventListener('input', ev => {
    state.query = ev.target.value;
    renderGrid();
  });
  el('pool-filter').addEventListener('change', ev => {
    state.pool = ev.target.value;
    renderGrid();
  });
  el('decision-filter').addEventListener('change', ev => {
    state.decision = ev.target.value;
    renderGrid();
  });
  el('sort-order').addEventListener('change', ev => {
    state.sort = ev.target.value;
    renderGrid();
  });

  el('pause-all').addEventListener('click', () => {
    pauseAllVideos();
    el('action-feedback').textContent = '已暂停所有正在预览的视频。';
  });

  el('refresh-all').addEventListener('click', () => {
    el('action-feedback').textContent = '正在重新读取目录与审片记录…';
    void loadServerState().then(() => {
      el('action-feedback').textContent = '已刷新最新状态。';
    });
  });

  el('copy-report').addEventListener('click', async () => {
    const md = formatCurationMarkdown(catalog, curationMap);
    try {
      await clipboard.writeText(md);
      el('action-feedback').textContent = '✓ 已复制 Markdown 审片清单，可直接发到对话中批量执行删除或优化！';
    } catch {
      el('action-feedback').textContent = '复制受限，请检查浏览器剪贴板权限。';
    }
  });

  const grid = el('video-grid');
  grid.addEventListener('play', ev => {
    if (ev.target?.tagName === 'VIDEO') pauseAllVideos(ev.target);
  }, true);

  grid.addEventListener('loadedmetadata', ev => {
    const video = ev.target;
    if (video?.tagName !== 'VIDEO') return;
    const card = video.closest?.('[data-card-id]');
    if (!card) return;
    const item = catalog.find(x => x.id === card.dataset.cardId);
    if (item && !item.duration && Number.isFinite(video.duration)) {
      item.duration = video.duration;
      const durEl = card.querySelector('[data-role="duration"]');
      if (durEl) durEl.textContent = formatDuration(video.duration);
    }
  }, true);

  grid.addEventListener('click', ev => {
    const btn = ev.target.closest?.('button[data-action]');
    if (!btn) return;
    const card = btn.closest?.('[data-card-id]');
    if (!card) return;
    const item = catalog.find(x => x.id === card.dataset.cardId);
    if (!item) return;
    const cur = getItemCuration(curationMap, item);

    if (btn.dataset.action === 'toggle-enabled' && item.canMuteLive) {
      void saveItemPatch(item, {enabled: !cur.enabled}, card);
    } else if (btn.dataset.action === 'decision') {
      const nextDecision = btn.dataset.decision;
      void saveItemPatch(item, {decision: nextDecision}, card);
    }
  });

  grid.addEventListener('input', ev => {
    const textarea = ev.target;
    if (!textarea?.classList?.contains('note-input')) return;
    const card = textarea.closest?.('[data-card-id]');
    if (!card) return;
    const item = catalog.find(x => x.id === card.dataset.cardId);
    if (!item) return;
    const prevTimer = noteTimers.get(item.id);
    if (prevTimer) clearTimeout(prevTimer);
    const hintEl = card.querySelector('[data-role="save-hint"]');
    if (hintEl) hintEl.textContent = '待保存…';
    noteTimers.set(item.id, setTimeout(() => {
      noteTimers.delete(item.id);
      void saveItemPatch(item, {note: textarea.value}, card);
    }, 450));
  });

  void loadServerState();
  return {reload: loadServerState, getCatalog: () => catalog, getCuration: () => ({...curationMap})};
}

if (globalThis.document?.getElementById('video-grid')) {
  mountTalentsPage();
}

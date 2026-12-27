// 盲盒开盒记录（2026-11-16，播主：「后面观众抽中开出了什么等级的图片、以及哪个观众开出的都需要统计好」）.
// The director page posts every opening (the free one each show night and every gift round); each becomes one line in
// .runtime/blindbox/<port>/opens-<show night>.jsonl (local only, ignored by git, like the live logs). A viewer is the
// bridge's hashed key plus the public nickname, nothing else. The 盲盒审核台 (tools/pfp-review) reads these files.
import fs from 'node:fs';
import path from 'node:path';

export const OPEN_TIERS = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
/** The tier names viewers see: N 普通 · R 稀有 · SR 史诗 · SSR 传奇 · SSSR 神话. */
export const OPEN_TIER_LABEL = Object.freeze({common: 'N', uncommon: 'R', rare: 'SR', epic: 'SSR', legendary: 'SSSR'});
const FILE = /^opens-\d{8}\.jsonl$/u;
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/gu, ' ').trim().slice(0, max);

/** The show night (Beijing, 06:00 to 06:00) of a moment, as YYYYMMDD. */
export function showNightStamp(ms) {
  const d = new Date(ms + 2 * 3600000);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}
const beijingIso = ms => new Date(ms + 8 * 3600000).toISOString().replace('Z', '+08:00');

/** One opening from the page, cleaned; null when it is not one. */
export function cleanOpening(value) {
  if (!value || typeof value !== 'object') return null;
  const tier = OPEN_TIERS.includes(value.tier) ? value.tier : null;
  const item = clean(value.item, 24);
  if (!tier || !item) return null;
  return {
    viewer: clean(value.viewer, 80), name: clean(value.name, 24) || '海友', item, tier, label: OPEN_TIER_LABEL[tier],
    source: value.source === 'gift' ? 'gift' : 'free',
    ...(Number.isSafeInteger(value.serial) && value.serial > 0 && value.serial < 1e6 ? {serial: value.serial} : {}),
    ...(value.pity === true ? {pity: true} : {}), ...(value.isNew === true ? {isNew: true} : {}),
    ...(typeof value.ref === 'string' && /^[a-z]\d{1,3}-[1-9]$/u.test(value.ref) ? {ref: value.ref} : {}),
  };
}

export function createBlindboxLog({dir = null, now = Date.now} = {}) {
  let cacheAt = -Infinity, bestByViewer = new Map(), refsByViewer = new Map();
  const fileCache = new Map(); // filename -> {mtimeMs, size, best: Map, refs: Map}
  function parseFile(fullPath) {
    const best = new Map(), refs = new Map();
    const raw = fs.readFileSync(fullPath, 'utf8');
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        const row = JSON.parse(line);
        if (!row?.viewer || typeof row.ref !== 'string' || !/^[a-z]\d{1,3}-[1-9]$/u.test(row.ref)) continue;
        const rank = OPEN_TIERS.indexOf(row.tier);
        if (rank < 0) continue;
        const prev = best.get(row.viewer);
        if (!prev || rank >= prev.rank) best.set(row.viewer, {ref: row.ref, rank});
        let list = refs.get(row.viewer);
        if (!list) { list = []; refs.set(row.viewer, list); }
        if (!list.includes(row.ref)) list.push(row.ref);
      } catch {}
    }
    return {best, refs};
  }
  function refreshIndex() {
    if (!dir) return;
    const t = now();
    if (t - cacheAt < 10000) return;
    cacheAt = t;
    let files = [];
    try { files = fs.readdirSync(dir).filter(f => FILE.test(f)).sort(); } catch { files = []; }
    const activeFiles = new Set(files);
    for (const cachedName of fileCache.keys()) {
      if (!activeFiles.has(cachedName)) fileCache.delete(cachedName);
    }
    let changed = false;
    for (const file of files) {
      const fullPath = path.join(dir, file);
      let st;
      try { st = fs.statSync(fullPath); } catch { continue; }
      const prev = fileCache.get(file);
      if (prev && prev.mtimeMs === st.mtimeMs && prev.size === st.size) continue;
      try {
        const parsed = parseFile(fullPath);
        fileCache.set(file, {mtimeMs: st.mtimeMs, size: st.size, ...parsed});
        changed = true;
      } catch {}
    }
    if (!changed && bestByViewer.size > 0) return;
    const nextBest = new Map(), nextRefs = new Map();
    for (const file of files) {
      const entry = fileCache.get(file);
      if (!entry) continue;
      for (const [vk, val] of entry.best) {
        const cur = nextBest.get(vk);
        if (!cur || val.rank >= cur.rank) nextBest.set(vk, val);
      }
      for (const [vk, list] of entry.refs) {
        let arr = nextRefs.get(vk);
        if (!arr) { arr = []; nextRefs.set(vk, arr); }
        for (const ref of list) if (!arr.includes(ref)) arr.push(ref);
      }
    }
    bestByViewer = nextBest;
    refsByViewer = nextRefs;
  }
  return {
    /** Append openings (array, at most 20 per call); returns how many were written. */
    record(openings) {
      if (!dir || !Array.isArray(openings)) return 0;
      const rows = openings.slice(0, 20).map(cleanOpening).filter(Boolean);
      if (!rows.length) return 0;
      const t = now();
      fs.mkdirSync(dir, {recursive: true});
      fs.appendFileSync(path.join(dir, `opens-${showNightStamp(t)}.jsonl`), rows.map(row => JSON.stringify({at: beijingIso(t), ...row})).join('\n') + '\n');
      cacheAt = -Infinity;
      return rows.length;
    },
    /** Read-only: rarest opened picture ref (<id>-<take>) for a viewerKey, or null. */
    bestPfp(viewerKey) {
      if (!viewerKey || typeof viewerKey !== 'string') return null;
      refreshIndex();
      return bestByViewer.get(viewerKey)?.ref || null;
    },
    /** Read-only: deduplicated opened picture refs (<id>-<take>) for one viewerKey across show nights. */
    viewerRefs(viewerKey) {
      if (!viewerKey || typeof viewerKey !== 'string') return [];
      refreshIndex();
      return [...(refsByViewer.get(viewerKey) || [])];
    },
  };
}

/** Every opening under a .runtime/blindbox directory (all ports), oldest first; bad lines are skipped. */
export function readOpenings(root) {
  const out = [];
  let ports = [];
  try { ports = fs.readdirSync(root, {withFileTypes: true}).filter(d => d.isDirectory()).map(d => d.name); } catch { return out; }
  for (const port of ports) {
    let files = [];
    try { files = fs.readdirSync(path.join(root, port)).filter(f => FILE.test(f)); } catch { continue; }
    for (const file of files) {
      for (const line of fs.readFileSync(path.join(root, port, file), 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try { const row = JSON.parse(line); if (row && OPEN_TIERS.includes(row.tier)) out.push({...row, port, night: file.slice(6, 14)}); } catch { /* a torn line */ }
      }
    }
  }
  return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

/** Totals for the 审核台: by tier, by item, by viewer, the rare ones, the latest. */
export function summarizeOpenings(rows, {latest = 100} = {}) {
  const byTier = Object.fromEntries(OPEN_TIERS.map(t => [OPEN_TIER_LABEL[t], 0]));
  const byItem = new Map(), byViewer = new Map();
  for (const row of rows) {
    const label = OPEN_TIER_LABEL[row.tier];
    byTier[label]++;
    const ik = `${row.item}|${label}`;
    byItem.set(ik, {item: row.item, label, count: (byItem.get(ik)?.count ?? 0) + 1});
    const vk = row.viewer || `name:${row.name}`;
    const v = byViewer.get(vk) ?? {name: row.name, total: 0, free: 0, gift: 0, tiers: Object.fromEntries(OPEN_TIERS.map(t => [OPEN_TIER_LABEL[t], 0])), last: ''};
    v.name = row.name || v.name; v.total++; v[row.source === 'gift' ? 'gift' : 'free']++; v.tiers[label]++; v.last = row.at;
    byViewer.set(vk, v);
  }
  return {
    total: rows.length, gift: rows.filter(r => r.source === 'gift').length, byTier,
    items: [...byItem.values()].sort((a, b) => b.count - a.count),
    viewers: [...byViewer.values()].sort((a, b) => b.total - a.total),
    rare: rows.filter(r => r.tier === 'epic' || r.tier === 'legendary').slice(-50).reverse(),
    latest: rows.slice(-latest).reverse(),
  };
}

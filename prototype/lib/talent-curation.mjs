import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export const TALENT_DECISIONS = Object.freeze(['keep', 'optimize', 'delete']);
const VALID_ID = /^[a-z0-9][a-z0-9._-]{0,95}$/iu;
const VIDEO_FILE = /^[a-z0-9][a-z0-9._-]*\.(?:mp4|webm)$/iu;
const MAX_ITEMS = 200;

function curationError(message) {
  return Object.assign(new Error(message), {status: 400, code: 'INVALID_CURATION'});
}

export function normalizeTalentItem(raw, nowMs = Date.now(), prior = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw curationError('才艺审片条目格式无效');
  const decision = raw.decision === undefined ? (prior?.decision || 'keep') : raw.decision;
  if (!TALENT_DECISIONS.includes(decision)) throw curationError('审片状态必须是 keep、optimize 或 delete');
  let enabled;
  if (typeof raw.enabled === 'boolean') enabled = raw.enabled;
  else if (raw.decision !== undefined && raw.enabled === undefined) {
    enabled = decision === 'delete' ? false : (prior ? prior.enabled : true);
  } else {
    enabled = prior ? prior.enabled : decision !== 'delete';
  }
  const noteSource = raw.note === undefined ? (prior?.note || '') : raw.note;
  if (typeof noteSource !== 'string') throw curationError('备注必须是文本');
  const note = noteSource.replace(/[\u0000-\u001f\u007f]/gu, ' ').trim().slice(0, 300);
  return {enabled, decision, note, updatedAt: Math.trunc(nowMs)};
}

function isDefaultItem(item) {
  return Boolean(item) && item.enabled === true && item.decision === 'keep' && !item.note;
}

export function createTalentCuration({file = null, theatreDir = null, referencedUrls = [], now = Date.now} = {}) {
  const referenced = new Set(referencedUrls.filter(url => typeof url === 'string'));
  const items = new Map();

  if (file && fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      const source = parsed?.items && typeof parsed.items === 'object' && !Array.isArray(parsed.items) ? parsed.items : {};
      for (const [id, raw] of Object.entries(source)) {
        if (!VALID_ID.test(id) || items.size >= MAX_ITEMS) continue;
        try {
          const clean = normalizeTalentItem(raw, Number.isFinite(raw?.updatedAt) ? raw.updatedAt : now());
          if (!isDefaultItem(clean)) items.set(id, clean);
        } catch {}
      }
    } catch {}
  }

  function persist() {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), {recursive: true});
    const plain = Object.fromEntries([...items.entries()].sort(([a], [b]) => a.localeCompare(b)));
    const payload = JSON.stringify({version: 1, updatedAt: now(), items: plain}, null, 2) + '\n';
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(payload, 'utf8'));
    fs.renameSync(tmp, file);
  }

  function disabledIds() {
    return [...items.entries()].filter(([, item]) => item.enabled === false).map(([id]) => id).sort();
  }

  function snapshot() {
    return {
      persistent: Boolean(file),
      items: Object.fromEntries([...items.entries()].map(([id, item]) => [id, {...item}])),
      disabledIds: disabledIds(),
    };
  }

  function applyOne(entry, stamp) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw curationError('才艺审片参数无效');
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (!VALID_ID.test(id)) throw curationError('才艺编号无效');
    const prior = items.get(id) || null;
    if (!prior && items.size >= MAX_ITEMS) throw curationError('审片记录条数已达上限');
    const next = normalizeTalentItem(entry, stamp, prior);
    if (isDefaultItem(next)) items.delete(id);
    else items.set(id, next);
  }

  function update(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw curationError('请求参数无效');
    const stamp = now();
    if (payload.reset === true) {
      items.clear();
      persist();
      return snapshot();
    }
    if (Array.isArray(payload.items)) {
      if (payload.items.length > MAX_ITEMS) throw curationError('批量更新条数过多');
      for (const entry of payload.items) applyOne(entry, stamp);
    } else {
      applyOne(payload, stamp);
    }
    persist();
    return snapshot();
  }

  async function listTheatreFiles() {
    if (!theatreDir) return [];
    try {
      const entries = await fsp.readdir(theatreDir, {withFileTypes: true});
      const out = [];
      for (const entry of entries) {
        if (!entry.isFile() || !VIDEO_FILE.test(entry.name)) continue;
        const full = path.join(theatreDir, entry.name);
        let st;
        try { st = await fsp.stat(full); } catch { continue; }
        const url = `/theatre/${entry.name}`;
        out.push({
          name: entry.name,
          url,
          bytes: st.size,
          mtimeMs: Math.trunc(st.mtimeMs),
          referenced: referenced.has(url),
        });
      }
      return out.sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return [];
    }
  }

  return {snapshot, disabledIds, update, listTheatreFiles};
}

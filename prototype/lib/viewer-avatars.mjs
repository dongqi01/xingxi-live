// 观众抖音头像地址（2026-11-20 播主：星光墙要用粉丝自己的抖音头像，「让观众觉得有面子」）。
// 优先记弹幕采集器推过来的 HeadImgUrl（https 抖音图片域名），也支持播主提供的截图裁剪本地路径（/viewer-avatars/<hex>.webp）；
// 星光墙显示时由页面按地址加载（public/star-wall.js，referrerpolicy=no-referrer，加载失败退回盲盒头像与发光小鲸）。
// 存在 data/viewer-avatars.json（观众编号 + 地址，本机数据，.gitignore 已排除），支持磁盘热更新自动重读。
import fs from 'node:fs';
import path from 'node:path';
import {safeAvatarUrl} from '../public/star-wall.js';

export function createViewerAvatars({file = null, max = 20000, saveDelayMs = 5000} = {}) {
  const book = new Map();
  let lastMtimeMs = -1;
  function reloadIfChanged(force = false) {
    if (!file) return;
    try {
      const st = fs.statSync(file);
      if (!force && st.mtimeMs === lastMtimeMs) return;
      lastMtimeMs = st.mtimeMs;
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const [key, url] of Object.entries(parsed?.avatars || {})) {
        const safe = safeAvatarUrl(url);
        if (!safe) continue;
        const cur = book.get(key);
        // Never downgrade a live https Douyin CDN avatar to a local screenshot crop on reload.
        if (cur && cur.startsWith('https://') && !safe.startsWith('https://')) continue;
        book.set(key, safe);
      }
    } catch {}
  }
  reloadIfChanged(true);

  let timer = null;
  const save = () => {
    timer = null;
    if (!file) return;
    try {
      reloadIfChanged(false);
      fs.mkdirSync(path.dirname(file), {recursive: true});
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({version: 1, avatars: Object.fromEntries(book)}) + '\n');
      fs.renameSync(tmp, file);
      try { lastMtimeMs = fs.statSync(file).mtimeMs; } catch {}
    } catch {}
  };
  return {
    get(viewerKey) {
      reloadIfChanged(false);
      return book.get(viewerKey) || null;
    },
    set(viewerKey, rawUrl) {
      const url = safeAvatarUrl(rawUrl);
      if (!viewerKey || typeof viewerKey !== 'string' || !url || book.get(viewerKey) === url) return false;
      book.delete(viewerKey); book.set(viewerKey, url);
      while (book.size > max) book.delete(book.keys().next().value);
      if (!timer && file) { timer = setTimeout(save, saveDelayMs); timer.unref?.(); }
      return true;
    },
    get size() { reloadIfChanged(false); return book.size; },
    /** Any bridge event with a stable viewer and an avatar from Douyin's own image hosts. */
    note(event) {
      const key = typeof event?.viewerKey === 'string' && event.user?.identityScope !== 'event' ? event.viewerKey : null;
      const url = safeAvatarUrl(event?.user?.avatar);
      if (!key || !url) return false;
      const cur = book.get(key);
      if (cur === url || (cur && cur.startsWith('https://') && !url.startsWith('https://'))) return false;
      book.delete(key); book.set(key, url);
      while (book.size > max) book.delete(book.keys().next().value);
      if (!timer && file) { timer = setTimeout(save, saveDelayMs); timer.unref?.(); }
      return true;
    },
    flush() { if (timer) { clearTimeout(timer); save(); } },
  };
}

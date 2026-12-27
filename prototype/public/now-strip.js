// 2026-11-20 晚场复盘：直播诊断「近7日进房率指标比同水平主播低」。推荐流里的小窗只有手机宽度的一半，礼物菜单、余额条、
// 字幕这些小字一个都看不清，划到的人看不出她此刻在干嘛、进来能得到什么。舞台上加一块大字牌，一眼看懂：
//   唱歌时「正在唱《晴天》」，现学时「正在学《X》」，跳舞「正在跳《X》」，小剧场「小剧场《X》」；
//   聊天空档只挂「有问必答」（2026-11-21 早场播主定「聊天陪伴为主，唱歌降权」，不再轮换「点歌就唱」，有歌排着也不换成「点歌排队中」）。
// 只看画面帧里已有的字段（media / dance / songRequests / theatre / stageBit），导演台和服务端都不用改。
// 开盲盒、星光墙这些占 C 位的大动画在放时让开。

export const NOW_STRIP_ROTATE_MS = 8000;

const IDLE = Object.freeze([
  Object.freeze({kind: 'idle', head: '有问必答', sub: '发条弹幕，本鲸一条条回你'}),
]);

// 2026-11-21: a song's stage title can be its file name (「光年之外 · 邓紫棋 / 阿鲸 · 伴奏.wav」); the sign shows the song only.
const clean = value => typeof value === 'string' ? value.split(/\s+[·・]\s+/u)[0].replace(/\.(?:wav|mp3|flac|m4a|ogg|opus|aac)$/iu, '').replace(/[《》\s]+/gu, ' ').trim().slice(0, 24) : '';
const titled = (lead, title) => `${lead}《${title}》`;

/** What the strip says for `frame` at `nowMs`: {kind, head, sub} or null (nothing to show). */
export function nowStripContent(frame, nowMs = Date.now()) {
  if (!frame || typeof frame !== 'object') return null;
  if (!['chat', 'music', 'theatre'].includes(frame.programme || 'chat')) return null;
  if (frame.stageBit || frame.starWall) return null;
  const request = frame.songRequests?.current;
  const requestTitle = clean(request?.title);
  const by = clean(request?.requester);
  const credit = by && !/^献给/u.test(by) ? `${by} 点的` : '';
  if (request?.learning && requestTitle) return {kind: 'learning', head: titled('正在学', requestTitle), sub: credit ? `${credit}，学会马上唱` : '学会马上唱给你听'};
  const dance = frame.dance;
  if (dance?.playing === true && clean(dance.title)) return {kind: 'dance', head: titled('正在跳', clean(dance.title)), sub: '发「跳舞」点下一支'};
  const media = frame.media;
  if (media?.playing === true && clean(media.title) && media.performanceKind !== 'dance') {
    return {kind: 'sing', head: titled('正在唱', clean(media.title)), sub: credit ? `${credit} · 想听歌发「歌单」` : '想听什么？发「歌单」看看'};
  }
  const theatre = frame.theatre;
  if (frame.programme === 'theatre') {
    return theatre?.state === 'playing' && clean(theatre.title) ? {kind: 'theatre', head: titled('小剧场', clean(theatre.title)), sub: '发「来个才艺」点下一场'} : null;
  }
  const pending = Math.floor(Number(frame.songRequests?.pendingCount) || 0);
  if (pending > 0) return {kind: 'idle', head: '有问必答', sub: `点的歌排着呢，先陪本鲸聊会儿`};
  const slot = Math.floor(Math.max(0, Number(nowMs) || 0) / NOW_STRIP_ROTATE_MS) % IDLE.length;
  return {...IDLE[slot]};
}

/** Draws the strip into `root`; returns the view to pass back next time. `visible:false` hides it. */
export function renderNowStrip(root, frame, view, {now = Date.now(), visible = true} = {}) {
  const content = visible ? nowStripContent(frame, now) : null;
  if (!view) {
    if (!root || typeof document === 'undefined') return null;
    const node = document.createElement('div');
    node.className = 'now-strip';
    node.setAttribute('aria-live', 'polite');
    node.innerHTML = '<i class="ns-dot" aria-hidden="true"></i><strong class="ns-head"></strong><small class="ns-sub"></small>';
    node.hidden = true;
    root.append(node);
    view = {node, head: node.querySelector('.ns-head'), sub: node.querySelector('.ns-sub'), key: ''};
  }
  const key = content ? `${content.kind}|${content.head}|${content.sub}` : '';
  if (key === view.key) return view;
  view.key = key;
  view.node.hidden = !content;
  if (!content) return view;
  view.node.dataset.kind = content.kind;
  view.head.textContent = content.head;
  // long titles shrink so the line never wraps: the head gets 66cqi of width
  view.node.style.setProperty('--ns-len', String(Math.max(4, [...content.head].length)));
  view.sub.textContent = content.sub;
  // replay the pop-in when the line changes
  view.node.classList.remove('ns-in');
  void view.node.offsetWidth;
  view.node.classList.add('ns-in');
  return view;
}

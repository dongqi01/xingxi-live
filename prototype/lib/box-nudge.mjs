// 2026-11-20 晚场复盘: 98 of her lines named 「开盲盒」. A dozen prompt hints offer it as the easy next step, so one
// viewer heard 「发个开盲盒，看看你今天是哪种鱼」 in a welcome, a reply and a second hello. Each viewer is invited once
// per show; after that the sentence with the invitation is cut, unless the viewer brought up the box themselves.
const INVITE = /开盲盒/u;
const ASKED = /盲盒|抽|开箱/u;

/** The sentences of `text` without the ones inviting to 开盲盒; '' when nothing else is left. */
export function dropBoxInvite(text) {
  if (typeof text !== 'string' || !INVITE.test(text)) return text;
  const sentences = text.match(/[^。！!？?]+[。！!？?…]*/gu) || [text];
  return sentences.filter(sentence => !INVITE.test(sentence)).join('').replace(/^[，,、\s]+/u, '').trim();
}

export function createBoxNudges({now = () => Date.now(), ttlMs = 6 * 3600000, maxViewers = 2000} = {}) {
  const invited = new Map();
  const prune = () => {
    for (const [key, at] of invited) { if (now() - at >= ttlMs) invited.delete(key); else break; }
    while (invited.size > maxViewers) invited.delete(invited.keys().next().value);
  };
  return {
    /**
     * The reply text for `viewer` (a viewer key): the first 开盲盒 invitation stands and is remembered; a later one is
     * cut ('' when the whole line was the invitation). `asked` is what the viewer wrote: asking about the box keeps it.
     */
    apply(text, {viewer = '', asked = ''} = {}) {
      if (typeof text !== 'string' || !viewer || !INVITE.test(text)) return text;
      if (ASKED.test(String(asked || ''))) return text;
      prune();
      if (invited.has(viewer)) return dropBoxInvite(text);
      invited.set(viewer, now());
      return text;
    },
    /** A welcome or a template line invited this viewer. */
    note(viewer) { if (viewer) { invited.delete(viewer); invited.set(viewer, now()); prune(); } },
    size: () => invited.size,
  };
}

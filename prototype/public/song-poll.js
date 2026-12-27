// V30 「三选一点歌」 (same-room watch 2026-11-05: a singer let the room pick one of three songs
// and dozens typed 1/2/3; votes are cheap interaction the platform counts). She offers three
// songs she can already sing, not ones the room heard this session; the room votes for 25 s;
// the winner is sung as an excerpt. A tie goes to the first of the leaders.

/** Up to three titles from the song list: ready to sing, with words, not sung this session,
 *  not the birthday song. */
export function pickSongChoices(tracks, { sung = [], random = Math.random } = {}) {
  const heard = new Set(sung), seen = new Set(), pool = [];
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const title = typeof track?.title === 'string' ? track.title.trim() : '';
    // 《生日快乐》 is kept for a viewer's birthday wall, never put to a vote (rehearsal 2026-11-05).
    // 2026-11-21: the vote offers curated songs only (lib/song-api.mjs curated(): made, with lyrics, not Japanese/Korean, not blocked).
    if (!(track?.featured ?? track?.singReady) || track.kind === 'instrumental' || !title || title.length > 12 || /生日快乐/u.test(title) || heard.has(title) || seen.has(title)) continue;
    seen.add(title); pool.push(title);
  }
  for (let i = pool.length - 1; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [pool[i], pool[k]] = [pool[k], pool[i]]; }
  return pool.slice(0, 3);
}

/** The poll for the live-poll module (two or three titles), with the line for each winner. */
export function buildSongPoll(titles) {
  if (!Array.isArray(titles) || titles.length < 2) return null;
  const options = titles.slice(0, 3);
  return {
    id: 'song-pick', host: '观众', question: `${options.length}首歌，你们挑一首`, options, tieBreak: 'first',
    outcomes: options.map((title, i) => ({ line: `${i + 1}号《${title}》赢了！想录屏的现在可以录了。`, expressionId: 'E15', actionId: 'cheer', show: 'sing', song: title })),
  };
}

/** What she says as the poll opens. */
export function songPollOpening(titles) {
  const options = titles.slice(0, 3), keys = options.map((_, i) => i + 1).join('、');
  return `${options.length}首歌，你们挑：${options.map((title, i) => `${i + 1}号《${title}》`).join('、')}，打${keys}投票，25秒后唱票数最多的。`;
}

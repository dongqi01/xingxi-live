// 顺手讨个彩头 (2026-11-15, operator watching the room: a viewer had asked game question after game question all night
// without a single gift — 「这种情况就应该提醒一下他表示一下，送个爱心、棒棒糖、大啤酒再继续回，阔以委婉的话下，不要直接
// 说叫他送礼物」). After enough turns with someone who has given nothing this show, one reply ends with a light joke
// about a small token (a heart, a lollipop, a beer). She still answers in full: nothing is held back until they give,
// gift words are never said, and it happens rarely — once per viewer per 15 minutes, once in the room per 5 minutes —
// and not for half an hour after someone says they are a student, broke, hurt or having a hard time.
export const TIP_NUDGE_AFTER = 8, TIP_NUDGE_VIEWER_MS = 15 * 60000, TIP_NUDGE_ROOM_MS = 5 * 60000, TIP_NUDGE_SPARE_MS = 30 * 60000;
const NO_NUDGE = /学生|未成年|上学|初[一二三]|高[一二三]|没钱|穷|零花钱|工资低|失业|欠债|难过|伤心|想哭|哭了|生病|住院|医院|头晕|受伤|摔|疼|去世|分手|失恋|不想活|压力好大|好累/u;

export function createTipNudge({now = Date.now, after = TIP_NUDGE_AFTER, viewerMs = TIP_NUDGE_VIEWER_MS, roomMs = TIP_NUDGE_ROOM_MS, spareMs = TIP_NUDGE_SPARE_MS, maxViewers = 600} = {}) {
  // Someone who says they are hurt, ill or broke is left alone for half an hour (a game story can mention a hospital too).
  const turns = new Map(), nudgedAt = new Map(), spared = new Map();
  let roomAt = -Infinity;
  const trim = () => { while (turns.size > maxViewers) turns.delete(turns.keys().next().value); };
  return {
    /** A new show: everyone starts again. */
    clear() { turns.clear(); nudgedAt.clear(); spared.clear(); roomAt = -Infinity; },
    /**
     * One reply to this viewer is being written. `gave` is whether they have given anything this show. Returns true
     * when this reply may carry the joke (and counts it as used), false otherwise.
     */
    turn({viewerKey, texts = [], gave = false} = {}) {
      if (typeof viewerKey !== 'string' || !viewerKey) return false;
      const t = now();
      if (texts.some(text => NO_NUDGE.test(String(text)))) spared.set(viewerKey, t);
      const count = (turns.get(viewerKey) ?? 0) + 1;
      turns.delete(viewerKey); turns.set(viewerKey, count); trim();
      if (gave || t - (spared.get(viewerKey) ?? -Infinity) < spareMs || count < after) return false;
      if (t - (nudgedAt.get(viewerKey) ?? -Infinity) < viewerMs || t - roomAt < roomMs) return false;
      nudgedAt.set(viewerKey, t); roomAt = t;
      return true;
    },
    turns: viewerKey => turns.get(viewerKey) ?? 0,
  };
}

/** The hint for the one reply that may carry the joke. */
export function tipNudgeContract(who) {
  return `\n【顺手讨个彩头】${who}这场已经跟你聊了好多轮，还没表示过心意。这句先照常把他的话接住、答完，再在末尾用半句俏皮玩笑带一下，像熟人之间随口逗一句：比如聊得嗓子冒烟了想来瓶大啤酒润润、听得太投入想嘬根棒棒糖、电量见底了要个小心心充充电。不说“送礼物”“刷礼物”“打赏”“礼物”这些字眼，不卖惨，不说送了才回，不催，只提这一次；他接不接都照常聊。`;
}

// 阿鲸日常喝水休息（每 40 分钟一次）：不当才艺展示，只作为直播间多次自然发生的日常状态动作。
// 到点且信箱与舞台空闲时，她先像真人主播一样说一句喝口水回个血，再播放日常喝水画面，播完直接回信箱营业。
// 2026-11-20 晚场复盘：不说「太累了」「缓口气」，她喊累观众就劝她去睡、自己也走了。
export const WATER_BREAK_INTERVAL_MS = 40 * 60 * 1000;
export const WATER_BREAK_CLIP_ID = 'routine-drink-water';

export const WATER_BREAK_LINES = Object.freeze([
  '嗓子有点干，本鲸喝口水回个血，马上回来接着陪你们。',
  '刚才连着表演加回信箱，嗓子都快冒烟啦，容本鲸喝口水润一润。',
  '等本鲸两秒，喝口水回个血，回来接着拆你们的信。',
]);

export const waterBreakLine = serial =>
  WATER_BREAK_LINES[Math.abs(Math.floor(Number(serial) || 0)) % WATER_BREAK_LINES.length];

export function waterBreakIntervalFromSearch(search = globalThis.location?.search || '') {
  const m = /[?&]waterBreakMs=([0-9]{1,8})(?:&|$)/u.exec(String(search || ''));
  const ms = m ? Number(m[1]) : NaN;
  return Number.isFinite(ms) && ms >= 5000 ? ms : WATER_BREAK_INTERVAL_MS;
}

export function createWaterBreak({
  now = () => Date.now(),
  intervalMs = WATER_BREAK_INTERVAL_MS,
  startDelayMs = intervalMs,
} = {}) {
  const stepMs = Number.isFinite(intervalMs) && intervalMs >= 5000 ? intervalMs : WATER_BREAK_INTERVAL_MS;
  const firstMs = Number.isFinite(startDelayMs) && startDelayMs >= 0 ? startDelayMs : stepMs;
  let nextAt = now() + firstMs;
  let serial = 0;
  let count = 0;
  let lastAt = null;

  return {
    intervalMs: stepMs,
    due({live = false, busy = false} = {}) {
      if (!live || busy) return false;
      return now() >= nextAt;
    },
    mark() {
      const t = now();
      lastAt = t;
      nextAt = t + stepMs;
      count += 1;
      return waterBreakLine(serial++);
    },
    postpone(delayMs = 60000) {
      nextAt = Math.max(nextAt, now() + Math.max(0, Number(delayMs) || 0));
    },
    reset() {
      nextAt = now() + firstMs;
    },
    snapshot() {
      const rem = Math.max(0, nextAt - now());
      return {count, lastAt, nextInMs: rem};
    },
  };
}

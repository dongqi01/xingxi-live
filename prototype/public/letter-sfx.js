// 写信沙沙声：不依赖任何音频素材，用 Web Audio 现场合成。
// 原理：带通/高通滤波后的白噪声 + 一串随机长度的短包络，模拟笔尖在纸上划过。
// 只在真的接写代写委托时响，普通弹幕不响。
export function createLetterSfx({getAudioContext, report = () => {}} = {}) {
  let context = null;
  let disposed = false;

  // V31: about 7 dB louder (level 0.16 → 0.2, master 0.55 → 1): it was lost under the voice on phone speakers.
  async function play({ strokes = 7, seconds = 1.6, level = 0.2 } = {}) {
    if (disposed) return;
    try {
      context = context || await getAudioContext();
      if (!context || context.state === 'closed') return;
      const now = context.currentTime + 0.02;
      const frames = Math.max(1, Math.floor(context.sampleRate * (seconds + 0.2)));

      // 一段白噪声作为纸面摩擦的底子
      const buffer = context.createBuffer(1, frames, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;

      const source = context.createBufferSource();
      source.buffer = buffer;
      // 纸是高频摩擦：先带通再高通，去掉低频的"呼"声
      const band = context.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 3200;
      band.Q.value = 0.7;
      const hp = context.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1900;
      // 每笔一个包络，靠增益节点串起来
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      const count = Math.max(1, Math.min(24, strokes));
      for (let s = 0; s < count; s++) {
        const at = now + (s / count) * seconds + Math.random() * 0.05;
        const len = 0.09 + Math.random() * 0.09;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(level * (0.7 + Math.random() * 0.6), at + len * 0.3);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
      }
      const master = context.createGain();
      master.gain.value = 1;
      source.connect(band); band.connect(hp); hp.connect(gain); gain.connect(master); master.connect(context.destination);
      source.start(now);
      source.stop(now + seconds + 0.15);
      source.onended = () => {
        try { source.disconnect(); band.disconnect(); hp.disconnect(); gain.disconnect(); master.disconnect(); } catch {}
      };
    } catch (error) {
      report(error);
    }
  }

  return {
    play,
    dispose() { disposed = true; },
  };
}

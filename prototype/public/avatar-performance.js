/** Pure performance planning. No renderer, DOM, wall clock, timer, or mouth animation. */
const STATES = new Set(['idle', 'listening', 'thinking', 'speaking', 'paused']);
const MOODS = {
  neutral: { smile: .12, brow: 0, roll: 0 },
  warm: { smile: .40, brow: .045, roll: -.025 },
  happy: { smile: .62, brow: .12, roll: -.025 },
  shy: { smile: .30, brow: .025, roll: -.075 },
  thinking: { smile: .055, brow: -.065, roll: .045 },
  tired: { smile: .05, brow: -.13, roll: .025 },
  surprised: { smile: .10, brow: .36, roll: 0 },
};
const LIMITS = { headYaw: [-.55, .55], headPitch: [-.4, .4], headRoll: [-.32, .32],
  gazeX: [-.5, .5], gazeY: [-.32, .32], bodyLean: [-.18, .18], browLift: [-.25, .5], smile: [0, .8], blink: [0, 1] };
const neutral = () => Object.fromEntries(Object.keys(LIMITS).map(key => [key, 0]));
const bounded = (value, low = 0, high = 1) => Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : 0;
const ease = value => { const x = bounded(value); return x * x * (3 - 2 * x); };
const approach = (value, target, rate, dt) => value + (target - value) * (1 - Math.exp(-rate * dt));
const pulse = (age, duration) => age > 0 && age < duration ? Math.sin(Math.PI * age / duration) : 0;

export function createAvatarPerformance({ random = Math.random } = {}) {
  if (typeof random !== 'function') throw new TypeError('random must be a function');
  function sample() {
    try { const value = random(); return Number.isFinite(value) ? bounded(value) : .5; }
    catch { return .5; }
  }
  const between = (a, b) => a + sample() * (b - a);
  let enabled = true, state = 'idle', mood = 'neutral', elapsed = 0;
  let attention = { x: 0, y: 0, active: false }, speech = { energy: 0, emphasis: 0, open: 0 };
  let output = neutral(), reaction = null, focusUntil = -1, reactionCooldown = -1, preparingReply = false;
  let accent = null, accentHigh = false, nextAccent = 0, speechEnergy = 0;
  let look = { x: 0, y: 0 }, nextLook = between(2.8, 5.8), thinkingSide = 1;
  let blink = null, nextBlink = between(2.8, 6.2), allowDoubleBlink = true;

  function clearSpeech() { speech = { energy: 0, emphasis: 0, open: 0 }; speechEnergy = 0; accent = null; accentHigh = false; }
  function quiet() {
    reaction = null; accent = null; blink = null; look = { x: 0, y: 0 };
    focusUntil = -1; reactionCooldown = -1; accentHigh = false; speechEnergy = 0; preparingReply = false;
  }
  function scheduleBlink() { nextBlink = elapsed + (state === 'paused' ? between(7, 11) : between(2.8, 7.2)); }
  function setState(value) {
    if (!STATES.has(value) || value === state) return false;
    const previous = state; state = value;
    preparingReply = false;
    if (state !== 'speaking') clearSpeech();
    nextLook = elapsed + between(3, 6); look = { x: 0, y: 0 };
    if (state === 'thinking') {
      thinkingSide = sample() < .5 ? -1 : 1;
      nextBlink = Math.min(nextBlink, elapsed + between(.7, 1.2));
    }
    if (state === 'speaking') {
      focusUntil = Math.max(focusUntil, elapsed + .55);
      nextAccent = elapsed + .18; accentHigh = false;
      nextBlink = Math.max(nextBlink, elapsed + .9);
    }
    if (state === 'paused') { quiet(); clearSpeech(); scheduleBlink(); }
    else if (previous === 'paused') scheduleBlink();
    return true;
  }
  function setAttention(value = {}) {
    attention = { x: bounded(value?.x, -1, 1), y: bounded(value?.y, -1, 1), active: Boolean(value?.active) };
  }
  function setMood(value) { mood = Object.hasOwn(MOODS, value) ? value : 'neutral'; }
  function setSpeech(value = {}) {
    if (state !== 'speaking' || !enabled) { clearSpeech(); return; }
    speech = { energy: bounded(value?.energy), emphasis: bounded(value?.emphasis), open: bounded(value?.open) };
  }
  function react(value) {
    if (!enabled || state === 'paused' || !['arrival', 'reply', 'wave', 'nod', 'blush', 'celebrate'].includes(value)) return false;
    // A burst of letters is one attention cue, not a stack of mechanical nods.
    if (value === 'arrival' && (elapsed < reactionCooldown || (reaction && reaction.name !== 'arrival'))) return false;
    reaction = { name: value, at: elapsed, duration: ['arrival', 'reply', 'nod'].includes(value) ? .72 : 1.35 };
    if (value === 'arrival') { preparingReply = false; reactionCooldown = elapsed + .85; focusUntil = Math.max(focusUntil, elapsed + .75); }
    if (value === 'reply') preparingReply = true;
    if (value === 'reply' || value === 'wave') focusUntil = Math.max(focusUntil, elapsed + .95);
    return true;
  }
  function updateBlink() {
    if (!blink && elapsed >= nextBlink) blink = { at: elapsed, close: between(.06, .085), hold: between(.015, .025), open: between(.10, .15) };
    if (!blink) return 0;
    const age = elapsed - blink.at;
    if (age < blink.close) return ease(age / blink.close);
    if (age < blink.close + blink.hold) return 1;
    if (age < blink.close + blink.hold + blink.open) return 1 - ease((age - blink.close - blink.hold) / blink.open);
    blink = null;
    if (state !== 'paused' && allowDoubleBlink && sample() < .1) {
      nextBlink = elapsed + between(.14, .22); allowDoubleBlink = false;
    } else { scheduleBlink(); allowDoubleBlink = true; }
    return 0;
  }
  function update(dt) {
    if (!enabled) return { ...output };
    const delta = Number.isFinite(dt) ? Math.max(0, Math.min(.1, dt)) : 0;
    if (delta === 0) return { ...output };
    elapsed += delta;
    if (reaction && elapsed - reaction.at >= reaction.duration) reaction = null;
    if (accent && elapsed - accent.at >= accent.duration) accent = null;
    if (state !== 'paused' && elapsed >= nextLook) {
      // Infrequent held targets, never new noise on every animation frame.
      const amount = state === 'idle' ? .15 : state === 'listening' ? .055 : .035;
      look = sample() < .6 ? { x: 0, y: 0 } : { x: between(-amount, amount), y: between(-amount * .35, amount * .35) };
      nextLook = elapsed + between(3.4, 7.1);
    }
    let gx = look.x, gy = look.y;
    if (attention.active) { gx = attention.x * .44; gy = attention.y * .25; }
    if (state === 'thinking') { gx = thinkingSide * .32 + look.x; gy = .115 + look.y; }
    if (state === 'speaking') { gx = attention.active ? attention.x * .10 : look.x; gy = attention.active ? attention.y * .065 : look.y; }
    if (preparingReply || elapsed < focusUntil) { gx = 0; gy = .015; }
    if (mood === 'shy' && state !== 'speaking') { gx -= .035; gy -= .045; }
    if (mood === 'tired') gy -= .04;
    if (state === 'paused') { gx = 0; gy = 0; }

    const reactionWeight = reaction ? pulse(elapsed - reaction.at, reaction.duration) : 0;
    const name = reaction?.name;
    if (name === 'blush') { gx -= .14 * reactionWeight; gy -= .08 * reactionWeight; }
    output.gazeX = approach(output.gazeX, bounded(gx, -.5, .5), 15, delta);
    output.gazeY = approach(output.gazeY, bounded(gy, -.32, .32), 15, delta);

    if (state === 'speaking') {
      speechEnergy = approach(speechEnergy, speech.energy, 7, delta);
      if (speech.emphasis < .25) accentHigh = false;
      if (speech.emphasis >= .55 && !accentHigh) {
        accentHigh = true;
        if (elapsed >= nextAccent && speech.energy > .10 && speech.open > .04) {
          accent = { at: elapsed, duration: between(.46, .62), amount: .065 + .065 * speech.emphasis };
          nextAccent = elapsed + between(1.15, 1.85);
        }
      }
    } else clearSpeech();
    const voiceNod = accent ? pulse(elapsed - accent.at, accent.duration) * accent.amount : 0;
    const expression = MOODS[mood];
    const targets = {
      // Eyes lead; the head follows the already-smoothed gaze with a slower response.
      headYaw: output.gazeX * .72,
      headPitch: -output.gazeY * .35 + (state === 'thinking' ? -.035 : mood === 'tired' ? .055 : 0) + voiceNod,
      headRoll: expression.roll + (state === 'thinking' ? thinkingSide * .065 : 0),
      bodyLean: (state === 'listening' ? .06 : state === 'speaking' ? .03 + speechEnergy * .018 : state === 'thinking' ? -.022 : 0),
      browLift: expression.brow + (state === 'listening' ? .04 : 0) + voiceNod * .3,
      smile: expression.smile * (state === 'thinking' ? .7 : 1),
    };
    if (name === 'arrival') { targets.headPitch += .085 * reactionWeight; targets.browLift += .065 * reactionWeight; }
    if (name === 'reply') { targets.headPitch += .055 * reactionWeight; targets.browLift += .055 * reactionWeight; }
    if (name === 'nod') targets.headPitch += .18 * reactionWeight;
    if (name === 'wave') { targets.headRoll -= .10 * reactionWeight; targets.bodyLean += .04 * reactionWeight; targets.smile += .12 * reactionWeight; }
    if (name === 'blush') { targets.headRoll -= .095 * reactionWeight; targets.bodyLean -= .035 * reactionWeight; targets.smile += .14 * reactionWeight; }
    if (name === 'celebrate') { targets.headPitch -= .065 * reactionWeight; targets.bodyLean += .075 * reactionWeight; targets.browLift += .16 * reactionWeight; targets.smile += .15 * reactionWeight; }
    if (state === 'paused') Object.assign(targets, { headYaw: 0, headPitch: 0, headRoll: 0, bodyLean: 0, browLift: 0, smile: expression.smile * .4 });
    for (const [key, target] of Object.entries(targets)) {
      const rate = key === 'bodyLean' ? 2.8 : key === 'headYaw' ? 3.2 : key === 'headRoll' ? 3.7 : key === 'headPitch' ? 5 : key === 'browLift' ? 6 : 3.5;
      output[key] = approach(output[key], bounded(target, ...LIMITS[key]), rate, delta);
    }
    output.blink = updateBlink();
    for (const key of Object.keys(output)) output[key] = bounded(output[key], ...LIMITS[key]);
    return { ...output };
  }
  function setEnabled(value) {
    const next = Boolean(value); if (next === enabled) return false;
    enabled = next; quiet(); clearSpeech();
    if (!enabled) output = neutral();
    else { nextLook = elapsed + between(3, 6); nextAccent = elapsed + .2; scheduleBlink(); }
    return true;
  }
  function reset() {
    state = 'idle'; mood = 'neutral'; elapsed = 0; attention = { x: 0, y: 0, active: false };
    quiet(); clearSpeech(); output = neutral(); thinkingSide = 1; nextAccent = 0; allowDoubleBlink = true;
    nextLook = between(2.8, 5.8); scheduleBlink();
    return { ...output };
  }
  return { setState, setAttention, setMood, setSpeech, react, update, setEnabled, reset };
}

// Shared, dependency-free playback of estimated visemes. The timeline is built
// from TTS word boundaries, not measured or forced-aligned phoneme boundaries.
const clamp = (value, fallback = 0) => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
const smooth = value => value * value * (3 - 2 * value);
const CLOSED = Object.freeze({ open: 0, round: 0, smile: 0, closure: 1 });
const FIELDS = ['open', 'round', 'smile', 'closure'];

function closedFrame() {
  return { ...CLOSED, shape: 'closed', openness: 0, wordIndex: -1, energy: 0, emphasis: 0 };
}

function posture(frame) {
  return Object.fromEntries(FIELDS.map(key => [key, clamp(frame?.[key])]));
}

function interpolate(a, b, amount) {
  const weight = smooth(clamp(amount));
  return Object.fromEntries(FIELDS.map(key => [key, a[key] + (b[key] - a[key]) * weight]));
}

function samplePosture(cue, phase) {
  const frames = Array.isArray(cue.keyframes) ? cue.keyframes.filter(frame =>
    frame && Number.isFinite(frame.at) && frame.at >= 0 && frame.at <= 1
  ).sort((a, b) => a.at - b.at) : [];
  if (frames.length) {
    if (phase <= frames[0].at) return posture(frames[0]);
    for (let index = 1; index < frames.length; index++) {
      if (phase > frames[index].at) continue;
      const before = frames[index - 1], after = frames[index];
      const span = after.at - before.at;
      return interpolate(posture(before), posture(after), span > 0 ? (phase - before.at) / span : 1);
    }
    return posture(frames.at(-1));
  }
  // Existing cached replies with the previous cue schema remain playable.
  const envelope = Math.min(1, phase / 0.14) * Math.min(1, (1 - phase) / 0.18);
  return {
    open: clamp(cue.strength, 0.65) * clamp(envelope),
    round: cue.shape === 'round' ? 0.85 : 0,
    smile: cue.shape === 'wide' ? 0.7 : 0,
    closure: cue.shape === 'closed' ? 1 : 0,
  };
}

export function sampleMouthCue(cues, time, audioLevel = 0) {
  const level = clamp(audioLevel);
  if (!level || !Number.isFinite(time) || !Array.isArray(cues)) return closedFrame();
  let cue = null;
  for (const candidate of cues) {
    if (!candidate || !Number.isFinite(candidate.start) || !Number.isFinite(candidate.end) ||
      candidate.start < 0 || candidate.end <= candidate.start ||
      !Number.isFinite(candidate.end - candidate.start)) continue;
    if (time >= candidate.start && time < candidate.end && (!cue || candidate.start > cue.start)) cue = candidate;
  }
  if (!cue) return closedFrame();
  const phase = clamp((time - cue.start) / (cue.end - cue.start));
  const pose = samplePosture(cue, phase);
  const gain = Math.pow(level, 0.65);
  const open = clamp(pose.open * gain * (1 - pose.closure));
  const round = clamp(pose.round * gain), smile = clamp(pose.smile * gain);
  const shape = pose.closure > 0.85 || open < 0.015 ? 'closed' :
    pose.round > 0.55 ? 'round' : pose.smile > 0.5 ? 'wide' : 'open';
  return {
    open, round, smile, closure: pose.closure, energy: level,
    // A bounded visual accent, not a claim of measured lexical stress.
    emphasis: clamp(level * (1 - pose.closure) * Math.sin(Math.PI * phase) ** 2),
    shape, openness: open,
    wordIndex: Number.isInteger(cue.wordIndex) && cue.wordIndex >= 0 ? cue.wordIndex : -1,
  };
}

/** A mouth has inertia. Keep the phonetic timeline seekable, then smooth only its
 * presentation, once per player. No random/time-driven flapping; silence and stop
 * are still driven by the real audio. Particularly important on a tiny chibi face.
 */
export function createMouthController() {
  let state = closedFrame(), energy = 0, silence = 0, previousTime = null;
  function reset() { state = closedFrame(); energy = 0; silence = 0; previousTime = null; return {...state}; }
  function sample(cues, time, audioLevel, delta = 1 / 60, playing = true) {
    if (!playing || !Number.isFinite(time)) return reset();
    const dt = Math.min(.1, Math.max(0, Number.isFinite(delta) ? delta : 1 / 60));
    if (previousTime !== null && (time < previousTime - .025 || time - previousTime > .35)) reset();
    previousTime = time;
    const level = clamp(audioLevel);
    silence = level < .014 ? silence + dt : 0;
    energy += (level - energy) * (1 - Math.exp(-dt / (level > energy ? .055 : .095)));
    if (silence >= .115) { state = closedFrame(); energy = 0; return {...state}; }
    const raw = sampleMouthCue(cues, time, Math.max(level, energy));
    // Providers without alignment can still use the actual envelope. No made-up
    // phonemes are reported; voiced pauses remain governed by the noise gate.
    const aligned = Array.isArray(cues) && cues.length > 0;
    const target = aligned ? raw : {...raw, open: .52 * Math.pow(energy, .65), round: .12, smile: .2, closure: 0};
    const audible = level >= .014;
    // Reduce jaw travel, merge very short attacks, and let round/wide lips follow
    // more slowly than the jaw. This removes the sewing-machine cadence.
    const desiredOpen = audible ? Math.min(.58, target.open * .74) : 0;
    const closure = audible && target.closure > .85 && target.wordIndex >= 0;
    const tau = closure ? .026 : desiredOpen > state.open ? .068 : .105;
    const jawStep = 1 - Math.exp(-dt / tau);
    state.open += (desiredOpen - state.open) * jawStep;
    for (const field of ['round','smile']) state[field] += ((audible ? target[field] : 0) - state[field]) * (1 - Math.exp(-dt / .105));
    state.closure = state.open < .012 ? 1 : closure ? Math.max(.5, target.closure) : 0;
    state.energy = energy;
    state.emphasis += ((audible ? raw.emphasis * .5 : 0) - state.emphasis) * (1 - Math.exp(-dt / .12));
    state.openness = state.open;
    state.wordIndex = raw.wordIndex;
    state.shape = state.open < .012 ? 'closed' : state.round > .55 ? 'round' : state.smile > .5 ? 'wide' : 'open';
    return {...state};
  }
  return {sample,reset};
}

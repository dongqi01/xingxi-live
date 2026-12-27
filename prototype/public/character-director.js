import { ACTION_BY_ID, EXPRESSION_BY_ID, DEFAULT_EXPRESSION } from './character-catalog.js';
import { mealBite } from './meal-cycle.js';

// Renderer-independent pose contract: offsets use total avatar height; rotations
// are radians. +Y is up, +Z faces the audience, +X is anatomical left. Neutral
// arm segments point down (-Y). Do not multiply these rotations by another gain.
const TAU = Math.PI * 2;
const clamp = (value, low = 0, high = 1) => Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : low;
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const transform = () => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 });
const closeMouth = () => ({ open: 0, openness: 0, round: 0, smile: 0, closure: 1, energy: 0, emphasis: 0, shape: 'closed' });
const JOINTS = ['body', 'head', 'armL', 'forearmL', 'wristL', 'armR', 'forearmR', 'wristR', 'legL', 'legR', 'tail'];

function offset(pose, joint, values, weight = 1) {
  for (const [key, value] of Object.entries(values)) pose[joint][key] += value * weight;
}
function towards(pose, values, weight = 1) {
  for (const [key, value] of Object.entries(values)) pose[key] = lerp(pose[key], value, weight);
}
function hash(seed) {
  let value = seed >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

function idlePose(time, seed) {
  const breath = Math.sin(time * 1.65), sway = Math.sin(time * 0.73);
  const pose = Object.fromEntries(JOINTS.map(name => [name, transform()]));
  Object.assign(pose, {
    headDrop: 0, faceSmile: 0.12, cheeks: { blush: 0, puff: 0 },
    eyes: { openL: 0.94, openR: 0.94, gazeX: Math.sin(time * 0.27) * 0.055, gazeY: 0, blink: 0 },
    brows: { raiseL: 0, raiseR: 0, tiltL: 0, tiltR: 0, knit: 0.05 },
    mouth: closeMouth(),
    props: {
      calculator: { visible: false, press: 0 }, letter: { visible: false, turn: 0 },
      money: { visible: false, count: 0 }, box: { visible: true, kick: 0, x: 0, rz: 0 },
      bowl: { visible: false }, chopsticks: { visible: false, loaded: 0 },
      coffee: { visible: false, held: 0, gripL: 0, gripR: 0, scale: 1, appear: 1, steam: 0, fromDesk: false, onDesk: false },
      desk: { visible: true, impact: 0 },
    },
    effects: { spout: { active: false, burstId: 0, amount: 0, particles: [] }, sweat: 0, anger: 0, tears: 0, sleepZ: 0, question: 0, sparkle: 0, hearts: 0, notes: 0 },
  });
  offset(pose, 'body', { x: sway * 0.003, y: breath * 0.0028, rx: breath * 0.009, rz: sway * 0.012 });
  pose.body.scaleY = 1 + breath * 0.006;
  offset(pose, 'head', { rz: Math.sin(time * 0.65 + 0.7) * 0.018, ry: Math.sin(time * 0.43) * 0.018 });
  offset(pose, 'armL', { rz: 0.035 + breath * 0.012 });
  offset(pose, 'armR', { rz: -0.035 - breath * 0.012 });
  offset(pose, 'tail', { x: Math.sin(time * 1.25) * 0.006, rz: Math.sin(time * 1.25) * 0.16, ry: Math.sin(time * 1.1) * 0.08 });
  const block = Math.floor(time / 4.7), blinkStart = block * 4.7 + 2.1 + hash(seed + block) * 1.8;
  const blinkAge = time - blinkStart;
  pose.eyes.blink = blinkAge >= 0 && blinkAge < 0.19 ? Math.sin(Math.PI * blinkAge / 0.19) ** 2 : 0;
  return pose;
}

// V32 尾巴 (live-room review 2026-11-08): her tail gives her away. Mouth says 「少来」, tail wags: pleased faces
// (得意, 开心, 星星眼, 爱心眼) wag fast, the flustered one flicks, anger stiffens it up, tiredness and hurt let it
// droop, the gentle face waves it slowly. Added on top of the idle sway; actions still add their own. Negative rz
// droops (the sleep fold uses rz -0.25).
const TAIL_MOODS = {
  wag: (pose, time) => offset(pose, 'tail', { rz: Math.sin(time * 3.6) * 0.15, ry: Math.sin(time * 3.6 + 0.6) * 0.06 }),
  flick: (pose, time) => offset(pose, 'tail', { rz: 0.03 + Math.sin(time * 6.2) * 0.05 }),
  stiff: (pose, time) => offset(pose, 'tail', { rz: 0.2 + Math.sin(time * 9) * 0.04, y: 0.005 }),
  startle: (pose, time) => offset(pose, 'tail', { rz: 0.12 + Math.sin(time * 11) * 0.05 }),
  droop: pose => offset(pose, 'tail', { rz: -0.14, y: -0.008 }),
  slow: (pose, time) => offset(pose, 'tail', { rz: Math.sin(time * 0.9) * 0.05 }),
  tilt: pose => offset(pose, 'tail', { rz: 0.06 }),
};
export const TAIL_MOOD_BY_EXPRESSION = Object.freeze({ E03: 'stiff', E04: 'flick', E05: 'wag', E06: 'droop', E07: 'startle', E08: 'droop', E10: 'droop', E12: 'slow', E13: 'tilt', E14: 'wag', E15: 'wag', E16: 'wag' });

function expressionPose(pose, id, time) {
  expressionFace(pose, id, time);
  TAIL_MOODS[TAIL_MOOD_BY_EXPRESSION[id]]?.(pose, time);
}

function expressionFace(pose, id, time) {
  switch (id) {
    case 'E02':
      towards(pose.eyes, { openL: 0.28, openR: 0.3, gazeY: 0.15 });
      towards(pose.brows, { raiseL: -0.22, raiseR: -0.15, knit: 0.18 });
      pose.faceSmile = -0.2; offset(pose, 'head', { rz: -0.055 }); break;
    case 'E03':
      towards(pose.eyes, { openL: 0.8, openR: 0.8 });
      towards(pose.brows, { raiseL: -0.22, raiseR: -0.22, tiltL: -0.48, tiltR: 0.48, knit: 0.95 });
      pose.cheeks.puff = 0.68; pose.faceSmile = -0.28; pose.effects.anger = 0.85;
      offset(pose, 'head', { rx: -0.08, rz: Math.sin(time * 8) * 0.009 }); break;
    case 'E04':
      towards(pose.eyes, { openL: 0.72, openR: 0.84, gazeX: 0.48, gazeY: -0.16 });
      towards(pose.brows, { raiseL: 0.25, raiseR: 0.5, tiltL: 0.15, tiltR: -0.25 });
      pose.faceSmile = 0.18; pose.cheeks.blush = 0.22; pose.effects.sweat = 0.65;
      offset(pose, 'head', { rz: 0.09, ry: 0.09 }); break;
    case 'E05':
      towards(pose.eyes, { openL: 0.64, openR: 0.82, gazeY: -0.05 });
      towards(pose.brows, { raiseL: 0.3, raiseR: 0.02, tiltL: 0.2, knit: 0 });
      pose.faceSmile = 0.7; pose.cheeks.blush = 0.1;
      offset(pose, 'head', { rx: -0.16, rz: 0.045 }); offset(pose, 'body', { ry: -0.06 }); break;
    case 'E06':
      towards(pose.eyes, { openL: 0.36, openR: 0.32, gazeY: -0.15 });
      towards(pose.brows, { raiseL: -0.28, raiseR: -0.25, tiltL: 0.12, tiltR: -0.12 });
      pose.faceSmile = -0.14; pose.headDrop = 0.34;
      offset(pose, 'head', { rx: 0.17, y: -0.012 }); offset(pose, 'body', { rx: 0.05 }); break;
    case 'E07':
      towards(pose.eyes, { openL: 1, openR: 1, gazeX: Math.sin(time * 6) * 0.2 });
      towards(pose.brows, { raiseL: 0.82, raiseR: 0.82, tiltL: 0.1, tiltR: -0.1 });
      pose.faceSmile = -0.25; pose.effects.sweat = 0.95;
      offset(pose, 'head', { y: 0.009, rz: Math.sin(time * 10) * 0.015 }); break;
    case 'E08':
      towards(pose.eyes, { openL: 0.7, openR: 0.7, gazeY: -0.23 });
      towards(pose.brows, { raiseL: 0.35, raiseR: 0.35, tiltL: 0.5, tiltR: -0.5, knit: 0.18 });
      pose.faceSmile = -0.5; pose.cheeks.blush = 0.12; pose.effects.tears = 0.62; pose.headDrop = 0.18;
      offset(pose, 'head', { rz: -0.085, rx: 0.08 }); break;
    case 'E09':
      towards(pose.eyes, { openL: 0.57, openR: 0.57, gazeX: 0, gazeY: 0 });
      towards(pose.brows, { raiseL: 0.33, raiseR: 0.33, tiltL: 0.05, tiltR: -0.05, knit: 0 });
      pose.faceSmile = 1; offset(pose, 'head', { rx: 0.035 }); break;
    case 'E10':
      towards(pose.eyes, { openL: 0, openR: 0, gazeX: 0, gazeY: 0, blink: 0 });
      towards(pose.brows, { raiseL: -0.2, raiseR: -0.2, knit: 0 });
      pose.faceSmile = 0.05; pose.headDrop = 0.86; pose.effects.sleepZ = 0.8 + Math.sin(time * 1.3) * 0.2;
      offset(pose, 'head', { y: -0.025, rx: 0.36, rz: 0.11 });
      offset(pose, 'body', { rx: 0.12 }); break;
    case 'E11':towards(pose.eyes,{openL:.9,openR:.9,gazeY:.04});towards(pose.brows,{raiseL:.12,raiseR:.12,knit:.14});pose.faceSmile=.1;offset(pose,'head',{rx:.035});break;
    case 'E12':towards(pose.eyes,{openL:.8,openR:.8,gazeY:-.03});towards(pose.brows,{raiseL:.1,raiseR:.1,knit:0});pose.cheeks.blush=.13;pose.faceSmile=.4;offset(pose,'head',{rz:.025});break;
    case 'E13':towards(pose.eyes,{openL:.83,openR:.96,gazeX:.12});towards(pose.brows,{raiseL:.7,raiseR:.04,knit:.1});pose.faceSmile=-.06;pose.effects.question=.9;offset(pose,'head',{rz:-.09});break;
    case 'E14':towards(pose.eyes,{openL:.7,openR:.7});pose.cheeks.blush=.25;pose.faceSmile=.85;offset(pose,'head',{rx:-.04});break;
    case 'E15':towards(pose.eyes,{openL:1,openR:1});towards(pose.brows,{raiseL:.4,raiseR:.4,knit:0});pose.faceSmile=.62;pose.effects.sparkle=.85;offset(pose,'head',{rx:-.06});break;
    // E17 X_X: the drawn crosses replace the eyes, so no blink may cover them.
    case 'E17':towards(pose.eyes,{openL:.94,openR:.94,gazeX:0,gazeY:0});pose.eyes.blink=0;towards(pose.brows,{raiseL:.2,raiseR:.2,knit:0});pose.faceSmile=-.15;offset(pose,'head',{rz:-.05});break;
    case 'E16':towards(pose.eyes,{openL:.9,openR:.9});pose.cheeks.blush=.45;pose.faceSmile=.7;pose.effects.hearts=.8;offset(pose,'head',{rz:.06});break;
  }
}

function foldedArms(pose, weight, resting = false) {
  if (resting) {
    offset(pose, 'armL', { rx: -0.1, rz: 0.82, x: -0.02, y: -0.152 }, weight);
    offset(pose, 'armR', { rx: -0.1, rz: -0.82, x: 0.02, y: -0.152 }, weight);
    offset(pose, 'forearmL', { rx: -0.08, rz: -2.39 }, weight);
    offset(pose, 'forearmR', { rx: -0.08, rz: 2.39 }, weight);
    offset(pose, 'wristL', { rz: -0.035 }, weight);
    offset(pose, 'wristR', { rz: 0.035 }, weight);
  } else {
    // Hands reach the opposite upper arm, rather than meeting at the midline.
    offset(pose, 'armL', { rx: -0.08, rz: -0.55 }, weight);
    offset(pose, 'armR', { rx: -0.08, rz: 0.45 }, weight);
    offset(pose, 'forearmL', { rx: -0.06, rz: -1.88 }, weight);
    offset(pose, 'forearmR', { rx: -0.06, rz: 1.85 }, weight);
    offset(pose, 'wristL', { rz: 0.86 }, weight);
    offset(pose, 'wristR', { rz: -0.73 }, weight);
  }
}

function deskRest(pose, weight) {
  foldedArms(pose, weight, true);
  offset(pose, 'body', { rx: 0.48 }, weight);
  pose.body.fold = weight;
  // Forward folding deforms only artwork above the waist. Hold the waist/feet
  // fixed and move the neck/shoulders with that fold, never shrink the whole rig.
  pose.body.y = lerp(pose.body.y, Math.sin(pose.body.rx) * 0.008, weight);
  pose.body.rz *= 1 - weight;
  offset(pose, 'head', { z: 0.035, rx: 0.48, rz: -0.13 }, weight);
  pose.head.y = lerp(pose.head.y, -0.267, weight);
  pose.headDrop = lerp(pose.headDrop, 0.95, weight);
  offset(pose, 'tail', { rz: -0.25, y: -0.018 }, weight);
}

function holdPaper(pose, weight, elapsed = 0) {
  offset(pose, 'armL', { rx: -0.65, rz: 0.28 }, weight);
  offset(pose, 'armR', { rx: -0.65, rz: -0.28 }, weight);
  offset(pose, 'forearmL', { rx: -0.6, rz: -1.25 }, weight);
  offset(pose, 'forearmR', { rx: -0.6, rz: 1.25 }, weight);
  offset(pose, 'wristL', { rz: -0.18, ry: 0.22 }, weight);
  offset(pose, 'wristR', { rz: 0.18, ry: -0.22 }, weight);
  pose.props.letter.visible = weight > 0.15;
  pose.props.letter.turn = Math.sin(elapsed * 2.4) * 0.12 * weight;
}

function wave(pose, weight, elapsed, small = false) {
  offset(pose, 'armR', { rx: -0.06, rz: small ? -1.8 : -2.0 }, weight);
  offset(pose, 'forearmR', { rx: -0.04, rz: small ? -1.4 : -1.5 }, weight);
  offset(pose, 'wristR', { rz: (small ? 0.06 : 0.36) + Math.sin(elapsed * 11) * (small ? 0.2 : 0.38) }, weight);
  offset(pose, 'head', { rz: small ? 0.045 : -0.06 }, weight);
}

function actionPose(pose, active, phase) {
  const { weight: w, progress: p, performElapsed: t } = phase;
  const preparing = phase.name === 'prepare';
  switch (active.id) {
    case 'talk':
      offset(pose, 'head', { rx: Math.sin(t * 5.2) * 0.085 - 0.025 * (preparing ? 1 : 1 - smooth(p / 0.15)), rz: Math.sin(t * 2) * 0.035 }, w);
      offset(pose, 'body', { rz: Math.sin(t * 2.4) * 0.025 + 0.012 * (preparing ? 1 : 1 - smooth(p / 0.15)) }, w); break;
    case 'eye_roll':
      towards(pose.eyes, { gazeY: 0.95, gazeX: Math.sin(p * Math.PI * 2) * 0.35, openL: 0.48, openR: 0.48 }, w);
      offset(pose, 'head', { rx: -0.14, rz: -0.12 }, w);
      towards(pose.brows, { raiseL: 0.22, raiseR: -0.14 }, w); break;
    case 'arms_cross':
      foldedArms(pose, w); offset(pose, 'body', { ry: -0.1, rz: -0.035 }, w);
      offset(pose, 'head', { rx: -0.12, ry: 0.1 }, w); break;
    case 'desk_rest': deskRest(pose, w); break;
    case 'desk_slap': {
      const strike = preparing ? 0 : smooth(p / 0.28);
      offset(pose, 'armR', { rx: -0.1, rz: lerp(-2.1, 0.25, strike) }, w);
      offset(pose, 'forearmR', { rx: -0.1, rz: lerp(-0.8, 0.2, strike) }, w);
      offset(pose, 'wristR', { rz: 1.12 * strike }, w);
      const impact = !preparing ? Math.max(0, 1 - Math.abs(p - 0.29) / 0.17) : 0;
      pose.props.desk.impact = impact * w;
      offset(pose, 'body', { rx: 0.025 * strike + impact * 0.02, y: -0.003 * impact }, w);
      offset(pose, 'head', { rx: 0.04 * strike }, w); break;
    }
    case 'calculator': {
      const tap = preparing ? 0 : Math.max(0, Math.sin(t * 13));
      offset(pose, 'armL', { rx: -0.65, rz: 0.2 }, w);
      offset(pose, 'forearmL', { rx: -0.65, rz: -1.3 }, w);
      offset(pose, 'armR', { rx: -0.65, rz: -0.1 }, w);
      offset(pose, 'forearmR', { rx: -0.55 - tap * 0.12, rz: 1.45 }, w);
      offset(pose, 'wristR', { rx: 0.28 * tap, rz: 0.15 }, w);
      offset(pose, 'head', { rx: 0.24, ry: 0.08 }, w);
      towards(pose.eyes, { gazeY: -0.45, gazeX: 0.15 }, w);
      pose.props.calculator = { visible: w > 0.15, press: tap * w }; break;
    }
    case 'spout': {
      const bounce = preparing ? -0.01 : Math.sin(Math.min(1, p * 2) * Math.PI) * 0.035 - 0.01 * (1 - smooth(p / 0.1));
      offset(pose, 'body', { y: bounce, rx: -0.06 }, w);
      offset(pose, 'head', { rx: -0.2 }, w);
      offset(pose, 'armL', { rz: 0.72, rx: -0.3 }, w);
      offset(pose, 'armR', { rz: -0.72, rx: -0.3 }, w);
      const particles = [];
      if (!preparing && phase.name !== 'recover') {
        for (let index = 0; index < 18; index++) {
          const age = t - index * 0.018, life = 0.7 + hash(index + active.serial) * 0.22;
          if (age < 0 || age > life) continue;
          const angle = index * 2.39996, speed = 0.065 + hash(index + 13) * 0.08;
          particles.push({ x: Math.cos(angle) * speed * age, y: (0.6 + hash(index + 91) * 0.15) * age - 0.65 * age * age,
            z: Math.sin(angle) * speed * age, size: 0.008 + hash(index + 21) * 0.006, opacity: (1 - age / life) * w });
        }
      }
      pose.effects.spout = { active: particles.length > 0, burstId: active.serial,
        amount: particles.length ? w * Math.max(0, 1 - p * 0.75) : 0, particles }; break;
    }
    case 'face_cover':
      offset(pose, 'armL', { rx: -0.04, rz: 2.5 }, w);
      offset(pose, 'armR', { rx: -0.04, rz: -2.5 }, w);
      offset(pose, 'forearmL', { rx: -0.04, rz: 2.18 }, w);
      offset(pose, 'forearmR', { rx: -0.04, rz: -2.18 }, w);
      offset(pose, 'wristL', { rz: -1.54 }, w);
      offset(pose, 'wristR', { rz: 1.54 }, w);
      offset(pose, 'head', { rx: 0.04, y: -0.005 }, w);
      pose.cheeks.blush = Math.max(pose.cheeks.blush, 0.75 * w); break;
    case 'count_money': {
      const count = preparing ? 0 : (1 - Math.cos(t * 10.5)) / 2;
      offset(pose, 'armL', { rx: -0.6, rz: 0.25 }, w);
      offset(pose, 'forearmL', { rx: -0.55, rz: -1.42 }, w);
      offset(pose, 'armR', { rx: -0.65, rz: -0.15 - count * 0.12 }, w);
      offset(pose, 'forearmR', { rx: -0.4, rz: 1.4 + count * 0.22 }, w);
      offset(pose, 'wristR', { rz: -0.25 + count * 0.48 }, w);
      offset(pose, 'head', { rx: 0.14, rz: Math.sin(t * 3) * 0.04 }, w);
      pose.props.money = { visible: w > 0.15, count: count * w }; break;
    }
    case 'eat': {
      // V30 干饭: both hands on a big steel bowl, face-first. Arms, bowl and the head
      // dive itself are solved by the chibi retarget from the same timing.
      const bite = mealBite(preparing ? 0 : t);
      offset(pose, 'head', { rx: 0.05 + 0.32 * bite.dip - 0.1 * bite.windup, rz: 0.16 * bite.shake + Math.sin(t * 1.3) * 0.02 * (1 - bite.dip) }, w);
      offset(pose, 'body', { rx: 0.12 * bite.dip - 0.03 * bite.windup, rz: 0.04 * bite.shake }, w);
      // Wide eager eyes on the wind-up, squeezed shut in the bowl, a happy curve while chewing.
      const eyes = lerp(lerp(lerp(0.8, 1.15, bite.eager), 0.05, bite.squeeze), 0.08, bite.bliss);
      towards(pose.eyes, { openL: eyes, openR: eyes, gazeY: -0.45 * (1 - bite.bliss), gazeX: 0 }, w);
      pose.brows.raiseL = lerp(pose.brows.raiseL ?? 0, 0.5, bite.eager * w); pose.brows.raiseR = lerp(pose.brows.raiseR ?? 0, 0.5, bite.eager * w);
      pose.faceSmile = lerp(pose.faceSmile, 0.95, bite.bliss * w);
      pose.cheeks.puff = Math.max(pose.cheeks.puff, (0.9 * Math.max(bite.chew, 0.6 * bite.bliss) + 0.5 * bite.dip) * w);
      pose.cheeks.blush = Math.max(pose.cheeks.blush, 0.45 * bite.bliss * w);
      const open = Math.max(bite.open, 0.25 * bite.chew) * w;
      pose.mouth = { open, openness: open, round: 0.2, smile: 0.25, closure: 0, energy: 0.7 * w, emphasis: 0, shape: bite.open > 0.2 ? 'open' : 'round' };
      pose.chewing = w > 0.15;
      // Little sparkles of satisfaction while she chews.
      pose.effects.sparkle = Math.max(pose.effects.sparkle ?? 0, 0.9 * bite.bliss * w);
      pose.props.bowl = { visible: w > 0.15 };
      pose.props.chopsticks = { visible: false, loaded: 0 };
      break;
    }
    case 'wave': wave(pose, w, t); break;
    case 'nod':
      offset(pose, 'head', { rx: (1 - Math.cos(p * TAU * 2)) * 0.12 - 0.06 * (preparing ? 1 : 1 - smooth(p / 0.12)) }, w);
      offset(pose, 'body', { rx: (1 - Math.cos(p * TAU * 2)) * 0.022 - 0.01 * (preparing ? 1 : 1 - smooth(p / 0.12)) }, w); break;
    case 'opening': {
      const rise = preparing ? 0 : smooth(p / 0.62);
      deskRest(pose, w * (1 - rise));
      const paper = preparing ? 0 : smooth((p - 0.45) / 0.35) * w;
      holdPaper(pose, paper, t);
      towards(pose.eyes, { gazeY: preparing ? -0.5 : lerp(-0.5, 0, rise) }, w);
      offset(pose, 'head', { rx: -0.06 * rise }, w); break;
    }
    case 'read_letter':
      holdPaper(pose, w, t);
      offset(pose, 'head', { rx: 0.22, ry: Math.sin(t * 2.6) * 0.07 }, w);
      towards(pose.eyes, { gazeY: -0.36, gazeX: Math.sin(t * 3.2) * 0.24 }, w); break;
    case 'goodbye':
      wave(pose, w, t, true);
      offset(pose, 'body', { rx: Math.sin(p * Math.PI) * 0.09 }, w);
      offset(pose, 'head', { rx: Math.sin(p * Math.PI) * 0.1 }, w); break;
    case 'rub_eyes':
      offset(pose, 'armR', { rx: -0.04, rz: -2.53 }, w);
      offset(pose, 'forearmR', { rx: -0.04, rz: -2.15 }, w);
      offset(pose, 'wristR', { rz: 1.54 + Math.sin(t * 12) * 0.2 }, w);
      offset(pose, 'head', { rx: 0.04, rz: -0.025 }, w);
      towards(pose.eyes, { openR: 0.04, openL: 0.3 }, w); break;
    case 'kick_box': {
      const kick = preparing ? 0 : Math.sin(Math.min(1, p / 0.65) * Math.PI);
      offset(pose, 'legR', { rx: -0.45 * kick, rz: -0.55 * kick, y: 0.018 * kick, x: -0.018 * kick }, w);
      offset(pose, 'body', { x: 0.012, rz: 0.07 - 0.06 * kick }, w);
      offset(pose, 'tail', { rz: 0.22 - 0.28 * kick }, w);
      pose.props.box.kick = kick * w;
      pose.props.box.x = !preparing ? -0.035 * smooth((p - 0.25) / 0.5) * w : 0;
      pose.props.box.rz = kick * 0.13 * w; break;
    }
    case 'listen':offset(pose,'head',{rz:-.09,rx:.06},w);towards(pose.eyes,{gazeX:-.15,gazeY:.03},w);break;
    case 'ponder':offset(pose,'armR',{rz:-2.25},w);offset(pose,'forearmR',{rz:-1.6},w);offset(pose,'head',{rz:.07,rx:.045},w);towards(pose.eyes,{gazeX:.25,gazeY:.1},w);break;
    case 'bow':offset(pose,'head',{rx:.24*Math.sin(p*Math.PI)},w);offset(pose,'body',{rx:.12*Math.sin(p*Math.PI)},w);offset(pose,'armL',{rz:-.1},w);offset(pose,'armR',{rz:.1},w);break;
    case 'cheer':for(const s of ['L','R']){const sign=s==='L'?1:-1;offset(pose,'arm'+s,{rz:sign*1.8},w);offset(pose,'forearm'+s,{rz:sign*1.5},w);}offset(pose,'head',{rz:Math.sin(t*5)*.025},w);offset(pose,'tail',{rz:Math.sin(t*7)*.15},w);break;
    case 'shy_sway':for(const s of ['L','R']){const sign=s==='L'?1:-1;offset(pose,'arm'+s,{rz:sign*.1},w);offset(pose,'forearm'+s,{rz:-sign*1.95},w);}offset(pose,'head',{rz:Math.sin(t*3)*.07,ry:.06},w);towards(pose.eyes,{gazeX:.35,gazeY:-.14},w);pose.cheeks.blush=Math.max(pose.cheeks.blush,.6*w);break;
    case 'present':offset(pose,'armL',{rz:.65},w);offset(pose,'forearmL',{rz:1.1},w);offset(pose,'head',{rz:-.035},w);break;
    case 'shrug':for(const s of ['L','R']){const sign=s==='L'?1:-1;offset(pose,'arm'+s,{rz:sign*.55,y:.012},w);offset(pose,'forearm'+s,{rz:sign*1.3},w);}offset(pose,'head',{rz:-.06},w);break;
    case 'finger_heart':offset(pose,'armR',{rz:-2.3},w);offset(pose,'forearmR',{rz:-1.75},w);offset(pose,'head',{rz:-.09+Math.sin(t*6)*.015,rx:.03},w);towards(pose.eyes,{openR:.55,gazeX:-.12},w);pose.faceSmile=Math.max(pose.faceSmile??0,.7*w);pose.cheeks.blush=Math.max(pose.cheeks.blush,.45*w);if(w>.15)pose.hands={left:pose.hands?.left??'neutral',right:'heart'};break;
    case 'stretch':for(const s of ['L','R']){const sign=s==='L'?1:-1;offset(pose,'arm'+s,{rz:sign*2.6},w);offset(pose,'forearm'+s,{rz:sign*.35},w);}offset(pose,'head',{rx:-.08},w);break;
    case 'catch_breath': {
      // Fast shallow breaths that slow down; she bows over a little and straightens up
      // smiling. The open mouth pants until she speaks (live speech replaces it).
      const pant = preparing ? 0 : Math.sin(t * 9) * lerp(1, 0.35, smooth(p / 0.8));
      const bend = preparing ? 0 : Math.sin(clamp(p / 0.9) * Math.PI);
      offset(pose, 'body', { y: pant * 0.006, rx: 0.07 * bend + pant * 0.012 }, w);
      offset(pose, 'head', { rx: 0.12 * bend - 0.05 * smooth((p - 0.55) / 0.3), y: -0.004 * bend }, w);
      offset(pose, 'tail', { rz: pant * 0.08 }, w);
      offset(pose, 'armR', { rx: -0.3, rz: -0.95 }, w);
      offset(pose, 'forearmR', { rx: -0.2, rz: -1.9 }, w);
      if (!preparing && p < 0.55) {
        const open = (0.25 + 0.15 * Math.abs(pant)) * w;
        pose.mouth = { open, openness: open, round: 0.6, smile: 0, closure: 0, energy: 0.3 * w, emphasis: 0, shape: 'round' };
      }
      break;
    }
    case 'play_dead': {
      // Flinch back clutching the chest, fold onto the desk X_X, a tail twitch, spring up.
      const recoil = preparing ? phase.weight : 1 - smooth((p - 0.1) / 0.1);
      const slump = deadSlump(p, preparing);
      const pop = preparing ? 0 : Math.sin(clamp((p - 0.76) / 0.2) * Math.PI);
      const twitch = !preparing && p > 0.48 && p < 0.56 ? Math.sin((p - 0.48) / 0.08 * Math.PI) : 0;
      offset(pose, 'body', { rx: -0.08 * recoil, y: 0.02 * pop }, w);
      offset(pose, 'head', { rx: -0.14 * recoil + Math.sin(t * 22) * 0.02 * recoil, rz: 0.05 * recoil }, w);
      if (slump > 0) deskRest(pose, slump * w);
      offset(pose, 'tail', { rz: 0.35 * twitch }, w);
      offset(pose, 'armR', { rx: -0.3 * recoil, rz: -1.1 * recoil }, w);
      offset(pose, 'forearmR', { rz: -1.8 * recoil }, w);
      break;
    }
    case 'serve_coffee': {
      // V29: the hands and the mug follow coffeeServe() in the chibi retarget. She looks down
      // at the mug as she fetches it and at the viewer while she offers it (a small nod with
      // the nudge, a wag of the tail), then glances at the desk as she sets it down.
      const c = coffeeServe(phase.elapsed, active.fromDesk === true);
      const look = c.reach * (1 - c.lift) + c.park * (1 - c.release);
      offset(pose, 'head', { rx: 0.13 * look + 0.05 * c.nudge, rz: -0.08 * look + 0.05 * c.offer }, w);
      offset(pose, 'body', { rx: 0.05 * look + 0.05 * c.offer, rz: -0.025 * look }, w);
      offset(pose, 'tail', { rz: Math.sin(phase.elapsed * 5) * 0.14 * c.offer }, w);
      towards(pose.eyes, { gazeX: 0.5 * look, gazeY: -0.55 * look }, w);
      pose.faceSmile = lerp(pose.faceSmile, 0.6, c.offer * w);
      pose.cheeks.blush = Math.max(pose.cheeks.blush, 0.22 * c.offer * w);
      pose.props.coffee = { visible: c.visible, held: c.held, gripL: c.gripL, gripR: c.gripR, scale: c.scale, appear: c.appear,
        // Fresh from under the desk the steam rises as it comes out; a mug from the desk warms up.
        steam: active.fromDesk ? lerp(active.steamFrom ?? 1, 1, smooth(phase.elapsed)) : smooth((phase.elapsed - 0.48) / 0.4),
        fromDesk: active.fromDesk === true, onDesk: c.onDesk };
      break;
    }
  }
}

// V29 递咖啡, in seconds from the clip start; the chibi retarget moves the hands and the
// renderer the mug on these same curves. The left hand fetches the mug (from under the desk,
// or from its spot on the desk after an earlier coffee), the right hand meets it on the way
// up, both offer it towards the camera with a small nudge and set it down on the desk where
// her left hand rests; the right hand lets go a moment before the left.
export function coffeeServe(elapsed, fromDesk = false) {
  const { prepare, perform, recover } = ACTION_BY_ID.serve_coffee.phases, t = Math.max(0, elapsed);
  const p = clamp((t - prepare) / perform), r = clamp((t - prepare - perform) / recover);
  const reach = smooth(t / 0.48), join = smooth((t - 0.56) / 0.44), letGo = smooth((r - 0.6) / 0.3), release = smooth((r - 0.66) / 0.3);
  const offer = smooth(p / 0.3) * (1 - 0.85 * smooth((p - 0.75) / 0.25)), nudge = Math.sin(Math.PI * clamp((p - 0.38) / 0.3));
  return {
    reach, lift: smooth((t - 0.56) / 0.54), join, offer, nudge, park: smooth((r - 0.02) / 0.5), release,
    gripL: reach * (1 - release), gripR: join * (1 - letGo),
    // In the hands from just after the grab until it stands on the desk again.
    held: smooth((t - 0.46) / 0.1) * (1 - smooth((r - 0.54) / 0.06)),
    // Where no desk front hides the fetch (rehearsal view) the mug grows out of her hand.
    visible: fromDesk || t >= 0.48, appear: fromDesk ? 1 : smooth((t - 0.46) / 0.25), onDesk: fromDesk || r > 0, scale: 1 + (0.26 * offer + 0.04 * nudge) * (1 - smooth((r - 0.02) / 0.5)),
  };
}

// The steam over a mug set down on the desk: full for a minute, gone after four as it cools.
export function coffeeSteam(age) {
  return 1 - smooth((age - 60) / 180);
}

// How far she is folded onto the desk while playing dead; the chibi retarget uses the
// same curve for the arms and the head contact.
export function deadSlump(progress, preparing = false) {
  if (preparing) return 0;
  return smooth((progress - 0.15) / 0.17) * (1 - smooth((progress - 0.76) / 0.1));
}

// A clip with a face track shows its own drawn faces in order of clip progress.
function trackedFace(active) {
  const track = active ? ACTION_BY_ID[active.id].faces : null;
  if (!track) return null;
  const progress = clamp(active.elapsed / ACTION_BY_ID[active.id].durationSec);
  let face = track[0][1];
  for (const [at, id] of track) if (progress >= at) face = id;
  return face;
}

function getPhase(active) {
  if (!active) return { name: 'idle', weight: 0, progress: 0, performElapsed: 0, elapsed: 0 };
  const { prepare, perform, recover } = ACTION_BY_ID[active.id].phases;
  const elapsed = active.elapsed;
  if (elapsed < prepare) return { name: 'prepare', weight: smooth(elapsed / prepare), progress: 0, performElapsed: 0, elapsed };
  if (elapsed < prepare + perform || active.hold) {
    return { name: active.hold && elapsed >= prepare + perform ? 'hold' : 'perform', weight: 1,
      progress: clamp((elapsed - prepare) / perform), performElapsed: elapsed - prepare, elapsed };
  }
  return { name: 'recover', weight: 1 - smooth((elapsed - prepare - perform) / recover),
    progress: 1, performElapsed: perform, elapsed };
}

function speechFrame(value) {
  if (!value || typeof value !== 'object') return closeMouth();
  const energy = clamp(value.energy ?? value.level ?? value.open ?? value.openness);
  if (!energy) return closeMouth();
  const closure = clamp(value.closure);
  const open = closure >= 0.99 ? 0 : clamp(value.open ?? value.openness);
  const round = clamp(value.round), smile = clamp(value.smile);
  return { open, openness: open, round, smile, closure, energy,
    emphasis: clamp(value.emphasis ?? energy),
    shape: open < 0.015 ? 'closed' : round > 0.55 ? 'round' : smile > 0.5 ? 'wide' : 'open' };
}

export class CharacterDirector {
  constructor({ seed = 1701, expression = DEFAULT_EXPRESSION } = {}) {
    this.time = 0;
    this.seed = Number.isFinite(seed) ? seed >>> 0 : 1701;
    this.expression = Object.hasOwn(EXPRESSION_BY_ID, expression) ? expression : DEFAULT_EXPRESSION;
    this.active = null;
    this.actionPaused = false;
    this.serial = 0;
    this.speaking = false;
    this.speech = closeMouth();
    this.coffee = null; // { since } once a served mug stands on the desk; it stays there
  }

  // A mug that is out (in her hands, or already shown) ends up standing on the desk when
  // its clip ends, or when another clip or a stop takes over.
  parkCoffee() {
    const active = this.active;
    if (active?.id === 'serve_coffee' && coffeeServe(active.elapsed, active.fromDesk).visible) this.coffee = { since: this.time };
  }

  // Only while the desk is off screen (a show has the stage): the mug is gone when she is back.
  putAwayCoffee() {
    this.coffee = null;
    if (this.active?.id === 'serve_coffee') this.active = null;
  }

  // The mug standing on the desk, for her murmurs: { steam } (0 once cold), or null.
  coffeeState() {
    return this.coffee ? { steam: coffeeSteam(this.time - this.coffee.since) } : null;
  }

  setExpression(id) {
    if (!Object.hasOwn(EXPRESSION_BY_ID, id)) return false;
    this.expression = id;
    return true;
  }

  playAction(id, options = {}) {
    if (!Object.hasOwn(ACTION_BY_ID, id)) return false;
    this.actionPaused = false;
    this.parkCoffee();
    if (id === 'idle') { this.active = null; return true; }
    const speed = Number.isFinite(options?.speed) ? clamp(options.speed, 0.25, 3) : 1;
    this.active = { id, elapsed: 0, speed, hold: Boolean(options?.hold && ACTION_BY_ID[id].holdable), serial: ++this.serial };
    // A second coffee is the same mug, picked up from the desk and warmed up again.
    if (id === 'serve_coffee') Object.assign(this.active, { fromDesk: !!this.coffee, steamFrom: this.coffee ? coffeeSteam(this.time - this.coffee.since) : 1 });
    // Opening is an explicit wake-up from D03's initial desk-rest pose.
    if (id === 'opening' && this.expression === 'E10') this.expression = DEFAULT_EXPRESSION;
    return true;
  }

  setSpeaking(active) {
    this.speaking = Boolean(active);
    if (!this.speaking) this.speech = closeMouth();
  }

  // Pause only the current clip clock. Idle breathing/blinks keep their own
  // clock; callers independently close the mouth when audio is paused.
  setActionPaused(paused) { this.actionPaused = Boolean(paused); }

  setSpeech(frame) { this.speech = speechFrame(frame); }

  stop({ resetExpression = true } = {}) {
    this.parkCoffee();
    this.active = null;
    this.actionPaused = false;
    this.speaking = false;
    this.speech = closeMouth();
    if (resetExpression) this.expression = DEFAULT_EXPRESSION;
    return this.update(0);
  }

  update(dt = 0) {
    // A resumed background tab may deliver a very large delta. Fast-forward
    // boundedly, with no frame-dependent loops, NaN or replayed particle bursts.
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 60) : 0;
    this.time += step;
    if (this.active && !this.actionPaused) {
      this.active.elapsed += step * this.active.speed;
      if (!this.active.hold && this.active.elapsed >= ACTION_BY_ID[this.active.id].durationSec) { this.parkCoffee(); this.active = null; }
    }
    const pose = idlePose(this.time, this.seed);
    const displayedExpression = trackedFace(this.active) ?? (this.expression === 'E10' && this.speaking ? DEFAULT_EXPRESSION : this.expression);
    expressionPose(pose, displayedExpression, this.time);
    const phase = getPhase(this.active);
    if (this.active) actionPose(pose, this.active, phase);
    if (this.coffee && this.active?.id !== 'serve_coffee') {
      pose.props.coffee = { visible: true, held: 0, gripL: 0, gripR: 0, scale: 1, appear: 1, steam: coffeeSteam(this.time - this.coffee.since), fromDesk: true, onDesk: true };
    }
    if (this.speaking) {
      pose.chewing = false;
      pose.mouth = { ...this.speech };
      const energy = this.speech.energy;
      offset(pose, 'head', { rx: Math.sin(this.time * 5.6) * 0.055 * energy,
        ry: Math.sin(this.time * 1.8) * 0.035 * energy, rz: Math.sin(this.time * 2.8) * 0.018 * energy });
      offset(pose, 'body', { rx: Math.sin(this.time * 3.1) * 0.014 * this.speech.emphasis });
    }
    // openL/openR already include blink; renderers must not apply it twice.
    pose.eyes.openL = clamp(pose.eyes.openL * (1 - pose.eyes.blink));
    pose.eyes.openR = clamp(pose.eyes.openR * (1 - pose.eyes.blink));
    pose.eyes.gazeX = clamp(pose.eyes.gazeX, -1, 1);
    pose.eyes.gazeY = clamp(pose.eyes.gazeY, -1, 1);
    return Object.assign(pose, {
      time: this.time, expressionId: displayedExpression, requestedExpressionId: this.expression,
      actionId: this.active?.id ?? 'idle', phase: phase.name, actionProgress: this.active ? clamp(this.active.elapsed / ACTION_BY_ID[this.active.id].durationSec) : 0,
      actionPaused: this.actionPaused, actionElapsed: this.active?.elapsed ?? 0,
      speaking: this.speaking, sleeping: displayedExpression === 'E10', actionSerial: this.active?.serial ?? this.serial,
    });
  }

  getState() {
    const pose = this.update(0);
    const { expressionId, requestedExpressionId, actionId, phase, actionProgress, actionPaused, actionElapsed, speaking, sleeping, time } = pose;
    return { expressionId, requestedExpressionId, actionId, phase, actionProgress, actionPaused, actionElapsed, speaking, sleeping, time };
  }
}

export const createCharacterDirector = options => new CharacterDirector(options);

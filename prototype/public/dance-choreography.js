// Absolute-time choreography for the existing layered 2D pose contract.
// Position offsets use avatar height; rotations are radians. Beat timing is a
// user-supplied grid, not automatic beat detection or an audio/phoneme model.
import {getDanceById} from './dance-library.js';
import {sampleDanceCurve,danceJointBeat,applyDanceBodyMotion} from './dance-body-motion.js';
const TAU = Math.PI * 2;
const MAX_TIME = 7 * 24 * 60 * 60;
const JOINTS = ['body', 'head', 'armL', 'forearmL', 'wristL', 'armR', 'forearmR', 'wristR', 'legL', 'legR', 'tail'];
const clamp = (value, low = 0, high = 1, fallback = low) => Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback;
const modulo = (value, divisor) => ((value % divisor) + divisor) % divisor;
const transform = () => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 });
const closedMouth = () => ({ open: 0, openness: 0, round: 0, smile: 0, closure: 1, energy: 0, emphasis: 0, shape: 'closed' });

function vocalMouth(value) {
  if (!value || typeof value !== 'object') return closedMouth();
  const energy = clamp(value.energy);
  const open = clamp(value.open ?? value.openness);
  if (energy <= 0 || open <= 0 || value.shape === 'closed') return closedMouth();
  const closure = clamp(value.closure);
  if (closure >= 1) return closedMouth();
  const shape = ['open', 'round', 'wide', 'closed'].includes(value.shape) && value.shape !== 'closed'
    ? value.shape : clamp(value.round) > 0.55 ? 'round' : clamp(value.smile) > 0.55 ? 'wide' : 'open';
  return { open, openness: open, round: clamp(value.round), smile: clamp(value.smile), closure,
    energy, emphasis: clamp(value.emphasis), shape };
}

function neutralPose(time, bpm, beatOffset, style) {
  return Object.assign(Object.fromEntries(JOINTS.map(name => [name, transform()])), {
    time, bpm, beatOffset, style, beat: 0, headDrop: 0, faceSmile: 0.12,
    eyes: { openL: 0.94, openR: 0.94, gazeX: 0, gazeY: 0, blink: 0 },
    brows: { raiseL: 0, raiseR: 0, tiltL: 0, tiltR: 0, knit: 0.05 },
    cheeks: { blush: 0, puff: 0 }, mouth: closedMouth(),
    props: {
      calculator: { visible: false, press: 0 }, letter: { visible: false, turn: 0 },
      money: { visible: false, count: 0 }, box: { visible: false, kick: 0, x: 0, rz: 0 },
      desk: { visible: false, impact: 0 },
    },
    effects: { spout: { active: false, burstId: 0, amount: 0, particles: [] }, sweat: 0, anger: 0, tears: 0, sleepZ: 0, question: 0, sparkle: 0, hearts: 0, notes: 0 },
    expressionId: 'E01', requestedExpressionId: 'E01', actionId: 'idle', phase: 'idle',
    actionProgress: 0, actionElapsed: 0, actionSerial: 0, actionPaused: false,
    speaking: false, sleeping: false, playing: false,
  });
}

const FINGER_KEYS=['index','middle','ring','pinky','thumb','thumbSpread'];
// Finger curls for renderers with real finger bones; the layered rig shows the
// matching painted hand frame of the same name instead.
const FINGER_STYLES={grip:{index:.85,middle:.95,ring:1,pinky:1,thumb:.6},point:{index:.05,middle:.95,ring:1,pinky:1,thumb:.45},
 fist:{index:.9,middle:1,ring:1,pinky:1,thumb:.8},thumb:{index:.95,middle:1,ring:1,pinky:1,thumb:0,thumbSpread:.6},
 vsign:{index:0,middle:0,ring:1,pinky:1,thumb:.7,thumbSpread:.2},heart:{index:.28,middle:1,ring:1,pinky:1,thumb:.5,thumbSpread:.85}};
const fingerPose=(style,override={})=>({...Object.fromEntries(FINGER_KEYS.map(k=>[k,0])),...FINGER_STYLES[style],...override});
function frame(beat,{L=[0,0,0],R=L.map(n=>-n),x=0,turn=0,head=[0,0,0],chest=[0,0,0],stepL=[0,0],stepR=[0,0],hands,fingersL,fingersR,tail=0}={}){
 const joints=Object.fromEntries(JOINTS.map(name=>[name,transform()]));
 for(const [side,angles]of [['L',L],['R',R]])for(const [i,bone]of ['arm','forearm','wrist'].entries())joints[bone+side].rz=angles[i];
 joints.body.x=x;joints.body.ry=turn;[joints.head.rx,joints.head.ry,joints.head.rz]=head;
 [joints.legL.x,joints.legL.y]=stepL;[joints.legR.x,joints.legR.y]=stepR;joints.tail.rz=tail;
 const styles=hands||((beat===0||beat===32)?['neutral','neutral']:['open','open']);
 return {beat,joints,chest:{rx:chest[0],ry:chest[1],rz:chest[2]},hands:{left:styles[0],right:styles[1]},fingers:{left:fingerPose(styles[0],fingersL),right:fingerPose(styles[1],fingersR)}};
}
const heart={index:.28,middle:1,ring:1,pinky:1,thumb:.5,thumbSpread:.85};
const heartArms=[-.38,-2.02,-.62],readyArms=[.15,.3,-.1];
// With the production chibi's short forearms, the old palms crossed the
// centreline. These wrist rolls keep fingers upright and bring inner palm
// edges together, with the elbows opening before each on-beat contact.
const clapOpen=[.40,-2.40,-1.14],clapContact=[-.40,-2.06,-.68];
// V27 肥鱼手势舞 (left arm; mirror() gives the right). Wrist targets were solved
// for the chibi's short arms: face gestures sit beside the cheek with the elbow
// out, chest gestures fold the elbows in. Switching between those two families
// needs a beat or more, so the routine groups them instead of flipping often.
const mirror=arm=>arm.map(value=>-value);
const fistChin=[-.70,-2.45,.10],frontHearts=[-.15,-2.45,-.45],cheekHeart=[1.38,2.38,-.62],eyeV=[1.50,2.21,-.66],
 thumbOut=[.47,2.22,.36],gunSide=[.87,1.57,-.87],gunKick=[1.02,1.62,-.55],cheekCup=[1.90,2.50,-.92],waveUp=[1.94,1.19,-.17];
// V27 准点下班 poses (left arm): keyboard hands low in front, an eye rub, a watch
// check across the chest, a startled hands-up, fists up and a side swing.
const typeUp=[.30,-1.50,-.25],typeDown=[.36,-1.36,-.1],rubEye=[2.30,2.30,-1.30],rubEyeTwist=[2.20,2.42,-1.05],
 watchArm=[1.05,-2.58,.45],tapA=[.2,2.5,-.85],tapB=[.2,2.3,-.7],panicUp=[1.55,1.25,-.12],panicShake=[1.45,1.40,.05],fistsUp=[2.30,.62,-.10],swingOut=[1.05,.45,-.20];
// V30 同手同脚 poses (left arm). Seen from the front, a forward arm swing disappears, so the
// 顺拐 reads as the arm on the lifted foot's side rising out to chest height while the other
// hangs close (dance review 2026-11-05: a hand swung in front only looked like a belly pat). A thumb crosses the lips from the
// inward family (as fistChin); the ear touch is the high outward family (as rubEye).
const swingFwd=[1.20,.40,-.15],swingBack=[.10,.12,-.05],swingRise=[.70,.25,-.12],swingDown=[.18,.15,-.08],hipHand=[.85,-1.55,.30],
 lipsIn=[-.72,-2.52,.12],lipsOut=[-.62,-2.50,.42],lowIn=[.12,-.55,-.10],lowOut=[.35,.45,-.08],earHand=[2.00,1.85,-.72],earHold=[2.05,1.70,-.60],
 thighOut=[.45,.30,.10],thighSlap=[.22,-.05,.25],pushIn=[-.25,-2.30,-.40],pushOut=[.60,-.80,-.35],armsUp=[2.25,.60,-.12];
// V30 喵喵谢谢 poses (left arm). A curled 'grip' hand reads as a cat paw once the wrist turns its
// fingers in toward the face (pose lab 2026-11-05): beside the cheek with the elbow out. A beckon
// drops that paw and lifts it again, a paw stretched out to its own side bats down (an open palm
// there read as waving), the face wash holds a paw to the jaw, and palms by the temples make cat
// ears. All stay in the elbow-out family, so no arm swings through the body; only the closing
// curtsy comes down to the skirt.
const pawCheek=[1.38,2.38,1.20],pawLow=[.55,2.50,1.00],pawUp=[1.38,2.38,.50],pawDown=[1.38,2.38,1.90],
 batUp=[1.75,.55,.35],batDown=[1.40,.30,-.45],washIn=[2.25,2.20,.95],washOut=[1.85,2.50,1.25],
 catEar=[2.05,1.80,-.66],skirtHold=[.40,.15,-.05],halfway=(a,b)=>a.map((v,i)=>(v+b[i])/2);
const sideArms=(side,own,other)=>side==='L'?{L:own,R:mirror(other)}:{L:other,R:mirror(own)};
const sideHands=(side,own,other='open')=>side==='L'?[own,other]:[other,own];
const toward=(side,value)=>side==='L'?-value:value;
// One 顺拐 step: swing from `at`, peak on the tap at at+.4, start back by at+1.2.
function sameSide(at,side,{hold=0}={}){
 const lean={head:[.02,toward(side,.06),toward(side,.06)],chest:[0,0,toward(side,.03)],tail:toward(side,-.15)};
 return [frame(at,{...sideArms(side,swingRise,swingBack),hands:sideHands(side,'open'),...lean}),
  frame(at+.4,{...sideArms(side,swingFwd,swingBack),hands:sideHands(side,'open'),...lean}),
  ...(hold?[frame(at+.4+hold,{...sideArms(side,swingFwd,swingBack),hands:sideHands(side,'open'),...lean,head:[.01,toward(side,.08),toward(side,.07)]})]:[]),
  frame(at+1.2+hold,{L:swingDown,head:[.02,0,0]})];
}
// One frame with `own` on the given side and `other` on the opposite arm, the head
// leaning toward the busy hand.
const pair=(beat,side,own,other,hand,lean)=>frame(beat,{...sideArms(side,own,other),hands:sideHands(side,hand),head:[.01,toward(side,lean*.6),toward(side,lean)]});
// A single raised index finger seen from the back reads as a rude gesture on
// stream, so 'point' hands stay sideways (finger guns) and never point up.
// Authored poses are intentionally different sequences, not differently named
// instances of the old sway loop. Each is a complete 32-beat performance.
const ROUTINES={
 'ajing-heart-letter':[
  // V27: the painted finger-heart hand replaces an upward index finger.
  frame(0),frame(4,{L:readyArms,hands:['open','open']}),
  frame(6,{L:heartArms,hands:['heart','heart'],fingersL:heart,fingersR:heart,head:[.04,0,-.06]}),
  frame(10,{L:heartArms,hands:['heart','heart'],fingersL:heart,fingersR:heart,head:[.02,0,.06]}),
  frame(12,{L:[.24,-1.4,-.35],R:[.4,1.8,.5],hands:['heart','grip'],fingersL:heart,head:[0,.12,-.05],x:.006}),
  frame(16,{L:[-.4,-1.8,-.5],R:[-.24,1.4,.35],hands:['grip','heart'],fingersR:heart,head:[0,-.12,.05],x:-.006}),
  frame(20,{L:heartArms,hands:['heart','heart'],fingersL:heart,fingersR:heart}),
  frame(24,{L:[.65,.5,-.4],head:[-.025,0,0],tail:.16}),
  frame(28,{L:readyArms,head:[.1,0,0]}),frame(32),
 ],
 'ajing-tidal-greeting':[
  frame(0),frame(4,{L:readyArms}),
  frame(6,{L:[1.35,1.35,.38],R:[-.16,-.3,.1],head:[0,.1,-.05]}),
  frame(7,{L:[1.35,1.35,-.24],R:[-.16,-.3,.1]}),frame(8,{L:[1.35,1.35,.38],R:[-.16,-.3,.1]}),
  frame(10,{L:[.16,.3,-.1],R:[-1.35,-1.35,-.38],head:[0,-.1,.05]}),
  frame(11,{L:[.16,.3,-.1],R:[-1.35,-1.35,.24]}),
  frame(13.2,{L:clapOpen,head:[.025,0,0]}),frame(14,{L:clapContact,head:[.04,0,0]}),frame(14.35,{L:clapContact,head:[.04,0,0]}),
  frame(15,{L:clapOpen}),frame(16,{L:clapContact,head:[.04,0,0]}),frame(16.35,{L:clapContact,head:[.04,0,0]}),frame(18,{L:clapOpen}),
  frame(20,{L:[.9,.65,-.32],tail:.25}),frame(24,{L:[.9,.65,-.32],head:[0,0,-.08],tail:-.2}),
  frame(28,{L:readyArms,head:[.08,0,0]}),frame(32),
 ],
 'ajing-bubble-step':[
  // Four phrases on the existing 120 BPM / 32-beat support grid. The arms
  // answer the opposite lifted foot; broad silhouettes, brief holds and
  // rebounds replace four nearly identical low wrist swings. Original work,
  // not a reconstruction of a named reference dance or extracted mocap.
  frame(0),frame(2,{L:[.26,.18,-.08],head:[.035,0,0],hands:['grip','grip']}),
  frame(3.6,{L:[.32,.32,-.12],R:[-.38,-.18,.06],head:[0,-.09,.025],chest:[.012,-.018,0]}),
  frame(4.5,{L:[.28,.28,-.10],R:[-.66,-.34,.12],head:[0,-.13,.04],chest:[0,-.035,-.012]}),
  frame(5.6,{L:[.28,.28,-.10],R:[-1.02,-.48,.22],x:.012,head:[-.025,-.16,.04],chest:[-.018,-.045,-.012],tail:-.2}),
  frame(6.25,{L:[.28,.28,-.10],R:[-1.02,-.48,.22],x:.012,head:[-.025,-.16,.04],chest:[-.018,-.045,-.012],tail:-.2}),
  frame(7.4,{L:[.42,.22,-.10],R:[-.62,-.20,.05],x:.012,head:[.035,-.035,.015],chest:[.020,-.010,0],tail:-.08}),
  frame(8,{L:[.60,.28,-.10],R:[-.28,-.28,.10],x:.012,head:[0,.09,-.025],chest:[0,.020,.006]}),
  frame(9.6,{L:[1.02,.48,-.22],R:[-.28,-.28,.10],x:-.012,head:[-.025,.16,-.04],chest:[-.018,.045,.012],tail:.2}),
  frame(10.25,{L:[1.02,.48,-.22],R:[-.28,-.28,.10],x:-.012,head:[-.025,.16,-.04],chest:[-.018,.045,.012],tail:.2}),
  frame(11.4,{L:[.62,.20,-.05],R:[-.42,-.22,.10],x:-.012,head:[.035,.035,-.015],chest:[.020,.010,0],tail:.08}),
  frame(12,{L:[.30,.32,-.08],R:[-.54,-.38,.10],x:-.012,head:[.025,-.10,.025],chest:[.025,-.018,-.008]}),
  // Shorter second replies: lift, recoil, then accent again before changing
  // sides. Hands stay open, avoiding an atlas swap in the middle of a hit.
  frame(13.45,{L:[.30,.32,-.08],R:[-1.03,-.82,.12],x:.012,head:[-.025,-.14,.035],chest:[-.015,-.040,-.015],tail:-.2}),
  frame(14.1,{L:[.30,.32,-.08],R:[-1.03,-.82,.12],x:.012,head:[-.025,-.14,.035],chest:[-.015,-.040,-.015],tail:-.2}),
  frame(14.85,{L:[.38,.26,-.08],R:[-.72,-.32,.20],x:.012,head:[.030,-.07,.020],chest:[.025,-.020,-.006]}),
  frame(15.5,{L:[.40,.24,-.08],R:[-.98,-.66,.06],x:.01,head:[-.015,-.11,.020],chest:[-.008,-.030,-.010]}),
  frame(16.2,{L:[.60,.42,-.10],R:[-.30,-.32,.08],x:.01,head:[.015,.09,-.025],chest:[.020,.015,.006]}),
  frame(17.45,{L:[1.03,.82,-.12],R:[-.30,-.32,.08],x:-.012,head:[-.025,.14,-.035],chest:[-.015,.040,.015],tail:.2}),
  frame(18.1,{L:[1.03,.82,-.12],R:[-.30,-.32,.08],x:-.012,head:[-.025,.14,-.035],chest:[-.015,.040,.015],tail:.2}),
  frame(18.85,{L:[.72,.32,-.20],R:[-.38,-.26,.08],x:-.012,head:[.030,.07,-.020],chest:[.025,.020,.006]}),
  frame(19.5,{L:[.98,.66,-.06],R:[-.40,-.24,.08],x:-.01,head:[-.015,.11,-.020],chest:[-.008,.030,.010]}),
  // Gather, unfold one side then the other, hold the audience-facing shape,
  // acknowledge with the head and let elbows/wrists finish the return.
  frame(20.75,{L:[.50,.60,-.12],head:[.055,0,0],chest:[.025,0,0]}),
  frame(22,{L:[1.08,.27,-.20],R:[-.62,-.55,.16],head:[-.025,.10,-.025],chest:[-.020,.025,.006]}),
  frame(23.25,{L:[1.08,.27,-.20],head:[-.035,0,0],chest:[-.025,0,0],tail:.18}),
  frame(24.5,{L:[1.08,.27,-.20],head:[-.035,0,0],chest:[-.025,0,0],tail:.18}),
  frame(26,{L:[.76,.45,-.12],head:[.075,0,0],chest:[.020,0,0],tail:.06}),
  // V28 ending: both V-signs by the eyes, held, then rest (dance review 2026-11-05: the
  // routine was open-handed 88% of the time; the gesture routine's eyeV is the tested pose).
  frame(28.5,{L:eyeV,hands:['vsign','vsign'],head:[.03,0,0]}),frame(30,{L:eyeV,hands:['vsign','vsign'],head:[.01,0,.03]}),
  frame(31.2,{L:readyArms,head:[.025,0,0]}),frame(32),
 ],
 'ajing-moon-turn':[
  frame(0),frame(4,{L:readyArms}),
  frame(8,{L:[1.05,.4,-.2],R:[.38,1.8,.35],turn:.52,head:[0,.65,-.06],tail:-.2}),
  frame(12,{L:[1.05,.4,-.2],R:[.38,1.8,.35],turn:.52,head:[.03,.4,-.03],tail:-.25}),
  frame(16,{L:[-.38,-1.8,-.35],R:[-1.05,-.4,.2],turn:-.52,head:[0,-.65,.06],tail:.2}),
  frame(20,{L:[-.38,-1.8,-.35],R:[-1.05,-.4,.2],turn:-.52,head:[.03,-.4,.03],tail:.25}),
  frame(24,{L:[1.1,.2,-.25],head:[-.03,0,0]}),
  frame(28,{L:[-.48,-1.5,-.25],head:[.06,0,0],hands:['grip','grip']}),frame(32),
 ],
 'ajing-gesture-pop':[
  // 起势: a bounce, then cheering fists under the chin.
  frame(0),frame(1,{L:readyArms,head:[.03,0,.04]}),
  frame(2.2,{L:fistChin,hands:['fist','fist'],head:[.04,0,.06],chest:[.015,0,.01]}),
  frame(3,{L:fistChin,hands:['fist','fist'],head:[.02,0,-.06],chest:[.015,0,-.01]}),
  // 比心: chest heart, both hands sent forward, then one finger heart per cheek.
  frame(4,{L:heartArms,hands:['heart','heart'],head:[.05,0,0],chest:[.02,0,0]}),
  frame(4.8,{L:heartArms,hands:['heart','heart'],head:[.03,0,.03]}),
  frame(6,{L:frontHearts,hands:['heart','heart'],head:[-.03,0,0],chest:[-.02,0,0]}),
  frame(6.3,{L:frontHearts,hands:['heart','heart'],head:[-.02,0,-.03]}),
  frame(8.2,{L:readyArms,R:mirror(cheekHeart),hands:['open','heart'],head:[0,0,.08],x:-.008,tail:-.12}),
  frame(8.9,{L:readyArms,R:mirror(cheekHeart),hands:['open','heart'],head:[.02,0,.06],x:-.008,tail:-.12}),
  frame(10,{L:cheekHeart,R:mirror(readyArms),hands:['heart','open'],head:[0,0,-.08],x:.008,tail:.12}),
  frame(10.9,{L:cheekHeart,R:mirror(readyArms),hands:['heart','open'],head:[.02,0,-.06],x:.008,tail:.12}),
  // 剪刀手 · 点赞: one V by the eye, both, then thumbs up one and two, each
  // with a small foot tap (dance-body-motion.js STEPS).
  frame(12,{L:readyArms,R:mirror(eyeV),hands:['open','vsign'],head:[0,.05,.07],x:-.008,chest:[0,-.02,.01]}),
  frame(12.9,{L:readyArms,R:mirror(eyeV),hands:['open','vsign'],head:[.02,.04,.05],x:-.008}),
  frame(14,{L:eyeV,hands:['vsign','vsign'],head:[.03,0,0]}),
  frame(14.9,{L:eyeV,hands:['vsign','vsign'],head:[.01,0,.03]}),
  frame(16,{L:readyArms,R:mirror(thumbOut),hands:['open','thumb'],head:[0,-.05,.05],x:-.01,chest:[0,-.03,.01]}),
  frame(16.9,{L:readyArms,R:mirror(thumbOut),hands:['open','thumb'],head:[.02,-.03,.04],x:-.01}),
  frame(18,{L:thumbOut,hands:['thumb','thumb'],head:[-.02,0,0]}),
  frame(18.9,{L:thumbOut,hands:['thumb','thumb'],head:[.01,0,0]}),
  // 手枪 bang: aim, kick on the half beat, settle; both hands; then cup the cheeks.
  // The gun hand loads open and only shows the pointing finger once level.
  frame(19.6,{L:readyArms,R:[-.7,-1.4,.6],hands:['open','open'],head:[0,-.06,.03],turn:-.06,x:-.006}),
  frame(20,{L:readyArms,R:mirror(gunSide),hands:['open','point'],head:[0,-.10,.04],turn:-.10,x:-.01}),
  frame(20.5,{L:readyArms,R:mirror(gunKick),hands:['open','point'],head:[-.02,-.10,.06],turn:-.10,x:-.01}),
  frame(21,{L:readyArms,R:mirror(gunSide),hands:['open','point'],head:[0,-.10,.04],turn:-.10,x:-.01}),
  frame(22,{L:gunSide,R:mirror(readyArms),hands:['point','open'],head:[0,.10,-.04],turn:.10,x:.01}),
  frame(22.5,{L:gunKick,R:mirror(readyArms),hands:['point','open'],head:[-.02,.10,-.06],turn:.10,x:.01}),
  frame(23,{L:gunSide,R:mirror(readyArms),hands:['point','open'],head:[0,.10,-.04],turn:.10,x:.01}),
  frame(24,{L:gunSide,hands:['point','point'],head:[.02,0,0]}),frame(24.5,{L:gunKick,hands:['point','point'],head:[-.03,0,0]}),
  frame(25,{L:gunSide,hands:['point','point'],head:[.02,0,0]}),frame(25.5,{L:gunKick,hands:['point','point'],head:[-.03,0,0]}),
  frame(25.9,{L:gunSide,hands:['open','open'],head:[0,0,.02]}),
  frame(26.5,{L:cheekCup,hands:['cover','cover'],head:[.04,0,.05]}),frame(27,{L:cheekCup,hands:['cover','cover'],head:[.03,0,-.04]}),
  // 挥手收势: wave, a last finger heart, back to rest.
  frame(28.2,{L:readyArms,R:mirror(waveUp),hands:['open','palm'],head:[0,0,.05]}),
  frame(28.7,{L:readyArms,R:[-1.94,-1.19,-.18],hands:['open','palm'],head:[0,0,.04]}),
  frame(29.2,{L:readyArms,R:[-1.94,-1.19,.50],hands:['open','palm'],head:[0,0,.05]}),
  frame(29.7,{L:readyArms,R:[-1.94,-1.19,-.18],hands:['open','palm'],head:[0,0,.04]}),
  frame(30.2,{L:readyArms,R:mirror(cheekHeart),hands:['open','heart'],head:[.03,0,.08]}),
  frame(30.8,{L:readyArms,R:mirror(cheekHeart),hands:['open','heart'],head:[.05,0,.06]}),frame(32),
 ],
 // V27 原创·准点下班: the 打工人 joke of the comparable rooms as a dance — typing,
 // rubbing tired eyes, checking the watch, a boss scare and fake-busy typing,
 // then knock-off time: fists up, an after-work sway, thumbs up and a wave.
 'ajing-office-off':[
  frame(0),frame(1,{L:typeUp,R:mirror(typeDown),head:[.06,0,0]}),frame(1.5,{L:typeDown,R:mirror(typeUp),head:[.06,0,0]}),
  frame(2,{L:typeUp,R:mirror(typeDown),head:[.07,0,.02]}),frame(2.5,{L:typeDown,R:mirror(typeUp),head:[.07,0,-.02]}),
  frame(3,{L:typeUp,R:mirror(typeDown),head:[.08,0,0]}),frame(3.5,{L:typeDown,R:mirror(typeUp),head:[.08,0,0]}),
  // 揉眼看表: one hand rubs an eye, the other checks the watch.
  frame(4.2,{L:readyArms,head:[.04,0,0]}),
  frame(5,{L:readyArms,R:mirror(rubEye),hands:['open','grip'],head:[.06,-.05,-.06],tail:-.05}),
  frame(5.7,{L:readyArms,R:mirror(rubEyeTwist),hands:['open','grip'],head:[.07,-.05,-.08]}),
  frame(6.4,{L:readyArms,R:mirror(rubEye),hands:['open','grip'],head:[.06,-.05,-.06]}),
  frame(7.3,{L:readyArms,head:[.04,0,0]}),
  frame(8.6,{L:watchArm,R:tapA,hands:['fist','point'],head:[.16,.18,.06]}),frame(9.1,{L:watchArm,R:tapB,hands:['fist','point'],head:[.16,.18,.06]}),frame(9.6,{L:watchArm,R:tapA,hands:['fist','point'],head:[.16,.2,.07]}),
  frame(10.1,{L:watchArm,R:tapB,hands:['fist','point'],head:[.16,.2,.07]}),
  frame(11,{L:readyArms,head:[.03,0,0]}),
  // 老板来了: hands up in a start, then very busy typing.
  frame(12,{L:panicUp,hands:['palm','palm'],head:[-.06,0,0],chest:[-.02,0,0],tail:.2}),
  frame(12.5,{L:panicUp,R:mirror(panicShake),hands:['palm','palm'],head:[-.05,.04,0]}),
  frame(13,{L:panicShake,R:mirror(panicUp),hands:['palm','palm'],head:[-.05,-.04,0]}),
  frame(13.8,{L:readyArms,head:[.04,0,0]}),
  frame(14.5,{L:typeDown,R:mirror(typeUp),head:[.08,0,0]}),
  frame(14.8,{L:typeUp,R:mirror(typeDown),head:[.08,0,0]}),frame(15.1,{L:typeDown,R:mirror(typeUp),head:[.08,0,0]}),
  frame(15.4,{L:typeUp,R:mirror(typeDown),head:[.08,.02,0]}),frame(15.7,{L:typeDown,R:mirror(typeUp),head:[.08,.02,0]}),
  frame(16,{L:typeUp,R:mirror(typeDown),head:[.08,0,0]}),frame(16.3,{L:typeDown,R:mirror(typeUp),head:[.08,0,0]}),
  frame(16.6,{L:typeUp,R:mirror(typeDown),head:[.08,-.02,0]}),frame(16.9,{L:typeDown,R:mirror(typeUp),head:[.08,-.02,0]}),
  frame(17.2,{L:typeUp,R:mirror(typeDown),head:[.08,0,0]}),
  frame(17.95,{L:watchArm,R:tapA,hands:['fist','point'],head:[.16,.18,.06]}),
  frame(18.4,{L:watchArm,R:tapB,hands:['fist','point'],head:[.16,.2,.07]}),
  frame(18.85,{L:watchArm,R:tapA,hands:['fist','point'],head:[.16,.18,.06]}),
  // 到点下班: fists up on the clock, then the after-work sway.
  frame(20.3,{L:fistsUp,hands:['fist','fist'],head:[-.05,0,0],chest:[-.025,0,0],tail:.25}),
  frame(20.8,{L:fistsUp,hands:['fist','fist'],head:[-.04,0,.05],tail:.2}),
  frame(22,{L:swingOut,R:mirror(readyArms),hands:['palm','open'],x:-.012,head:[0,.06,.07],tail:-.18}),
  frame(23,{L:readyArms,R:mirror(swingOut),hands:['open','palm'],x:.012,head:[0,-.06,-.07],tail:.18}),
  frame(24,{L:swingOut,R:mirror(readyArms),hands:['palm','open'],x:-.012,head:[0,.06,.07],tail:-.18}),
  frame(25,{L:readyArms,R:mirror(swingOut),hands:['open','palm'],x:.012,head:[0,-.06,-.07],tail:.18}),
  frame(26,{L:thumbOut,hands:['thumb','thumb'],head:[.02,0,.04]}),frame(27.2,{L:thumbOut,hands:['thumb','thumb'],head:[.03,0,-.04]}),
  // 挥手下班: wave, a finger heart, rest.
  frame(28.2,{L:readyArms,R:mirror(waveUp),hands:['open','palm'],head:[0,0,.05]}),
  frame(28.7,{L:readyArms,R:[-1.94,-1.19,-.18],hands:['open','palm'],head:[0,0,.04]}),
  frame(29.2,{L:readyArms,R:[-1.94,-1.19,.50],hands:['open','palm'],head:[0,0,.05]}),
  frame(29.7,{L:readyArms,R:[-1.94,-1.19,-.18],hands:['open','palm'],head:[0,0,.04]}),
  frame(30.2,{L:readyArms,R:mirror(cheekHeart),hands:['open','heart'],head:[.03,0,.08]}),
  frame(30.8,{L:readyArms,R:mirror(cheekHeart),hands:['open','heart'],head:[.05,0,.06]}),frame(32),
 ],
 // V30 原创·同手同脚: the hand on the side of the lifted foot moves (dance-body-motion.js
 // STEPS taps the same foot), while the weight shift away from that foot pushes the hip
 // the other way. Then a thumb across the lips and a hand to the ear, each with its own
 // side's tap, thigh slaps, palms pushed out, a hop with both hands up, and a last 顺拐.
 'ajing-same-side':[
  frame(0),frame(1,{L:hipHand,hands:['grip','grip'],head:[.03,0,-.05]}),
  frame(2.5,{L:hipHand,hands:['grip','grip'],head:[.03,0,.05]}),frame(3.6,{L:readyArms,head:[.02,0,0]}),
  ...[[4.6,'L'],[6.6,'R'],[8.6,'L']].flatMap(([at,side])=>sameSide(at,side)),
  // The last step's raised hand goes on to the lips instead of dropping first.
  ...sameSide(10.6,'R').slice(0,2),
  // 擦嘴 · 摸耳: each hand rises a full beat ahead of its side's tap, and the other one waits
  // low in the family it goes to next (inward for the lips, outward for the ear), so no arm
  // swings over the whole range inside one beat.
  pair(12.8,'R',lipsIn,lowIn,'thumb',.05),pair(13.4,'R',lipsOut,lowIn,'thumb',.07),
  pair(14.8,'L',lipsIn,lowOut,'thumb',.05),pair(15.4,'L',lipsOut,lowOut,'thumb',.07),
  pair(16.8,'R',earHand,lowOut,'open',.06),pair(17.3,'R',earHold,lowOut,'open',.10),
  pair(18.8,'L',earHand,lowOut,'open',.06),pair(19.3,'L',earHold,lowOut,'open',.10),
  frame(20.6,{L:thighOut,hands:['palm','palm'],head:[.03,0,0]}),
  frame(21,{L:thighSlap,hands:['palm','palm'],head:[.07,0,0],chest:[.02,0,0]}),frame(21.5,{L:thighOut,hands:['palm','palm'],head:[.03,0,0]}),
  frame(22,{L:thighSlap,hands:['palm','palm'],head:[.07,0,0],chest:[.02,0,0]}),
  frame(22.8,{L:pushIn,hands:['palm','palm'],head:[.02,0,0]}),frame(23.4,{L:pushOut,hands:['palm','palm'],head:[-.03,0,0],chest:[-.02,0,0]}),
  frame(23.8,{L:pushOut,hands:['palm','palm'],head:[-.03,0,0],chest:[-.02,0,0]}),
  // The right 顺拐 rises straight on into both hands up, the left arm taking 1.6 beats.
  frame(24.6,{...sideArms('R',swingRise,swingBack),hands:['open','open'],head:[.02,.06,.06],chest:[0,0,.03],tail:-.15}),
  frame(25,{...sideArms('R',swingFwd,swingBack),hands:['open','open'],head:[.02,.06,.06],chest:[0,0,.03],tail:-.15}),
  frame(26.6,{L:armsUp,hands:['palm','palm'],head:[-.05,0,0],chest:[-.02,0,0],tail:.2}),
  frame(27.4,{L:armsUp,hands:['palm','palm'],head:[-.04,0,.05],chest:[-.02,0,0],tail:-.2}),
  // The last 顺拐 comes straight down from the raised hands: the left arm settles out on its
  // foot's tap, the right one has the whole way down.
  frame(28.4,{L:[1.65,.55,-.14],R:mirror([.60,.30,-.06]),hands:['open','open'],head:[.02,-.04,-.04]}),
  frame(29,{L:swingFwd,R:mirror(swingBack),hands:['open','open'],head:[.02,-.06,-.06],chest:[0,0,-.03],tail:.15}),
  frame(30.2,{L:swingFwd,R:mirror(swingBack),hands:['open','open'],head:[.01,-.08,-.07],chest:[0,0,-.03],tail:.15}),
  frame(31.2,{L:readyArms,head:[.02,0,0]}),frame(32),
 ],
 // V30 原创·喵喵谢谢: the cat-paw gesture trend as a thank-you dance — paws by the cheeks with
 // curious tilts, a lucky-cat beckon on each side, a paw stretched out batting (its own foot taps
 // out, dance-body-motion.js STEPS), a 喵 hop, a face wash, cat ears, a heart by each cheek, a
 // tail wag, then a curtsy and a bow.
 'ajing-cat-thanks':[
  frame(0),frame(1,{L:readyArms,head:[.03,0,.04]}),
  frame(2.4,{L:pawLow,hands:['grip','grip'],head:[.03,0,-.06],tail:.10}),frame(3.2,{L:pawLow,hands:['grip','grip'],head:[.02,0,.06],tail:-.10}),
  // 猫爪 · 歪头: paws by the cheeks, the head tilting to one side and the other on the beat.
  ...[[4.2,1],[5.2,-1],[6.2,1]].flatMap(([at,s])=>[0,.6].map(hold=>frame(at+hold,{L:pawCheek,hands:['grip','grip'],head:[0,.04*s,.15*s],tail:-.15*s}))),
  frame(7.2,{L:pawCheek,hands:['grip','grip'],head:[0,0,-.06]}),
  // 招财猫: one paw beckons twice — down on the beat, up on the and — then the other. The second
  // paw lifts while the first finishes, so no wrist drops further than one beckon in half a beat.
  frame(7.6,{L:pawCheek,R:mirror(pawUp),hands:['grip','grip'],head:[0,-.03,.08]}),
  frame(8,{L:pawCheek,R:mirror(pawDown),hands:['grip','grip'],head:[.02,-.04,.10]}),frame(8.5,{L:pawCheek,R:mirror(pawUp),hands:['grip','grip'],head:[0,-.04,.08]}),
  frame(9,{L:pawCheek,R:mirror(pawDown),hands:['grip','grip'],head:[.02,-.04,.10]}),frame(9.5,{L:pawUp,R:mirror(pawUp),hands:['grip','grip'],head:[0,0,0]}),
  frame(10,{L:pawDown,R:mirror(pawCheek),hands:['grip','grip'],head:[.02,.04,-.10]}),frame(10.5,{L:pawUp,R:mirror(pawCheek),hands:['grip','grip'],head:[0,.04,-.08]}),
  frame(11,{L:pawDown,R:mirror(pawCheek),hands:['grip','grip'],head:[.02,.04,-.10]}),frame(11.5,{L:pawUp,R:mirror(pawCheek),hands:['grip','grip'],head:[0,.04,-.08]}),
  frame(11.9,{L:pawCheek,hands:['grip','grip'],head:[0,0,0]}),
  // 伸爪 · 拍拍: a paw stretched out to its own side bats down on the beat, twice, the other paw
  // at the cheek; that side's foot taps out (dance-body-motion.js STEPS). The paws then swap over
  // a whole beat each, passing halfway on the and.
  ...[[12.5,batUp],[13,batDown],[13.5,batUp],[14,batDown,halfway(pawCheek,batUp)],[14.5,halfway(batDown,pawCheek),batUp]].map(([at,R,L=pawCheek])=>
   frame(at,{L,R:mirror(R),hands:['grip','grip'],head:[R===batDown?.02:0,-.06,R===batDown?-.08:-.06],tail:.12})),
  ...[[15,batDown],[15.5,batUp],[16,batDown]].map(([at,L])=>frame(at,{L,R:mirror(pawCheek),hands:['grip','grip'],head:[L===batDown?.02:0,.06,L===batDown?.08:.06],tail:-.12})),
  // 喵！ both paws up by the cheeks and a hop (dance-body-motion.js GROOVE).
  frame(16.9,{L:pawCheek,hands:['fist','fist'],head:[-.03,0,0],chest:[-.02,0,0],tail:.2}),
  frame(17.5,{L:pawCheek,hands:['fist','fist'],head:[-.05,0,.04],chest:[-.02,0,0],tail:-.2}),
  frame(18.1,{L:pawCheek,hands:['fist','fist'],head:[-.02,0,0],tail:.1}),
  // 洗脸: the left paw rubs its jaw and cheek in small circles, eyes closed, the right paw low.
  ...[18.6,19.1,19.6,20.1].map((at,i)=>frame(at,{L:i%2?washOut:washIn,R:mirror(pawLow),hands:['grip','grip'],head:[i%2?.05:.04,.03,i%2?-.12:-.10]})),
  // 猫耳: palms up by the temples, the head tilting under them.
  frame(20.9,{L:catEar,hands:['palm','palm'],head:[0,0,.12]}),frame(21.5,{L:catEar,hands:['palm','palm'],head:[0,0,.12]}),
  frame(21.9,{L:catEar,hands:['palm','palm'],head:[0,0,-.12]}),
  // 比心: a finger heart by one cheek under the other hand's ear, then the other way round.
  frame(22.8,{L:catEar,R:mirror(cheekHeart),hands:['palm','heart'],head:[0,-.05,.08]}),frame(23.8,{L:catEar,R:mirror(cheekHeart),hands:['palm','heart'],head:[.02,-.05,.10]}),
  frame(24.6,{L:cheekHeart,R:mirror(catEar),hands:['heart','palm'],head:[0,.05,-.08]}),frame(25.6,{L:cheekHeart,R:mirror(catEar),hands:['heart','palm'],head:[.02,.05,-.10]}),
  // 摇尾巴: paws back by the cheeks, hips and tail swinging on the beat.
  ...[26.5,27,27.5,28].map((at,i)=>{const s=i%2?-1:1;return frame(at,{L:pawCheek,hands:['grip','grip'],x:-.010*s,head:[0,.04*s,.10*s],tail:.24*s});}),
  // 谢谢: hands down to hold the skirt, a curtsy and a bow, then rest.
  frame(29.1,{L:skirtHold,hands:['grip','grip'],head:[.10,0,0],chest:[.02,0,0]}),
  frame(29.9,{L:skirtHold,hands:['grip','grip'],head:[.40,0,.02],chest:[.05,0,0]}),
  frame(30.6,{L:skirtHold,hands:['grip','grip'],head:[.36,0,-.02],chest:[.05,0,0]}),
  frame(31.3,{L:readyArms,head:[.04,0,0]}),frame(32),
 ],
};
// Section faces: a calm start, the routine's mood, highlight faces on its
// signature moments and a contented close (ids from character-catalog.js).
const FACES={
 'ajing-heart-letter':[[0,'E01'],[4,'E14'],[6,'E16'],[11,'E14'],[20,'E16'],[23,'E12'],[28,'E09']],
 'ajing-tidal-greeting':[[0,'E01'],[4,'E14'],[12,'E15'],[19,'E05'],[26,'E14'],[28,'E09']],
 'ajing-bubble-step':[[0,'E01'],[4,'E14'],[12,'E05'],[20,'E15'],[26,'E14'],[28,'E09']],
 'ajing-moon-turn':[[0,'E01'],[4,'E12'],[12,'E05'],[20,'E15'],[24,'E12'],[28,'E09']],
 'ajing-gesture-pop':[[0,'E01'],[3,'E14'],[6,'E16'],[8,'E14'],[12,'E05'],[14,'E14'],[18,'E15'],[20,'E05'],[26.2,'E09'],[28,'E14'],[30.2,'E16'],[31.2,'E09']],
 'ajing-office-off':[[0,'E01'],[1.5,'E02'],[4,'E06'],[8,'E11'],[12,'E07'],[14,'E11'],[20,'E15'],[22,'E14'],[26,'E05'],[28,'E16'],[31,'E09']],
 // Star eyes stay clear of the 5 s blink (beats 20.7-21.1 at 128 BPM): its closed-eye patch
 // over them reads as a ghosted second pair (dance review 2026-11-05).
 'ajing-same-side':[[0,'E01'],[1.5,'E05'],[4,'E14'],[12,'E05'],[16,'E14'],[22,'E15'],[24.5,'E14'],[26.5,'E15'],[28,'E05'],[31,'E09']],
 // Curious tilts (E13), a smug beckon, star eyes on the 喵 hop and heart eyes on the hearts, all
 // clear of the 5 s blink (beats 9.1-9.5, 18.8-19.1, 28.4-28.8 at 116 BPM); eyes closed to wash and to bow.
 'ajing-cat-thanks':[[0,'E01'],[1.6,'E14'],[4,'E13'],[7.4,'E05'],[12.4,'E14'],[16.6,'E15'],[18.4,'E09'],[20.4,'E14'],[22.4,'E16'],[26.1,'E14'],[28.4,'E09']],
};
export function danceFaceAt(id,beat){let face='E01';for(const [at,value]of FACES[id]??[])if(beat>=at)face=value;return face;}
// The blink patch is a closed-eye overlay; on smiling, smug or closed eyes it
// shows as a ghosted second pair, so only wide-open faces blink.
const BLINKING_FACES=new Set(['E01','E11','E12','E13','E15','E16']);
function smooth(value){const t=clamp(value);return t*t*t*(t*(t*6-15)+10);}
function sampleOriginal(pose,dance,input){
 const local=pose.time-pose.beatOffset,duration=dance.duration;
 pose.dance={id:dance.id,title:dance.title,duration,time:clamp(local,0,duration)};
 pose.hands={left:'neutral',right:'neutral'};pose.fingers={left:fingerPose('neutral'),right:fingerPose('neutral')};
 pose.motionStatus=local>=duration?'complete':local<0?'waiting':'ready';
 if(input.playing!==true||local<=0||local>=duration)return pose;
 const beat=local*dance.bpm/60,frames=ROUTINES[dance.id];let index=0;
 while(index+1<frames.length&&frames[index+1].beat<beat)index++;
 const from=frames[index],to=frames[index+1],u=smooth((beat-from.beat)/(to.beat-from.beat));
 // A cut that starts part way through rises out of the resting pose over two beats instead of jumping.
 const entry=Number.isFinite(input.fromBeat)&&input.fromBeat>0?smooth((beat-input.fromBeat)/2):1;
 for(const name of JOINTS)for(const channel of ['x','y','z','rx','ry','rz']){const rest=pose[name][channel];pose[name][channel]=rest+(sampleDanceCurve(frames,danceJointBeat(beat,name,dance.id),f=>f.joints[name][channel])-rest)*entry;}
 for(const side of ['left','right']){
  pose.hands[side]=(u<.5?from:to).hands[side];
  for(const key of FINGER_KEYS)pose.fingers[side][key]=from.fingers[side][key]+(to.fingers[side][key]-from.fingers[side][key])*u;
 }
 const envelope=smooth(beat/4)*smooth((32-beat)/4)*entry,accent=Math.sin(beat*TAU);
 pose.body.scaleY=1+.004*accent*envelope;
 // The 2D renderer uses a bounded horizontal yaw hint; compensate that hint
 // at the shoes. Raised foot offsets are positive, and the other foot supports.
 applyDanceBodyMotion(pose,{beat,id:dance.id,frames,envelope});
 pose.tail.rz+=Math.sin(beat*Math.PI/2)*.035*envelope;pose.head.rx+=accent*.012*envelope;
 // A small head tilt on each bar's downbeat, alternating sides.
 const bar=modulo(beat,4),tilt=smooth(bar/.25)*(1-smooth((bar-.45)/.9))*(Math.floor(beat/4)%2?1:-1);
 pose.head.rz+=.035*tilt*envelope;
 pose.eyes.gazeX=clamp(pose.head.ry,-.15,.15);pose.faceSmile=.12+.24*envelope;pose.cheeks.blush=.12*envelope;
 const face=danceFaceAt(dance.id,beat),blinkAge=modulo(local,5)-4.7;
 pose.eyes.blink=BLINKING_FACES.has(face)&&blinkAge>0&&blinkAge<.2?Math.sin(blinkAge/.2*Math.PI)**2:0;
 pose.mouth=vocalMouth(input.mouth);
 // V28 comic symbols follow the hands: hearts rise from heart hands, a double V sparkles.
 pose.effects.hearts=pose.hands.left==='heart'||pose.hands.right==='heart'?.8:0;
 pose.effects.sparkle=pose.hands.left==='vsign'&&pose.hands.right==='vsign'?.85:0;
 return Object.assign(pose,{beat,actionId:'dance',phase:beat<4?'prepare':beat>=28?'recover':'perform',actionProgress:local/duration,actionElapsed:local,playing:true,speaking:pose.mouth.open>0,expressionId:face,requestedExpressionId:face});
}

/**
 * Sample one frame, without timers, accumulated dt or mutable module state.
 * `time` and `beatOffset` are seconds on the media timeline; positive offset
 * delays the first beat. `energy` is accompaniment intensity (0..1), used only
 * for body motion. `mouth` must be an independently gated vocal speech frame.
 * A mixed track without vocal information must omit `mouth` and stays closed.
 * Pause returns a still neutral pose; resume/seek at the same time is exact.
 */
export function sampleDancePose(options = {}) {
  const input = options && typeof options === 'object' ? options : {};
  const time = clamp(input.time, 0, MAX_TIME);
  const named=getDanceById(input.style);
  // Named routines have an authored finite timeline; only legacy accompaniment
  // styles use the caller's BPM. A known dance is never swapped for generic sway.
  const bpm = named?.bpm??clamp(input.bpm, 40, 240, 90);
  const beatOffset = clamp(input.beatOffset, -MAX_TIME, MAX_TIME, 0);
  const style = typeof input.style==='string'&&input.style?input.style:'gentle';
  const pose = neutralPose(time, bpm, beatOffset, style);
  pose.body.scaleY = 1;
  pose.body.fold = 0;
  if(named?.sourceType==='original-choreography')return sampleOriginal(pose,named,input);
  if(named)return Object.assign(pose,{motionStatus:'needs-motion',requestedDance:style,motionReason:'reference-player-required'});
  if(!['gentle','lively'].includes(style))return Object.assign(pose,{motionStatus:'needs-motion',requestedDance:style});
  if (input.playing !== true) return pose;

  const beat = (time - beatOffset) * bpm / 60;
  // Reduce phases before trig, including long tracks and negative offsets.
  const pulse = TAU * modulo(beat, 1);
  const bar = TAU * modulo(beat, 4) / 4;
  const sway = Math.sin(bar), accent = Math.sin(pulse);
  const strength = (style === 'lively' ? 1 : 0.62) * (0.35 + 0.65 * clamp(input.energy));
  const leftLift = (1 + sway) / 2, rightLift = (1 - sway) / 2;

  // Waist-height transfer with independent upper-body breathing. Body pitch,
  // yaw, roll and vertical travel stay zero: lower-leg sprites must not inherit
  // a root bounce/rotation that would move soles through the floor.
  pose.body.x = sway * 0.012 * strength;
  pose.body.scaleY = 1 + accent * 0.008 * strength;
  pose.head.rz = (-sway * 0.075 + accent * 0.02) * strength;
  pose.head.rx = Math.cos(pulse) * 0.025 * strength;
  pose.head.y = accent * 0.0015 * strength;
  pose.armL.rz = (0.55 + leftLift * 1.25 + accent * 0.12) * strength;
  pose.armR.rz = -(0.55 + rightLift * 1.25 - accent * 0.12) * strength;
  pose.forearmL.rz = (0.35 + leftLift * 0.85 + Math.cos(pulse) * 0.12) * strength;
  pose.forearmR.rz = -(0.35 + rightLift * 0.85 - Math.cos(pulse) * 0.12) * strength;
  pose.wristL.rz = (-0.3 + accent * 0.22 + Math.cos(bar) * 0.18) * strength;
  pose.wristR.rz = (0.3 + accent * 0.22 - Math.cos(bar) * 0.18) * strength;

  // Small lateral step-touches. Compensation keeps the support foot fixed;
  // the moving foot slides only laterally, never below or above its rest sole.
  // Squared half-waves have zero velocity at the support-foot switch.
  pose.legL.x = -pose.body.x + Math.max(0, sway) ** 2 * 0.012 * strength;
  pose.legR.x = -pose.body.x - Math.max(0, -sway) ** 2 * 0.012 * strength;
  pose.tail.rz = (sway * 0.24 + accent * 0.06) * strength;
  pose.tail.x = sway * 0.006 * strength;

  const blinkAge = modulo(time - beatOffset, 4.9) - 4.55;
  const blink = blinkAge >= 0 && blinkAge < 0.2 ? Math.sin(Math.PI * blinkAge / 0.2) ** 2 : 0;
  const proud = style === 'lively';
  pose.eyes = { openL: (proud ? 0.64 : 0.94) * (1 - blink), openR: (proud ? 0.82 : 0.94) * (1 - blink),
    gazeX: sway * 0.06 * strength, gazeY: 0, blink };
  pose.brows.raiseL = (proud ? 0.22 : 0.07) * strength;
  pose.brows.raiseR = 0.06 * strength;
  pose.cheeks.blush = 0.14 * strength;
  pose.faceSmile = proud ? 0.55 : 0.24;
  pose.mouth = vocalMouth(input.mouth);
  return Object.assign(pose, {
    beat, expressionId: proud ? 'E05' : 'E01', requestedExpressionId: proud ? 'E05' : 'E01',
    actionId: 'dance', phase: 'perform', actionProgress: modulo(beat, 8) / 8,
    actionElapsed: time, speaking: pose.mouth.open > 0, playing: true,
  });
}

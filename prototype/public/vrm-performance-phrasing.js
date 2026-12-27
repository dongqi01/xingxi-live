import {getDanceById} from './dance-library.js';

// An optional VRM-only performance layer over the ORIGINAL routines.
// This is authored timing, not mocap, reference-video reconstruction or a new
// dance. The shared illustrated choreography and its contact targets stay put.
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const ease=v=>{const t=clamp(v);return t*t*t*(t*(t*6-15)+10);};
const pulse=(beat,[start,arrive,leave,end],delay=0)=>{
 const b=beat-delay;
 if(b<=start||b>=end)return 0;
 if(b<arrive)return ease((b-start)/(arrive-start));
 if(b<=leave)return 1;
 return 1-ease((b-leave)/(end-leave));
};
const shift=(pose,name,values)=>{
 const joint={...pose[name]};
 for(const [key,value]of Object.entries(values))joint[key]=(joint[key]??0)+value;
 pose[name]=joint;
};

/**
 * Deterministic absolute-time phrasing. Call after sampleDancePose and before
 * the VRM adapter, including when holding a paused sampled frame. No timers,
 * random phases, dt, lookAt calls or accumulated state are used here.
 *
 * enabled=false returns the EXACT input object. Enabled output never mutates
 * that input. Feet, finger shapes, mouth and source choreography IDs/times are
 * shared unchanged. All body changes vanish at the finite programme ends.
 *
 * performance.gazeX/Y are three-vrm lookAt degrees: +X to the character's
 * left (+X in a VRM1 +Z-front stage), +Y DOWN (pitch = fromAltitude-toAltitude).
 * smile is a [0,1] happy-expression intent, not an extra mouth animation.
 * The lab owns manual-control precedence and the blink/smile crossfade.
 */
export function enhanceVrmPerformancePose(pose,{enabled=true}={}){
 const dance=getDanceById(pose?.dance?.id),time=pose?.dance?.time;
 if(!enabled||!dance||!Number.isFinite(time)||time<=0||time>=dance.duration||!pose.feet?.left||!pose.feet?.right)return pose;
 const beat=time*dance.bpm/60,envelope=ease(beat/2)*ease((32-beat)/2);
 const result={...pose};
 let gazeX=0,gazeY=0,smile=.46,phase=beat<4?'prepare':beat>=28?'recover':'hold';
 // The entire clap preparation/contact/release is untouched, not merely the
 // two exact peaks. In particular, the V18 palm-Y and clothing clearance
 // solutions see byte-for-byte identical input channels at 13.2..18 beats.
 const clapProtected=dance.id==='ajing-tidal-greeting'&&beat>=13.2&&beat<=18;
 const add=(name,values)=>{if(!clapProtected)shift(result,name,values);};
 const look=(sign,window,{head=.095,chest=.032,roll=.018,arm=0}={})=>{
  // Attention leads the head by .30 beat. Chest/shoulder arrive later; the
  // gesture has a short readable plateau rather than a four-beat full stop.
  const eye=pulse(beat,window,-.30),h=pulse(beat,window),c=pulse(beat,window,.30),a=pulse(beat,window,.52);
  gazeX+=sign*8*eye;gazeY-=1.2*eye;smile+=.07*h;
  add('head',{ry:sign*head*h,rz:-sign*roll*h,rx:-.012*h});
  if(chest)add('chest',{ry:sign*chest*c,rz:sign*.018*c});
  if(arm){
   // Forward depth, not an inward silhouette shortcut. Fingers and wrists
   // are unmodified, and the VRM's tested foreground forearm path remains.
   for(const side of ['L','R'])add('arm'+side,{rx:-arm*a});
  }
  if(eye>.02&&h<.25)phase='lead';else if(h>.98&&c>.9)phase='hold';else if(h>.02||c>.02)phase='gesture';
 };
 if(dance.id==='ajing-bubble-step'){
  // Each phrase follows an existing planted-foot transfer. No independent
  // pelvis oscillation or new foot motion is introduced.
  for(const [sign,window]of [[1,[3.7,5.15,6.25,7.7]],[-1,[7.85,9.3,10.5,11.95]],
   [1,[12.1,13.4,14.45,15.85]],[-1,[16.05,17.4,18.45,20.0]]])look(sign,window,{head:.15,chest:.075,roll:.055,arm:.065});
  const open=pulse(beat,[20.4,22.35,24.0,26.3]),settle=pulse(beat,[24.8,26.1,26.55,28.4]);
  add('armL',{rz:.18*open,rx:-.045*open});add('armR',{rz:-.18*open,rx:-.045*open});
  add('chest',{rx:-.045*open});add('head',{rx:-.045*open+.060*settle});
  gazeY+=-2.0*open+1.8*settle;smile+=.10*open;
  if(open>.02)phase=open>.98?'hold':'gesture';else if(settle>.02)phase='recover';
 }else if(dance.id==='ajing-tidal-greeting'){
  look(1,[3.35,4.8,6.65,8.0],{head:.15,chest:.075,roll:.05});
  look(-1,[7.55,9.15,10.65,12.6],{head:.15,chest:.075,roll:.05});
  // The right-phrase chest has returned by 12.9, before clap protection.
  // Give the prolonged two-arm presentation two different attention beats.
  look(1,[18.45,19.85,20.7,22.0],{head:.14,chest:.070,roll:.045});
  look(-1,[21.9,23.2,24.1,25.45],{head:.14,chest:.070,roll:.045});
  const present=pulse(beat,[18.5,20.0,24.0,26.2]);
  add('chest',{rx:-.030*present});
  add('armL',{rz:.16*present,rx:-.025*present});add('armR',{rz:-.16*present,rx:-.025*present});
  smile+=.08*present;
  smile+=.10*pulse(beat,[12.9,13.5,16.6,18.35]);
  if(clapProtected){gazeX=0;gazeY=0;phase='hold';}
 }else if(dance.id==='ajing-heart-letter'){
  // Preserve hand-to-hand heart geometry; only the independently posed head
  // and eye intent acknowledge each offering, then return to the audience.
  for(const [sign,window]of [[1,[10.5,11.7,12.8,14.0]],[-1,[14.4,15.6,16.8,18.0]]])look(sign,window,{head:.038,chest:0,roll:.009});
  const thanks=pulse(beat,[24.8,26.2,26.8,28.4]);add('head',{rx:.030*thanks});gazeY+=1.5*thanks;smile+=.06*thanks;
 }else if(dance.id==='ajing-gesture-pop'){
  // V27: eyes and head follow the one-sided cheek hearts and finger guns;
  // two-handed beats stay on the viewer.
  for(const [sign,window]of [[-1,[7.0,8.2,9.0,10.0]],[1,[10.0,11.0,11.2,12.2]],[-1,[19.2,20.2,21.0,22.0]],[1,[22.0,23.0,23.2,24.2]]])look(sign,window,{head:.06,chest:.03,roll:.02});
 }else if(dance.id==='ajing-office-off'){
  // V27 准点下班: eyes drop to the tapped watch, flick aside when the boss
  // comes, and lift with the knock-off fists.
  for(const window of [[7.6,8.6,9.9,10.9],[17.0,18.0,18.8,19.8]]){look(1,window,{head:.06,chest:.02,roll:.02});gazeY+=2.2*pulse(beat,window,-.30);}
  look(-1,[11.0,12.0,12.6,13.6],{head:.05,chest:.02,roll:.015});
  const cheer=pulse(beat,[19.6,20.3,21.0,21.9]);add('head',{rx:-.025*cheer});gazeY-=1.4*cheer;smile+=.12*cheer;
 }else if(dance.id==='ajing-same-side'){
  // V30 同手同脚: a light glance to the busy hand on each tap. Taps are two beats apart at
  // 128 BPM, too close for look()'s full gaze within the attention limits, so these are
  // shorter and softer and never overlap. Then a lift on the hop and a full look at the end.
  for(const [sign,tap]of [[1,5],[-1,7],[1,9],[-1,11],[-1,13],[1,15],[-1,17],[1,19],[-1,25]]){
   const window=[tap-.9,tap-.3,tap+.3,tap+.9],eye=pulse(beat,window,-.15),h=pulse(beat,window);
   gazeX+=sign*3*eye;smile+=.04*h;add('head',{ry:sign*.03*h,rz:-sign*.012*h});
  }
  const cheer=pulse(beat,[26.0,26.9,27.4,28.4]);add('head',{rx:-.025*cheer});gazeY-=1.4*cheer;smile+=.12*cheer;
  look(1,[28.0,29.0,30.2,31.2],{head:.05,chest:.02,roll:.02});
 }else if(dance.id==='ajing-cat-thanks'){
  // V30 喵喵谢谢: a light glance to the beckoning paw, the batting paw and each cheek heart, on
  // their own sides (about two beats apart, so shorter and softer than look(), never overlapping).
  // A lift on the 喵 hop, then the eyes lower into the thank-you bow.
  for(const [sign,center]of [[-1,8.75],[1,10.75],[-1,13.25],[1,15.35],[-1,23.2],[1,25.0]]){
   const window=[center-.9,center-.3,center+.3,center+.9],eye=pulse(beat,window,-.15),h=pulse(beat,window);
   gazeX+=sign*3*eye;smile+=.04*h;add('head',{ry:sign*.035*h,rz:-sign*.012*h});
  }
  const cheer=pulse(beat,[16.7,17.4,17.9,18.6]);add('head',{rx:-.025*cheer});gazeY-=1.4*cheer;smile+=.12*cheer;
  const thanks=pulse(beat,[28.8,29.9,30.6,31.5]);add('head',{rx:.030*thanks});gazeY+=1.5*thanks;smile+=.06*thanks;
 }else if(dance.id==='ajing-moon-turn'){
  // Its authored head already turns far. A small counterturn settles toward
  // the viewer in each side-facing hold, rather than adding more rotation.
  for(const [sign,window]of [[-1,[7.5,9.0,10.4,12.1]],[1,[15.5,17.0,18.4,20.1]]])look(sign,window,{head:.045,chest:0,roll:.008});
  const reveal=pulse(beat,[21.2,23.0,24.6,26.5]);add('head',{rx:-.020*reveal});gazeY-=1.6*reveal;smile+=.06*reveal;
 }
 result.performance={gazeX:clamp(gazeX*envelope,-9,9),gazeY:clamp(gazeY*envelope,-3,3),smile:clamp(smile*envelope),phase};
 return result;
}

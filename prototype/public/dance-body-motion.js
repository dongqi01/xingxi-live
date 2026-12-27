// Original choreography: continuous, bounded curves and explicit foot support.
// No reference video, third-party rig or extracted motion is embedded here.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>{const t=clamp(x);return t*t*t*(t*(t*6-15)+10);};

// Shape-preserving Hermite interpolation. Passing keys retain velocity;
// reversals/holds stop deliberately, without overshooting joint limits.
export function sampleDanceCurve(frames,beat,read){
 if(beat<=frames[0].beat)return read(frames[0]);
 if(beat>=frames.at(-1).beat)return read(frames.at(-1));
 let i=0;while(frames[i+1].beat<beat)i++;
 const slope=k=>(read(frames[k+1])-read(frames[k]))/(frames[k+1].beat-frames[k].beat);
 const tangent=k=>{
  if(k===0||k===frames.length-1)return 0;
  const a=slope(k-1),b=slope(k);if(a*b<=0)return 0;
  const h0=frames[k].beat-frames[k-1].beat,h1=frames[k+1].beat-frames[k].beat;
  const w0=2*h1+h0,w1=h1+2*h0;return (w0+w1)/(w0/a+w1/b);
 };
 const a=frames[i],b=frames[i+1],h=b.beat-a.beat,t=(beat-a.beat)/h,t2=t*t,t3=t2*t;
 return (2*t3-3*t2+1)*read(a)+(t3-2*t2+t)*h*tangent(i)+(-2*t3+3*t2)*read(b)+(t3-t2)*h*tangent(i+1);
}

export function danceJointBeat(beat,name,id){
 const envelope=ease(beat/4)*ease((32-beat)/4);
 // Keep both clap contacts and their holds exact, including all arm layers.
 const contact=id==='ajing-tidal-greeting'?ease((beat-12.8)/.5)*ease((17.1-beat)/.5):0;
 const bubble=id==='ajing-bubble-step';
 const delay=name.startsWith('wrist')?(bubble?.20:.12):name.startsWith('forearm')?(bubble?.10:.065):name==='head'?(bubble?-.16:-.10):0;
 return clamp(beat-delay*envelope*(1-contact),0,32);
}

// Lifted steps, each preceded by a full weight transfer onto the other foot:
// step centres per foot (beats), half width, sideways reach and lift height.
const STEPS={
 'ajing-bubble-step':{L:[6,14],R:[10,18],half:1.3,reach:.035,lift:[.025,.023]},
 // V27 肥鱼手势舞: one small tap per thumbs-up.
 'ajing-gesture-pop':{L:[16.5],R:[18.5],half:.55,reach:.014,lift:[.014]},
 // V27 准点下班: one tap each way in the after-work sway, far enough apart
 // for a full weight transfer between them.
 'ajing-office-off':{L:[22],R:[25],half:.45,reach:.011,lift:[.013]},
 // V30 同手同脚: every tap is on the side whose hand moves (dance-choreography.js); the
 // weight goes to the other foot first, which pushes the hip away from the raised one.
 'ajing-same-side':{L:[5,9,15,19,29],R:[7,11,13,17,25],half:.4,reach:.030,lift:[.022]},
 // V30 喵喵谢谢: a tap out under each batting paw, on the paw's own side.
 'ajing-cat-thanks':{L:[15.25],R:[13.25],half:.45,reach:.022,lift:[.018]},
};
// Bounce on the beat (dance reference review 2026-11-05: imitated idol dances read as alive
// because they spring — 「跳ねるような動き」). The routines used to dip about 1 px and never
// leave the floor. Now the body sinks onto each groove beat — the painted legs tuck under
// the skirt by the same amount, so planted soles stay put — and on a few accent beats she
// springs off the floor and lands. Depths are in world units (≈221 px in the 1080×1920
// sing/dance window); `scale` sets the depth per section, eased over a beat at each change.
// A hop lifts both feet with the body (eased take-off and landing, so velocities stay
// continuous) and lands back into a sink; the 3D adapter's sole targets follow it.
const WORLD_PER_POSE=3.7,HOP_BEATS=.5;
const GROOVE={
 'ajing-heart-letter':{dip:.040,every:2},
 'ajing-tidal-greeting':{dip:.045,every:1},
 'ajing-bubble-step':{dip:.050,every:1,hop:.050,hops:[21,23,25,27]},
 'ajing-moon-turn':{dip:.040,every:2},
 'ajing-gesture-pop':{dip:.050,every:1,hop:.045,hops:[20.5,22.5]},
 'ajing-office-off':{dip:.050,every:1,hop:.050,hops:[20,20.6],scale:[[0,.5],[4,.4],[12,.7],[20,1],[28,.6]]},
 'ajing-same-side':{dip:.050,every:1,hop:.045,hops:[27]},
 // The bounce settles to half depth for the closing curtsy and bow.
 'ajing-cat-thanks':{dip:.045,every:1,hop:.045,hops:[17.5],scale:[[0,1],[28.6,.5]]},
};
/** Hop windows [start,end) in beats for a routine (both feet leave the floor inside them). */
export const danceHops=id=>(GROOVE[id]?.hops??[]).map(start=>[start,start+HOP_BEATS]);
export function danceBounce(id,beat){
 const groove=GROOVE[id];if(!groove)return null;
 let section=1;for(const [i,[from,value]]of (groove.scale??[]).entries())section=i===0?value:section+(value-section)*ease(beat-from+.5);
 let sink=groove.dip*section*(.5+.5*Math.cos(2*Math.PI*((beat/groove.every)%1))),lift=0;
 // A hop leaves from the bottom of a sink and lands back into one.
 for(const start of groove.hops??[]){const t=(beat-start)/HOP_BEATS;if(t>0&&t<1){lift=Math.max(lift,groove.hop*Math.sin(Math.PI*t)**2);sink*=Math.cos(Math.PI*t)**2;}}
 return {sink,lift};
}
export function applyDanceBodyMotion(pose,{beat,id,frames,envelope}){
 const read=(time,side,channel)=>sampleDanceCurve(frames,clamp(time,0,32),f=>f.joints['leg'+side][channel]);
 const steps=STEPS[id];
 const swing=(time,side)=>{
  if(!steps)return {x:read(time,side,'x'),y:Math.max(0,read(time,side,'y')),load:0};
  let x=0,y=0,load=0;
  for(const [i,center]of steps[side].entries()){
   const start=center-steps.half,end=center+steps.half;
   load=Math.max(load,ease((time-start+.6)/.6)*(1-ease((time-end)/.6)));
   if(time>start&&time<end){const arc=Math.sin(Math.PI*(time-start)/(end-start))**2;x=(side==='L'?1:-1)*steps.reach*arc;y=steps.lift[Math.min(i,steps.lift.length-1)]*arc;}
  }
  return {x,y,load};
 };
 const feet={};
 for(const [side,label]of [['L','left'],['R','right']]){
  const {x,y}=swing(beat,side),air=ease(y/.012);
  feet[label]={x,y,z:0,pitch:.16*air*Math.sin(beat*Math.PI/2),yaw:0,contact:y===0,weight:.5};
 }
 // Shift onto the supporting side BEFORE lifting the other foot. The weight
 // is not a smoothing gain for IK: each planted sole remains a fixed anchor.
 const load=clamp(swing(beat,'R').load-swing(beat,'L').load,-1,1);
 feet.left.weight=.5+.5*load;feet.right.weight=1-feet.left.weight;
 const transferred=Math.abs(load);
 pose.body.x=pose.body.x*(1-transferred)+.042*load;
 // A small knee compression, rather than lifting the entire character. The
 // gesture routine bounces on every beat; the others on every second beat.
 const bounce=danceBounce(id,beat);
 if(bounce){
  pose.body.y=(bounce.lift-bounce.sink)/WORLD_PER_POSE*envelope;
  // In the air both feet leave the floor with her, so the contact shadow fades.
  const hop=bounce.lift/WORLD_PER_POSE*envelope;
  if(hop>0)for(const label of ['left','right']){feet[label].y=Math.max(feet[label].y,hop);feet[label].contact=false;}
 }else{
  const groove=.5-.5*Math.cos(beat*Math.PI*(['ajing-gesture-pop','ajing-office-off'].includes(id)?2:1));
  pose.body.y=-.006*groove*envelope;
 }
 pose.chest={x:-.002*load,y:0,z:0,rx:.018*Math.sin(beat*Math.PI-.35)*envelope,
  ry:-.13*pose.body.ry+.020*Math.sin(beat*Math.PI/2-.45)*envelope,
  rz:(-.035*load+.016*Math.sin(beat*Math.PI-.4))*envelope};
 if(['ajing-bubble-step','ajing-gesture-pop','ajing-office-off','ajing-same-side','ajing-cat-thanks'].includes(id)){
  // Authored phrase direction arrives after the arms, instead of making the
  // torso follow the same sinusoid for every gesture. Foot targets and weight
  // transfers above remain unchanged. Endpoints vanish on the same envelope.
  const chestBeat=clamp(beat-.20*envelope,0,32);
  for(const axis of ['rx','ry','rz'])pose.chest[axis]+=sampleDanceCurve(frames,chestBeat,f=>f.chest?.[axis]??0)*envelope;
 }
 pose.secondary={hair:.030*Math.sin(beat*Math.PI/2-.7)*envelope,
  skirt:-.025*load+.018*Math.sin(beat*Math.PI-.6)*envelope};
 // Shoulder, elbow and wrist traces get depth only outside palm contacts.
 const contact=id==='ajing-tidal-greeting'?ease((beat-12.8)/.5)*ease((17.1-beat)/.5):0;
 const strength=envelope*(1-contact);
 for(const [side,sign]of [['L',1],['R',-1]]){
  pose['arm'+side].rx+=sign*.045*Math.sin(beat*Math.PI/2)*strength;
  pose['forearm'+side].ry+=sign*.035*Math.sin(beat*Math.PI/2-.24)*strength;
  pose['wrist'+side].rx+=sign*.025*Math.sin(beat*Math.PI/2-.48)*strength;
 }
 pose.feet=feet;pose.performanceKind='dance';
 // The illustrated renderer has one painted leg per side; compensate its
 // parent displacement. The 3D adapter uses feet + knee/ankle IK instead.
 const baseX=pose.body.x+Math.sin(pose.body.ry)*.008;
 for(const [side,label]of [['L','left'],['R','right']]){
  pose['leg'+side].x=feet[label].x-baseX;
  pose['leg'+side].y=feet[label].y-pose.body.y;
 }
 return pose;
}

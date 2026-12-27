import * as THREE from './vendor/three.module.js';
import {ACTION_BY_ID} from './character-catalog.js';
import {mealBite} from './meal-cycle.js';
import {MEAL_BOWL,placeGrains} from './meal-bowl.js';
// How far above the chest the rim of the 干饭 bowl sits when she is upright.
const MEAL_BOWL_RISE=.30;
import {deadSlump,coffeeServe} from './character-director.js';

const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(n)?n:0));
const smooth=n=>{const t=clamp(n);return t*t*t*(t*(t*6-15)+10);};
const angle=(from,to,w)=>from+Math.atan2(Math.sin(to-from),Math.cos(to-from))*w;
const lerp=THREE.MathUtils.lerp;
const contactActions=new Set(['eat','finger_heart','wave','goodbye','face_cover','rub_eyes','ponder','cheer','shy_sway','arms_cross','desk_rest','opening','desk_slap','calculator','read_letter','count_money','present','shrug','stretch','catch_breath','play_dead','serve_coffee']);

// V29 递咖啡: the mug's size and where it stands (bottom-centre points, world units of the
// 3.7-tall rig). Shared with the renderer, which seats the mug between the solved palms.
// Under the desk, the mug and the fetching hand are hidden behind the painted desk front.
// On the desk it stands just inside her resting left hand: the short arms cannot reach
// round the far side of a mug placed further out, so the hand rests against its handle.
// `desk` is whether a desk is on screen: at the chat desk, or the prop desk the rehearsal
// view shows during this clip; with none, the mug only exists in her hands.
export const COFFEE=Object.freeze({width:.24,height:.25,grip:.09,gap:.02});
export function coffeeSpots({group,deskTop,chest,desk}){
  const at=(x,y,z=.36)=>{const point=group.localToWorld(new THREE.Vector3(x,0,z));point.y=y;return point;};
  const under=at(.46,deskTop-.34);
  return {under,desk:desk?at(.22,deskTop+.025):under,chest:at(0,chest+.31),offer:at(0,chest+.35,.61)};
}

// Depth-aware two-bone performance for the short original chibi limbs. Goals
// travel on arcs; the wrist follows the elbow, and contact targets are measured
// on the live geometry. Everything is sampled from the director clock, so pause,
// OBS, offline review and repeated update() calls give exactly the same pose.
export function retargetChibi({parts,props,group,pose}){
  const action=ACTION_BY_ID[pose.actionId],atDesk=pose.atDesk===true;
  const singing=['singing','comedy'].includes(pose.performanceKind)&&pose.props?.microphone?.visible===true;
  const micSide=pose.props?.microphone?.hand==='left'?'L':'R';
  if(!singing&&(!action||(!contactActions.has(pose.actionId)&&!atDesk)))return;
  const {prepare,perform,recover}=action?.phases??{prepare:1.4,perform:1,recover:1},t=pose.actionElapsed||0;
  const active=contactActions.has(pose.actionId),progress=perform?clamp((t-prepare)/perform):0;
  const phaseWeight=(delay=0)=>!active?0:pose.phase==='prepare'?smooth((t-delay)/Math.max(.01,prepare-delay)):pose.phase==='recover'?1-smooth((t-prepare-perform-delay)/Math.max(.01,recover-delay)):1;
  const weight=phaseWeight(),head=parts.get('head'),torso=parts.get('torso');
  const landmark=(name,u,v)=>{
    const {mesh}=parts.get(name);mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox;
    return mesh.localToWorld(new THREE.Vector3(lerp(b.min.x,b.max.x,u),lerp(b.max.y,b.min.y,v),0));
  };
  const localWorld=(x,y,z=.36)=>group.localToWorld(new THREE.Vector3(x,y,z));
  const moveWorld=(node,target,w)=>{node.parent.updateWorldMatrix(true,false);node.position.lerp(node.parent.worldToLocal(target.clone()),w);};
  group.updateMatrixWorld(true);
  const table=props.get('desk').group;
  const deskTop=table.localToWorld(new THREE.Vector3(0,3.7*.013,0)).y;
  // Playing dead folds onto the desk for part of the clip, on the director's own curve.
  const dead=pose.actionId==='play_dead',rest=pose.actionId==='desk_rest'||dead||(pose.actionId==='opening'&&!(pose.props?.letter?.visible));
  const restWeight=pose.actionId==='opening'?weight*(1-smooth(progress/.62)):dead?weight*deadSlump(progress,pose.phase==='prepare'):weight;
  if(rest){
    const chin=landmark('head',.5,.865),target=chin.clone();target.y=deskTop+.105;
    const desired=head.joint.getWorldPosition(new THREE.Vector3()).add(target.sub(chin));
    moveWorld(head.joint,desired,restWeight);
  }

  // Discard the tall fallback actor's arm rotation curves. They were applied
  // once by the director and a second time by retargeting, producing bent wrists
  // and a sudden hinged sweep in the middle of the preparation phase.
  for(const side of ['L','R'])for(const prefix of ['upperArm','forearm','hand']){
    if(singing&&side!==micSide)continue;
    const part=parts.get(prefix+side);
    part.joint.position.copy(part.singingBasePosition??new THREE.Vector3(...part.spec.position));part.joint.rotation.set(...part.spec.rotation);part.joint.scale.set(1,1,1);
  }
  for(const side of ['L','R']){
    if(singing&&side!==micSide)continue;
    const upper=parts.get(`upperArm${side}`),sign=side==='L'?1:-1;
    upper.joint.rotation.z=sign*.045*(singing?clamp(pose.props.microphone.hold):1);
    if(rest)upper.joint.position.y-=.1*restWeight;
  }
  group.updateMatrixWorld(true);
  const palm=side=>landmark(`hand${side}`,.5,.42);
  const base=new Map(['L','R'].map(side=>[side,palm(side)]));
  function solve(side,target,roll){
    const upper=parts.get(`upperArm${side}`),lower=parts.get(`forearm${side}`),hand=parts.get(`hand${side}`),sign=side==='L'?1:-1;
    const palmLength=palm(side).distanceTo(hand.joint.getWorldPosition(new THREE.Vector3()));
    const goal=target.clone().sub(new THREE.Vector3(Math.sin(roll)*palmLength,-Math.cos(roll)*palmLength,0));
    upper.joint.parent.updateWorldMatrix(true,false);
    const q=upper.joint.parent.worldToLocal(goal).sub(upper.joint.position);
    const a=Math.abs(lower.spec.position[1]),b=Math.abs(hand.spec.position[1]);
    const distance=clamp(q.length(),Math.abs(a-b)+.004,a+b-.002),direction=q.clone().normalize();
    if(!direction.lengthSq())direction.set(0,-1,0);
    // The elbow pole has forward depth. A hand passing the shoulder in the
    // image therefore does not pass the real joint or switch IK branches. The
    // forearm naturally points towards the camera when resting on the desk.
    const pole=new THREE.Vector3(sign*.26,-.50,.12);
    pole.addScaledVector(direction,-pole.dot(direction));
    if(pole.lengthSq()<.00001)pole.set(sign,0,.3).addScaledVector(direction,-sign*direction.x-.3*direction.z);
    pole.normalize();
    const along=(a*a-b*b+distance*distance)/(2*distance),height=Math.sqrt(Math.max(0,a*a-along*along));
    const elbow=direction.clone().multiplyScalar(along).addScaledVector(pole,height);
    const forearm=direction.clone().multiplyScalar(distance).sub(elbow);
    const upperLength=Math.hypot(elbow.x,elbow.y),lowerLength=Math.hypot(forearm.x,forearm.y);
    const upperRoll=Math.atan2(elbow.x,-elbow.y),lowerRoll=Math.atan2(forearm.x,-forearm.y);
    upper.joint.rotation.z=upperRoll;
    lower.joint.position.set(0,-upperLength,elbow.z);
    lower.joint.rotation.z=Math.atan2(Math.sin(lowerRoll-upperRoll),Math.cos(lowerRoll-upperRoll));
    hand.joint.position.set(0,-lowerLength,forearm.z);
    upper.armProjection=upperLength/a;lower.armProjection=lowerLength/b;
    group.updateMatrixWorld(true);
    const e=hand.joint.parent.matrixWorld.elements,parentRoll=Math.atan2(e[1],e[0]);
    // Smooth bounded flexion instead of wrapping +/- pi into a wrist snap.
    hand.joint.rotation.z=1.04*Math.sin(roll-parentRoll);
    group.updateMatrixWorld(true);
  }

  // Sitting at the desk is a real supported pose, rather than placing the desk
  // through the sleeve and leaving two hands dangling beneath it.
  if(atDesk){
    for(const side of ['L','R']){
      const sign=side==='L'?1:-1,target=localWorld(sign*.40,0);target.y=deskTop+.035;
      solve(side,target,-sign*1.35);base.set(side,palm(side));
    }
  }
  if(singing){
    const sign=micSide==='L'?1:-1,hold=clamp(pose.props.microphone.hold),mouth=landmark('head',.5,.805);
    // A small offset below the mouth leaves the lips and both eyes readable.
    // The prop is anchored to the actual solved palm afterwards, never to a
    // free-floating face target. Its head leans toward, rather than into, lips.
    const target=mouth.clone().add(new THREE.Vector3(sign*.145,-.335,.15));
    const goal=base.get(micSide).clone().lerp(target,hold);
    goal.x+=sign*.07*Math.sin(Math.PI*hold);
    solve(micSide,goal,-sign*2.90*hold);
    group.updateMatrixWorld(true);return;
  }
  if(!active)return;

  function gesture(side,target,roll,{delay=0,arc=.10,amount=weight}={}){
    const sign=side==='L'?1:-1,u=delay?phaseWeight(delay):amount,start=base.get(side);
    const goal=start.clone().lerp(target,u),bow=Math.sin(Math.PI*u);
    goal.x+=sign*arc*bow;goal.y+=(pose.phase==='recover'?.015:.045)*bow;
    // Shoulder/elbow follow the spatial arc; the palm rotates a beat later.
    // Forward depth resolves the change of elbow plane without a flat hinge.
    const rollStart=atDesk?-sign*1.35:0;
    const wristProgress=amount===weight?phaseWeight(.065+delay):u;
    solve(side,goal,angle(rollStart,roll,wristProgress));
  }
  const eye=side=>landmark('head',side==='L'?.685:.345,.715);
  const idleOther=side=>{if(atDesk)return;const other=side==='L'?'R':'L';solve(other,base.get(other),0);};
  if(pose.actionId==='wave'||pose.actionId==='goodbye'){
    const target=eye('R'),waveTime=Math.max(0,t-prepare),wave=Math.sin(waveTime*6.3);
    target.x-=.43+wave*.024;target.y+=.07+Math.sin(waveTime*6.3+.6)*.008;
    gesture('R',target,-Math.PI+wave*.18,{arc:.13});idleOther('R');
  }
  if(pose.actionId==='face_cover')for(const side of ['L','R'])gesture(side,eye(side),side==='L'?Math.PI:-Math.PI,{delay:side==='L'?.025:0,arc:.075});
  if(pose.actionId==='rub_eyes'){
    const target=eye('R');target.x+=Math.sin(Math.max(0,t-prepare)*7)*.018;target.y+=Math.cos(Math.max(0,t-prepare)*7)*.009;
    gesture('R',target,-Math.PI,{arc:.07});idleOther('R');
  }
  if(pose.actionId==='finger_heart'){
    // Beside the right cheek, fingers up, with two small beats like a real 比心.
    const target=eye('R'),beat=Math.max(0,Math.sin(Math.max(0,t-prepare)*6));target.x-=.24;target.y-=.08-beat*.02;
    gesture('R',target,-Math.PI,{arc:.09});idleOther('R');
  }
  if(pose.actionId==='ponder'){
    const target=landmark('head',.5,.865);target.x-=.10;target.y-=.025;
    gesture('R',target,-Math.PI,{arc:.08});idleOther('R');
  }
  if(pose.actionId==='cheer')for(const side of ['L','R']){
    const target=eye(side),sign=side==='L'?1:-1;target.x+=sign*.12;target.y-=.16;
    target.y+=Math.sin(Math.max(0,t-prepare)*5.5+(side==='L'?.15:0))*.018;
    gesture(side,target,sign*Math.PI,{delay:side==='L'?.025:0,arc:.09});
  }
  if(pose.actionId==='shy_sway')for(const side of ['L','R']){
    const target=localWorld(side==='L'?.13:-.13,0);target.y=torso.joint.getWorldPosition(new THREE.Vector3()).y+.43;
    gesture(side,target,side==='L'?Math.PI:-Math.PI,{delay:side==='L'?.03:0,arc:.04});
  }
  if(pose.actionId==='arms_cross')for(const side of ['L','R']){
    const sign=side==='L'?1:-1,target=localWorld(-sign*.22,0);
    target.y=torso.joint.getWorldPosition(new THREE.Vector3()).y+.39+(side==='L'?.025:-.025);
    gesture(side,target,-sign*Math.PI/2,{delay:side==='L'?.055:0,arc:.035});
  }
  if(rest)for(const side of dead?['L']:['L','R']){
    const target=localWorld(side==='L'?.12:-.12,0);target.y=deskTop+.015;
    gesture(side,target,side==='L'?-Math.PI/2:Math.PI/2,{arc:.025,amount:restWeight});
  }
  if(pose.actionId==='catch_breath'){
    // A hand over the heart rising and falling with the panting; the other stays on the desk.
    const chest=localWorld(.02,0);chest.y=torso.joint.getWorldPosition(new THREE.Vector3()).y+.46+Math.sin(Math.max(0,t-prepare)*9)*.012*(1-smooth(progress/.8)*.65);
    gesture('R',chest,-Math.PI,{arc:.05});idleOther('R');
  }
  if(dead){
    // The right hand clutches the chest during the hit, then lies on the desk with the
    // left while she plays dead, and returns to the desk as she springs up.
    const clutch=pose.phase==='prepare'?weight:weight*(1-smooth((progress-.12)/.2));
    const chest=localWorld(.02,0);chest.y=torso.joint.getWorldPosition(new THREE.Vector3()).y+.46;
    const lying=localWorld(-.12,0);lying.y=deskTop+.015;
    const goal=base.get('R').clone().lerp(chest,clutch).lerp(lying,restWeight);
    solve('R',goal,angle(angle(atDesk?1.35:0,-Math.PI,clutch),Math.PI/2,restWeight));
  }
  if(pose.actionId==='desk_slap'){
    // Short lift, one accelerated downstroke, a small recoil, supported hold.
    const strike=smooth(progress/.28),rebound=progress>.28&&progress<.60?Math.sin((progress-.28)/.32*Math.PI)*.035:0;
    const target=localWorld(lerp(-.48,-.41,strike),0);target.y=deskTop+.035+.28*(1-strike)+rebound;
    gesture('R',target,lerp(2.15,1.43,strike),{arc:.065});idleOther('R');
  }
  if(['calculator','read_letter','count_money'].includes(pose.actionId)||(pose.actionId==='opening'&&pose.props?.letter?.visible)){
    const y=torso.joint.getWorldPosition(new THREE.Vector3()).y+.22;
    for(const side of ['L','R']){
      const target=localWorld(side==='L'?.13:-.13,0);target.y=y;
      if(pose.actionId==='calculator'&&side==='R')target.y+=.022*clamp(pose.props?.calculator?.press);
      if(pose.actionId==='count_money'&&side==='R')target.x+=.03*Math.sin(Math.max(0,t-prepare)*5);
      gesture(side,target,side==='L'?-Math.PI/2:Math.PI/2,{delay:side==='L'?.02:0,arc:.035});
    }
  }
  if(['present','shrug'].includes(pose.actionId))for(const side of pose.actionId==='present'?['L']:['L','R']){
    const sign=side==='L'?1:-1,target=localWorld(sign*.92,0);target.y=torso.joint.getWorldPosition(new THREE.Vector3()).y+.42;
    gesture(side,target,sign*1.9,{arc:.06,delay:side==='L'?.025:0});
  }
  if(pose.actionId==='eat'){
    // V30 干饭: a big steel bowl in both hands in front of the chest (meal-bowl.js). On the
    // shared timing she dives face-first into it, shovels side to side with grains flying,
    // and comes back up to chew. The bowl rises a little to meet her face.
    const bite=pose.phase==='prepare'?mealBite(0):mealBite(Math.max(0,t-prepare)),chest=torso.joint.getWorldPosition(new THREE.Vector3()).y;
    // At the desk the whole steel wall stays above the desk top, where the room's desk front would hide it.
    const dip=bite.dip*weight,rim=localWorld(.02*bite.shake,0);rim.y=Math.max(chest+MEAL_BOWL_RISE,atDesk?deskTop+MEAL_BOWL.depth+.07:-Infinity)+.02*dip+.03*bite.windup*weight;
    if(dip>0){
      const mouth=landmark('head',.5,.805),goal=head.joint.getWorldPosition(new THREE.Vector3());
      goal.y+=rim.y-.15-mouth.y;goal.x+=.05*bite.shake;moveWorld(head.joint,goal,dip);
    }
    const node=props.get('bowl')?.group,bowl=node?.getObjectByName('meal-bowl');
    if(node&&bowl){
      node.parent.updateWorldMatrix(true,false);node.position.copy(node.parent.worldToLocal(rim.clone()));
      bowl.rotation.z=.05*bite.shake*weight;bowl.scale.setScalar(Math.max(.001,weight));
      // The far rim and rice sit in front of her face until she dives into them; the
      // outer wall always covers her chin, the gripping hands go over the lip.
      const face=head.mesh.renderOrder,hands=Math.max(...['handL','handR'].map(k=>parts.get(k)?.mesh.renderOrder??face+1)),wall=hands-.25;
      const inside=dip>.3?face-.3:wall-.05;
      bowl.getObjectByName('meal-bowl-inside').traverse(item=>{if(item.isMesh)item.renderOrder=inside;});
      bowl.getObjectByName('meal-bowl-front').traverse(item=>{if(item.isMesh)item.renderOrder=wall;});
      placeGrains(bowl.children[1].children.filter(item=>/^bowl-grain/.test(item.name)),bite.burst,bite.shake);
    }
    for(const side of ['L','R']){
      const sign=side==='L'?1:-1,grip=rim.clone();grip.x+=sign*(MEAL_BOWL.rx+.01);grip.y-=MEAL_BOWL.grip;
      gesture(side,grip,sign*-Math.PI/2,{delay:side==='L'?.02:0,arc:.05});
    }
  }
  if(pose.actionId==='serve_coffee'){
    // The planned mug path: from where it is up to the chest, out towards the camera with
    // the offer, then down onto its spot on the desk over a low arc. Each hand travels from
    // its rest to its grip on the side of the mug and back; the left one fetches it alone.
    const desk=atDesk||pose.props?.desk?.visible===true,fromDesk=pose.props?.coffee?.fromDesk===true&&desk,plan=coffeeServe(t,fromDesk);
    const spots=coffeeSpots({group,deskTop,chest:torso.joint.getWorldPosition(new THREE.Vector3()).y,desk});
    const cup=(fromDesk?spots.desk:spots.under).clone().lerp(spots.chest,plan.lift).lerp(spots.offer,plan.offer).lerp(spots.desk,plan.park);
    cup.y+=.03*Math.sin(Math.PI*plan.park);
    for(const side of ['L','R']){
      const sign=side==='L'?1:-1,grip=side==='L'?plan.gripL:plan.gripR,bow=Math.sin(Math.PI*grip);
      const hold=cup.clone().add(new THREE.Vector3(sign*(COFFEE.width*plan.scale/2+COFFEE.gap),COFFEE.grip*plan.scale,0));
      const goal=base.get(side).clone().lerp(hold,grip);goal.x+=sign*.03*bow;goal.y+=.03*bow;
      // Reaching down under the desk the fist points down along the forearm, then turns
      // inwards to hold the side of the mug as it comes up, so the wrist never flicks.
      const holdRoll=-sign*(fromDesk||side==='R'?Math.PI/2:lerp(.6,Math.PI/2,plan.lift));
      solve(side,goal,angle(atDesk?-sign*1.35:0,holdRoll,grip));
    }
  }
  if(pose.actionId==='stretch')for(const side of ['L','R']){
    const sign=side==='L'?1:-1,target=eye(side);target.x+=sign*.24;target.y+=.24;
    gesture(side,target,sign*2.8,{arc:.15,delay:side==='L'?.03:0});
  }
  group.updateMatrixWorld(true);
}


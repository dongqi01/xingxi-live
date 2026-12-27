import * as THREE from './vendor/three.module.js';

// These anchors are measured from the shipped v07 GLB. +Y is along the palm;
// +X crosses the four fingers. A microphone held in a fist crosses that row.
export const MICROPHONE_GRIP = Object.freeze([0, .140, .090]);
export const MICROPHONE_HEAD = .225;

export function createSingingMicrophone() {
  const prop = new THREE.Group(); prop.name = 'Ajing_SingingMicrophone';
  prop.position.fromArray(MICROPHONE_GRIP); prop.rotation.z = -Math.PI / 2;
  prop.visible = false;
  const navy = new THREE.MeshStandardMaterial({color: 0x203746, roughness: .38, metalness: .3});
  const grille = new THREE.MeshStandardMaterial({color: 0x516875, roughness: .65, metalness: .48});
  const gold = new THREE.MeshStandardMaterial({color: 0xc7ad70, roughness: .35, metalness: .65});
  const ink = new THREE.MeshStandardMaterial({color: 0x263d49, roughness: .65});
  const led = new THREE.MeshStandardMaterial({color: 0x9bd8cf, emissive: 0x43756e, emissiveIntensity: .4});
  function mesh(geometry, material, y, name) {
    const m = new THREE.Mesh(geometry, material); m.name = name; m.position.y = y;
    m.castShadow = true; m.receiveShadow = true; prop.add(m); return m;
  }
  mesh(new THREE.CylinderGeometry(.038, .030, .33, 24), navy, 0, 'Microphone_Handle');
  mesh(new THREE.CylinderGeometry(.041, .041, .018, 24), gold, -.160, 'Microphone_EndRing');
  mesh(new THREE.CylinderGeometry(.048, .042, .032, 24), gold, .168, 'Microphone_Collar');
  const head = mesh(new THREE.SphereGeometry(.083, 24, 16), grille, MICROPHONE_HEAD, 'Microphone_Grille');
  head.scale.y = 1.05;
  // Physical grille ribs retain readable detail without textures or overlay art.
  for (const y of [-.055, -.028, 0, .028, .055]) {
    const radius = Math.sqrt(.083 ** 2 - (y / 1.05) ** 2);
    const ring = mesh(new THREE.TorusGeometry(radius, .002, 4, 32), ink, MICROPHONE_HEAD + y, 'Microphone_GrilleRing');
    ring.rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 8; i++) {
    const rib = mesh(new THREE.TorusGeometry(.083, .0016, 4, 40), ink, MICROPHONE_HEAD, 'Microphone_GrilleRib');
    rib.rotation.y = i * Math.PI / 8; rib.scale.y = 1.05;
  }
  const indicator = mesh(new THREE.SphereGeometry(.007, 10, 8), led, .108, 'Microphone_Led');
  indicator.position.z = .039;
  prop.userData.headCenter = [0, MICROPHONE_HEAD, 0];
  prop.userData.gripRadius = .038;
  return prop;
}

/** An anatomical two-segment solve; never changes bone translations or scale. */
export function poseSingingMicrophone({group, bones, prop, cue}) {
  const side = cue?.hand === 'left' ? 'L' : 'R';
  const head = bones.get('head'), upper = bones.get('upperArm' + side);
  const lower = bones.get('forearm' + side), hand = bones.get('hand' + side);
  prop.visible = cue?.visible === true && !!head && !!upper && !!lower && !!hand;
  if (!cue || !head || !upper || !lower || !hand) return;
  if (prop.parent !== hand.node) hand.node.add(prop);
  // Mirroring preserves thumb-side placement for an explicitly left-hand cue.
  const sign = side === 'L' ? 1 : -1;
  prop.rotation.z = side === 'L' ? Math.PI / 2 : -Math.PI / 2;
  const hold = THREE.MathUtils.clamp(Number(cue.hold) || 0, 0, 1);
  const u = THREE.MathUtils.clamp(hold / .15, 0, 1), grip = u*u*u*(u*(u*6-15)+10);
  prop.visible = prop.visible && grip > .001;
  prop.traverse(mesh=>{if(!mesh.isMesh)return;const transparent=grip<.999;if(mesh.material.transparent!==transparent){mesh.material.transparent=transparent;mesh.material.needsUpdate=true;}mesh.material.opacity=grip;});
  // Start from the authored hanging arm, not the sampler's 2D elbow angles.
  // Otherwise the raise envelope is accidentally applied twice in 3D.
  upper.node.quaternion.copy(upper.quaternion); lower.node.quaternion.copy(lower.quaternion);hand.node.quaternion.copy(hand.quaternion);
  group.updateMatrixWorld(true);
  const headQ = head.node.getWorldQuaternion(new THREE.Quaternion());
  const actorScale = hand.node.getWorldScale(new THREE.Vector3()).y;
  const start = upper.node.getWorldPosition(new THREE.Vector3());
  const restWrist = hand.node.getWorldPosition(new THREE.Vector3());
  const restHandQ = hand.node.getWorldQuaternion(new THREE.Quaternion());
  const targetHead = head.node.localToWorld(new THREE.Vector3(sign * .18, .035, .48));
  const microphoneAxis = new THREE.Vector3(-sign * .30, .952, -.055).normalize().applyQuaternion(headQ);
  const palmNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(headQ);
  palmNormal.addScaledVector(microphoneAxis, -palmNormal.dot(microphoneAxis)).normalize();
  const xAxis = microphoneAxis.clone().multiplyScalar(side === 'L' ? -1 : 1);
  const yAxis = new THREE.Vector3().crossVectors(palmNormal, xAxis).normalize();
  const handQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, palmNormal));
  const offset = new THREE.Vector3((side === 'L' ? -1 : 1) * MICROPHONE_HEAD, MICROPHONE_GRIP[1], MICROPHONE_GRIP[2]).multiplyScalar(actorScale).applyQuaternion(handQ);
  const goal = restWrist.clone().lerp(targetHead.sub(offset), hold);
  // The wrist travels slightly outward and forward while it turns. It does
  // not drag the capsule through the belly halfway through the lift.
  const arc = Math.sin(Math.PI * hold) * .20 * actorScale;
  goal.add(new THREE.Vector3(sign * arc, 0, arc).applyQuaternion(headQ));
  const a = bones.get('forearm' + side).position.length() * upper.node.getWorldScale(new THREE.Vector3()).y;
  const b = bones.get('hand' + side).position.length() * lower.node.getWorldScale(new THREE.Vector3()).y;
  const delta = goal.clone().sub(start), direction = delta.clone().normalize();
  const distance = THREE.MathUtils.clamp(delta.length(), Math.abs(a - b) + .0001, a + b - .0001);
  // Elbow points down and a little outward; it never flips across the shoulder.
  const pole = new THREE.Vector3(sign * .5, -.85, -.06).applyQuaternion(headQ);
  pole.addScaledVector(direction, -pole.dot(direction)).normalize();
  const along = (a * a - b * b + distance * distance) / (2 * distance);
  const elbow = start.clone().addScaledVector(direction, along).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
  const reached = start.clone().addScaledVector(direction, distance);
  function orient(bone, toward) {
    const world = new THREE.Quaternion().setFromUnitVectors(bone.axisWorld, toward.normalize()).multiply(bone.world);
    bone.node.quaternion.copy(bone.node.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    group.updateMatrixWorld(true);
  }
  orient(upper, elbow.clone().sub(start));
  orient(lower, reached.sub(lower.node.getWorldPosition(new THREE.Vector3())));
  // The last part of lowering relaxes wrist twist and finger curl as the prop
  // fades. This makes release=1 exactly the authored rest pose, not a 180° snap.
  upper.node.quaternion.slerp(upper.quaternion, 1-grip);lower.node.quaternion.slerp(lower.quaternion, 1-grip);
  group.updateMatrixWorld(true);
  // Rest and grip are almost a half-turn apart. A shortest-path slerp can
  // suddenly choose the opposite arc as the head moves across 180 degrees.
  // Keep the authored pronation direction (negative local X) instead of using
  // quaternion.w to choose a hemisphere; this remains absolute-time seekable.
  const turn = restHandQ.clone().invert().multiply(handQ);
  if(turn.x>0)turn.set(-turn.x,-turn.y,-turn.z,-turn.w);
  const turnAxis = new THREE.Vector3(turn.x,turn.y,turn.z), turnLength=turnAxis.length();
  const desiredHandQ = restHandQ.clone();
  if(turnLength>1e-8)desiredHandQ.multiply(new THREE.Quaternion().setFromAxisAngle(turnAxis.multiplyScalar(1/turnLength),hold*2*Math.atan2(turnLength,turn.w)));
  hand.node.quaternion.copy(hand.node.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(desiredHandQ));
  // The shipped phalanges use a single curl joint. The grip is deliberately
  // rounded and staggered; local +X curl brings the fingers around the barrel.
  for (let i = 0; i < 4; i++) {
    const finger = bones.get('finger' + side + i); if (!finger) continue;
    finger.node.quaternion.copy(finger.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(grip*(1.12 + .035 * (side === 'R' ? i : 3 - i)), 0, 0)));
  }
  const thumb = bones.get('thumb' + side);
  if (thumb) thumb.node.quaternion.copy(thumb.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(grip*.68, 0, grip*(side === 'R' ? -.10 : .10))));
  group.updateMatrixWorld(true);
  keepFreeHandInFront(group,bones,side==='R'?'L':'R',hold);
}

// The shared 2D gesture can cross the painted torso because it has a foreground
// hand layer. In a volume model that same path would bury the palm in the coat.
// Preserve its phrasing/XY target but softly resolve that depth overlap in 3D.
function keepFreeHandInFront(group,bones,side,hold){
  const chest=bones.get('singingChest')||bones.get('torso'),upper=bones.get('upperArm'+side),lower=bones.get('forearm'+side),hand=bones.get('hand'+side);
  if(!chest||!upper||!lower||!hand||hold<.001)return;
  const smooth=value=>{const u=THREE.MathUtils.clamp(value,0,1);return u*u*(3-2*u);};
  const palm=chest.node.worldToLocal(hand.node.localToWorld(new THREE.Vector3(0,.115,0)));
  const region=(1-smooth((Math.abs(palm.x)-.42)/.20))*smooth((palm.y+.40)/.13)*(1-smooth((palm.y-.55)/.20));
  const push=Math.max(0,.56-palm.z)*region*hold;if(push<1e-6)return;
  const amount=smooth(push/.08),chestQ=chest.node.getWorldQuaternion(new THREE.Quaternion()),handQ=hand.node.getWorldQuaternion(new THREE.Quaternion());
  const scale=chest.node.getWorldScale(new THREE.Vector3()).y,start=upper.node.getWorldPosition(new THREE.Vector3());
  const goal=hand.node.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0,0,push*scale).applyQuaternion(chestQ));
  const a=lower.position.length()*upper.node.getWorldScale(new THREE.Vector3()).y,b=hand.position.length()*lower.node.getWorldScale(new THREE.Vector3()).y;
  const delta=goal.clone().sub(start),direction=delta.clone().normalize(),d=THREE.MathUtils.clamp(delta.length(),Math.abs(a-b)+.0001,a+b-.0001);
  const pole=new THREE.Vector3(side==='L'?.5:-.5,-.8,.12).applyQuaternion(chestQ);pole.addScaledVector(direction,-pole.dot(direction)).normalize();
  const along=(a*a-b*b+d*d)/(2*d),elbow=start.clone().addScaledVector(direction,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
  function orient(rest,toward){const q=new THREE.Quaternion().setFromUnitVectors(rest.axisWorld,toward.normalize()).multiply(rest.world);q.premultiply(rest.node.parent.getWorldQuaternion(new THREE.Quaternion()).invert());rest.node.quaternion.slerp(q,amount);group.updateMatrixWorld(true);}
  orient(upper,elbow.clone().sub(start));orient(lower,start.clone().addScaledVector(direction,d).sub(lower.node.getWorldPosition(new THREE.Vector3())));
  hand.node.quaternion.copy(hand.node.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(handQ));group.updateMatrixWorld(true);
}

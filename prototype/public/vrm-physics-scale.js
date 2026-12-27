// three-vrm 3.5.5 integrates stiffness/gravity directly as world-space length
// increments and tests collider.radius / joint.hitRadius against world lengths.
// Offset/tail are already transformed by colliderMatrix; drag and gravityDir
// are dimensionless. Scale only the former four scalar length quantities.
export function createVrmPhysicsScale(vrm){
 const manager=vrm?.springBoneManager,joints=[...(manager?.joints||[])].map(j=>({joint:j,drag:j.settings.dragForce,base:Object.fromEntries(['hitRadius','stiffness','gravityPower'].map(k=>[k,j.settings[k]]))})),colliders=(manager?.colliders||[]).filter(c=>Number.isFinite(c.shape?.radius)).map(c=>({shape:c.shape,radius:c.shape.radius}));let previous=null,disposed=false,lastSteps=1;
 function restore(){for(const {joint,base,drag}of joints){for(const[k,v]of Object.entries(base))joint.settings[k]=v;joint.settings.dragForce=drag;}for(const c of colliders)c.shape.radius=c.radius;}
 return {
  sync(scale){if(disposed)return false;if(!Number.isFinite(scale)||scale<=0)throw new RangeError('VRM physics requires a positive uniform display scale');if(previous!==null&&Math.abs(previous-scale)<1e-10*Math.max(1,scale))return false;
   for(const {joint,base}of joints)for(const[k,v]of Object.entries(base))joint.settings[k]=v*scale;for(const c of colliders)c.shape.radius=c.radius*scale;previous=scale;manager?.reset();return true;
  },
  // three-vrm takes dragForce per step, so the same setting damps twice as hard at 120 fps as at 60
  // and a skirt tuned on one machine goes limp or wild on another. The VRM value means "per 1/60 s".
  step(dt){if(disposed||!(dt>0))return;const steps=dt*60;if(Math.abs(steps-lastSteps)<.01)return;lastSteps=steps;for(const {joint,drag}of joints)joint.settings.dragForce=1-Math.pow(1-drag,steps);},
  getState(){return {scale:previous,joints:joints.length,colliders:colliders.length,scaledFields:['collider.radius','joint.hitRadius','joint.stiffness','joint.gravityPower'],unscaledFields:['offset','tail','gravityDir','dragForce']};},
  dispose(){if(disposed)return;restore();disposed=true;},
 };
}

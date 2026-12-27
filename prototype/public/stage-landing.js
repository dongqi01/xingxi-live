// Stage 3.4 落位 (room plan): back from a show the room stands empty a moment, then she pops up from behind her
// desk and settles with a little bounce, like a worker dropping back into their seat, instead of a hard cut from
// the show stage to the desk. broadcast-stage.js lowers only her body (the desk is fixed to the actor's root), so
// the counter hides her while the room is empty. depth is in avatar heights: -0.58 hides even the hair on top.
export const LANDING=Object.freeze({emptyMs:400,riseMs:700,depth:-.58,overshoot:1.6});

/** The body's lift ms after the return to chat: depth while the room is empty, then an ease-out-back to 0. */
export function landingLift(ms,{emptyMs,riseMs,depth,overshoot}=LANDING){
  if(!(ms>=0))return 0;
  if(ms<emptyMs)return depth;
  const k=(ms-emptyMs)/riseMs;if(k>=1)return 0;
  const e=1+(overshoot+1)*(k-1)**3+overshoot*(k-1)**2;
  return depth*(1-e);
}

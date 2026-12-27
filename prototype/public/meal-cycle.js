// One mouthful of 干饭 (V30, operator reference 2026-11-05): she holds a big stainless
// steel bowl in both hands, no chopsticks, and dives face-first into it — a quick wind-up,
// head down into the bowl, a few greedy side-to-side shovels with rice flying, then up
// again chewing with puffed cheeks and happy closed eyes, and back down. Shared by the
// director (face, mouth, head) and the chibi retarget (arms, bowl, head dive), so the bowl
// meets the face exactly when the head goes down. Pure function of the perform time.
export const MEAL_BITE_SECONDS=2.2;
const smooth=x=>{const t=Math.min(1,Math.max(0,x));return t*t*(3-2*t);};

export function mealBite(seconds){
  const time=Number.isFinite(seconds)&&seconds>0?seconds:0,u=(time%MEAL_BITE_SECONDS)/MEAL_BITE_SECONDS;
  // 0 upright, 1 face in the bowl. A fast dive, a short hold, a slower rise.
  const dip=u<.12?0:u<.22?smooth((u-.12)/.10):u<.54?1:u<.68?1-smooth((u-.54)/.14):0;
  // Wind-up: the head pulls back and up for a beat before the dive.
  const windup=u<.12?Math.sin(u/.12*Math.PI):0;
  // Buried: three greedy side-to-side shovels.
  const shake=u>=.22&&u<.54?Math.sin((u-.22)/.32*Math.PI*3):0;
  // Grains fly out of the bowl while she shovels (0..1 through the burst).
  const burst=u>=.24&&u<.62?(u-.24)/.38:0;
  // Mouth: wide open for the dive and while shovelling; chews after coming up.
  const open=u<.06?0:u<.14?smooth((u-.06)/.08):u<.54?1:u<.62?1-smooth((u-.54)/.08):0;
  const chew=u>=.66?Math.abs(Math.sin((u-.66)/.34*Math.PI*3)):0;
  // Eager wide eyes on the wind-up; squeezed shut in the bowl; happy closed while chewing.
  const eager=windup;
  const squeeze=dip;
  const bliss=u<.62?0:u<.68?smooth((u-.62)/.06):u<.95?1:1-smooth((u-.95)/.05);
  // The bowl comes up a little to meet her.
  const lift=dip;
  return {u,dip,windup,shake,burst,open,chew,eager,squeeze,bliss,lift};
}

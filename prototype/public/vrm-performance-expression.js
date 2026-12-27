// Authored facial timing for original rehearsals. Uses song/dance time only:
// pauses and seeks must reproduce the same face without wall-clock randomness.
const clamp=(v,min,max,fallback=0)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
const ease=v=>{const t=clamp(v,0,1);return clamp(t*t*t*(t*(t*6-15)+10),0,1);};
const blinkAt=(time,start)=>{
 const t=time-start;
 if(t<0||t>=.23)return 0;
 if(t<.075)return ease(t/.075);
 if(t<.095)return 1;
 return 1-ease((t-.095)/.135);
};
export function sampleVrmPerformanceExpression({time=0,duration=16,active=false,enabled=true,expression='neutral',strength=1,blink=0,gazeX=0,gazeY=0,performance=null}={}){
 const base={expression,strength:clamp(strength,0,1,1),blink:clamp(blink,0,1),gazeX:clamp(gazeX,-35,35),gazeY:clamp(gazeY,-25,25)};
 if(!active||!enabled||!Number.isFinite(duration)||duration<=0)return base;
 // Explicit eye diagnostics must not receive a second blink or look driver.
 if(/^(?:blink(?:Left|Right)?|look(?:Up|Down|Left|Right))$/.test(expression))return base;
 const t=clamp(time,0,duration),beat=t/duration*32;
 const envelope=ease(t/.45)*ease((duration-t)/.65);
 const automaticBlink=Math.max(...[6.4,14.8,23.2,29.1].map(b=>blinkAt(t,b*duration/32)));
 // Small authored attention changes; the model's lookAt mapping still decides
 // actual eye rotation. Manual nonzero gaze always takes precedence.
 // Optional authored phrase intent shares the same absolute body timeline.
 // These are degrees, not normalized eye weights. Partial/invalid cues fall
 // back independently and never override explicit diagnostic expressions.
 const attentionX=(Number.isFinite(performance?.gazeX)?clamp(performance.gazeX,-9,9):7*Math.sin(beat*Math.PI/8)*Math.sin(beat*Math.PI/32))*envelope;
 const attentionY=(Number.isFinite(performance?.gazeY)?clamp(performance.gazeY,-3,3):2.5*Math.sin(beat*Math.PI/12))*envelope;
 const finalBlink=Math.max(base.blink,automaticBlink*envelope);
 // Smile and blink both deform eyelids in some VRMs. Crossfade their weights
 // rather than adding two full closures and inverting the eyelid geometry.
 const smile=Number.isFinite(performance?.smile)?clamp(performance.smile,0,.72):.42+.13*Math.sin(beat*Math.PI/8)**2;
 const happyStrength=base.strength*smile*envelope*(1-finalBlink);
 return {...base,strength:expression==='happy'?happyStrength:base.strength,
  blink:finalBlink,
  gazeX:base.gazeX!==0?base.gazeX:attentionX,gazeY:base.gazeY!==0?base.gazeY:attentionY};
}
export function sampleVrmFaceRelease(face,elapsed,duration=.64){
 const remain=1-ease(clamp(elapsed,0,duration)/duration);
 return {...face,strength:clamp(face.strength,0,1)*remain,blink:clamp(face.blink,0,1)*remain,
  gazeX:clamp(face.gazeX,-35,35)*remain,gazeY:clamp(face.gazeY,-25,25)*remain};
}
export const VRM_EXPRESSION_LABELS=Object.freeze({neutral:'平静',happy:'开心',angry:'生气',sad:'难过',relaxed:'放松',surprised:'惊讶',blink:'闭眼',blinkLeft:'左眼眨眼',blinkRight:'右眼眨眼',aa:'啊 · A',ih:'咿 · I',ou:'呜 · U',ee:'诶 · E',oh:'哦 · O',lookUp:'向上看',lookDown:'向下看',lookLeft:'向左看',lookRight:'向右看'});

// Convert measured, smoothed vocal energy to an envelope-driven singing mouth.
// No phonemes, lyrics, random flapping or extra presentation clock are invented.
const clamp=value=>Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;
const smooth=value=>{const t=clamp(value);return t*t*t*(t*(t*6-15)+10);};
const closed=()=>({open:0,openness:0,round:0,smile:0,closure:1,energy:0,emphasis:0,shape:'closed'});

export function sampleSingingVocalMouth(vocalEnergy,playing=true){
 if(!playing)return closed();
 const energy=clamp(vocalEnergy),rawOpen=Math.pow(energy,.72)*.92;
 // Keep small audible consonants; soften only the last tail at the noise floor.
 // Compression mainly limits large excursions on the small character's face.
 // This stateless curve adds no delay and must run only once, at the transport.
 const gate=smooth((energy-.006)/.018),open=rawOpen/(1+.35*rawOpen)*gate;
 if(open<.004)return closed();
 return {open,openness:open,round:0,smile:.12,closure:0,energy,emphasis:energy,shape:'open'};
}

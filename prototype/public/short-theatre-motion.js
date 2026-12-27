// Original, deterministic short-theatre blocking in the owned Ajing source rig
// coordinates (Y up, Z forward; 3.7 units ~= character height). This is NOT a
// general live-avatar pose adapter or motion capture. Blender solves the actual
// joints and checks the contact positions before this can become a show asset.
const clamp=(v,a,b)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):a;
const ease=v=>{const t=clamp(v,0,1);return t*t*t*(t*(t*6-15)+10);};
const mix=(a,b,t)=>Array.isArray(a)?a.map((v,i)=>mix(v,b[i],t)):a+(b-a)*t;
function track(time,keys){
 if(time<=keys[0][0])return structuredClone(keys[0][1]);
 for(let i=1;i<keys.length;i++)if(time<=keys[i][0])return mix(keys[i-1][1],keys[i][1],ease((time-keys[i-1][0])/(keys[i][0]-keys[i-1][0])));
 return structuredClone(keys.at(-1)[1]);
}
const PI=Math.PI;
export const SHORT_THEATRE={id:'ajing-one-palm-clock-in',title:'一掌开工',duration:14,fps:24,
 source:'original-authored-3d',status:'prototype-awaiting-visual-review',units:'source-rig-Y-up',
 events:[{id:'right-foot-down',time:1.25},{id:'left-foot-down',time:1.80},
 {id:'focused-eyes',time:3.45},{id:'palm-contact',time:4.55},{id:'impact-blink',time:4.56},
 {id:'stamp-ink',time:4.65},{id:'paper-reveal',time:5.90},
 {id:'notice-eyes-open',time:7.30},{id:'look-at-audience',time:8.80},{id:'deadpan-side-glance',time:9.80},
 {id:'recover',time:12.40},{id:'end',time:14}]};
const phaseAt=t=>t<.7?'establish':t<1.8?'take-stance':t<3.45?'prepare':t<4.3?'anticipation':t<4.55?'strike':t<5.55?'contact-hold':t<7?'reveal':t<8.8?'notice':t<10.3?'look-at-audience':t<12.4?'reaction':'recover';
function foot(t,side){
 const s=side==='left'?1:-1,begin=side==='left'?1.3:.75,end=side==='left'?1.8:1.25;
 const back=side==='left'?13.2:12.5,backEnd=back+.5;
 const forward=ease((t-begin)/(end-begin)),returning=ease((t-back)/(backEnd-back));
 const arc=u=>u<=0||u>=1?0:Math.sin(PI*u);
 const lift=.035*(arc(forward)+arc(returning));
 return {position:[s*(.25+.075*(forward-returning)),.025+lift,.07],rotation:[0,s*.08*(forward-returning),0],contact:lift<1e-8};
}
export function sampleShortTheatrePose(input=0){
 const t=clamp(typeof input==='number'?input:input.time,0,SHORT_THEATRE.duration);
 const press=track(t,[[0,0],[4.55,0],[4.64,1],[4.84,.82],[5.55,.82],[5.95,0],[14,0]]);
 const top=1.35-.055*press;
 const contact=t>=4.55&&t<=5.55;
 const rightPosition=track(t,[[0,[-.59,.825,.442]],[.7,[-.59,.825,.442]],
  [1.8,[-.72,1.32,.48]],[3.45,[-.98,2.03,.34]],[4.3,[-.98,2.03,.34]],
  [4.55,[-.80,1.35,.62]],[5.55,[-.80,top,.62]],[6.15,[-.90,1.72,.15]],
  [7.35,[-.90,1.72,.15]],[8.1,[-.69,1.15,.50]],[10.3,[-.69,1.15,.50]],[11.25,[-.83,1.22,.48]],
  [12.4,[-.83,1.22,.48]],[14,[-.59,.825,.442]]]);
 if(contact)rightPosition[1]=top;
 const rightRotation=track(t,[[0,[0,0,0]],[.7,[0,0,0]],[1.8,[0,0,1.4]],
  [3.45,[0,0,PI]],[4.3,[0,0,PI]],[4.55,[PI/2,0,PI]],[5.55,[PI/2,0,PI]],
  [6.4,[0,0,.35]],[10.3,[0,0,.35]],[11.25,[0,.15,-.95]],[12.4,[0,.15,-.95]],[14,[0,0,0]]]);
 const leftPosition=track(t,[[0,[.59,.825,.442]],[.7,[.59,.825,.442]],
  [1.8,[.43,1.30,.66]],[3.45,[.44,1.36,.63]],[4.3,[.44,1.36,.63]],
  [4.65,[.50,1.18,.62]],[5.55,[.50,1.18,.62]],[7.3,[.59,.95,.45]],
  [10.3,[.59,.95,.45]],[11.25,[.81,1.25,.48]],[12.4,[.81,1.25,.48]],[14,[.59,.825,.442]]]);
 const leftRotation=track(t,[[0,[0,0,0]],[.7,[0,0,0]],[1.8,[.15,.1,-1.1]],
  [4.3,[.15,.1,-1.1]],[4.65,[0,.1,-.6]],[7.3,[0,0,0]],
  [10.3,[0,0,0]],[11.25,[0,-.15,.95]],[12.4,[0,-.15,.95]],[14,[0,0,0]]]);
 const bodyPosition=track(t,[[0,[0,0,0]],[.7,[0,0,0]],[1.25,[.015,-.025,0]],
  [1.8,[0,-.045,0]],[3.45,[.02,-.095,-.015]],[4.3,[.02,-.095,-.015]],
  [4.60,[-.035,-.12,.045]],[4.84,[-.03,-.105,.035]],[5.55,[-.03,-.105,.035]],
  [7.3,[0,-.055,.015]],[8.8,[0,-.045,0]],[11.25,[0,-.03,0]],[12.4,[0,-.03,0]],[14,[0,0,0]]]);
 const bodyRotation=track(t,[[0,[0,0,0]],[1.8,[.015,.02,0]],[3.45,[-.025,-.07,.035]],
  [4.3,[-.025,-.07,.035]],[4.6,[.12,.065,-.045]],[5.55,[.09,.045,-.035]],
  [7.3,[.035,0,0]],[10.3,[0,0,0]],[11.25,[0,0,-.025]],[14,[0,0,0]]]);
 const headRotation=track(t,[[0,[.045,-.05,0]],[1.8,[.09,-.08,-.035]],
  [3.45,[-.045,-.08,-.04]],[4.3,[-.045,-.08,-.04]],[4.65,[.13,.04,.03]],
  [5.55,[.13,.04,.03]],[7.3,[.18,-.10,-.025]],[8.8,[.18,-.10,-.025]],
  [9.8,[-.025,.015,.065]],[10.3,[-.025,.015,.065]],[11.25,[-.015,0,.09]],
  [12.4,[-.015,0,.09]],[14,[0,0,0]]]);
 const pulse=(at,width)=>Math.abs(t-at)<width?Math.cos((t-at)/width*PI/2)**2:0;
 const impactBlink=1-ease((Math.abs(t-4.56)-.05)/.18);
 const blink=Math.max(.95*pulse(1.95,.18),impactBlink,.92*pulse(8.25,.16),.95*pulse(10.1,.14),.95*pulse(12.0,.15));
 const focus=track(t,[[0,0],[1.8,.25],[3.45,1],[4.7,.35],[6,0],[14,0]]);
 const surprised=track(t,[[0,0],[6.6,0],[7.3,.55],[8.8,.55],[9.8,.12],[11.25,0],[14,0]]);
 const deadpan=track(t,[[0,0],[8.8,0],[9.8,.85],[10.5,.85],[12.4,.30],[14,0]]);
 const settle=t>4.55&&t<6?Math.sin((t-4.55)*13)*Math.exp(-(t-4.55)*3.8):0;
 const paperSlide=.28*ease((t-5.9)/.75);
 return {time:t,phase:phaseAt(t),duration:14,body:{position:bodyPosition,rotation:bodyRotation},
  chest:{rotation:[.015*Math.sin(t*2.1)*ease(t/.7)*(1-ease((t-12.4)/1.6)),bodyRotation[1]*-.45,bodyRotation[2]*-.4]},
  head:{rotation:headRotation},palms:{right:{position:rightPosition,rotation:rightRotation,curl:.03,contact},left:{position:leftPosition,rotation:leftRotation,curl:.16,contact:false}},
  feet:{left:foot(t,'left'),right:foot(t,'right')},
  secondary:{hair:.035*settle,tail:.08*settle+track(t,[[0,0],[3.45,-.05],[4.3,-.05],[4.7,.09],[6.2,0],[11.25,.06],[14,0]])},
  face:{blink,focus,surprised,deadpan,smile:track(t,[[0,.05],[3,.02],[7,0],[11.25,.13],[14,.08]]),
   gaze:track(t,[[0,[-.25,-.15]],[1.8,[-.65,-.3]],[4.3,[-.65,-.3]],[4.7,[-.4,-.4]],
   [6.6,[-.75,-.35]],[8.8,[-.75,-.35]],[9.8,[.45,.08]],[10.5,[.45,.08]],[11.3,[.1,0]],[12.4,[.1,0]],[14,[.25,.05]]])},
  props:{stamp:{press,top},paper:{slide:paperSlide,printed:t>=4.65}},
  camera:{shot:t>=6.2&&t<7.3?'insert':t>=8.8&&t<12.4?'reaction':'wide'}};
}

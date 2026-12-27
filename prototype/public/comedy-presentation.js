import {sampleSingingPose} from './singing-performance.js';

// One modest accent per authored cue. The hand carrying the microphone stays
// supported; the free hand and head carry the difference between deliveries.
const deliveryAccents={
 nod:{arm:.12,forearm:.18,wrist:.05,nod:.045},
 shrug:{arm:.28,forearm:.56,wrist:.14,lift:.004},
 think:{arm:-.12,forearm:-.48,wrist:-.10,tilt:-.025},
 cheer:{arm:.38,forearm:.70,wrist:.12,nod:-.025},
 wave:{arm:.32,forearm:.65,wrist:.12,wave:.12},
};

// Stand-up uses a planted stance and phrase accents, not a musical beat loop.
export function sampleComedyPose(state={},source={},time=0){
 const t=Number.isFinite(time)?Math.max(0,time):0;
 const p=sampleSingingPose({time:2,playing:false});
 const active=state.phase==='preparing'||['preparing','performing','holding'].includes(state.status)||state.phase==='closing';
 if(!active)return source;
 p.actionId='comedy';p.performanceKind='comedy';p.playing=true;p.actionPaused=false;p.time=t;
 const spoken=state.status==='performing'||state.phase==='closing';
 p.mouth=spoken&&source.mouth?{...source.mouth}:{open:0,openness:0,energy:0,closure:1,shape:'closed'};
 p.speaking=spoken&&source.speaking===true;
 for(const field of ['expressionId','requestedExpressionId','eyes','brows','cheeks','effects','faceSmile'])if(source[field]!==undefined)p[field]=structuredClone(source[field]);
 const elapsed=Math.max(0,t-(state.beatStartedAtSeconds||0));
 const cue=deliveryAccents[state.beat?.gesture]||deliveryAccents.nod;
 // Squared-sine easing reaches zero velocity at both ends, so a new sentence
 // does not jerk the wrist and an audio hold never restarts the gesture.
 const accent=state.beat&&state.phase!=='preparing'?Math.sin(Math.min(Math.PI,elapsed*Math.PI/1.6))**2:0;
 p.body.x=.009*Math.sin(t*.62);p.body.y=-.004;p.body.rx=.01;p.body.ry=.025*Math.sin(t*.4);p.body.rz=-p.body.x*.7;
 p.chest={x:0,y:.0015*Math.sin(t*1.8)+(cue.lift||0)*accent,z:0,rx:.015,ry:0,rz:-p.body.rz*.4};
 p.head.rx=spoken?.018*Math.sin(t*2):-.015;p.head.ry=.04*Math.sin(t*.55);p.head.rz=state.beat?.emotion==='thinking'?-.045:.015*Math.sin(t*.6);
 p.head.rx+=(cue.nod||0)*accent;p.head.rz+=(cue.tilt||0)*accent;
 p.armL.rz=.08+cue.arm*accent;p.forearmL.rz=-.25+cue.forearm*accent;p.wristL.rz=.06+(cue.wrist+(cue.wave||0)*Math.sin(elapsed*10))*accent;
 p.armR.rz=.15;p.forearmR.rz=2.03;p.wristR.rz=.22;
 p.feet={left:{x:0,y:0,z:0,pitch:0,contact:true},right:{x:0,y:0,z:0,pitch:0,contact:true}};
 p.tail.rz=.055*Math.sin(t*.8-.7);p.secondary={hair:.02*Math.sin(t*.55),skirt:.012*Math.sin(t*.62)};
 p.props.microphone={visible:true,hand:'right',hold:1};
 return p;
}

// Authored, beat-driven full-body singing, not motion capture. Absolute-time
// sampling keeps the planted feet, paused song, OBS and offline review aligned.
// V27: the song's stage map (intro/verse/chorus/climax/interlude/outro and held
// notes, see lib/song-performance.mjs) and a singing style choose the face and
// the free hand per bar, and the song ends with a bow. Without a map the same
// choices follow a fixed phrase grid, so every input still gives one pose.
import {deriveSingingStyle,sectionAt,holdAt} from './singing-style.js';

const TAU=Math.PI*2;
const joints=['body','head','armL','armR','forearmL','forearmR','wristL','wristR','legL','legR','tail'];
const clamp=(v,a=0,b=1)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):a;
const smooth=v=>{const t=clamp(v);return t*t*t*(t*(t*6-15)+10);};
const mix=(a,b,w)=>a+(b-a)*w;
const transform=()=>({x:0,y:0,z:0,rx:0,ry:0,rz:0});
const closed=()=>({open:0,openness:0,round:0,smile:0,closure:1,energy:0,emphasis:0,shape:'closed'});
const fingers=(curl=0)=>({index:curl,middle:curl,ring:curl,pinky:curl,thumb:curl*.6,thumbSpread:0});
function mouthFrame(input,playing){
 if(!playing||!input||input.shape==='closed')return closed();
 const open=clamp(input.open??input.openness),energy=clamp(input.energy),closure=clamp(input.closure);
 if(!open||!energy||closure>=1)return closed();
 // Preserve the already-shaped transport mouth through studio and OBS sampling.
 // Applying an envelope curve here would compress it again on each re-sample.
 return {open,openness:open,round:clamp(input.round),smile:clamp(input.smile),closure,energy,emphasis:clamp(input.emphasis),shape:['round','wide'].includes(input.shape)?input.shape:'open'};
}
function footAt(beat,side,scale=1){
 const phase=((beat%8)+8)%8,sign=side==='left'?1:-1,first=side==='left'?.10:2.10,back=first+4,reach=.016*scale;
 const step=(start,from,to)=>{const u=clamp((phase-start)/.65),ease=smooth(u);return {x:from+(to-from)*ease,y:.007*scale*Math.sin(Math.PI*ease),z:0,pitch:-.065*scale*Math.sin(Math.PI*ease),contact:u<=0||u>=1};};
 if(!reach||phase<first)return {x:0,y:0,z:0,pitch:0,contact:true};
 if(phase<first+.65)return step(first,0,sign*reach);
 if(phase<back)return {x:sign*reach,y:0,z:0,pitch:0,contact:true};
 if(phase<back+.65)return step(back,sign*reach,0);
 return {x:0,y:0,z:0,pitch:0,contact:true};
}
function weightAt(beat){
 const phase=((beat%8)+8)%8,keys=[[0,0],[.80,0],[1.55,.018],[2.80,.018],[3.55,-.018],[4.80,-.018],[5.55,.012],[6.80,.012],[7.55,0],[8,0]];
 for(let i=1;i<keys.length;i++)if(phase<=keys[i][0]){const [a,x]=keys[i-1],[b,y]=keys[i];return x+(y-x)*smooth((phase-a)/(b-a));}return 0;
}
function pulseAt(time,start,rise,hold,fall){return smooth((time-start)/rise)*(1-smooth((time-start-rise-hold)/fall));}

// The free (left) hand: upper arm, forearm and wrist roll, an out-of-plane lift
// and the hand frame. wave/pump add a beat-locked swing on top of the pose.
const GESTURES={
 rest:{arm:[.045,-.20,.04],rx:.02,hand:'open'},
 chest:{arm:[-.15,-1.55,-.10],rx:.06,hand:'open'},
 reach:{arm:[.72,.40,.30],rx:.20,hand:'palm'},
 open:{arm:[.42,1.05,.30],rx:.06,hand:'open'},
 wave:{arm:[1.05,1.30,.10],rx:.03,hand:'palm',wave:.20},
 point:{arm:[.95,.42,.08],rx:.16,hand:'point',pump:.07},
 heart:{arm:[.12,2.35,.25],rx:.05,hand:'heart'},
 fist:{arm:[.38,1.62,.02],rx:.05,hand:'fist',pump:.16},
 raise:{arm:[1.85,.42,.10],rx:.02,hand:'palm',wave:.07},
 vsign:{arm:[.20,2.20,.15],rx:.04,hand:'vsign'},
};
// Faces per two bars and gestures per bar. Every face lasts at least eight beats
// except a held note (at least two beats), so nothing flickers on the beat.
const STYLES={
 pop:{sway:1,bob:.35,nod:.35,tilt:1,step:1,tail:1,hold:'E09',
  faces:{intro:['E12'],verse:['E01','E12'],chorus:['E14','E14'],climax:['E15','E14'],interlude:['E14','E12'],outro:['E12']},
  gestures:{intro:['rest','chest','rest','rest'],verse:['rest','chest','rest','reach'],chorus:['reach','open','wave','raise'],climax:['raise','open','raise','heart'],interlude:['wave','wave','heart','rest'],outro:['wave','rest','heart','rest']}},
 gentle:{sway:.75,bob:.15,nod:.2,tilt:1.45,step:1,tail:.7,hold:'E09',half:true,
  faces:{intro:['E12'],verse:['E12','E01'],chorus:['E12','E14'],climax:['E14','E09'],interlude:['E12'],outro:['E12']},
  gestures:{intro:['chest','rest','chest','rest'],verse:['chest','chest','rest','reach'],chorus:['reach','chest','open','chest'],climax:['reach','open','raise','chest'],interlude:['chest','rest','wave','rest'],outro:['chest','rest','heart','rest']}},
 lively:{sway:1.3,bob:1.1,nod:.6,tilt:.8,step:1,tail:1.6,hold:'E14',
  faces:{intro:['E14'],verse:['E14','E05'],chorus:['E15','E14'],climax:['E15'],interlude:['E14','E15'],outro:['E14']},
  gestures:{intro:['rest','fist','rest','wave'],verse:['fist','rest','point','vsign'],chorus:['wave','wave','fist','vsign'],climax:['raise','raise','fist','heart'],interlude:['wave','heart','wave','vsign'],outro:['wave','wave','vsign','rest']}},
 rap:{sway:.9,bob:.9,nod:1.5,tilt:.6,step:1,tail:1.1,hold:null,
  faces:{intro:['E05'],verse:['E05','E11'],chorus:['E05','E14'],climax:['E15','E05'],interlude:['E05','E14'],outro:['E05']},
  gestures:{intro:['rest','point','rest','point'],verse:['point','fist','point','rest'],chorus:['fist','point','fist','raise'],climax:['raise','fist','raise','point'],interlude:['point','wave','point','fist'],outro:['point','wave','vsign','rest']}},
 lullaby:{sway:.5,bob:.05,nod:.1,tilt:1.8,step:0,tail:.5,hold:'E09',half:true,
  faces:{intro:['E12'],verse:['E12','E09'],chorus:['E12'],climax:['E09','E12'],interlude:['E12'],outro:['E06']},
  gestures:{intro:['chest','chest','chest','chest'],verse:['chest','chest','rest','chest'],chorus:['chest','reach','chest','chest'],climax:['reach','chest','chest','chest'],interlude:['rest','chest','rest','chest'],outro:['chest','chest','chest','chest']}},
};
const FALLBACK=['verse','verse','chorus','chorus'];
function sectionFor(performance,time,bar){
 const mapped=sectionAt(performance,time);if(mapped)return mapped;
 return FALLBACK[Math.floor(Math.max(0,bar)/4)%FALLBACK.length];
}
// Each four-bar phrase rotates the pattern by one, so a long verse never loops one bar set.
function gestureFor(look,section,bar){if(bar<0)return GESTURES.rest;const list=look.gestures[section]||look.gestures.verse;return GESTURES[list[(bar+Math.floor(bar/4))%list.length]];}
function armAt(gesture,beat){
 const swing=(gesture.wave||0)*Math.sin(TAU*beat),pump=(gesture.pump||0)*(.5-.5*Math.cos(TAU*beat));
 return [gesture.arm[0]+pump*.25,gesture.arm[1]+swing*.35-pump,gesture.arm[2]+swing,gesture.rx];
}
// A hand moving between the chest and a raised side pose first drops to
// the hip and then rises, as a real arm does, instead of sliding through the
// torso (this also keeps the 3D preview's palm outside the coat). u is linear
// progress; each leg eases in and out, so the hand settles briefly at the hip.
const FRONT=new Set([GESTURES.chest]);
const distance=(a,b)=>Math.abs(a[0]-b[0])+.7*Math.abs(a[1]-b[1]);
function viaHip(from,to){return FRONT.has(from)!==FRONT.has(to)&&from!==GESTURES.rest&&to!==GESTURES.rest;}
function travel(a,b,u,via,beat){
 if(!via){const w=smooth(u);return a.map((v,i)=>mix(v,b[i],w));}
 const c=armAt(GESTURES.rest,beat),first=distance(a,c),split=clamp(first/Math.max(1e-6,first+distance(c,b)),.25,.75);
 return u<split?a.map((v,i)=>mix(v,c[i],smooth(u/split))):c.map((v,i)=>mix(v,b[i],smooth((u-split)/(1-split))));
}

/**
 * props.microphone = {visible:boolean, hand:'right'|'left', hold:number[0,1]}.
 * hold raises the wrist toward the mouth using each renderer's own geometry.
 * Pause: keep the media time and playing:false; the supported arm stays put.
 * Release: the caller may advance release from 0 to 1 before clearing the pose.
 * Body phrasing follows time, never raw audio spikes. Vocals drive only small
 * facial accents, allowing silence to soften without making the arms twitch.
 * Optional: singingStyle (singing-style.js), performance (stage map), duration
 * and excerpt {start,end}; the bow lands on the end of the song or excerpt.
 */
export function sampleSingingPose(input={}){
 const time=clamp(input.time??input.currentTime,0,7*24*3600);
 const rawRelease=clamp(input.release),release=smooth(rawRelease),playing=input.playing===true&&release<1,hold=smooth(time/1.4)*(1-release);
 const pose=Object.fromEntries(joints.map(j=>[j,transform()]));
 const bpm=Number.isFinite(input.bpm)?clamp(input.bpm,40,240):90,beatOffset=clamp(input.beatOffset??0,-120,120),secondsPerBeat=60/bpm;
 const performance=input.performance&&Array.isArray(input.performance.sections)?input.performance:null;
 const style=deriveSingingStyle({singingStyle:input.singingStyle,bpm:Number.isFinite(input.bpm)?input.bpm:null,performance}),look=STYLES[style];
 const beat=Math.max(0,(time-beatOffset)*bpm/60),stepBeat=Math.max(0,beat-2),phraseBeat=stepBeat%16;
 // Gentle styles phrase on half time: the body breathes every two bars.
 const groove=look.half?beat/2:beat;
 // This is the transport's slow envelope, not the current 25ms audio sample.
 // A fixed fallback keeps legacy callers and paused snapshots deterministic.
 const motionEnergy=Number.isFinite(input.motionEnergy)?clamp(input.motionEnergy):.35,intensity=.35+.65*Math.sqrt(motionEnergy);
 const posture=smooth(time/1.0)*(1-release),pulse=(1+Math.cos(TAU*beat))/2;
 // Bars follow the beat grid that the stage map was measured on.
 const bar=Math.floor(beat/4),beatInBar=beat-bar*4,barTime=time-beatInBar*secondsPerBeat;
 const section=sectionFor(performance,barTime,bar),previousSection=sectionFor(performance,barTime-4*secondsPerBeat,bar-1);
 const duration=Number.isFinite(input.duration)&&input.duration>0?input.duration:null;
 const excerpt=input.excerpt&&Number.isFinite(input.excerpt.end)&&input.excerpt.end>0?input.excerpt:null;
 const end=excerpt?excerpt.end:duration,lastVocal=performance&&!excerpt?performance.lastVocal:null;
 // Bow near the end (after the last sung note when the map knows it), then a
 // thank-you face and a small wave. An excerpt fades out, so its bow is shorter.
 const lead=excerpt?2.6:4.2,bowStart=end!==null?Math.max(end-lead,lastVocal!==null?Math.min(lastVocal+.4,end-1.6):0):Infinity,bowAge=time-bowStart;
 const bow=bowAge>0?Math.sin(Math.PI*clamp(bowAge/2.4))*(1-release):0,bowed=bowAge>=1.2;
 const rawWeight=weightAt(stepBeat),feet={left:footAt(stepBeat,'left',look.step),right:footAt(stepBeat,'right',look.step)};
 // Footprints never follow the energy envelope: while in contact each sole
 // stays at a fixed point. Only the pelvis, knees and phrasing get stronger.
 if(rawRelease>0)for(const side of ['left','right']){
  const first=rawWeight>=0?'right':'left',u=clamp((rawRelease-(side===first?0:.45))/.45),ease=smooth(u),f=feet[side];
  const moving=Math.abs(f.x)+Math.abs(f.y)>.000001;
  f.x*=1-ease;f.y=f.y*(1-ease)+(moving?.006*Math.sin(Math.PI*ease):0);f.pitch*=1-ease;
  f.contact=f.y<1e-7;
 }
 const sway=look.sway*(1-.6*bow),bob=look.bob*pulse;
 pose.body.x=posture*rawWeight*intensity*(look.step?1:.5)*Math.max(1,Math.min(1.25,sway));
 pose.body.y=-posture*(.0075+.004*intensity*pulse+.005*bob*intensity);
 pose.body.rx=hold*(.016+.12*bow);
 pose.body.ry=hold*.030*intensity*sway*Math.sin(TAU*groove/4);
 pose.body.rz=hold*.025*intensity*sway*Math.sin(TAU*groove/4);
 const chest={x:hold*.0035*intensity*Math.sin(TAU*beat/2-.6),y:hold*.0012*Math.sin(time*TAU/4.2),z:0,
  rx:hold*(.025+.025*intensity*Math.sin(TAU*(beat-.08))),ry:hold*.09*intensity*sway*Math.sin(TAU*groove/4-.45),
  rz:hold*.052*intensity*sway*Math.sin(TAU*groove/2-.7)-pose.body.rz*.38};
 // Head: a nod on the beat (strong for rap), a tilt that alternates every two
 // bars toward the camera, and the long-note lift of the chin.
 const unit=Math.floor(bar/2),tiltSide=unit%2?1:-1;
 const tiltWeight=smooth((beat-unit*8)/1.5)*(1-smooth((beat-unit*8-6.5)/1.5));
 const held=holdAt(performance,time,Math.max(.9,2*secondsPerBeat)),holdLift=held?Math.sin(Math.PI*clamp((time-held[0])/(held[1]-held[0]))):0;
 pose.head.rx=hold*(.025+.033*intensity*Math.sin(TAU*(beat-.16))*Math.min(1.5,.65+look.nod)+.045*Math.max(0,look.nod-.6)*intensity*pulse-.035*holdLift+.24*bow);
 pose.head.ry=hold*.065*intensity*Math.sin(TAU*groove/8)-chest.ry*.35;
 pose.head.rz=hold*(-.024+.045*intensity*Math.sin(TAU*(groove-.3)/4)+.035*look.tilt*tiltSide*tiltWeight)-chest.rz*.50;
 // The free hand: one gesture per bar, eased over at least a beat and a half
 // (0.75 s per radian for a long sweep), then held with its own beat motion.
 const from=gestureFor(look,previousSection,bar-1),to=gestureFor(look,section,bar),via=viaHip(from,to),rest=GESTURES.rest.arm;
 const sweep=via?distance(from.arm,rest)+distance(rest,to.arm):distance(from.arm,to.arm);
 const progress=clamp(beatInBar/Math.min(3.5,Math.max(1.5,.75/secondsPerBeat,.75*sweep/secondsPerBeat)));
 let arm=travel(armAt(from,beat),armAt(to,beat),progress,via,beat),freeHand=progress<.5?from.hand:to.hand;
 // While the microphone rises the free hand stays relaxed; gestures begin after it.
 const settle=clamp((time-1.2)/1.6);if(settle<1){arm=travel(GESTURES.rest.arm.concat(GESTURES.rest.rx),arm,settle,false,beat);if(settle<.5)freeHand='open';}
 // Hand to chest for the bow (1.4 s), then a small goodbye wave until the music ends.
 if(bowAge>0){
  const chest=armAt(GESTURES.chest,beat),toChest=clamp(bowAge/1.4),after=style==='lullaby'?0:clamp((bowAge-2.4)/1.4);
  arm=travel(arm,chest,toChest,!FRONT.has(to),beat);if(after>0)arm=travel(arm,armAt(GESTURES.wave,beat),after,true,beat);
  freeHand=toChest<.5?freeHand:after>.5?'palm':'open';
 }
 [pose.armL.rz,pose.forearmL.rz,pose.wristL.rz]=arm.slice(0,3).map(v=>v*hold);pose.armL.rx=hold*arm[3];
 pose.armR.rz=hold*.15;pose.forearmR.rz=hold*2.03;pose.wristR.rz=hold*.22;
 pose.tail.rz=hold*.14*intensity*look.tail*Math.sin(TAU*(look.tail>1.2?beat/2:groove/4)-1.2)-pose.body.rz*.6;
 const secondary={hair:hold*.055*intensity*Math.sin(TAU*groove/4-1.1)-pose.head.rz*.45,
  skirt:hold*.09*intensity*Math.sin(TAU*beat/2-1)*(.6+.4*look.bob)};
 if(hold===0)for(const joint of joints)pose[joint]=transform();
 // Faces change on two-bar units; a held note closes the eyes for its length.
 const faces=look.faces[section]||look.faces.verse;let expressionId=faces[unit%faces.length];
 if(held&&look.hold&&['verse','chorus','climax'].includes(section))expressionId=look.hold;
 if(bowAge>0)expressionId=style==='lullaby'?(end!==null&&time>end-1.8?'E10':'E06'):bowed?'E16':'E09';
 if(time<1.4)expressionId=look.faces.intro[0];
 const mouth=mouthFrame(input.mouth,playing),voiced=clamp(input.vocalEnergy??mouth.energy);
 const smileAccent=pulseAt(phraseBeat,[2.5,9.3,2.1,2.8][Math.floor(stepBeat/16)%4],.5,.6,.8)*intensity*hold;
 const blinkPhase=(time+1.2)%5.7,blink=playing&&blinkPhase<.24?Math.sin(Math.PI*blinkPhase/.24)**2:0;
 const sleepy=style==='lullaby'?.22+.2*clamp(time/Math.max(30,end??240)):0,gaze=['chorus','climax'].includes(section)?0:[.035,-.03,.02,-.035][unit%4];
 return Object.assign(pose,{
  time,bpm,beatOffset,beat,motionEnergy,chest,feet,secondary,performanceKind:'singing',actionId:'singing',phase:release>0?'recover':hold<1?'prepare':'perform',atDesk:false,
  actionElapsed:time,actionProgress:hold,actionSerial:0,actionPaused:!playing,playing,speaking:mouth.open>0,
  expressionId,requestedExpressionId:expressionId,headDrop:style==='lullaby'&&bowAge>0?.25*smooth(bowAge/2):0,faceSmile:.18+.10*voiced+.16*smileAccent,
  eyes:{openL:.94-.14*smileAccent-sleepy,openR:.94-.12*smileAccent-sleepy,gazeX:.018*Math.sin(time*.23)+gaze*hold,gazeY:-.025,blink},
  brows:{raiseL:.025+.025*voiced+.045*smileAccent+.04*holdLift,raiseR:.025+.025*voiced+.035*smileAccent+.04*holdLift,tiltL:.035*smileAccent,tiltR:-.025*smileAccent,knit:0},
  cheeks:{blush:.035+.025*voiced+.05*bow,puff:0},mouth,
  hands:{left:release<1?freeHand:'neutral',right:release<1?'grip':'neutral'},
  fingers:{left:fingers(.12*(1-release)),right:Object.fromEntries(Object.entries({index:.88,middle:.96,ring:1,pinky:1,thumb:.62,thumbSpread:.08}).map(([key,value])=>[key,value*(1-release)]))},
  props:{microphone:{visible:release<1,hand:'right',hold},desk:{visible:false,impact:0},calculator:{visible:false,press:0},letter:{visible:false,turn:0},money:{visible:false,count:0},box:{visible:false,kick:0,x:0,rz:0}},
  // V28: notes float over the chorus and climax (steady, not flickering with the voice); never in a lullaby.
  effects:{spout:{active:false,burstId:0,amount:0,particles:[]},sweat:0,anger:0,tears:0,sleepZ:style==='lullaby'&&end!==null&&time>end-1.8?.6:0,question:0,sparkle:0,hearts:0,notes:playing&&release<1&&style!=='lullaby'&&['chorus','climax'].includes(section)?.75:0},
  singing:{style,section,gesture:Object.keys(GESTURES).find(key=>GESTURES[key]===to)||'rest',bow:bowAge>0},
 });
}

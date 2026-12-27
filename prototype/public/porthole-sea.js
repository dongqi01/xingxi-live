import * as THREE from './vendor/three.module.js';

// V35/V40 舷窗海景 (operator 2026-11-12: 「把中间的海洋做成动态的像真实海洋中有鲸鱼、小鱼、水母动的那种效果」).
// The porthole rings her head at u .5016, v .4042 (radius .2439 of frame width), clear of the top bar and speech
// bubble above it. Inside the glass the sea is alive: surface caustics, four swaying sunbeams, kelp waving at the
// lower rim, rising bubble streams, six drifting fish at varied depths, a twelve-fish school, three bright reef fish,
// four glowing translucent jellyfish pulsing upward, and a countershaded blue whale gliding across the open upper-mid
// water where her hair does not cover it.
// Everything is clipped inside the circular glass with a soft feather at the rim, deterministic in t (seconds), and
// drawn between the painted room (renderOrder -100) and her (renderOrder 0+).

export const PORTHOLE_ART=Object.freeze({u:.5016,v:.4042,radius:.2439});
export const SEA_TIMING=Object.freeze({whaleEvery:45,whaleFor:22,schoolEvery:26,schoolFor:18,reefEvery:[18,23,29],reefFor:7});

const VERT=`varying vec2 vWorld;varying vec2 vUv;
void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.0);vWorld=w.xy;gl_Position=projectionMatrix*viewMatrix*w;}`;
const CLIP=`uniform vec2 uCenter;uniform float uRadius;uniform float uFeather;varying vec2 vWorld;varying vec2 vUv;
float glass(){return 1.0-smoothstep(uRadius-uFeather,uRadius,distance(vWorld,uCenter));}`;
const FLAT=`uniform vec3 uColor;uniform float uOpacity;${CLIP}
void main(){float e=glass();if(e<=0.0)discard;gl_FragColor=vec4(uColor,uOpacity*e);
#include <colorspace_fragment>
}`;
// A beam of light from the surface: soft sides, brightest near the top, fading as it goes down.
const RAY=`uniform vec3 uColor;uniform float uOpacity;${CLIP}
void main(){float e=glass();if(e<=0.0)discard;float side=pow(1.0-abs(vUv.x*2.0-1.0),2.2);
float fall=smoothstep(0.0,0.45,vUv.y)*(0.25+0.75*vUv.y);gl_FragColor=vec4(uColor,uOpacity*e*side*fall);
#include <colorspace_fragment>
}`;
// Light shimmering on the water: two crossing waves, bright where they meet, stronger towards the surface.
const CAUSTICS=`uniform vec3 uColor;uniform float uOpacity;uniform float uTime;${CLIP}
void main(){float e=glass();if(e<=0.0)discard;vec2 p=(vWorld-uCenter)/uRadius;
float a=sin(p.x*9.0+uTime*0.95+sin(p.y*5.0+uTime*0.65)*1.4);float b=sin(p.y*11.0-uTime*0.75+sin(p.x*6.0-uTime*0.5)*1.4);
float c=smoothstep(0.52,1.0,(a+b)*0.5+0.36);float top=smoothstep(-0.7,0.92,p.y);gl_FragColor=vec4(uColor,uOpacity*c*top*e);
#include <colorspace_fragment>
}`;
// A soft round glow (a jellyfish's light): bright in the middle, gone at the rim.
const GLOW=`uniform vec3 uColor;uniform float uOpacity;${CLIP}
void main(){float e=glass();if(e<=0.0)discard;float r=distance(vUv,vec2(0.5));float g=1.0-smoothstep(0.0,0.5,r);gl_FragColor=vec4(uColor,uOpacity*e*g*g);
#include <colorspace_fragment>
}`;

const fract=v=>v-Math.floor(v);
function fishShape(){const s=new THREE.Shape();s.moveTo(.5,0);s.quadraticCurveTo(0,.26,-.3,.065);s.lineTo(-.5,.23);s.lineTo(-.5,-.23);s.lineTo(-.3,-.065);s.quadraticCurveTo(0,-.26,.5,0);return s;}
// A blue whale side on, nose to the right, one unit long: long head, small dorsal, wide flukes.
function whaleShape(){
  const s=new THREE.Shape();
  s.moveTo(.5,0);s.quadraticCurveTo(.47,.1,.3,.12);s.quadraticCurveTo(.05,.14,-.14,.1);s.lineTo(-.18,.135);s.lineTo(-.22,.085);
  s.quadraticCurveTo(-.33,.05,-.42,.025);s.quadraticCurveTo(-.47,.11,-.53,.14);s.quadraticCurveTo(-.5,.03,-.52,-.02);
  s.quadraticCurveTo(-.49,-.08,-.54,-.12);s.quadraticCurveTo(-.46,-.07,-.41,-.02);s.quadraticCurveTo(-.2,-.08,.05,-.1);
  s.quadraticCurveTo(.36,-.11,.5,0);return s;
}
function whaleBellyShape(){
  const s=new THREE.Shape();
  s.moveTo(.46,-.01);s.quadraticCurveTo(.22,-.02,-.12,-.03);s.quadraticCurveTo(-.02,-.095,.18,-.095);s.quadraticCurveTo(.36,-.085,.46,-.01);return s;
}
function finShape(){const s=new THREE.Shape();s.moveTo(0,0);s.quadraticCurveTo(-.04,-.1,-.15,-.14);s.quadraticCurveTo(-.06,-.04,.04,-.01);s.lineTo(0,0);return s;}
function bellShape(){const s=new THREE.Shape();s.absellipse(0,0,.5,.42,0,Math.PI,false);s.lineTo(-.5,-.04);s.quadraticCurveTo(0,.06,.5,-.04);s.lineTo(.5,0);return s;}

/**
 * The moving sea inside the porthole. center: the glass centre in world units; radius: the clip radius.
 * Returns {group, update(t), setVisible(v), dispose()}; group goes into the room just in front of the painting.
 */
export function createPortholeSea({center=[0,0],radius=1.2,z=-2.92,feather=.07}={}){
  const [cx,cy]=center,R=radius,group=new THREE.Group();group.name='porthole-sea';
  const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let enabled=true;
  function setVisible(value){enabled=!!value;group.visible=enabled&&!reducedMotion?.matches;}
  const shared={uCenter:{value:new THREE.Vector2(cx,cy)},uRadius:{value:R},uFeather:{value:feather}};
  const resources=[];
  const material=(fragmentShader,color,opacity,{additive=false,extra={}}={})=>{
    const m=new THREE.ShaderMaterial({uniforms:{...shared,uColor:{value:new THREE.Color(color)},uOpacity:{value:opacity},...extra},vertexShader:VERT,fragmentShader,
      transparent:true,depthWrite:false,depthTest:false,side:THREE.DoubleSide,blending:additive?THREE.AdditiveBlending:THREE.NormalBlending,toneMapped:false});
    resources.push(m);return m;
  };
  const geometry=g=>{resources.push(g);return g;};
  const mesh=(g,m,order,name)=>{const o=new THREE.Mesh(g,m);o.renderOrder=order;o.frustumCulled=false;o.name=name;o.position.z=z;return o;};

  // Light: the shimmer over the whole glass, and four beams leaning in from the surface.
  const caustics=mesh(geometry(new THREE.CircleGeometry(R,72)),material(CAUSTICS,'#dff8ff',.14,{additive:true,extra:{uTime:{value:0}}}),-96,'sea:caustics');
  caustics.position.set(cx,cy,z);group.add(caustics);
  const rayGeometry=geometry(new THREE.PlaneGeometry(.44,3.1));
  const rays=[[-.62,.18,-.33],[-.12,.26,-.29],[.36,.22,-.32],[.82,.15,-.37]].map(([x,phase,tilt],i)=>{
    const ray=mesh(rayGeometry,material(RAY,'#eafcff',.15,{additive:true}),-95,`sea:ray${i}`);ray.position.set(cx+x,cy+.5,z);ray.rotation.z=tilt;ray.userData={x,phase,tilt};group.add(ray);return ray;
  });

  // The blue whale, gliding across the open upper-mid glass with countershaded belly and rowing pectoral fin.
  const whale=new THREE.Group();whale.name='sea:whale';
  const whaleBody=mesh(geometry(new THREE.ShapeGeometry(whaleShape(),24)),material(FLAT,'#12456b',.62),-94,'sea:whale-body');whale.add(whaleBody);
  const whaleBelly=mesh(geometry(new THREE.ShapeGeometry(whaleBellyShape(),16)),material(FLAT,'#8ae0ff',.46),-94,'sea:whale-belly');whaleBelly.position.set(0,0,z);whale.add(whaleBelly);
  const whaleFin=mesh(geometry(new THREE.ShapeGeometry(finShape(),8)),material(FLAT,'#0a3252',.68),-94,'sea:whale-fin');whaleFin.position.set(.18,-.05,z);whale.add(whaleFin);
  whale.scale.setScalar(1.68);group.add(whale);

  // Fish: six drifting at varied depths, a school of twelve, and three bright reef fish close to the glass.
  const fishGeometry=geometry(new THREE.ShapeGeometry(fishShape(),12));
  const far=[
    [.15,32,.36,1,'#1e6089'],[.13,41,.14,-1,'#246c96'],[.14,37,-.12,1,'#1c587f'],
    [.12,45,.46,-1,'#2d77a1'],[.16,35,-.32,-1,'#1f648e'],[.12,39,.02,1,'#29729c']
  ].map(([size,period,y,dir,color],i)=>{
    const f=mesh(fishGeometry,material(FLAT,color,.52),-93,`sea:far${i}`);f.scale.set(size*dir,size,1);f.userData={size,period,y,dir,offset:i*.19};group.add(f);return f;
  });
  const schoolOffsets=[[0,0],[-.18,.07],[-.2,-.08],[-.38,.02],[-.36,.15],[-.4,-.14],[-.56,.08],[-.58,-.05],[-.74,.03],[-.72,.16],[-.76,-.13],[-.92,.01]];
  const schoolMaterial=material(FLAT,'#15517a',.64);
  const school=schoolOffsets.map(([dx,dy],i)=>{const f=mesh(fishGeometry,schoolMaterial,-92,`sea:school${i}`);f.scale.set(.185,.185,1);f.userData={dx,dy,i};group.add(f);return f;});
  const reef=[['#ff9248',.28,.22],['#ffd556',-.08,.19],['#4ee8ff',-.34,.2]].map(([color,y,size],i)=>{
    const f=new THREE.Group();f.name=`sea:reef${i}`;
    const body=mesh(fishGeometry,material(FLAT,color,.92),-90,`sea:reef${i}-body`);f.add(body);
    const mark=mesh(geometry(new THREE.PlaneGeometry(.085,.34)),material(FLAT,i===0?'#ffffff':i===1?'#3b4a6b':'#ffe066',.88),-89,`sea:reef${i}-mark`);mark.position.set(i===0?.16:-.43,0,z);f.add(mark);
    f.scale.set(size,size,1);f.userData={y,size,i};group.add(f);return f;
  });

  // Four glowing translucent jellyfish rising gently, bells pulsing, tentacles trailing.
  const bellGeometry=geometry(new THREE.ShapeGeometry(bellShape(),16)),tentacleGeometry=geometry(new THREE.PlaneGeometry(.036,1,1,8)),glowGeometry=geometry(new THREE.PlaneGeometry(1,1));
  const jellies=[[-.74,34,'#f8d2ff',.21],[.76,40,'#c6f0ff',.20],[-.32,38,'#ffe0f2',.17],[.38,44,'#d8f6ff',.18]].map(([x,period,color,size],i)=>{
    const jelly=new THREE.Group();jelly.name=`sea:jelly${i}`;
    const glow=mesh(glowGeometry,material(GLOW,color,.46,{additive:true}),-92,`sea:jelly${i}-glow`);glow.scale.set(size*3.1,size*3.1,1);jelly.add(glow);
    const bell=mesh(bellGeometry,material(FLAT,color,.72),-91,`sea:jelly${i}-bell`);bell.scale.set(size,size,1);jelly.add(bell);
    const tentacleMaterial=material(FLAT,color,.54);
    const tentacles=[-.055,-.027,0,.027,.055].map((tx,k)=>{const tentacle=mesh(tentacleGeometry,tentacleMaterial,-91,`sea:jelly${i}-tentacle${k}`);tentacle.position.set(tx,-.12,z);tentacle.scale.set(1,.22+.055*(k%2),1);tentacle.userData={tx,k};jelly.add(tentacle);return tentacle;});
    jelly.userData={x,period,i,size,bell,tentacles};group.add(jelly);return jelly;
  });

  // Kelp at the foot of the glass, swaying; the vertices move, so each strand owns its geometry.
  const kelp=[[-.92,.64],[-.8,.84],[-.66,.52],[.68,.60],[.82,.80],[.94,.56]].map(([x,height],i)=>{
    const g=geometry(new THREE.PlaneGeometry(.075,height,1,10));g.translate(0,height/2,0);
    const strand=mesh(g,material(FLAT,i%2?'#297a68':'#379173',.66),-89,`sea:kelp${i}`);
    strand.position.set(cx+x,cy-R*.86,z);strand.userData={rest:Float32Array.from(g.attributes.position.array),height,phase:i*1.7};group.add(strand);return strand;
  });

  // Bubbles in four loose streams.
  const ringGeometry=geometry(new THREE.RingGeometry(.016,.023,18)),dotGeometry=geometry(new THREE.CircleGeometry(.013,12)),bubbleMaterial=material(FLAT,'#d4f6ff',.58);
  const bubbles=Array.from({length:20},(_,i)=>{const b=mesh(i%3?ringGeometry:dotGeometry,bubbleMaterial,-88,`sea:bubble${i}`);b.userData={stream:[-.92,-.68,.66,.92][i%4],speed:.13+(i%5)*.028,offset:i*.113,scale:.75+(i%4)*.26};b.scale.setScalar(b.userData.scale);group.add(b);return b;});

  // Where something crossing the glass is at time t: x from one side of the glass to the other.
  const across=(progress,dir,margin=.35)=>{const from=cx-(R+margin)*dir,to=cx+(R+margin)*dir;return from+(to-from)*progress;};
  function update(t=0){
    group.visible=enabled&&!reducedMotion?.matches;
    if(!group.visible)return;
    caustics.material.uniforms.uTime.value=t;
    for(const ray of rays){const {x,phase,tilt}=ray.userData;ray.material.uniforms.uOpacity.value=.09+.07*(.5+.5*Math.sin(t*.38+phase*9));ray.rotation.z=tilt+Math.sin(t*.24+phase*7)*.045;ray.position.x=cx+x+Math.sin(t*.2+phase*5)*.05;}
    // The whale: one slow pass every SEA_TIMING.whaleEvery seconds (first pass 6 s in), right to left in the upper-mid glass.
    const w=fract((t+SEA_TIMING.whaleEvery-6)/SEA_TIMING.whaleEvery)*SEA_TIMING.whaleEvery;
    whale.visible=w<SEA_TIMING.whaleFor;
    if(whale.visible){const p=w/SEA_TIMING.whaleFor;whale.position.set(across(p,-1,.95),cy+.18+Math.sin(w*.38)*.055,0);whale.scale.set(-1.68,1.68*(1+Math.sin(w*1.6)*.03),1);whale.rotation.z=Math.sin(w*.38+1)*.04;whaleFin.rotation.z=Math.sin(w*1.6)*.38;}
    for(const f of far){const {size,period,y,dir,offset}=f.userData,p=fract(t/period+offset);f.position.set(across(p,dir),cy+y*R+Math.sin(t*.6+offset*20)*.055,z);f.rotation.z=Math.sin(t*3.2+offset*9)*.065;f.scale.set(size*dir*(1+Math.sin(t*7.2+offset)*.045),size,1);}
    const s=fract((t+4)/SEA_TIMING.schoolEvery)*SEA_TIMING.schoolEvery,schoolOn=s<SEA_TIMING.schoolFor,sp=s/SEA_TIMING.schoolFor;
    for(const f of school){const {dx,dy,i}=f.userData;f.visible=schoolOn;if(!schoolOn)continue;f.position.set(across(sp,1,1.2)+dx,cy+.22+Math.sin(sp*Math.PI*2.2)*.14+dy+Math.sin(t*2.3+i)*.014,z);f.rotation.z=Math.sin(t*6+i*1.3)*.07+Math.cos(sp*Math.PI*2.2)*.12;}
    reef.forEach((f,i)=>{const every=SEA_TIMING.reefEvery[i],r=fract((t+i*7+3)/every)*every,on=r<SEA_TIMING.reefFor;f.visible=on;if(!on)return;const p=r/SEA_TIMING.reefFor,dir=i%2?-1:1,ease=p<.5?2*p*p:1-2*(1-p)*(1-p);
      f.position.set(across(ease,dir,.3),cy+f.userData.y*R+Math.sin(r*2.5)*.045,0);f.scale.set(f.userData.size*dir,f.userData.size,1);f.rotation.z=Math.sin(r*14)*.075;});
    for(const jelly of jellies){const {x,period,i,size,bell,tentacles}=jelly.userData,p=fract(t/period+i*.27),pulse=Math.sin(t*2.3+i*1.8);
      jelly.position.set(cx+x+Math.sin(t*.35+i)*.065,cy-R*.85+p*R*1.75,0);bell.scale.set(size*(1-.08*pulse),size*(1+.13*pulse),1);
      for(const tentacle of tentacles){const {tx,k}=tentacle.userData;tentacle.rotation.z=Math.sin(t*1.8+k*1.1+i)*.24;tentacle.position.x=tx*(1-.08*pulse);}}
    for(const strand of kelp){const {rest,height,phase}=strand.userData,p=strand.geometry.attributes.position;
      for(let k=0;k<p.count;k++){const y=rest[k*3+1],h=y/height;p.setX(k,rest[k*3]+Math.sin(t*.85+phase+h*2.6)*.075*h*h);}p.needsUpdate=true;}
    for(const b of bubbles){const {stream,speed,offset}=b.userData,p=fract(t*speed/2+offset);b.position.set(cx+stream*R+Math.sin(t*1.8+offset*30)*.032,cy-R+p*R*2,z);}
  }
  update(0);
  return {group,update,setVisible,dispose(){group.removeFromParent();resources.forEach(r=>r.dispose());}};
}

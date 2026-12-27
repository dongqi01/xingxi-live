import * as THREE from './vendor/three.module.js';
import {EMOTION_TO_EXPRESSION} from './character-catalog.js';
import {retargetChibi,COFFEE,coffeeSpots} from './chibi-retarget.js';
import {createSingingLayeredBody} from './singing-layered-body.js';
import {createDanceLayeredBody} from './dance-layered-body.js';
import {isHandStyle} from './hand-styles.js';
import {buildMealBowl} from './meal-bowl.js';

/**
 * A layered 2D rig, not a Live2D moc3 model. Every part owns a joint and a mesh.
 * parts[name]: {url,rect:[x,y,w,h],size:[w,h],pivot:[x,y],position:[x,y,z],parent}
 * Rects/pivots/face regions use top-left image coordinates. Positions and sizes
 * use scene units. Director translations are normalized by config.height;
 * director rotations are radians, applied without additional animation damping.
 * expressions: {E01:{url,rect,eyeRest?:[left,right],closedMouth?:{url,rect}}, ...}
 * handFrames: {<style in hand-styles.js>:{left?:{url,rect,size?,pivot?},right?:...}}
 *   A style without art for a side renders the neutral hand of that side.
 * face: {mouthRegion,mouthCenter,open:{url,rect},openRound?:{url,rect},
 *        closed?:{url,rect},eyeRegions:{left:[x,y,w,h],right:[x,y,w,h]}}
 * Facial coordinates refer to ONE complete head cell, including its safe margin.
 */
const LIMITS=Object.freeze({parts:32,frames:96,textures:16,edge:8192,pixels:64*1024*1024,particles:96});
const full=[0,0,1,1];
const clamp=(v,min=0,max=1)=>Number.isFinite(v)?THREE.MathUtils.clamp(v,min,max):0;
const number=(v,fallback=0)=>Number.isFinite(v)?v:fallback;
const requireValue=(ok,message)=>{if(!ok)throw new Error(message);};
const aliases={body:'torso',head:'head',armL:'upperArmL',armR:'upperArmR',forearmL:'forearmL',forearmR:'forearmR',wristL:'handL',wristR:'handR',legL:'legL',legR:'legR',tail:'tail',rearHair:'rearHair'};
const layerOrders={rearHair:1,tail:2,legL:3,legR:3,torso:5,upperArmL:6,upperArmR:6,head:8,forearmL:9,forearmR:9,handL:12,handR:12};

function vector(value,length,label,fallback){
  const result=value??fallback;
  requireValue(Array.isArray(result)&&result.length===length&&result.every(Number.isFinite),`${label} 必须为 ${length} 个有限数字。`);
  return [...result];
}
function rect(value,label){
  const r=vector(value,4,label,full),[x,y,w,h]=r;
  requireValue(x>=0&&y>=0&&w>0&&h>0&&x+w<=1.000001&&y+h<=1.000001,`${label} 超出 0–1 图块范围。`);
  return r;
}
export function layeredRectToUv(value){const[x,y,w,h]=rect(value,'rect');return[x,1-y-h,w,h];}
function frame(value,label){
  const f=typeof value==='string'?{url:value}:value;
  requireValue(f&&typeof f.url==='string'&&f.url.length>0,`${label} 缺少图片 URL。`);
  return {url:f.url,rect:rect(f.rect,label)};
}
function point(value,fallback,label){
  const p=vector(value,2,label,fallback);
  requireValue(p.every(n=>n>=0&&n<=1),`${label} 必须为 0–1 坐标。`);return p;
}
function definition(config){
  requireValue(config&&typeof config==='object','缺少分层角色配置。');
  const entries=Object.entries(config.parts??{});
  requireValue(entries.length>0&&entries.length<=LIMITS.parts,'角色需包含 1–32 个独立图层。');
  const parts=new Map(),frames=[];
  for(const[name,input]of entries){
    requireValue(/^[A-Za-z][A-Za-z0-9_-]*$/.test(name),`图层名称 ${name} 无效。`);
    const source=frame(input,name),size=vector(input.size,2,`${name}.size`),pivot=point(input.pivot,[.5,.5],`${name}.pivot`),position=vector(input.position,3,`${name}.position`,[0,0,0]);
    requireValue(size.every(v=>v>0&&v<=12),`${name} 的尺寸必须大于 0 且不超过 12。`);
    const rotation=vector(input.rotation,3,`${name}.rotation`,[0,0,0]);
    const spec={name,...source,size,pivot,position,rotation,axisOffset:clamp(input.axisOffset,-size[0],size[0]),parent:input.parent??null,order:number(input.renderOrder??input.order,layerOrders[name]??5)};
    parts.set(name,spec);frames.push(spec);
  }
  requireValue(parts.has('head')&&parts.has('torso'),'至少需要独立 head 和 torso 图层。');
  const visited=new Set(),visiting=new Set();
  function visit(name){
    if(visited.has(name))return;
    requireValue(!visiting.has(name),'图层 parent 不能形成循环。');visiting.add(name);
    const parent=parts.get(name).parent;
    if(parent!==null){requireValue(parts.has(parent),`图层 ${name} 的父关节 ${parent} 不存在。`);visit(parent);}
    visiting.delete(name);visited.add(name);
  }
  for(const name of parts.keys())visit(name);
  const expressions=new Map();
  for(const[id,input]of Object.entries(config.expressions??{})){
    const eyeRest=vector(input.eyeRest,2,`${id}.eyeRest`,[1,1]);
    requireValue(eyeRest.every(v=>v>=0&&v<=1),`${id}.eyeRest 必须为 0–1 的眼睛基线。`);
    const spec={...frame(input,id),id,eyeRest};
    if(input.closedMouth){spec.closedMouth=frame(input.closedMouth,`${id}.closedMouth`);frames.push(spec.closedMouth);}
    expressions.set(id,spec);frames.push(spec);
  }
  if(!expressions.size)expressions.set('E01',{...parts.get('head'),id:'E01',eyeRest:[1,1]});
  const handFrames=new Map();
  for(const[style,input]of Object.entries(config.handFrames??{})){
    const variants={};
    for(const side of ['left','right'])if(input?.[side]){
      const value=input[side],spec=frame(value,`${style}.${side}`);
      if(value.size){spec.size=vector(value.size,2,`${style}.${side}.size`);requireValue(spec.size.every(v=>v>0&&v<=12),'手部图块 size 无效。');}
      if(value.pivot)spec.pivot=point(value.pivot,[.5,.05],`${style}.${side}.pivot`);
      variants[side]=spec;frames.push(spec);
    }
    handFrames.set(style,variants);
  }
  const face=config.face??{},mouthRegion=face.mouthRegion?rect(face.mouthRegion,'face.mouthRegion'):null;
  const eyes=face.eyeRegions?{left:rect(face.eyeRegions.left,'left eye'),right:rect(face.eyeRegions.right,'right eye')}:null;
  const mouthCenter=mouthRegion?point(face.mouthCenter,[mouthRegion[0]+mouthRegion[2]/2,mouthRegion[1]+mouthRegion[3]/2],'mouthCenter'):[.5,.5];
  if(mouthRegion)requireValue(mouthCenter[0]>mouthRegion[0]&&mouthCenter[0]<mouthRegion[0]+mouthRegion[2]&&mouthCenter[1]>mouthRegion[1]&&mouthCenter[1]<mouthRegion[1]+mouthRegion[3],'嘴部支点必须位于 mouthRegion 内。');
  const patches={};
  for(const key of ['open','openRound','closed'])if(face[key]){patches[key]=frame(face[key],`face.${key}`);frames.push(patches[key]);}
  if(face.blink){patches.blink=frame(face.blink,'face.blink');frames.push(patches.blink);}
  // Optional continuous sleeves (V26): one bendable texture per arm replaces the
  // separate upper-arm/forearm pieces, plus a ruffle that overlaps the wrist.
  let sleeves=null;
  if(config.sleeves){
    const input=config.sleeves;sleeves={};
    const bodySize=vector(input.bodySize,2,'sleeves.bodySize'),cuffSize=vector(input.cuffSize,2,'sleeves.cuffSize');
    requireValue([...bodySize,...cuffSize].every(v=>v>0&&v<=12),'袖子尺寸无效。');
    const top=number(input.top,0);requireValue(top>=0&&top<bodySize[1],'袖子顶部偏移无效。');
    for(const side of ['L','R']){
      requireValue(parts.has('upperArm'+side)&&parts.has('forearm'+side)&&parts.has('hand'+side),'连续袖子需要完整的上臂、小臂和手关节。');
      const body=frame({url:input.url,rect:input.body?.[side]},'sleeve'+side),cuff=frame({url:input.url,rect:input.cuff?.[side]},'cuff'+side);
      sleeves[side]={body,cuff};frames.push(body,cuff);
    }
    Object.assign(sleeves,{bodySize,cuffSize,top,cuffOverlap:clamp(number(input.cuffOverlap,.025),0,cuffSize[1])});
  }
  // V27 secondary springs: {name:{part,tip:[x,y],omega,zeta,gain?,limit,mode?:'rotate'|'skirt'}}.
  // tip is the trailing point in the part's joint space; skirt mode bends the
  // torso below its waist pivot instead of rotating a joint.
  const secondary=Object.entries(config.secondary??{}).map(([name,input])=>{
    requireValue(input&&parts.has(input.part),`二次运动 ${name} 的图层不存在。`);
    const tip=vector(input.tip,2,`${name}.tip`),mode=input.mode??'rotate';
    requireValue(['rotate','skirt'].includes(mode)&&(mode!=='skirt'||input.part==='torso'),`二次运动 ${name} 的模式无效。`);
    const omega=number(input.omega,0),zeta=number(input.zeta,-1),gain=number(input.gain,1),limit=number(input.limit,0);
    requireValue(omega>=1&&omega<=40&&zeta>=0&&zeta<=2&&gain>0&&gain<=6&&limit>0&&limit<=.5&&Math.hypot(...tip)>=.05,`二次运动 ${name} 的参数超出范围。`);
    return {name,part:input.part,tip,mode,omega,zeta,gain,limit};
  });
  // V30 neck (lucky 2026-11-05: the head looked cut off the body). An optional card in the
  // torso joint {url,rect,size,position,follow:[y0,y1],anchor:[x,y],renderOrder?}: below
  // follow[0] it rides the painted collar (anchor, a torso point), above follow[1] it rides
  // the head joint, so chin and collar stay joined through nods, tilts, folds and dances.
  let neck=null;
  if(config.neck){
    const input=config.neck,size=vector(input.size,2,'neck.size'),follow=vector(input.follow,2,'neck.follow'),anchor=vector(input.anchor,2,'neck.anchor');
    requireValue(size.every(v=>v>0&&v<=12)&&follow[0]<follow[1]&&parts.get('head').parent==='torso','脖子图层参数无效。');
    neck={...frame(input,'neck'),size,follow,anchor,position:vector(input.position,3,'neck.position',[0,0,0]),order:number(input.renderOrder,(parts.get('torso').order)-.5)};
    frames.push(neck);
  }
  requireValue(frames.length<=LIMITS.frames,'表情和图层总数超过预算。');
  const height=config.height??3.7;requireValue(Number.isFinite(height)&&height>0&&height<=12,'角色总高度无效。');
  const position=vector(config.position,3,'position',[0,0,0]);
  return {parts,expressions,handFrames,frames,patches,mouthRegion,mouthCenter,eyes,height,position,sleeves,neck,secondary,proceduralMouth:face.proceduralMouth===true};
}
function assetUrl(url){
  if(url.startsWith('blob:'))return url;
  if(/^data:image\/(png|webp|jpeg);base64,/i.test(url)){requireValue(url.length<=24*1024*1024,'图片内嵌数据过大。');return url;}
  const base=globalThis.location?.href??'http://localhost.invalid/',parsed=new URL(url,base);
  requireValue(['http:','https:'].includes(parsed.protocol)&&parsed.origin===new URL(base).origin,'角色资源必须是本地页面同源图片。');
  requireValue(/\.(png|webp|jpe?g)$/i.test(parsed.pathname),'角色资源必须是 PNG、WebP 或 JPEG。');return parsed.href;
}
function releaseTextures(textures){
  const images=new Set();
  for(const texture of new Set(textures)){texture.dispose();if(typeof texture.source?.data?.close==='function')images.add(texture.source.data);}
  for(const image of images)image.close();
}

const vertexShader=`varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const sampling=`
varying vec2 vUv;
uniform sampler2D uMap;
uniform vec4 uRect;
uniform vec2 uTexel;
vec4 sampleFrame(sampler2D source,vec4 bounds,vec2 texel,vec2 p){
 vec2 q=bounds.xy+clamp(p,0.,1.)*bounds.zw;
 return texture2D(source,clamp(q,bounds.xy+texel*.5,bounds.xy+bounds.zw-texel*.5));
}
float regionMask(vec2 p,vec4 bounds,float feather){
 vec2 q=(p-bounds.xy)/max(bounds.zw,vec2(.0001));
 return smoothstep(0.,feather,q.x)*smoothstep(0.,feather,q.y)*(1.-smoothstep(1.-feather,1.,q.x))*(1.-smoothstep(1.-feather,1.,q.y));
}
vec2 pinch(vec2 p,vec2 center,vec4 bounds,vec2 scale){
 vec2 d=p-center,edge=max(mix(center-bounds.xy,bounds.xy+bounds.zw-center,step(vec2(0.),d)),vec2(.0001));
 vec2 q=d/edge;return center+q/(scale+(1.-scale)*min(abs(q),vec2(1.)))*edge;
}
vec4 blend(vec4 a,vec4 b,float weight){
 float t=clamp(weight,0.,1.),alpha=mix(a.a,b.a,t);
 vec3 rgb=mix(a.rgb*a.a,b.rgb*b.a,t);return vec4(alpha>.00001?rgb/alpha:vec3(0.),alpha);
}`;
const finish=`if(color.a<.004)discard;gl_FragColor=color;
#include <colorspace_fragment>
#include <premultiplied_alpha_fragment>
`;
const basicFragment=`${sampling}
void main(){vec4 color=sampleFrame(uMap,uRect,uTexel,vUv);${finish}
}`;
// The torso atlas includes static sleeve caps. Only the movable sleeve meshes
// own those pixels; clipping their source region prevents phantom extra arms.
const chibiTorsoFragment=`${sampling}
void main(){vec4 color=sampleFrame(uMap,uRect,uTexel,vUv);
 float halfWidth=.22+.28*(1.-smoothstep(.55,.66,vUv.y));
 color.a*=1.-smoothstep(halfWidth,halfWidth+.012,abs(vUv.x-.5));
 ${finish}
}`;
const headFragment=`${sampling}
uniform sampler2D uClosed,uOpen,uBlink;
uniform vec4 uClosedRect,uOpenRect,uBlinkRect,uMouthRegion,uEyeL,uEyeR;
uniform vec2 uClosedTexel,uOpenTexel,uBlinkTexel,uMouthCenter,uGaze,uEyeOpen,uBrowRaise,uBrowTilt;
uniform float uMouthEnabled,uMouthActive,uMouthHeight,uMouthWidth,uEyesEnabled,uBrowKnit,uBlush,uPuff,uHeadYaw;
uniform float uProceduralMouth,uSpeechOpen,uLipRound,uLipSmile,uFaceSmile,uClipHeadCorners,uBlinkEnabled,uBlinkWeight;
// A continuous small chibi mouth on blank original skin. No face/skin patches
// are swapped at A/O boundaries, so cheek colour and head alignment stay fixed.
vec4 chibiLips(vec4 color,vec2 p){
 vec2 q=(p-uMouthCenter)/uMouthRegion.zw;
 float open=uSpeechOpen,round=uLipRound,smile=clamp(uFaceSmile,-1.,1.);
 // V27: chibi scale needs a readable mouth already at small apertures, and an
 // open "a" spreads a little wider than a rounded "o".
 float width=mix(.16,.115,round)+uLipSmile*.025+.035*open*(1.-round);
 float height=.008+.30*pow(open,.62);
 float curve=(.03+.055*smile)*(pow(q.x/max(width,.01),2.)-.45);
 vec2 center=vec2(q.x,q.y-curve*(1.-open));
 float aa=max(fwidth(q.x),fwidth(q.y))*1.2;
 float line=1.-smoothstep(.012,.012+aa,abs(center.y));
 line*=1.-smoothstep(width-aa,width+aa,abs(q.x));
 float oval=length(center/vec2(width,height));
 float edgeAA=max(aa/height,.015);
 float inside=1.-smoothstep(1.-edgeAA,1.+edgeAA,oval);
 vec3 ink=vec3(.23,.095,.16),cavity=vec3(.29,.085,.14);
 float tongue=1.-smoothstep(.75,1.,length((center-vec2(0.,-height*.65))/vec2(width*.76,height*.7)));
 vec3 lips=mix(cavity,vec3(.92,.43,.49),tongue*.78);
 float rim=smoothstep(.82,1.,oval);lips=mix(lips,ink,rim*.7);
 float opening=smoothstep(.015,.10,open);
 float mask=mix(line,inside,opening);
 color.rgb=mix(color.rgb,mix(ink,lips,opening),mask*color.a);
 return color;
}
vec2 eyeWarp(vec2 p,vec4 r,float openness,float lift,float tilt){
 vec2 center=r.xy+r.zw*.5;
 float weight=regionMask(p,r,.16);
 vec2 q=mix(p,pinch(p,center,r,vec2(1.,.1+.9*openness)),weight);
 float iris=regionMask(q,vec4(center-r.zw*.29,r.zw*.58),.3);
 q-=uGaze*r.zw*vec2(.065,.08)*iris*openness;
 vec4 brow=vec4(r.x,r.y+r.w*.76,r.z,r.w*.42);
 float bw=regionMask(p,brow,.22);
 q.y-=(lift*r.w*.10+(p.x-center.x)*tilt*.16)*bw;
 q.x-=(center.x<.5?1.:-1.)*uBrowKnit*r.z*.035*bw;
 return q;
}
void main(){
 if(uClipHeadCorners>.5&&(vUv.y>.945||(vUv.y>.88&&abs(vUv.x-.52)>.20)))discard;
 vec2 sourceUv=vUv;
 if(uEyesEnabled>.5){
  vec4 faceBounds=vec4(min(uEyeL.x,uEyeR.x)-.08,min(uEyeL.y,uEyeR.y)-.23,max(uEyeL.x+uEyeL.z,uEyeR.x+uEyeR.z)-min(uEyeL.x,uEyeR.x)+.16,max(uEyeL.w,uEyeR.w)+.35);
  sourceUv.x-=uHeadYaw*.016*regionMask(sourceUv,faceBounds,.24);
  vec2 cheekL=uEyeL.xy+uEyeL.zw*vec2(.5,-.10),cheekR=uEyeR.xy+uEyeR.zw*vec2(.5,-.10);
  float puffL=1.-smoothstep(.35,1.,length((sourceUv-cheekL)/(uEyeL.zw*vec2(.6,.45))));
  float puffR=1.-smoothstep(.35,1.,length((sourceUv-cheekR)/(uEyeR.zw*vec2(.6,.45))));
  sourceUv.x+=(puffL-puffR)*uPuff*.006;
  sourceUv=eyeWarp(sourceUv,uEyeL,uEyeOpen.x,uBrowRaise.x,uBrowTilt.x);
  sourceUv=eyeWarp(sourceUv,uEyeR,uEyeOpen.y,uBrowRaise.y,uBrowTilt.y);
 }
 vec4 color=sampleFrame(uMap,uRect,uTexel,sourceUv);
 if(uBlinkEnabled>.5&&uBlinkWeight>0.){
  float eyeMask=max(regionMask(vUv,uEyeL,.14),regionMask(vUv,uEyeR,.14));
  color=blend(color,sampleFrame(uBlink,uBlinkRect,uBlinkTexel,vUv),eyeMask*smoothstep(.25,.85,uBlinkWeight));
 }
 if(uProceduralMouth>.5){color=chibiLips(color,sourceUv);}
 else if(uMouthEnabled>.5){
  vec4 lips=sampleFrame(uClosed,uClosedRect,uClosedTexel,sourceUv);
  if(uMouthActive>.5){vec2 q=pinch(sourceUv,uMouthCenter,uMouthRegion,vec2(uMouthWidth,uMouthHeight));lips=sampleFrame(uOpen,uOpenRect,uOpenTexel,q);}
  color=blend(color,lips,regionMask(sourceUv,uMouthRegion,.16));
 }
 if(uEyesEnabled>.5&&uBlush>0.){
  vec2 l=uEyeL.xy+uEyeL.zw*vec2(.5,-.12),r=uEyeR.xy+uEyeR.zw*vec2(.5,-.12);
  float cheeks=max(1.-smoothstep(.35,1.,length((vUv-l)/(uEyeL.zw*vec2(.55,.3)))),1.-smoothstep(.35,1.,length((vUv-r)/(uEyeR.zw*vec2(.55,.3)))));
  color.rgb=mix(color.rgb,vec3(1.,.30,.39),cheeks*uBlush*.16);
 }
 ${finish}
}`;

/** Synchronous, detached construction; loaded textures can be shared by parts. */
export function createLayeredAvatar(config,textures,{ownsTextures=false}={}){
  const def=definition(config),uniqueTextures=new Set(),sources=new Map();let pixels=0;
  for(const spec of def.frames){
    if(sources.has(spec.url))continue;
    const texture=textures instanceof Map?textures.get(spec.url):textures?.[spec.url];
    requireValue(texture?.isTexture,`图片 ${spec.url} 尚未加载。`);
    const image=texture.image??texture.source?.data,w=image?.naturalWidth||image?.width,h=image?.naturalHeight||image?.height;
    requireValue(Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&w<=LIMITS.edge&&h<=LIMITS.edge,`图片 ${spec.url} 的尺寸无效。`);
    if(!uniqueTextures.has(texture)){pixels+=w*h;uniqueTextures.add(texture);}
    requireValue(uniqueTextures.size<=LIMITS.textures&&pixels<=LIMITS.pixels,'分层图片超过纹理或像素预算。');
    texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;
    texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=false;texture.needsUpdate=true;
    sources.set(spec.url,{texture,w,h});
  }
  function setFrame(uniforms,key,spec){
    const source=sources.get(spec.url),prefix=`u${key}`;
    if(!uniforms[prefix]){uniforms[prefix]={value:source.texture};uniforms[`${prefix}Rect`]={value:new THREE.Vector4()};uniforms[`${prefix}Texel`]={value:new THREE.Vector2()};}
    uniforms[prefix].value=source.texture;uniforms[`${prefix}Rect`].value.set(...layeredRectToUv(spec.rect));uniforms[`${prefix}Texel`].value.set(1/source.w,1/source.h);
  }
  function material(spec,head=false){
    const uniforms={};setFrame(uniforms,'Map',spec);
    // Keep the generic map's public names compact and identical for each part.
    uniforms.uRect=uniforms.uMapRect;uniforms.uTexel=uniforms.uMapTexel;
    if(head){
      setFrame(uniforms,'Closed',def.patches.closed??spec);setFrame(uniforms,'Open',def.patches.open??spec);
      setFrame(uniforms,'Blink',def.patches.blink??spec);
      Object.assign(uniforms,{uMouthRegion:{value:new THREE.Vector4(...layeredRectToUv(def.mouthRegion??full))},uMouthCenter:{value:new THREE.Vector2(def.mouthCenter[0],1-def.mouthCenter[1])},
        uEyeL:{value:new THREE.Vector4(...layeredRectToUv(def.eyes?.left??full))},uEyeR:{value:new THREE.Vector4(...layeredRectToUv(def.eyes?.right??full))},
        uGaze:{value:new THREE.Vector2()},uEyeOpen:{value:new THREE.Vector2(1,1)},uBrowRaise:{value:new THREE.Vector2()},uBrowTilt:{value:new THREE.Vector2()},
        uMouthEnabled:{value:def.mouthRegion?1:0},uMouthActive:{value:0},uMouthHeight:{value:1},uMouthWidth:{value:1},uEyesEnabled:{value:def.eyes?1:0},uBrowKnit:{value:0},uBlush:{value:0},uPuff:{value:0},uHeadYaw:{value:0},
        uProceduralMouth:{value:def.proceduralMouth?1:0},uSpeechOpen:{value:0},uLipRound:{value:0},uLipSmile:{value:0},uFaceSmile:{value:.12},uClipHeadCorners:{value:config.face?.clipHeadCorners?1:0},uBlinkEnabled:{value:def.patches.blink?1:0},uBlinkWeight:{value:0}});
    }
    return new THREE.ShaderMaterial({uniforms,vertexShader,fragmentShader:head?headFragment:config.poseProfile==='chibi'&&spec.name==='torso'?chibiTorsoFragment:basicFragment,transparent:true,premultipliedAlpha:true,depthWrite:false,depthTest:true,side:THREE.DoubleSide,toneMapped:false});
  }
  const group=new THREE.Group();group.name='layered-2d-avatar';group.position.set(...def.position);
  const parts=new Map();
  for(const[name,spec]of def.parts){
    const joint=new THREE.Group();joint.name=`joint:${name}`;joint.position.set(...spec.position);joint.rotation.set(...spec.rotation);
    const articulated=/^(upperArm|forearm)[LR]$/.test(name)&&config.poseProfile==='chibi';
    const leg=/^leg[LR]$/.test(name)&&config.poseProfile==='chibi';
    const geometry=new THREE.PlaneGeometry(...spec.size,name==='torso'?24:articulated?10:leg?8:1,name==='torso'?32:articulated?20:leg?24:1);
    geometry.translate((.5-spec.pivot[0])*spec.size[0],(spec.pivot[1]-.5)*spec.size[1],0);
    if(spec.axisOffset){const p=geometry.attributes.position;for(let i=0;i<p.count;i++)p.setX(i,p.getX(i)+spec.axisOffset*p.getY(i)/spec.size[1]);}
    const mesh=new THREE.Mesh(geometry,material(spec,name==='head'));mesh.name=`part:${name}`;mesh.renderOrder=spec.order;mesh.frustumCulled=false;
    joint.add(mesh);parts.set(name,{joint,mesh,spec,...(articulated?{armRest:new Float32Array(geometry.attributes.position.array)}:{})});
  }
  for(const {joint,spec}of parts.values())(spec.parent?parts.get(spec.parent).joint:group).add(joint);
  // Each sleeve hangs from its upper-arm joint and is skinned every frame to the
  // solved upper-arm and forearm transforms, so the elbow bends one piece of
  // cloth instead of meeting two separate cards. The old arm cards stay as
  // invisible joints for directors, IK and hand/prop anchoring.
  const sleeves=[];
  if(def.sleeves){
    const {bodySize:[sw,sh],cuffSize:[cw,ch],top,cuffOverlap}=def.sleeves;
    for(const side of ['L','R']){
      const upper=parts.get('upperArm'+side),lower=parts.get('forearm'+side),hand=parts.get('hand'+side);
      const geometry=new THREE.PlaneGeometry(sw,sh,6,48);geometry.translate(0,top-sh/2,0);
      geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
      const body=new THREE.Mesh(geometry,material({name:'sleeve'+side,...def.sleeves[side].body}));
      body.name='part:sleeve'+side;body.renderOrder=lower.spec.order;body.frustumCulled=false;upper.joint.add(body);
      const cuffGeometry=new THREE.PlaneGeometry(cw,ch);cuffGeometry.translate(0,cuffOverlap-ch/2,0);
      const cuff=new THREE.Mesh(cuffGeometry,material({name:'cuff'+side,...def.sleeves[side].cuff}));
      cuff.name='part:cuff'+side;cuff.renderOrder=hand.spec.order+.5;cuff.frustumCulled=false;lower.joint.add(cuff);
      upper.mesh.visible=lower.mesh.visible=false;
      sleeves.push({upper,lower,hand,body,cuff,rest:new Float32Array(geometry.attributes.position.array),elbow:Math.abs(lower.spec.position[1])});
    }
  }
  const sleeveMatrix=new THREE.Matrix4(),sleevePoint=new THREE.Vector3();
  function skinSleeves(){
    for(const {upper,lower,hand,body,cuff,rest,elbow}of sleeves){
      const p=body.geometry.attributes.position,pu=upper.armProjection??1,pl=lower.armProjection??1,blend=.085;
      lower.joint.updateMatrix();sleeveMatrix.copy(lower.joint.matrix);
      for(let i=0;i<p.count;i++){
        const x=rest[i*3],y=rest[i*3+1],w=THREE.MathUtils.smoothstep(-y,elbow-blend,elbow+blend);
        if(w<=0){p.setXYZ(i,x,y*pu,0);continue;}
        sleevePoint.set(x,(y+elbow)*pl,0).applyMatrix4(sleeveMatrix);
        if(w>=1){p.setXYZ(i,sleevePoint.x,sleevePoint.y,sleevePoint.z);continue;}
        p.setXYZ(i,x+(sleevePoint.x-x)*w,y*pu+(sleevePoint.y-y*pu)*w,sleevePoint.z*w);
      }
      p.needsUpdate=true;body.geometry.computeBoundingBox();
      cuff.position.copy(hand.joint.position);cuff.position.z+=H*.004;
    }
  }
  const singingBody=config.poseProfile==='chibi'?createSingingLayeredBody({group,parts,height:def.height}):null;
  const danceBody=config.poseProfile==='chibi'?createDanceLayeredBody({group,parts,height:def.height}):null;
  const head=parts.get('head'),headUniforms=head.mesh.material.uniforms;
  const torso=parts.get('torso'),torsoPositions=torso.mesh.geometry.attributes.position,torsoRest=new Float32Array(torsoPositions.array);
  torsoPositions.setUsage(THREE.DynamicDrawUsage);
  const torsoUpperHeight=torso.spec.size[1]*torso.spec.pivot[1];
  // V30 neck: a skinned card in the torso joint, behind the torso (the collar covers its
  // foot) and the head (the chin covers its top). skinNeck() runs after every pose stage.
  let neck=null;
  if(def.neck){
    const {size:[nw,nh],position:[nx,ny,nz],anchor:[ax,ay]}=def.neck;
    const geometry=new THREE.PlaneGeometry(nw,nh,1,16);geometry.translate(nx,ny,nz);
    geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
    const mesh=new THREE.Mesh(geometry,material({name:'neck',...def.neck}));
    mesh.name='part:neck';mesh.renderOrder=def.neck.order;mesh.frustumCulled=false;torso.joint.add(mesh);
    let anchor=0,best=Infinity;
    for(let i=0;i<torsoPositions.count;i++){const d=Math.hypot(torsoRest[i*3]-ax,torsoRest[i*3+1]-ay);if(d<best){best=d;anchor=i;}}
    const headRest=new THREE.Matrix4().compose(new THREE.Vector3(...head.spec.position),new THREE.Quaternion().setFromEuler(new THREE.Euler(...head.spec.rotation)),new THREE.Vector3(1,1,1)).invert();
    neck={mesh,rest:new Float32Array(geometry.attributes.position.array),anchor,headRest,delta:new THREE.Matrix4(),point:new THREE.Vector3()};
  }
  function skinNeck(){
    if(!neck)return;
    const {mesh,rest,anchor,headRest,delta,point}=neck,[from,to]=def.neck.follow,p=mesh.geometry.attributes.position;
    head.joint.updateMatrix();delta.multiplyMatrices(head.joint.matrix,headRest);
    const dx=torsoPositions.getX(anchor)-torsoRest[anchor*3],dy=torsoPositions.getY(anchor)-torsoRest[anchor*3+1],dz=torsoPositions.getZ(anchor)-torsoRest[anchor*3+2];
    for(let i=0;i<p.count;i++){
      const x=rest[i*3],y=rest[i*3+1],z=rest[i*3+2],w=THREE.MathUtils.smoothstep(y,from,to);
      point.set(x,y,z).applyMatrix4(delta);
      p.setXYZ(i,x+dx+(point.x-x-dx)*w,y+dy+(point.y-y-dy)*w,z+dz+(point.z-z-dz)*w);
    }
    p.needsUpdate=true;
  }
  let torsoFold=0;
  function foldTorso(body={}){
    torsoFold=clamp(body.fold);
    const breathe=Number.isFinite(body.scaleY)?THREE.MathUtils.clamp(body.scaleY,.3,2):1;
    const projection=Number.isFinite(body.fold)?1:1-.1*Math.min(Math.abs(number(body.rx)),1.4);
    const vertical=(1-.78*torsoFold)*breathe*projection;
    for(let i=0;i<torsoPositions.count;i++){
      const offset=i*3,x=torsoRest[offset],y=torsoRest[offset+1],z=torsoRest[offset+2];
      if(y<=0){torsoPositions.setXYZ(i,x,y,z);continue;}
      const weight=THREE.MathUtils.smoothstep(y,0,Math.max(.0001,torsoUpperHeight));
      // A monotonic projection about the waist; upper vertices cannot fold
      // through one another. The skirt below this pivot is byte-for-byte fixed.
      torsoPositions.setXYZ(i,x*(1+.05*torsoFold*weight),y*vertical,z+H*.012*torsoFold*weight);
    }
    torsoPositions.needsUpdate=true;
  }
  function softenSleeves(){
    if(config.poseProfile!=='chibi')return;
    // The centres stay on the solved bones. Cross sections share the bend near
    // each joint, preserving overlap while the puffed sleeve compresses inside
    // the elbow. No sprites, texture patches or cached transforms are added.
    for(const side of ['L','R']){
      const upper=parts.get(`upperArm${side}`),lower=parts.get(`forearm${side}`),hand=parts.get(`hand${side}`);
      if(!upper?.armRest||!lower?.armRest)continue;
      const bend=1.65*Math.sin(lower.joint.rotation.z);
      for(const [part,child,isUpper]of [[upper,lower,true],[lower,hand,false]]){
        const p=part.mesh.geometry.attributes.position,rest=part.armRest,length=Math.abs(child.joint.position.y);
        for(let i=0;i<p.count;i++){
          const x=rest[i*3],y=rest[i*3+1]*(part.armProjection??1),z=rest[i*3+2],t=clamp(-y/length);
          const section=(isUpper?Math.pow(t,5):-Math.pow(1-t,5))*bend*.40;
          const bulge=Math.sin(Math.PI*t)*bend*(isUpper?.008:.006);
          p.setXYZ(i,Math.cos(section)*x+bulge,y+Math.sin(section)*x,z);
        }
        p.needsUpdate=true;part.mesh.geometry.computeBoundingBox();
      }
    }
  }
  // V27 secondary motion. Each spring follows the point the part would reach if
  // it were rigid (the hair hem, the tail fin, the skirt hem) and the lag becomes
  // an extra angle on top of whatever the pose already set. A still pose settles
  // back to the authored art; update() without dt (tests, paused snapshots)
  // never integrates, so repeated calls stay identical.
  const springs=def.secondary.map(spring=>({...spring,x:null,y:0,vx:0,vy:0,angle:0}));
  const springMatrix=new THREE.Matrix4(),springPoint=new THREE.Vector3(),springPivot=new THREE.Vector3();
  function springFrame(spring){
    const {joint}=parts.get(spring.part);
    springMatrix.copy(group.matrixWorld).invert().multiply(joint.matrixWorld);
    springPivot.set(0,0,0).applyMatrix4(springMatrix);springPoint.set(spring.tip[0],spring.tip[1],0).applyMatrix4(springMatrix);
    return {px:springPivot.x,py:springPivot.y,tx:springPoint.x,ty:springPoint.y};
  }
  function applySecondary(dt){
    group.updateMatrixWorld(true);
    for(const spring of springs){
      const {px,py,tx,ty}=springFrame(spring);
      // First frame, a skipped stretch (hidden tab) or a teleport: start rigid.
      if(spring.x===null||!(dt<=.1)||Math.hypot(tx-spring.x,ty-spring.y)>.45){spring.x=tx;spring.y=ty;spring.vx=spring.vy=0;spring.angle=0;}
      else if(dt>0){
        const steps=Math.ceil(dt*120),h=dt/steps,w=spring.omega,damping=2*spring.zeta*w;
        for(let i=0;i<steps;i++){
          spring.vx+=(w*w*(tx-spring.x)-damping*spring.vx)*h;spring.vy+=(w*w*(ty-spring.y)-damping*spring.vy)*h;
          spring.x+=spring.vx*h;spring.y+=spring.vy*h;
        }
        // Signed lag angle: cross product of the rigid direction and the trailing offset.
        const dx=tx-px,dy=ty-py,ox=spring.x-tx,oy=spring.y-ty,length=Math.max(.05,Math.hypot(dx,dy));
        // Soft saturation: a big swing eases into its limit instead of hitting a wall.
        spring.angle=spring.limit*Math.tanh(spring.gain*(dx*oy-dy*ox)/(length*length)/spring.limit);
      }
      if(spring.mode==='skirt'){bendSkirt(spring.angle);continue;}
      parts.get(spring.part).joint.rotation.z+=spring.angle;
    }
  }
  // The hem trails the waist; vertices above the waist and the waistband stay put.
  function bendSkirt(angle){
    if(!angle)return;
    for(let i=0;i<torsoPositions.count;i++){
      const y=torsoRest[i*3+1];if(y>=0)continue;
      const weight=THREE.MathUtils.smoothstep(-y,.04,.69);
      torsoPositions.setX(i,torsoPositions.getX(i)-angle*y*weight*weight);
    }
    torsoPositions.needsUpdate=true;
  }
  const geometries=new Set(),materials=new Set();
  // Props share the transparent render pass with sprites; otherwise an opaque
  // calculator would be painted over by the arm despite its renderOrder.
  const toon=(color,opacity=1)=>new THREE.MeshBasicMaterial({color,transparent:true,opacity,side:THREE.DoubleSide,depthWrite:false,toneMapped:false});
  function block(parent,name,size,position,color,rotation=0){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size),toon(color));mesh.name=name;mesh.position.set(...position);mesh.rotation.z=rotation;mesh.renderOrder=20;parent.add(mesh);return mesh;
  }
  function shape(parent,name,points,color){
    const path=new THREE.Shape();points.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath();
    const mesh=new THREE.Mesh(new THREE.ShapeGeometry(path),toon(color));mesh.name=name;mesh.renderOrder=22;parent.add(mesh);return mesh;
  }
  const H=def.height,props=new Map();
  function prop(name,parentName,position){
    const setting=config.props?.[name]??{},node=new THREE.Group();node.name=`prop:${name}`;node.visible=false;
    node.position.set(...vector(setting.position,3,`${name}.position`,position));
    const parent=setting.parent??setting.anchor??parentName;(parts.get(parent)?.joint??group).add(node);
    node.scale.setScalar(Number.isFinite(setting.scale)?THREE.MathUtils.clamp(setting.scale,.05,4):1);
    props.set(name,{group:node,enabled:setting.enabled!==false,basePosition:node.position.clone(),items:[]});return node;
  }
  const microphone=prop('microphone','handR',[0,-H*.024,H*.005]);
  // Small authored stage prop. The palm hides the middle of the handle while
  // the grille remains visible below the lips. No duplicate painted hand.
  function micCylinder(name,radius,height,y,color){
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,height,20),toon(color));
    mesh.name=name;mesh.position.y=y;microphone.add(mesh);return mesh;
  }
  micCylinder('microphone-handle',H*.0085,H*.080,H*.012,'#15384b');
  micCylinder('microphone-collar',H*.0105,H*.010,H*.050,'#d3b774');
  micCylinder('microphone-bottom',H*.009,H*.006,-H*.028,'#8ab4bb');
  const grille=new THREE.Mesh(new THREE.SphereGeometry(H*.018,24,16),toon('#8fa9b5'));
  grille.name='microphone-grille';grille.position.y=H*.064;grille.scale.y=1.18;microphone.add(grille);
  for(let i=-2;i<=2;i++){
    const width=H*.030*Math.sqrt(1-(i*.28)**2);
    block(microphone,`microphone-grille-line-${i}`,[width,H*.0013,H*.001],[0,H*(.064+i*.006),H*.0175],'#34566b');
  }
  block(microphone,'microphone-shine',[H*.0015,H*.043,H*.001],[H*.004,H*.015,H*.0085],'#4e788a');
  const led=new THREE.Mesh(new THREE.CircleGeometry(H*.002,10),toon('#99eadf'));
  led.name='microphone-led';led.position.set(0,H*.035,H*.0086);microphone.add(led);
  const calculator=prop('calculator','handL',[0,-H*.028,H*.025]);
  block(calculator,'calculator-body',[H*.073,H*.105,H*.012],[0,0,0],'#587b91');
  block(calculator,'calculator-display',[H*.054,H*.022,H*.002],[0,H*.027,H*.008],'#cde8d7');
  for(let i=0;i<12;i++){const button=block(calculator,`calculator-key-${i}`,[H*.014,H*.012,H*.003],[(i%3-1)*H*.019,-H*.003-Math.floor(i/3)*H*.018,H*.009],i===11?'#efb58b':'#edf3ee');props.get('calculator').items.push(button);}
  // Meal props (V30 干饭): a big stainless bowl held in both hands (meal-bowl.js); the
  // chibi retarget seats it in front of her chest and orders it around her face.
  // The V26 chopsticks stay defined but the meal no longer shows them.
  const bowl=prop('bowl',null,[0,0,0]);bowl.add(buildMealBowl().root);
  const chopsticks=prop('chopsticks','handR',[0,-H*.022,H*.012]);
  for(const [i,x]of [[0,-H*.0035],[1,H*.0035]].entries()){
    const stick=block(chopsticks,`chopstick-${i}`,[H*.0055,H*.078,H*.003],[x[1]*1.4,-H*.032,0],'#a8703f');stick.rotation.z=(i?-1:1)*.025;
    block(chopsticks,`chopstick-tip-${i}`,[H*.0045,H*.014,H*.003],[x[1],-H*.068,0],'#e2c39a');
  }
  const rice=new THREE.Mesh(new THREE.SphereGeometry(H*.0095,14,10),toon('#fffdf6'));rice.name='chopsticks-rice';rice.position.set(0,-H*.074,H*.004);rice.renderOrder=23;chopsticks.add(rice);props.get('chopsticks').items.push(rice);
  // V29 递咖啡: a small white mug with the room's blue wave band, coffee and a little steam.
  // Its origin is the bottom centre. update() seats it between the palms holding it, or on
  // its spot on the desk (coffeeSpots in chibi-retarget.js); layers are kept apart in depth.
  const coffee=prop('coffee',null,[0,0,0]),coffeeScale=coffee.scale.x;
  {
    const w=COFFEE.width/2,h=COFFEE.height,ink='#34405a',side=y=>w*(.9+.1*y/h),corner=.035;
    const layer=(mesh,z)=>{mesh.position.z=z;return mesh;};
    const outline=m=>{
      const foot=side(0)-corner,points=[];
      for(let i=0;i<=6;i++){const y=h-(h-corner)*i/6;points.push([-side(y)-m,y]);}
      for(let i=1;i<=6;i++){const a=Math.PI*(1+i/12);points.push([-foot+Math.cos(a)*(corner+m),corner+Math.sin(a)*(corner+m)]);}
      for(let i=0;i<=6;i++){const a=Math.PI*(-.5+i/12);points.push([foot+Math.cos(a)*(corner+m),corner+Math.sin(a)*(corner+m)]);}
      for(let i=1;i<=6;i++){const y=corner+(h-corner)*i/6;points.push([side(y)+m,y]);}
      return points;
    };
    const ring=(cx,cy,outer,inner)=>[...Array.from({length:13},(_,i)=>{const a=-1.25+2.5*i/12;return [cx+Math.cos(a)*outer,cy+Math.sin(a)*outer];}),
      ...Array.from({length:13},(_,i)=>{const a=1.25-2.5*i/12;return [cx+Math.cos(a)*inner,cy+Math.sin(a)*inner];})];
    const oval=(cx,cy,rx,ry)=>Array.from({length:24},(_,i)=>[cx+rx*Math.cos(i/24*Math.PI*2),cy+ry*Math.sin(i/24*Math.PI*2)]);
    layer(shape(coffee,'coffee-handle-ink',ring(w-.01,h*.5,.08,.034),ink),-.005);
    layer(shape(coffee,'coffee-handle',ring(w-.01,h*.5,.072,.042),'#f6f2ea'),-.004);
    layer(shape(coffee,'coffee-ink',outline(.008),ink),-.003);
    shape(coffee,'coffee-mug',outline(0),'#fdfaf3');
    layer(shape(coffee,'coffee-shade',[...Array.from({length:7},(_,i)=>{const y=corner+(h-corner)*i/6;return [side(y)-.045,y];}),...Array.from({length:7},(_,i)=>{const y=h-(h-corner)*i/6;return [side(y),y];})],'#e9e2d6'),.0005);
    const low=h*.3,high=h*.46;
    layer(shape(coffee,'coffee-wave',[[-side(low),low],[side(low),low],...Array.from({length:13},(_,i)=>{const x=side(high)*(1-2*i/12);return [x,high+.011*Math.sin(x/w*Math.PI*2.5)];})],'#4f86c6'),.001);
    layer(shape(coffee,'coffee-rim-ink',oval(0,h,w+.012,.04),ink),.002);
    layer(shape(coffee,'coffee-rim',oval(0,h,w+.004,.032),'#f6f1e8'),.003);
    layer(shape(coffee,'coffee-drink',oval(0,h+.004,w-.018,.021),'#6a3d20'),.004);
    layer(shape(coffee,'coffee-crema',oval(-.025,h+.008,.05,.008),'#a8744a'),.005);
    // Three thin wisps; update() makes them rise and fade on the director clock.
    for(let i=0;i<3;i++){
      const wisp=[],path=k=>.012*Math.sin(k/8*Math.PI*1.6+i),half=k=>.012*(1-.6*k/8);
      for(let k=0;k<=8;k++)wisp.push([path(k)-half(k),.11*k/8]);
      for(let k=8;k>=0;k--)wisp.push([path(k)+half(k),.11*k/8]);
      props.get('coffee').items.push(layer(shape(coffee,`coffee-steam-${i}`,wisp,'#e3eef7'),.007));
    }
  }
  const letter=prop('letter','handL',[H*.015,-H*.025,H*.028]);
  // The hand anchor sits in the lower third of the sheet, leaving the written
  // area above the fingers. A small folded corner is not an envelope flap.
  const paperLeft=-H*.056,paperRight=H*.056,paperBottom=-H*.035,paperTop=H*.115,corner=H*.017;
  shape(letter,'letter-paper',[[paperLeft,paperBottom],[paperRight,paperBottom],[paperRight,paperTop-corner],[paperRight-corner,paperTop],[paperLeft,paperTop]],'#fff1da');
  shape(letter,'letter-fold',[[paperRight-corner,paperTop],[paperRight,paperTop-corner],[paperRight-corner,paperTop-corner]],'#d8c1a5').position.z=H*.003;
  const lineWidths=[.043,.074,.067,.076,.055,.064];
  lineWidths.forEach((width,i)=>block(letter,`letter-text-${i}`,[H*width,H*(i===0?.0033:.0025),H*.0006],
    [paperLeft+H*.013+H*width*.5,paperTop-H*(.028+i*.017),H*.002],i===0?'#77786e':'#9d9b8b'));
  const money=prop('money','handL',[H*.012,-H*.02,H*.032]);
  for(let i=0;i<5;i++){
    const note=new THREE.Group();note.name=`banknote-${i}`;money.add(note);note.position.set(i*H*.004,i*H*.003,i*H*.002);note.rotation.z=(i-2)*.055;
    block(note,'paper-note',[H*.105,H*.051,H*.001],[0,0,0],i%2?'#bddfc0':'#b6d5be');
    block(note,'note-stripe',[H*.073,H*.003,H*.001],[0,-H*.014,H*.001],'#64977e');
    const seal=new THREE.Mesh(new THREE.CircleGeometry(H*.013,20),toon('#81b49a'));seal.position.z=H*.002;seal.renderOrder=23;note.add(seal);props.get('money').items.push(note);
  }
  const box=prop('box',null,[H*.23,H*.055,H*.04]);
  block(box,'cardboard-box',[H*.17,H*.11,H*.11],[0,0,0],'#b99067');
  block(box,'box-tape',[H*.025,H*.112,H*.113],[0,0,H*.001],'#dec495');
  const desk=prop('desk',null,[0,H*.48,H*.08]);
  const deskWidth=H*.58,deskDepth=H*.09,deskThickness=H*.026;
  const tabletop=block(desk,'desk-top',[deskWidth,deskThickness,deskDepth],[0,0,0],'#98745b');
  const deskEdge=block(desk,'desk-front-edge',[deskWidth+.006,deskThickness*.42,H*.005],[0,-deskThickness*.30,deskDepth*.5+.002],'#4c4141');
  for(const surface of [tabletop,deskEdge]){surface.userData.restY=surface.position.y;props.get('desk').items.push(surface);}
  const deskGround=number(config.props?.desk?.groundY,-def.position[1]);
  const legBottom=(deskGround-desk.position.y)/desk.scale.y,legTop=-deskThickness*.5,legHeight=Math.max(H*.04,legTop-legBottom);
  for(const side of [-1,1])for(const depth of [-1,1]){
    block(desk,`desk-leg-${depth>0?'front':'rear'}-${side<0?'L':'R'}`,[H*.016,legHeight,H*.016],
      [side*deskWidth*.43,legTop-legHeight*.5,depth*deskDepth*.34],depth>0?'#5b4c48':'#443d3e');
  }
  // V27 contact shadow (config.contactShadow): a soft ellipse under the soles,
  // sized from both shoes and fading while the feet are off the floor. It sits
  // behind every part, so the desk front still hides it at the desk.
  let contactShadow=null;
  if(config.contactShadow&&parts.has('legL')&&parts.has('legR')){
    const setting=config.contactShadow,opacity=clamp(number(setting.opacity,.22),0,.6);
    const shadowMaterial=new THREE.ShaderMaterial({uniforms:{uOpacity:{value:opacity},uColor:{value:new THREE.Color(setting.color??'#071a2c')}},vertexShader,
      fragmentShader:`varying vec2 vUv;uniform float uOpacity;uniform vec3 uColor;
void main(){vec2 q=vUv*2.-1.;float d=length(q);vec4 color=vec4(uColor,uOpacity*(1.-smoothstep(.18,1.,d))*(1.-smoothstep(.55,1.,abs(q.y))*.4));${finish}
}`,transparent:true,premultipliedAlpha:true,depthWrite:false,depthTest:true,toneMapped:false});
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),shadowMaterial);mesh.name='effect:contact-shadow';mesh.renderOrder=-5;mesh.frustumCulled=false;group.add(mesh);
    contactShadow={mesh,opacity,height:clamp(number(setting.height,.13),.02,.6),spread:clamp(number(setting.spread,1.3),1,3),fade:clamp(number(setting.fade,.12),.02,1),rest:null};
  }
  const shadowBox=new THREE.Box3();
  function placeContactShadow(){
    if(!contactShadow)return;
    group.updateMatrixWorld(true);
    const inverse=springMatrix.copy(group.matrixWorld).invert(),feet=['legL','legR'].map(key=>shadowBox.setFromObject(parts.get(key).mesh).clone().applyMatrix4(inverse));
    const left=Math.min(...feet.map(b=>b.min.x)),right=Math.max(...feet.map(b=>b.max.x)),sole=Math.min(...feet.map(b=>b.min.y));
    contactShadow.rest??=sole;
    const {mesh,height,spread,fade,opacity}=contactShadow,lift=Math.max(0,sole-contactShadow.rest);
    mesh.position.set((left+right)/2,contactShadow.rest-height*.08,-.3);mesh.scale.set((right-left)*spread,height,1);
    mesh.material.uniforms.uOpacity.value=opacity*clamp(1-lift/fade);
  }
  const faceOrder=head.mesh.renderOrder;
  for(const key of ['forearmL','forearmR'])if(parts.has(key))parts.get(key).mesh.renderOrder=Math.max(parts.get(key).spec.order,faceOrder+.25);
  const heldOrder=Math.max(faceOrder,...['forearmL','forearmR'].map(key=>parts.get(key)?.mesh.renderOrder??0))+.5;
  for(const key of ['handL','handR'])if(parts.has(key))parts.get(key).mesh.renderOrder=Math.max(parts.get(key).spec.order,heldOrder+.5);
  for(const[name,prop]of props){
    const order=number(config.props?.[name]?.renderOrder??config.props?.[name]?.order,['calculator','letter','money','microphone','chopsticks','coffee'].includes(name)?heldOrder:['desk','bowl'].includes(name)?heldOrder+1:7);
    prop.group.traverse(item=>{if(item.isMesh)item.renderOrder=order;});
  }
  // A mug in her hands is drawn over the face; one standing on the desk goes behind her
  // head, so it never covers her face when she lies on the desk.
  const coffeeOrders=(held=>[held,Math.min(held,faceOrder-.5)])(coffee.getObjectByName('coffee-mug').renderOrder);
  let coffeeOrder=coffeeOrders[0];
  const spout=new THREE.Group();spout.name='effect:spout';head.joint.add(spout);
  spout.position.set(...vector(config.effects?.spout?.position,3,'spout.position',[0,head.spec.size[1]*head.spec.pivot[1]*.91,H*.012]));
  const particleGeometry=new THREE.SphereGeometry(1,6,4),particles=[];
  for(let i=0;i<LIMITS.particles;i++){
    const particle=new THREE.Mesh(particleGeometry,toon(i%3?'#8be0ef':'#e4fbff',0));particle.visible=false;particle.name=`water-${i}`;particle.renderOrder=30;spout.add(particle);particles.push(particle);
  }
  const effects=new Map();
  for(const name of ['sweat','anger','tears','sleepZ']){
    const effect=new THREE.Group();effect.name=`effect:${name}`;effect.visible=false;effect.position.set((name==='anger'?-.36:.36)*head.spec.size[0],head.spec.size[1]*head.spec.pivot[1]*.55,H*.023);head.joint.add(effect);effects.set(name,effect);
    if(name==='anger'){
      for(let i=0;i<4;i++)block(effect,'anger-mark',[H*.006,H*.035,H*.001],[Math.cos(i*Math.PI/2)*H*.017,Math.sin(i*Math.PI/2)*H*.017,0],'#d97b84',i*Math.PI/2+.5);
    }else if(name==='sleepZ'){
      for(const[y,rotation]of [[H*.015,0],[0,.65],[-H*.015,0]])block(effect,'sleep-z',[H*.035,H*.005,H*.001],[0,y,0],'#a8c5d7',rotation);
    }else{
      shape(effect,`${name}-drop`,[[0,H*.025],[-H*.011,-H*.012],[0,-H*.02],[H*.011,-H*.012]],'#8bd8ec');
    }
  }
  // V28 comic symbols over the head (dance review 2026-11-05: on a phone screen a chibi's
  // feeling reads from these first). Flat shapes like the effects above; they float gently.
  const headW=head.spec.size[0],headTop=head.spec.size[1]*head.spec.pivot[1];
  const symbol=(name,x,y)=>{const effect=new THREE.Group();effect.name=`effect:${name}`;effect.visible=false;effect.position.set(x*headW,y*headTop,H*.024);effect.userData.float={baseY:y*headTop,seed:effects.size*1.7,size:1.6};head.joint.add(effect);effects.set(name,effect);return effect;};
  const ellipse=(parent,name,cx,cy,rx,ry,tilt,color)=>shape(parent,name,Array.from({length:16},(_,i)=>{const t=i/16*Math.PI*2,x=rx*Math.cos(t),y=ry*Math.sin(t);return [cx+x*Math.cos(tilt)-y*Math.sin(tilt),cy+x*Math.sin(tilt)+y*Math.cos(tilt)];}),color);
  const star=(parent,cx,cy,r)=>{const k=r*.3;shape(parent,'sparkle-star',[[cx,cy+r],[cx+k,cy+k],[cx+r,cy],[cx+k,cy-k],[cx,cy-r],[cx-k,cy-k],[cx-r,cy],[cx-k,cy+k]],'#ffe066');};
  const heart=(parent,cx,cy,s)=>shape(parent,'heart',Array.from({length:24},(_,i)=>{const t=i/24*Math.PI*2;return [cx+s*16*Math.sin(t)**3/17,cy+s*(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))/17];}),'#ff6b9a');
  const note=(parent,cx,cy,s)=>{ellipse(parent,'note-head',cx,cy,s*.65,s*.48,.45,'#7fd3ff');block(parent,'note-stem',[s*.22,s*2.2,H*.001],[cx+s*.55,cy+s*1.1,0],'#7fd3ff');shape(parent,'note-flag',[[cx+s*.45,cy+s*2.2],[cx+s*1.45,cy+s*1.4],[cx+s*1.25,cy+s*1.1],[cx+s*.45,cy+s*1.7]],'#7fd3ff');};
  {
   // ?: a thick hook ending at the bottom centre, a stem and a dot.
   const mark=symbol('question',.40,.80),ro=H*.016,ri=H*.0095,cy=H*.014,turn=i=>Math.PI*(.8-1.3*i/12);
   shape(mark,'question-hook',[...Array.from({length:13},(_,i)=>[ro*Math.cos(turn(i)),cy+ro*Math.sin(turn(i))]),...Array.from({length:13},(_,i)=>[ri*Math.cos(turn(12-i)),cy+ri*Math.sin(turn(12-i))])],'#ff9f43');
   block(mark,'question-stem',[ro-ri,H*.009,H*.001],[0,cy-(ro+ri)/2-H*.0045,0],'#ff9f43');ellipse(mark,'question-dot',0,cy-ro-H*.016,H*.0042,H*.0042,0,'#ff9f43');
   const sparkle=symbol('sparkle',-.46,.72);star(sparkle,0,0,H*.016);star(sparkle,H*.022,H*.015,H*.009);star(sparkle,-H*.017,-H*.015,H*.007);
   const hearts=symbol('hearts',-.44,.64);heart(hearts,0,0,H*.012);heart(hearts,H*.022,H*.018,H*.008);
   const notes=symbol('notes',.48,.70);note(notes,0,0,H*.010);note(notes,H*.026,H*.014,H*.0075);
  }
  let effectClock=0;
  group.traverse(item=>{if(item.geometry)geometries.add(item.geometry);if(item.material)materials.add(item.material);});
  let disposed=false,speaking=false,expressionId=def.expressions.has(config.expression??'E01')?(config.expression??'E01'):def.expressions.keys().next().value;
  let pose={},speech={open:0,round:0,smile:0,closure:0,energy:0,emphasis:0},activeParticles=0;
  const handStyles={left:'neutral',right:'neutral'},handGeometry=new Map();
  const neutralHandGeometry=Object.fromEntries(['left','right'].map(side=>[side,parts.get(side==='left'?'handL':'handR')?.mesh.geometry]));
  const activeExpression=()=>def.expressions.get(expressionId);
  function expression(value){
    if(!def.expressions.has(value))return false;expressionId=value;
    const current=activeExpression();setFrame(headUniforms,'Map',current);
    setFrame(headUniforms,'Closed',current.closedMouth??current);return true;
  }
  function applySpeech(){
    const open=speaking?clamp(speech.open)*(1-clamp(speech.closure)):0,round=clamp(speech.round),roundSource=round>.55&&def.patches.openRound;
    if(def.patches.open)setFrame(headUniforms,'Open',roundSource||def.patches.open);
    const current=activeExpression();
    setFrame(headUniforms,'Closed',speaking?(def.patches.closed??current.closedMouth??current):(current.closedMouth??current));
    headUniforms.uMouthActive.value=(def.proceduralMouth||def.patches.open)&&def.mouthRegion&&open>.015?1:0;
    headUniforms.uSpeechOpen.value=open;
    headUniforms.uLipRound.value=round;headUniforms.uLipSmile.value=clamp(speech.smile);
    headUniforms.uMouthHeight.value=.075+.925*open;
    headUniforms.uMouthWidth.value=roundSource?1+.12*clamp(speech.smile):.98-.25*round+.16*clamp(speech.smile);
  }
  function handFrame(side,style){
    const part=parts.get(side==='left'?'handL':'handR');if(!part)return;
    const variant=def.handFrames.get(style)?.[side];
    handStyles[side]=variant?style:'neutral';setFrame(part.mesh.material.uniforms,'Map',variant??part.spec);
    if(!variant||(!variant.size&&!variant.pivot)){part.mesh.geometry=neutralHandGeometry[side];return;}
    const key=`${style}:${side}`;
    if(!handGeometry.has(key)){
      const size=variant.size??part.spec.size,pivot=variant.pivot??part.spec.pivot;
      const geometry=new THREE.PlaneGeometry(...size);geometry.translate((.5-pivot[0])*size[0],(pivot[1]-.5)*size[1],0);
      handGeometry.set(key,geometry);geometries.add(geometry);
    }
    part.mesh.geometry=handGeometry.get(key);
  }
  function selectHands(){
    const id=pose.actionId;
    let left='neutral',right='neutral';
    if(['wave','goodbye','desk_slap'].includes(id))right='open';
    if(id==='spout')left=right='open';
    if(id==='face_cover')left=right='cover';
    if(id==='rub_eyes')right='grip';
    if(id==='calculator'){left='grip';right='point';}
    if(id==='count_money')left=right='grip';
    if(id==='eat')left=right='grip';
    if(id==='serve_coffee'){if(clamp(pose.props?.coffee?.gripL)>.6)left='grip';if(clamp(pose.props?.coffee?.gripR)>.6)right='grip';}
    if(['cheer','shy_sway'].includes(id))left=right='grip';
    if(id==='ponder')right='grip';
    if(['present','shrug','stretch'].includes(id))left=right='open';
    if(['read_letter','opening'].includes(id)&&pose.props?.letter?.visible)left=right='grip';
    if(isHandStyle(pose.hands?.left))left=pose.hands.left;
    if(isHandStyle(pose.hands?.right))right=pose.hands.right;
    if(['singing','comedy'].includes(pose.performanceKind)&&pose.props?.microphone?.visible){if(pose.props.microphone.hand==='left')left='grip';else right='grip';}
    handFrame('left',left);handFrame('right',right);
  }
  function transform(partName,input={}){
    const node=parts.get(partName);if(!node)return;
    const {joint,spec}=node;
    node.singingBasePosition=null;
    node.armProjection=1;
    const rx=clamp(input.rx,-Math.PI,Math.PI),ry=clamp(input.ry,-Math.PI,Math.PI);
    // Flat artwork cannot rotate edge-on. Keep exact Z articulation; represent
    // out-of-plane angles with bounded foreshortening and depth/height hints.
    joint.position.set(spec.position[0]+(clamp(input.x,-2,2)+(partName==='head'?0:Math.sin(ry)*.008))*H,
      spec.position[1]+(clamp(input.y,-2,2)-(partName==='head'?0:Math.sin(rx)*.008))*H,
      spec.position[2]+(clamp(input.z,-2,2)-Math.sin(rx)*.025)*H);
    joint.rotation.set(spec.rotation[0],spec.rotation[1],spec.rotation[2]+clamp(input.rz,-Math.PI,Math.PI));
    const breathe=Number.isFinite(input.scaleY)?THREE.MathUtils.clamp(input.scaleY,.3,2):1;
    // Torso descendants (head, legs and arms) must never inherit cloth folding
    // or breathing squash. The upper torso mesh owns those deformations.
    if(partName==='torso')joint.scale.set(1,1,1);
    else joint.scale.set(1-.07*Math.min(Math.abs(ry),1.4),breathe*(1-.1*Math.min(Math.abs(rx),1.4)),1);
  }
  // The mug stands where it rests (its spot on the desk, or under the desk while it is being
  // fetched) and moves with the palms gripping it, weighted towards the hand(s) in contact;
  // it never tilts. With no desk on screen only a mug in a hand is shown; with no painted
  // desk front to hide the fetch (rehearsal view) it grows out of her hand instead.
  function placeCoffee(input){
    const held=clamp(input.held),desk=pose.atDesk===true||pose.props?.desk?.visible===true;
    if(held<=0&&!desk){coffee.visible=false;return;}
    group.updateMatrixWorld(true);
    const deskTop=props.get('desk').group.localToWorld(new THREE.Vector3(0,H*.013,0)).y;
    const scale=THREE.MathUtils.clamp(number(input.scale,1),.5,1.5)*(pose.atDesk!==true&&input.onDesk!==true?Math.max(.001,clamp(number(input.appear,1))):1);
    const spots=coffeeSpots({group,deskTop,chest:torso.joint.getWorldPosition(new THREE.Vector3()).y,desk});
    const target=(input.onDesk===true&&desk?spots.desk:spots.under).clone();
    const contact=[['L',input.gripL,-1],['R',input.gripR,1]].map(([side,grip,sign])=>({side,sign,weight:THREE.MathUtils.smoothstep(clamp(grip),.9,1)})).filter(hand=>hand.weight>0&&parts.has('hand'+hand.side));
    const total=contact.reduce((sum,hand)=>sum+hand.weight,0);
    if(held>0&&total>0){
      const anchor=new THREE.Vector3();
      for(const {side,sign,weight}of contact){
        const {mesh}=parts.get('hand'+side);mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox;
        const palm=mesh.localToWorld(new THREE.Vector3((b.min.x+b.max.x)/2,THREE.MathUtils.lerp(b.max.y,b.min.y,.42),0));
        anchor.addScaledVector(palm.add(new THREE.Vector3(sign*(COFFEE.width*scale/2+COFFEE.gap),-COFFEE.grip*scale,0)),weight/total);
      }
      target.lerp(anchor,held);
    }
    coffee.position.copy(coffee.parent.worldToLocal(target));coffee.scale.setScalar(coffeeScale*scale);
    const order=coffeeOrders[held>0?0:1];
    if(order!==coffeeOrder){coffeeOrder=order;coffee.traverse(item=>{if(item.isMesh)item.renderOrder=order;});}
    // Steam rises and fades on the director clock, so OBS and offline review see the same wisps.
    const steam=clamp(input.steam),clock=Number.isFinite(pose.time)?pose.time:effectClock;
    props.get('coffee').items.forEach((wisp,i)=>{
      const rise=(clock*.45+i/3)%1;wisp.visible=steam>0;
      wisp.position.set((i-1)*.045+Math.sin(clock*1.4+i*2.1)*.008,COFFEE.height+.02+rise*.07,wisp.position.z);
      wisp.scale.set(1+.4*rise,.75+.5*rise,1);wisp.material.opacity=steam*.85*Math.sin(Math.PI*rise);
    });
  }
  function propScreenTilt(node,targetAngle){
    // Cancel accumulated arm/wrist roll, including its nonuniform 2D scale.
    // Only orientation changes: the hand-relative grip position stays intact.
    node.parent.updateWorldMatrix(true,false);
    const e=node.parent.matrixWorld.elements,a=e[0],b=e[1],c=e[4],d=e[5],det=a*d-b*c;
    if(Math.abs(det)<1e-8){node.rotation.z=0;return;}
    const x=-Math.sin(targetAngle),y=Math.cos(targetAngle);
    node.rotation.z=Math.atan2(-(d*x-c*y)/det,(-b*x+a*y)/det);
  }
  const capabilities=Object.freeze({layered2d:true,full3d:false,independentArms:['upperArmL','upperArmR','forearmL','forearmR','handL','handR'].every(k=>parts.has(k)),independentLegs:parts.has('legL')&&parts.has('legR'),tail:parts.has('tail'),rearHair:parts.has('rearHair'),mouthOpen:!!((def.proceduralMouth||def.patches.open)&&def.mouthRegion),mouthRound:def.proceduralMouth||!!def.patches.openRound,expressions:def.expressions.size,props:true,spout:true});
  const warnings=['这是独立图层与关节组成的 2D rig，不是 Live2D moc3，也不是可自由转身的 3D 模型。'];
  if(!capabilities.mouthOpen)warnings.push('缺少对齐的开口图块或嘴部区域，未启用语音口型。');
  if(!capabilities.independentArms)warnings.push('手臂图层不完整，对应关节动作不会伪装为已绑定。');
  const actor={group,parts,props,capabilities,warnings,
    metadata:Object.freeze({mode:'layered-2d-rig',height:H,parts:[...parts.keys()],expressions:[...def.expressions.keys()],textureCount:uniqueTextures.size,texturePixels:pixels}),
    setPose(value={}){const wasSinging=['singing','comedy'].includes(pose.performanceKind);pose=value&&typeof value==='object'?value:{};if(wasSinging&&!['singing','comedy'].includes(pose.performanceKind)&&typeof pose.speaking!=='boolean')actor.setSpeaking(false);if(pose.expressionId)expression(pose.expressionId);if(typeof pose.speaking==='boolean'||pose.chewing===true)actor.setSpeaking(pose.speaking===true||pose.chewing===true);if(pose.mouth)actor.setSpeechFrame(pose.mouth);},
    setExpression:expression,
    // For offline tools that solve the arms themselves after update() (the V16 theatre
    // films): set armProjection as chibi-retarget.js does, then refit sleeves and cuffs.
    refreshSleeves(){softenSleeves();skinSleeves();},
    setMood(value){return expression(config.moods?.[value]??EMOTION_TO_EXPRESSION[value]??'E01');},
    setSpeaking(value){speaking=!!value;if(!speaking)for(const key in speech)speech[key]=0;applySpeech();},
    setSpeechFrame(value={}){for(const key in speech)speech[key]=clamp(value?.[key]??(key==='open'?value?.openness:0));applySpeech();},
    setMouth(value){actor.setSpeechFrame({open:value,energy:value});},
    update(dt=0){
      if(disposed)return;
      for(const[key,part]of Object.entries(aliases))transform(part,pose[key]);
      foldTorso(pose.body);
      selectHands();
      // A small depth hint makes a neck-pivot nod readable in an orthographic
      // 2D camera. It never moves the entire card or replaces director angles.
      head.joint.position.y-=(clamp(pose.head?.rx,-1,1)*.018+clamp(pose.headDrop)*.014)*H;
      head.joint.position.x+=Math.sin(clamp(pose.head?.ry,-1,1))*.012*H;
      headUniforms.uHeadYaw.value=clamp(pose.head?.ry,-1.2,1.2);
      const eyes=pose.eyes??{},blink=clamp(eyes.blink);
      headUniforms.uBlinkWeight.value=blink;
      const rest=activeExpression().eyeRest;
      const eyeOpening=(value,baseline)=>Math.min(baseline>.02?clamp(number(value,baseline)/baseline):1,1-blink);
      headUniforms.uEyeOpen.value.set(eyeOpening(eyes.openL,rest[0]),eyeOpening(eyes.openR,rest[1]));
      headUniforms.uGaze.value.set(clamp(eyes.gazeX,-1,1),clamp(eyes.gazeY,-1,1));
      headUniforms.uBrowRaise.value.set(clamp(pose.brows?.raiseL,-1,1),clamp(pose.brows?.raiseR,-1,1));
      headUniforms.uBrowTilt.value.set(clamp(pose.brows?.tiltL,-1,1),clamp(pose.brows?.tiltR,-1,1));
      headUniforms.uBrowKnit.value=clamp(pose.brows?.knit);headUniforms.uBlush.value=clamp(pose.cheeks?.blush);headUniforms.uPuff.value=clamp(pose.cheeks?.puff);
      headUniforms.uFaceSmile.value=clamp(pose.faceSmile??.12,-1,1);
      for(const[name,prop]of props){const input=pose.props?.[name]??{};prop.group.visible=prop.enabled&&input.visible===true;prop.group.position.copy(prop.basePosition);prop.group.rotation.set(0,0,0);}
      props.get('chopsticks').items[0].visible=clamp(pose.props?.chopsticks?.loaded)>.5;
      const press=clamp(pose.props?.calculator?.press);props.get('calculator').items.forEach((button,i)=>button.position.z=H*(.009-(i===5?press*.002:0)));
      propScreenTilt(letter,clamp(pose.props?.letter?.turn,-1,1)*.22);
      calculator.parent.updateWorldMatrix(true,false);
      const calculatorParent=calculator.parent.matrixWorld.elements;
      propScreenTilt(calculator,clamp(Math.atan2(-calculatorParent[4],calculatorParent[5]),-.35,.35));
      const count=number(pose.props?.money?.count),fan=Math.sin(count*Math.PI*2);
      props.get('money').items.forEach((note,i)=>{note.position.x=i*H*.004+(i===4?fan*H*.026:0);note.rotation.z=(i-2)*.055+(i===4?fan*.30:0);});
      box.position.x+=clamp(pose.props?.box?.x,-2,2)*H;box.position.y+=clamp(pose.props?.box?.kick)*H*.04;box.rotation.z=clamp(pose.props?.box?.rz,-Math.PI,Math.PI);
      for(const surface of props.get('desk').items)surface.position.y=surface.userData.restY-clamp(pose.props?.desk?.impact)*H*.003;
      singingBody?.applyChest(pose);
      danceBody?.applyChest(pose);
      if(config.poseProfile==='chibi')retargetChibi({parts,props,group,pose});
      softenSleeves();skinSleeves();
      singingBody?.applyFeet(pose);
      danceBody?.applyFeet(pose);
      applySecondary(Number.isFinite(dt)?dt:0);skinNeck();placeContactShadow();
      if(microphone.visible){
        const side=pose.props.microphone.hand==='left'?'L':'R',part=parts.get('hand'+side);
        if(part){
          if(microphone.parent!==part.joint)part.joint.add(microphone);
          part.mesh.geometry.computeBoundingBox();const bounds=part.mesh.geometry.boundingBox;
          microphone.position.set((bounds.min.x+bounds.max.x)*.5,THREE.MathUtils.lerp(bounds.max.y,bounds.min.y,.42),H*.005);
          propScreenTilt(microphone,(side==='R'?-.29:.29)*clamp(pose.props.microphone.hold));
        }else microphone.visible=false;
      }
      if(coffee.visible)placeCoffee(pose.props.coffee);
      // Retargeting changes wrist rotations; apply the grip's orientation
      // compensation afterwards so paper/calculator remain readable.
      if(config.poseProfile==='chibi'){
        // The bowl stays upright in the palm whatever the wrist roll.
        propScreenTilt(bowl,0);
        propScreenTilt(letter,clamp(pose.props?.letter?.turn,-1,1)*.22);
        calculator.parent.updateWorldMatrix(true,false);
        const e=calculator.parent.matrixWorld.elements;
        propScreenTilt(calculator,clamp(Math.atan2(-e[4],e[5]),-.35,.35));
      }
      const water=pose.effects?.spout??{},samples=water.active&&Array.isArray(water.particles)?water.particles.slice(0,LIMITS.particles):[];activeParticles=samples.length;
      particles.forEach((particle,i)=>{const p=samples[i];particle.visible=!!p;if(!p)return;particle.position.set(clamp(p.x,-2,2)*H,clamp(p.y,-2,2)*H,clamp(p.z,-2,2)*H);particle.scale.setScalar(Math.max(.0001,clamp(p.size,0,.2)*H));particle.material.opacity=clamp(p.opacity);});
      if(Number.isFinite(dt)&&dt>0)effectClock+=Math.min(dt,.1);
      for(const[name,effect]of effects){const value=pose.effects?.[name],amount=typeof value==='object'?clamp(value?.amount??(value?.active?1:0)):value===true?1:clamp(value);effect.visible=amount>0;
        const float=effect.userData.float,twinkle=name==='sparkle'?.88+.12*Math.sin(effectClock*7+float.seed):1;effect.scale.setScalar((.6+amount*.4)*twinkle*(float?.size??1));
        if(float)effect.position.y=float.baseY+Math.sin(effectClock*2.6+float.seed)*H*.003;}
      applySpeech();group.updateMatrixWorld(true);
    },
    getState(){return {mode:'layered-2d-rig',expressionId,speaking,torsoFold,secondary:Object.fromEntries(springs.map(spring=>[spring.name,spring.angle])),mouthActive:headUniforms.uMouthActive.value===1,mouthOpen:speech.open,mouthHeight:headUniforms.uMouthHeight.value,mouthWidth:headUniforms.uMouthWidth.value,handFrames:{...handStyles},activeParticles,visibleProps:[...props].filter(([,v])=>v.group.visible).map(([name])=>name)};},
    dispose(){if(disposed)return;disposed=true;group.removeFromParent();for(const geometry of geometries)geometry.dispose();for(const material of materials)material.dispose();if(ownsTextures)releaseTextures(uniqueTextures);group.clear();},
  };
  expression(expressionId);actor.update();return actor;
}

export async function loadLayeredAvatar(config,{signal,onProgress=()=>{}}={}){
  const aborted=()=>{if(signal?.aborted)throw new DOMException('分层角色加载已取消。','AbortError');};
  aborted();const def=definition(config),urls=[...new Set(def.frames.map(f=>f.url))];
  requireValue(urls.length<=LIMITS.textures,'角色图片数量超过预算。');
  const resolved=urls.map(assetUrl),loader=new THREE.TextureLoader(),loaded=new Map();let complete=0,actor;
  try{
    onProgress({stage:'loading',progress:0});
    const results=await Promise.allSettled(urls.map(async(url,i)=>{const texture=await loader.loadAsync(resolved[i]);loaded.set(url,texture);onProgress({stage:'loading',progress:++complete/urls.length});return texture;}));
    aborted();if(results.some(r=>r.status==='rejected'))throw new Error('分层角色图片未完整载入，原角色已保留。');
    actor=createLayeredAvatar(config,loaded,{ownsTextures:true});aborted();onProgress({stage:'ready',progress:1});return actor;
  }catch(error){if(actor)actor.dispose();else releaseTextures(loaded.values());throw error;}
}

import {DEFAULT_STAGE_LIGHT,beamAim,bokehAt,normalizeStageLight,pulseAt,stageLightScene} from './stage-light-scenes.js';

// Draws the room and the lights behind a transparent dance film, on a plain 2D canvas that a phone or OBS can both afford.
// Lights are drawn small and scaled up (they are soft), then added to the room, the same arithmetic as the baked film.
export const STAGE_ROOM_URL='/art/deepsea-room-v10.png';
const WIDTH=720,HEIGHT=1280,LIGHT_WIDTH=270,LIGHT_HEIGHT=480,MIN_FRAME_MS=33,REACH=LIGHT_HEIGHT*2,BEAM_SOURCE_Y=-.08;
const FLOOR={x:.5,y:.885,rx:.36,ry:.05},GAUSS_RANGE=2.4,STEPS=12;
const rgba=(colour,alpha)=>`rgba(${colour.map(value=>Math.round(value*255)).join(',')},${alpha})`;
const gauss=value=>Math.exp(-value*value);
const openImage=url=>new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=url;});

export function createStageLights(canvas,{lightLayer,video=null,loadImage=openImage,schedule=fn=>requestAnimationFrame(fn),cancel=id=>cancelAnimationFrame(id)}={}){
 const main=canvas.getContext('2d');
 const makeCanvas=(width,height)=>{const item=canvas.ownerDocument.createElement('canvas');item.width=width;item.height=height;return item;};
 const lights=lightLayer.getContext('2d'),nights=new Map(),beamFills=new Map(),floorFills=new Map(),sprites=new Map();
 const fade=lights.createLinearGradient(0,0,0,LIGHT_HEIGHT);fade.addColorStop(0,'rgba(0,0,0,1)');fade.addColorStop(.158,'rgba(0,0,0,1)');fade.addColorStop(1,'rgba(0,0,0,.2)');
 let active=null,room=null,loading=false,frame=0,last=-Infinity,painted='',failed=false,disposed=false;

 function loadRoom(){
  if(room||loading)return;loading=true;
  canvas.style.background=`url("${STAGE_ROOM_URL}") center / contain no-repeat`;
  Promise.resolve().then(()=>loadImage(STAGE_ROOM_URL)).then(image=>{if(!disposed)room=image;},()=>{});
 }
 // The full-resolution painting remains visible through a translucent night tint.
 // It only takes a 720p sample to decide how much darker the wall is than the sea.
 function nightTint(scene){
  if(nights.has(scene.id))return nights.get(scene.id);
  const layer=makeCanvas(WIDTH,HEIGHT),context=layer.getContext('2d',{willReadFrequently:true});context.drawImage(room,0,0,WIDTH,HEIGHT);
  const image=context.getImageData(0,0,WIDTH,HEIGHT),data=image.data,{base,saturated,tint}=scene.dim,minTint=Math.min(...tint);
  for(let i=0;i<data.length;i+=4){
   const r=data[i],g=data[i+1],b=data[i+2],top=Math.max(r,g,b),saturation=top?(top-Math.min(r,g,b))/top:0,keep=base+saturated*Math.min(1,Math.max(0,(saturation-.35)/.35));
   const through=keep*minTint,opacity=1-through;
   data[i]=r*(keep*tint[0]-through)/opacity;data[i+1]=g*(keep*tint[1]-through)/opacity;data[i+2]=b*(keep*tint[2]-through)/opacity;
   data[i+3]=255*opacity;
  }
  context.putImageData(image,0,0);nights.set(scene.id,layer);return layer;
 }
 // A beam is a soft wedge. It is built pointing straight down and rotated into place each frame.
 function beamFill(item){
  const sigma=item.spread*Math.PI/180,half=GAUSS_RANGE*sigma,span=half/Math.PI,fill=lights.createConicGradient(Math.PI/2-half,0,0);
  for(let i=0;i<=STEPS;i++)fill.addColorStop(i/STEPS*span,rgba(item.colour,gauss((-half+i/STEPS*2*half)/sigma)));
  fill.addColorStop(Math.min(1,span+1e-4),rgba(item.colour,0));fill.addColorStop(1,rgba(item.colour,0));
  return fill;
 }
 const cached=(map,key,build)=>{if(!map.has(key))map.set(key,build());return map.get(key);};
 function floorFill(colour){
  return cached(floorFills,colour.join(),()=>{const fill=lights.createRadialGradient(0,0,0,0,0,GAUSS_RANGE);for(let i=0;i<=STEPS;i++)fill.addColorStop(i/STEPS,rgba(colour,i===STEPS?0:gauss(i/STEPS*GAUSS_RANGE)));return fill;});
 }
 function sprite(colour){
  return cached(sprites,colour.join(),()=>{const layer=makeCanvas(32,32),context=layer.getContext('2d'),fill=context.createRadialGradient(16,16,0,16,16,16);for(let i=0;i<=STEPS;i++)fill.addColorStop(i/STEPS,rgba(colour,i===STEPS?0:gauss(i/STEPS*2.2)));context.fillStyle=fill;context.fillRect(0,0,32,32);return layer;});
 }
 function drawLights(scene,time,pulse){
  lights.setTransform(1,0,0,1,0,0);lights.globalAlpha=1;lights.globalCompositeOperation='source-over';lights.clearRect(0,0,LIGHT_WIDTH,LIGHT_HEIGHT);
  if(typeof lights.createConicGradient==='function'){
   const fills=cached(beamFills,scene.id,()=>scene.beams.map(beamFill));
   lights.globalCompositeOperation='lighter';lights.globalAlpha=scene.level[0]+scene.level[1]*pulse;
   scene.beams.forEach((item,index)=>{lights.setTransform(1,0,0,1,item.origin*LIGHT_WIDTH,BEAM_SOURCE_Y*LIGHT_HEIGHT);lights.rotate(-beamAim(item,time));lights.fillStyle=fills[index];lights.fillRect(-REACH,-REACH,2*REACH,2*REACH);});
   lights.setTransform(1,0,0,1,0,0);lights.globalAlpha=1;lights.globalCompositeOperation='destination-in';lights.fillStyle=fade;lights.fillRect(0,0,LIGHT_WIDTH,LIGHT_HEIGHT);
  }
  lights.globalCompositeOperation='lighter';lights.globalAlpha=scene.floor.level[0]+scene.floor.level[1]*pulse;
  lights.setTransform(FLOOR.rx*LIGHT_WIDTH,0,0,FLOOR.ry*LIGHT_HEIGHT,FLOOR.x*LIGHT_WIDTH,FLOOR.y*LIGHT_HEIGHT);lights.fillStyle=floorFill(scene.floor.colour);lights.fillRect(-3,-3,6,6);
  lights.setTransform(1,0,0,1,0,0);
  if(scene.bokeh)for(let i=0;i<scene.bokeh.count;i++){
   const dot=bokehAt(scene.bokeh,i,time),radius=dot.size*LIGHT_WIDTH;
   lights.globalAlpha=Math.min(1,(scene.bokeh.level[0]+scene.bokeh.level[1]*pulse)*dot.twinkle);
   lights.drawImage(sprite(dot.colour),dot.x*LIGHT_WIDTH-radius,dot.y*LIGHT_HEIGHT-radius,2*radius,2*radius);
  }
 }
 function paint(){
  if(!active||!room)return;
  const light=normalizeStageLight(active.light)||DEFAULT_STAGE_LIGHT;
  if(failed||!light.on){if(painted!=='plain')main.clearRect(0,0,WIDTH,HEIGHT);lightLayer.hidden=true;painted='plain';return;}
  const scene=stageLightScene(light.scene),time=Math.max(0,video?.currentTime||0);
  if(painted!==scene.id){main.clearRect(0,0,WIDTH,HEIGHT);main.drawImage(nightTint(scene),0,0,WIDTH,HEIGHT);painted=scene.id;}
  drawLights(scene,time,pulseAt(active.pulse,time));lightLayer.hidden=false;
 }
 function tick(at){
  frame=0;if(disposed||!active)return;
  frame=schedule(tick);if(at-last<MIN_FRAME_MS)return;last=at;
  // A drawing failure must never take the picture down: the room stays, without lights.
  try{paint();}catch{failed=true;}
 }
 return {
  show(options){
   if(disposed)return;
   if(!options){active=null;canvas.hidden=true;lightLayer.hidden=true;painted='';if(frame){cancel(frame);frame=0;}return;}
   active=options;canvas.hidden=false;loadRoom();if(!frame)frame=schedule(tick);
  },
  dispose(){if(disposed)return;disposed=true;active=null;if(frame){cancel(frame);frame=0;}nights.clear();},
 };
}

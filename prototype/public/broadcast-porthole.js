import * as THREE from './vendor/three.module.js';
import {createPortholeSea,PORTHOLE_ART} from './porthole-sea.js';

// Choose the visible room, including the chat picture held while the next film buffers.
export function portholeLayer({connected,chatVisible,songVisible,layeredDance}){
  if(!connected||songVisible)return null;
  if(chatVisible)return 'chat';
  return layeredDance?'theatre':null;
}

// The chat plate covers its parent. In the theatre the 9:16 plate is letterboxed.
export function glassBounds(width,height,cover){
  const fit=cover?Math.max:Math.min;
  const w=fit(width,height*9/16),h=w*16/9;
  const diameter=w*(PORTHOLE_ART.radius*2-.012);
  return {left:(width-w)/2+w*PORTHOLE_ART.u-diameter/2,
    top:(height-h)/2+h*PORTHOLE_ART.v-diameter/2,diameter};
}

export function mountBroadcastPorthole({chatVideo,theatreVideo}){
  const doc=chatVideo.ownerDocument,view=doc.defaultView,canvas=doc.createElement('canvas');
  canvas.id='broadcast-porthole';canvas.setAttribute('aria-hidden','true');canvas.hidden=true;
  Object.assign(canvas.style,{position:'absolute',inset:'auto',pointerEvents:'none'});
  const reduced=view.matchMedia('(prefers-reduced-motion: reduce)');
  const before={chat:chatVideo,theatre:theatreVideo};
  let renderer=null,sea=null,scene=null,camera=null,layer=null,lastPaint=-Infinity,failed=false;
  const observer=new view.ResizeObserver(resize);

  const isPreview=/[?&]preview(?:[=&]|$)/u.test(view.location?.search||'');
  function resize(){
    if(!layer||!renderer)return;
    const host=before[layer].parentNode;
    const {left,top,diameter}=glassBounds(host.clientWidth,host.clientHeight,layer==='chat');
    Object.assign(canvas.style,{left:left+'px',top:top+'px',width:diameter+'px',height:diameter+'px'});
    const cap=isPreview?256:1280,dpr=isPreview?1:(view.devicePixelRatio||1);
    const pixels=Math.max(1,Math.min(cap,Math.ceil(diameter*dpr)));
    if(canvas.width!==pixels||canvas.height!==pixels)renderer.setSize(pixels,pixels,false);
    lastPaint=-Infinity;
  }
  function prepare(){
    // Keep the desktop and OBS surfaces on the ordinary DOM compositor, under both the
    // native alpha video and its capture-safe mirror. A missing GPU leaves the painted sea.
    renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:!isPreview,powerPreference:'low-power'});
    renderer.setClearColor(0x000000,0);
    const radius=1.19;
    camera=new THREE.OrthographicCamera(-radius,radius,radius,-radius,.1,20);
    camera.position.z=5;
    scene=new THREE.Scene();sea=createPortholeSea({radius});scene.add(sea.group);
  }
  function tick(requested,now){
    if(failed)return;
    const next=doc.hidden||reduced.matches?null:requested;
    if(next!==layer){
      observer.disconnect();layer=next;canvas.hidden=!layer;lastPaint=-Infinity;
      if(layer){
        before[layer].before(canvas);
        try{if(!renderer)prepare();}catch{failed=true;canvas.hidden=true;return;}
        observer.observe(before[layer].parentNode);resize();
      }
    }
    if(!layer||now-lastPaint<1000/24)return;
    sea.update(now/1000);renderer.render(scene,camera);lastPaint=now;
  }
  return {tick,dispose(){observer.disconnect();sea?.dispose();renderer?.dispose();canvas.remove();}};
}

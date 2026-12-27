// 许愿漂流瓶 on the viewer page (2026-11-16, public/wish-bottle.js). When a new wish card arrives (stageBit kind 'wish',
// a new flash), a small glass bottle with a rolled note glows up in front of her hands, corks itself, then rises into the
// round porthole behind her and drifts off into the sea, leaving a few bubbles and a glint. Drawn here (SVG + CSS,
// public/wish-bottle.css), nothing to download. Another programme (the caller passes null): nothing.
export const BOTTLE_MS=7600;

const BOTTLE='<svg viewBox="0 0 60 100" aria-hidden="true"><defs>'
  +'<linearGradient id="wb-glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#bfefff" stop-opacity=".55"/><stop offset=".45" stop-color="#e9fbff" stop-opacity=".85"/><stop offset="1" stop-color="#8fd3f0" stop-opacity=".6"/></linearGradient>'
  +'<linearGradient id="wb-paper" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f7e3b5"/><stop offset=".5" stop-color="#fff6dc"/><stop offset="1" stop-color="#eccf92"/></linearGradient></defs>'
  +'<path d="M24 14 h12 v14 q16 8 16 28 v30 q0 10 -10 10 h-24 q-10 0 -10 -10 v-30 q0 -20 16 -28 z" fill="url(#wb-glass)" stroke="#5fb4dc" stroke-width="2.4"/>'
  +'<g class="wb-note"><rect x="20" y="52" width="20" height="30" rx="4" fill="url(#wb-paper)" stroke="#c99b4a" stroke-width="1.4"/><path d="M24 60 h12 M24 66 h12 M24 72 h9" stroke="#c99b4a" stroke-width="1.2"/><path d="M19 66 h22" stroke="#e46a8a" stroke-width="2.2"/></g>'
  +'<path class="wb-shine" d="M17 50 q-2 14 0 32" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".85"/>'
  +'<rect class="wb-cork" x="22" y="3" width="16" height="13" rx="3" fill="#c98b52" stroke="#8a5a2c" stroke-width="1.6"/></svg>';

/** Call on every frame with the latest stageBit (null off the chat stage). Returns the view to pass next time. */
export function renderWishBottle(root,bit,view=null,{win=globalThis}={}){
  if(!root)return view;
  view??={flash:null,el:null,timer:null};
  if(!bit||bit.kind!=='wish')return view;
  const flash=String(bit.flash);
  if(flash===view.flash)return view;
  view.flash=flash;
  clear(view,win);
  const doc=root.ownerDocument,el=doc.createElement('div');
  el.className='wish-stage';el.setAttribute('aria-hidden','true');
  const glow=doc.createElement('i');glow.className='wb-glow';
  const bottle=doc.createElement('div');bottle.className='wb-bottle';bottle.innerHTML=BOTTLE;bottle.prepend(glow);
  const bubbles=doc.createElement('div');bubbles.className='wb-bubbles';
  for(let i=0;i<6;i++){const b=doc.createElement('i');b.style.setProperty('--i',String(i));bubbles.append(b);}
  const glint=doc.createElement('i');glint.className='wb-glint';
  el.append(bubbles,bottle,glint);root.append(el);view.el=el;
  view.timer=win.setTimeout(()=>clear(view,win),BOTTLE_MS);
  return view;
}

function clear(view,win){
  if(view.timer!==null)win.clearTimeout(view.timer);
  view.timer=null;view.el?.remove();view.el=null;
}

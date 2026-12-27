// 头顶喷水 (2026-11-19, 播主：「感觉直播间画面这个大肥鱼人物阔以加个头顶喷水的动作」). A water spout drawn over the chat loop
// (#chat-loop-spout inside #chat-loop, so it moves and scales with her), rising from the top of her head behind the ahoge.
// Big spout: the room's 'spout' action (棒棒糖, big gifts, 房东敲门, 「举高高」) — before 2026-11-19 that action only showed on
// the old 3D avatar and did nothing on the video character. Small puff: when her face turns excited (E15) or happy (E14),
// and now and then on her own while she is idle, so the room shows she is a whale even when nobody types.
// Not while a gesture clip plays (her head moves in those), during the blind-box transform, the meal close-up or outside chat.
import {isChatLoopFrame,isMouthMoving} from './stage-loops.js';

export const SPOUT_ON_AIR=true;
export const SPOUT_MS=Object.freeze({big:2600,small:1500});
export const SPOUT_IDLE_MS=Object.freeze({min:70000,max:140000});
export const SPOUT_HAPPY_GAP_MS=25000;
const HAPPY=new Set(['E14','E15']);

/** The spout as SVG: a jet that grows out of her head, a crown of droplets falling to both sides, a little mist. */
export function spoutMarkup(size){
  const big=size==='big',n=big?12:7,drops=[];
  for(let i=0;i<n;i++){
    const side=i%2?1:-1,k=Math.floor(i/2),dx=side*(9+k*(big?6:7)),dy=(big?34:24)+k*(big?6:5),r=big?5.2-(k%3)*.8:4.2-(k%2)*.8;
    drops.push(`<circle class="ws-drop" cx="50" cy="${big?40:76}" r="${r.toFixed(1)}" style="--dx:${dx}px;--dy:${dy}px;animation-delay:${(.18+k*.06).toFixed(2)}s"/>`);
  }
  const top=big?40:76;
  return `<svg class="ws ws-${big?'big':'small'}" viewBox="0 0 100 150" aria-hidden="true">`
    +`<defs><linearGradient id="ws-g" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#bfeaff" stop-opacity=".2"/><stop offset=".35" stop-color="#e8f8ff"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs>`
    +`<path class="ws-jet" d="M44 150 C43 ${top+42} 40 ${top+14} 33 ${top+2} Q36 ${top-10} 42 ${top-6} Q50 ${top-16} 58 ${top-6} Q64 ${top-10} 67 ${top+2} C60 ${top+14} 57 ${top+42} 56 150 Z" fill="url(#ws-g)" stroke="#3aa8ee" stroke-width="2.2"/><path class="ws-jet" d="M48.5 150 C48 ${top+40} 47 ${top+14} 45 ${top} " fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" opacity=".9"/>`
    +`<g class="ws-crown" fill="#f2fbff" stroke="#3aa8ee" stroke-width="1.6">${drops.join('')}</g>`
    +`<ellipse class="ws-mist" cx="50" cy="${top+2}" rx="${big?20:13}" ry="${big?8:5}" fill="#ffffff"/>`
    +`</svg>`;
}

/** mount on #chat-loop-spout; render(frame) every frame. random/now injectable for tests. */
export function mountWhaleSpout(root,layer,{onAir=SPOUT_ON_AIR,now=()=>globalThis.performance?.now?.()??Date.now(),random=Math.random,busy=()=>false}={}){
  if(!onAir||!layer)return {render:()=>false,stop(){},showing:()=>null,trigger:()=>false};
  let serial=null,expression=null,active=null,lastAt=-Infinity,nextIdleAt=null,timer=null;
  const idleGap=()=>SPOUT_IDLE_MS.min+random()*(SPOUT_IDLE_MS.max-SPOUT_IDLE_MS.min);
  // 2026-11-19 播主：「水顶到开盲盒这个黄色的按钮了……做直接把盲盒黄色按钮给用水吹起来」: root.dataset.spout tells the stage to bump the sign.
  const clear=()=>{if(!active)return;active=null;layer.innerHTML='';layer.dataset.size='';if(root.dataset)root.dataset.spout='';clearTimeout(timer);timer=null;};
  const show=(size,t)=>{
    clear();layer.style?.setProperty?.('--ws-ms',`${SPOUT_MS[size]}ms`);
    layer.innerHTML=spoutMarkup(size);layer.dataset.size=size;if(root.dataset)root.dataset.spout=size;active={size,until:t+SPOUT_MS[size]};lastAt=t;nextIdleAt=t+idleGap();
    timer=setTimeout(()=>{if(active&&now()>=active.until-5)clear();},SPOUT_MS[size]+50);
    return true;
  };
  function render(frame){
    const t=now(),pose=frame?.pose;
    const eligible=root.dataset.chatLoop==='on'&&isChatLoopFrame(frame)&&root.dataset.chatGesture!=='on'&&root.dataset.mealFace!=='on'&&!root.classList?.contains?.('bbf-on')&&busy()!==true;
    const next=Number.isFinite(pose?.actionSerial)?pose.actionSerial:null,newAction=next!==null&&serial!==null&&next!==serial;
    const id=typeof pose?.expressionId==='string'?pose.expressionId:null,newFace=id!==null&&expression!==null&&id!==expression;
    if(next!==null)serial=next;if(id!==null)expression=id;
    if(nextIdleAt===null)nextIdleAt=t+idleGap();
    if(active&&(!eligible||t>=active.until))clear();
    if(!eligible)return Boolean(active);
    if(newAction&&pose.actionId==='spout')return show('big',t);
    if(active)return true;
    if(newFace&&HAPPY.has(id)&&t-lastAt>=SPOUT_HAPPY_GAP_MS)return show('small',t);
    if(t>=nextIdleAt&&!isMouthMoving(frame))return show('small',t);
    return false;
  }
  return {render,stop:clear,showing:()=>active?.size??null,trigger:size=>show(size==='big'?'big':'small',now())};
}

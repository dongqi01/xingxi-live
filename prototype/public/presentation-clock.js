// Keep presentation state moving when rAF is suspended in a background tab.
// Timers remain subject to browser/OS throttling: media time is authoritative.
// This does not start audio, resume media or perform catch-up frame bursts.
export function createPresentationClock(callback,options={}){
 if(typeof callback!=='function')throw new TypeError('A presentation callback is required');
 const visibility=options.visibilityTarget??globalThis.document;
 const now=options.now??(()=>performance.now());
 const raf=options.requestAnimationFrame??(fn=>globalThis.requestAnimationFrame(fn));
 const caf=options.cancelAnimationFrame??(id=>globalThis.cancelAnimationFrame(id));
 const later=options.setTimeout??((fn,ms)=>globalThis.setTimeout(fn,ms));
 const clear=options.clearTimeout??(id=>globalThis.clearTimeout(id));
 const hiddenFps=options.hiddenFps??20,maxDelta=options.maxDelta??.1;
 if(!Number.isFinite(hiddenFps)||hiddenFps<1||hiddenFps>30||!Number.isFinite(maxDelta)||maxDelta<=0||maxDelta>1)throw new RangeError('Invalid presentation clock rate');
 let running=false,disposed=false,handle=null,mode=null,generation=0,lastAt=0;
 const hidden=()=>visibility?.hidden===true||visibility?.visibilityState==='hidden';
 function cancel(){if(handle!==null){if(mode==='raf')caf(handle);else clear(handle);}handle=null;mode=null;}
 function schedule(){
  if(!running||disposed||handle!==null)return;
  const ticket=generation;mode=hidden()?'timer':'raf';
  handle=mode==='raf'?raf(()=>tick(ticket)):later(()=>tick(ticket),1000/hiddenFps);
 }
 function tick(ticket){
  if(!running||disposed||ticket!==generation)return;
  handle=null;mode=null;
  const current=now(),dt=Math.max(0,Math.min(maxDelta,(current-lastAt)/1000));lastAt=current;
  try{callback(current,dt,{hidden:hidden()});}catch(error){stop();throw error;}
  // Callback may stop, dispose, or switch visibility. Its replacement owns
  // the next tick; a late old callback cannot create a parallel loop.
  if(running&&!disposed&&ticket===generation)schedule();
 }
 function visibilityChanged(){
  if(!running||disposed)return;
  const next=hidden()?'timer':'raf';if(mode===next)return;
  generation++;cancel();lastAt=now();schedule();
 }
 function start(){if(disposed||running)return false;running=true;generation++;lastAt=now();schedule();return true;}
 function stop(){const wasRunning=running;running=false;generation++;cancel();return wasRunning;}
 function dispose(){if(disposed)return;stop();disposed=true;visibility?.removeEventListener?.('visibilitychange',visibilityChanged);}
 visibility?.addEventListener?.('visibilitychange',visibilityChanged);
 return {start,stop,dispose,getState:()=>({running,disposed,mode,hidden:hidden(),hiddenFps})};
}

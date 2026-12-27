// 把观众页上的 <video> 画面镜像到 <canvas> 上显示。
// 原因：Chrome 在 Windows 上可能把 <video> 放进硬件叠加层，推流软件的「窗口捕获」抓不到叠加层里的内容，只抓到 DOM 和画布，
// 结果直播伴侣的预览里只剩界面元素、中间人物和背景整块是底色。画布是普通合成内容，窗口捕获抓得到。
// 做法：真正的 <video> 仍然解码、播放（代码对它的一切操作不变），但自己用不透明度 0 藏起来；旁边放一个同样位置、同样层级、
// 同样 class / hidden / data-* / style 的 <canvas>，每个视频帧 drawImage 上去。live-show-layout.css 里原来写给 <video> 的显示、淡入淡出规则同时写给了这个画布。
// 网址带 ?nativevideo 就不镜像（直接显示 <video>，方便对比排查）；画布画不出来（没有 2D 上下文、drawImage 抛异常）就自动退回直接显示 <video>。
const MIRROR_CLASS='vc-mirror';
export const nativeVideoRequested=(search=globalThis.location?.search||'')=>/[?&]nativevideo(?:[=&]|$)/u.test(search);
// 导演台内的预览小窗（?preview=1）尺寸仅约 360×640，且从不被推流软件单窗口捕获（推流只抓独立观众输出窗）；
// 预览小窗直接显示原生 <video>，立省 5 张 2160×3840 画布（约 330 MB 显存）和每秒 24 次 4K 像素拷贝。带 ?forcecanvas 可强制开启。
export const previewNativeVideo=(search=globalThis.location?.search||'')=>/[?&]preview(?:[=&]|$)/u.test(search)&&!/[?&]forcecanvas(?:[=&]|$)/u.test(search);

/**
 * mirrorVideoToCanvas(video, options)：返回控制器 {canvas, draw, sync, fallback, dispose, isFallback, drawCount}；不镜像（?nativevideo、?preview、没有 2D 画布）时返回 null，<video> 保持原样。
 * options.shouldDraw(video)：这一刻该不该画（聊天循环用它只画正在播的那一两条）；默认只要视频没被 hidden 就画。
 * 其余是给测试的注入：enabled、search、createCanvas、requestFrame、cancelFrame、pageVisible、observe、onFallback。
 */
export function mirrorVideoToCanvas(video,{search,enabled=true,shouldDraw=()=>true,createCanvas,requestFrame,cancelFrame,pageVisible,observe=true,onFallback=()=>{},onFirstFrame=()=>{}}={}){
  if(!enabled||!video||!video.parentNode||nativeVideoRequested(search))return null;
  const isPreview=previewNativeVideo(search);
  const doc=video.ownerDocument||globalThis.document;
  let canvas,ctx;
  try{
    canvas=createCanvas?createCanvas():doc.createElement('canvas');
    // alpha:true（默认）：带透明通道的舞蹈成片叠在舞台灯光上，必须保留透明；每帧先 clearRect 再画。
    ctx=canvas.getContext('2d',{alpha:true});
  }catch{return null;}
  if(!ctx)return null;
  // 独立观众输出窗（非 ?preview）由直播伴侣/FFmpeg 用 WGC 窗口捕获：即使单屏笔记本临时有别的窗口叠在上面导致 document.hidden 变 true，只要未最小化且未注入测试 pageVisible，画布仍须持续出帧防定格。
  const isPreviewPage=/[?&]preview(?:[=&]|$)/u.test(search??globalThis.location?.search??'');
  const outputAwake=()=>{const w=globalThis.window;return !(globalThis.document?.hidden===true&&Number(w?.outerWidth)>0&&Number(w?.outerWidth)<=220&&Number(w?.outerHeight)<=80);};
  const visible=pageVisible||(()=>isPreviewPage?globalThis.document?.hidden!==true:outputAwake());
  const nowPerf=()=>globalThis.performance?.now?.()??Date.now();
  const hasRvfc=typeof video.requestVideoFrameCallback==='function'&&!requestFrame;
  const raf=requestFrame||(fn=>globalThis.requestAnimationFrame(fn)),caf=cancelFrame||(id=>globalThis.cancelAnimationFrame(id));
  let off=false,disposed=false,handle=null,dirty=true,drawn=0,cleared=true,observer=null,resizeObserver=null,measuredEdge=0,lastDrawAt=-Infinity,paintedSource=null;
  canvas.setAttribute?.('aria-hidden','true');
  canvas.setAttribute?.('data-vc-for',video.id||'');

  function measureEdge(){
    if(typeof video.getBoundingClientRect!=='function')return 0;
    const rect=video.getBoundingClientRect(),dpr=Math.min(2,Math.max(1,Number(globalThis.devicePixelRatio)||1));
    if(rect?.width>0&&rect?.height>0)measuredEdge=Math.min(1920,Math.max(1280,Math.ceil(Math.max(rect.width,rect.height)*dpr)));
    return measuredEdge;
  }

  // 画布跟着视频的 class / hidden / data-* / style（CSS 变量如 --stage-clip-shift 在 style 里），这样原来写给 <video> 的规则对画布同样生效。
  function sync(){
    if(disposed)return;
    const keep=new Set();
    const attrs=video.attributes?Array.from(video.attributes):[];
    for(const attr of attrs){
      const name=attr.name;
      if(name==='class'){canvas.setAttribute('class',`${attr.value} ${MIRROR_CLASS}`.trim());keep.add(name);}
      else if(name==='hidden'||name==='style'||(name.startsWith('data-')&&name!=='data-vc')){canvas.setAttribute(name,attr.value);keep.add(name);}
    }
    if(!keep.has('class'))canvas.setAttribute('class',MIRROR_CLASS);
    for(const attr of Array.from(canvas.attributes||[])){
      const name=attr.name;
      if((name==='hidden'||name==='style'||(name.startsWith('data-')&&name!=='data-vc-for'&&name!=='data-vc-off'))&&!keep.has(name))canvas.removeAttribute(name);
    }
    // 视频被隐藏或撤掉，或聊天循环淡出完毕停播（data-on=off 且已暂停）：清空并缩回 1×1 释放 4K 显存缓冲。
    if(video.hidden===true||(video.paused===true&&video.getAttribute?.('data-on')==='off'))clear();
    else if(cleared&&video.getAttribute?.('data-on')==='on')touch();
  }
  function shrink(){
    try{if(canvas.width>1)canvas.width=1;if(canvas.height>1)canvas.height=1;}catch{}
  }
  function clear(){
    if(cleared||off)return;
    try{ctx.clearRect(0,0,canvas.width,canvas.height);}catch{}
    shrink();
    cleared=true;
  }
  const wanted=(force=false)=>!off&&!disposed&&video.hidden!==true&&video.getAttribute?.('data-on')!=='off'&&visible()===true&&(force||shouldDraw(video)!==false);
  function draw(force=false){
    if(ctx.isContextLost?.()){fallback('contextlost');return false;}
    if(!wanted(force))return false;
    const w=video.videoWidth,h=video.videoHeight;
    if(!(video.readyState>=2)||!w||!h)return false;
    let maxEdge=isPreview?1280:0;
    if(!maxEdge&&!/[?&](?:4kcanvas|forcecanvas)(?:[=&]|$)/u.test(search||''))maxEdge=measuredEdge||measureEdge();
    const scale=maxEdge&&Math.max(w,h)>maxEdge?maxEdge/Math.max(w,h):1;
    const cw=scale<1?Math.max(1,Math.round(w*scale)):w,ch=scale<1?Math.max(1,Math.round(h*scale)):h;
    try{
      if(canvas.width!==cw)canvas.width=cw;
      if(canvas.height!==ch)canvas.height=ch;
      ctx.clearRect(0,0,cw,ch);
      ctx.drawImage(video,0,0,cw,ch);
      if(ctx.isContextLost?.()){fallback('contextlost');return false;}
    }catch(error){fallback(error?.name||'draw-error');return false;}
    const source=video.src||video.currentSrc;
    const first=cleared||source!==paintedSource;
    paintedSource=source;cleared=false;dirty=false;drawn++;lastDrawAt=nowPerf();
    if(first)onFirstFrame();
    return true;
  }
  function cancelScheduled(){
    if(handle===null)return;
    try{hasRvfc?video.cancelVideoFrameCallback?.(handle):caf(handle);}catch{}
    handle=null;
  }
  function schedule(){
    if(off||disposed||handle!==null)return;
    if(hasRvfc){
      // 每个新视频帧回调一次；暂停时不回调，不空转，页面不可见时浏览器也不回调。
      handle=video.requestVideoFrameCallback(()=>{handle=null;draw();schedule();});
    }else{
      handle=raf(()=>{handle=null;if(dirty||!video.paused)draw();schedule();});
    }
  }
  // 切换片源或 removeAttribute('src')+load() 时 Chromium 会销毁旧 WebMediaPlayer 并静默丢弃挂起的 rVFC 回调；
  // 每次换源、载入新帧或恢复播放都重排一次，确保 handle 绝不卡死在已作废的旧解码器上。
  function reschedule(){
    if(off||disposed)return;
    if(hasRvfc)cancelScheduled();
    schedule();
  }
  const touch=()=>{dirty=true;draw(true);reschedule();};
  const onEmptied=()=>{clear();dirty=true;reschedule();};
  const coveredBySing=()=>Boolean(video.id?.startsWith?.('chat-loop-')&&doc?.getElementById?.('broadcast')?.dataset?.singLoop==='on');
  const onPause=()=>{if(video.hidden===true||video.getAttribute?.('data-on')==='off'||coveredBySing())clear();};
  const onTimeUpdate=()=>{
    if(coveredBySing())return;
    if(video.paused){touch();return;}
    if(wanted()&&nowPerf()-lastDrawAt>120){draw();reschedule();}
  };
  const events=[['loadedmetadata',reschedule],['loadeddata',touch],['seeked',touch],['play',touch],['playing',touch],['pause',onPause],['timeupdate',onTimeUpdate],['emptied',onEmptied],['error',onEmptied]];
  const onVisibility=()=>{if(visible()===true)touch();};
  const onContextLost=()=>fallback('contextlost');
  // 画不出来：撤掉画布，让 <video> 自己显示，不能让画面空着。
  function fallback(reason='fallback'){
    if(off||disposed)return;
    off=true;
    cancelScheduled();
    video.removeAttribute?.('data-vc');
    delete video._vcPrepareOnAir;
    delete video._vcHasFrame;
    canvas.setAttribute?.('data-vc-off',String(reason));
    shrink();
    try{canvas.hidden=true;}catch{}
    try{onFallback(reason);}catch{}
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    cancelScheduled();
    for(const [type,fn] of events)video.removeEventListener?.(type,fn);
    canvas.removeEventListener?.('contextlost',onContextLost);
    globalThis.document?.removeEventListener?.('visibilitychange',onVisibility);
    observer?.disconnect?.();
    resizeObserver?.disconnect?.();
    video.removeAttribute?.('data-vc');
    delete video._vcPrepareOnAir;
    delete video._vcHasFrame;
    try{canvas.width=0;canvas.height=0;}catch{}
    canvas.remove?.();
  }

  // <video> 不能 display:none（有的浏览器会因此停止解码）；用 live-show-layout.css 里 video[data-vc] 的不透明度 0 加 pointer-events:none，留在原位继续解码出帧。
  video.setAttribute('data-vc','on');
  video.parentNode.insertBefore(canvas,video.nextSibling||null);
  sync();
  for(const [type,fn] of events)video.addEventListener(type,fn);
  canvas.addEventListener?.('contextlost',onContextLost);
  globalThis.document?.addEventListener?.('visibilitychange',onVisibility);
  if(observe&&typeof globalThis.MutationObserver==='function'){
    observer=new globalThis.MutationObserver(sync);
    observer.observe(video,{attributes:true});
  }
  if(observe&&!isPreview&&typeof globalThis.ResizeObserver==='function'){
    resizeObserver=new globalThis.ResizeObserver(()=>{measuredEdge=0;});
    resizeObserver.observe(video);
  }
  schedule();
  touch();
  // During a seek, the last painted frame still covers the stage. Changing src or clearing
  // the canvas invalidates it immediately, even before the next decoded frame arrives.
  const hasFrame=()=>!off&&!disposed&&!cleared&&paintedSource===(video.src||video.currentSrc);
  video._vcPrepareOnAir=()=>{if(!off&&!disposed){sync();draw(true);reschedule();}};
  video._vcHasFrame=hasFrame;
  return {canvas,draw,sync,fallback,dispose,isFallback:()=>off,hasFrame,drawCount:()=>drawn};
}

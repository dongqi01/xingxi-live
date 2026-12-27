/** Canvas-only drawing; original vector shapes, no external images or network. */
const LANES=['左','中','右'];
const numeric=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const bounded=(value,min,max)=>Math.max(min,Math.min(max,numeric(value,min)));
const now=()=>globalThis.performance?.now?.()??Date.now();

/**
 * autoUpdate:false never starts a loop or advances game time. interactive:false
 * registers no game-input handlers and works with a read-only {getState} object.
 */
export function mountTideGame(canvas,game,{autoUpdate=true,interactive=true,onState=()=>{},voterId='local-viewer'}={}){
  const ctx=canvas?.getContext?.('2d');
  if(!ctx||typeof game?.getState!=='function')throw new Error('潮汐巡航需要 Canvas 2D 和游戏状态接口。');
  let width=360,height=640,pixelRatio=1,disposed=false,raf=0,lastUpdate=null,lastPaint=null,displayLane=1,lastRound=null;
  let notice='',noticeUntil=0,bursts=[];const seenEvents=new Set();
  const previousTabIndex=canvas.getAttribute?.('tabindex'),previousLabel=canvas.getAttribute?.('aria-label');
  function roundedRect(x,y,w,h,r,fill,stroke){
    r=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);
    ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);
    ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}
  }
  function text(value,x,y,size,color='#eef7f1',align='left',weight=500){
    ctx.font=`${weight} ${size}px "Microsoft YaHei", system-ui, sans-serif`;ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(String(value),x,y);
  }
  function heart(x,y,size,filled){
    ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.moveTo(0,size*.42);ctx.bezierCurveTo(-size*.9,-size*.2,-size*.38,-size*.75,0,-size*.32);
    ctx.bezierCurveTo(size*.38,-size*.75,size*.9,-size*.2,0,size*.42);ctx.fillStyle=filled?'#efa38d':'#3c6370';ctx.fill();ctx.restore();
  }
  function envelope(x,y,size,phase){
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.sin(phase)*.10);
    ctx.shadowColor='#e8cb8960';ctx.shadowBlur=size*.6;roundedRect(-size*.58,-size*.4,size*1.16,size*.8,size*.10,'#f6e6bb');ctx.shadowBlur=0;
    ctx.strokeStyle='#b8a679';ctx.lineWidth=Math.max(1,size*.035);ctx.beginPath();ctx.moveTo(-size*.53,-size*.34);ctx.lineTo(0,size*.05);ctx.lineTo(size*.53,-size*.34);ctx.stroke();
    ctx.fillStyle='#5d9e9c';ctx.beginPath();ctx.arc(0,size*.06,size*.09,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  function reef(x,y,size){
    ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.moveTo(-size*.72,size*.42);ctx.lineTo(-size*.53,-size*.12);ctx.lineTo(-size*.18,-size*.24);
    ctx.lineTo(size*.05,-size*.70);ctx.lineTo(size*.42,-size*.38);ctx.lineTo(size*.70,size*.42);ctx.closePath();
    ctx.fillStyle='#537b85';ctx.fill();ctx.strokeStyle='#8cacaa';ctx.lineWidth=Math.max(1,size*.04);ctx.stroke();
    ctx.strokeStyle='#e6a088';ctx.lineWidth=size*.07;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(size*.36,size*.24);ctx.lineTo(size*.33,-size*.05);ctx.lineTo(size*.47,-size*.20);ctx.moveTo(size*.33,-size*.04);ctx.lineTo(size*.20,-size*.15);ctx.stroke();ctx.restore();
  }
  function submarine(x,y,size,time,invulnerable){
    ctx.save();ctx.translate(x,y+Math.sin(time*.003)*1.6);
    if(invulnerable&&Math.floor(time/80)%2)ctx.globalAlpha=.48;
    ctx.fillStyle='#d5a65f';ctx.beginPath();ctx.moveTo(-size*.37,size*.30);ctx.lineTo(-size*.68,size*.62);ctx.lineTo(-size*.58,-size*.05);ctx.closePath();ctx.fill();
    ctx.beginPath();ctx.moveTo(size*.37,size*.30);ctx.lineTo(size*.68,size*.62);ctx.lineTo(size*.58,-size*.05);ctx.closePath();ctx.fill();
    roundedRect(-size*.44,-size*.78,size*.88,size*1.45,size*.4,'#f2d18c','#ffe9ac');
    ctx.fillStyle='#d1a15d';ctx.beginPath();ctx.moveTo(0,size*.48);ctx.lineTo(-size*.35,size*.94);ctx.lineTo(0,size*.80);ctx.lineTo(size*.35,size*.94);ctx.closePath();ctx.fill();
    ctx.fillStyle='#d5ad69';ctx.beginPath();ctx.arc(0,-size*.12,size*.31,0,Math.PI*2);ctx.fill();
    const glass=ctx.createLinearGradient(0,-size*.4,0,size*.18);glass.addColorStop(0,'#a2dcdb');glass.addColorStop(1,'#397988');
    ctx.fillStyle=glass;ctx.beginPath();ctx.arc(0,-size*.12,size*.245,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#e9f8e5';ctx.lineWidth=size*.055;ctx.beginPath();ctx.arc(-size*.025,-size*.14,size*.15,Math.PI,Math.PI*1.52);ctx.stroke();
    ctx.fillStyle='#bd8860';ctx.beginPath();ctx.arc(-size*.19,size*.34,size*.035,0,Math.PI*2);ctx.arc(size*.19,size*.34,size*.035,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#bc8860';ctx.lineWidth=size*.026;ctx.beginPath();ctx.arc(0,size*.35,size*.09,.10,Math.PI-.10);ctx.stroke();
    ctx.globalAlpha*=.4;ctx.strokeStyle='#bdebe0';ctx.lineWidth=1.3;
    for(let i=0;i<3;i++){ctx.beginPath();ctx.arc(Math.sin(time*.002+i)*size*.18,size*(1.1+i*.24),size*(.08-i*.015),0,Math.PI*2);ctx.stroke();}
    ctx.restore();
  }
  function render(timestamp=now()){
    if(disposed)return;
    const time=numeric(timestamp,now()),state=game.getState()??{},dt=lastPaint===null?0:bounded((time-lastPaint)/1000,0,.1);lastPaint=time;
    const targetLane=bounded(state.lane,0,2);
    if(lastRound!==state.roundId){lastRound=state.roundId;displayLane=targetLane;seenEvents.clear();bursts=[];}
    displayLane+=(targetLane-displayLane)*(1-Math.exp(-dt*15));
    for(const event of Array.isArray(state.events)?state.events:[]){
      if(!event||seenEvents.has(event.id))continue;seenEvents.add(event.id);
      if(event.type==='collect'||event.type==='hit')bursts.push({type:event.type,lane:bounded(event.lane,0,2),born:time});
    }
    if(seenEvents.size>256){seenEvents.clear();for(const event of Array.isArray(state.events)?state.events:[])seenEvents.add(event.id);}
    bursts=bursts.filter(burst=>time-burst.born<650);
    ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);ctx.clearRect(0,0,width,height);
    const sea=ctx.createLinearGradient(0,0,0,height);sea.addColorStop(0,'#0b293b');sea.addColorStop(.65,'#0b4654');sea.addColorStop(1,'#0a3441');ctx.fillStyle=sea;ctx.fillRect(0,0,width,height);
    const margin=width*.08,laneWidth=width*.27,laneX=lane=>width*.23+lane*width*.27,top=height*.24,bottom=height*.82,travel=bottom-top;
    const font=Math.max(9.5,Math.min(18,width*.039,height*.043));
    const titleSize=Math.min(36,width*.077,height*.068),scoreSize=Math.min(font+3,height*.052),timerSize=Math.min(font+6,height*.052);
    for(let lane=0;lane<3;lane++){
      const x=laneX(lane);roundedRect(x-laneWidth*.44,top-14,laneWidth*.88,travel+20,18,lane===targetLane?'#2b6b702c':'#34737a14');
      ctx.strokeStyle=lane===targetLane?'#c9ddb54a':'#76b9be22';ctx.lineWidth=1;
      for(let i=0;i<13;i++){const y=top+((i*travel/12+time*.018)%travel);ctx.beginPath();ctx.moveTo(x-laneWidth*.22,y);ctx.quadraticCurveTo(x,y+4,x+laneWidth*.22,y);ctx.stroke();}
    }
    for(const item of Array.isArray(state.items)?state.items:[]){
      if(!item||!Number.isFinite(item.y)||![0,1,2].includes(item.lane)||item.y<-.14||item.y>1.13)continue;
      const x=laneX(item.lane),y=top+item.y*travel,size=width*.068;
      ctx.save();if(item.passed)ctx.globalAlpha=.42;
      if(item.kind==='letter')envelope(x,y,size,time*.002+String(item.id??'').length);else if(item.kind==='rock')reef(x,y,size*1.15);
      ctx.restore();
    }
    const playerY=top+bounded(state.playerY??.84,0,1)*travel;
    submarine(laneX(displayLane),playerY,width*.10,time,!!state.invulnerable);
    for(const burst of bursts){
      const age=(time-burst.born)/650;ctx.save();ctx.globalAlpha=1-age;
      if(burst.type==='collect'){
        ctx.fillStyle='#ffe4a4';for(let i=0;i<8;i++){const angle=i*Math.PI/4,r=width*(.035+age*.10);ctx.beginPath();ctx.arc(laneX(burst.lane)+Math.cos(angle)*r,playerY+Math.sin(angle)*r,Math.max(1,3*(1-age)),0,Math.PI*2);ctx.fill();}
        text('+10',laneX(burst.lane),playerY-width*(.12+age*.10),font+2,'#ffe5ae','center',700);
      }else{ctx.strokeStyle='#f6aa90';ctx.lineWidth=3;ctx.beginPath();ctx.arc(laneX(burst.lane),playerY,width*(.09+age*.11),0,Math.PI*2);ctx.stroke();}
      ctx.restore();
    }
    text('潮汐巡航',margin,height*.062,titleSize,'#edf6eb','left',700);
    text('捎回深海的来信',margin,height*.118,font,'#8fb9bc');
    roundedRect(width*.71,height*.043,width*.21,height*.062,13,'#f0d296');
    text(`${Math.ceil(Math.max(0,numeric(state.timeRemaining,60)))}s`,width*.815,height*.074,timerSize,'#25434a','center',700);
    text(`${Math.max(0,numeric(state.score))} 积分`,margin,height*.172,scoreSize,'#f1dab1','left',700);
    const maxLives=bounded(state.maxLives??3,1,5);for(let i=0;i<maxLives;i++)heart(width*.91-i*font*1.23,height*.172,font*.75,i<numeric(state.lives,3));
    const decision=state.lastDecision&&typeof state.lastDecision==='object'?state.lastDecision:{};
    const control=state.control==='audience-vote'?`观众领航 · ${LANES[targetLane]??'中'}航道`:'阿鲸自动领航 · 本地规则';
    text(control,width*.5,height*.213,font*.86,'#b4d4d0','center');
    const voteCounts=Array.isArray(state.voteCounts)?state.voteCounts:[0,0,0];
    for(let i=0;i<3;i++){
      const x=laneX(i)-laneWidth*.44,y=height*.856;
      roundedRect(x,y,laneWidth*.88,height*.06,12,i===targetLane?'#f0d296':'#1a5261',i===targetLane?null:'#407888');
      text(`${LANES[i]} · ${Math.max(0,numeric(voteCounts[i]))}票`,laneX(i),y+height*.03,font,i===targetLane?'#24434a':'#d7e7df','center',600);
    }
    const hint=time<noticeUntil?notice:interactive?'1 / 2 / 3 投票 · 空格暂停':'观众弹幕：左 / 中 / 右';
    text(hint,width*.5,height*.944,font*.82,'#9cbfc0','center');
    text(`每 2 秒结算投票 · 下一轮 ${Math.max(0,numeric(state.voteWindowRemaining,2)).toFixed(1)}s`,width*.5,height*.98,font*.66,'#668f9b','center');
    if(!['running'].includes(state.status)){
      ctx.fillStyle='#061e3380';ctx.fillRect(0,top,width,travel);
      const boxY=height*.36;roundedRect(width*.11,boxY,width*.78,height*.24,20,'#102f42ee','#537d80');
      const finished=state.status==='finished',paused=state.status==='paused';
      const heading=finished?(state.roundResult?.reason==='completed'?'巡航完成':'靠岸休息一下'):paused?'潜艇暂停中':'准备起航';
      text(heading,width*.5,boxY+height*.054,font*1.55,'#f1dcad','center',700);
      const detail=finished?`收集 ${numeric(state.collected)} 封信 · ${numeric(state.score)} 积分`:'收集漂流信笺，避开礁石';
      text(detail,width*.5,boxY+height*.112,font,'#bdd7d5','center');
      text(interactive?(paused?'点击海面或按空格继续':finished?'点击海面或按 R 再来一局':'点击海面或按回车开始'):'等待主播继续',width*.5,boxY+height*.18,font*.86,'#8eb8be','center');
    }else if(decision.reason&&time>=noticeUntil){
      text(String(decision.reason).slice(0,24),width*.5,height*.831,font*.75,'#a3c9c5','center');
    }
    onState(state);return state;
  }
  function resize(){
    if(disposed)return;
    const rect=canvas.getBoundingClientRect?.()??{};
    width=Math.max(160,numeric(rect.width,0)||numeric(canvas.clientWidth,0)||360);height=Math.max(240,numeric(rect.height,0)||numeric(canvas.clientHeight,0)||640);
    pixelRatio=bounded(numeric(globalThis.devicePixelRatio,1),.75,2);
    canvas.width=Math.round(width*pixelRatio);canvas.height=Math.round(height*pixelRatio);render();
  }
  function submit(lane){
    const result=game.vote?.({userId:voterId,text:LANES[lane]});
    notice=result?.accepted?`已投${LANES[lane]}航道 · 同一观众以最后一票为准`:'暂停中，恢复后再投票';noticeUntil=now()+1700;render();
  }
  function activate(){const state=game.getState();if(state.status==='paused')game.resume?.();else if(state.status!=='running')game.start?.();}
  function pointer(event){canvas.focus?.();activate();const rect=canvas.getBoundingClientRect();submit(bounded(Math.floor((event.clientX-rect.left)/rect.width*3),0,2));}
  function keyboard(event){
    const lane={'1':0,'2':1,'3':2,ArrowLeft:0,ArrowUp:1,ArrowRight:2}[event.key];
    if(lane!==undefined){event.preventDefault();activate();submit(lane);return;}
    if(event.key===' '||event.key==='Enter'){event.preventDefault();const state=game.getState();if(state.status==='running')game.pause?.();else activate();render();}
    else if(event.key.toLowerCase()==='r'){event.preventDefault();game.reset?.();game.start?.();render();}
  }
  function visibility(){lastUpdate=null;lastPaint=null;}
  function loop(timestamp){if(disposed)return;const dt=lastUpdate===null?0:(timestamp-lastUpdate)/1000;lastUpdate=timestamp;game.update?.(dt);render(timestamp);raf=globalThis.requestAnimationFrame(loop);}
  if(interactive){canvas.setAttribute?.('tabindex','0');canvas.setAttribute?.('aria-label','潮汐巡航：1左、2中、3右投票，空格暂停');canvas.addEventListener('pointerdown',pointer);canvas.addEventListener('keydown',keyboard);}
  const observer=typeof globalThis.ResizeObserver==='function'?new ResizeObserver(resize):null;
  observer?.observe(canvas);globalThis.addEventListener?.('resize',resize);globalThis.document?.addEventListener?.('visibilitychange',visibility);
  resize();if(autoUpdate&&typeof globalThis.requestAnimationFrame==='function')raf=globalThis.requestAnimationFrame(loop);
  return {render,resize,dispose(){
    if(disposed)return;disposed=true;if(raf)globalThis.cancelAnimationFrame?.(raf);observer?.disconnect();globalThis.removeEventListener?.('resize',resize);globalThis.document?.removeEventListener?.('visibilitychange',visibility);
    if(interactive){canvas.removeEventListener('pointerdown',pointer);canvas.removeEventListener('keydown',keyboard);if(previousTabIndex===null)canvas.removeAttribute?.('tabindex');else if(previousTabIndex!==undefined)canvas.setAttribute?.('tabindex',previousTabIndex);if(previousLabel===null)canvas.removeAttribute?.('aria-label');else if(previousLabel!==undefined)canvas.setAttribute?.('aria-label',previousLabel);}
  }};
}

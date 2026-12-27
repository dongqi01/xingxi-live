// Original short reactions for 阿鲸. No network, payments, viewer storage, or TTS.
// The host owns speech and animation priority. A busy host never gets interrupted.
export const COZY_REACTIONS = Object.freeze([
  Object.freeze({id:'pet',label:'摸摸头',shortcut:'1',action:'shy_sway',expression:'E04',effect:'heart',durationMs:2700,cooldownMs:12000,caption:'……就一下。本鲸还要工作的。'}),
  Object.freeze({id:'coffee',label:'递杯咖啡',shortcut:'2',action:'bow',expression:'E12',effect:'steam',durationMs:2800,cooldownMs:18000,caption:'补给签收。杯子先放这儿，谢啦。'}),
  Object.freeze({id:'letter',label:'敲敲信箱',shortcut:'3',action:'read_letter',expression:'E11',effect:'letter',durationMs:3500,cooldownMs:8000,caption:'咚咚——信箱开着。有问题，慢慢写。'}),
  Object.freeze({id:'quiet',label:'陪她歇一会',shortcut:'4',action:'desk_rest',expression:'E12',effect:'rest',durationMs:4200,cooldownMs:20000,caption:'一起歇一小会儿。海里安静得刚刚好。'}),
  Object.freeze({id:'finish',label:'收工打卡',shortcut:'5',action:'goodbye',expression:'E14',effect:'sparkle',durationMs:3400,cooldownMs:12000,caption:'今天也辛苦啦。明天信箱见。'}),
]);

const BY_ID = Object.fromEntries(COZY_REACTIONS.map(item=>[item.id,item]));
const COMMANDS = new Map([
  ['摸摸','pet'],['摸头','pet'],['摸摸头','pet'],['摸摸阿鲸','pet'],['给阿鲸摸摸头','pet'],
  ['咖啡','coffee'],['递杯咖啡','coffee'],['递咖啡','coffee'],['给阿鲸咖啡','coffee'],
  ['敲信箱','letter'],['敲敲信箱','letter'],['递信','letter'],
  ['安静陪伴','quiet'],['陪她歇一会','quiet'],['歇一会','quiet'],['一起休息','quiet'],
  ['收工','finish'],['收工打卡','finish'],['辛苦啦','finish'],
]);

/** Only short, explicit commands match. Questions and negated requests keep flowing to chat. */
export function matchCozyCommand(text){
  if(typeof text!=='string'||text.length>64)return null;
  const key=text.normalize('NFKC').trim().replace(/^#\s*/,'').replace(/[!！。～~]+$/u,'').trim();
  return COMMANDS.get(key)||null;
}

export function createCozyInteractions({onReaction=()=>{},isBusy=()=>false,now=Date.now}={}){
  if(typeof onReaction!=='function'||typeof isBusy!=='function'||typeof now!=='function')throw new TypeError('cozy callbacks must be functions');
  let enabled=true,lastEnd=-Infinity,serial=0,active=null,disposed=false;
  const cooldowns=new Map(),listeners=new Set();
  const time=()=>{const n=now();if(!Number.isFinite(n))throw new TypeError('invalid cozy clock');return n;};
  const busy=()=>Boolean(isBusy());
  function snapshot(){
    const t=time(),locked=busy();
    return {enabled:enabled&&!disposed,busy:locked,active:active&&active.expiresAt>t?{...active}:null,
      items:COZY_REACTIONS.map(item=>({id:item.id,remainingMs:Math.max(0,lastEnd-t,(cooldowns.get(item.id)||0)-t)}))};
  }
  function publish(){for(const fn of listeners)fn(snapshot());}
  function trigger(id,{source='button'}={}){
    const item=BY_ID[id];
    if(!item)return {accepted:false,reason:'unknown'};
    if(!enabled||disposed)return {accepted:false,reason:'disabled'};
    if(busy())return {accepted:false,reason:'busy'};
    const t=time(),remainingMs=Math.max(0,lastEnd-t,(cooldowns.get(id)||0)-t);
    if(remainingMs>0)return {accepted:false,reason:'cooldown',remainingMs};
    const reaction={id,serial:serial+1,action:item.action,expression:item.expression,effect:item.effect,caption:item.caption,
      durationMs:item.durationMs,startedAt:t,expiresAt:t+item.durationMs,source:source==='danmaku'?'danmaku':source==='keyboard'?'keyboard':'button'};
    if(onReaction({...reaction})===false)return {accepted:false,reason:'busy'};
    serial++;active=reaction;lastEnd=reaction.expiresAt;cooldowns.set(id,t+item.cooldownMs);publish();
    return {accepted:true,reaction:{...reaction}};
  }
  return {
    trigger,
    route(text){const id=matchCozyCommand(text);return id?{matched:true,...trigger(id,{source:'danmaku'})}:{matched:false,accepted:false,reason:'not-command'};},
    snapshot,
    setEnabled(value){enabled=Boolean(value);if(!enabled)active=null;publish();return snapshot();},
    // Yield to speech/rehearsal/programmes without letting cancelled clicks spam again.
    cancelActive(){active=null;publish();return snapshot();},
    reset(){active=null;lastEnd=-Infinity;cooldowns.clear();publish();return snapshot();},
    subscribe(fn){if(typeof fn!=='function')throw new TypeError('listener must be a function');listeners.add(fn);return ()=>listeners.delete(fn);},
    dispose(){disposed=true;active=null;listeners.clear();},
  };
}

/** Optional controller UI; import cozy-interactions.css on the host page. */
export function mountCozyPanel(container,controller,{keyboardTarget=globalThis.document,onStatus=()=>{}}={}){
  if(!container?.ownerDocument||!controller?.trigger)throw new TypeError('cozy panel needs a DOM container and controller');
  const doc=container.ownerDocument,root=doc.createElement('section');root.className='cozy-panel';root.setAttribute('aria-label','阿鲸的小互动');
  const title=doc.createElement('h3');title.textContent='给深海工作室一点小回应';root.append(title);
  const intro=doc.createElement('p');intro.className='cozy-hint';intro.textContent='短动作与小表情 · 说话时先等她讲完';root.append(intro);
  const grid=doc.createElement('div');grid.className='cozy-buttons';root.append(grid);
  const status=doc.createElement('p');status.className='cozy-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.textContent='也可发「#摸摸头」「#咖啡」「#敲信箱」「#安静陪伴」「#收工」。';
  const buttons=new Map();
  function respond(id,source){
    const result=controller.trigger(id,{source});
    status.textContent=result.accepted?result.reaction.caption:result.reason==='busy'?'她正在认真回应，等这句说完再来。':result.reason==='cooldown'?'让这个小动作慢慢收尾，再来一次。':'小互动已暂停。';
    onStatus(status.textContent,result);render();return result;
  }
  for(const item of COZY_REACTIONS){const button=doc.createElement('button');button.type='button';button.dataset.cozy=item.id;button.title=`${item.label} · Alt + ${item.shortcut}`;button.textContent=item.label;button.addEventListener('click',()=>respond(item.id,'button'));grid.append(button);buttons.set(item.id,button);}
  root.append(status);container.append(root);
  function render(){const s=controller.snapshot();for(const item of COZY_REACTIONS){const button=buttons.get(item.id),remaining=s.items.find(x=>x.id===item.id).remainingMs;button.disabled=!s.enabled||s.busy||remaining>0;button.textContent=remaining>0?`${item.label} · ${Math.ceil(remaining/1000)}s`:item.label;button.setAttribute('aria-label',remaining>0?`${item.label}，${Math.ceil(remaining/1000)}秒后可用`:item.label);}}
  function onKey(event){
    const target=event.target;
    if(event.defaultPrevented||event.repeat||!event.altKey||event.ctrlKey||event.metaKey||target?.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName||''))return;
    const item=COZY_REACTIONS.find(x=>x.shortcut===event.key);if(!item)return;
    event.preventDefault();respond(item.id,'keyboard');
  }
  keyboardTarget?.addEventListener('keydown',onKey);const unsubscribe=controller.subscribe(render);const timer=setInterval(render,250);render();
  return {element:root,dispose(){clearInterval(timer);unsubscribe();keyboardTarget?.removeEventListener('keydown',onKey);root.remove();}};
}

/** Local vector accents, drawn for this project; compatible with the OBS frame. */
export function mountCozyOverlay(container,{origin={x:50,y:44}}={}){
  if(!container?.ownerDocument)throw new TypeError('cozy overlay needs a DOM container');
  const doc=container.ownerDocument,root=doc.createElement('div');root.className='cozy-overlay';root.setAttribute('aria-hidden','true');container.append(root);
  root.style.setProperty('--cozy-x',`${Number.isFinite(origin.x)?origin.x:50}%`);root.style.setProperty('--cozy-y',`${Number.isFinite(origin.y)?origin.y:44}%`);
  let timer=null,lastSerial=null;
  const paths={heart:'M12 21C9 18 2 13 2 7.5C2 1 9 0 12 5C15 0 22 1 22 7.5C22 13 15 18 12 21Z',
    sparkle:'M12 1L15 9L23 12L15 15L12 23L9 15L1 12L9 9Z',
    letter:'M2 4H22V20H2Z M2 4L12 12L22 4',
    steam:'M7 22C0 15 14 13 7 5 M17 19C10 12 24 10 17 2',
    rest:'M5 4H19L5 20H19'};
  function clear(){if(timer!==null)clearTimeout(timer);timer=null;root.replaceChildren();root.removeAttribute('data-effect');}
  function show(reaction){
    if(!reaction||!paths[reaction.effect]){clear();return;}
    if(reaction.serial===lastSerial)return;
    const remaining=Number.isFinite(reaction.expiresAt)?reaction.expiresAt-Date.now():Number.isFinite(reaction.remainingMs)?reaction.remainingMs:Number(reaction.durationMs)||2000;
    if(remaining<=0){clear();lastSerial=reaction.serial;return;}
    const duration=Math.max(1,Math.min(6000,remaining));
    clear();lastSerial=reaction.serial;root.dataset.effect=reaction.effect;
    for(let i=0;i<(reaction.effect==='letter'?1:3);i++){
      const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.classList.add('cozy-accent');svg.style.setProperty('--cozy-i',String(i));
      const path=doc.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',paths[reaction.effect]);svg.append(path);root.append(svg);
    }
    timer=setTimeout(clear,duration);
  }
  return {element:root,show,clear,dispose(){clear();root.remove();}};
}

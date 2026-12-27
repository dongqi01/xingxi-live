/**
 * Shared browser/Node queue. Epoch milliseconds only; no timers, DOM or network.
 * A model result reserves messages. Only complete() (audio ended) consumes them.
 * pause() keeps the current operation; stop()/fail() invalidate its token.
 */
function viewerKey(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || value.length > 160 || !value.trim() || value !== value.trim() || /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f]/.test(value)) throw new TypeError('invalid viewerKey');
  return value;
}

export class InteractionQueue {
  // V31 busy room (public/busy-room.js): with `busyAt` or more distinct letters waiting, `priority(event,{ageMs})`
  // replaces the plain age in the order (newcomers and someone having a hard time first). Off by default.
  constructor({capacity=100,candidateLimit=30,freshnessMs=45000,retryGraceMs=30000,maxSeenIds=10000,now=Date.now,priority=null,busyAt=0}={}) {
    for(const [name,value,min,max] of [['capacity',capacity,1,200],['candidateLimit',candidateLimit,1,80],['freshnessMs',freshnessMs,1,3600000],['retryGraceMs',retryGraceMs,1,3600000],['maxSeenIds',maxSeenIds,1,100000]]) {
      if(!Number.isInteger(value)||value<min||value>max)throw new RangeError(`${name} is out of range`);
    }
    if(typeof now!=='function')throw new TypeError('now must be a clock function');
    if(priority!==null&&typeof priority!=='function')throw new TypeError('priority must be a function');
    if(!Number.isInteger(busyAt)||busyAt<0||busyAt>200)throw new RangeError('busyAt is out of range');
    Object.assign(this,{capacity,candidateLimit,freshnessMs,retryGraceMs,maxSeenIds,_now:now,_priority:priority,busyAt});
    this._entries=new Map();this._seen=new Set();this._lastServed=new Map();
    this._paused=true;this._epoch=0;this._serial=0;this._operation=0;this._active=null;this._held=null;
    // A show (dance, song) holds the letters: the time on stage does not count
    // against their freshness, up to a few minutes (rehearsal 2026-11-05: four
    // comments sent during a dance and a song expired unanswered).
    this._holdSince=null;this.maxHoldMs=180000;
    // Preserved letters survive brief operator pauses/retries, but never hours-old overnight ghosts (e.g. 04:55 晚安 surfacing at 07:45 AM).
    this.maxPreserveMs=600000;
    // After a show there is always a backlog, and thank-yous (dance, gifts, follows)
    // come first: letters that were held get 30 s more once the show is over.
    this.postHoldGraceMs=30000;
    this._stats={received:0,accepted:0,duplicateIds:0,backpressure:0,expired:0,dismissed:0,replies:0,consumed:0,coveredUsers:0,failures:0};
  }
  get size(){return this._entries.size;}
  get paused(){return this._paused;}
  get epoch(){return this._epoch;}
  _time(){const t=this._now();if(!Number.isFinite(t))throw new TypeError('clock must return epoch milliseconds');return t;}
  _event(entry){return {...entry.event};}
  _identity(event){return JSON.stringify(event.viewerKey?['viewer',event.viewerKey]:['local',event.user]);}
  _signature(user,text,key){return JSON.stringify([...(key?['viewer',key]:['local',user.normalize('NFKC').trim()]),text.normalize('NFKC').replace(/\s+/g,' ').trim()]);}
  _current(token){return !!this._active&&token?.epoch===this._epoch&&token.epoch===this._active.token.epoch&&token.id===this._active.token.id;}
  isCurrent(token){return this._current(token);}
  _matches(signatures){return [...this._entries.values()].filter(entry=>signatures.has(entry.signature));}
  _viewActive(){if(!this._active)return null;return {token:{...this._active.token},kind:this._active.kind,messages:this._active.messages.map(m=>({...m})),...(this._active.busy?{busy:true}:{}),...(this._active.reply?{reply:structuredClone(this._active.reply)}:{})};}
  _preserve(signatures){for(const entry of this._matches(signatures)){entry.preserved=true;entry.retryUntil=0;}}
  _remember(id){this._seen.add(id);while(this._seen.size>this.maxSeenIds)this._seen.delete(this._seen.values().next().value);}

  enqueue(value){
    const expired=this.expire();
    if(!value||typeof value!=='object'||typeof value.id!=='string'||!value.id||value.id.length>100||typeof value.text!=='string'||!value.text.trim()||value.text.length>2000)return {accepted:false,reason:'invalid-event',expired};
    let key;try{key=viewerKey(value.viewerKey);}catch{return {accepted:false,reason:'invalid-event',expired};}
    if(this._seen.has(value.id)||this._entries.has(value.id)){this._stats.duplicateIds++;return {accepted:false,reason:'duplicate-id',expired};}
    this._remember(value.id);this._stats.received++;
    if(this.size>=this.capacity){this._stats.backpressure++;return {accepted:false,reason:'capacity',expired};}
    const time=this._time(),user=typeof value.user==='string'&&value.user.trim()?value.user.trim().slice(0,80):'海友';
    const event={id:value.id,user,text:value.text.trim(),...(key?{viewerKey:key}:{}),receivedAt:Number.isFinite(value.receivedAt)?Math.min(time,value.receivedAt):time,origin:value.origin==='demo'?'demo':'user'};
    if(time-event.receivedAt>this.freshnessMs){this._stats.expired++;return {accepted:false,reason:'stale',expired:[...expired,event]};}
    const signature=this._signature(user,event.text,key);
    const related=[...this._entries.values()].find(entry=>entry.signature===signature);
    this._entries.set(event.id,{event,signature,order:++this._serial,preserved:!!related?.preserved,retryUntil:related?.retryUntil||0});
    this._stats.accepted++;
    return {accepted:true,event:{...event},expired};
  }

  _heldFor(entry,time){
    const current=this._holdSince===null?0:Math.max(0,time-Math.max(entry.event.receivedAt,this._holdSince));
    return Math.min(this.maxHoldMs,(entry.held||0)+current);
  }
  expire(){
    const time=this._time(),expired=[];
    for(const [id,entry]of this._entries){
      if(this._active?.signatures.has(entry.signature))continue;
      if(this._paused&&entry.preserved&&time-entry.event.receivedAt<=this.maxPreserveMs)continue;
      if(time-entry.event.receivedAt-this._heldFor(entry,time)<=this.freshnessMs||time<=entry.retryUntil)continue;
      this._entries.delete(id);expired.push(this._event(entry));
    }
    this._stats.expired+=expired.length;
    if(this._held&&!this._matches(this._held.signatures).length)this._held=null;
    return expired;
  }

  resume(){
    if(!this._paused)return this.snapshot();
    const time=this._time();this._paused=false;
    // Only messages protected by a stopped/failed operation get a retry window.
    // Their original age remains unchanged for fairness and UI display.
    for(const entry of this._entries.values())if(entry.preserved){entry.preserved=false;if(time-entry.event.receivedAt<=this.maxPreserveMs)entry.retryUntil=time+this.retryGraceMs;}
    if(this._held&&![...this._entries.values()].some(entry=>this._held.signatures.has(entry.signature)&&time-entry.event.receivedAt<=this.maxPreserveMs))this._held=null;
    if(this._holdSince!==null){for(const entry of this._entries.values()){const held=this._heldFor(entry,time);entry.held=held>0?held+this.postHoldGraceMs:0;}this._holdSince=null;}
    return this.snapshot();
  }
  /** hold: a show pause; the time until resume() does not age the letters. */
  pause({hold=false}={}){
    const time=this._time();
    // Suspending a retry before begin() must not spend its remaining retry grace.
    for(const entry of this._entries.values())if(entry.retryUntil>time){entry.preserved=true;entry.retryUntil=0;}
    if(hold&&this._holdSince===null)this._holdSince=time;
    this._paused=true;return this.snapshot();
  }
  stop(){
    if(this._active)this._preserve(this._active.signatures);
    if(this._held)this._preserve(this._held.signatures);
    this._active=null;this._epoch++;
    return this.pause();
  }

  begin(){
    if(this._paused||this._active)return null;
    this.expire();if(!this.size)return null;
    const token={epoch:this._epoch,id:++this._operation};
    if(this._held){
      const selected=this._matches(this._held.signatures);
      if(selected.length){this._active={token,kind:'playback',messages:selected.map(entry=>this._event(entry)),signatures:new Set(this._held.signatures),reply:structuredClone(this._held.reply)};return this._viewActive();}
      this._held=null;
    }
    const {selected,repeats,busy}=this._rank(new Set());
    this._active={token,kind:'reply',busy,messages:selected.map(entry=>{const count=repeats.get(entry.signature);return {...this._event(entry),...(count>1?{repeats:Math.min(20,count)}:{})};}),signatures:new Set(selected.map(entry=>entry.signature)),reply:null};
    return this._viewActive();
  }
  _rank(skip){
    const time=this._time(),unique=new Map(),repeats=new Map();
    for(const entry of this._entries.values()){
      if(skip.has(entry.signature))continue;
      const previous=unique.get(entry.signature);repeats.set(entry.signature,(repeats.get(entry.signature)||0)+1);
      if(!previous||entry.event.receivedAt<previous.event.receivedAt)unique.set(entry.signature,entry);
    }
    const busy=this.busyAt>0&&!!this._priority&&unique.size>=this.busyAt;
    const age=entry=>Math.max(0,time-entry.event.receivedAt);
    const base=entry=>{if(!busy)return age(entry)/12000;try{const value=Number(this._priority(this._event(entry),{ageMs:age(entry)}));return Number.isFinite(value)?value:age(entry)/12000;}catch{return age(entry)/12000;}};
    // Sending the same words again is asking to be seen: each repeat moves the letter
    // ahead (room comparison 2026-11-05: a question sent six times went unanswered).
    const score=entry=>base(entry)+(entry.event.origin==='user'?.65:0)+Math.min(.35,Math.max(0,time-(this._lastServed.get(this._identity(entry.event))??-Infinity))/30000*.35)+Math.min(1,(repeats.get(entry.signature)-1)*.5);
    const scores=new Map([...unique.values()].map(entry=>[entry,score(entry)]));
    const selected=[...unique.values()].sort((a,b)=>scores.get(b)-scores.get(a)||a.order-b.order).slice(0,this.candidateLimit);
    return {selected,repeats,busy};
  }

  /**
   * V31: the candidates the next begin() would offer, while the current reply is still being spoken,
   * without reserving them (the page writes and voices the next answer meanwhile). Letters of the
   * active and held replies are left out. null when nothing else is waiting.
   */
  peek(){
    if(this._paused)return null;
    const skip=new Set([...(this._active?.signatures||[]),...(this._held?.signatures||[])]);
    const {selected,repeats,busy}=this._rank(skip);if(!selected.length)return null;
    return {busy,messages:selected.map(entry=>{const count=repeats.get(entry.signature);return {...this._event(entry),...(count>1?{repeats:Math.min(20,count)}:{})};})};
  }
  /**
   * V31: start playback of an answer written ahead (see peek). Every letter it answers must still be
   * waiting; otherwise null and nothing changes (the page then asks begin() as usual).
   */
  adopt(reply){
    if(this._paused||this._active||this._held)return null;
    this.expire();
    if(!reply||typeof reply.text!=='string'||!reply.text.trim()||!Array.isArray(reply.replyTo)||!reply.replyTo.length)return null;
    const ids=[...new Set(reply.replyTo)],entries=ids.map(id=>this._entries.get(id));
    if(entries.some(entry=>!entry))return null;
    let saved;try{saved=structuredClone(reply);}catch{return null;}
    const signatures=new Set(entries.map(entry=>entry.signature)),token={epoch:this._epoch,id:++this._operation};
    this._held={reply:saved,signatures};
    this._active={token,kind:'playback',messages:this._matches(signatures).map(entry=>this._event(entry)),signatures:new Set(signatures),reply:structuredClone(saved)};
    return this._viewActive();
  }

  acceptReply(token,reply){
    if(!this._current(token))return {ok:false,reason:'stale-token'};
    if(this._active.reply)return {ok:false,reason:'reply-already-accepted'};
    if(!reply||typeof reply.text!=='string'||!reply.text.trim()||!Array.isArray(reply.replyTo))return {ok:false,reason:'invalid-reply'};
    const candidates=new Map(this._active.messages.map(event=>[event.id,event]));
    const ids=[...new Set(reply.replyTo)];
    if(!ids.length||ids.some(id=>!candidates.has(id)))return {ok:false,reason:'invalid-reply-to'};
    const signatures=new Set(ids.map(id=>{const event=candidates.get(id);return this._signature(event.user,event.text,event.viewerKey);}));
    let saved;try{saved=structuredClone(reply);}catch{return {ok:false,reason:'invalid-reply'};}
    this._held={reply:saved,signatures};
    this._active.signatures=signatures;this._active.reply=saved;this._active.kind='playback';
    const selected=this._matches(signatures).map(entry=>this._event(entry));
    this._active.messages=selected;
    return {ok:true,selected,reply:structuredClone(saved)};
  }

  complete(token){
    if(!this._current(token))return {ok:false,reason:'stale-token',consumed:[]};
    if(!this._active.reply)return {ok:false,reason:'reply-not-ready',consumed:[]};
    const time=this._time(),consumed=this._matches(this._active.signatures).map(entry=>this._event(entry));
    for(const event of consumed){this._entries.delete(event.id);this._lastServed.set(this._identity(event),time);}
    while(this._lastServed.size>this.capacity*2)this._lastServed.delete(this._lastServed.keys().next().value);
    const reply=structuredClone(this._active.reply),coveredUsers=new Set(consumed.map(event=>this._identity(event))).size;
    this._stats.replies++;this._stats.consumed+=consumed.length;this._stats.coveredUsers+=coveredUsers;
    this._active=null;this._held=null;this._epoch++;
    return {ok:true,consumed,reply,coveredUsers};
  }

  fail(token){
    if(!this._current(token))return {ok:false,reason:'stale-token'};
    this._stats.failures++;this.stop();
    return {ok:true,held:!!this._held};
  }

  dismiss(ids){
    const wanted=ids===undefined?new Set(this._entries.keys()):new Set(Array.isArray(ids)?ids:[ids]);
    const affected=[...this._entries.values()].filter(entry=>wanted.has(entry.event.id));
    if(!affected.length)return {dismissed:[]};
    const signatures=new Set(affected.map(entry=>entry.signature));
    const interrupts=this._active&&[...signatures].some(signature=>this._active.signatures.has(signature));
    if(interrupts)this.stop();
    if(this._held&&[...signatures].some(signature=>this._held.signatures.has(signature)))this._held=null;
    for(const entry of affected)this._entries.delete(entry.event.id);
    this._stats.dismissed+=affected.length;
    return {dismissed:affected.map(entry=>this._event(entry)),interrupted:!!interrupts};
  }
  clear(){this.stop();return this.dismiss();}

  snapshot(){
    return {paused:this._paused,epoch:this._epoch,pending:[...this._entries.values()].map(entry=>({...this._event(entry),status:this._active?.signatures.has(entry.signature)?'active':this._held?.signatures.has(entry.signature)?'held':entry.preserved?'preserved':'pending'})),active:this._viewActive(),heldReply:this._held?structuredClone(this._held.reply):null,stats:{...this._stats}};
  }
}

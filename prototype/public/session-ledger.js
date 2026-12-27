// Bounded local session notes. Configuration and credentials are never accepted.
const TYPES=new Set(['received','expired','rejected','reply','audio','played','paused','resumed','stopped','skipped','error','cleared','model']);
const TEXT_FIELDS=new Set(['id','user','text','origin','speechId','source','code','message','voice','style','modelName','recoveryReason']);
const NUMBER_FIELDS=new Set(['waitMs','replyMs','ttsMs','firstSoundMs','totalWaitMs','playMs','covered','characters','modelAttempts']);
const redact=text=>String(text).replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g,'[密钥已隐藏]').slice(0,400);
export class SessionLedger {
  constructor({limit=1000,now=Date.now}={}){this.limit=limit;this.now=now;this.startedAt=now();this.events=[];this.omitted=0;}
  record(type,data={}){
    if(!TYPES.has(type))return;
    const event={type,at:this.now()};
    for(const [key,value]of Object.entries(data)){
      if(TEXT_FIELDS.has(key)&&typeof value==='string')event[key]=redact(value);
      else if(NUMBER_FIELDS.has(key)&&Number.isFinite(value))event[key]=Math.max(0,value);
      else if(key==='cached'&&typeof value==='boolean')event.cached=value;
      else if(key==='replyTo'&&Array.isArray(value))event.replyTo=value.slice(0,100).map(redact);
      else if(key==='usage'&&value&&typeof value==='object'){
        event.usage={};for(const name of ['prompt_tokens','completion_tokens','total_tokens'])if(Number.isFinite(value[name]))event.usage[name]=Math.max(0,value[name]);
      }
    }
    this.events.push(event);if(this.events.length>this.limit){this.events.shift();this.omitted++;}
    return event;
  }
  summary(){
    const played=this.events.filter(e=>e.type==='played');
    const times=played.map(e=>e.firstSoundMs).filter(Number.isFinite).sort((a,b)=>a-b);
    const percentile=p=>times.length?times[Math.max(0,Math.ceil(p*times.length)-1)]:null;
    const usage=this.events.filter(e=>e.type==='reply'||e.type==='error').reduce((sum,e)=>sum+(e.usage?.total_tokens||0),0);
    return {received:this.events.filter(e=>e.type==='received').length,played:played.length,
      expired:this.events.filter(e=>e.type==='expired').length,errors:this.events.filter(e=>e.type==='error').length,
      covered:played.reduce((sum,e)=>sum+(e.covered||0),0),returnedTokens:usage,
      p50:percentile(.5),p95:percentile(.95),samples:times.length,omitted:this.omitted};
  }
  export(){return {format:'xingxi-session-v1',startedAt:new Date(this.startedAt).toISOString(),exportedAt:new Date(this.now()).toISOString(),
    scope:'仅本页记录；用量包含供应商已返回的生成/格式修复结果，不等于完整账单。',summary:this.summary(),events:this.events.map(event=>structuredClone(event))};}
}

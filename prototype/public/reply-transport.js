function cancellation(signal){
  return signal?.reason instanceof Error?signal.reason:new DOMException('本轮回复已取消','AbortError');
}
function checkCancelled(signal){if(signal?.aborted)throw cancellation(signal);}
function wait(ms,{signal}={}){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(cancellation(signal));return;}
    const finish=error=>{clearTimeout(timer);signal?.removeEventListener('abort',aborted);error?reject(error):resolve();};
    const aborted=()=>finish(cancellation(signal));
    const timer=setTimeout(()=>finish(),ms);
    signal?.addEventListener('abort',aborted,{once:true});
  });
}

// V37 断线不冷场 (2026-11-08, Beijing time; operator: 「按这个顺序依次都去做」, recommendation 6). The model could not
// be reached, was rate limited or was unavailable, and nothing was billed (no tokens in the error's usage): the same
// letters are tried again after 4 s and 10 s, so a blip on the network does not stop the show. A timeout or a
// malformed answer may have been billed and still waits for the operator (the project's rule: no silent re-send).
export const UNBILLED_CODES=Object.freeze(['MODEL_NETWORK','MODEL_RATE_LIMIT','MODEL_UNAVAILABLE']);
export const UNBILLED_WAITS=Object.freeze([4000,10000]);
export const unbilledFailure=error=>UNBILLED_CODES.includes(error?.code)&&!(Number(error?.usage?.total_tokens)>0);

/**
 * request(body) is the application's existing transport, including its epoch
 * and late token-usage accounting. This wrapper never aborts that transport or
 * rewrites its result/error. The no-generation local REPLY_BUSY is retried: maxRetries is additional attempts
 * (0..2), with fixed 350 / 700 ms backoff. With unbilledRetries (0..2, off by default) an unbilled provider failure
 * is retried after UNBILLED_WAITS; onUnbilledRetry(error, n) is told before each wait.
 * delay(ms,{signal}) is injectable for deterministic tests.
 */
export async function requestReplyWithBusyRetry(request,body,{signal,delay=wait,maxRetries=2,unbilledRetries=0,onUnbilledRetry=null}={}){
  if(typeof request!=='function'||typeof delay!=='function')throw new TypeError('回复传输和等待必须为函数');
  if(!Number.isInteger(maxRetries)||maxRetries<0||maxRetries>2)throw new RangeError('忙碌重试最多两次');
  if(!Number.isInteger(unbilledRetries)||unbilledRetries<0||unbilledRetries>2)throw new RangeError('断线重试最多两次');
  let busy=0,unbilled=0;
  for(;;){
    checkCancelled(signal);
    try{
      const result=await request(body);
      checkCancelled(signal);
      return result;
    }catch(error){
      checkCancelled(signal);
      if(error?.status===429&&error?.code==='REPLY_BUSY'&&busy<maxRetries){await delay(busy===0?350:700,{signal});busy++;continue;}
      if(unbilled<unbilledRetries&&unbilledFailure(error)){
        try{onUnbilledRetry?.(error,unbilled);}catch{}
        await delay(UNBILLED_WAITS[Math.min(unbilled,UNBILLED_WAITS.length-1)],{signal});unbilled++;continue;
      }
      throw error;
    }
  }
}

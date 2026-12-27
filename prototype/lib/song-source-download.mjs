import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

const MAX_BYTES=100*1024*1024;
const REDIRECTS=new Set([301,302,303,307,308]);
const MESSAGES={
  source_invalid:'音源下载信息无效。',
  source_download_failed:'完整音源下载失败，请稍后重试。',
  source_login_required:'此音源需要登录或访问权限。',
  source_cancelled:'音源下载已取消。',
};
class DownloadError extends Error{
  constructor(reason){super(MESSAGES[reason]);this.reason=reason;}
}
const fault=reason=>new DownloadError(reason);

function allowedUrl(value){
  if(typeof value!=='string'||value.length>8192||/[\s\\\u0000-\u001f\u007f]/u.test(value))throw fault('source_invalid');
  let url;try{url=new URL(value);}catch{throw fault('source_invalid');}
  if(url.protocol!=='https:'||url.username||url.password||url.port&&url.port!=='443'||url.hash)throw fault('source_invalid');
  if(url.hostname!=='archive.org'&&!/^[a-z0-9-]+\.(?:us|eu|ca)\.archive\.org$/.test(url.hostname))throw fault('source_invalid');
  return url;
}
function sourceInfo(source){
  if(!source||typeof source!=='object'||Array.isArray(source)||source.provider!=='archive')throw fault('source_invalid');
  const url=allowedUrl(source.audioUrl);
  const match=url.pathname.match(/^\/download\/([A-Za-z0-9][A-Za-z0-9._-]*)\/([^/]+)$/);
  if(url.hostname!=='archive.org'||url.search||!match)throw fault('source_invalid');
  const itemId=match[1];let filename;
  try{filename=decodeURIComponent(match[2]);}catch{throw fault('source_invalid');}
  if(!filename||filename==='.'||filename==='..'||/[\/\\\u0000-\u001f\u007f]/u.test(filename))throw fault('source_invalid');
  if(source.itemId!==undefined&&source.itemId!==itemId||source.filename!==undefined&&source.filename!==filename)throw fault('source_invalid');
  if(source.id!==undefined&&source.id!==itemId&&source.id!==itemId+'/'+filename)throw fault('source_invalid');
  let byteSize=null;
  if(source.byteSize!==undefined&&source.byteSize!==null){
    if(typeof source.byteSize!=='number'&&!(typeof source.byteSize==='string'&&/^\d+$/.test(source.byteSize)))throw fault('source_invalid');
    byteSize=Number(source.byteSize);
    if(!Number.isSafeInteger(byteSize)||byteSize<=0||byteSize>MAX_BYTES)throw fault('source_invalid');
  }
  let md5=null;
  if(source.md5!==undefined&&source.md5!==null){
    if(typeof source.md5!=='string'||!/^[a-f\d]{32}$/i.test(source.md5))throw fault('source_invalid');
    md5=source.md5.toLowerCase();
  }
  return {url,byteSize,md5};
}
function discard(body){
  try{Promise.resolve(body?.cancel()).catch(()=>{});}catch{}
}

/** Download only public Archive media; callers own scratch-directory cleanup
 * and must probe/decode the result before making it a usable song source. */
export async function downloadArchiveAudio(source,outputPath,{fetchImpl=fetch,signal}={}){
  let handle,reader,controller,callerSignal;
  try{
    const info=sourceInfo(source);
    if(typeof fetchImpl!=='function'||typeof outputPath!=='string'||!path.isAbsolute(outputPath)||/^(?:\\\\|\/\/)/.test(outputPath)||outputPath.includes('\0'))throw fault('source_invalid');
    if(signal!==undefined&&!(signal instanceof AbortSignal))throw fault('source_invalid');
    callerSignal=signal;
    controller=new AbortController();
    const combined=AbortSignal.any([controller.signal,AbortSignal.timeout(90_000),...(signal?[signal]:[])]);
    const aborted=()=>fault(callerSignal?.aborted?'source_cancelled':'source_download_failed');
    const check=()=>{if(combined.aborted)throw aborted();};
    // Also bound injected fetch/read implementations that do not react to a
    // signal themselves; native fetch still receives the same deadline.
    const wait=action=>new Promise((resolve,reject)=>{
      const finish=(callback,value)=>{combined.removeEventListener('abort',onAbort);callback(value);};
      const onAbort=()=>finish(reject,aborted());
      if(combined.aborted){onAbort();return;}
      combined.addEventListener('abort',onAbort,{once:true});
      Promise.resolve().then(()=>{check();return action();}).then(value=>finish(resolve,value),error=>finish(reject,error));
    });
    check();
    handle=await fs.open(outputPath,'wx',0o600);
    check();
    let url=info.url,response;
    for(let hops=0;;hops++){
      response=await wait(()=>fetchImpl(url.href,{
        method:'GET',redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:combined,
        headers:{accept:'audio/*, application/octet-stream;q=0.9, */*;q=0.1','accept-encoding':'identity'},
      }));
      check();
      if(response.status===401||response.status===403){discard(response.body);throw fault('source_login_required');}
      if(!REDIRECTS.has(response.status))break;
      discard(response.body);
      const location=response.headers?.get('location');
      if(!location||hops>=4)throw fault('source_download_failed');
      let next;try{next=new URL(location,url).href;}catch{throw fault('source_invalid');}
      url=allowedUrl(next);
      if(/^\/(?:account\/login(?:\.php)?|login|signin)(?:[/?]|$)/i.test(url.pathname))throw fault('source_login_required');
    }
    if(response.status!==200){discard(response.body);throw fault('source_download_failed');}
    const length=response.headers?.get('content-length');
    if(length!==null&&length!==undefined){
      if(!/^\d+$/.test(length)||!Number.isSafeInteger(Number(length))||Number(length)>MAX_BYTES||info.byteSize!==null&&Number(length)!==info.byteSize){discard(response.body);throw fault('source_download_failed');}
    }
    // Content-Type is advisory. The caller verifies the actual audio format.
    if(typeof response.body?.getReader!=='function')throw fault('source_download_failed');
    reader=response.body.getReader();
    const sha256=createHash('sha256'),md5=createHash('md5');let bytes=0;
    for(;;){
      const {done,value}=await wait(()=>reader.read());
      check();if(done)break;
      if(!(value instanceof Uint8Array))throw fault('source_download_failed');
      if(bytes+value.byteLength>MAX_BYTES||info.byteSize!==null&&bytes+value.byteLength>info.byteSize)throw fault('source_download_failed');
      const chunk=Buffer.from(value.buffer,value.byteOffset,value.byteLength);
      let offset=0;
      while(offset<chunk.length){
        check();
        const {bytesWritten}=await handle.write(chunk,offset,chunk.length-offset,null);
        if(!bytesWritten)throw fault('source_download_failed');
        offset+=bytesWritten;
      }
      bytes+=chunk.length;sha256.update(chunk);md5.update(chunk);
    }
    if(bytes===0||info.byteSize!==null&&bytes!==info.byteSize||length!==null&&length!==undefined&&bytes!==Number(length)||info.md5&&md5.digest('hex')!==info.md5)throw fault('source_download_failed');
    check();
    return {bytes,sha256:sha256.digest('hex')};
  }catch(error){
    if(callerSignal?.aborted)throw fault('source_cancelled');
    if(error instanceof DownloadError)throw error;
    throw fault('source_download_failed');
  }finally{
    controller?.abort();
    if(reader){try{Promise.resolve(reader.cancel()).catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
    if(handle)await handle.close().catch(()=>{});
  }
}

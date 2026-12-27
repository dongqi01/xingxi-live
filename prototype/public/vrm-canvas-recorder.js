// Records the actual local WebGL canvas. No microphone, network or audio track.
const WEBM_TYPES=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];
export function createVrmCanvasRecorder(canvas,{
 onState=()=>{},onComplete=()=>{},MediaRecorderImpl=globalThis.MediaRecorder,
 urlApi=globalThis.URL,maxBytes=32*1024*1024,
}={}){
 const mimeType=WEBM_TYPES.find(type=>{
  try{return MediaRecorderImpl?.isTypeSupported?.(type)===true;}catch{return false;}
 })||'';
 const supported=!!(mimeType&&typeof MediaRecorderImpl==='function'&&typeof canvas?.captureStream==='function'&&typeof urlApi?.createObjectURL==='function'&&typeof urlApi?.revokeObjectURL==='function');
 const budget=Number.isSafeInteger(maxBytes)&&maxBytes>0?Math.min(maxBytes,32*1024*1024):32*1024*1024;
 let status='idle',error='',active=null,resultUrl='',disposed=false;
 const getState=()=>({supported,status,mimeType,error});
 const notify=()=>onState(getState());
 function revoke(){if(resultUrl){urlApi.revokeObjectURL(resultUrl);resultUrl='';}}
 function release(session){
  if(!session||session.released)return;
  session.released=true;
  for(const track of session.stream?.getTracks?.()||[])track.stop();
 }
 function abandon(session){
  if(!session)return;
  if(active===session)active=null;
  session.recorder.ondataavailable=null;session.recorder.onstop=null;session.recorder.onerror=null;
  try{if(session.recorder.state!=='inactive')session.recorder.stop();}catch{}
  release(session);session.chunks.length=0;
 }
 function fail(message,session=active){
  abandon(session);revoke();status='error';error=message;notify();
 }
 function start(){
  if(disposed||active)return false;
  revoke();error='';
  if(!supported){status='error';error='当前浏览器不支持本地 WebM 录制。';notify();return false;}
  let stream=null,session=null;
  try{
   stream=canvas.captureStream(30);
   // Canvas capture normally contains only video. Keep that contract explicit.
   for(const track of stream.getAudioTracks?.()||[]){stream.removeTrack(track);track.stop();}
   if(!(stream.getVideoTracks?.().length>0))throw new Error('Missing video track');
   const recorder=new MediaRecorderImpl(stream,{mimeType,videoBitsPerSecond:4_000_000});
   session={stream,recorder,chunks:[],bytes:0,released:false};active=session;
   recorder.ondataavailable=event=>{
    if(active!==session||disposed||!event.data?.size)return;
    session.bytes+=event.data.size;
    if(session.bytes>budget){fail('录制超过 32 MB 上限，已停止并丢弃片段。',session);return;}
    session.chunks.push(event.data);
   };
   recorder.onerror=()=>{if(active===session&&!disposed)fail('浏览器录制失败，片段未保存。',session);};
   recorder.onstop=()=>{
    if(active!==session||disposed){release(session);return;}
    active=null;release(session);
    recorder.ondataavailable=null;recorder.onstop=null;recorder.onerror=null;
    if(!session.bytes){status='error';error='没有录到视频帧，请重新试演。';notify();return;}
    const actualType=recorder.mimeType||mimeType;
    const blob=new Blob(session.chunks,{type:actualType});session.chunks.length=0;
    try{resultUrl=urlApi.createObjectURL(blob);}catch{status='error';error='无法创建本地下载文件。';notify();return;}
    status='ready';error='';notify();onComplete({url:resultUrl,mimeType:actualType,blob});
   };
   recorder.start(500);status='recording';notify();return true;
  }catch{
   if(session)abandon(session);else for(const track of stream?.getTracks?.()||[])track.stop();
   status='error';error='无法开始画面录制，请确认浏览器支持 Canvas 视频。';notify();return false;
  }
 }
 function stop(){
  if(!active||status!=='recording'||disposed)return;
  status='stopping';notify();
  try{active.recorder.stop();}catch{fail('无法完成录制，片段未保存。');}
 }
 function cancel(){
  if(disposed)return;
  abandon(active);revoke();status='idle';error='';notify();
 }
 function dispose(){
  if(disposed)return;
  abandon(active);revoke();disposed=true;status='disposed';error='';notify();
 }
 return {start,stop,cancel,dispose,getState};
}

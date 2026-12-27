// User-selected local game video. Signalling stays in the browser's same-origin
// storage partition; no server upload, STUN service, recording, or audio relay.
const PROTOCOL='ajing-game-capture-v1';
const DEFAULT_SESSION='ajing-local';
const HEARTBEAT_MS=2000, STALE_MS=15000, MAX_PEERS=8;
const id=()=>globalThis.crypto?.randomUUID?.()||`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
const isId=value=>typeof value==='string'&&/^[a-zA-Z0-9_.-]{1,128}$/.test(value);
const validSession=value=>isId(value)?value:DEFAULT_SESSION;
const quiet=fn=>{try{return fn();}catch{return undefined;}};
const stopTracks=stream=>stream?.getTracks?.().forEach(track=>quiet(()=>track.stop()));
const description=(value,type)=>value?.type===type&&typeof value.sdp==='string'&&value.sdp.length<=200000?{type,sdp:value.sdp}:null;
const rtcConfig=()=>({iceServers:[],bundlePolicy:'max-bundle'});

export const GAME_CAPTURE_WINDOW_HINT='请选择具体游戏窗口；不要选择整个桌面或包含私人消息的窗口。游戏声音请由直播的统一音频链路采集。';

/** Fixed, non-sensitive errors: native error.message may contain device details. */
export function gameCaptureError(error){
  switch(error?.name){
    case 'NotAllowedError':return {status:'cancelled',code:'permission_denied',message:'未开始共享：你取消了选择，或浏览器未获共享许可。需要时可再次点击选择游戏窗口。'};
    case 'AbortError':return {status:'cancelled',code:'cancelled',message:'窗口共享已取消，可以重新选择。'};
    case 'InvalidStateError':return {status:'error',code:'user_gesture_required',message:'请在导演台直接点击“选择游戏窗口”，并保持页面处于前台。'};
    case 'NotFoundError':return {status:'error',code:'window_not_found',message:'没有找到可共享的窗口，请先打开游戏。'};
    case 'NotReadableError':return {status:'error',code:'capture_unavailable',message:'暂时无法读取这个窗口，请检查系统共享权限或选择其他游戏窗口。'};
    case 'TypeError':return {status:'error',code:'options_unsupported',message:'当前浏览器不支持这些窗口共享选项，请尝试新版 Chrome 或 Edge。'};
    default:return {status:'error',code:'capture_failed',message:'游戏窗口共享未能启动，请重新选择窗口。'};
  }
}

function createChannel(sessionId,handler){
  if(typeof globalThis.BroadcastChannel!=='function')return null;
  try{
    const channel=new globalThis.BroadcastChannel(`${PROTOCOL}:${sessionId}`);
    channel.onmessage=event=>{
      const m=event.data;
      if(!m||m.protocol!==PROTOCOL||m.sessionId!==sessionId||typeof m.type!=='string')return;
      handler(m);
    };
    return channel;
  }catch{return null;}
}
function post(channel,sessionId,message){quiet(()=>channel?.postMessage({...message,protocol:PROTOCOL,sessionId}));}
function bindVideo(video,stream,onBlocked){
  if(!video)return;
  video.muted=true;video.defaultMuted=true;video.autoplay=true;video.playsInline=true;
  video.setAttribute?.('muted','');video.setAttribute?.('playsinline','');
  video.srcObject=stream;
  if(stream){
    try{Promise.resolve(video.play?.()).catch(()=>{if(video.srcObject===stream)onBlocked?.();});}
    catch{onBlocked?.();}
  }else quiet(()=>video.pause?.());
}
function releaseVideo(video,owned){
  if(video?.srcObject===owned)bindVideo(video,null);
}
function pageCleanup(dispose){
  globalThis.addEventListener?.('pagehide',dispose);
  globalThis.addEventListener?.('beforeunload',dispose);
  return ()=>{globalThis.removeEventListener?.('pagehide',dispose);globalThis.removeEventListener?.('beforeunload',dispose);};
}
function closePeer(peer){
  if(!peer)return;
  peer.closed=true;peer.pc.onicecandidate=null;peer.pc.ontrack=null;peer.pc.onconnectionstatechange=null;
  peer.pc.oniceconnectionstatechange=null;
  quiet(()=>peer.pc.close());
}
async function addCandidate(peer,candidate){
  if(peer.closed)return;
  if(!peer.pc.remoteDescription){if(peer.candidates.length<64)peer.candidates.push(candidate);return;}
  await peer.pc.addIceCandidate(candidate);
}
async function drainCandidates(peer){
  for(const candidate of peer.candidates.splice(0)){if(peer.closed)return;await peer.pc.addIceCandidate(candidate);}
}
function candidateData(value){
  if(value===null)return null;
  if(!value||typeof value.candidate!=='string'||value.candidate.length>4096)return undefined;
  return {candidate:value.candidate,sdpMid:typeof value.sdpMid==='string'?value.sdpMid:null,sdpMLineIndex:Number.isInteger(value.sdpMLineIndex)?value.sdpMLineIndex:null,...(typeof value.usernameFragment==='string'?{usernameFragment:value.usernameFragment}:{} )};
}

/**
 * start() MUST be called directly from a click handler. start() returns a state
 * snapshot, including friendly cancellation/error states; it never logs labels.
 * audio is opt-in and local only: every attached preview is muted, and peers
 * receive video tracks exclusively. attach(video) returns a detach function.
 */
export function createGameCaptureSender({onStatus=()=>{},sessionId=DEFAULT_SESSION,audio=false}={}){
  sessionId=validSession(sessionId);
  const senderId=id(),videos=new Set(),peers=new Map();
  let stream=null,captureId=null,disposed=false,generation=0,pending=null,trackCleanups=[];
  let status='idle',code='ready',message=GAME_CAPTURE_WINDOW_HINT;
  let channel=createChannel(sessionId,m=>void receive(m));
  const getState=()=>({status,code,message,active:!!stream,pending:status==='choosing',receiverCount:[...peers.values()].filter(p=>p.pc.connectionState==='connected').length,connectingCount:[...peers.values()].filter(p=>p.pc.connectionState!=='connected').length,sessionId,audioCaptured:!!stream?.getAudioTracks?.().length});
  const emit=(next={})=>{({status= status,code=code,message=message}=next);quiet(()=>onStatus(getState()));return getState();};
  const send=m=>post(channel,sessionId,{...m,senderId,captureId:m.captureId??captureId});
  const alive=peer=>!disposed&&stream&&captureId===peer.captureId&&peers.get(peer.receiverId)===peer&&!peer.closed;
  function dropPeer(receiverId,notify=true){
    const peer=peers.get(receiverId);if(!peer)return;
    peers.delete(receiverId);closePeer(peer);
    if(notify)send({type:'peer-closed',to:receiverId,captureId:peer.captureId,peerId:peer.peerId});
    if(!disposed)emit();
  }
  function end(nextStatus='stopped',nextCode='stopped',nextMessage='游戏窗口共享已停止。'){
    generation++;pending=null;
    const oldStream=stream,oldCapture=captureId;
    stream=null;captureId=null;
    if(oldCapture)send({type:'stopped',captureId:oldCapture});
    trackCleanups.splice(0).forEach(fn=>fn());
    for(const receiverId of [...peers.keys()])dropPeer(receiverId,false);
    for(const video of videos)releaseVideo(video,oldStream);
    stopTracks(oldStream);
    return emit({status:nextStatus,code:nextCode,message:nextMessage});
  }
  async function offer(receiverId){
    if(!stream||disposed||peers.has(receiverId)||peers.size>=MAX_PEERS)return;
    let peer;
    try{
      const pc=new globalThis.RTCPeerConnection(rtcConfig());
      peer={pc,receiverId,peerId:id(),captureId,candidates:[],closed:false,lastSeen:Date.now(),createdAt:Date.now()};
      peers.set(receiverId,peer);
      pc.onicecandidate=event=>{if(alive(peer))send({type:'ice',to:receiverId,peerId:peer.peerId,captureId:peer.captureId,candidate:event.candidate?.toJSON?.()??event.candidate??null});};
      pc.onconnectionstatechange=()=>{
        if(!alive(peer))return;
        if(['failed','closed','disconnected'].includes(pc.connectionState)){dropPeer(receiverId);return;}
        emit();
      };
      pc.oniceconnectionstatechange=()=>{if(alive(peer)&&['failed','closed','disconnected'].includes(pc.iceConnectionState))dropPeer(receiverId);};
      // Never attach an audio track to a peer, even if capture was audio-opt-in.
      const videoOnly=new globalThis.MediaStream(stream.getVideoTracks());
      for(const track of videoOnly.getVideoTracks())pc.addTrack(track,videoOnly);
      const local=await pc.createOffer();if(!alive(peer))return;
      await pc.setLocalDescription(local);if(!alive(peer))return;
      send({type:'offer',to:receiverId,captureId:peer.captureId,peerId:peer.peerId,description:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});
      emit();
    }catch{if(peer&&peers.get(receiverId)===peer)dropPeer(receiverId);}
  }
  async function receive(m){
    if(disposed||!stream)return;
    if(m.type==='discover'&&isId(m.receiverId)){
      send({type:'available',to:m.receiverId});return;
    }
    if(m.to!==senderId||m.senderId!==undefined&&m.senderId!==senderId||m.captureId!==captureId||!isId(m.receiverId))return;
    if(m.type==='join'){await offer(m.receiverId);return;}
    const peer=peers.get(m.receiverId);
    if(!peer||m.peerId!==peer.peerId)return;
    peer.lastSeen=Date.now();
    if(m.type==='leave'){dropPeer(m.receiverId,false);return;}
    if(m.type==='receiver-alive')return;
    try{
      if(m.type==='answer'){
        const remote=description(m.description,'answer');
        if(!remote||peer.answerPending||peer.pc.remoteDescription)return;
        peer.answerPending=true;
        await peer.pc.setRemoteDescription(remote);if(!alive(peer))return;
        await drainCandidates(peer);
      }else if(m.type==='ice'){
        const candidate=candidateData(m.candidate);if(candidate!==undefined)await addCandidate(peer,candidate);
      }
    }catch{if(alive(peer))dropPeer(m.receiverId);}
  }
  function start(){
    if(disposed)return Promise.resolve(getState());
    if(stream)return Promise.resolve(getState());
    if(pending)return pending;
    if(globalThis.isSecureContext===false||typeof globalThis.navigator?.mediaDevices?.getDisplayMedia!=='function'||!channel||typeof globalThis.RTCPeerConnection!=='function'||typeof globalThis.MediaStream!=='function'){
      return Promise.resolve(emit({status:'unsupported',code:'unsupported',message:'当前页面环境不支持窗口共享，请用新版 Chrome 或 Edge 打开同一 localhost 地址。'}));
    }
    const attempt=++generation;
    emit({status:'choosing',code:'select_window',message:GAME_CAPTURE_WINDOW_HINT});
    if(disposed||generation!==attempt)return Promise.resolve(getState());
    // Do not await anything before this call: the browser requires transient activation.
    let selection;
    try{selection=globalThis.navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'window'},audio:audio===true,preferCurrentTab:false,selfBrowserSurface:'exclude',monitorTypeSurfaces:'exclude',surfaceSwitching:'exclude',systemAudio:'exclude'});}
    catch(error){return Promise.resolve(emit(gameCaptureError(error)));}
    pending=Promise.resolve(selection).then(selected=>{
      if(disposed||generation!==attempt){stopTracks(selected);return getState();}
      const tracks=selected?.getVideoTracks?.()||[];
      if(!tracks.length||tracks.every(track=>track.readyState==='ended')){stopTracks(selected);return emit({status:'error',code:'no_video',message:'所选窗口没有可用的视频画面，请重新选择。'});}
      if(tracks.some(track=>quiet(()=>track.getSettings?.().displaySurface)==='monitor')){stopTracks(selected);return emit({status:'error',code:'window_required',message:'已停止整屏共享。请重新选择具体游戏窗口或游戏标签页。'});}
      if(audio!==true)selected.getAudioTracks?.().forEach(track=>{quiet(()=>selected.removeTrack?.(track));quiet(()=>track.stop());});
      stream=selected;captureId=id();
      for(const track of tracks){
        const ended=()=>{if(stream===selected)end('ended','track_ended','所选游戏窗口已停止共享；需要继续时请重新选择窗口。');};
        track.addEventListener('ended',ended);trackCleanups.push(()=>track.removeEventListener('ended',ended));
      }
      for(const video of videos)bindVideo(video,stream,()=>emit({code:'preview_blocked',message:'窗口已共享；本地预览播放被浏览器暂停，请点击预览的播放按钮。'}));
      emit({status:'capturing',code:'capturing',message:'正在共享所选游戏窗口；直播输出仅接收视频。'});
      send({type:'available'});
      return getState();
    }).catch(error=>generation===attempt&&!disposed?emit(gameCaptureError(error)):getState()).finally(()=>{if(generation===attempt)pending=null;});
    return pending;
  }
  function stop(){return disposed||!stream&&!pending&&status!=='choosing'?getState():end();}
  function attach(video){
    if(disposed||!video)return ()=>{};
    videos.add(video);bindVideo(video,stream,()=>emit({code:'preview_blocked',message:'请点击本地预览的播放按钮。'}));
    return ()=>{videos.delete(video);releaseVideo(video,stream);};
  }
  const timer=globalThis.setInterval(()=>{
    if(!stream||disposed)return;
    send({type:'available'});
    for(const [receiverId,peer] of peers){if(Date.now()-peer.lastSeen>STALE_MS||peer.pc.connectionState!=='connected'&&Date.now()-peer.createdAt>STALE_MS)dropPeer(receiverId);}
  },HEARTBEAT_MS);timer?.unref?.();
  let removePageListeners=()=>{};
  function dispose(){
    if(disposed)return;
    disposed=true;end('disposed','disposed','游戏窗口采集已关闭。');
    globalThis.clearInterval(timer);removePageListeners();videos.clear();
    if(channel){channel.onmessage=null;quiet(()=>channel.close());channel=null;}
  }
  removePageListeners=pageCleanup(dispose);emit();
  return {start,stop,attach,dispose,getState};
}

/** A muted video-only viewer. Never prompts for capture, even after reconnect. */
export function createGameCaptureReceiver(video,{onStatus=()=>{},sessionId=DEFAULT_SESSION}={}){
  sessionId=validSession(sessionId);
  const receiverId=id();
  let disposed=false,selection=null,peer=null,stream=null,earlyIce=new Map();
  let status='waiting',code='waiting',message='等待导演台选择游戏窗口。';
  let channel=createChannel(sessionId,m=>void receive(m));
  const emit=(next={})=>{({status=status,code=code,message=message}=next);quiet(()=>onStatus({status,code,message,active:!!stream,sessionId,silent:true}));};
  const send=m=>post(channel,sessionId,{...m,receiverId});
  const alive=p=>!disposed&&peer===p&&!p.closed;
  function clear(nextStatus='waiting',nextCode='waiting',nextMessage='等待导演台选择游戏窗口。',notify=true){
    const previous=peer,oldStream=stream;
    peer=null;stream=null;selection=null;earlyIce.clear();
    if(previous){
      if(notify)send({type:'leave',to:previous.senderId,captureId:previous.captureId,peerId:previous.peerId});
      closePeer(previous);
      previous.removeTrackListeners?.forEach(fn=>fn());
    }
    releaseVideo(video,oldStream);stopTracks(oldStream);
    emit({status:nextStatus,code:nextCode,message:nextMessage});
  }
  function discover(){if(!disposed&&channel)send({type:'discover'});}
  async function acceptOffer(m){
    if(peer)return;
    const remote=description(m.description,'offer');if(!remote||!isId(m.peerId))return;
    let p;
    try{
      const pc=new globalThis.RTCPeerConnection(rtcConfig());
      p={pc,peerId:m.peerId,senderId:m.senderId,captureId:m.captureId,candidates:earlyIce.get(m.peerId)||[],closed:false,removeTrackListeners:[]};
      earlyIce.clear();peer=p;
      pc.onicecandidate=event=>{if(alive(p))send({type:'ice',to:p.senderId,captureId:p.captureId,peerId:p.peerId,candidate:event.candidate?.toJSON?.()??event.candidate??null});};
      pc.ontrack=event=>{
        const track=event.track;
        if(!alive(p)||track.kind!=='video'){quiet(()=>track.stop());return;}
        if(!stream)stream=new globalThis.MediaStream();
        if(!stream.getTracks().includes(track))stream.addTrack(track);
        const ended=()=>{if(alive(p))clear('ended','track_ended','游戏视频已结束，等待新的窗口共享。');};
        track.addEventListener('ended',ended);p.removeTrackListeners.push(()=>track.removeEventListener('ended',ended));
        bindVideo(video,stream,()=>emit({code:'preview_blocked',message:'已接收到游戏画面，请点击页面播放按钮。'}));
        if(pc.connectionState==='connected')emit({status:'receiving',code:'receiving',message:'游戏画面已接入；此输出保持静音。'});
      };
      const connectionChanged=()=>{
        if(!alive(p))return;
        if(['failed','closed','disconnected'].includes(pc.connectionState)||['failed','closed','disconnected'].includes(pc.iceConnectionState))clear('disconnected','connection_lost','游戏画面连接中断，已清除旧画面，正在等待重新连接。');
        else if(pc.connectionState==='connected'&&stream)emit({status:'receiving',code:'receiving',message:'游戏画面已接入；此输出保持静音。'});
      };
      pc.onconnectionstatechange=connectionChanged;pc.oniceconnectionstatechange=connectionChanged;
      await pc.setRemoteDescription(remote);if(!alive(p))return;
      await drainCandidates(p);if(!alive(p))return;
      const answer=await pc.createAnswer();if(!alive(p))return;
      await pc.setLocalDescription(answer);if(!alive(p))return;
      send({type:'answer',to:p.senderId,captureId:p.captureId,peerId:p.peerId,description:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});
    }catch{if(p&&alive(p))clear('error','connection_failed','暂时无法连接游戏画面，请确认导演台和输出页使用同一浏览器、同一地址。');}
  }
  async function receive(m){
    if(disposed||!supported||!isId(m.senderId)||!isId(m.captureId)||m.to!==undefined&&m.to!==receiverId)return;
    if(m.type==='available'){
      if(selection){
        if(selection.senderId!==m.senderId||selection.captureId!==m.captureId)return;
        selection.lastSeen=Date.now();return;
      }
      selection={senderId:m.senderId,captureId:m.captureId,lastSeen:Date.now(),createdAt:Date.now()};
      emit({status:'connecting',code:'connecting',message:'正在连接所选游戏窗口。'});
      send({type:'join',to:m.senderId,captureId:m.captureId});return;
    }
    if(!selection||selection.senderId!==m.senderId||selection.captureId!==m.captureId)return;
    selection.lastSeen=Date.now();
    if(m.type==='stopped'){clear('stopped','source_stopped','导演台已停止共享游戏窗口。',false);return;}
    if(m.type==='offer'){await acceptOffer(m);return;}
    if(!isId(m.peerId))return;
    if(m.type==='peer-closed'&&peer?.peerId===m.peerId){clear('disconnected','connection_lost','游戏画面连接已断开，等待重新连接。',false);return;}
    if(m.type==='ice'){
      const candidate=candidateData(m.candidate);if(candidate===undefined)return;
      if(!peer){
        // Trickle ICE may reach the channel before the offer finishes posting.
        if(earlyIce.size>=4&&!earlyIce.has(m.peerId))return;
        const items=earlyIce.get(m.peerId)||[];if(items.length<64)items.push(candidate);earlyIce.set(m.peerId,items);return;
      }
      if(peer.peerId!==m.peerId)return;
      const current=peer;
      try{await addCandidate(current,candidate);}catch{if(alive(current))clear('error','connection_failed','游戏视频连接未能建立，请重新连接输出页。');}
    }
  }
  bindVideo(video,null);
  const supported=!!channel&&typeof globalThis.RTCPeerConnection==='function'&&typeof globalThis.MediaStream==='function';
  const timer=globalThis.setInterval(()=>{
    if(disposed||!supported)return;
    if(selection&&(Date.now()-selection.lastSeen>STALE_MS||!stream&&Date.now()-selection.createdAt>STALE_MS))clear('disconnected','source_missing','导演台连接已失效，旧视频已清除。');
    if(peer)send({type:'receiver-alive',to:peer.senderId,captureId:peer.captureId,peerId:peer.peerId});
    else if(!selection)discover();
  },HEARTBEAT_MS);timer?.unref?.();
  let removePageListeners=()=>{};
  function dispose(){
    if(disposed)return;
    disposed=true;clear('disposed','disposed','游戏视频输出已关闭。');
    globalThis.clearInterval(timer);removePageListeners();
    if(channel){channel.onmessage=null;quiet(()=>channel.close());channel=null;}
  }
  removePageListeners=pageCleanup(dispose);
  if(!supported)emit({status:'unsupported',code:'unsupported',message:'当前输出环境不支持浏览器视频接入，请在导演台使用的同一浏览器中打开输出页。'});
  else{emit();discover();}
  return {dispose};
}

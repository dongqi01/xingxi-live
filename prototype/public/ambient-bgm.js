// Quiet original music under chat (V28). The busy comparable rooms are never
// silent; Ajing's chat was, 90 seconds at a time (viewer-view comparison
// 2026-11-05). The loop plays only in chat while the stream output is on, sinks
// under her voice, stops for songs, dances and shorts, and never in rehearsal.
// It goes straight to the speakers, not through the mouth analyser, so she does
// not lip-sync to it. Credits: /dances/audio/CREDITS.html (V28 chat ambience).
export const CHAT_AMBIENT=Object.freeze({
  url:'/dances/audio/ajing-chat-ambient-v1.ogg',sha256:'c59aeaab62610f006de7306ef3f15b4ff004b96a47addeb53e6b823e58678c92',loopSeconds:80,
  // The file is -18 LUFS. V31 (operator's choice 2026-11-07): 0.35, about -27 LUFS in a quiet room and
  // the same 11 dB lower under her voice; at 0.6 it competed with her on phone speakers. It comes back
  // up only after `hold` seconds of silence: between a reply and its aside, or two answers in a busy
  // room, it used to swell for a moment and sink again.
  gain:.35,duckGain:.09,fadeIn:2.5,fadeOut:.4,duck:.08,unduck:.6,hold:1.5,
});

export function createAmbientBgm({getAudioContext,track=CHAT_AMBIENT,fetcher=(...args)=>fetch(...args),decodeAudio=(context,bytes)=>context.decodeAudioData(bytes),cryptoObject=globalThis.crypto,report=()=>{}}={}){
  let buffer=null,loading=null,failed=false,disposed=false,wanted=false,speaking=false,context=null,playing=null,offset=0;
  async function load(){
    if(buffer||failed)return buffer;
    loading??=(async()=>{
      context=await getAudioContext();
      const response=await fetcher(track.url);if(!response.ok)throw Error(`背景音乐读取失败：${response.status}`);
      const bytes=await response.arrayBuffer();
      if(!cryptoObject?.subtle)throw Error('背景音乐校验不可用');
      const digest=await cryptoObject.subtle.digest('SHA-256',bytes),sha=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
      if(sha!==track.sha256)throw Error('背景音乐与登记版本不一致');
      const decoded=await decodeAudio(context,bytes);
      if(!decoded||!Number.isFinite(decoded.duration)||decoded.duration+.05<track.loopSeconds)throw Error('背景音乐不足一整段循环');
      buffer=decoded;return buffer;
    })().catch(error=>{failed=true;report(error);return null;}).finally(()=>{loading=null;});
    return loading;
  }
  const level=()=>speaking?track.duckGain:track.gain;
  async function start(){
    const ready=await load();if(!ready||disposed||!wanted||playing)return;
    const gain=context.createGain(),source=context.createBufferSource(),at=context.currentTime;
    source.buffer=ready;source.loop=true;source.loopStart=0;source.loopEnd=Math.min(ready.duration,track.loopSeconds);
    gain.gain.setValueAtTime(.0001,at);gain.gain.linearRampToValueAtTime(level(),at+track.fadeIn);
    source.connect(gain);gain.connect(context.destination);
    // Pick up where it stopped, so every return to chat does not restart the same bars.
    source.start(at,offset%source.loopEnd);playing={source,gain,startedAt:at,from:offset%source.loopEnd};
    source.onended=()=>{try{source.disconnect();gain.disconnect();}catch{}};
  }
  function stop(){
    if(!playing)return;const {source,gain,startedAt,from}=playing,at=context.currentTime;playing=null;
    offset=(from+Math.max(0,at-startedAt))%track.loopSeconds;
    gain.gain.cancelScheduledValues(at);gain.gain.setValueAtTime(gain.gain.value,at);gain.gain.setTargetAtTime(0,at,track.fadeOut);
    try{source.stop(at+track.fadeOut*4);}catch{}
  }
  function duck(){
    if(!playing)return;const {gain}=playing,at=context.currentTime,current=gain.gain.value;
    gain.gain.cancelScheduledValues(at);gain.gain.setValueAtTime(current,at);
    if(speaking){gain.gain.setTargetAtTime(level(),at,track.duck);return;}
    const hold=Math.max(0,track.hold??0);if(hold)gain.gain.setValueAtTime(current,at+hold);
    gain.gain.setTargetAtTime(level(),at+hold,track.unduck);
  }
  return {
    /** Called often: active = chat with the output on; speaking = her voice is playing. */
    update({active=false,speaking:voice=false}={}){
      if(disposed)return;
      if(voice!==speaking){speaking=voice;duck();}
      if(active&&!wanted){wanted=true;void start();}
      else if(!active&&wanted){wanted=false;stop();}
    },
    state:()=>({wanted,playing:!!playing,mode:playing?'ambient':'idle',song:null,speaking,failed,level:playing?level():0}),
    skip:async()=>({ok:false,reason:'当前是固定轻音乐，没有下一首'}),
    dispose(){disposed=true;wanted=false;stop();},
  };
}

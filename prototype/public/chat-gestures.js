// 聊天时的动作片段（2026-11-16）：聊天画面是三条透明循环片（待机/在想/说话），3D 小人那一层被藏起来，
// 回复里选的动作观众看不到。这里给几个常用动作配了 Flow 做的透明片段：开头和结尾都是待机姿势，
// 所以可以直接盖在循环片上播一次，播完撤掉，接回原来的循环，不跳。
// 触发：帧里 pose.actionSerial 换了（又做了一个动作）且 pose.actionId 有对应片段；同一片段 GESTURE_GAP_MS 内只播一次，
// 免得迎新一个接一个时一直挥手。quiet 的片段（点头、托腮）全程闭着嘴，只在她没在说话时开始（读信、在想），
// 免得声音在放、嘴却不动；挥手、欢呼、鼓掌、摊手本来就是张嘴笑，说话时也能播。不是聊天画面、加餐特写、文件对不上、出错，都不播。片段放在 public/theatre/，随 LFS 分发。
// 2026-11-18 表情专属片段：条目里写了 expressions 的（生气 E03、委屈 E08、害羞 E04），帧里 pose.expressionId 换成这个表情时也触发，而且优先于按动作找的片段——
// 这几种情绪光靠头边的漫画符号（chat-expressions.js）不够：符号底下还是循环片里那张笑脸。同一个表情有两条片段时挑更久没播的那条；都还在间隔里就退回按动作找，再不行由符号顶上。
// 2026-11-18 第三步：常见表情（疑问、得意、开心、累、温柔、慌张、眼睛一亮、心动、无语）也都有了专属片段，回复一句接一句时会一条接一条地播。
// 所以按表情触发的片段之间留 EXPRESSION_REST_MS 的喘息：上一条片段（不管怎么触发的）播完后这么久以内，表情换了也不播片段，由头边的符号顶上；
// 回复里明确做的动作（挥手、鞠躬……）不受这个限制。playingId() 是正在播的片段，氛围特效层（chat-expressions.js 的 mountChatAura）按它出爱心、星星。
import {isChatLoopFrame,isMouthMoving} from './stage-loops.js';

const PUBLISHED=[
// chat-gestures:begin
{"id":"wave","title":"笑着挥手","actions":["wave","goodbye"],"url":"/theatre/gesture-wave.webm","verification":{"sha256":"9f02c2c1cb2800289b6905c2012e01c0396afd716b864596bdd04b50e2ff73b4","width":1080,"height":1920,"duration":6.0}},
{"id":"cheer","title":"举拳欢呼","actions":["cheer"],"url":"/theatre/gesture-cheer.webm","verification":{"sha256":"405049ef2e928747523717f973096f486f6b098ad7c4a8dcd721e29f40ae2f98","width":1080,"height":1920,"duration":6.0}},
{"id":"clap","title":"开心鼓掌","actions":["desk_slap","present"],"url":"/theatre/gesture-clap.webm","verification":{"sha256":"38e8258fc0f7880ab7b4e9304ab638e2b195200e5b1accfb3abd0dc5133ef5e9","width":1080,"height":1920,"duration":6.0}},
{"id":"ponder","title":"托腮思考","quiet":true,"actions":["ponder"],"url":"/theatre/gesture-ponder.webm","verification":{"sha256":"05a0568f852d2a4c9988d8af33539484b270d1ead9ff5dde923be6157559c318","width":1080,"height":1920,"duration":6.0}},
{"id":"nod","title":"笑着点头","quiet":true,"actions":["nod","listen","read_letter"],"url":"/theatre/gesture-nod.webm","verification":{"sha256":"231e095b5c701d7e8353953eeba6ec8dab7e87cc5af03766ebc9a3b5e4ac8c80","width":1080,"height":1920,"duration":6.0}},
{"id":"shrug","title":"摊手耸肩","actions":["shrug"],"url":"/theatre/gesture-shrug.webm","verification":{"sha256":"9196a3d5aa685f896bf25d866c276502a5138abd701de9e4241d1cb5d4ed58ae","width":1080,"height":1920,"duration":6.0}},
{"id":"stretch","title":"伸懒腰","actions":["stretch","rub_eyes"],"url":"/theatre/gesture-stretch.webm","verification":{"sha256":"faa8036b0caf33d744b34ee7f76a77a3d150236fbacec466e035bee136ca2233","width":1080,"height":1920,"duration":6.0}},
{"id":"heart","title":"比心","actions":["finger_heart"],"url":"/theatre/gesture-heart.webm","verification":{"sha256":"f4794922512bff74d835b56d7715e36fd54bb14ef226d7b1c287db0b15866a55","width":1080,"height":1920,"duration":6.0}},
{"id":"bow","title":"鞠躬致谢","quiet":true,"actions":["bow"],"url":"/theatre/gesture-bow.webm","verification":{"sha256":"2238836d36ea98ba6c3a3b50761ecab32248ea82b7d5057d6db97115e5f788db","width":1080,"height":1920,"duration":6.0}},
{"id":"shy","title":"害羞捂脸","actions":["shy_sway"],"expressions":["E04"],"url":"/theatre/gesture-shy.webm","verification":{"sha256":"046792ee48074913d4cf93444454e402acd990c2fe16ee11f546d76a70528494","width":1080,"height":1920,"duration":6.0}},
{"id":"surprise","title":"惊讶捂嘴","actions":["face_cover"],"url":"/theatre/gesture-surprise.webm","verification":{"sha256":"16539b49396ac5b26fa2a91a7f278b777abe1a74cdebe7b2e3923a90f73224d7","width":1080,"height":1920,"duration":6.0}},
{"id":"angry","title":"生气叉腰","actions":["arms_cross"],"expressions":["E03"],"url":"/theatre/gesture-angry.webm","verification":{"sha256":"f372af9c89db42c291e24f979fa0d04957e7adeae2166c631815cb1377549fd2","width":1080,"height":1920,"duration":6.0}},
{"id":"sad","title":"委屈对手指","actions":[],"expressions":["E08"],"url":"/theatre/gesture-sad.webm","verification":{"sha256":"54836dccfcbf86bb06e65eef3122a22bebf3a9309d75df744a9d756cfc9fca6f","width":1080,"height":1920,"duration":6.0}},
{"id":"bashful","title":"害羞捧脸","actions":[],"expressions":["E04"],"url":"/theatre/gesture-bashful.webm","verification":{"sha256":"76d7348f50d762b42f28189db031b6a44a184ecd512d56ee44c20d566a75998e","width":1080,"height":1920,"duration":6.0}},
{"id":"puzzled","title":"歪头疑问","actions":[],"expressions":["E13"],"url":"/theatre/gesture-puzzled.webm","verification":{"sha256":"7ea8f67652a466059721a67b204b6c6ed6f06f494d561f017896868afa50ed5a","width":1080,"height":1920,"duration":6.0}},
{"id":"proud","title":"得意叉腰","actions":[],"expressions":["E05"],"url":"/theatre/gesture-proud.webm","verification":{"sha256":"8334556a1908e8972d059c7da8461b75923007820b99b369e281c588f6cde6a7","width":1080,"height":1920,"duration":6.0}},
{"id":"wink","title":"眨眼比耶","actions":[],"expressions":["E05"],"url":"/theatre/gesture-wink.webm","verification":{"sha256":"2c3da60150b8b679e5655aeaeb811fc67d7cf3cf2fa83662d386a25632f82f73","width":1080,"height":1920,"duration":6.0}},
{"id":"happy","title":"开心握拳","actions":[],"expressions":["E14"],"url":"/theatre/gesture-happy.webm","verification":{"sha256":"bf4784c2e53724a9e11f7d15b31e8da01e2b2bb1660014edf49d1ed6e44d3963","width":1080,"height":1920,"duration":6.0}},
{"id":"giggle","title":"捂嘴偷笑","actions":[],"expressions":["E14"],"url":"/theatre/gesture-giggle.webm","verification":{"sha256":"628900aece821f349f573d818366c1d76181b7bea52d61bf603ac6469c181e37","width":1080,"height":1920,"duration":6.0}},
{"id":"yawn","title":"打哈欠","actions":[],"expressions":["E06"],"url":"/theatre/gesture-yawn.webm","verification":{"sha256":"b66b2959b5e57fdef440dd65ef0d66d71916faaa31bf5999e6c9e80652f1525a","width":1080,"height":1920,"duration":6.0}},
{"id":"hug","title":"张开手抱抱","actions":[],"expressions":["E12"],"url":"/theatre/gesture-hug.webm","verification":{"sha256":"12e8368108f9358bc6092108846fc3b7733d3f4ee216bf517ca76a54db58eb29","width":1080,"height":1920,"duration":6.0}},
{"id":"panic","title":"慌张摆手","actions":[],"expressions":["E07"],"url":"/theatre/gesture-panic.webm","verification":{"sha256":"746930009fb92dc0af63ec32af000a38cfc657f191427d6525e8fce49069aabd","width":1080,"height":1920,"duration":6.0}},
{"id":"starry","title":"星星眼","actions":[],"expressions":["E15"],"url":"/theatre/gesture-starry.webm","verification":{"sha256":"54e131c88ef0a03f3d86393f5058de61f71647c6968b71a50bb5bec07e205c49","width":1080,"height":1920,"duration":6.0}},
{"id":"swoon","title":"捂心口心动","actions":[],"expressions":["E16"],"url":"/theatre/gesture-swoon.webm","verification":{"sha256":"5dd1ca62b34c810470ada2e5d315a271c0b1793b2f383f621826f25d81dbf540","width":1080,"height":1920,"duration":6.0}},
{"id":"deadpan","title":"无语呆住","actions":[],"expressions":["E02"],"url":"/theatre/gesture-deadpan.webm","verification":{"sha256":"9c2b6e8e6769b657b096ec423eac0c6a08a5eaad0f3cb7a5ca62416cb9ed0600","width":1080,"height":1920,"duration":6.0}},
// chat-gestures:end
];
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export const CHAT_GESTURES=freeze(PUBLISHED);
export const GESTURE_GAP_MS=45000;
/** 一条片段播完后，这么久以内不再因为表情换了而播片段（循环片和符号露一会儿）。 */
export const EXPRESSION_REST_MS=8000;
/** 换片段要先读文件：读好了 1.5 秒内还算这次动作，超过就不播了（动作早过去了）。 */
export const GESTURE_LOAD_MS=1500;
const expressionsOk=list=>list===undefined||Array.isArray(list)&&list.every(id=>/^E(?:0[1-9]|1[0-7])$/u.test(id));
export const gestureEntryOk=clip=>Boolean(clip&&typeof clip.id==='string'&&Array.isArray(clip.actions)&&expressionsOk(clip.expressions)&&clip.actions.length+(clip.expressions?.length??0)>0&&/^\/theatre\/gesture-[a-z0-9-]+\.webm$/u.test(clip.url||'')&&/^[0-9a-f]{64}$/u.test(clip.verification?.sha256||'')&&clip.verification.width===1080&&clip.verification.height===1920&&Number.isFinite(clip.verification.duration)&&clip.verification.duration>1&&clip.verification.duration<=10);
/** 这个动作有没有片段：返回清单条目或 null。 */
export const gestureFor=(actionId,clips=CHAT_GESTURES)=>clips.find(clip=>gestureEntryOk(clip)&&clip.actions.includes(actionId))||null;
/** 这个表情的专属片段（可能不止一条）：返回清单条目的数组，没有就是空数组。 */
export const gesturesForExpression=(expressionId,clips=CHAT_GESTURES)=>typeof expressionId==='string'?clips.filter(clip=>gestureEntryOk(clip)&&clip.expressions?.includes(expressionId)):[];

/**
 * 观众页用：video 是 #chat-loop-gesture。render(frame) 每帧调一次（在聊天循环 render 之后）。
 * root.dataset.chatGesture=on 时 live-show-layout.css 把三条循环藏起来，只露动作片段。
 */
export function mountChatGesture(root,video,{clips=CHAT_GESTURES,now=()=>globalThis.performance?.now?.()??Date.now(),gapMs=GESTURE_GAP_MS,restMs=EXPRESSION_REST_MS,loadMs=GESTURE_LOAD_MS,onEnd=()=>{}}={}){
  const usable=clips.filter(gestureEntryOk);
  let serial=null,face=null,playing=null,pending=null,endedAt=-Infinity;const lastPlayed=new Map(),broken=new Set();
  // onEnd: a clip that was on screen hands back to the loop at its first frame (the clip ends on that pose).
  const stop=()=>{if(!video)return;if(playing){endedAt=now();try{onEnd();}catch{}}playing=null;root.dataset.chatGesture='off';video.dataset.on='off';if(!video.paused)try{video.pause();}catch{}};
  const load=clip=>{if(video.dataset.clip===clip.id)return;video.dataset.clip=clip.id;video.src=clip.url;try{video.load?.();}catch{}};
  if(video){
    video.addEventListener?.('ended',stop);
    video.addEventListener?.('error',()=>{if(video.dataset.clip)broken.add(video.dataset.clip);stop();});
    video.addEventListener?.('loadedmetadata',()=>{const clip=usable.find(c=>c.id===video.dataset.clip);if(clip&&(video.videoWidth!==clip.verification.width||video.videoHeight!==clip.verification.height||Math.abs(video.duration-clip.verification.duration)>.25)){broken.add(clip.id);stop();}});
    if(usable[0])load(usable[0]);
  }
  root.dataset.chatGesture='off';
  const start=(clip,t)=>{
    pending=null;lastPlayed.set(clip.id,t);playing=clip.id;
    try{video.currentTime=0;}catch{}
    video.dataset.on='on';root.dataset.chatGesture='on';
    let p;try{p=video.play();}catch{stop();return false;}
    p?.catch?.(()=>stop());
    return true;
  };
  function render(frame){
    if(!video)return false;
    const pose=frame?.pose,next=Number.isFinite(pose?.actionSerial)?pose.actionSerial:null;
    const chatOn=root.dataset.chatLoop==='on'&&isChatLoopFrame(frame)&&root.dataset.mealFace!=='on'&&!root.classList?.contains?.('bbf-on');
    if(playing&&!chatOn)stop();
    const fresh=next!==null&&serial!==null&&next!==serial;
    if(next!==null)serial=next;
    const nextFace=typeof pose?.expressionId==='string'?pose.expressionId:null,freshFace=nextFace!==null&&face!==null&&nextFace!==face;
    if(nextFace!==null)face=nextFace;
    const t=now();
    if(pending&&(!chatOn||fresh||freshFace||t-pending.at>loadMs||pending.clip.quiet&&isMouthMoving(frame)))pending=null;
    if(pending&&!playing&&video.dataset.clip===pending.clip.id&&video.readyState>=2&&!broken.has(pending.clip.id))return start(pending.clip,t);
    if(!(fresh||freshFace)||playing||!chatOn)return Boolean(playing);
    const last=clip=>lastPlayed.get(clip.id)??-Infinity;
    const ready=clip=>Boolean(clip)&&!broken.has(clip.id)&&!(clip.quiet&&isMouthMoving(frame))&&t-last(clip)>=gapMs;
    const byFace=freshFace&&t-endedAt>=restMs?gesturesForExpression(nextFace,usable).filter(ready).sort((a,b)=>last(a)-last(b))[0]:null;
    const clip=byFace||(fresh&&ready(gestureFor(pose.actionId,usable))?gestureFor(pose.actionId,usable):null);
    if(!clip)return false;
    if(video.dataset.clip!==clip.id||!(video.readyState>=2)){load(clip);pending={clip,at:t};return false;}
    return start(clip,t);
  }
  return {render,stop,isPlaying:()=>Boolean(playing),isPending:()=>Boolean(pending),playingId:()=>playing};
}

// 阿鲸才艺片段：十秒到半分钟的预制短片，走小剧场的播放器（导演页出声、观众页静音跟随）。
// 两个标记之间的行由 tools/stage-clips/publish.mjs 写入（同一个 id 再发布会覆盖），不要手改。
// 它们不是舞蹈成片：不占成片每场 12 次额度，也不受成片 5 分钟间隔限制，放映规矩在 stage-clip-policy.js。
export const STAGE_CLIP_GROUPS=Object.freeze(['dance','signoff','gag','thanks','nag','cute','duo']);
const PUBLISHED=[
// stage-clips:begin
{"id":"clip-duo-rent","title":"房东催租","subtitle":"阿鲸才艺","kind":"stage-clip","group":"duo","aliases":["催租","交房租","收租"],"description":"阿鲸才艺《房东催租》，十秒小表演。","command":"房东催租","status":"ready","release":"prototype","source":"stage-clip-video","audioMode":"dub","minGapMs":0,"layered":false,"url":"/theatre/clip-duo-rent.mp4","verification":{"decoded":true,"visualReviewed":true,"audioReviewed":true,"duration":9.958008,"width":720,"height":1280,"sha256":"a780f0b246a5ccadfe42734452f049581e3a3848acac8a43e6042accd9b44d25"},"frame":{"shift":0}},
{"id":"show-snow-whale","title":"雪地小鲸","subtitle":"阿鲸才艺","kind":"stage-clip","group":"cute","aliases":["雪地","冬装","下雪","兜帽","雪鲸"],"description":"阿鲸才艺《雪地小鲸》，26秒小表演。","command":"雪地小鲸","status":"ready","release":"prototype","source":"stage-clip-video","audioMode":"bgm-and-original","minGapMs":0,"layered":false,"url":"/theatre/show-snow-whale.mp4","verification":{"decoded":true,"visualReviewed":true,"audioReviewed":true,"duration":26.375,"width":720,"height":1280,"sha256":"8b601b270a78efea5a6df0d3fa0ffbb1f9dde9c9cdcb638f3efa43f9d39f03bf"},"frame":{"shift":0}},
{"id":"show-off-work","title":"下班","subtitle":"阿鲸才艺","kind":"stage-clip","group":"nag","aliases":["催下班","催我下班"],"description":"阿鲸才艺《下班》，21秒小表演。","command":"下班","status":"ready","release":"prototype","source":"stage-clip-video","audioMode":"dub-and-bgm","minGapMs":0,"layered":false,"url":"/theatre/show-off-work.mp4","verification":{"decoded":true,"visualReviewed":true,"audioReviewed":true,"duration":20.5,"width":720,"height":1280,"sha256":"52abce3b8458854e77490e228fdf07a4d8629ab316adcfb36ef7e96ae409992a"},"frame":{"shift":0}},
{"id":"show-flashlight-truck","title":"大卡车来了","subtitle":"阿鲸才艺","kind":"stage-clip","group":"gag","aliases":["大卡车","手电筒","装车","卡车"],"description":"阿鲸才艺《大卡车来了》，19秒小表演。","command":"大卡车来了","status":"ready","release":"prototype","source":"stage-clip-video","audioMode":"dub-and-bgm","minGapMs":0,"layered":false,"url":"/theatre/show-flashlight-truck.mp4","verification":{"decoded":true,"visualReviewed":true,"audioReviewed":true,"duration":19.125,"width":720,"height":1280,"sha256":"e4f77fabe9d493aab52cd28b4b16d24144ebb03397078c5c0ba58ac14dde8c0f"},"frame":{"shift":0}},
{"id":"show-jelly-catch","title":"抓水母","subtitle":"阿鲸才艺","kind":"stage-clip","group":"cute","aliases":["水母","抓水母","小水母"],"description":"阿鲸才艺《抓水母》，20秒小表演。","command":"抓水母","status":"ready","release":"prototype","source":"stage-clip-video","audioMode":"bgm-and-original","minGapMs":0,"layered":false,"url":"/theatre/show-jelly-catch.mp4","verification":{"decoded":true,"visualReviewed":true,"audioReviewed":true,"duration":20.416667,"width":720,"height":1280,"sha256":"becd034b6eac91e472ebe316792bd470a484aa239cb34bc40680cedd9586697e"},"frame":{"shift":0}},
{"id":"show-deep-sea-palm","title":"动作表演","subtitle":"阿鲸才艺","kind":"stage-clip","group":"gag","aliases":["动作","功夫","打一套","神掌","一掌开工","打套拳"],"description":"阿鲸才艺《动作表演》，18秒小表演。","command":"动作表演","status":"ready","release":"prototype","source":"stage-clip-video","audioMode":"original-audio","minGapMs":0,"layered":false,"url":"/theatre/show-deep-sea-palm.mp4","verification":{"decoded":true,"visualReviewed":true,"audioReviewed":true,"duration":18.208333,"width":720,"height":1280,"sha256":"1562827279d43b83b16d3766d1b81fc1448785e5b8f510e4002f032e101561c0"},"frame":{"shift":0}},
// stage-clips:end
];
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export const STAGE_CLIPS=freeze(PUBLISHED);
export const getStageClip=id=>STAGE_CLIPS.find(c=>c.id===id)||null;
export const stageClipsByGroup=(group,clips=STAGE_CLIPS)=>clips.filter(c=>c.group===group);
export const isStageClip=clip=>clip?.kind==='stage-clip';
const normalize=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[\s，,。.！!？?、~～…《》「」"“”']/gu,'');
// 「来个才艺」这一类：不点名，放下一条。
// 「催我睡」「哄睡」「催睡」放在句子里也算点「催你睡觉」；单独一句「晚安」靠别名整句匹配。别的含「晚安」的话（今天好累晚安啦）照常当聊天。
const RESERVED_WORDS=new Set(['下班']);
const NAG_TRIGGER=/催我睡|哄睡|催睡/u;
const ANY=/^(?:阿鲸)?(?:请|再|给大家|给我们|给我|你)?(?:表演个节目|表演一个节目|表演个才艺|来个才艺|来一个才艺|才艺表演|表演一个|整个活|来个节目|来一个节目|才艺|看才艺|看个才艺|来点才艺|来段才艺|有啥才艺|有什么才艺|表演|表演下|露一手)(?:吧|呀|啊|嘛|呗|看看|一下|看看吧)?$/u;
// 点名：标题或别名，前面可以有「来个、看、演」，但「跳」开头的是舞蹈成片，不在这里。
const NAMED_PREFIX=/^(?:阿鲸)?(?:请|再|给我们|给大家)?(?:来个|来一个|来段|来一段|表演个|表演|演个|演一个|演|看|片场|看才艺)?/u;
/** 观众的话 → {clip} 点名，{any:true} 随便来一条，null 不是才艺。 */
export function resolveStageClipCommand(input,{clips=STAGE_CLIPS}={}){
  if(typeof input!=='string'||input.length>40)return null;
  const text=input.normalize('NFKC').trim();
  if(!text||/^跳/u.test(text))return null;
  const flat=normalize(text);
  if(ANY.test(flat))return {any:true};
  // 2026-11-18 催睡下架：没有《现在，睡觉》就不当点才艺（不再退到同组的《下班》），这句话照常当聊天。
  if(NAG_TRIGGER.test(flat)){const nag=clips.find(c=>c.id==='show-sleep-now');if(nag)return {clip:nag};}
  const rest=flat.replace(NAMED_PREFIX,'').replace(/(?:吧|呀|啊|嘛|呗|一下|看看)$/u,'');
  if(rest.length<2)return null;
  if(RESERVED_WORDS.has(rest))return null; // 「下班」是直播间下班流程的口令，哪怕有一条片子就叫《下班》，光说这两个字也不当点才艺
  const clip=clips.find(c=>[c.title,...(c.aliases||[])].some(name=>normalize(name)===rest));
  return clip?{clip}:null;
}

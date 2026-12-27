import {performanceRequestText,performanceRequestTitle} from './performance-command.js';

// These are authored original routines, not reconstructions of named popular dances.
const definitions=[
 {id:'ajing-heart-letter',title:'原创·心动来信',aliases:['心动来信','心动来信舞','阿鲸心动来信'],bpm:90,description:'胸前指尖比心、双手合心、左右递出心意，再收回谢幕。',stageLine:'这颗心是寄给你的，签收一下。'},
 {id:'ajing-tidal-greeting',title:'原创·浪花招呼',aliases:['浪花招呼','浪花招呼舞','阿鲸招呼舞'],bpm:112,description:'左右招手、胸前两次拍手、双臂展开，回中立。',stageLine:'挥挥手、拍拍手，本鲸跟你打个招呼。'},
 {id:'ajing-bubble-step',title:'原创·泡泡踏步',aliases:['泡泡踏步','泡泡踏步舞','阿鲸踏步舞'],bpm:120,description:'左右踏步与反向展开、提肘回弹、分侧亮相，再收势。',stageLine:'左一步右一步，踩着泡泡跳。'},
 {id:'ajing-moon-turn',title:'原创·月潮回身',aliases:['月潮回身','月潮回身舞','阿鲸回身舞'],bpm:96,description:'左右侧身回望、扇形展开、交叉收臂；是小角度侧转，不是全身转圈。',stageLine:'侧身、回望——月潮也跟着转个身。'},
 // V27: the gesture vocabulary (heart hands, V sign, thumbs up, finger guns,
 // waving) was studied from public short videos in the creative watch; the
 // sequence, timing and poses are authored here, not traced from any clip.
 {id:'ajing-gesture-pop',title:'原创·肥鱼手势舞',aliases:['肥鱼手势舞','大肥鱼手势舞','鲸鱼手势舞','阿鲸手势舞','手势舞','比心手势舞','比心舞'],bpm:120,
  description:'单手比心、胸前双手比心、剪刀手、点赞、手枪 bang 再挥手，上半身手势为主。',stageLine:'比心、剪刀手、点赞，再来一发 bang！学会了吗？',sectionTitles:['起势','比心','剪刀手 · 点赞','手枪 bang','挥手收势']},
 // V27: the 打工人 joke that spread the comparable rooms' clips, as an original
 // routine — typing, a tired eye rub, a boss scare, then knock-off time.
 {id:'ajing-office-off',title:'原创·准点下班',aliases:['准点下班','下班舞','打工人之舞','打工舞','打工人舞','牛马下班舞','阿鲸下班舞'],bpm:124,
  description:'打字、揉眼看表、老板来了吓一跳再假装认真，到点握拳欢呼，下班摇摆、点赞挥手。',stageLine:'打字、看表、装认真——到点了，下班！',sectionTitles:['摸鱼打字','揉眼看表','老板来了','到点下班','挥手下班']},
 // V30: the 顺拐 (same-side hand and foot) vocabulary that spread on Douyin and Bilibili in
 // 2026, the 大肥鱼 fan clips included — lateral weight shifts, a thumb across the lips, a
 // hand to the ear — studied from public tutorials. Sequence, timing and poses are authored
 // here for the chibi, not traced from any clip, and the music is original.
 {id:'ajing-same-side',title:'原创·同手同脚',aliases:['同手同脚','同手同脚舞','顺拐舞','顺拐步','巴西顺拐舞','巴西摇','阿鲸顺拐舞','大肥鱼顺拐舞'],bpm:128,
  description:'抬哪只脚出哪只手的顺拐步，拇指擦嘴、摸耳朵，拍腿推掌、举手一跳，再顺拐收势。',stageLine:'同手同脚不是不会走路——这叫顺拐！',sectionTitles:['起势','顺拐步','擦嘴 · 摸耳','拍腿 · 举手','顺拐收势']},
 // V30: the 喵阿里嘎多 cat-paw gesture trend (Douyin from late 2025, a celebrity relay in October
 // 2026) — paws raised by the face, head tilts, ears, a heart, a paw stretched out — studied from
 // public reports. Sequence, timing and poses (a lucky-cat beckon, a face wash, a curtsy for the
 // thank-you) are authored here for the chibi, not traced from any clip, and the music is original.
 {id:'ajing-cat-thanks',title:'原创·喵喵谢谢',aliases:['喵喵谢谢','喵喵谢谢舞','喵阿里嘎多','喵阿里嘎多手势舞','阿里嘎多','阿里嘎多舞','阿米嘎蒂朵喵喵','猫爪舞','猫猫舞','喵喵舞','招财猫舞','阿鲸猫爪舞','大肥鱼猫爪舞'],bpm:116,
  description:'猫爪抬到脸旁歪头、招财猫招手、伸爪拍拍、喵一跳、猫咪洗脸、比猫耳和比心、摇尾巴，最后提裙鞠躬说谢谢。',stageLine:'猫爪举起来——喵～谢谢你来看本鲸！',sectionTitles:['起势','猫爪 · 招手','伸爪 · 洗脸','猫耳 · 比心','提裙谢谢']},
];
const SECTION_TITLES=['起势','第一段','第二段','第三段','收势'];
// Recorded sample-based accompaniment for the original routines, composed by
// scripts/compose-original-dance-bgm.py (V27). Not registered = quiet synth beat.
const originalMusic={
 'ajing-heart-letter':{title:'海邮心事',beatPhaseSeconds:0,sha256:'6112fc542941582e5f5392367e97d1f6db2d7215399cec2ba571f8e24e7f26b0'},
 'ajing-tidal-greeting':{title:'浪花你好',beatPhaseSeconds:0,sha256:'44179fe3d3867f75ded9739bd0616919f22aedef8de5f6dff6d21bb3cb8a5152'},
 'ajing-bubble-step':{title:'泡泡踢踏',beatPhaseSeconds:0,sha256:'9b62fbaa0693d27c4189b02fca0b3da81609afa726b0491e7afea4d3d0ba53f6'},
 'ajing-moon-turn':{title:'月潮回眸',beatPhaseSeconds:0,sha256:'1cf7b7da73191f84a76e710c4528b24e7b9ef3fa9b4307b9356a1db7971da4e9'},
 'ajing-gesture-pop':{title:'泡泡比心',beatPhaseSeconds:0,sha256:'609424c9f34be5998093023d96a3e12f7346b1ebbae4419aad6a6b27fcd9e6b1'},
 'ajing-office-off':{title:'准点下班',beatPhaseSeconds:0,sha256:'f5c7d2ff12b7f42f01da27703cde4642bfd9eca1a45e1b7ce31d75bce62f7163'},
 'ajing-same-side':{title:'顺拐小鲸',beatPhaseSeconds:0,sha256:'04a7479f3cefea2c36f8964a12e4c9400f3d8db280ed89cb4a747bae2519e582'},
 'ajing-cat-thanks':{title:'猫爪软糖',beatPhaseSeconds:0,sha256:'0939bf88bdd4d336fe3c3db95001e777e4addad8170700c7717983b6afe7bee9'},
};
export const ORIGINAL_DANCE_CATALOG=Object.freeze(definitions.map(({sectionTitles=SECTION_TITLES,...d})=>{
 const duration=32*60/d.bpm,music=originalMusic[d.id];
 return Object.freeze({...d,aliases:Object.freeze(d.aliases),duration,beats:32,sourceType:'original-choreography',sections:Object.freeze([
  {id:'prepare',fromBeat:0,toBeat:4},{id:'a',fromBeat:4,toBeat:12},{id:'b',fromBeat:12,toBeat:20},{id:'c',fromBeat:20,toBeat:28},{id:'recover',fromBeat:28,toBeat:32},
 ].map((section,i)=>Object.freeze({...section,title:sectionTitles[i]}))),
 ...(music?{music:Object.freeze({...music,bpm:d.bpm,url:`/dances/audio/${d.id}-v1.wav`,offset:0,duration,gain:.85,sourceType:'original-sample-based-instrumental',creditsUrl:'/dances/audio/CREDITS.html',ready:true})}:{})});
}));
// These are local names for eight-second reference-motion adaptations, not
// claims about the original video's song title or an authored 32-beat routine.
const referenceMusic={
 'ajing-qimeng-cross':{title:'绮梦海风',bpm:130,beatPhaseSeconds:.08,sha256:'ed4fca78cc44391554e1deba8817ea7c24c9ce32dfbe751d4979092bfa620f2d'},
 'ajing-warm-sun-step':{title:'暖阳轻步',bpm:120,beatPhaseSeconds:0,sha256:'cd74865fbcde9c972a965008f10a301e931565b93f2fe584dbecb04b371c69c3'},
};
const references=[
 {id:'ajing-qimeng-cross',actionId:'reference_qimeng_cross',title:'绮梦交叉',aliases:['绮梦交叉舞','阿鲸绮梦交叉'],clipId:'mimicmotion-6-14',fps:24,frames:192,description:'8 秒参考短舞：踏步摆臂、斜举手臂、交叉手势。',sections:[{id:'step',title:'踏步摆臂',fromTime:0,toTime:2.75},{id:'reach',title:'斜举手臂',fromTime:2.75,toTime:5.75},{id:'cross',title:'交叉手势',fromTime:5.75,toTime:8}]},
 {id:'ajing-warm-sun-step',actionId:'reference_warm_sun_step',title:'暖阳点步',aliases:['暖阳点步舞','阿鲸暖阳点步'],clipId:'unianimate-0-8',fps:16,frames:128,description:'8 秒参考短舞：轻点步、举手律动、侧步招呼。',sections:[{id:'step',title:'轻点步',fromTime:0,toTime:1.8},{id:'raise',title:'举手律动',fromTime:1.8,toTime:5.5},{id:'greeting',title:'侧步招呼',fromTime:5.5,toTime:8}]},
];
export const REFERENCE_DANCE_CATALOG=Object.freeze(references.map(({clipId,fps,frames,...d})=>Object.freeze({...d,aliases:Object.freeze(d.aliases),duration:8,bpm:referenceMusic[d.id].bpm,sourceType:'reference-retargeted',shortDance:true,
 motion:Object.freeze({url:`/dances/${d.id}.motion.json`,clipId,fps,frames}),
 music:Object.freeze({...referenceMusic[d.id],url:`/dances/audio/${d.id}-v1.wav`,offset:0,duration:8,gain:.9,sourceType:'original-sample-based-instrumental',creditsUrl:'/dances/audio/CREDITS.html',ready:true}),
 sections:Object.freeze(d.sections.map(section=>Object.freeze(section))),
})));
// V30 舞者登台: four Douyin dances replicated 1:1 onto the 3D maid dancer (大肥鱼女仆舞者),
// from video by pose estimation (output/ajing-v30/dance-replica). Each is the dancer's VRM
// Animation plus the clip's own soundtrack, used at the operator's request (copyright risk
// explained to them, docs/阿鲸V30_舞者登台.md). The dancer is a separate actor: Ajing steps
// off stage while she dances. Files keep a .glb suffix so the existing static server serves
// them (a VRM and a VRMA are both glTF binaries).
export const REPLICA_DANCER=Object.freeze({name:'大肥鱼女仆舞者',url:'/dances/dancer/dafeiyu-maid-dancer-v3.vrm.glb',sha256:'206bd66166bd3d0ac7962bce3f47d36ea44d75f37d95b2c3301036960e771da8',bytes:8952452,
 // Stage placement in the shared studio coordinates: 0.78 of the loader's 3.3-unit height
 // keeps her widest measured hand reach (±1.336 units, 科目三) inside the 9:16 dance view; feet on the chibi's floor.
 stage:Object.freeze({scale:.78,x:0,y:.04,z:.2})});
const replicas=[
 {id:'dancer-gufengyao',actionId:'replica_gufengyao',title:'古风摇',command:'跳 古风摇',aliases:['古风摇舞','古风舞','古风','女仆古风摇'],file:'gufengyao',fps:30,frames:504,bpm:129.3,videoId:'7683503036980140770',
  motionSha256:'a7940a79bd4a337c6bc8bf92bf1b9b70c5927f0f1c3d00b6b32bc4fbca820822',motionBytes:551916,musicSha256:'4e684cbeaccfa6e11540ba8b7a906b1b5809ac17fd8b32f340d04c66d6663784',musicBytes:3227884,
  description:'抖音热门古风摇，汐姐 1:1 复刻：摇手、转腕、侧身回眸。',stageLine:'古风摇，摇起来——'},
 {id:'dancer-kemusan',actionId:'replica_kemusan',title:'当公主跳科目三',command:'跳 科目三',aliases:['科目三','科目三舞','公主科目三','当公主跳科目三舞','科三'],file:'kemusan',fps:30,frames:554,bpm:130.6,videoId:'7307551433816018216',
  motionSha256:'71a5ecf1af6af2516c4dc6a89da58b52d7f92049aec93b294ed62369a193d844',motionBytes:602688,musicSha256:'6bfefec5eab3ecdf809bb1dbacc5c9a367fd1d65fd33286231d839e3b7100afa',musicBytes:3548880,
  description:'抖音「当公主跳科目三」1:1 复刻：甩手、提裙、换重心，优雅版科目三。',stageLine:'公主也要考科目三。'},
 {id:'dancer-yidiyidi',actionId:'replica_yidiyidi',title:'梦的翅膀受了伤',command:'跳 梦的翅膀受了伤',aliases:['梦的翅膀受了伤舞','梦的翅膀','一滴一滴','一滴一滴舞','一滴一滴刺痛我的心','刺痛我的心','一滴一滴刺痛我的心舞'],file:'yidiyidi',fps:30,frames:567,bpm:126.9,videoId:'7672045315242872099',
  motionSha256:'221b3aa532591cb7d55bed4991bd64bbdc62ea4e89c3856e627cc372f99a5dc0',motionBytes:615936,musicSha256:'6532a0b09b3c759431680c5dee8c27c9e80f27b5e940b9b80226bd78b6e85575',musicBytes:3638044,
  description:'抖音「梦的翅膀受了伤」1:1 复刻：捂心口、点泪、左右摆。',stageLine:'梦的翅膀受了伤。'},
 {id:'dancer-yaoyiyao',actionId:'replica_yaoyiyao',title:'来杯好茶摇一摇',command:'跳 摇一摇',aliases:['摇一摇','摇一摇舞','来杯好茶','好茶摇一摇','来杯好茶摇一摇舞','摇摇舞'],file:'yaoyiyao',fps:60,frames:966,bpm:129.7,videoId:'7650858615310350234',
  motionSha256:'7a84eec96165edcbf25a261cb97e4e62f18d743baeaf5b6c72d36458024b88e4',motionBytes:1021352,musicSha256:'3d7fe5f197c0f2b4e4945be9d0dfe3189d177c0aa2ebaf04dd2c4c0f5f2989ad',musicBytes:3103056,
  description:'抖音「来杯好茶摇一摇」1:1 复刻：摇茶手势、转圈、比心。',stageLine:'来杯好茶，摇一摇！'},
];
export const REPLICA_DANCE_CATALOG=Object.freeze(replicas.map(({file,fps,frames,videoId,motionSha256,motionBytes,musicSha256,musicBytes,...d})=>{
 // The clip's last key is at (frames-1)/fps; its soundtrack runs a few hundredths longer.
 const duration=(frames-1)/fps,third=duration/3;
 return Object.freeze({...d,aliases:Object.freeze(d.aliases),duration,sourceType:'video-replica',performer:'dancer',replicaLabel:'复刻 · 原声配乐',
  source:Object.freeze({platform:'抖音',videoId,url:`https://www.douyin.com/video/${videoId}`,author:'待补（素材下载时未记录作者账号）',use:'用户指定原声配乐，版权风险已告知用户'}),
  motion:Object.freeze({url:`/dances/dancer/${file}-v1.vrma.glb`,format:'vrma',clipId:`replica-${file}-v1`,fps,frames,sha256:motionSha256,bytes:motionBytes}),
  music:Object.freeze({title:'原声',url:`/dances/audio/dancer-${file}-v1.wav`,offset:0,duration,gain:.9,bpm:d.bpm,beatPhaseSeconds:0,sha256:musicSha256,bytes:musicBytes,sourceType:'original-soundtrack-user-specified',creditsUrl:'/dances/audio/CREDITS.html',ready:true}),
  sections:Object.freeze([{id:'a',title:'前段',fromTime:0,toTime:third},{id:'b',title:'中段',fromTime:third,toTime:2*third},{id:'c',title:'后段',fromTime:2*third,toTime:duration}].map(s=>Object.freeze(s)))});
}));
export const DANCE_CATALOG=Object.freeze([...ORIGINAL_DANCE_CATALOG,...REFERENCE_DANCE_CATALOG,...REPLICA_DANCE_CATALOG]);
// Dances whose motion is a verified recorded asset played by its own actor (V25 baked
// reference dances, V30 replicas): the stage hides Ajing and plays the asset on the music clock.
export const isRecordedDance=dance=>dance?.sourceType==='reference-retargeted'||dance?.sourceType==='video-replica';
// V30 hold: the user scored the replicas 40/100, so they stay off the live programme until
// they pass. Stage, assets and tests stay in place; set this to true to put them on air.
// `?replicas` in the studio URL previews them without changing what viewers can order.
export const REPLICAS_ON_AIR=false;
// 原创舞和参考短舞下架 (operator 2026-11-10, watching the first real show: 「除了这三首舞蹈其他都下架」「其他的舞蹈质量
// 都不行」). Every dance a viewer or the room asks for is now one of the dance films (ai-dance-library.js): 「跳个舞」,
// a named dance, a like goal, the rotation, a poll, a big gift. Kept, by the operator's answer the same day: the
// ten-second gift shows cut from the original routines (gift-shows.js) and the sign-off dance. `?originals` on the
// director page brings the old routines back for a look.
export const ORIGINALS_ON_AIR=false;
export const originalsAllowed=(search=globalThis.location?.search||'')=>ORIGINALS_ON_AIR||/[?&]originals(?:[=&]|$)/u.test(search);
export const replicasAllowed=(search=globalThis.location?.search||'')=>REPLICAS_ON_AIR||/[?&]replicas(?:[=&]|$)/u.test(search);
export const normalizeDanceName=value=>String(value||'').normalize('NFKC').trim().toLowerCase().replace(/[\s·《》「」『』]/gu,'');
const normalize=normalizeDanceName;
export function getDanceById(id){return DANCE_CATALOG.find(d=>d.id===id)||null;}
export function parseDanceRequest(input){
 if(typeof input!=='string'||/[\r\n\x00-\x1f]/u.test(input)||input.length>100||/https?:\/\//iu.test(input))return null;
 let value=performanceRequestText(input);
 if(/^跳(?:过|转|到)/u.test(value))return null;
 if(/^(?:(?:再|来|先|去)\s*)?跳(?:一?[个支段首])?舞蹈?(?:看看)?[吧呗呀啊嘛！!。~～]*$/u.test(value))return {query:'',requiresSelection:true};
 // 2026-11-20 复盘: 「你跳一下」「你能跳一下吗？」 were filed as chat, and the reply told them to type 「来个才艺」.
 if(/^(?:你|快|再)?(?:能|可以|能不能|可不可以)?(?:给我们|给大家|给我)?跳(?:一下|一个|一段|一支|个|段|支)(?:舞蹈?)?(?:看看)?(?:呗|吧|呀|啊|嘛|吗|不)?[？?！!。~～]*$/u.test(value))return {query:'',requiresSelection:true};
 // 播主 2026-11-20: 「想看你跳舞」 is a dance request too (「想看你跳个舞」 already was). A question (「想看你跳个舞吗？」) stays chat.
 if(/^(?:我们?)?(?:好|很|超|真)?想看(?:你|阿鲸)?跳舞蹈?[吧呀啊呗！!。~～]*$/u.test(value))return {query:'',requiresSelection:true};
 // First real show (2026-11-10): 「跳个舞蹈」 was filed as a dance called 舞蹈, and the viewer saw nothing happen.
 // 舞蹈 is the same request as 舞, and so are 来个舞, 表演个舞蹈, 整一段舞, 再跳一个.
 if(/^(?:再来|来|整|表演)(?:一)?[个支段首]?舞蹈?(?:看看)?[吧呗呀啊嘛！!。~～]*$/u.test(value))return {query:'',requiresSelection:true};
 if(/^再跳(?:一?[个支段首])(?:看看)?[吧呗呀啊嘛！!。~～]*$/u.test(value))return {query:'',requiresSelection:true};
 let query;
 if(/^(?:舞蹈|跳舞)\s*[:：]/u.test(value))query=value.replace(/^(?:舞蹈|跳舞)\s*[:：]\s*/u,'');
 else if(/^跳舞\s+/u.test(value))query=value.replace(/^跳舞\s+/u,'');
 else if(/^(?:再来?|来)?跳/u.test(value))query=value.replace(/^(?:再来?|来)?跳\s*(?:一个|一段|一支|一首|一下|支|首|个|段)?(?:舞蹈?\s*[:：]\s*|\s+舞蹈?\s+|\s*)/u,'');
 else{const match=value.match(/^(?:我)?想看\s*(?:你跳\s*)?(.+舞|舞蹈)[！!。~～吧呀啊呗]*$/u);if(!match)return null;query=match[1];}
 query=performanceRequestTitle(query);
 const quoted=/^《[^《》]+》$/u.test(query);if(quoted)query=query.slice(1,-1).trim();
 if(!quoted&&(/^跳/u.test(value)&&(query==='舞'||query==='舞蹈')||/^(?:我)?想看/u.test(value)&&/^(?:跳(?:个|支|段|一支|一段)?舞蹈?|个舞|支舞|段舞|一支舞|一段舞|一个舞|(?:一?[个支段])?舞蹈)$/u.test(query)))return {query:'',requiresSelection:true};
 if(!query||query.length>64||/[?？《》]/u.test(query)||/^(?:舞|个舞|一支舞|什么舞|你跳舞|你会跳舞|舞吗)$/u.test(query))return null;
 if(!quoted&&/^(?:得|的(?:不行|不咋地|一般|好|真|太|还行|不错|挺|很|啥|什么|难看|丑|僵硬|棒|帅|美)|舞(?:是|真|好|会|能|的|还|又|都|也|不|没|竟然|居然|时候)|完(?:这|那)|你(?:说|讲|聊|会|能))/u.test(query))return null;
 if(!quoted&&/^(?:舞)?(?:怎么|如何)|(?:多少\s*(?:tokens?|钱|费用)|要(?:练|学|花)?多久|需要多久|能不能|会不会)/iu.test(query))return null;
 // Chat about her dancing is not a request (V28 rehearsal: "跳这么久累不累啊" was filed as a
 // dance called 《这么久累不累》 and the viewer's concern never reached her).
 if(!quoted&&(/累不累|累吗|好累|太累|辛苦|这么|那么|多久|好看|厉害|可爱|变身|不行|难看/u.test(query)||/(?:吗|呢|么)$/u.test(query)))return null;
 return {query};
}
export function lookupDance(input){
 const query=typeof input==='string'?input:input?.query||'',wanted=normalize(query);
 const dance=DANCE_CATALOG.find(d=>[d.id,d.title,...d.aliases].some(alias=>normalize(alias)===wanted));
 return dance?{status:'found',dance}:{status:'needs-motion',query:String(query).trim(),reason:'not-in-local-library'};
}

// Contract for a future adapter. A manifest is NOT evidence that a BVH/VRMA was
// imported or retargeted: no runtime importer is shipped by this module.
export const DANCE_MOTION_IMPORT_CONTRACT=Object.freeze({
 version:1,adapterReady:false,formats:Object.freeze(['bvh','vrma']),sourceType:'imported-motion',
 requiredFields:Object.freeze(['id','title','fileUrl','format','duration','fps','license','coordinateSystem','skeletonMap']),
 coordinateSystem:Object.freeze({upAxis:['Y','Z'],units:'meters'}),
 requiredBones:Object.freeze(['hips','spine','head','leftUpperArm','leftLowerArm','leftHand','rightUpperArm','rightLowerArm','rightHand','leftUpperLeg','leftLowerLeg','leftFoot','rightUpperLeg','rightLowerLeg','rightFoot']),
 runtime:'Adapter must validate the source, retarget joints, preserve planted feet and provide deterministic sample(time). Until then lookup returns needs-motion.',
});

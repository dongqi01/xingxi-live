// Q proportions accepted in lucky's 2026-11-01 chat (:625 / :627).
// Original alpha PNGs remain intact. Rectangles select rig pieces on the GPU.
// V30: the V07 atlas plus a neck tile and the rear-hair hole filled with dark inner hair
// (scripts/build-ajing-neck-v30.py; lucky 2026-11-05: the head looked cut off the body).
const atlas='/art/ajing-chibi-parts-v30.png';
const rect=(x,y,w,h)=>[x/1087,y/1447,w/1087,h/1447];
const part=(bounds,size,pivot,position,parent,renderOrder)=>({url:atlas,rect:rect(...bounds),size,pivot,position,parent,renderOrder});
const faces='/art/ajing-chibi-faces-final-v07.png';
const faceRect=i=>[(i%4)/4,Math.floor(i/4)/4,1/4,1/4];
const headFrame={url:faces,rect:faceRect(0)};
const eyeRest=[[.94,.94],[.28,.30],[.8,.8],[.72,.84],[.64,.82],[.36,.32],[1,1],[.7,.7],[.57,.57],[0,0],[.9,.9],[.8,.8],[.83,.96],[.7,.7],[1,1],[.9,.9]];
// V27 gesture hands drawn by scripts/build-ajing-hands-v27.py in the V07 hand
// convention (palm forward, hanging from the wrist, 140x170 cell, same pivot),
// so they swap in place of the V07 hands. Raised arms turn them fingers-up.
const GESTURES=['heart','vsign','thumb','palm','fist'];
const gesture=(i,side)=>({url:'/art/ajing-chibi-hands-v27.png',rect:[(12+i*152)/772,(side==='left'?12:194)/376,140/772,170/376],size:[.245,.2975],pivot:[.5,.12]});
const hand=(col,side,size)=>({url:'/art/ajing-chibi-expressions-v07.png',rect:[(col*313.5+(side==='left'?15:168))/1254,1040/1254,140/1254,170/1254],size,pivot:[.5,.12]});
export const AJING_RIG={
  version:'07.0',name:'阿鲸 · 圆圆 Q 版',height:3.7,position:[0,.10,.25],poseProfile:'chibi',
  parts:{
    torso:part([389,160,316,282],[1.65,1.47],[.5,.53],[0,1.13,0],null,4),
    head:{...headFrame,size:[1.85,1.85],pivot:[.5,.90],position:[0,.72,.15],parent:'torso',renderOrder:8},
    rearHair:part([705,150,377,336],[2.02,1.798],[.5,0],[0,.63,-.24],'head',1),
    upperArmL:{...part([121,535,199,247],[.38,.47],[.45,.10],[.49,.51,.06],'torso',5),axisOffset:.045},
    forearmL:{...part([471,531,160,248],[.30,.465],[.36,.08],[0,-.33,.045],'upperArmL',6),axisOffset:.09},
    handL:part([823,588,153,158],[.22,.227],[.5,.10],[0,-.37,.04],'forearmL',11),
    upperArmR:{...part([96,844,197,246],[.38,.47],[.55,.10],[-.49,.51,.06],'torso',5),axisOffset:-.045},
    forearmR:{...part([456,841,167,248],[.313,.465],[.64,.08],[0,-.33,.045],'upperArmR',7),axisOffset:-.09},
    handR:part([819,900,150,157],[.22,.23],[.5,.10],[0,-.37,.04],'forearmR',12),
    tail:part([60,1132,353,284],[1.24,1.0],[.20,.84],[.42,-.38,-.16],'torso',0),
    legL:part([462,1152,156,249],[.326,.52],[.5,.04],[.25,-.63,-.01],'torso',2),
    legR:part([813,1151,152,248],[.319,.52],[.5,.04],[-.25,-.63,-.01],'torso',2),
  },
  // V30 neck, behind the collar and the chin, in torso-joint units: the chin sits at y≈.772
  // and the collar top at y≈.737. Its foot rides the collar (anchor), its top the head.
  // V35 (operator 2026-11-08: 「这个脖子怎么感觉斜的」): the blend from collar to head now ends below the collar top
  // (was .70–.77), so the whole visible neck turns with the head about its joint (y .72, at the collar). Before, the
  // visible part was only 55–100% head-driven and leaned 2.5–3.5° off the head in common poses (arms_cross, E04,
  // shy_sway, calculator): the jaw slanted one way, the neck another. Measured by output/ajing-v35/neck-poses.mjs.
  neck:{url:atlas,rect:rect(640,515,112,128),size:[.30,.34],position:[0,.81,-.005],follow:[.64,.725],anchor:[0,.737]},
  // V26: one continuous fitted sleeve per arm (reference video 2026-11-03).
  // Replaces the puffed sleeve and white forearm cards, which read as
  // disconnected limbs in full-body shots. V27 repaints the same outline as a
  // round sleeve with elbow folds and a skirt-style lace cuff
  // (scripts/build-ajing-sleeves-v27.py); the baked dances keep the V26 sheet.
  sleeves:{url:'/art/ajing-sleeves-v27.png',bodySize:[.30,.77],top:.07,cuffSize:[.32,.10],cuffOverlap:.03,
    body:{L:[0,0,300/660,770/890],R:[320/660,0,300/660,770/890]},
    cuff:{L:[0,790/890,320/660,100/890],R:[340/660,790/890,320/660,100/890]}},
  // V27 secondary motion: the back hair, the tail fin and the skirt hem trail the
  // body a little and settle back to the painted pose (layered-avatar.js springs).
  // gain lets the light, long hair and the hem read at chibi scale.
  secondary:{
    hair:{part:'rearHair',tip:[0,-1.25],omega:6,zeta:.34,gain:2.6,limit:.1},
    tail:{part:'tail',tip:[.62,.58],omega:7,zeta:.32,limit:.16},
    skirt:{part:'torso',mode:'skirt',tip:[0,-.62],omega:10,zeta:.36,gain:2,limit:.07},
  },
  // A faint figure-style contact shadow under the shoes (V27).
  contactShadow:{opacity:.26,height:.13,spread:1.3},
  // E17 X_X (V28 「砰」 bit) is its own texture: the V07 atlas holds exactly sixteen faces.
  // Its crosses replace the eyes, so the eye baseline is 0 and the blink never covers them.
  expressions:{...Object.fromEntries(Array.from({length:16},(_,i)=>['E'+String(i+1).padStart(2,'0'),{url:faces,rect:faceRect(i),eyeRest:eyeRest[i]}])),E17:{url:'/art/ajing-chibi-face-x-v28.png',rect:[0,0,1,1],eyeRest:[0,0]}},
  handFrames:{...Object.fromEntries(['open','cover','grip','point'].map((style,i)=>[style,{
    left:hand(i,'left',[.245,.2975]),right:hand(i,'right',[.245,.2975]),
  }])),
    ...Object.fromEntries(GESTURES.map((style,i)=>[style,{left:gesture(i,'left'),right:gesture(i,'right')}])),
  },
  face:{proceduralMouth:true,blink:{url:faces,rect:faceRect(9)},mouthRegion:[.40,.75,.20,.10],mouthCenter:[.50,.805],
    eyeRegions:{left:[.24,.64,.21,.15],right:[.58,.64,.21,.15]}},
  props:{
    calculator:{anchor:'handL',position:[0,-.06,.08],scale:.65},
    letter:{anchor:'handL',position:[-.11,-.04,.09],scale:.75},
    money:{anchor:'handL',position:[-.02,-.04,.10],scale:.7},
    box:{position:[-.72,.12,.10],scale:.7},desk:{position:[0,1.32,.18],scale:1},
  },
};

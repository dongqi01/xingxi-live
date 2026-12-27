// Art stays at source resolution. Rectangles sample atlas UVs; no bitmap cutting.
const atlas = '/art/ajing-rig-parts-v05.png';
const faces = '/art/ajing-expressions-v05.png';
const rect = (x, y, w, h) => [x / 1086, y / 1448, w / 1086, h / 1448];
const faceRect = i => [(i % 4) / 4, Math.floor(i / 4) / 3, 1 / 4, 1 / 3];
const eyeRest = [[.94,.94],[.28,.30],[.8,.8],[.72,.84],[.64,.82],[.36,.32],[1,1],[.7,.7],[.57,.57],[0,0]];
const hand = (x,y,w,h,size,pivot) => ({url:'/art/ajing-hands-v05.png',rect:[x/1774,y/887,w/1774,h/887],size,pivot});
const part = (bounds, size, pivot, position, parent, renderOrder) => ({
  url: atlas, rect: rect(...bounds), size, pivot, position, parent, renderOrder,
});

export const AJING_RIG = {
  version: '05.0', name: '阿鲸 · 分层表演', height: 3.7, position: [0, 0.10, 0.25],
  parts: {
    torso: {url:'/art/ajing-torso-v05.png',rect:[0,0,1,1],size:[1.65,2.2],pivot:[.5,.46],position:[0,1.55,0],renderOrder:4},
    head: {url:faces,rect:faceRect(0),size:[1.26,1.26],pivot:[.535,.94],position:[0,.83,.12],parent:'torso',renderOrder:8},
    rearHair: {url:'/art/ajing-rear-hair-v05.png',rect:[0,0,1,1],size:[1.72,2.30],pivot:[.5,.45],position:[0,-.05,-.22],parent:'head',renderOrder:1},
    upperArmL: part([100,490,200,330],[.40,.66],[.51,.08],[.38,.69,.055],'torso',5),
    forearmL: part([487,525,150,288],[.28,.55],[.45,.055],[.015,-.46,.045],'upperArmL',6),
    handL: part([839,681,106,146],[.20,.28],[.44,.06],[.015,-.48,.04],'forearmL',11),
    upperArmR: part([126,826,195,286],[.40,.59],[.43,.065],[-.38,.69,.055],'torso',5),
    forearmR: part([463,829,155,285],[.28,.55],[.58,.055],[.045,-.46,.045],'upperArmR',7),
    handR: part([861,977,100,151],[.19,.28],[.48,.06],[.008,-.48,.05],'forearmR',12),
    tail: part([96,1115,295,333],[1.08,1.42],[.22,.84],[.46,-.22,-.14],'torso',0),
    legL: part([514,1132,136,301],[.29,.64],[.48,.035],[.19,-.97,-.01],'torso',2),
    legR: part([820,1131,139,302],[.29,.64],[.48,.035],[-.19,-.97,-.01],'torso',2),
  },
  expressions: Object.fromEntries(Array.from({length:10},(_,i)=>['E'+String(i+1).padStart(2,'0'),{url:faces,rect:faceRect(i),eyeRest:eyeRest[i],closedMouth:{url:faces,rect:faceRect(i)}}])),
  handFrames: {
    open:{left:hand(104,5,366,425,[.255,.296],[.552,.025]),right:hand(528,5,366,425,[.255,.296],[.436,.025])},
    cover:{left:hand(980,5,204,420,[.146,.30],[.51,.025]),right:hand(1366,5,205,420,[.146,.30],[.47,.025])},
    grip:{left:hand(184,446,218,320,[.15,.22],[.54,.025]),right:hand(596,446,217,320,[.15,.22],[.445,.025])},
    point:{left:hand(969,446,206,394,[.15,.287],[.54,.025]),right:hand(1375,446,206,393,[.15,.287],[.47,.025])},
  },
  face: {
    mouthRegion:[.445,.736,.19,.11], mouthCenter:[.535,.78],
    closed:{url:faces,rect:faceRect(0)},open:{url:faces,rect:faceRect(10)},openRound:{url:faces,rect:faceRect(11)},
    eyeRegions:{left:[.295,.575,.20,.135],right:[.565,.575,.20,.135]},
  },
  props: {
    calculator:{anchor:'handL',position:[0,-.08,.08],scale:.8},
    letter:{anchor:'handL',position:[-.12,-.06,.09],scale:.9},
    money:{anchor:'handL',position:[-.02,-.06,.10],scale:.85},
    box:{position:[-.72,.12,.10],scale:.7},
    desk:{position:[0,1.32,.18],scale:1},
  },
};

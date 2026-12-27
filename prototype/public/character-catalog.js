// D01 is the character brief. Sources describe animation references, never
// executable instructions or a claim that every renderer supports every channel.
const deepFreeze = value => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

export const DEFAULT_EXPRESSION = 'E01';
const source = (document, section, note, kind = 'explicit') => ({ document, section, kind, note });
const expressionRows = [
  ['E01', '平静', '默认待机', ['eyes', 'brows']],
  ['E02', '死鱼眼', '无语、被问蠢问题', ['eyes', 'brows', 'head']],
  ['E03', '炸毛', '被叫“大肥鱼”，嘴硬但不真的生气', ['eyes', 'brows', 'cheeks', 'effects.anger']],
  ['E04', '心虚', '答错、被拆穿', ['eyes', 'brows', 'head', 'effects.sweat']],
  ['E05', '得意', '答对难题、赚到钱', ['eyes', 'brows', 'head', 'faceSmile']],
  ['E06', '疲惫', '体力低', ['eyes', 'brows', 'body', 'headDrop']],
  ['E07', '慌张', '余额告急', ['eyes', 'brows', 'effects.sweat']],
  ['E08', '委屈', '心情低', ['eyes', 'brows', 'head', 'effects.tears']],
  ['E09', '假笑', '面对甲方、商单', ['eyes', 'brows', 'faceSmile']],
  ['E10', '睡着', '持续休息；主动恢复前保持，讲话期间临时睁眼', ['eyes', 'headDrop', 'body', 'effects.sleepZ']],
  ['E11', '专注', '认真听清问题，再看回观众', ['eyes','brows','head']],
  ['E12', '温柔', '安静陪伴，少动作回应', ['eyes','brows','cheeks']],
  ['E13', '疑惑', '一边抬眉，一边轻歪头', ['eyes','brows','head']],
  ['E14', '开心', '眼睑轻收、面颊抬起的笑意', ['eyes','cheeks','faceSmile']],
  ['E15', '星星眼', '期待与小小成就感', ['eyes','brows','faceSmile']],
  ['E16', '爱心眼', '友好感谢的短反应', ['eyes','cheeks','faceSmile']],
  // V28: the X_X eyes of the 「砰」 play-dead bit (art: scripts/build-ajing-face-x-v28.py).
  ['E17', 'X_X', '被「砰」中枪装死，眼睛变成两个叉', ['eyes']],
];

const expressionSource = (id, description) => {
  const n = Number(id.slice(1));
  return n <= 10 ? source('D01', '2.3', description) : source(n <= 16 ? 'V07' : 'V28', '互动补充', description, 'derived');
};
export const EXPRESSIONS = deepFreeze(expressionRows.map(([id, label, description, requiredChannels]) => ({
  id, label, category: 'expression', description, durationSec: null,
  source: expressionSource(id, description), requiredChannels,
})));

function action(id, label, category, phases, reference, requiredChannels, recommendedExpression = 'E01', holdable = false) {
  const [prepare, perform, recover] = phases;
  return { id, label, category, phases: { prepare, perform, recover },
    durationSec: Number((prepare + perform + recover).toFixed(3)), loop: id === 'idle',
    holdable, recommendedExpression, source: reference, requiredChannels };
}

export const ACTIONS = deepFreeze([
  action('idle', '待机呼吸', '基础', [0, 0, 0], source('D01', '2.4', '呼吸、尾巴轻摆、随机眨眼'), ['body', 'head', 'tail', 'eyes']),
  action('talk', '说话点头', '基础', [0.25, 2.2, 0.45], source('D01', '2.4', '口型同步、轻微点头；无音频演示只展示身体层'), ['head', 'body', 'mouth']),
  action('eye_roll', '翻白眼', '反应', [0.3, 0.85, 0.5], source('D01', '2.4', '翻白眼'), ['eyes', 'head', 'brows'], 'E02'),
  action('arms_cross', '抱臂', '反应', [0.55, 1.4, 0.6], source('D01', '2.4', '抱臂'), ['armL', 'armR', 'forearmL', 'forearmR', 'head'], 'E03', true),
  action('desk_rest', '趴桌', '反应', [0.75, 1.55, 0.85], source('D01', '2.4', '趴桌，肩肘前倾、前臂落桌'), ['body', 'head', 'armL', 'armR', 'forearmL', 'forearmR', 'props.desk'], 'E06', true),
  action('desk_slap', '拍桌', '反应', [0.45, 0.5, 0.7], source('D01', '2.4', '拍桌；先抬手，再落掌，最后回位'), ['body', 'armR', 'forearmR', 'wristR', 'props.desk'], 'E03'),
  action('calculator', '掏计算器', '反应', [0.55, 1.8, 0.65], source('D01', '2.4', '掏计算器；D02第9节列为新道具'), ['armL', 'armR', 'forearmL', 'forearmR', 'wristR', 'props.calculator'], 'E07', true),
  action('spout', '惊讶喷水', '特殊', [0.25, 1.1, 0.6], source('D01', '2.4', '喷水（惊讶），头顶喷水孔'), ['body', 'head', 'armL', 'armR', 'effects.spout'], 'E07'),
  action('face_cover', '捂脸', '特殊', [0.5, 1.4, 0.65], source('D01', '2.4', '捂脸（羞耻）'), ['armL', 'armR', 'forearmL', 'forearmR', 'wristL', 'wristR'], 'E04', true),
  action('count_money', '数钱', '特殊', [0.5, 1.8, 0.65], source('D01', '2.4', '数钱（收入到账）；D03 C04为入账金币cue'), ['armL', 'armR', 'forearmL', 'forearmR', 'wristR', 'props.money'], 'E05'),
  action('wave', '挥手招呼', '节目', [0.45, 1.35, 0.6], source('D03', '2–3', '从开场、暖场合理补充的招呼动作，原文未指定挥手', 'derived'), ['armR', 'forearmR', 'wristR', 'head']),
  action('nod', '认真点头', '基础', [0.2, 0.8, 0.35], source('D01', '2.4', '说话时轻微点头，单独提供导播预览'), ['head', 'body']),
  action('opening', '开场起身', '节目', [0.65, 2.1, 0.7], source('D03', '3', '趴桌、尾巴垂着，抬头看镜头，再掏纸开工'), ['body', 'head', 'armL', 'armR', 'forearmL', 'forearmR', 'tail', 'props.letter']),
  action('read_letter', '抽信读信', '节目', [0.6, 2.1, 0.65], source('D03', '4 / 8 C03', '抽信、近景、纸张飞出；双手持信与视线扫读是绑定演绎', 'derived'), ['head', 'eyes', 'armL', 'armR', 'forearmL', 'forearmR', 'props.letter'], 'E01', true),
  action('goodbye', '收工告别', '节目', [0.4, 1.7, 0.65], source('D03', '7 / 8 C08', '收工看镜头、停顿、下播；小幅挥手是绑定演绎', 'derived'), ['head', 'body', 'armR', 'forearmR', 'wristR']),
  action('rub_eyes', '揉眼睛', '状态', [0.4, 1.4, 0.6], source('D01', '5 TIRED', '体力20–50时语速变慢、叹气、揉眼睛'), ['head', 'eyes', 'armR', 'forearmR', 'wristR'], 'E06'),
  action('kick_box', '踢泡面箱', '状态', [0.4, 0.65, 0.7], source('D01', '2.2', '穷的时候踢一脚脚边的泡面纸箱'), ['body', 'legR', 'tail', 'props.box'], 'E02'),
  action('listen','侧耳听信','互动',[.4,1.8,.55],source('V07','互动细节','眼神先关注，歪头倾听','derived'),['head','eyes','body'],'E11',true),
  action('ponder','托腮思考','互动',[.5,1.8,.6],source('V07','互动细节','手托下巴，抬眉思考','derived'),['head','armR','forearmR','wristR','eyes'],'E13',true),
  action('bow','鞠躬致谢','互动',[.4,1.1,.65],source('V07','互动细节','小幅鞠躬后看回观众','derived'),['head','body','armL','armR'],'E12'),
  action('cheer','握拳加油','互动',[.4,1.3,.55],source('V07','互动细节','双拳抬到脸旁，轻快加油','derived'),['armL','armR','forearmL','forearmR','head','tail'],'E14'),
  action('shy_sway','害羞扭扭','互动',[.5,1.5,.6],source('V07','互动细节','双手贴胸，轻歪头与视线回避','derived'),['head','eyes','armL','armR','forearmL','forearmR'],'E04'),
  action('present','摊手介绍','互动',[.45,1.5,.55],source('V07','互动细节','抬一只手介绍节目或指向信箱','derived'),['head','armL','forearmL','wristL'],'E12'),
  action('shrug','无奈摊手','互动',[.45,1.25,.55],source('V07','互动细节','双手轻摊，笑自己的小失误','derived'),['head','armL','armR','forearmL','forearmR'],'E02'),
  action('stretch','伸个懒腰','状态',[.65,1.4,.7],source('V07','互动细节','双臂上伸，舒展后自然收回','derived'),['head','body','armL','armR','forearmL','forearmR'],'E06'),
  // V27 gift reaction (小心心) and chat request "比个心": the right hand makes a
  // finger heart beside the cheek. Layered 2D rig only (needs the V27 heart hand).
  {...action('finger_heart','单手比心','互动',[.35,1.4,.5],source('V27','礼物反应','右手抬到脸旁比心，歪头笑，小幅跟着节奏点两下','derived'),['head','eyes','armR','forearmR','wristR'],'E16'),layeredOnly:true},
  // Operator feedback 2026-11-04: a daily meal; viewers who chat mid-meal get grumbled at.
  // Layered 2D rig only: the shipped Blender GLB has no meal clip.
  {...action('eat','捧碗干饭','状态',[.6,7.8,.6],source('V30','运营反馈','双手捧不锈钢大碗、不用筷子：蓄力抬头—埋头扎进碗里左右猛扒（饭粒飞出）—抬头鼓腮嚼三下、眯眼冒星星，每口约2.2秒','derived'),['head','eyes','mouth','armL','armR','forearmL','forearmR','wristL','wristR','props.bowl'],'E14',true),layeredOnly:true},
  // V28 viewer care (2026-11-05 comparison: viewers cared most when a streamer was out of
  // breath after dancing): after every dance a hand on her chest, shoulders heaving, the
  // face going from tired to a smile. `faces` switch the drawn face by clip progress.
  {...action('catch_breath','喘口气','状态',[.4,2.6,.6],source('V28','观众视角','跳完舞手按胸口喘气，肩膀起伏、先低头再抬头，从累到笑','derived'),['head','body','tail','mouth','armR','forearmR','wristR'],'E06'),layeredOnly:true,throughSpeech:true,faces:[[0,'E06'],[.55,'E14']]},
  // V28 「砰」 (the most-watched meme in the 2026-11-05 source review): flinch and clutch the
  // chest, X_X face down on the desk, a twitch of the tail, then spring back up, smug.
  {...action('play_dead','中枪装死','互动',[.3,3.4,.55],source('V28','素材调研','被「砰」：后仰捂胸、X_X 趴桌、尾巴一抽、再弹起来','derived'),['head','body','tail','armL','armR','forearmL','forearmR','wristR','props.desk'],'E17'),layeredOnly:true,throughSpeech:true,faces:[[0,'E07'],[.19,'E17'],[.68,'E05']]},
  // V29 陪加班、陪学习: a viewer still working or studying late gets a coffee. The left hand
  // fetches a small steaming mug from under the desk (or from its spot on the desk after an
  // earlier coffee), both hands offer it towards the camera, then it is set down on the desk
  // and stays there. Never cut by a following line, so the mug never vanishes mid-air.
  {...action('serve_coffee','递咖啡','互动',[1.1,2.3,1.2],source('V29','陪伴','从桌下拿出冒热气的小咖啡杯，双手往镜头方向递一下，再放回桌上；表情温柔','derived'),['head','eyes','body','tail','armL','armR','forearmL','forearmR','wristL','wristR','props.coffee'],'E12'),layeredOnly:true,throughSpeech:true},
]);

export const EXPRESSION_BY_ID = deepFreeze(Object.fromEntries(EXPRESSIONS.map(item => [item.id, item])));
export const ACTION_BY_ID = deepFreeze(Object.fromEntries(ACTIONS.map(item => [item.id, item])));
export const EMOTION_TO_EXPRESSION = deepFreeze({
  neutral: 'E01', happy: 'E05', shy: 'E04', thinking: 'E02', tired: 'E06', warm: 'E01', surprised: 'E07',
});

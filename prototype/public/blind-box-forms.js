// 盲盒变身 (2026-11-16, operator: 「开盲盒开出的动物……让大肥鱼学海马叫或者变身为海马」, chosen: the whole of her turns
// into the creature for a moment; each creature does its own move and she imitates its sound). The forms are drawn in
// Flow (Nano Banana 2.1, from her Q-version reference, so each keeps her blue hair, fin ears, curl, headband and
// crescent clip), cut out on transparent backgrounds and kept small: public/blindbox/forms/<id>.webp, about 100 KB.
// `motion` is a CSS loop in blind-box-forms.css; `sound` is what she says imitating it; `act` describes its signature
// move (used for the Flow motion clips). Data source: data/blindbox-creature-acts.json.
export const FORMS = Object.freeze({
  "海獭": {id: "otter", motion: "waddle", sound: "咕咕～啪啪！", act: "仰面浮在水上，两只小爪子抱着贝壳在肚子上敲两下，再抱着贝壳转一小圈"},
  "章鱼": {id: "octopus", motion: "wiggle", sound: "噗噜噜～", act: "八条小触手轮流挥动，像在同时跟好几个人打招呼，最后喷出一小团墨汁泡泡"},
  "小丑鱼": {id: "clownfish", motion: "swim", sound: "咕噜咕噜～", act: "左右摆尾快速游一小圈，躲进一丛海葵里，再探出头来"},
  "海胆": {id: "urchin", motion: "inflate", sound: "滋滋滋～", act: "原地慢慢滚一圈，身上的软刺一根根竖起来又放下"},
  "灯笼鱼": {id: "lanternfish", motion: "bob", sound: "叮～叮叮～", act: "额头的小灯一闪一闪，游一小段，灯越来越亮把周围照亮"},
  "寄居蟹": {id: "hermit-crab", motion: "side", sound: "咔嗒、咔嗒～", act: "缩进螺旋贝壳里，再慢慢探出眼睛和小钳子，横着挪两步"},
  "海马": {id: "seahorse", motion: "bob", sound: "咔哒咔哒～咔哒！", act: "竖着身子慢慢上下浮动，卷卷的尾巴松开又卷起，背鳍轻轻扇动"},
  "河豚": {id: "pufferfish", motion: "inflate", sound: "鼓——鼓——噗！", act: "先正常游，接着一口气鼓成圆球、软刺全竖起来，停两秒，再噗地瘪回去"},
  "海星": {id: "starfish", motion: "wiggle", sound: "啵～啵～", act: "五只小腕轮流抬起挥一挥，然后翻了个面又翻回来"},
  "水母": {id: "jellyfish", motion: "bob", sound: "呼——呼——", act: "伞盖一张一合地往上漂，触须跟着飘动，身体发出柔和的光"},
  "企鹅": {id: "penguin", motion: "waddle", sound: "嘎嘎～嘎！", act: "左右摇摆着走几步，拍拍两只小翅膀，最后肚皮贴地向前滑一小段"},
  "海豚": {id: "dolphin", motion: "jump", sound: "咿咿咿～咿！", act: "从水里跃起在空中翻一个小跟头再落下，溅起小水花"},
  "鲨鱼": {id: "shark", motion: "swim", sound: "嗷呜！……吓到了吧，开玩笑的。", act: "绕着画面巡游一小圈，突然张嘴做个凶凶的表情，马上又笑起来"},
  "蓝鲸": {id: "blue-whale", motion: "swim", sound: "呜——呜——", act: "慢悠悠地游一小圈，头顶气孔喷出一道小水柱，水柱里闪着星星"},
  "海龟": {id: "turtle", motion: "waddle", sound: "呼……慢慢来～", act: "慢慢划动四只小鳍游一段，缩进龟壳里，再探出头来"},
  "螃蟹": {id: "crab", motion: "side", sound: "咔嚓咔嚓！横着走！", act: "横着走两步，举起两只大钳子开合两下，再横着走回来"},
  "乌贼": {id: "squid", motion: "wiggle", sound: "噗！先溜为敬～", act: "突然一缩身子喷出一团墨汁，躲在墨汁后面偷偷探出头"},
  "小虾米": {id: "shrimp", motion: "side", sound: "嘣、嘣、嘣～", act: "弯着身子一弹一弹地往后跳，长触须晃来晃去"},
  "海豹": {id: "seal", motion: "clap", sound: "嗷呜～啪啪啪！", act: "趴着拍两下鳍鼓掌，然后在地上翻个身，再拍两下"},
  "鲸鲨": {id: "whale-shark", motion: "swim", sound: "啊——呜～", act: "张着大嘴慢悠悠地游一圈，身上的白色斑点闪着微光"},
  "比目鱼": {id: "flounder", motion: "swim", sound: "扑腾扑腾～", act: "平躺着贴在地上，两只眼睛一起往同一边转一转，再扑腾着游起来"},
  "蝠鲼": {id: "manta", motion: "swim", sound: "呼——啦——", act: "张开宽宽的鳍像翅膀一样优雅地扇动，在空中滑一个大弧线"},
  "海参": {id: "sea-cucumber", motion: "bob", sound: "嗯……不想动～", act: "慢慢地伸长身子又缩短，在原地懒洋洋地翻一下"},
  "飞鱼": {id: "flying-fish", motion: "jump", sound: "嗖——！", act: "从水里冲出来，张开翅膀一样的胸鳍滑翔一小段，再落回水里"},
  "磷虾": {id: "krill", motion: "bob", sound: "咻咻咻～", act: "小小的身体一闪一闪地发光，绕着圈快速游动"},
  "海葵": {id: "anemone", motion: "bob", sound: "唰——唰——", act: "头上一圈柔软的触手随水流轻轻摆动，然后一下合拢再慢慢张开"},
  "鹦鹉螺": {id: "nautilus", motion: "bob", sound: "咕嘟、咕嘟～", act: "螺旋外壳慢慢转动，从壳口伸出小触手往前喷水游一小段"},
  "翻车鱼": {id: "sunfish", motion: "swim", sound: "哎哟——翻车啦～", act: "慢悠悠地游着，突然侧身翻了一整圈，翻完一脸「没事」的表情"},
  "海狮": {id: "sea-lion", motion: "clap", sound: "嗷嗷！啪啪！", act: "用鼻尖顶着彩色小球转一圈，然后拍拍鳍鼓掌"},
  "虎鲸": {id: "orca", motion: "jump", sound: "呜咿——！", act: "从水里跃出一个漂亮的弧线再落下，溅起一圈水花"},
  "帝王蟹": {id: "king-crab", motion: "side", sound: "咔！咔！本王驾到！", act: "挺起身子举起钳子摆个威风的姿势，背上的刺像皇冠一样闪光"},
  "沙丁鱼": {id: "sardine", motion: "swim", sound: "嗖嗖嗖～", act: "快速地游一个 S 形，身体银光一闪一闪"},
  "海兔": {id: "sea-bunny", motion: "bob", sound: "噗叽、噗叽～", act: "两只像兔耳朵的小角一抖一抖，原地蹦跳两下"},
  "独角鲸": {id: "narwhal", motion: "swim", sound: "叮——！", act: "骄傲地抬头，头上的螺旋长角转一圈光芒，再游一小段"},
  "叶海龙": {id: "leafy-seadragon", motion: "bob", sound: "沙沙～沙沙～", act: "身上像海草叶子的小鳍随水流轻轻飘动，慢慢地转一圈展示自己"},
  "抹香鲸": {id: "sperm-whale", motion: "inflate", sound: "嗯——！憋住！", act: "深吸一口气憋住，脸鼓起来，然后慢慢潜下去又浮上来"},
  "鮟鱇鱼": {id: "anglerfish", motion: "swim", sound: "嘿嘿～灯亮啦！", act: "头上的小灯一晃一晃，张开大嘴笑一下，小灯闪得更亮"},
  "电鳗": {id: "electric-eel", motion: "wiggle", sound: "滋滋——啪！", act: "身体扭成 S 形游动，身边闪出一圈小小的电火花"},
  "座头鲸": {id: "humpback", motion: "jump", sound: "呜——嗷呜——", act: "张开两只超长的胸鳍像翅膀一样拍水，跃出水面再侧身落下，溅起大水花"},
  "白鲸": {id: "beluga", motion: "inflate", sound: "啾啾～叽叽～", act: "圆鼓鼓的脑门一鼓一缩，嘴巴吹出一串泡泡圈，歪头笑一下"},
  "小须鲸": {id: "minke", motion: "jump", sound: "嗖～噗！", act: "灵巧地快速游一个小圈，尖脑袋探出水面看一眼又钻回去"},
  "灰鲸": {id: "gray-whale", motion: "swim", sound: "噗——呼～", act: "慢慢翻个身让背上的小驼峰露出水面，再喷一小股水"},
  "露脊鲸": {id: "right-whale", motion: "swim", sound: "啊——呜，好饱～", act: "张开弯弯的大嘴慢悠悠地滤水，然后满足地咂咂嘴"},
  "弓头鲸": {id: "bowhead", motion: "swim", sound: "咚！嘿——咻！", act: "用巨大的脑袋往上一顶，把头顶的冰面顶出一个洞，探出头来"},
  "领航鲸": {id: "pilot-whale", motion: "swim", sound: "嘀嘀～跟上跟上！", act: "在前面带路游一小段，回头招呼后面跟上，圆脑袋点一点"},
  "布氏鲸": {id: "brydes-whale", motion: "swim", sound: "啊呜——一口！", act: "张大嘴巴猛地一口吞下一团小鱼，再慢慢合上嘴"},
  "喙鲸": {id: "beaked-whale", motion: "swim", sound: "咻——咕噜咕噜～", act: "细长的尖嘴往下一扎潜进深水，过一会儿又从水里冒出来"},
  "小抹香鲸": {id: "pygmy-sperm-whale", motion: "swim", sound: "噗！看不见我～", act: "突然喷出一团红褐色的烟雾，躲在烟雾后面偷偷探出小脑袋"},
});
export const FORM_NAMES = Object.freeze(Object.keys(FORMS));
// Which tiers have their own picture so far (public/blindbox/forms/<tier>/<id>.webp). R has all of them. An opening of a
// tier whose picture is not drawn yet shows the best one below it, inside that tier's frame and glow.
export const TIER_ART = Object.freeze({sr: new Set(['anemone','anglerfish','beaked-whale','beluga','blue-whale','bowhead','brydes-whale','clownfish','crab','dolphin','electric-eel','flounder','flying-fish','gray-whale','hermit-crab','humpback','jellyfish','king-crab','krill','lanternfish','leafy-seadragon','manta','minke','narwhal','nautilus','octopus','orca','otter','penguin','pilot-whale','pufferfish','pygmy-sperm-whale','right-whale','sardine','sea-bunny','sea-cucumber','sea-lion','seahorse','seal','shark','shrimp','sperm-whale','squid','starfish','sunfish','turtle','urchin','whale-shark']), ssr: new Set([]), sssr: new Set([])});
// SSR / SSSR collectible cards: a full illustrated scene shown as a card before she turns (public/blindbox/cards/<tier>/<id>.webp).
// 2026-11-16 播主：「SSR、SSSR 阔以试着加一个高贵的词语」: each tier's title, on the card badge, the stage card and in her line.
// 2026-11-16 播主定的五级（「UR 我们换成 SSSR」）: N 普通 · R 稀有 · SR 史诗 · SSR 传奇 · SSSR 神话. The internal codes
// (common … legendary, public/blind-box.js TIERS) stay as they are; only what viewers see and hear is named here.
export const TIER_TITLE = Object.freeze({common: '普通', uncommon: '稀有', rare: '史诗', epic: '传奇', legendary: '神话'});
export const TIER_EN = Object.freeze({common: 'N', uncommon: 'R', rare: 'SR', epic: 'SSR', legendary: 'SSSR'});
const LEGACY = {R: 'common', SR: 'rare', SSR: 'epic', SSSR: 'legendary'};
export const TIER_CARDS = Object.freeze({ssr: new Set(['dolphin','humpback','jellyfish','narwhal','octopus','orca','otter','penguin','seahorse','shark']), sssr: new Set(['blue-whale'])});
const ART_ORDER = {common: ['r'], uncommon: ['r'], rare: ['sr', 'r'], epic: ['ssr', 'sr', 'r'], legendary: ['sssr', 'ssr', 'sr', 'r']};
/** The form for a blind-box creature at a tier: {name, id, motion, sound, act, tier, art, src}, or null. */
export function formFor(name, tier = 'common') {
  tier = LEGACY[tier] || tier;
  if (!Object.hasOwn(FORMS, name)) return null;
  const form = FORMS[name], wanted = ART_ORDER[tier] ? tier : 'common';
  const art = ART_ORDER[wanted].find(dir => dir === 'r' || TIER_ART[dir].has(form.id));
  const cardTier = wanted === 'legendary' && TIER_CARDS.sssr.has(form.id) ? 'sssr' : (wanted === 'epic' || wanted === 'legendary') && TIER_CARDS.ssr.has(form.id) ? 'ssr' : null;
  const src = `/blindbox/forms/${art}/${form.id}.webp`;
  // 2026-11-16 播主：「SR 感觉也可以加个卡牌的动作」: every tier above R flips a card first. Without a drawn card the card
  // shows her form itself on a painted card (portrait: true; public/blind-box-forms.css .bbf-card-portrait).
  const card = cardTier ? {card: `/blindbox/cards/${cardTier}/${form.id}.webp`} : ['rare', 'epic', 'legendary'].includes(wanted) ? {card: src, portrait: true} : {};
  return {name, ...form, tier: wanted, art, src, ...card};
}

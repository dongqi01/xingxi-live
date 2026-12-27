export const DEFAULT_VOICE='zh-CN-XiaoyiNeural';
// Operator pick (2026-11-03): lively, bratty voice suits the playful persona.
export const DOUBAO_VOICE='ICL_uranus_zh_female_huopodiaoman_tob';
export const DEEPSEEK_FALLBACK_VOICE='deepseek-stella';
export const VOICE_CHOICE_KEY='ajing-voice-choice-v08';
export const VOICE_CATALOG_SOURCE='https://docs.volcengine.com/docs/doubao-voice/tone-list-3?lang=zh';

// Speaker IDs and resource families come from the official catalogue. A listed
// speaker still needs a successful account-authorized audition before adoption.
export const VOICE_CATALOG=Object.freeze([
 {id:DEFAULT_VOICE,label:'晓伊',provider:'edge-neural',profile:'ajing-talk-v2',description:'现有软声试音，可与豆包同稿比较。'},
 {id:'zh-CN-XiaoxiaoNeural',label:'晓晓',provider:'edge-neural',profile:'ajing-talk-v2',description:'现有清亮试音，可与豆包同稿比较。'},
 ...[
  [DOUBAO_VOICE,'活泼刁蛮 2.0','运营推荐的默认角色音色，古灵精怪、带点小脾气。'],
  ['ICL_uranus_zh_female_tiaopigongzhu_tob','调皮公主 2.0','调皮方向候选，与活泼刁蛮对比。'],
  ['ICL_uranus_zh_female_aojiaonvyou_tob','傲娇女友 2.0','嘴硬傲娇方向候选。'],
  ['zh_female_qiaopinv_uranus_bigtts','俏皮女声 2.0','俏皮轻快方向候选。'],
  ['zh_female_sajiaoxuemei_uranus_bigtts','撒娇学妹 2.0','原先预留的角色音色，保留作为候选。'],
  ['zh_female_vv_uranus_bigtts','Vivi 2.0','日常聊天候选，比较表达和亲近感。'],
  ['zh_female_xiaohe_uranus_bigtts','小何 2.0','日常聊天候选，比较咬字和语气。'],
  ['zh_female_linjianvhai_uranus_bigtts','邻家女孩 2.0','陪伴聊天候选，试听后选择。'],
  ['zh_female_qingxinnvsheng_uranus_bigtts','清新女声 2.0','清新方向候选，比较轻柔感。'],
  ['zh_female_tianmeitaozi_uranus_bigtts','甜美桃子 2.0','甜美方向候选，比较自然度。'],
  ['zh_female_shuangkuaisisi_uranus_bigtts','爽快思思 2.0','轻快方向候选，比较节奏和活力。'],
  ['zh_female_cancan_uranus_bigtts','知性灿灿 2.0','知性方向候选，比较平稳表达。'],
 ].map(([id,label,description])=>({id,label,description,provider:'doubao',resourceId:'seed-tts-2.0',profile:'clean'})),


 {id:DEEPSEEK_FALLBACK_VOICE,voiceId:'stella',label:'海星 Stella',description:'DeepSeek 官方清亮女声，豆包异常时自动无感兜底，也可同稿盲听对比。',provider:'deepseek',profile:'clean'},
].map(voice=>Object.freeze(voice)));

export function getVoice(id){return VOICE_CATALOG.find(voice=>voice.id===id)||null;}
export function isDoubaoVoice(id){return getVoice(id)?.provider==='doubao';}
export function isDeepseekVoice(id){return getVoice(id)?.provider==='deepseek';}
export function voiceLabel(id){const voice=getVoice(id);return voice?`${voice.provider==='doubao'?'豆包':voice.provider==='deepseek'?'DeepSeek':'Edge'} · ${voice.label}`:'未知音色';}

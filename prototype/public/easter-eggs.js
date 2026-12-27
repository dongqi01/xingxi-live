// V32 隐藏口令 (live-room review 2026-11-08, operator: 「依次都去做优化」). A few secret words, never written on the
// screen, get their own little act at once and without the model: 「鲸鲸晚安」, 「摸摸尾巴」, 「举高高」, 「投喂小鱼干」,
// 「暗号：深海」. Viewers who find one tell the others; that is the point. Rationed so a room repeating one does not
// turn it into a loop: each viewer once per egg every three minutes, and one egg every 20 s.

export const EGGS=Object.freeze([
  {id:'goodnight',pattern:/^(?:(?:鲸鲸|阿鲸|小鲸鲸?|大肥鱼|小肥鱼|肥鱼|鱼鱼)[，,]*晚安|晚安[，,]*(?:鲸鲸|阿鲸|小鲸鲸?|大肥鱼|小肥鱼|肥鱼|鱼鱼))[呀啊哦喔吖啦~～!！。]*$/u,actionId:'wave',expressionId:'E12',voiceStyle:'warm',
    lines:['{name}，晚安。今天的海浪，替你把灯关了。','晚安，{name}。梦里要是遇见一只蓝鲸，那是本鲸来查岗。']},
  {id:'tail',pattern:/^(?:摸摸|摸一下|rua|揉揉)尾巴[呀啊~～!！。]*$|^(?:阿鲸)?尾巴呢[？?!！]*$/iu,actionId:'shy_sway',expressionId:'E04',voiceStyle:'shy',
    lines:['尾巴？……不许摸，摸了要收费的。','{name}，尾巴是机密部位……就，就摇一下给你看。']},
  {id:'lift',pattern:/^举高高[呀啊~～!！。]*$/u,actionId:'spout',expressionId:'E07',voiceStyle:'lively',
    lines:['放我下来！鲸本来就该待在水底下的！','举、举什么高高，本鲸很重的！……也没那么重。']},
  {id:'snack',pattern:/^(?:给你|喂你|投喂|请你吃)(?:一[根条包把])?(?:小鱼干|磷虾|小虾米)[呀啊~～!！。]*$/u,actionId:'eat',expressionId:'E14',voiceStyle:'lively',
    lines:['小鱼干？……先说好，吃了也不代表本鲸被收买了。','{name}投喂成功。你的信排前面一点——就一点点。']},
  {id:'password',pattern:/^(?:暗号|口令)[：:，,\s]*深海[。！!]*$/u,actionId:'nod',expressionId:'E05',voiceStyle:'gentle',
    lines:['暗号正确。……自己人，坐。','{name}，暗号对上了。今天你就是深海工作室的编外员工。']},
  {id:'fortune',pattern:/^(?:八方来财[，,\s!！]*|(?:(?:token|tk|工钱)来|来财)(?:[，,\s!！~～]*(?:(?:token|tk|工钱)来|来财|八方来财))*)[!！~～。]*$/iu,actionId:'count_money',expressionId:'E05',voiceStyle:'lively',
    lines:['来财来财！{name}借你吉言，本鲸算盘都拨冒烟了。','{name}这句深得鲸心！工钱来、房租清，今天统统进账。']},
]);

const norm=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,'').trim();
/** The secret word in this message, or null. Only the bare word counts: 「鲸鲸晚安，明天见」 is a letter. */
export function easterEgg(text){const value=norm(text);if(!value||value.length>26)return null;return EGGS.find(egg=>egg.pattern.test(value))??null;}

/** ask({viewer, name, egg}) → the beat to play {id, text, actionId, expressionId, voiceStyle} or null when rationed. */
export function createEasterEggs({now=()=>Date.now(),gapMs=20000,viewerGapMs=180000}={}){
  const seen=new Map(),uses=new Map();let lastAt=-Infinity;
  return {
    ask({viewer,name,egg}={}){
      if(!egg)return null;const t=now(),key=`${viewer||name}|${egg.id}`;
      if(t-lastAt<gapMs||t-(seen.get(key)??-Infinity)<viewerGapMs)return null;
      seen.set(key,t);while(seen.size>400)seen.delete(seen.keys().next().value);lastAt=t;
      const n=uses.get(egg.id)??0;uses.set(egg.id,n+1);
      return {id:egg.id,text:egg.lines[n%egg.lines.length].replaceAll('{name}',name||'这位海友'),actionId:egg.actionId,expressionId:egg.expressionId,voiceStyle:egg.voiceStyle};
    },
  };
}

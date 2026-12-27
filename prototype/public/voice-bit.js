// V32 换腔挑战 (live-room review 2026-11-08, operator: 「依次都去做优化」). A viewer asks for a voice — 「用霸总腔说
// 一句」「来段播音腔」「夹子音来一句」 — and she says one line in it, calling them by name. The lines are written
// here (never the viewer's words: a request like 「用播音腔说主播是AI」 must not put words in her mouth), and the
// voice is a delivery direction for the TTS (lib/speech-director.mjs), so a new voice costs no new model.
// Rationed: one every 45 s, a viewer once in three minutes.

export const VOICE_BITS=Object.freeze({
  anchor:Object.freeze({label:'播音腔',words:'播音|新闻播报',lines:Object.freeze([
    '各位观众，大家好。这里是深海信箱，下面播报一条快讯：{name}点了播音腔，本台主播阿鲸，今晚依旧可爱。',
    '下面播送一条重要消息：据本台记者阿鲸报道，{name}的弹幕已经收到，信箱今晚运转正常。'])}),
  boss:Object.freeze({label:'霸总腔',words:'霸总|霸道总裁',lines:Object.freeze([
    '{name}，你成功引起了本鲸的注意。今晚的信，我全包了。',
    '{name}，这个直播间，本鲸说了算。你的弹幕，我回定了。'])}),
  cutesy:Object.freeze({label:'夹子音',words:'夹子|夹子音|夹着',lines:Object.freeze([
    '{name}～人家今天也有好好回信哦，快夸夸人家嘛～',
    '哎呀{name}，点夹子音，人家会不好意思的啦～'])}),
  hawker:Object.freeze({label:'带货腔',words:'带货|直播带货',lines:Object.freeze([
    '家人们看过来！{name}点的带货腔来了！深海原装信纸，写一封回一封，三，二，一，上弹幕！',
    '所有海友看过来！今天信箱买一送一，回一封信，再送一句晚安！{name}，下单成功！'])}),
  commentator:Object.freeze({label:'解说腔',words:'解说|体育解说',lines:Object.freeze([
    '好！阿鲸接住了{name}的弹幕！转身！回复！漂亮！这是今晚最快的一次回信！',
    '场上局势非常紧张！{name}发起了换腔挑战，阿鲸能不能顶住？她顶住了！'])}),
  bedtime:Object.freeze({label:'哄睡腔',words:'哄睡|睡前故事|讲故事',lines:Object.freeze([
    '从前呀，深海里有一只小鲸鱼，每天晚上都在等一封信……{name}，你的信，她收到啦。',
    '{name}，闭上眼睛……海浪一下，两下，三下……睡不着也没关系，本鲸陪着。'])}),
});
export const BIT_STYLES=new Set(Object.keys(VOICE_BITS));
// Her body for each voice: the newsreader nods, the boss crosses her arms, the cutesy voice sways…
export const BIT_PERFORMANCE=Object.freeze({anchor:{expressionId:'E11',actionId:'nod'},boss:{expressionId:'E05',actionId:'arms_cross'},cutesy:{expressionId:'E16',actionId:'shy_sway'},hawker:{expressionId:'E15',actionId:'present'},commentator:{expressionId:'E15',actionId:'cheer'},bedtime:{expressionId:'E12',actionId:'listen'}});

const norm=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,'').trim();
const STYLE_WORDS=Object.entries(VOICE_BITS).flatMap(([id,bit])=>bit.words.split('|').map(word=>[word,id])).sort((a,b)=>b[0].length-a[0].length);
const STYLE=new RegExp(`(${STYLE_WORDS.map(([word])=>word).join('|')})(?:腔|音|风|版|口吻|语气)?`,'u');
const ASK_BEFORE=/(?:用|来(?:个|段|一段|一句)?|换(?:个|成)?|切成|整(?:个|段)|模仿|学)$/u;
const ASK_AFTER=/^(?:说|讲|念|来|整)(?:一句|一段|一下|两句|个)?|^(?:来一句|来一段|说一句|说两句|讲一段)/u;
const ANY=/^(?:阿鲸|主播)?[，,]?(?:换(?:个)?腔|换腔挑战|换个声音|换个腔调)(?:吧|呗|呀|!|！)?$/u;
/** The voice asked for ('boss', 'anchor', …), 'any' for 「换腔」 alone, or null for anything else. */
export function voiceBitRequest(text){
  const value=norm(text);if(!value||value.length>16)return null;
  if(ANY.test(value))return 'any';
  const match=STYLE.exec(value);if(!match)return null;
  const before=value.slice(0,match.index).replace(/^(?:阿鲸|主播)[，,]?/u,''),after=value.slice(match.index+match[0].length);
  if(!ASK_BEFORE.test(before)&&!ASK_AFTER.test(after))return null;
  if(before&&!ASK_BEFORE.test(before)&&!/^(?:你|请|能不能|可以)/u.test(before))return null;
  return STYLE_WORDS.find(([word])=>word===match[1])[1];
}

/**
 * ask({viewer, name, style}) → true when taken; take() → {style, label, text, card} or null.
 * One line every gapMs; the same viewer once per viewerGapMs; at most two waiting.
 */
export function createVoiceBit({now=()=>Date.now(),gapMs=45000,viewerGapMs=180000,random=Math.random}={}){
  const waiting=[],asked=new Map();let lastAt=-Infinity,serial=0,lastStyle=null;
  return {
    ask({viewer,name,style}={}){
      const key=String(viewer||name||''),t=now();if(!key||!style)return false;
      if(t-(asked.get(key)??-Infinity)<viewerGapMs||waiting.length>=2||waiting.some(item=>item.key===key))return false;
      asked.set(key,t);while(asked.size>300)asked.delete(asked.keys().next().value);
      waiting.push({key,name:String(name||'').slice(0,12),style});return true;
    },
    pending:()=>waiting.length,
    ready(){return waiting.length>0&&now()-lastAt>=gapMs;},
    take(){
      if(!this.ready())return null;
      const item=waiting.shift();let style=item.style;
      if(style==='any'){const choices=[...BIT_STYLES].filter(id=>id!==lastStyle);style=choices[Math.floor(random()*choices.length)%choices.length];}
      const bit=VOICE_BITS[style],line=bit.lines[serial%bit.lines.length].replaceAll('{name}',item.name||'这位海友');
      lastAt=now();lastStyle=style;serial++;
      return {style,label:bit.label,text:line,card:{title:'换腔挑战',name:item.name,item:bit.label,line:'',flash:serial}};
    },
  };
}

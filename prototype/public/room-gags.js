// V32 本场梗本 (live-room review 2026-11-08, operator: 「依次都去做优化」). A room gets jokes of its own when
// something from earlier comes back later and the people who were there get it. Kept for this broadcast only,
// never on disk:
//  - hit:      a line of hers that set several viewers laughing within 20 s (「那叫蓬松，不叫胖」);
//  - nickname: a name the room gave her (「以后叫你小海獭吧」);
//  - meme:     a short phrase three or more viewers kept sending within a couple of minutes.
// Now and then one is offered to the next light reply (the model may call back to it once), and in a quiet
// stretch she mutters about one. Viewer words are untrusted: short, sayable, nothing private, rude or about
// her body; the server checks them again before they reach a prompt (lib/reply-style.mjs gagContract).
import {isUnsafeName} from './speakable-name.js';

// NFKC for matching only: it turns 「，」 into 「,」, so what she may say back keeps the words as written (NFC).
const norm=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,' ').trim();
const shown=value=>String(value??'').normalize('NFC').replace(/\s+/gu,' ').trim();
const bare=value=>norm(value).replace(/[\s\p{P}\p{S}]/gu,'');
const LAUGH=/哈{3,}|h{3,}|2333|笑死|笑不活|绷不住|蚌埠住|xswl|笑喷|乐死|笑出声|笑到|噗哈/iu;
const NICKNAME=/(?:以后|就|干脆)?(?:叫你|喊你|你就叫|封你为|你是我们的)([\p{Script=Han}]{2,5}?)(?:吧|好了|算了|了|啊|呀|！|!|。|$)/u;
// Words the stream does not say back: rude, about her body, family, or the old pet name she corrects.
const NOT_SAID=/肥|胖|丑|婆|傻|笨|蠢|猪|狗|死|滚|骚|贱|妈|爹|屎|尿|屁|鬼|老婆|老公|媳妇|女朋友|大肥鱼|ai|机器人|程序|模型/iu;
const PRIVATE=/\d{3,}|https?|www|微信|vx|qq|电话|手机|地址|身份证|群号/iu;
// Hellos, cheers, laughs and votes are the room breathing, not a joke of its own.
const COMMON=/^(?:6+|哈+|h+|嘿+|嘻+|1+|2+|3+|打卡|签到|来了|来啦|我来了|你好|您好|大家好|晚上好|早上好|中午好|下午好|主播好|阿鲸好|好耶|耶|嗯+|啊+|哦+|噢+|对+|是的?|好的?|在|在吗|晚安|拜拜|再见|晚上见|明天见|谢谢|哇+|牛+|厉害|可爱|好听|好看|爱了|冲|加油|砰|扣1|签到成功|点赞|关注了|已关注)$/iu;
const clean=value=>{const text=shown(value).replace(/[「」『』《》【】<>]/gu,''),key=norm(text);return text&&text.length<=12&&!PRIVATE.test(key)&&!NOT_SAID.test(key)&&!isUnsafeName(key)?text:'';};

/** The part of her line worth calling back: its last short sentence, or its last clause. */
export function punchline(text){
  const sentences=shown(text).match(/[^。！？!?~～]+[。！？!?~～…]*/gu)||[];
  for(let i=sentences.length-1;i>=0;i--){
    // A shared line names the viewer first (「老凡，那叫蓬松，不叫胖」): the name is not part of the joke.
    const line=sentences[i].replace(/[。！？!?~～…]+$/u,'').trim().replace(/^[^，,、]{1,4}[，,](?=.{4,})/u,'');
    if(bare(line).length>=4&&bare(line).length<=16)return line;
    const clause=line.split(/[，,、]/u).map(part=>part.trim()).filter(part=>bare(part).length>=4).at(-1);
    if(clause&&bare(clause).length<=16)return clause;
  }
  return '';
}

/** A nickname given in this message (「以后叫你小海獭吧」), or ''. */
export function nicknameIn(text){const match=NICKNAME.exec(shown(text));return match?clean(match[1]):'';}

const MURMURS={
  hit:text=>[`「${text}」……刚才那句，我自己都想再说一遍。`,`说起来，「${text}」，我还挺满意的。`],
  nickname:text=>[`${text}……这外号我还没批呢。`,`谁起的「${text}」，我记着呢。`],
  meme:text=>[`「${text}」……你们今天跟这句过不去了是吧。`,`满屏的「${text}」，我都快会背了。`],
};
const MURMUR_FACE={hit:{actionId:'arms_cross',expressionId:'E05'},nickname:{actionId:'shrug',expressionId:'E02'},meme:{actionId:'shrug',expressionId:'E13'}};

/**
 * observe({text, viewer, user}) for every danmaku; heard(text) when one of her own lines has played.
 * offer({kind}) before a reply: up to two fresh gags for the prompt, every few replies, light letters only.
 * used(text) after a reply: a gag it called back rests. murmur() in a quiet stretch: a line or null.
 */
export function createRoomGags({now=()=>Date.now(),ttlMs=40*60000,hitWindowMs=20000,memeWindowMs=150000,offerEvery=4,restMs=8*60000,murmurGapMs=6*60000}={}){
  const gags=[],sent=[];let line=null,replies=offerEvery-1,lastMurmurAt=-Infinity,serial=0;
  const fresh=t=>{for(let i=gags.length-1;i>=0;i--)if(t-gags[i].at>ttlMs)gags.splice(i,1);};
  function add(kind,text,t){
    const key=bare(text);if(!key)return null;
    const known=gags.find(gag=>gag.key===key);if(known){known.at=t;return known;}
    const gag={id:++serial,kind,text,key,at:t,usedAt:-Infinity,murmured:false};gags.push(gag);while(gags.length>8)gags.shift();return gag;
  }
  return {
    heard(text){const said=punchline(text);line=said?{text:said,at:now(),laughs:new Set(),counted:false}:null;},
    observe({text,viewer,user}={}){
      const t=now(),value=norm(text),who=String(viewer??user??'');if(!value||!who)return null;fresh(t);
      if(line&&!line.counted&&t-line.at<=hitWindowMs&&LAUGH.test(value)){line.laughs.add(who);if(line.laughs.size>=2){line.counted=true;return add('hit',line.text,t);}}
      const nickname=nicknameIn(value);if(nickname)return add('nickname',nickname,t);
      const key=bare(value);
      if(key.length<2||key.length>8||COMMON.test(key)||LAUGH.test(value)||!clean(value))return null;
      sent.push({key,who,at:t,text:clean(value)});while(sent.length&&t-sent[0].at>memeWindowMs)sent.shift();
      const viewers=new Set(sent.filter(item=>item.key===key).map(item=>item.who));
      return viewers.size>=3?add('meme',clean(value),t):null;
    },
    offer({kind='chat'}={}){
      const t=now();fresh(t);replies++;
      if(['sad','crisis','task'].includes(kind)||replies<offerEvery)return [];
      const ready=gags.filter(gag=>t-gag.usedAt>restMs).sort((a,b)=>b.at-a.at).slice(0,2);
      if(ready.length)replies=0;
      return ready.map(({kind,text})=>({kind,text}));
    },
    used(text){const said=bare(text),t=now();for(const gag of gags)if(gag.key.length>=2&&said.includes(gag.key))gag.usedAt=t;},
    murmur(){
      const t=now();fresh(t);if(t-lastMurmurAt<murmurGapMs)return null;
      const gag=gags.filter(item=>!item.murmured&&t-item.at>=60000&&t-item.usedAt>restMs).sort((a,b)=>b.at-a.at)[0];if(!gag)return null;
      gag.murmured=true;lastMurmurAt=t;const lines=MURMURS[gag.kind](gag.text);
      return {text:lines[gag.id%lines.length],...MURMUR_FACE[gag.kind],gag:gag.kind};
    },
    snapshot(){return gags.map(({kind,text,at,usedAt})=>({kind,text,at,usedAt}));},
  };
}

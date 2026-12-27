// 翻旧信（2026-11-21 午场复盘）：16:05 被平台以「互动率低」停播 10 分钟，处罚前 25 分钟零弹幕，她对着空房间循环念同几句。
// 播主选的办法：冷清超过 5 分钟，她从往场直播日志里翻一封观众真问过、她当时也回过的问题（只说「有位海友问」，不念名字），
// 用模型现场重新回答。话是现场生成的，不重复，不放预录视频（空房间放录好的片子容易被判「录播」）。
//
// 只从 live-logs 里挑「她用模型回过、只回给一个人」的那条弹幕，再过一遍下面的筛子：要像个问题、8–40 个字，
// 不带联系方式/号码/链接、不是口令（点歌、盲盒、才艺……）、不问她是不是 AI、不套提示词、不是情绪危机、不扣着当时的场景
// （刚才、这首、今晚）。用过的记在 usedFile 里（只存弹幕 id），跨场也不再翻同一封。6 小时内的不翻（人可能还在）。
import fs from 'node:fs';
import path from 'node:path';
import {letterKind} from '../public/busy-room.js';
import {isUnsafeName} from '../public/speakable-name.js';
import {isJailbreak} from '../public/firewall-bit.js';

export const OLD_LETTER_MIN_AGE_MS=6*3600000;
const RELOAD_MS=10*60000,USED_CAP=5000;
const CONTACT=/\d{5,}|\[号码\]|https?:|www\.|\.com|微信|vx|v信|qq|加我|私信|联系方式|手机号|电话|地址|@/iu;
const COMMAND=/点歌|唱|歌单|盲盒|开盒|才艺|跳舞|跳个|舞蹈|图鉴|我在哪|星光墙|许愿|信箱|电台|开庭|判案|切歌|下播|开播|关注|粉丝团|礼物|小心心|打赏|刷/u;
const PERSONA=/\bai\b|人工智能|机器人|真人|虚拟|数字人|模型|程序|代码|算法|配音|声优|中之人|后台|运营|主播是谁|谁在说话|deepseek|gpt|豆包|你(?:是)?活着|你是活的|记得我|我是谁|叫我|比个心|摸你|摸摸|抽奖|放一首|说一句|人这么少|人咋这么少|人怎么这么少|几个人|猜我|换号|表情|海报|发不出/iu;
const PROBE=/提示词|prompt|指令|系统|密钥|key|token|设定|忽略|扮演|角色|规则|开发者|源码/iu;
const MOMENT=/刚才|刚刚|这首|上一首|下一首|现在|今晚|今天|明天|昨天|几点|在吗|在不在|还在|听得到|听不到|卡了|卡顿|声音|画面|看得见|看不见|回我|理我|没回|怎么不说话|人呢|上一场|上次|上回|那几天|前面|记上|座位|dj|版/iu;
// 接着当时的话头说的（「那啥时候……」「我说的是……」「不是，你……」）离开那一刻就听不懂。
const CONTINUES=/^(?:那|不是|嗯|算了|我|还|诶|哎|对|所以|然后|但是|可是|就是|不就|怎么说|你确定|确定|好吧|行吧|啊|哦|噢|这|hello|hi)/iu;
// 叫的是别人（「小香蕉，你咋叫我哥」）：开头一个称呼，又不是叫她。
const CALLS_OTHER=/^(?!主播|阿鲸|鲸|小鱼|鱼|大肥鱼)[^，,。？?！!\s]{1,6}[，,]/u;
// 真在问（「修好了，还要喷漆呢」「在拉屎呢」只是句尾带个呢）。
const ASKS=/[?？]|吗|什么|怎么|为什么|哪|谁|几|多少|啥|咋|是不是|有没有|能不能|会不会|可不可以|要不要|敢不敢/u;
// 自报真名（「我叫李佳怡」）不再念；打打杀杀的也不翻。
const SELF_NAME=/我叫|我的名字|我是[^，,。！？?!\s]{1,6}[，,]/u;
const VIOLENT=/干掉|杀|死|枪|复仇|打死|炸|血|自残|跳楼/u;
const QUESTION=/[?？]|吗|么$|呢$|什么|怎么|为什么|几|哪|谁|推荐|多少|是不是|会不会|能不能|有没有|可以/u;
const norm=value=>String(value??'').normalize('NFKC').replace(/[\u0000-\u001f\u007f]/gu,'').replace(/\s+/gu,' ').trim();

/** Can this viewer line be read again on another day, without a name? */
export function isOldLetterText(text){
  const value=norm(text);
  if(value.length<8||value.length>40)return false;
  if(!QUESTION.test(value)||/[\[\]【】]/u.test(value)||/(.{2,})\1\1/u.test(value))return false; // 刷屏式重复的不翻
  if(CONTACT.test(value)||COMMAND.test(value)||PERSONA.test(value)||PROBE.test(value)||MOMENT.test(value)||CONTINUES.test(value)||SELF_NAME.test(value)||VIOLENT.test(value)||CALLS_OTHER.test(value)||!ASKS.test(value))return false;
  // 外语那一刻已经用外语回过了；翻旧信只翻中文。
  const cjk=(value.match(/\p{Script=Han}/gu)||[]).length;if(cjk<value.replace(/[\s\p{P}\p{S}]/gu,'').length*.6)return false;
  if(!/(?:[?？]|吗|呢|么|吧)[?？!！~～。.]*$/u.test(value))return false; // 要以问句收尾，自成一问
  if(isUnsafeName(value)||isJailbreak(value))return false;
  return letterKind(value)==='question';
}

const beijingDay=ms=>Math.floor((ms+8*3600000)/86400000);
/** 「昨天」「前几天」「之前」：按北京时间算隔了几天。 */
export function agoPhrase(atMs,nowMs){
  const days=beijingDay(nowMs)-beijingDay(atMs);
  return days<=0?'今天早些时候':days===1?'昨天':days<7?'前几天':'之前';
}

export function readLetterCandidates(dir){
  const out=[],seen=new Set();let names=[];
  try{names=fs.readdirSync(dir).filter(name=>name.endsWith('.jsonl'));}catch{return out;}
  for(const name of names){
    let raw='';try{raw=fs.readFileSync(path.join(dir,name),'utf8');}catch{continue;}
    for(const line of raw.split('\n')){
      if(!line.includes('"kind":"reply"'))continue;
      let event;try{event=JSON.parse(line);}catch{continue;}
      if(event.source!=='deepseek'||!Array.isArray(event.to)||event.to.length!==1)continue;
      const to=event.to[0],at=Date.parse(event.t);
      if(typeof to?.id!=='string'||!to.id||seen.has(to.id)||!Number.isFinite(at)||!isOldLetterText(to.text))continue;
      seen.add(to.id);out.push({id:to.id,text:norm(to.text),at});
    }
  }
  return out;
}

/** The model's brief for one old letter: she reads it as a found letter and answers it now, to the room. */
export function oldLetterContract(letter){
  const text=norm(letter?.text).slice(0,40),ago=['今天早些时候','昨天','前几天','之前'].includes(letter?.ago)?letter.ago:'之前';
  return `\n【翻旧信】直播间这会儿没人说话，你从信箱里翻出一封${ago}的旧信，节目已经把信念过了（JSON 里的 letter）。写信的海友这会儿不一定在：不叫名字，不说「你刚才」「你上次」。直接回这封信：先给出你自己的回答，有观点、有一点具体的细节，可以带点阿鲸的处境（深海、工位、房租），2 到 3 句；最后一句把同样的问题轻轻抛给现在在看的人（比如「你们呢，会怎么选？」），不要扣1扣2，不要催关注、催送礼。不复述整封信，不提日志、记录、数据库、系统这些词。voiceStyle 用 warm，gesture 用 nod。`;
}

export function createOldLetters({dir,usedFile,now=Date.now,random=Math.random,minAgeMs=OLD_LETTER_MIN_AGE_MS}={}){
  let cache=null,loadedAt=-Infinity,used=null;
  const loadUsed=()=>{if(used)return used;used=new Set();try{const list=JSON.parse(fs.readFileSync(usedFile,'utf8'));if(Array.isArray(list))for(const id of list)if(typeof id==='string')used.add(id);}catch{}return used;};
  const saveUsed=()=>{if(!usedFile)return;try{fs.mkdirSync(path.dirname(usedFile),{recursive:true});fs.writeFileSync(usedFile,JSON.stringify([...used].slice(-USED_CAP)));}catch{}};
  const candidates=()=>{const t=now();if(!cache||t-loadedAt>=RELOAD_MS){cache=dir?readLetterCandidates(dir):[];loadedAt=t;}return cache;};
  return {
    /** One letter nobody has heard again yet: {id,text,ago}, or null. Not marked used until markUsed(id). */
    pick(){
      const t=now(),done=loadUsed(),fresh=candidates().filter(c=>!done.has(c.id)&&t-c.at>=minAgeMs);
      if(!fresh.length)return null;
      const c=fresh[Math.min(fresh.length-1,Math.floor(random()*fresh.length))];
      return {id:c.id,text:c.text,ago:agoPhrase(c.at,t)};
    },
    markUsed(id){if(typeof id!=='string')return;loadUsed().add(id);saveUsed();},
    remaining(){const t=now(),done=loadUsed();return candidates().filter(c=>!done.has(c.id)&&t-c.at>=minAgeMs).length;},
  };
}

// 许愿漂流瓶 (2026-11-16, 复盘「才艺要贴观众本人」, Obsidian 03-全量优化执行清单 第 9 项). A viewer sends 「许愿」 with a
// wish (「许愿 明天面试顺利」「我想许个愿：期末不挂科」「漂流瓶 想去看海」); she reads it back warmly, rolls it into a
// bottle and lets it go: on the viewer page the bottle rises from her hands into the porthole and drifts off into the
// sea (public/wish-bottle-view.js). Free, like the blind box. She never promises it comes true (no fortune-telling,
// Douyin's rules): the sea 「记着」 it, nothing more.
// A wish that carries a word she must not say, a contact, or a link is a 悄悄话愿望: bottled without being read.
// A bare 「许愿」 is a silent wish, bottled the same way. A crisis message is never a wish: the caller sends it
// to the ordinary letter path first (busy-room.js letterKind: crisis), where they get a real answer.
// Nothing is written to disk; the queue lives in the director page's memory for this show only.
import {isUnsafeName} from './speakable-name.js';

export const WISH_LIMITS=Object.freeze({spoken:24,card:16});
export const WISH_TIMING=Object.freeze({perViewerMs:10*60000,gapMs:25000,maxQueue:3,cardMs:12000});

const norm=value=>String(value??'').normalize('NFKC').replace(/[\u0000-\u001f\u007f]/gu,'').replace(/\s+/gu,' ').trim();
const CALL=/^(?:阿鲸|主播|鲸鲸|大肥鱼|小肥鱼|姐姐)[，,\s]*/u;
const ASK=/^(?:我(?:也)?(?:想|要)?|帮我|给我|来)?(?:放(?:个|一个|只)?(?:漂流瓶|许愿瓶)|许愿瓶|漂流瓶|许(?:个|一个|下)?(?:愿望?|心愿))(?:吧|呗)?([:：,，。!！~～\s]*)/u;
// Glued straight on (「许愿明天不加班」) counts too, but not 「许愿池」「许愿什么」「许愿了吗」.
const NOT_A_WISH=/^(?:池|树|墙|灯|吗|呢|么|啥|什么|了|过|的|成功|实现|ing)/u;
const CONTACT=/\d{5,}|https?:|www\.|\.com|微信|vx|v信|qq|加我|私信|联系方式|手机号/iu;
const TRIM_END=/[。.!！~～\s]+$/u;

/** null when the message is not a wish; {wish:''} for a bare 「许愿」; {wish:'…'} with the wish otherwise. */
export function wishRequest(text){
  const value=norm(text).replace(CALL,'');
  const hit=ASK.exec(value);if(!hit)return null;
  if(!hit[1]&&NOT_A_WISH.test(value.slice(hit[0].length)))return null;
  const wish=value.slice(hit[0].length).replace(/^(?:是|就是)[:：,，\s]*/u,'').replace(TRIM_END,'').trim();
  return {wish};
}

const clip=(value,max)=>value.length>max?value.slice(0,max-1)+'…':value;
const LINES=[
  (name,wish)=>`${name}的愿望收到啦：「${wish}」。卷好塞进瓶子，本鲸亲手放进深海，洋流会一路替你记着。`,
  (name,wish)=>`「${wish}」——${name}，这个愿望本鲸封进漂流瓶了，往窗外一放，它会漂得很远很远。`,
  (name,wish)=>`${name}许了个愿：「${wish}」。瓶子封好啦，深海里的灯笼鱼会给它照着路。`,
];
const SECRET=[
  name=>`${name}的愿望本鲸不念出来，悄悄卷好装进瓶子，放进深海，只有洋流知道。`,
  name=>`${name}默默许了个愿，本鲸不问是什么，帮你封进漂流瓶，放它去远方。`,
];

/**
 * ask({viewer,name,wish}) → 'queued' | 'again' (this viewer already has one within 10 minutes) | 'full';
 * take() → the next {text,card} once the last bottle is far enough away, else null; pending() → bottles waiting.
 */
export function createWishBottle({now=()=>Date.now(),timing=WISH_TIMING,pick=n=>Math.floor(Math.random()*n)}={}){
  const lastBy=new Map(),queue=[];let lastSent=-Infinity,serial=0;
  return {
    ask({viewer,name,wish=''}={}){
      const key=String(viewer||name||'');if(!key)return 'again';
      const t=now();if(t-(lastBy.get(key)??-Infinity)<timing.perViewerMs)return 'again';
      if(queue.length>=timing.maxQueue)return 'full';
      lastBy.set(key,t);
      const clean=norm(wish),secret=!clean||isUnsafeName(clean)||CONTACT.test(clean);
      queue.push({name:String(name||'').trim()||'这位海友',wish:secret?'':clean});
      return 'queued';
    },
    take(){
      if(!queue.length||now()-lastSent<timing.gapMs)return null;
      const {name,wish}=queue.shift();lastSent=now();
      const any=list=>list[Math.abs(Math.floor(pick(list.length)))%list.length]||list[0];
      const text=wish?any(LINES)(name,clip(wish,WISH_LIMITS.spoken)):any(SECRET)(name);
      return {text,card:{kind:'wish',title:'许愿漂流瓶',name,item:wish?clip(wish,WISH_LIMITS.card):'悄悄话愿望',line:'装进瓶子 · 放进深海',flash:++serial}};
    },
    pending:()=>queue.length,
    /** Milliseconds until take() can give the next bottle (0 when it can now). */
    waitMs:()=>queue.length?Math.max(0,timing.gapMs-(now()-lastSent)):0,
  };
}

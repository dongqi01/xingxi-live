// The small-gift programme list: a 1 to 15 diamond gift gets a named ten-second dance from Ajing herself.
// She thanks the sender at once; the shows wait in a short visible queue. The adult dancer is not on this list.
const show=(gift,diamonds,title,danceId)=>Object.freeze({gift,diamonds,title,danceId});
export const GIFT_SHOWS=Object.freeze([
  show('小心心',1,'带薪比心','ajing-gesture-pop'),
  show('玫瑰',1,'害羞来信','ajing-heart-letter'),
  show('大啤酒',2,'下班顺拐','ajing-same-side'),
  show('棒棒糖',9,'摸鱼踏步','ajing-bubble-step'),
  show('鲜花',10,'工位回眸','ajing-moon-turn'),
  show('加油鸭',15,'加班打气','ajing-tidal-greeting'),
]);
// Every original routine is 32 beats. From beat 12 to the end is about ten seconds and ends on its own bow.
export const GIFT_SHOW_FROM_BEAT=12;
export const GIFT_SHOW_LIMIT=5;
// Measured from one show's start to the next, so she has time to answer the room in between.
export const GIFT_SHOW_GAP_MS=25000;

/** The short dance a small like goal unlocks; it rotates through the list and is for the whole room. */
export const LIKE_SHOW_TITLE='点赞加餐';
export function likeShow(serial=0){const s=GIFT_SHOWS[Math.abs(Math.floor(serial))%GIFT_SHOWS.length];return {gift:'点赞目标',name:'大家',count:1,show:{title:LIKE_SHOW_TITLE,danceId:s.danceId}};}

const NOW_LINES=Object.freeze(['这就来段{title}。','{title}，安排。','马上来段{title}，看好了。']);
const LATER_LINES=Object.freeze(['{title}排上了，等我一下。','{title}记上了，马上到你。','{title}在排队了，一会儿就跳。']);
const MERGED_LINES=Object.freeze(['这段{title}也算你一个。','{title}多了你一份，一起跳。','{title}加你一份，人多跳得起劲。']);
const fill=(list,serial,title)=>list[serial%list.length].replace('{title}',title);
const creditFor=names=>names.length>1?`${names[0]}等${names.length}人`:names[0];

export function createGiftShowQueue({now=()=>Date.now(),limit=GIFT_SHOW_LIMIT,gapMs=GIFT_SHOW_GAP_MS}={}){
  const waiting=[];let lastAt=-Infinity,serial=0;
  return {
    /** A drained gift reaction -> {status,line?}, or null when this gift has no show or the sender only gets thanks. */
    offer(reaction,{minor=false,always=false}={}){
      if(!reaction?.show||minor)return null;
      const line=list=>fill(list,serial++,reaction.show.title);
      const queued=waiting.find(entry=>entry.gift===reaction.gift);
      if(queued){
        if(!queued.names.includes(reaction.name))queued.names.push(reaction.name);
        queued.count+=reaction.count;
        return {status:'merged',position:waiting.indexOf(queued)+1,title:queued.title,line:fill(MERGED_LINES,serial++,queued.title)};
      }
      // Full: the thank-you still happens, and she does not promise a show.
      // A like goal already promised its dance on the card, so it is never turned away.
      if(waiting.length>=limit&&!always)return {status:'full'};
      waiting.push({gift:reaction.gift,title:reaction.show.title,danceId:reaction.show.danceId,names:[reaction.name],count:reaction.count});
      const reply=reaction.count>1?`${reaction.count}个都收到了，这段${reaction.show.title}给你留着。`:line(waiting.length===1&&now()-lastAt>=gapMs?NOW_LINES:LATER_LINES);
      return {status:'queued',position:waiting.length,title:reaction.show.title,line:reply};
    },
    /** The next show for the stage, or null while the gap since the last one is still running. */
    take(){
      if(!waiting.length||now()-lastAt<gapMs)return null;
      lastAt=now();
      const entry=waiting.shift();
      return {danceId:entry.danceId,title:entry.title,displayName:`献给${creditFor(entry.names)}`};
    },
    /** What the room sees under the programme list, or '' with nothing waiting. */
    next(){const entry=waiting[0];return entry?`下一个：${creditFor(entry.names)}的${entry.title}`:'';},
    waiting:()=>waiting.length>0,
    clear(){waiting.length=0;},
  };
}

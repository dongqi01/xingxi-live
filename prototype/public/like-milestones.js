// Room like totals (from the Douyin collector's like events) earn a thank-you at
// a few milestones per session — likes are free, so this is gratitude, not an ask.
export const LIKE_MILESTONES=Object.freeze([1000,5000,10000,30000,50000,100000,200000,500000,1000000]);
const CN=new Map([[1000,'一千'],[3000,'三千'],[5000,'五千'],[10000,'一万'],[30000,'三万'],[50000,'五万'],[100000,'十万'],[200000,'二十万'],[500000,'五十万'],[1000000,'一百万']]);
const LINES=['点赞破{n}了？谢谢大家，给你们比个心。','{n}个赞！手都比酸了……再比一个。','破{n}了，今天的你们有点热情啊，比心。'];
export function createLikeMilestones(){
  let reached=null,serial=0;
  return {
    /** total: the room's like total; returns a line when a new milestone is crossed (only the highest). */
    push(total){
      if(!Number.isSafeInteger(total)||total<=0)return null;
      // The first total seen is the baseline: milestones the room passed before the
      // director connected (or before a reconnect) are not thanked late.
      if(reached===null){reached=LIKE_MILESTONES.filter(m=>total>=m).at(-1)??0;return null;}
      const next=LIKE_MILESTONES.filter(m=>m>reached&&total>=m).at(-1);if(!next)return null;
      reached=next;return {text:LINES[serial++%LINES.length].replace('{n}',CN.get(next)),aside:'就比这一下啊。',actionId:'finger_heart',expressionId:'E16',milestone:next};
    },
  };
}

// Like goals (V27): a small on-screen target that unlocks a show when the room
// reaches it — a dance, then a song excerpt, alternating. She says one line only
// when a goal is reached and never asks for likes. As with the milestones, goals
// the room passed before the first like event are skipped, not celebrated late.
export const LIKE_GOALS=Object.freeze([[3000,'dance'],[10000,'sing'],[30000,'dance'],[50000,'sing'],[100000,'dance'],[200000,'sing'],[500000,'dance'],[1000000,'sing']].map(([at,show])=>Object.freeze({at,show})));
// 2026-11-15 (lucky): 跳舞只在送礼后触发；点赞目标放的是短才艺片段，字面上也说才艺。
export const LIKE_GOAL_LABELS=Object.freeze({dance:'看一段才艺',sing:'唱一段',mini:'一段小才艺',heart:'比个心'});
const GOAL_LINES=Object.freeze({dance:Object.freeze(['点赞到{n}了！说到做到，给大家露一手。','{n}个赞到了，本鲸这就上台表演一段。']),sing:Object.freeze(['点赞到{n}了！说好的，唱一段给你们。','{n}个赞！清清嗓子，唱一段。'])});
/** "2345", "1.2万", "3万": the way Douyin shows like counts. */
export function formatLikes(value){
  const n=Math.max(0,Math.floor(Number(value)||0));if(n<10000)return String(n);
  const wan=Math.floor(n/1000)/10;return `${wan}万`;
}
// Rolling goals (stage 3.1): between the big goals there is always a near one —
// every 1000 likes under 10k, every 5000 up to 100k, then every 10k. A small goal
// alternates a finger heart with a ten-second dance; a big goal keeps its dance
// or song. Goals are at least 90 s apart; likes that pass several while she waits
// are one celebration, named after the highest, so she never reads out an old count.
export const LIKE_GOAL_GAP_MS=90000;
export const likeStep=total=>total<10000?1000:total<100000?5000:10000;
/** The highest rolling goal at or under total (0 below the first). */
export function likeGoalFloor(total){const s=likeStep(total);return Math.floor(total/s)*s;}
/** The rolling goal after the one at or under total. */
export function nextLikeGoal(total){const floor=likeGoalFloor(total),s=likeStep(floor);return floor+s;}
const SMALL_KINDS=Object.freeze(['heart','mini']);
const SMALL_LINES=Object.freeze({heart:Object.freeze(['点赞到{n}了，给你们比个心。','{n}个赞收到，比心。','{n}了？谢谢大家，比个心。']),mini:Object.freeze(['点赞到{n}了，给大家来一段小才艺。','{n}个赞！一小段点赞加餐，安排上。'])});
const SMALL_ACTIONS=Object.freeze({heart:'finger_heart',mini:'cheer'});
// How she says a goal out loud: 两千, 一万五, 十一万, not "二千" or "1.5万".
const DIGITS='零一二三四五六七八九';
function cnSmall(n){
  if(n<10)return DIGITS[n];if(n<20)return '十'+(n%10?DIGITS[n%10]:'');
  let out='',zero=false;
  for(const [unit,size] of [['千',1000],['百',100],['十',10],['',1]]){const d=Math.floor(n/size)%10;if(size>n)continue;if(d){out+=(zero?'零':'')+DIGITS[d]+unit;zero=false;}else if(out)zero=true;}
  return out;
}
const two=s=>s.replace(/^二(?=[千万])/u,'两');
export function sayLikes(n){
  if(CN.has(n))return CN.get(n);
  if(n>0&&n<10000)return two(cnSmall(n));
  if(n%10000===0&&n<1e8)return two(cnSmall(n/10000)+'万');
  if(n%1000===0&&n<1e8){const wan=Math.floor(n/10000),rest=(n%10000)/1000;return two(cnSmall(wan)+'万')+DIGITS[rest];}
  return formatLikes(n);
}
export function createLikeGoals({goals=LIKE_GOALS,now=()=>Date.now(),gapMs=LIKE_GOAL_GAP_MS}={}){
  let mode=null,total=0,reached=0,enabled=true,serial=0,small=0,lastAt=-Infinity;
  const big=at=>goals.find(g=>g.at===at)??null;
  const after=at=>{const n=nextLikeGoal(at),b=goals.find(g=>g.at>at&&g.at<n);return b?b.at:n;};
  const kindAt=at=>big(at)?.show??SMALL_KINDS[small%SMALL_KINDS.length];
  // Every target the room has passed but she has not celebrated yet.
  const crossed=()=>{let top=null;for(let at=after(reached);at<=total;at=after(at))top=at;return top;};
  const celebrate=()=>{
    const top=crossed();if(top===null||now()-lastAt<gapMs)return null;
    // A big goal anywhere in the backlog is what the room gets; otherwise the small one the card promised.
    const bigs=goals.filter(g=>g.at>reached&&g.at<=top),first=after(reached),show=bigs.length?bigs.at(-1).show:kindAt(first);
    if(!bigs.length)small++;
    reached=top;lastAt=now();
    if(show==='heart'||show==='mini'){const lines=SMALL_LINES[show];return {goal:top,show,small:true,text:lines[serial++%lines.length].replace('{n}',sayLikes(top)),aside:'谢谢大家。',actionId:SMALL_ACTIONS[show],expressionId:'E16'};}
    const lines=GOAL_LINES[show];
    return {goal:top,show,text:lines[serial++%lines.length].replace('{n}',sayLikes(top)),aside:'说话算话。',actionId:show==='dance'?'cheer':'present',expressionId:'E14'};
  };
  return {
    /** like: {count,total} of one like event. Returns the reached goal's line once, or null (also while the gap runs). */
    push(like){
      const value=like?.total,count=like?.count;
      if(mode===null){
        // A collector reports either the room's running total or only each batch;
        // the first event decides. Without totals, the goal counts this session's likes.
        // Goals the room passed before we watched are not celebrated late.
        if(Number.isSafeInteger(value)&&value>=0){mode='total';total=value;}
        else if(Number.isSafeInteger(count)&&count>0){mode='count';total=count;}
        else return null;
        reached=likeGoalFloor(total);return null;
      }
      if(mode==='total'){if(!Number.isSafeInteger(value)||value<=total)return null;total=value;}
      else {if(!Number.isSafeInteger(count)||count<=0)return null;total+=count;}
      // While switched off the goals still advance, so nothing is celebrated late.
      if(!enabled){reached=Math.max(reached,likeGoalFloor(total));return null;}
      return celebrate();
    },
    /** Called on a timer: a goal the room reached while the gap ran, once the gap is over. */
    due(){return enabled&&mode!==null?celebrate():null;},
    /** The next target for the stage card, or null when off or before any like event. */
    snapshot(){
      if(!enabled||mode===null)return null;
      const target=after(reached),show=kindAt(target);return {target,show,label:LIKE_GOAL_LABELS[show],total};
    },
    setEnabled(value){enabled=value!==false;if(!enabled&&mode!==null)reached=Math.max(reached,likeGoalFloor(total));},
  };
}

// The feeding board (stage 3.2): this session's top senders, ranked by what their gifts are worth.
// Douyin's own ranking never reaches the bridge, so the room keeps its own. The unit is a joke
// unit, 鱼粮 (one per diamond), never money. Only display names go on it, and someone who said
// they are a minor is left off.
import {nameInfo} from './speakable-name.js';
export const WAGE_BOARD_SIZE=3;
export const WAGE_UNIT='鱼粮';
export const MINOR_HINT=/(?:初|高)[一二三]|(?:初|高|小学)中?生|小学生|未成年|我才\d{1,2}岁/u;
const clean=value=>String(value??'').normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯]/gu,'').trim();

// On screen as she says it (public/speakable-name.js): a rude, advertising or default nickname (用户8237461) shows as 海友,
// the same name the thank-you card uses. The raw nickname only keys a sender the bridge could not identify.
export const boardName=nickname=>{const info=nameInfo(nickname);return info.kind==='name'?info.say:'海友';};

export function createWageBoard({size=WAGE_BOARD_SIZE,maxSenders=5000}={}){
  const senders=new Map();let serial=0;
  const leaders=skip=>[...senders.values()].filter(e=>e.points>0&&!skip(e.raw)).sort((a,b)=>b.points-a.points||a.since-b.since).slice(0,size);
  return {
    /** A platform gift event as received. Returns the sender's new total, or 0 when it does not count. */
    add(event){
      const name=clean(event?.user?.nickname).slice(0,16);if(!name)return 0;
      const count=Number.isSafeInteger(event?.gift?.count)&&event.gift.count>0?event.gift.count:1;
      const unit=Number.isSafeInteger(event?.gift?.diamondCount)&&event.gift.diamondCount>0?event.gift.diamondCount:1;
      const giftName=clean(event?.gift?.name).replace(/[^\p{L}\p{N}_·]/gu,'').slice(0,12);
      // The same person by their id when the bridge has one; two people with one nickname stay two.
      // Without a real id the bridge makes one per event ("anonymous:…", scope "event"), so the name is the key.
      const id=String(event?.viewerKey??event?.user?.id??''),real=id&&event?.user?.identityScope!=='event'&&!String(event?.user?.id||'').startsWith('anonymous:')&&!id.startsWith('anonymous:');
      const key=(real?`id:${id}`:`name:${name}`).slice(0,120);
      let entry=senders.get(key);
      if(!entry){if(senders.size>=maxSenders)return 0;entry={name:'',points:0,since:0,gifts:new Map()};senders.set(key,entry);}
      entry.name=boardName(name);entry.raw=name;entry.viewerKey=real?id:null;entry.points=Math.min(1e9,entry.points+count*unit);entry.since=++serial;
      if(giftName)entry.gifts.set(giftName,Math.min(99999,(entry.gifts.get(giftName)||0)+count));
      return entry.points;
    },
    /** The top of the board. skip(nickname) leaves a sender off (a self-declared minor), asked with the nickname as received. Earlier to a total ranks first. */
    snapshot({skip=()=>false}={}){
      return leaders(skip).map(e=>({name:e.name,points:e.points}));
    },
    /** Looks up a sender's VIP status in this broadcast ({name, points, rank, gifts}) or null. */
    lookup(viewer,{skip=()=>false}={}){
      if(!viewer)return null;
      const rawName=clean(typeof viewer==='string'?viewer:(viewer?.user?.nickname??viewer?.user??viewer?.name??'')).slice(0,16);
      const id=typeof viewer==='object'?String(viewer?.viewerKey??viewer?.user?.id??''):'';
      const real=Boolean(id&&viewer?.user?.identityScope!=='event'&&!String(viewer?.user?.id||'').startsWith('anonymous:')&&!id.startsWith('anonymous:'));
      let entry=real?senders.get(`id:${id}`.slice(0,120)):null;
      if(!entry&&(!real||id.startsWith('local:'))&&rawName)entry=senders.get(`name:${rawName}`.slice(0,120));
      if(!entry||entry.points<=0||skip(entry.raw))return null;
      const top=leaders(skip),idx=top.indexOf(entry);
      const gifts=[...(entry.gifts?.entries()||[])].sort((a,b)=>b[1]-a[1]).slice(0,4).map(([g,n])=>n>1?`${g}×${n}`:g);
      return {name:entry.name,points:entry.points,rank:idx>=0?idx+1:0,gifts};
    },
    isVip(viewer,opts){return Boolean(this.lookup(viewer,opts));},
    returningKeys(skip=()=>false){return new Set(leaders(skip).map(e=>e.viewerKey).filter(Boolean));},
    clear(){senders.clear();},
    reset(){senders.clear();},
  };
}
/** "120", "1.2万": the board's numbers read like Douyin's. */
export function formatPoints(value){const n=Math.max(0,Math.floor(Number(value)||0));return n<10000?String(n):`${Math.floor(n/1000)/10}万`;}

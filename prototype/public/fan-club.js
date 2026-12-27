// 粉丝团 (2026-11-19). The collector (DouyinBarrageGrab 2.8) puts every viewer's fan badge on each message
// (User.FansClub = {ClubName, Level}); lib/douyin-bridge.mjs carries it as user.fanClub / user.fanLevel, and a
// 加入粉丝团 / 粉丝团升级 notice (collector Type 7) as a 粉丝团灯牌 "gift" with gift.fansclubType.
// Benchmark rooms (2026-11-19): badge holders say 「回答我一句话就卡灯牌」: the badge is a promise of a reply.
// Here: a badge holder's letter goes ahead of a stranger's newcomer letter but never ahead of a gift supporter's,
// her join/upgrade thanks, and the server's memory of who wears the badge this show.

/** A fan badge level from a page event or a queued letter (0 when none). */
export function fanLevelOf(event){
  const level=event?.fanLevel??(event?.user?.fanClub===true?event.user.fanLevel:undefined);
  return Number.isSafeInteger(level)&&level>=1&&level<=1000?level:0;
}

// Queue weights (public/busy-room.js KIND_WEIGHT): a plain letter is .25, a newcomer's .9, a gift supporter
// (vipRankBonus) gets at least +1.3. A badge holder's plain letter (.25 + .8) goes ahead of a newcomer's; even a
// level-24 holder's question (.3 + 1.1) stays behind a gift supporter's plain letter (.25 + 1.3).
export const FAN_CLUB_BONUS=.8,FAN_LEVEL_STEP=.015,FAN_LEVEL_CAP=.3;
export function fanClubBonus(level){
  const n=Number.isSafeInteger(level)&&level>=1?level:0;
  return n?Number((FAN_CLUB_BONUS+Math.min(FAN_LEVEL_CAP,(n-1)*FAN_LEVEL_STEP)).toFixed(3)):0;
}

// Her thanks. Join reads like a follow thanks (warm, names them, never asks for more); an upgrade names the level.
export const FAN_JOIN_LINES=Object.freeze([
  '欢迎{names}加入粉丝团！以后就是深海小队的自家人了，来了我先喊你。',
  '{names}的灯牌亮起来了！拖鞋在门口，自家人自己拿。',
  '{names}入团啦！本鲸记小本本上了，以后你就是团里的小队员。',
]);
export const FAN_UPGRADE_LINES=Object.freeze([
  '恭喜{names}的灯牌升到{level}级！自家人的排面又涨了。',
  '{names}的粉丝团{level}级了！这份陪伴本鲸都记着呢。',
]);
export const FAN_ASIDE=Object.freeze(['又多一个自家人。','灯牌一亮，海底都亮堂了。']);
export function fanClubLine(action,{names,level=0,seed=0}={}){
  const lines=action==='upgrade'&&level>=2?FAN_UPGRADE_LINES:FAN_JOIN_LINES;
  return lines[Math.abs(seed)%lines.length].replaceAll('{names}',names).replaceAll('{level}',String(level));
}
// A badge holder walking in: a personal welcome that knows they are one of hers.
export const FAN_ENTER_LINES=Object.freeze([
  '{name}亮着{level}级灯牌进来啦！自家人，今天想唠嗑还是听歌？',
  '哟，团里的{name}来了！灯牌{level}级，本鲸一眼就认出来了。',
]);
export function fanEnterLine(name,level,seed=0){
  return FAN_ENTER_LINES[Math.abs(seed)%FAN_ENTER_LINES.length].replaceAll('{name}',name).replaceAll('{level}',String(level));
}

/**
 * Joining sends both a 粉丝团灯牌 gift (Type 5) and a 加入粉丝团 notice (Type 7), in either order. Whichever is
 * thanked first marks the viewer; the other one within windowMs is not thanked again.
 */
export function createFanLampLedger({windowMs=30000,max=2000,now=()=>Date.now()}={}){
  const at=new Map();
  const key=event=>typeof event?.viewerKey==='string'&&event.viewerKey&&event.user?.identityScope!=='event'?event.viewerKey:null;
  return {
    /** True when this viewer's lamp (gift or join notice) was already thanked within the window. */
    recent(event){const k=key(event);return k!==null&&at.has(k)&&now()-at.get(k)<windowMs;},
    mark(event){const k=key(event);if(k===null)return;at.delete(k);at.set(k,now());while(at.size>max)at.delete(at.keys().next().value);},
  };
}

/** Server side: who wears the badge this show (viewerKey -> level), from every bridge event that carries one. */
export function createFanBadgeBook({max=5000}={}){
  const levels=new Map();
  return {
    note(event){
      const level=fanLevelOf(event),key=typeof event?.viewerKey==='string'&&event.user?.identityScope!=='event'?event.viewerKey:'';
      if(!level||!key)return;
      levels.delete(key);levels.set(key,level);while(levels.size>max)levels.delete(levels.keys().next().value);
    },
    level:key=>levels.get(key)||0,
    has:key=>levels.has(key),
    clear:()=>levels.clear(),
    get size(){return levels.size;},
  };
}

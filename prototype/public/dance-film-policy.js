// Who may start a dance film, and how many one show gets. A film is pre-recorded and is the room's
// scarcest item, so a show gets FILM_SHOW_LIMIT of them. Chat is free, so it may take only
// FILM_DANMAKU_LIMIT and cannot use up the films a gift would pay for. A show is one load of the
// director page, like the payslip's session. The operator's own 「试播」 never comes through here.
export const FILM_SHOW_LIMIT=5,FILM_DANMAKU_LIMIT=2,FILM_GIFT_GAP_MS=180000;
export const FILM_AUTO_MS=15*60000;
export const FILM_AUTO_JITTER_MS=5*60000;
// What the live room runs on (V54): the 5 dance MVs require gifts to watch (no free chat / random auto-play);
// Ajing's 小短腿舞 & 肥鱼摇 take the earlier gift tier, while Xijie's 3 dances sit at the 520+ finale tier.
export const LIVE_FILM_RULES=Object.freeze({limit:40,danmakuLimit:0,giftGapMs:15000,gapMs:300000,autoMs:Infinity,autoJitterMs:0,shuffle:true});
// 房间自动触发（15–20 分钟随机穿插、节目单轮播、点赞目标、投票结果）时，同一支预录舞蹈 MV 至少隔 30 分钟才能自动重播，防止短周期音画循环。
export const FILM_AUTO_REPEAT_MS=30*60000;
export const FILM_AUTO_INTROS=Object.freeze({
 ajing:Object.freeze([
  '坐久了尾巴都僵啦，本鲸起身给大家跳支舞活动一下！',
  '光聊天嗓子要冒烟啦，来，给你们露一手本鲸练的舞！',
  '中场松快一下筋骨，本鲸上台给你们摇一段！',
 ]),
 xijie:Object.freeze([
  '聊这么久换个眼福，请我姐汐姐上台给大家跳一支！',
  '本鲸歇半分钟润润嗓子，喊汐姐登台给你们跳一段！',
  '中场加演时间到，把舞台交给我姐汐姐，大家掌声欢迎！',
 ]),
});
export function filmAutoIntro(clip,serial=0){
 const list=clip?.performer==='ajing'?FILM_AUTO_INTROS.ajing:FILM_AUTO_INTROS.xijie;
 return list[Math.abs(Math.floor(Number(serial)||0))%list.length];
}
export function filmRulesFromSearch(search=globalThis.location?.search||''){
 const rules={},pick=(name,min)=>{const m=new RegExp(`[?&]${name}=([0-9]{1,7})(?:&|$)`,'u').exec(search);return m&&Number(m[1])>=min?Number(m[1]):null;};
 const auto=pick('filmAutoMs',5000),gap=pick('filmGapMs',1000);
 if(auto){rules.autoMs=auto;rules.autoJitterMs=0;}
 if(gap)rules.gapMs=gap;
 return rules;
}
export const filmPerformerName=clip=>clip?.performer==='ajing'?'阿鲸':'汐姐';
export const FILM_REFUSALS=Object.freeze({closed:'这支舞现在不开放点播，过会儿再来。',minor:'这支舞现在不开放点播，过会儿再来。',spent:'这场点舞蹈 MV 的名额用完了，下一场再来。',giftOnly:'这五支舞蹈 MV 是舞台专属节目，想看小节目可以发「来个才艺」。'});
export function createFilmPolicy({limit=FILM_SHOW_LIMIT,danmakuLimit=FILM_DANMAKU_LIMIT,open=true}={}){
 let isOpen=open,used=0,danmaku=0;
 return {
  /** Why this request cannot start a film: 'closed', 'minor', 'giftOnly' or 'spent'. Null when it can. */
  refusal({source='danmaku',minor=false}={}){
   if(!isOpen)return 'closed';
   if(minor)return 'minor';
   if(used>=limit)return 'spent';
   if(source==='danmaku'&&danmaku>=danmakuLimit)return danmakuLimit===0?'giftOnly':'spent';
   return null;
  },
  record(source='danmaku'){used++;if(source==='danmaku')danmaku++;},
  setOpen(value){isOpen=Boolean(value);},
  snapshot:()=>({open:isOpen,used,danmaku,limit,danmakuLimit}),
 };
}

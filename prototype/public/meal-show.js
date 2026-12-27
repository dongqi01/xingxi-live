// V30 开饭小节目 (operator feedback 2026-11-05「吃饭那里也要优化一下」「每一天的花销…不明显」).
// A meal is a short show with a price tag: she calls out what she is eating (picked from a
// menu by the Beijing hour and what her wallet holds), the dish is paid on the spot (the
// stage wallet drops and a 「−20 TK 晚饭」 floats up), she dives into the steel bowl for about
// a minute (the stage card counts down), mumbles once with her mouth full and finishes with a
// satisfied line. Replies still come first: the eating pauses for them and picks up after.
// She never asks anyone to pay for her food.
export const MEAL_SLOTS=Object.freeze([
  {id:'breakfast',label:'早饭',from:6,to:10},
  {id:'lunch',label:'午饭',from:10,to:14},
  {id:'tea',label:'下午茶',from:14,to:17},
  {id:'dinner',label:'晚饭',from:17,to:21},
  {id:'supper',label:'夜宵',from:21,to:27},
  {id:'snack',label:'加餐',from:3,to:6},
].map(slot=>Object.freeze(slot)));
export function mealSlot(hour){
  const h=((Math.floor(Number.isFinite(hour)?hour:20)%24)+24)%24;
  return MEAL_SLOTS.find(slot=>h>=slot.from&&h<slot.to||h+24>=slot.from&&h+24<slot.to)||MEAL_SLOTS[4];
}
// Fictional TK prices. About 60 TK of food a day keeps the story's 100 TK daily budget.
export const MEAL_MENU=Object.freeze({
  breakfast:[['豆浆油条',8],['海苔饭团',10],['鲜虾馄饨',15]],
  lunch:[['番茄鸡蛋盖饭',20],['海带排骨面',25],['咖喱鱼丸饭',22]],
  tea:[['海盐奶茶配鲷鱼烧',12],['一大碗冰粉',10]],
  dinner:[['番茄鸡蛋盖饭',20],['紫菜虾仁炒饭',24],['海鲜大盆饭',35]],
  supper:[['泡面加蛋',8],['关东煮配米饭',15],['烤鱿鱼盖饭',22]],
  snack:[['泡面加蛋',8],['剩饭炒个蛋',6]],
  broke:[['泡面（不加蛋）',5],['白米饭拌酱油',3]],
});
const MOUTH_FULL=Object.freeze(['唔……香。','嚼嚼嚼……等本鲸咽下去。','好吃到想哭……','嗯！这口最大。']);
const pick=(list,random)=>list[Math.min(list.length-1,Math.floor(random()*list.length))];

/** What she eats now. A meal never takes more than a third of what is left (and a broke
 * whale eats the cheapest thing she can afford, or a free bowl of the neighbour's rice). */
export function pickMeal({hour=20,balance=800,random=Math.random,recent=[]}={}){
  const slot=mealSlot(hour),wallet=Number.isFinite(balance)?Math.max(0,balance):0;
  let tier='normal',options=MEAL_MENU[slot.id].filter(([,price])=>price<=wallet/3);
  if(!options.length){tier='broke';options=MEAL_MENU.broke.filter(([,price])=>price<=wallet);}
  if(!options.length)return {slot:slot.id,label:slot.label,dish:'邻居分的半碗饭',price:0,tier:'free'};
  const fresh=options.filter(([dish])=>!recent.includes(dish)),[dish,price]=pick(fresh.length?fresh:options,random);
  if(tier==='normal'&&price>=30)tier='treat';
  return {slot:slot.id,label:slot.label,dish,price,tier};
}
/** Her three lines for one meal; plain words, no amounts read out (the stage shows them). */
export function mealLines(meal,random=Math.random){
  const {label,dish,tier}=meal;
  const open={
    normal:{text:`${label}时间到！今天吃${dish}，本鲸开干了。`,aside:'钱包又瘦了一点点。'},
    treat:{text:`${label}！今天奢侈一把——${dish}！`,aside:'就这一顿，下顿接着吃泡面。'},
    broke:{text:`${label}……今天就${dish}吧，垫垫肚子。`,aside:'等发了工资再吃好的。'},
    free:{text:`${label}……邻居分了本鲸半碗饭，先吃这个。`,aside:'人间还是有温暖的。'},
  }[tier]||{text:`${label}时间到！本鲸开饭了。`};
  const close={
    normal:{text:'吃饱了！接着干活。',aside:'这顿花得值。'},
    treat:{text:'呼……这顿值了，干劲满满！',aside:'明天开始省钱。'},
    broke:{text:'先这样吧，半饱也是饱。',aside:'下顿得加个蛋。'},
    free:{text:'吃完了，谢谢邻居。接着干活。',aside:'明天要还人家一碗。'},
  }[tier]||{text:'吃饱了，接着干活。'};
  return {open:{...open,text:open.text+'发句话我就先放下碗回你，你那顿吃了啥？'},mid:{text:pick(MOUTH_FULL,random)},close};
}

export const MEAL_FACES=Object.freeze(['E14','E15','E05','E16','E12']);
const MEAL_FACE_STEP_MS=12000;

/**
 * The meal show. `say(beat)` queues a spoken story beat (it waits for a gap and calls
 * beat.after when spoken or dropped); `isFree()` says the stage is free for the eating clip;
 * `isEating()/playEat()/stopEat()` drive the clip; `onDone()` restores her resting face.
 */
export function createMealShow({workshop,say=()=>{},isFree=()=>true,isEating=()=>false,playEat=()=>{},stopEat=()=>{},onFace=()=>{},onDone=()=>{},hour=()=>20,now=()=>Date.now(),random=Math.random,eatMs=60000,fullMs=6000}={}){
  if(!workshop?.eat)throw new TypeError('meal show needs the workshop state');
  let phase='idle',meal=null,lines=null,eatUntil=0,midSaid=false,fullUntil=0,lastAt=-Infinity,lastSlot=null,serial=0,faceIndex=0,nextFaceAt=0;const recent=[];
  function finish(){
    if(phase!=='eating')return;phase='full';fullUntil=now()+fullMs;
    if(isEating())stopEat();workshop.finishMeal('full');
    say({expression:'E15',action:'stretch',emotion:'happy',line:lines.close.text,aside:lines.close.aside,keepAction:true,priority:true,queuedAt:now(),patienceMs:30000,weight:2});
  }
  return {
    active:()=>phase==='announce'||phase==='eating',
    snapshot:()=>({phase,meal:meal&&{...meal},lastAt,lastSlot,remainingMs:phase==='eating'?Math.max(0,eatUntil-now()):0}),
    /** Starts a meal now. `minGapMs` keeps an automatic caller from serving two meals back to back. */
    start({minGapMs=0}={}){
      if(phase==='announce'||phase==='eating'||now()-lastAt<minGapMs)return false;
      if(phase==='full'){workshop.finishMeal();phase='idle';}
      const chosen=pickMeal({hour:hour(),balance:workshop.snapshot().balance,random,recent});
      if(!workshop.eat({label:chosen.label,dish:chosen.dish,price:chosen.price,durationMs:eatMs+8000}))return false;
      meal=chosen;lines=mealLines(chosen,random);recent.push(chosen.dish);if(recent.length>3)recent.shift();
      phase='announce';midSaid=false;lastAt=now();lastSlot=chosen.slot;const ticket=++serial;
      // Eating starts once the call-out is spoken (or given up on), never under her words.
      say({expression:'E15',action:'cheer',emotion:'happy',voiceStyle:'lively',line:lines.open.text,aside:lines.open.aside,keepAction:true,priority:true,queuedAt:now(),patienceMs:30000,weight:2,
        after:()=>{if(ticket!==serial||phase!=='announce')return;phase='eating';eatUntil=now()+eatMs;faceIndex=0;nextFaceAt=now()+MEAL_FACE_STEP_MS;}});
      return true;
    },
    /** Called every half second by the page. */
    tick(){
      if(phase==='full'&&now()>=fullUntil){phase='idle';workshop.finishMeal();onDone();return;}
      if(phase!=='eating')return;
      if(now()>=eatUntil){finish();return;}
      // One mouth-full murmur halfway through; a quiet whisper that never waits long.
      if(!midSaid&&now()>=eatUntil-eatMs/2){midSaid=true;say({expression:'E14',action:'eat',actionOptions:{hold:true},emotion:'happy',voiceStyle:'whisper',line:lines.mid.text,keepAction:true,weight:1});return;}
      if(isFree()&&!isEating())playEat();
      if(isFree()&&now()>=nextFaceAt){faceIndex=(faceIndex+1)%MEAL_FACES.length;nextFaceAt=now()+MEAL_FACE_STEP_MS;onFace(MEAL_FACES[faceIndex]);}
    },
    /** Host stop (or page unload): put the bowl away and clear the stage card. */
    cancel(){if(phase==='idle')return false;serial++;if(isEating())stopEat();phase='idle';workshop.finishMeal();onDone();return true;},
  };
}

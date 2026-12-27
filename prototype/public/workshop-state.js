// Fictional workshop resources and a separate ledger of returned provider usage.
// Only fully played replies earn fictional wages; actual LLM usage is counted
// when HTTP returns, regardless of later playback. Neither is a payment bill.
// Story economy from operator feedback (2026-11-03/04): a monthly wage target,
// rent, an electricity bill and fixed daily costs. All amounts are fictional TK.
export const STORY_ECONOMY=Object.freeze({currency:'TK',monthlyGoal:6000,rent:2000,electricity:150,startBalance:800});
export const STORY_PRICES=Object.freeze({mailbox:[30,'封'],writing:[60,'单'],roleplay:[100,'场']});
// Everyday living costs. V30 (operator feedback 2026-11-05「不知道他在花钱」): envelopes and
// ink are charged once per story day; food is paid meal by meal (meal-show.js menu), so the
// money visibly leaves when she eats. A typical day still comes to about 100 TK.
export const DAILY_COSTS=Object.freeze([['信封',20],['笔墨',20]].map(([name,amount])=>Object.freeze({name,amount})));
export const DAILY_FIXED_TOTAL=DAILY_COSTS.reduce((sum,item)=>sum+item.amount,0);
export const DAILY_FOOD_BUDGET=60;
export const DAILY_COST_TOTAL=DAILY_FIXED_TOTAL+DAILY_FOOD_BUDGET;
// Today's money in and out, shown on stage: the latest entries and the day's totals.
export const TODAY_LOG_LIMIT=8;
export const LEDGER_KINDS=Object.freeze(['work','gift','meal','daily','rent','power']);
// V30 (rehearsal 2026-11-05: asked 「今天花了多少」 she made up 「固定开销100」): today's spending, item by
// item, so a reply can name what the money went on. Same label adds up; the items always sum to
// todayOut (the stage's 「支出」). Today's meals are kept apart, a free meal included.
export const TODAY_SPEND_LIMIT=10,TODAY_MEALS_LIMIT=6;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const INITIAL=Object.freeze({completed:0,earned:0,balance:STORY_ECONOMY.startBalance,goal:STORY_ECONOMY.monthlyGoal,energy:100,mood:80,rent:STORY_ECONOMY.rent,electricity:STORY_ECONOMY.electricity,dailyCost:DAILY_COST_TOTAL,rentStatus:'pending',landlord:'away',power:'on',knocks:0,lastDay:null,todayIn:0,todayOut:0,todayLog:Object.freeze([]),todaySpend:Object.freeze([]),todayMeals:Object.freeze([]),ledgerSeq:0});
const PERSISTED=['completed','earned','balance','rentStatus','landlord','power','lastDay','todayIn','todayOut','todayLog','todaySpend','todayMeals','ledgerSeq'];
const ENUMS={rentStatus:['pending','due','paid'],landlord:['away','knocking'],power:['on','off']};
function restored(saved){
  const out={};if(!saved||typeof saved!=='object'||Array.isArray(saved))return out;
  for(const key of PERSISTED){
    const value=saved[key];
    if(key==='todayLog'){if(Array.isArray(value))out.todayLog=value.slice(-TODAY_LOG_LIMIT).map(ledgerEntry).filter(Boolean);continue;}
    if(key==='todaySpend'){if(Array.isArray(value))out.todaySpend=value.slice(0,TODAY_SPEND_LIMIT).map(spendItem).filter(Boolean);continue;}
    if(key==='todayMeals'){if(Array.isArray(value))out.todayMeals=value.slice(-TODAY_MEALS_LIMIT).map(mealItem).filter(Boolean);continue;}
    if(key==='lastDay'?typeof value==='string'&&DAY.test(value):ENUMS[key]?ENUMS[key].includes(value):Number.isSafeInteger(value)&&value>=0&&value<=1e7)out[key]=value;
  }
  // A ledger saved before V30 has no items: what was spent is kept as one line, so the sum still matches.
  if(Number.isSafeInteger(out.todayOut)||out.todaySpend){
    const total=out.todayOut??0,items=out.todaySpend||[],missing=total-items.reduce((sum,item)=>sum+item.amount,0);
    if(missing>0&&items.length<TODAY_SPEND_LIMIT)out.todaySpend=[...items,{label:'其他开销',amount:missing,kind:'daily',count:1}];
    else if(missing!==0)out.todaySpend=total?[{label:'其他开销',amount:total,kind:'daily',count:1}]:[];
  }
  return out;
}
function spendItem(item){
  if(!item||typeof item!=='object'||!Number.isSafeInteger(item.amount)||item.amount<1||item.amount>1e7||typeof item.label!=='string'||!item.label.trim()||!LEDGER_KINDS.includes(item.kind))return null;
  return {label:item.label.trim().slice(0,16),amount:item.amount,kind:item.kind,count:Number.isSafeInteger(item.count)&&item.count>0&&item.count<1000?item.count:1};
}
function mealItem(item){
  if(!item||typeof item!=='object'||typeof item.label!=='string'||!item.label.trim()||typeof item.dish!=='string'||!item.dish.trim()||!Number.isSafeInteger(item.price)||item.price<0||item.price>1e4)return null;
  return {label:item.label.trim().slice(0,6),dish:item.dish.trim().slice(0,12),price:item.price};
}
export function ledgerEntry(item){
  if(!item||typeof item!=='object'||!Number.isSafeInteger(item.seq)||item.seq<1||!Number.isSafeInteger(item.amount)||Math.abs(item.amount)>1e7||typeof item.label!=='string'||!item.label.trim()||!LEDGER_KINDS.includes(item.kind))return null;
  return {seq:item.seq,amount:item.amount,label:item.label.trim().slice(0,16),kind:item.kind};
}
const TOKEN_FIELDS={input:'prompt_tokens',output:'completion_tokens',total:'total_tokens'};
function measuredUsage(usage){
  const out={};if(!usage||typeof usage!=='object'||Array.isArray(usage))return out;
  for(const [key,field]of Object.entries(TOKEN_FIELDS))if(Number.isSafeInteger(usage[field])&&usage[field]>=0)out[key]=usage[field];
  // Addition of two returned counters is exact; never estimate from text length.
  if(out.total===undefined&&out.input!==undefined&&out.output!==undefined&&Number.isSafeInteger(out.input+out.output))out.total=out.input+out.output;
  return out;
}
function deliveryKey(id){
  if(typeof id==='string'&&id.length<=200&&id.trim())return `speech:${id.trim()}`;
  // Queue snapshots intentionally clone their tokens. Identity must survive a clone.
  if(id&&typeof id==='object'&&!Array.isArray(id)&&Number.isSafeInteger(id.epoch)&&id.epoch>=0&&Number.isSafeInteger(id.id)&&id.id>=0)return `queue:${id.epoch}:${id.id}`;
  return null;
}
function completedDelivery(value){
  const event=value&&typeof value==='object'&&!Array.isArray(value)&&('speechId'in value||'token'in value||'capability'in value||'storyPrice'in value)?value:null;
  if(!event)return {key:deliveryKey(value),earned:20}; // legacy callers
  const key=deliveryKey(event.speechId)||deliveryKey(event.token);
  if(event.capability===undefined&&event.storyPrice===undefined)return {key,earned:20};
  const capability=typeof event.capability==='string'?{id:event.capability,kind:'capability'}:event.capability;
  const expected=STORY_PRICES[capability?.id];
  const price=event.storyPrice;
  const earned=capability?.kind==='capability'&&expected&&price?.fictional===true&&price.currency===STORY_ECONOMY.currency&&price.mode==='fixed'&&price.amount===expected[0]&&price.unit===expected[1]?expected[0]:0;
  // Exam bounties need independent verification; hourly/commercial agreements
  // need explicit settlement. A spoken response never grants either itself.
  return {key,earned};
}
export function createWorkshopState({onChange=()=>{},onStory=()=>{},storage=null,now=()=>Date.now()}={}){
  if(typeof onChange!=='function')throw new TypeError('workshop onChange must be a function');
  if(typeof onStory!=='function')throw new TypeError('workshop onStory must be a function');
  let saved=null;try{saved=storage?.load?.();}catch{}
  const state={...INITIAL,...restored(saved)},delivered=new Set(),requests=new Map();let meal=null;
  const story=event=>{try{onStory({...event});}catch{}};
  // Every balance change goes into today's ledger, so the stage can show it happening.
  function book(amount,label,kind){
    if(!amount)return;state.ledgerSeq++;
    if(amount>0)state.todayIn+=amount;else state.todayOut-=amount;
    state.todayLog=[...state.todayLog,{seq:state.ledgerSeq,amount,label:String(label).slice(0,16),kind}].slice(-TODAY_LOG_LIMIT);
    if(amount<0)spend(-amount,String(label).slice(0,16),kind);
  }
  // Same label adds up; past the limit the two oldest lines merge, so the items still sum to todayOut.
  function spend(amount,label,kind){
    const items=state.todaySpend.map(item=>({...item})),same=items.find(item=>item.label===label);
    if(same){same.amount+=amount;same.count++;}else items.push({label,amount,kind,count:1});
    while(items.length>TODAY_SPEND_LIMIT){const [a,b]=items.splice(0,2);items.unshift({label:'其他开销',amount:a.amount+b.amount,kind:'daily',count:a.count+b.count});}
    state.todaySpend=items;
  }
  function clearToday(){state.todayIn=0;state.todayOut=0;state.todayLog=[];state.todaySpend=[];state.todayMeals=[];}
  // Outstanding bills are paid as soon as the balance covers them: rent first,
  // then the electricity that brings the lights back.
  function settle(){
    if(state.rentStatus==='due'&&state.balance>=state.rent){state.balance-=state.rent;book(-state.rent,'房租','rent');state.rentStatus='paid';story({type:'rent-paid',amount:state.rent});if(state.landlord==='knocking'){state.landlord='away';story({type:'landlord-left'});}}
    if(state.power==='off'&&state.rentStatus!=='due'&&state.balance>=state.electricity){state.balance-=state.electricity;book(-state.electricity,'电费','power');state.power='on';story({type:'power-restored',amount:state.electricity});}
  }
  function knock(){state.landlord='knocking';state.knocks++;story({type:'landlord-knock',shortfall:Math.max(0,state.rent-state.balance)});}
  function tokenSnapshot(){
    const tokens={input:0,output:0,total:0,reportedRequests:0,unreportedRequests:0,pendingRequests:0,status:'none',scope:'page-session',source:'provider-returned'};
    let partial=false;
    for(const record of requests.values()){
      if(record.status==='pending'){tokens.pendingRequests++;continue;}
      if(record.status==='local')continue;
      if(record.usage.total===undefined)tokens.unreportedRequests++;else tokens.reportedRequests++;
      for(const key of Object.keys(TOKEN_FIELDS))tokens[key]+=record.usage[key]||0;
      if(record.usage.total===undefined||record.usage.input===undefined||record.usage.output===undefined||record.usage.total!==record.usage.input+record.usage.output)partial=true;
    }
    tokens.status=partial?'partial':tokens.pendingRequests?'pending':tokens.reportedRequests?'reported':'none';return tokens;
  }
  const mealSnapshot=()=>{if(!meal)return null;const remainingMs=Math.max(0,meal.startedAt+meal.durationMs-now());return {label:meal.label,dish:meal.dish,price:meal.price,durationMs:meal.durationMs,remainingMs,phase:meal.phase};};
  const snapshot=()=>({...state,todayLog:state.todayLog.map(item=>({...item})),todaySpend:state.todaySpend.map(item=>({...item})),todayMeals:state.todayMeals.map(item=>({...item})),meal:mealSnapshot(),tokens:tokenSnapshot()});
  const emit=()=>{const copy=snapshot();try{storage?.save?.(Object.fromEntries(PERSISTED.map(key=>[key,state[key]])));}catch{}onChange(copy);return copy;};
  return {
    snapshot,
    beginUsage(id){
      const key=deliveryKey(id);if(!key||requests.has(key))return false;
      requests.set(key,{status:'pending',usage:{}});emit();return true;
    },
    recordUsage(id,usage,{provider=false,unconfirmed=false}={}){
      const key=deliveryKey(id),existing=requests.get(key);if(!key||(existing&&existing.status!=='pending'))return false;
      const measured=measuredUsage(usage),hasMeasurement=Object.keys(measured).length>0;
      requests.set(key,{status:provider||unconfirmed||hasMeasurement?'settled':'local',usage:measured});emit();return true;
    },
    complete(event){
      const {key,earned}=completedDelivery(event);if(!key||delivered.has(key))return false;
      delivered.add(key);state.completed++;state.earned+=earned;state.balance+=earned;book(earned,'回信','work');state.energy=Math.max(0,state.energy-3);settle();emit();return true;
    },
    interact(type){
      if(type==='coffee')state.energy=Math.min(100,state.energy+30);
      else if(type==='pet')state.mood=Math.min(100,state.mood+5);
      else if(type==='quiet')state.energy=Math.min(100,state.energy+5);
      else return false;
      emit();return true;
    },
    // Viewers chipping in (platform gifts or a host-recorded tip). Only the
    // balance grows; the monthly wage counts delivered work.
    // via:'gift' marks a platform gift, whose own reaction (gift-reactions.js) performs.
    support(amount,{from='观众',via=null}={}){
      if(!Number.isSafeInteger(amount)||amount<1||amount>1e6)return false;
      state.balance+=amount;book(amount,`${String(from).slice(0,8)} ${via==='gift'?'送礼':'打赏'}`,'gift');story({type:'support',amount,from:String(from).slice(0,24),...(via==='gift'?{via}:{})});settle();emit();return true;
    },
    // 值班工资: a small wage for every ten minutes on air (story-autopilot.js counts the time), or viewer poll settlement.
    shiftPay(amount=30,label='值班'){
      if(!Number.isSafeInteger(amount)||amount<1||amount>1000)return false;
      const tag=typeof label==='string'&&label.trim()?label.trim().slice(0,16):'值班';
      state.balance+=amount;book(amount,tag,'work');settle();emit();return true;
    },
    // Called with the calendar day ('YYYY-MM-DD') on load and while live; the
    // host may also force a new story day with no argument. The very first day
    // a fresh ledger sees is opening day and costs nothing.
    newDay(day=null){
      if(day!==null){
        if(typeof day!=='string'||!DAY.test(day)||state.lastDay===day)return false;
        const opening=state.lastDay===null;state.lastDay=day;clearToday();
        if(opening){emit();return false;}
      }else clearToday();
      const paid=Math.min(DAILY_FIXED_TOTAL,state.balance);state.balance-=paid;book(-paid,'信封笔墨','daily');
      story({type:'daily-cost',amount:paid,items:DAILY_COSTS.map(item=>({...item})),short:paid<DAILY_FIXED_TOTAL});
      if(state.balance===0)story({type:'broke'});
      emit();return true;
    },
    // Host-triggered story beats. Rent is paid at once when affordable;
    // otherwise the landlord knocks, and knocks again if rent is called again.
    rentDue(){
      if(state.rentStatus==='due'){knock();emit();return true;}
      state.rentStatus='due';story({type:'rent-due',amount:state.rent});
      settle();if(state.rentStatus==='due')knock();
      emit();return true;
    },
    // A meal (meal-show.js): the dish is paid when it is served, as much as the wallet
    // holds; the meal stays on the snapshot (for the stage card) until finishMeal().
    eat({label,dish,price,durationMs=90000}={}){
      if(meal||typeof label!=='string'||!label.trim()||typeof dish!=='string'||!dish.trim()||!Number.isSafeInteger(price)||price<0||price>1e4)return false;
      const paid=Math.min(price,state.balance);state.balance-=paid;book(-paid,`${label.trim().slice(0,4)}·${dish.trim().slice(0,8)}`,'meal');
      meal={label:label.trim().slice(0,6),dish:dish.trim().slice(0,12),price:paid,startedAt:now(),durationMs:Math.max(1000,Math.min(600000,Number(durationMs)||90000)),phase:'eating'};
      state.todayMeals=[...state.todayMeals,{label:meal.label,dish:meal.dish,price:paid}].slice(-TODAY_MEALS_LIMIT);
      story({type:'meal-cost',amount:paid,label:meal.label,dish:meal.dish,short:paid<price});
      if(state.balance===0&&paid>0)story({type:'broke'});
      emit();return true;
    },
    // 'full' keeps the satisfied card up for a moment; no argument clears it.
    finishMeal(phase=null){if(!meal)return false;meal=phase==='full'?{...meal,phase:'full'}:null;emit();return true;},
    // The monthly electricity bill: paid at once when the wallet covers it, otherwise the
    // lights go out until it can be paid (or the landlord grants grace).
    payElectricity(){
      if(state.power==='off')return false;
      if(state.balance>=state.electricity){state.balance-=state.electricity;book(-state.electricity,'电费','power');story({type:'electricity-paid',amount:state.electricity});emit();return true;}
      state.power='off';story({type:'power-cut',amount:state.electricity});settle();emit();return true;
    },
    cutPower(){if(state.power==='off')return false;state.power='off';story({type:'power-cut',amount:state.electricity});settle();emit();return true;},
    // The host's way back to normal: the landlord grants a few days' grace and
    // the lights come back on. Unpaid rent goes back to "not due yet".
    recover(){
      if(state.landlord==='away'&&state.power==='on'&&state.rentStatus!=='due')return false;
      state.landlord='away';state.power='on';if(state.rentStatus==='due')state.rentStatus='pending';
      story({type:'grace'});emit();return true;
    },
    // A new story month keeps the balance, clears this month's wage and rent,
    // and starts with the landlord gone and the lights on.
    newMonth(){state.completed=0;state.earned=0;state.rentStatus='pending';state.landlord='away';state.power='on';delivered.clear();story({type:'new-month'});emit();return true;},
    // Reset the story ledger only. Already incurred/awaiting provider usage must
    // not disappear when the host clears letters or starts another story scene.
    reset(){delivered.clear();meal=null;Object.assign(state,INITIAL,{todayLog:[],todaySpend:[],todayMeals:[]});return emit();},
  };
}

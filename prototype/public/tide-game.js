/** Local, deterministic game rules. No network model, gifts, payments or income. */
const HZ=60,STEP=1/HZ,PLAYER_Y=.84,VOTE_TICKS=2*HZ,AI_TICKS=15,EVENT_LIMIT=32;
const LANE_NAMES=['左','中','右'];
const finite=(value,fallback)=>Number.isFinite(value)?value:fallback;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const rounded=value=>Math.round(value*1e6)/1e6;
function seedValue(value){
  if(typeof value==='number'&&Number.isFinite(value))return value>>>0;
  if(typeof value==='string'&&value.length<=256){let hash=2166136261;for(const char of value){hash^=char.codePointAt(0);hash=Math.imul(hash,16777619);}return hash>>>0;}
  throw new TypeError('游戏 seed 需为有限数字或不超过 256 字的字符串。');
}
function randomSource(seed){let state=seed>>>0;return()=>{
  let value=state+=0x6D2B79F5;value=Math.imul(value^(value>>>15),value|1);value^=value+Math.imul(value^(value>>>7),value|61);
  return ((value^(value>>>14))>>>0)/4294967296;
};}

/** Ambiguous messages are not commands. Other chat text never controls the game. */
export function parseTideVote(text){
  if(typeof text!=='string'||text.length>80)return null;
  const command=text.trim().normalize('NFKC').replace(/[！!。.]$/,'').trim();
  const match=/^(?:向|往|去|走)?(左|中|右)(?:边|间|路|道|转)?$/.exec(command);
  return match?LANE_NAMES.indexOf(match[1]):null;
}

function laneFacts(items,lane){
  let nearestRock=Infinity,reward=0;
  for(const item of items){
    if(item.lane!==lane||item.passed||!Number.isFinite(item.y))continue;
    const gap=PLAYER_Y-item.y;if(gap<-.01)continue;
    if(item.kind==='rock')nearestRock=Math.min(nearestRock,gap);
    else if(item.kind==='letter'&&gap<.55)reward+=(.55-gap)*12+(gap<.12?7:0);
  }
  return {nearestRock,reward,safe:nearestRock>.29};
}
/** Public pure rule for testing: safety, then reachable letters, then less movement. */
export function chooseTideLane(items,currentLane=1){
  const current=[0,1,2].includes(currentLane)?currentLane:1,source=Array.isArray(items)?items:[];
  const choices=[0,1,2].map(lane=>{
    const facts=laneFacts(source,lane);
    return {lane,...facts,value:facts.reward-(facts.nearestRock<.47?(.47-facts.nearestRock)*90:0)-(lane===current?0:.35)};
  });
  const safe=choices.filter(choice=>choice.safe),pool=safe.length?safe:choices;
  pool.sort((a,b)=>b.value-a.value||Math.abs(a.lane-current)-Math.abs(b.lane-current)||a.lane-b.lane);
  const selected=pool[0];
  const reason=!choices[current].safe?'避开前方礁石':selected.reward>0?'接住前方信笺':'保持安全航道';
  return {lane:selected.lane,safe:selected.safe,reason};
}

export function createTideGame(options={}){
  let seed=seedValue(options.seed??'鲸隙-潮汐巡航');
  const durationTicks=Math.round(clamp(finite(options.duration,60),1,600)*HZ);
  const maxDelta=clamp(finite(options.maxDelta,.1),STEP,.25);
  const initialLives=Math.round(clamp(finite(options.lives,3),1,9));
  const spawnTicks=Math.round(clamp(finite(options.spawnEvery,.85),.25,5)*HZ);
  const speed=clamp(finite(options.speed,.25),.08,1),rockChance=clamp(finite(options.rockChance,.65),0,1);
  const maxVoters=Math.round(clamp(finite(options.maxVoters,2000),1,5000));
  let rng,roundId=0,tick=0,accumulator=0,status='ready',lane=1,items=[],score=0,collected=0,lives=initialLives,nextSpawn=30,itemSequence=0,eventSequence=0;
  let votes=new Map(),events=[],lastDecision,lastVoteCounts=[0,0,0],audienceUntil=0,invulnerableUntil=0,roundResult=null;
  const counts=()=>{const result=[0,0,0];for(const value of votes.values())result[value]++;return result;};
  function event(type,detail={}){events.push({id:`${roundId}:${++eventSequence}`,type,time:rounded(tick/HZ),...detail});if(events.length>EVENT_LIMIT)events.shift();}
  function decision(next,source,reason,voteCounts=[0,0,0]){
    const changed=lane!==next;lane=next;
    lastDecision={lane,source,reason,time:rounded(tick/HZ),voteCounts:[...voteCounts]};
    if(changed||source!=='local-rules')event('decision',{...lastDecision,voteCounts:[...voteCounts]});
  }
  function autoDecision(source='local-rules',voteCounts){const next=chooseTideLane(items,lane);decision(next.lane,source,next.reason,voteCounts);}
  function closeVoteWindow(){
    const result=counts(),most=Math.max(...result),winners=[0,1,2].filter(index=>result[index]===most);
    lastVoteCounts=result;votes.clear();
    if(most>0&&winners.length===1){
      audienceUntil=tick+VOTE_TICKS;
      decision(winners[0],'audience-majority',`观众多数票选择${LANE_NAMES[winners[0]]}航道`,result);
    }else{
      audienceUntil=0;
      if(most>0&&laneFacts(items,lane).safe)decision(lane,'tie-safe','票数相同，保持当前安全航道',result);
      else autoDecision(most>0?'tie-local-rules':'local-rules',result);
    }
    event('vote-window',{counts:[...result],selectedLane:lane,source:lastDecision.source});
  }
  function finish(reason){
    if(status==='finished')return;
    status='finished';accumulator=0;
    roundResult={reason,score,collected,lives,elapsed:rounded(tick/HZ),duration:durationTicks/HZ,mode:'local-rules'};
    event('round-end',{result:{...roundResult}});
  }
  function spawn(){
    const letterLane=Math.floor(rng()*3),velocity=speed*(1+.18*tick/durationTicks);
    items.push({id:`${roundId}-item-${++itemSequence}`,lane:letterLane,y:-.11,kind:'letter',velocity,passed:false});
    if(rng()<rockChance){
      const rockLane=(letterLane+1+Math.floor(rng()*2))%3;
      items.push({id:`${roundId}-item-${++itemSequence}`,lane:rockLane,y:-.11,kind:'rock',velocity,passed:false});
    }
  }
  function step(){
    tick++;
    if(tick>=nextSpawn){spawn();nextSpawn+=spawnTicks;}
    if(tick%VOTE_TICKS===0)closeVoteWindow();
    else if(tick%AI_TICKS===0&&tick>=audienceUntil)autoDecision();
    const removed=new Set();
    for(const item of items){
      item.y+=item.velocity*STEP;
      if(item.passed||item.y<PLAYER_Y)continue;
      item.passed=true;
      if(item.lane!==lane)continue;
      if(item.kind==='letter'){
        score+=10;collected++;removed.add(item.id);event('collect',{itemId:item.id,lane,score,collected});
      }else if(tick>=invulnerableUntil){
        lives--;invulnerableUntil=tick+45;removed.add(item.id);event('hit',{itemId:item.id,lane,lives});
        if(lives<=0){finish('out-of-lives');break;}
      }
    }
    items=items.filter(item=>item.y<=1.12&&!removed.has(item.id));
    if(status==='running'&&tick>=durationTicks)finish('completed');
  }
  const game={
    start(){
      if(status==='finished')game.reset();
      if(status==='paused')return game.resume();
      if(status==='ready'){status='running';event('start');}
      return game.getState();
    },
    pause(){if(status==='running'){status='paused';accumulator=0;event('pause');}return game.getState();},
    resume(){if(status==='paused'){status='running';accumulator=0;event('resume');}return game.getState();},
    reset(value={}){
      const replacement=typeof value==='object'&&value!==null?value.seed:value;
      if(replacement!==undefined)seed=seedValue(replacement);
      roundId++;rng=randomSource(seed);tick=0;accumulator=0;status='ready';lane=1;items=[];score=0;collected=0;lives=initialLives;nextSpawn=30;itemSequence=0;eventSequence=0;
      votes=new Map();events=[];lastVoteCounts=[0,0,0];audienceUntil=0;invulnerableUntil=0;roundResult=null;
      lastDecision={lane,source:'local-rules',reason:'等待起航',time:0,voteCounts:[0,0,0]};event('ready');return game.getState();
    },
    vote(input={}){
      const {userId,text}=input&&typeof input==='object'?input:{};
      if(status!=='running')return {accepted:false,reason:status==='paused'?'paused':'inactive'};
      const selected=parseTideVote(text);
      if(selected===null)return {accepted:false,reason:'not-a-lane-command'};
      const user=typeof userId==='string'?userId.trim():typeof userId==='number'&&Number.isFinite(userId)?String(userId):'';
      if(!user||user.length>128)return {accepted:false,reason:'invalid-user'};
      const replaced=votes.has(user);
      if(!replaced&&votes.size>=maxVoters)return {accepted:false,reason:'window-full'};
      votes.set(user,selected);return {accepted:true,lane:selected,replaced,voteCounts:counts()};
    },
    update(dt){
      if(status!=='running')return game.getState();
      accumulator+=clamp(finite(dt,0),0,maxDelta);
      const maxSteps=Math.ceil(maxDelta*HZ)+1;let steps=0;
      while(status==='running'&&accumulator+1e-9>=STEP&&steps<maxSteps){accumulator=Math.max(0,accumulator-STEP);step();steps++;}
      return game.getState();
    },
    getState(){
      return {roundId,seed,status,active:status==='running',mode:'local-rules',control:status==='running'&&tick<audienceUntil?'audience-vote':'local-rules',
        lane,playerY:PLAYER_Y,items:items.map(({id,lane,y,kind,passed})=>({id,lane,y:rounded(y),kind,passed})),score,collected,lives,maxLives:initialLives,
        elapsed:rounded(tick/HZ),duration:durationTicks/HZ,timeRemaining:rounded(Math.max(0,durationTicks-tick)/HZ),
        voteCounts:counts(),lastVoteCounts:[...lastVoteCounts],voters:votes.size,voteWindowRemaining:rounded((VOTE_TICKS-tick%VOTE_TICKS)/HZ),
        invulnerable:status==='running'&&tick<invulnerableUntil,
        lastDecision:{...lastDecision,voteCounts:[...lastDecision.voteCounts]},roundResult:roundResult&&{...roundResult},
        events:events.map(entry=>({...entry,...(entry.counts?{counts:[...entry.counts]}:{}),...(entry.voteCounts?{voteCounts:[...entry.voteCounts]}:{}),...(entry.result?{result:{...entry.result}}:{})}))};
    },
  };
  game.reset();return game;
}

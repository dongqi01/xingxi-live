import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createStageWallet,sanitizeStageWallet,nextShiftText,walletDayKey,walletText,walletStatus,talkTimeText,renderStageWallet,
  WALLET_START,WALLET_LOW,WALLET_LINES,WALLET_BANNED,STATUS_LABEL,SESSION_RESUME_MS,WALLET_GAP_MS,WALLET_POP_MS,WALLET_LINE_GAP_MS,WAGE_GOAL,NEXT_SHIFT,
  WALLET_PLEA_GAP_MS,WALLET_PLEA_AFTER_GIFT_MS,WALLET_PLEA_AFTER_MIN} from '../public/stage-wallet.js';
import {sanitizeBroadcastFrame} from '../lib/live-hub.mjs';
import {CAPABILITY_TRUTH_CONTRACT,WALLET_TRUTH_CONTRACT,walletStateContract} from '../lib/reply-planning.mjs';

// Beijing 2026-11-19 (a Thursday) 21:00 = 13:00 UTC.
const BJ=(y,mo,d,h,mi=0)=>Date.UTC(y,mo-1,d,h-8,mi);
const T0=BJ(2026,11,19,21);
function rig(start=T0,storage,options={}){
  let t=start;const store=storage||(()=>{let v=null;return {load:()=>v,save:x=>{v=JSON.parse(JSON.stringify(x));},peek:()=>v};})();
  const wallet=createStageWallet({storage:store,now:()=>t,random:()=>0,...options});
  const on=(ms,step=1000)=>{let last;for(let i=0;i<ms;i+=step){t+=step;last=wallet.frame({onAir:true});}return last;};
  return {wallet,store,on,at:()=>t,set:v=>{t=v;},step:ms=>{t+=ms;}};
}

test('wallet: a session starts at 300 on air and ticks down 5 per minute (one token every 12 s)',()=>{
  const r=rig();
  assert.equal(r.wallet.frame({onAir:true}).balance,WALLET_START);
  assert.equal(r.on(11000).balance,300);
  assert.equal(r.on(1000).balance,299);
  assert.equal(r.on(48000).balance,295);
  assert.equal(r.on(60*60000-60000,5000).balance,0,'about an hour');
});

test('wallet: off air nothing is spent; a short break resumes the session, a long one starts a new one',()=>{
  const r=rig();
  r.wallet.frame({onAir:true});r.on(10*60000,2000);
  assert.equal(r.wallet.frame({onAir:false}).balance,250);
  r.step(20*60000);
  assert.equal(r.wallet.frame({onAir:false}).balance,250,'off air: no spending');
  assert.equal(r.wallet.frame({onAir:true}).balance,250,'back on air within half an hour: same session, the break is free');
  r.on(60000);assert.equal(r.wallet.snapshot().balance,245);
  r.wallet.frame({onAir:false});r.step(SESSION_RESUME_MS+1000);
  assert.equal(r.wallet.frame({onAir:true}).balance,WALLET_START,'new show, new session');
});

test('wallet: a stalled page counts at most two minutes; a reloaded director page continues the session',()=>{
  const r=rig();r.wallet.frame({onAir:true});r.step(10*60000);
  assert.equal(r.wallet.frame({onAir:true}).balance,300-WALLET_GAP_MS/12000);
  r.on(60000);const before=r.wallet.snapshot().balance;
  const again=createStageWallet({storage:r.store,now:()=>r.at()+5000});
  assert.equal(again.frame({onAir:true}).balance,before,'reload: same balance, the reload gap is not spent');
});

test('wallet: real gifts add 10 per diamond with a short pop, and count as today\'s wage per Beijing show day',()=>{
  const r=rig();r.wallet.frame({onAir:true});r.on(60000);
  assert.equal(r.wallet.gift(1),10);
  let f=r.wallet.snapshot();assert.equal(f.balance,305);assert.deepEqual(f.pop,{serial:1,amount:10});assert.equal(f.wage,1);
  r.step(1000);r.wallet.gift(2*3);f=r.wallet.snapshot();
  assert.equal(f.balance,365);assert.deepEqual(f.pop,{serial:2,amount:70},'a burst adds up in one pop');assert.equal(f.wage,7);
  r.step(WALLET_POP_MS);assert.equal(r.wallet.snapshot().pop,undefined,'the pop goes away');
  r.wallet.gift(50,{wage:false});assert.equal(r.wallet.snapshot().wage,7,'the director\'s test button is not wage');
  assert.equal(r.wallet.snapshot().balance,865);
  assert.equal(r.wallet.gift(0),0);assert.equal(r.wallet.gift(-3),0);assert.equal(r.wallet.gift(Number.NaN),0);
  // 01:00 Beijing is still the same show day; 06:00 starts a new one.
  r.set(BJ(2026,11,20,1));assert.equal(r.wallet.snapshot().wage,7);
  r.set(BJ(2026,11,20,6,1));assert.equal(r.wallet.snapshot().wage,0);
  assert.equal(walletDayKey(BJ(2026,11,20,5,59)),'2026-11-19');assert.equal(walletDayKey(BJ(2026,11,20,6)),'2026-11-20');
});

test('wallet: at 0 she keeps going: 白干中 and a minute counter; a gift brings the balance back',()=>{
  const r=rig();r.wallet.frame({onAir:true});r.on(60*60000,5000);
  assert.equal(r.wallet.snapshot().balance,0);
  r.on(5*60000,5000);
  let f=r.wallet.snapshot();assert.equal(f.balance,0);assert.equal(f.unpaidMin,5);
  let t=walletText(f,{frame:{programme:'chat'},nowMs:r.at()});
  assert.equal(t.status,'白干中');assert.equal(t.state,'unpaid');assert.equal(t.left,'白干 5 分钟');assert.equal(t.balance,'余额 0 token');
  r.wallet.gift(1);f=r.wallet.snapshot();assert.equal(f.balance,10);
  t=walletText(f,{frame:{programme:'chat'},nowMs:r.at()});assert.equal(t.status,'闲聊中');assert.equal(t.state,'low');assert.equal(t.save,'省电模式');assert.equal(t.left,'约能聊 2 分钟');
});

// (哭穷 lines off here: this test is about the two crossings.)
test('wallet: her own lines at 60 and at 0, once per crossing, ten minutes apart, dropped when stale or no longer true',()=>{
  const r=rig(T0,undefined,{pleas:false});r.wallet.frame({onAir:true});
  r.on((WALLET_START-WALLET_LOW)*12000-12000,4000);assert.equal(r.wallet.takeLine(),null,'not crossed yet');
  r.on(12000,4000);
  const low=r.wallet.takeLine();assert.equal(low.kind,'low');assert.ok(WALLET_LINES.low.includes(low.text));
  assert.equal(r.wallet.takeLine(),null,'said once');
  r.on(WALLET_LOW*12000,4000);assert.equal(r.wallet.snapshot().balance,0);
  assert.equal(r.wallet.takeLine().kind,'zero','zero, twelve minutes after the low line');
  assert.ok(r.wallet.facts().balance===0&&r.wallet.facts().minutesLeft===0);
  // Back over 60 with a gift and under it again two minutes later: within ten minutes of the last line, so not now; stale after a minute.
  const r2=rig(T0,undefined,{pleas:false});r2.wallet.frame({onAir:true});r2.on((WALLET_START-WALLET_LOW)*12000,4000);assert.equal(r2.wallet.takeLine().kind,'low');
  r2.wallet.gift(1);r2.on(3*60000,4000);assert.ok(r2.wallet.snapshot().balance<WALLET_LOW);
  assert.equal(r2.wallet.takeLine(),null,'within ten minutes of the last line: not now');
  r2.step(WALLET_LINE_GAP_MS);assert.equal(r2.wallet.takeLine(),null,'and later it is stale: dropped');
  const r3=rig(T0,undefined,{pleas:false});r3.wallet.frame({onAir:true});r3.on(WALLET_START*12000,4000);
  r3.wallet.gift(5);assert.equal(r3.wallet.takeLine(),null,'balance came back before she said it');
  const r4=rig(T0,undefined,{pleas:false});r4.wallet.frame({onAir:true});r4.on(WALLET_START*12000,4000);
  assert.equal(r4.wallet.takeLine().kind,'zero','the latest crossing is the one she talks about');
});

const EVENING={hour:20,minute:30,days:[0,1,2,3,4,5,6]};
test('wallet: she streams all day (2026-11-24 播主「我24小时播」), so the bar says 24 小时上班 and her words name no start time',()=>{
  assert.equal(NEXT_SHIFT,null);
  assert.equal(walletText({balance:186,unpaidMin:0,wage:12},{frame:{programme:'chat'},nowMs:T0}).shift,'24 小时上班');
  assert.match(WALLET_TRUTH_CONTRACT,/本鲸 24 小时都在直播间/u);assert.doesNotMatch(WALLET_TRUTH_CONTRACT,/下次上班：|20:30/u);
});
test('wallet: a fixed shift names today until 20:30 Beijing, then the next working day; days skips days off',()=>{
  assert.equal(nextShiftText(BJ(2026,11,19,19),EVENING),'周四 20:30');
  assert.equal(nextShiftText(BJ(2026,11,19,20,30),EVENING),'周五 20:30');
  assert.equal(nextShiftText(BJ(2026,11,19,23,59),EVENING),'周五 20:30');
  assert.equal(nextShiftText(BJ(2026,11,20,0,30),EVENING),'周五 20:30','after midnight the shift is later today');
  assert.equal(nextShiftText(BJ(2026,11,22,21),{hour:20,minute:30,days:[5,6]}),'周五 20:30','Sunday night, works Fri/Sat');
  assert.equal(nextShiftText(BJ(2026,11,20,12),{hour:9,minute:5,days:[5]}),'周五 09:05','only day passed: next week');
  // The machine's own time zone plays no part (this computer runs 16 hours behind Beijing).
  assert.equal(new Date(BJ(2026,11,19,21)).toISOString(),'2026-11-19T13:00:00.000Z');
});

test('wallet: status chip follows the programme; numbers read the way the operator asked',()=>{
  const w={balance:186,unpaidMin:0,wage:12};
  assert.equal(walletStatus({programme:'chat'},w).label,'闲聊中');
  assert.equal(walletStatus({programme:'music'},w).label,'唱歌中');
  assert.equal(walletStatus({programme:'music',dance:{id:'x'}},w).label,'表演中');
  assert.equal(walletStatus({programme:'chat',stageBit:{kind:'blindbox'}},w).label,'开盲盒中');
  assert.equal(walletStatus({programme:'chat',workshop:{meal:{label:'夜宵',dish:'泡面加蛋',phase:'eating'}}},w).label,'吃夜宵中');
  assert.equal(walletStatus({programme:'chat',workshop:{meal:{label:'<b>',dish:'x',phase:'eating'}}},w).label,STATUS_LABEL.meal);
  for(const p of ['theatre','comedy','game'])assert.equal(walletStatus({programme:p},w).label,'表演中');
  assert.equal(walletStatus({programme:'music'},{balance:0}).label,'白干中');
  const t=walletText(w,{frame:{programme:'chat'},nowMs:T0,shift:EVENING});
  assert.equal(`${t.balance} · ${t.left}`,'余额 186 token · 约能聊 37 分钟');
  assert.equal(t.wage,`今日工资 12 / ${WAGE_GOAL}`);assert.equal(t.shift,'下次上班 周五 20:30');assert.equal(t.save,'');
  assert.equal(talkTimeText(4),'1 分钟');assert.equal(talkTimeText(0),'0 分钟');assert.equal(talkTimeText(480),'1 小时 36 分');assert.equal(talkTimeText(600),'2 小时');
});

test('wallet: no begging and no 免费/循环 anywhere on the bar or in her own lines',()=>{
  const words=[...Object.values(STATUS_LABEL),...Object.values(WALLET_LINES).flat()];
  for(const balance of [300,186,59,1,0])for(const programme of ['chat','music','theatre'])words.push(...Object.values(walletText({balance,unpaidMin:3,wage:9},{frame:{programme},nowMs:T0})).filter(v=>typeof v==='string'));
  for(const w of words)assert.doesNotMatch(w,WALLET_BANNED,w);
  assert.doesNotMatch(words.join(''),/续命|充值|求礼物|免费|循环|礼物/u);
  // Her words: the truth when asked, never brought up to ask.
  assert.ok(CAPABILITY_TRUTH_CONTRACT.endsWith(WALLET_TRUTH_CONTRACT));
  assert.match(WALLET_TRUTH_CONTRACT,/送任意礼物都会加 token/u);assert.match(WALLET_TRUTH_CONTRACT,/每 1 钻加 10/u);assert.match(WALLET_TRUTH_CONTRACT,/白干中/u);
  assert.match(WALLET_TRUTH_CONTRACT,/绝不主动提，不催也不暗示观众送礼/u);
  assert.equal(walletStateContract({wallet:{balance:186,unpaidMin:0,wage:12}}),'\n【本场余额实况】屏幕上现在是：余额 186 token（约能聊 37 分钟）；今日工资 12 / 600。');
  assert.match(walletStateContract({wallet:{balance:0,unpaidMin:7,wage:0}}),/白干中（已白干 7 分钟）/u);
  for(const bad of [null,{},{wallet:'x'},{wallet:{balance:'1<script>'}},{wallet:{balance:-1}},{wallet:[]}])assert.equal(walletStateContract(bad),'');
});

test('wallet: the frame field is numbers only, through the live channel too',()=>{
  assert.deepEqual(sanitizeStageWallet({balance:186.7,unpaidMin:3,wage:12,pop:{serial:4,amount:10},name:'<b>x</b>'}),{balance:186,unpaidMin:3,wage:12,pop:{serial:4,amount:10}});
  assert.deepEqual(sanitizeStageWallet({balance:-5,unpaidMin:99999,wage:'7',pop:{serial:0,amount:5}}),{balance:0,unpaidMin:1440,wage:0});
  for(const bad of [null,'x',[],{},{balance:'300'}])assert.equal(sanitizeStageWallet(bad),null);
  const once=sanitizeStageWallet({balance:42,unpaidMin:0,wage:1,pop:{serial:2,amount:20}});assert.deepEqual(sanitizeStageWallet(once),once);
  const frame=sanitizeBroadcastFrame({programme:'chat',stageWallet:{balance:42,unpaidMin:0,wage:1,pop:{serial:2,amount:20},text:'快充值'}});
  assert.deepEqual(frame.stageWallet,{balance:42,unpaidMin:0,wage:1,pop:{serial:2,amount:20}});
  assert.equal(sanitizeBroadcastFrame({programme:'theatre',stageWallet:{balance:9}}).stageWallet.balance,9,'shown in every programme');
  assert.equal('stageWallet' in sanitizeBroadcastFrame({programme:'chat'}),false);
});

// A tiny DOM, enough for renderStageWallet.
function fakeDoc(){
  const make=tag=>{const n={tagName:tag,className:'',_text:'',children:[],dataset:{},hidden:false,isConnected:false,offsetWidth:1,attrs:{},style:{width:''},
    classList:{set:new Set(),add(c){this.set.add(c);},remove(c){this.set.delete(c);},contains(c){return this.set.has(c);}},
    get textContent(){return this._text+this.children.map(c=>c.textContent).join('');},set textContent(v){this._text=String(v);this.children=[];},
    setAttribute(k,v){this.attrs[k]=v;},append(...xs){for(const x of xs){x.parent=n;x.isConnected=n.isConnected;this.children.push(x);mark(x,n.isConnected);}},
    remove(){if(n.parent)n.parent.children=n.parent.children.filter(c=>c!==n);mark(n,false);},
    querySelector(sel){const cls=sel.replace(/^\./,'');const walk=x=>{for(const c of x.children){if(c.className.split(' ').includes(cls))return c;const f=walk(c);if(f)return f;}return null;};return walk(n);}};
    n.ownerDocument=doc;return n;};
  const mark=(x,on)=>{x.isConnected=on;for(const c of x.children)mark(c,on);};
  const doc={createElement:make};const root=make('main');root.isConnected=true;return {doc,root};
}
test('wallet: the viewer page draws it with text only, pops once per gift, and takes it down off the boxroom look',()=>{
  const {root}=fakeDoc();
  let node=renderStageWallet(root,{balance:186,unpaidMin:0,wage:12},null,{frame:{programme:'chat'},nowMs:T0});
  assert.equal(root.children.length,1);assert.equal(node.dataset.state,'ok');assert.equal(node.dataset.status,'chat');
  const q=s=>node.querySelector(s).textContent;
  assert.equal(q('.sw-chip'),'闲聊中');assert.equal(q('.sw-balance'),'余额 186 token');assert.equal(q('.sw-left'),'约能聊 37 分钟');
  assert.equal(q('.sw-wage'),'今日工资 12 / 600');assert.equal(q('.sw-shift'),'24 小时上班');assert.equal(q('.sw-clock'),'实时 21:00:00');
  assert.equal(node.querySelector('.sw-fill').style.width,'62%');assert.equal(node.querySelector('.sw-save').hidden,true);
  node=renderStageWallet(root,{balance:40,unpaidMin:0,wage:13,pop:{serial:1,amount:10}},node,{frame:{programme:'chat'},nowMs:T0});
  assert.equal(root.children.length,1,'updated in place');assert.equal(node.dataset.state,'low');assert.equal(q('.sw-pop'),'+10');
  assert.ok(node.querySelector('.sw-pop').classList.contains('sw-pop-on'));assert.equal(node.querySelector('.sw-save').hidden,false);
  node=renderStageWallet(root,{balance:0,unpaidMin:2,wage:13},node,{frame:{programme:'music'},nowMs:T0});
  assert.equal(q('.sw-chip'),'白干中');assert.equal(q('.sw-left'),'白干 2 分钟');assert.equal(node.querySelector('.sw-pop').classList.contains('sw-pop-on'),false);
  assert.equal(renderStageWallet(root,{balance:9},node,{visible:false}),null);assert.equal(root.children.length,0);
  assert.equal(renderStageWallet(root,null,null),null);
});

test('wallet: wired into the director, the live channel, the viewer page and her replies',()=>{
  const read=p=>fs.readFileSync(new URL(p,import.meta.url),'utf8');
  const app=read('../public/app-v04.js'),studio=read('../public/live-studio.js'),viewer=read('../public/broadcast.js'),html=read('../public/broadcast.html'),server=read('../server.mjs');
  assert.match(app,/stageWallet\.gift\(/u);assert.match(app,/getStageWallet:stageWalletFrame/u);assert.match(app,/wallet:stageWallet\.facts\(\)/u);
  // her own lines are weight-1 beats that yield to replies (no priority flag)
  const beat=app.match(/enqueueBeat\(\{who:'阿鲸 · 本场余额'[^}]*\}\)/u)?.[0]||'';assert.match(beat,/weight:1/u);assert.doesNotMatch(beat,/priority/u);
  assert.match(studio,/stageWallet:getStageWallet\(\)/u);
  assert.match(viewer,/renderStageWallet\(broadcastRoot,latest\.stageWallet,walletCard,\{visible:look==='boxroom'/u);
  assert.match(html,/stage-wallet\.css/u);
  assert.equal(server.split('walletStateContract(input.story)').length-1,2);
  const css=read('../public/stage-wallet.css');assert.match(css,/look-boxroom/u);assert.match(css,/top:5\.5%/u);
});

// 2026-11-21 午场后播主: 礼物太少，要「token又没了，今日又要交不起房租，真不知道还能撑到什么时候」这种委婉装可怜的话.
test('wallet 哭穷: unpaid → a broke line into a quiet room, eight minutes apart, never one line twice in a show',()=>{
  const r=rig();r.wallet.frame({onAir:true});
  r.on(WALLET_START*12000,4000);assert.equal(r.wallet.snapshot().balance,0);
  assert.equal(r.wallet.takeLine().kind,'zero','the crossing line comes first');
  assert.equal(r.wallet.takeLine(),null,'not right after it');
  r.on(WALLET_PLEA_GAP_MS-8000,4000);assert.equal(r.wallet.takeLine(),null,'under eight minutes');
  r.on(8000,4000);const first=r.wallet.takeLine();
  assert.equal(first.kind,'broke');assert.equal(first.text,WALLET_LINES.broke[0]);
  assert.match(first.text,/token又没了.*房租.*撑到什么时候/u,'the operator\'s own line is in the pool');
  const said=[first.text];
  for(let i=1;i<WALLET_LINES.broke.length+3;i++){r.on(WALLET_PLEA_GAP_MS,4000);const line=r.wallet.takeLine();if(line)said.push(line.text);}
  assert.equal(said.length,WALLET_LINES.broke.length,'the whole pool once, then quiet');
  assert.equal(new Set(said).size,said.length,'no line twice');
});

test('wallet 哭穷: not right after a gift; a skint line (never 「token没了」) once wage is low after twenty minutes; off with pleas:false',()=>{
  const r=rig();r.wallet.frame({onAir:true});
  r.on((WALLET_PLEA_AFTER_MIN-1)*60000,4000);assert.equal(r.wallet.takeLine(),null,'too early in the show');
  r.on(60000,4000);const skint=r.wallet.takeLine();
  assert.equal(skint.kind,'skint');assert.ok(r.wallet.snapshot().balance>0);assert.doesNotMatch(skint.text,/token(?:又)?(?:没了|归零|见底|用光)/u);
  r.on(WALLET_PLEA_GAP_MS,4000);r.wallet.gift(1);
  assert.equal(r.wallet.takeLine(),null,'a gift just came in');
  r.on(WALLET_PLEA_AFTER_GIFT_MS,4000);assert.equal(r.wallet.takeLine().kind,'skint');
  // Half the goal reached today: no skint line.
  const rich=rig();rich.wallet.frame({onAir:true});rich.wallet.gift(WAGE_GOAL/2);rich.on(WALLET_PLEA_AFTER_MIN*60000+WALLET_PLEA_AFTER_GIFT_MS,4000);
  assert.equal(rich.wallet.takeLine(),null);
  const off=rig(T0,undefined,{pleas:false});off.wallet.frame({onAir:true});off.on(WALLET_START*12000,4000);off.wallet.takeLine();
  off.on(3*WALLET_PLEA_GAP_MS,4000);assert.equal(off.wallet.takeLine(),null);
  // Off air: nothing.
  const idle=rig();idle.wallet.frame({onAir:true});idle.on(WALLET_START*12000,4000);idle.wallet.takeLine();idle.wallet.frame({onAir:false});idle.step(2*WALLET_PLEA_GAP_MS);
  assert.equal(idle.wallet.takeLine(),null);
});

test('wallet: the frame carries on-air minutes for the payslip panel; older frames without it still pass',()=>{
  const r=rig();r.wallet.frame({onAir:true});r.on(25*60000,5000);
  assert.equal(r.wallet.snapshot().onAirMin,25);
  assert.equal(sanitizeStageWallet({balance:1,unpaidMin:0,wage:0,onAirMin:99999}).onAirMin,1440);
  assert.equal('onAirMin' in sanitizeStageWallet({balance:1,unpaidMin:0,wage:0}),false);
});

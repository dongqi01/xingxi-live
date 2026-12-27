// V31 busy room: rehearsal 2026-11-07 (100 viewers, 0.75 comments a second) answered one viewer per
// reply, oldest first. These pin the new order and the shared lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import {letterKind,letterPriority,planBatch,rollCallLine,welcomeLine,readReceipts,BUSY_AT} from '../public/busy-room.js';
import {InteractionQueue} from '../public/interaction-queue.js';
import {renderReadReceipts} from '../public/read-receipts-view.js';
import {sanitizeBroadcastFrame} from '../lib/live-hub.mjs';

const letter=(id,user,text,ageS=5,now=100000)=>({id,user,text,receivedAt:now-ageS*1000,origin:'user',viewerKey:'v-'+user});

test('letters are sorted into hellos, newcomers, hard days, questions, chat, tasks and a crisis',()=>{
 for(const text of ['晚上好','主播晚上好','来了来了','打卡','666','哈哈哈哈','主播好','我来了','晚上好呀阿鲸','又来了','冒个泡'])assert.equal(letterKind(text),'hello',text);
 for(const text of ['第一次来','新人报到','刚刷到，这是干嘛的','潜水好久第一次发言','第一次来，已关注'])assert.equal(letterKind(text),'newcomer',text);
 for(const text of ['今天好累啊','被老板骂了','失恋了好难受','考试没过','一个人在外地好想家','睡不着','感冒发烧了还在加班','被同事甩锅了'])assert.equal(letterKind(text),'sad',text);
 for(const text of ['阿鲸你吃饭了吗','你几岁了','推荐个电影','有没有好看的电影推荐'])assert.equal(letterKind(text),'question',text);
 // V32 吐槽合集: jabs and compliments about her are banter.
 for(const text of ['你好可爱','大肥鱼！','笨鱼','主播好漂亮','你是不是胖了','你唱歌跑调了','声音好好听'])assert.equal(letterKind(text),'banter',text);
 for(const text of ['夸夸我','好','这首歌真好听，叫什么名字'])assert.equal(letterKind(text),text==='这首歌真好听，叫什么名字'?'question':'chat',text);
 assert.equal(letterKind('你累不累'),'chat','asked about her, not someone having a hard time');
 for(const text of ['要是没人看你的直播，你会难过么','没人理你你会伤心吗','没有观众的话你会孤独吗'])assert.equal(letterKind(text),'question',`${text}: asks about her feelings, not viewer sadness`);
 for(const text of ['我失恋了，好难过','今天加班好累，阿鲸你在干嘛'])assert.equal(letterKind(text),'sad',`${text}: viewer is having a hard time`);
 assert.equal(letterKind('帮我写一封请假信'),'task');assert.equal(letterKind('点歌 晴天'),'task');
 assert.equal(letterKind('不想活了'),'crisis');
});

test('in a busy queue someone having a hard time and newcomers go first; a letter about to expire loses its moment',()=>{
 const p=(text,ageS)=>letterPriority({text},{ageMs:ageS*1000});
 assert.ok(p('被老板骂了',10)>p('第一次来',10));assert.ok(p('第一次来',10)>p('你几岁了',10));assert.ok(p('你几岁了',10)>p('晚上好',10));
 assert.ok(p('不想活了',40)>p('被老板骂了',10));
 assert.ok(p('你几岁了',12)>p('你几岁了',42),'a question 42 s old has lost its moment');
 assert.ok(p('被老板骂了',42)>p('你几岁了',12),'a sad letter keeps most of its weight');
 let clock=100000;const queue=new InteractionQueue({now:()=>clock,priority:letterPriority,busyAt:BUSY_AT});queue.resume();
 const texts=['你几岁了','推荐个电影','晚上好','你怕黑吗','被老板骂了','第一次来'];
 texts.forEach((text,i)=>{queue.enqueue({id:'m'+i,user:'观众'+i,text,receivedAt:clock-(10-i)*1000});});
 const busy=queue.begin();assert.equal(busy.busy,true);assert.deepEqual(busy.messages.slice(0,2).map(m=>m.text),['被老板骂了','第一次来']);
 const quiet=new InteractionQueue({now:()=>clock,priority:letterPriority,busyAt:BUSY_AT});quiet.resume();
 texts.slice(0,5).forEach((text,i)=>{quiet.enqueue({id:'q'+i,user:'观众'+i,text,receivedAt:clock-(10-i)*1000});});
 const calm=quiet.begin();assert.equal(calm.busy,undefined);assert.equal(calm.messages[0].text,'你几岁了','a quiet room keeps the old order: oldest first');
});

test('a busy batch: hellos become one roll call, newcomers one welcome, plain chat shares a line, a crisis stands alone',()=>{
 const now=100000,hellos=[letter('h1','小林','晚上好'),letter('h2','阿杰','666'),letter('h3','豆豆','打卡'),letter('h4','大橙','主播好')];
 const roll=planBatch([letter('q1','雨雨','你几岁了'),...hellos],{busy:true,now});
 assert.equal(roll.kind,'rollcall');assert.deepEqual(roll.messages.map(m=>m.id),['h1','h2','h3','h4']);
 const welcome=planBatch([letter('n1','小林','第一次来'),letter('n2','阿杰','新人报到'),letter('q1','雨雨','你几岁了')],{busy:true,now});
 assert.equal(welcome.kind,'welcome');assert.deepEqual(welcome.messages.map(m=>m.id),['n1','n2']);
 const sadFirst=planBatch([letter('q1','雨雨','你几岁了'),letter('q2','晴晴','推荐个电影'),letter('s1','小林','被老板骂了'),letter('h1','阿杰','晚上好')],{busy:true,now});
 assert.equal(sadFirst.kind,'single');assert.equal(sadFirst.pool,'sad');assert.deepEqual(sadFirst.messages.map(m=>m.id),['s1']);
 const roundup=planBatch([letter('q1','雨雨','你几岁了'),letter('q2','晴晴','推荐个电影'),letter('q3','小林','你怕黑吗'),letter('q4','雨雨','你住哪')],{busy:true,now});
 assert.equal(roundup.kind,'roundup');assert.equal(roundup.messages.length,3);assert.equal(new Set(roundup.messages.map(m=>m.user)).size,3,'one letter per viewer');
 const crisis=planBatch([...hellos,letter('c1','阿北','不想活了',2)],{busy:true,now});assert.deepEqual(crisis.messages.map(m=>m.id),['c1']);assert.equal(crisis.kind,'single');
 const advice=planBatch([letter('a1','小林','明天面试很焦虑，如何准备自我介绍？'),letter('a2','阿杰','考试之前很焦虑，该怎么安排复习？')],{busy:true,now});
 assert.equal(advice.kind,'single','asking for real advice gets a whole answer');
 const unsayable=planBatch([letter('q1','用户8237461','你几岁了'),letter('q2','傻逼王','推荐个电影')],{busy:true,now});assert.equal(unsayable.kind,'single','names she cannot say are never in a shared line');
 const quiet=planBatch(hellos,{busy:false,now,fallback:list=>list.slice(0,1)});assert.deepEqual(quiet,{kind:'single',messages:[hellos[0]]});
 // Turns: a kind that took the last answers steps back, one whose letters waited without a turn steps up,
 // so questions get lines between hard days; a crisis never waits.
 const mixed=[letter('s1','小林','被老板骂了'),letter('s2','阿杰','考试没过'),letter('q1','雨雨','你几岁了'),letter('q2','晴晴','推荐个电影'),letter('q3','豆豆','你怕黑吗')];
 const history=[];for(let i=0;i<4;i++){const plan=planBatch(mixed,{busy:true,now:now+i*10000,history});history.push({pool:plan.pool,at:now+i*10000});}
 assert.deepEqual(history.map(turn=>turn.pool),['sad','chat','sad','chat']);
 // A steady busy room: every kind always has letters about 10 s old waiting.
 const crowded=at=>[['s1','小林','被老板骂了'],['s2','阿杰','考试没过'],['q1','雨雨','你几岁了'],['q2','晴晴','推荐个电影'],['q3','豆豆','你怕黑吗'],['h1','大橙','晚上好'],['h2','星星','666'],['n1','阿北','第一次来'],['n2','阿南','新人报到']].map(([id,user,text])=>letter(id,user,text,10,at));
 const spell=[];for(let i=0;i<8;i++){const at=now+i*9000,plan=planBatch(crowded(at),{busy:true,now:at,history:spell});spell.push({pool:plan.pool,at});}
 const count=pool=>spell.filter(turn=>turn.pool===pool).length,seen=spell.map(turn=>turn.pool).join(' ');
 for(const pool of ['sad','newcomer','chat'])assert.ok(count(pool)>=1,`${pool} gets a turn: ${seen}`);
 assert.ok(Math.max(count('sad'),count('newcomer'),count('chat'),count('hello'))<=4,'no kind takes more than half the turns: '+seen);
 assert.equal(spell[0].pool==='sad'||spell[0].pool==='newcomer',true,'hard days and newcomers still go first');
 assert.equal(planBatch([...mixed,letter('c1','阿北','不想活了')],{busy:true,now,history:[{pool:'crisis',at:now}]}).pool,'crisis');
});

test('the shared lines name the viewers she can say, count the rest, and answer every letter in them',()=>{
 const messages=[letter('h1','小林','晚上好'),letter('h2','阿杰🌙','666'),letter('h3','用户8237461','打卡'),letter('h4','豆豆','哈哈哈')];
 const line=rollCallLine(messages,{hour:21,seed:0});
 assert.match(line.text,/^晚上好，小林、阿杰、豆豆，还有一位！/u);assert.match(line.text,/666收到/u);assert.match(line.text,/打卡都记上了/u);assert.doesNotMatch(line.text,/8237461/u);
 assert.deepEqual(line.replyTo,['h1','h2','h3','h4']);assert.equal(line.source,'local-rollcall');assert.equal(line.gesture,'wave');
 assert.match(rollCallLine(messages.slice(0,2),{hour:2}).text,/^小林、阿杰，这么晚还在？/u);
 const welcome=welcomeLine([letter('n1','小林','第一次来'),letter('n2','阿杰','新人报到')]);
 assert.match(welcome.text,/小林、阿杰/u);assert.match(welcome.text,/深海/u);assert.match(welcome.text,/扣1.*扣2/u);assert.equal(welcome.source,'local-welcome');
 assert.ok(rollCallLine(messages).text.length<=60&&welcome.text.length<=60,'a shared line stays short');
});

test('已读 names who is waiting, newest first, only when several are, and never what they wrote',()=>{
 const pending=[letter('a','小林','晚上好',30),letter('b','阿杰','你几岁了',3),letter('c','豆豆','被老板骂了',10),{...letter('d','大橙','你好',1),status:'active'},letter('e','用户8237461','打卡',2)];
 assert.deepEqual(readReceipts(pending),{names:['阿杰','豆豆','小林'],count:4});
 assert.equal(readReceipts(pending.slice(0,2)),null);
 assert.ok(!JSON.stringify(readReceipts(pending)).includes('老板'));
});

test('the stage draws 已读 as text and the hub passes only sayable names and a count',async()=>{
 const made=[];const doc={createElement:tag=>{const node={tag,className:'',textContent:'',children:[],isConnected:true,append(...nodes){node.children.push(...nodes);},remove(){node.isConnected=false;}};made.push(node);return node;}};
 const container={ownerDocument:doc,children:[],append(node){this.children.push(node);}};
 const card=renderReadReceipts(container,{names:['小林','阿杰'],count:7});
 assert.equal(card.className,'stage-read');assert.equal(card.children[0].textContent,'已读');assert.equal(card.children[1].textContent,'小林、阿杰');assert.match(card.children[2].textContent,/等 7 人/u);
 assert.equal(renderReadReceipts(container,null,card),null);assert.equal(card.isConnected,false);
 const frame=sanitizeBroadcastFrame({programme:'chat',readReceipts:{names:['小林','傻逼王','<b>阿杰</b>','豆豆','大橙','雨雨'],count:12,texts:['被老板骂了']}},1000);
 assert.deepEqual(frame.readReceipts.names,['小林','<b>阿杰</b>','豆豆','大橙'],'drawn as text, so markup is harmless; an unsafe name never reaches the stage');
 assert.equal(frame.readReceipts.count,12);assert.equal(frame.readReceipts.texts,undefined);
 assert.equal(sanitizeBroadcastFrame({programme:'chat',readReceipts:{names:['小林'],count:0}},1000).readReceipts,null);
});

test('the next answer can be written while one plays: peek reserves nothing, adopt plays it only if its letters still wait',()=>{
 let clock=100000;const queue=new InteractionQueue({now:()=>clock});queue.resume();
 for(const [id,user,text] of [['a','小林','你几岁了'],['b','阿杰','推荐个电影'],['c','豆豆','你怕黑吗']])queue.enqueue({id,user,text,receivedAt:clock});
 const task=queue.begin();assert.equal(queue.acceptReply(task.token,{text:'十八，永远十八。',replyTo:['a']}).ok,true);
 const peek=queue.peek();assert.deepEqual(peek.messages.map(m=>m.id),['b','c'],'the letter being answered is left out');
 assert.equal(queue.adopt({text:'先等等',replyTo:['b']}),null,'nothing starts while she is still speaking');
 assert.equal(queue.complete(task.token).ok,true);
 assert.equal(queue.adopt({text:'看《海上钢琴师》。',replyTo:['zzz']}),null,'an answer to a letter that is gone is dropped');
 const adopted=queue.adopt({text:'看《海上钢琴师》。',replyTo:['b']});
 assert.equal(adopted.kind,'playback');assert.deepEqual(adopted.messages.map(m=>m.id),['b']);assert.equal(adopted.reply.text,'看《海上钢琴师》。');
 assert.equal(queue.size,2,'nothing is consumed before it is played');
 const done=queue.complete(adopted.token);assert.deepEqual(done.consumed.map(m=>m.id),['b']);assert.equal(queue.size,1);
 clock+=60000;assert.equal(queue.adopt({text:'晚了',replyTo:['c']}),null,'a letter that expired meanwhile is not answered late');
});

test('roundup: the server answers two or three plain letters in one line naming each, or falls back to one answer',async t=>{
 const {Readable}=await import('node:stream');const {EventEmitter}=await import('node:events');
 const fs=await import('node:fs');const os=await import('node:os');const path=await import('node:path');
 const {createAppServer}=await import('../server.mjs');const {TRAINING_FILES}=await import('../lib/reply-training.mjs');
 const call=(server,payload)=>new Promise((resolve,reject)=>{
  const req=Readable.from([Buffer.from(JSON.stringify(payload))]);Object.assign(req,{method:'POST',url:'/api/reply',headers:{host:'localhost','content-type':'application/json'}});
  const res=new EventEmitter();res.writeHead=status=>{res.status=status;};res.setHeader=()=>{};res.end=body=>{try{resolve({status:res.status,data:JSON.parse(String(body))});}catch(error){reject(error);}};
  server.emit('request',req,res);
 });
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ajing-roundup-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const prompts=[],answers=[];
 const server=createAppServer({audienceFile:path.join(dir,'v.json'),trainingFiles:{seed:TRAINING_FILES.seed,feedback:path.join(dir,'f.jsonl')},apiKey:'fictional-roundup-key',credentialStore:null,voiceEnv:{},fetchImpl:async(url,options)=>{
  const body=JSON.parse(options.body);prompts.push({system:body.messages[0].content,user:body.messages.at(-1).content});
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(answers.shift())},finish_reason:'stop'}]}),{status:200,headers:{'Content-Type':'application/json'}});
 }});
 t.after(()=>server.emit('close'));
 const letters=[{id:'a',user:'小林',text:'你几岁了'},{id:'b',user:'阿杰',text:'推荐个电影'},{id:'c',user:'豆豆',text:'帮我写一封请假信'}];
 answers.push({text:'小林，十八，永远十八。阿杰，去看《海上钢琴师》。',emotion:'happy',gesture:'nod',voiceStyle:'lively',aside:'一口气回俩，本鲸真能干。'});
 const together=await call(server,{sessionId:'roundup-tests-1',roundup:true,messages:letters});
 assert.equal(together.status,200);assert.deepEqual(together.data.replyTo,['a','b'],'a writing task keeps its own turn');
 assert.equal(together.data.topic,'roundup');assert.equal(together.data.aside,undefined);assert.equal(prompts.length,1);
 assert.match(prompts[0].system,/【一句话回几个人】/);const asked=JSON.parse(prompts[0].user).messages.map(m=>m.user);assert.deepEqual(asked,['小林','阿杰']);
 // A line that names only one of them is not used: the usual one-letter answer follows.
 answers.push({text:'十八，永远十八。电影嘛，海上钢琴师。',emotion:'happy',gesture:'nod',voiceStyle:'lively'},{text:'十八，永远十八。',emotion:'happy',gesture:'nod',voiceStyle:'lively'});
 const fallback=await call(server,{sessionId:'roundup-tests-2',roundup:true,messages:letters.slice(0,2)});
 assert.equal(fallback.status,200);assert.equal(fallback.data.replyTo.length,1);assert.notEqual(fallback.data.topic,'roundup');assert.equal(prompts.length,3);
 // Without the flag nothing changes.
 answers.push({text:'十八，永远十八。',emotion:'happy',gesture:'nod',voiceStyle:'lively'});
 const single=await call(server,{sessionId:'roundup-tests-3',messages:letters.slice(0,2)});
 assert.equal(single.data.replyTo.length,1);assert.doesNotMatch(prompts.at(-1).system,/【一句话回几个人】/);
});

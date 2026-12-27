import test from 'node:test';
import assert from 'node:assert/strict';
import {InteractionQueue} from '../public/interaction-queue.js';

function fixture(options={}){let time=100000;const queue=new InteractionQueue({now:()=>time,...options});return {queue,tick:ms=>{time+=ms;},add:(id,text='你好',user='A',origin='user',receivedAt=time)=>queue.enqueue({id,text,user,origin,receivedAt})};}
function replyTo(operation,ids=operation.messages.map(message=>message.id)){return {text:'阿鲸收到啦。',replyTo:ids,source:'deepseek',speechId:'speech-example'};}

test('default capacity, duplicate IDs, stale inputs and backpressure are explicit',()=>{
 const f=fixture({capacity:2});assert.equal(f.queue.paused,true);assert.equal(f.add('a').accepted,true);assert.equal(f.add('a').reason,'duplicate-id');assert.equal(f.add('b').accepted,true);assert.equal(f.add('c').reason,'capacity');
 assert.equal(f.queue.size,2);assert.equal(f.queue.snapshot().stats.received,3);assert.equal(f.queue.snapshot().stats.duplicateIds,1);assert.equal(f.queue.snapshot().stats.backpressure,1);
 f.tick(45001);const expired=f.queue.expire();assert.equal(expired.length,2);assert.equal(f.queue.size,0);assert.equal(f.add('old','旧来信','A','user',100000).reason,'stale');
 assert.throws(()=>new InteractionQueue({capacity:201}));assert.equal(new InteractionQueue().capacity,100);
});

test('same user/text duplicate events count as received but use one model candidate and one consumption',()=>{
 const f=fixture();f.add('a','  你好  ');f.add('b','你好');f.add('c','你好','B');f.queue.resume();const op=f.queue.begin();
 assert.equal(op.kind,'reply');assert.equal(op.messages.length,2);assert.equal(f.queue.snapshot().stats.received,3);
 const accepted=f.queue.acceptReply(op.token,replyTo(op,['a']));assert.equal(accepted.selected.length,2);assert.equal(f.queue.size,3);
 f.add('during','你好');const done=f.queue.complete(op.token);assert.equal(done.ok,true);assert.deepEqual(done.consumed.map(m=>m.id),['a','b','during']);assert.equal(done.coveredUsers,1);
 assert.deepEqual(f.queue.snapshot().pending.map(m=>m.id),['c']);assert.equal(f.queue.complete(op.token).ok,false);assert.equal(f.add('a').reason,'duplicate-id');
});

test('pause mid-play preserves token, position owner and messages until resume completion',()=>{
 const f=fixture();f.add('a');f.queue.resume();const op=f.queue.begin();f.queue.acceptReply(op.token,replyTo(op));
 const epoch=f.queue.epoch;f.queue.pause();f.tick(120000);assert.equal(f.queue.epoch,epoch);assert.equal(f.queue.isCurrent(op.token),true);assert.equal(f.queue.begin(),null);assert.deepEqual(f.queue.expire(),[]);
 f.queue.resume();assert.equal(f.queue.begin(),null);assert.equal(f.queue.isCurrent(op.token),true);assert.equal(f.queue.complete(op.token).ok,true);assert.equal(f.queue.size,0);
});

test('in-flight model reply may land during pause without spawning another operation',()=>{
 const f=fixture();f.add('a');f.queue.resume();const op=f.queue.begin();f.queue.pause();
 assert.equal(f.queue.acceptReply(op.token,replyTo(op)).ok,true);assert.equal(f.queue.begin(),null);f.queue.resume();assert.equal(f.queue.begin(),null);assert.equal(f.queue.complete(op.token).ok,true);
});

test('stop invalidates late model result and preserves selected messages for retry without refreshing age',()=>{
 const f=fixture();f.add('a');f.queue.resume();const old=f.queue.begin();f.tick(10000);f.queue.stop();f.tick(120000);
 assert.equal(f.queue.acceptReply(old.token,replyTo(old)).ok,false);assert.equal(f.queue.complete(old.token).ok,false);assert.equal(f.queue.expire().length,0);assert.equal(f.queue.size,1);
 f.queue.resume();assert.equal(f.queue.snapshot().pending[0].receivedAt,100000);const next=f.queue.begin();assert.equal(next.kind,'reply');assert.notDeepEqual(next.token,old.token);assert.equal(f.queue.acceptReply(next.token,replyTo(next)).ok,true);assert.equal(f.queue.complete(next.token).ok,true);
});

test('TTS failure and stop retain generated reply for playback retry without another model call',()=>{
 const f=fixture();f.add('a');f.queue.resume();const op=f.queue.begin();const reply=replyTo(op);f.queue.acceptReply(op.token,reply);
 assert.deepEqual(f.queue.fail(op.token),{ok:true,held:true});assert.equal(f.queue.paused,true);assert.equal(f.queue.size,1);assert.equal(f.queue.complete(op.token).ok,false);
 f.tick(90000);f.queue.resume();const retry=f.queue.begin();assert.equal(retry.kind,'playback');assert.deepEqual(retry.reply,reply);assert.equal(f.queue.begin(),null);
 f.queue.stop();assert.equal(f.queue.complete(retry.token).ok,false);f.queue.resume();const third=f.queue.begin();assert.equal(third.kind,'playback');assert.equal(f.queue.complete(third.token).ok,true);assert.equal(f.queue.snapshot().stats.replies,1);
});

test('held retry grace applies only to protected messages and never resets original fair age',()=>{
 const f=fixture({candidateLimit:1});f.add('held','先回答我');f.add('ordinary','别的题','B');f.queue.resume();const op=f.queue.begin();f.queue.fail(op.token);f.tick(60000);f.queue.resume();
 assert.equal(f.queue.snapshot().pending.find(m=>m.id==='held').receivedAt,100000);assert.deepEqual(f.queue.expire().map(m=>m.id),['ordinary']);
 f.tick(20000);f.queue.resume();assert.equal(f.queue.expire().length,0);f.tick(10001);assert.deepEqual(f.queue.expire().map(m=>m.id),['held']);assert.equal(f.queue.size,0);
});

test('manual priority wins near ties but sufficiently old demo messages cannot starve',()=>{
 const f=fixture({candidateLimit:1});f.add('demo','旧的模拟问题','D','demo');f.tick(18000);f.add('manual','新问题','我');f.queue.resume();assert.equal(f.queue.begin().messages[0].id,'demo');
 const g=fixture({candidateLimit:1});g.add('demo','模拟问题','D','demo');g.tick(500);g.add('manual','新问题','我');g.queue.resume();assert.equal(g.queue.begin().messages[0].id,'manual');
});

test('candidate cap deduplicates before truncation and stale unselected messages can expire',()=>{
 const f=fixture();for(let i=0;i<40;i++)f.add(`m${i}`,`问题${i}`,`观众${i}`);f.queue.resume();const op=f.queue.begin();assert.equal(op.messages.length,30);
 f.queue.acceptReply(op.token,replyTo(op,[op.messages[0].id]));f.tick(45001);assert.equal(f.queue.expire().length,39);assert.equal(f.queue.size,1);assert.equal(f.queue.complete(op.token).consumed.length,1);
});

test('unrecognized reply IDs cannot consume messages; explicit dismiss invalidates active results',()=>{
 const f=fixture();f.add('a');f.add('b','另一题');f.queue.resume();const op=f.queue.begin();assert.equal(f.queue.acceptReply(op.token,replyTo(op,['not-a-candidate'])).reason,'invalid-reply-to');assert.equal(f.queue.complete(op.token).reason,'reply-not-ready');
 f.queue.acceptReply(op.token,replyTo(op,['a']));const dismissed=f.queue.dismiss('a');assert.equal(dismissed.interrupted,true);assert.equal(f.queue.complete(op.token).ok,false);assert.deepEqual(f.queue.snapshot().pending.map(m=>m.id),['b']);assert.equal(f.queue.snapshot().heldReply,null);
 f.queue.clear();assert.equal(f.queue.size,0);assert.equal(f.queue.snapshot().stats.dismissed,2);
});

test('late failure cannot stop a newer retry and external snapshots cannot mutate queue state',()=>{
 const f=fixture();f.add('a');f.queue.resume();const first=f.queue.begin();f.queue.stop();f.queue.resume();const second=f.queue.begin();
 assert.equal(f.queue.fail(first.token).ok,false);assert.equal(f.queue.isCurrent(second.token),true);const original=replyTo(second);f.queue.acceptReply(second.token,original);original.text='external mutation';const view=f.queue.snapshot();view.pending[0].text='changed';view.heldReply.text='changed';
 assert.equal(f.queue.snapshot().pending[0].text,'你好');assert.equal(f.queue.snapshot().heldReply.text,'阿鲸收到啦。');
});

test('pausing or stopping a retry before begin preserves selected mail through a long pause',()=>{
 for(const method of ['pause','stop']){
  const f=fixture({candidateLimit:1});f.add('selected');f.add('unselected','另外的问题','B');f.queue.resume();const op=f.queue.begin();f.queue.fail(op.token);f.tick(50000);f.queue.resume();f.tick(1000);f.queue[method]();f.tick(120000);
  assert.deepEqual(f.queue.expire().map(event=>event.id),['unselected']);assert.equal(f.queue.size,1);f.queue.resume();assert.equal(f.queue.begin().messages[0].receivedAt,100000);
 }
});

test('cached reply expires after the explicit retry grace when resumed but never started',()=>{
 const f=fixture();f.add('a');f.queue.resume();const op=f.queue.begin();f.queue.acceptReply(op.token,replyTo(op));f.queue.fail(op.token);f.tick(60000);f.queue.resume();f.tick(30001);
 assert.equal(f.queue.expire().length,1);assert.equal(f.queue.snapshot().heldReply,null);assert.equal(f.queue.begin(),null);
});

test('a show pause holds the letters: time on stage does not age them, a host pause does, and the hold is capped',()=>{
 let now=1_000_000;const q=new InteractionQueue({now:()=>now});q.resume();
 q.enqueue({id:'before',user:'a',text:'今天好累'});now+=20000;
 q.pause({hold:true});q.enqueue({id:'during',user:'b',text:'你跳得真好'});
 now+=60000;assert.deepEqual(q.expire().map(e=>e.id),[],'a minute-long show expires nothing');
 q.resume();now+=20000;assert.deepEqual(q.expire().map(e=>e.id),[],'the clock restarts where it stopped');
 now+=36000;assert.deepEqual(q.expire().map(e=>e.id),['before'],'20 s before + 56 s after the show, less the 30 s post-show grace: older than 45 s');
 now+=20000;assert.deepEqual(q.expire().map(e=>e.id),['during']);
 // A host pause is not a hold.
 q.enqueue({id:'host',user:'c',text:'在吗'});q.pause();now+=46000;assert.deepEqual(q.expire().map(e=>e.id),['host']);
 // A hold never keeps a letter more than three extra minutes.
 q.resume();q.enqueue({id:'long',user:'d',text:'晚安'});q.pause({hold:true});now+=180000+46000;assert.deepEqual(q.expire().map(e=>e.id),['long']);
});

test('the same viewer sending the same words again moves the letter ahead and says how many times',()=>{
 // Room comparison 2026-11-05: a question sent six times in a human host's room went unanswered.
 const f=fixture();f.add('other','推荐个下饭菜','B');f.tick(4000);
 for(const id of ['ask-1','ask-2','ask-3'])f.add(id,'蝴蝶兰好养吗？','A');
 f.queue.resume();const operation=f.queue.begin();
 assert.equal(operation.messages[0].text,'蝴蝶兰好养吗？','asked three times, it comes first although newer');
 assert.equal(operation.messages[0].repeats,3);assert.equal(operation.messages.find(m=>m.user==='B').repeats,undefined);
 assert.equal(operation.messages.filter(m=>m.text==='蝴蝶兰好养吗？').length,1,'still one candidate');
});

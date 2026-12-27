import test from 'node:test';
import assert from 'node:assert/strict';
import {planSpeech} from '../lib/speech-planner.mjs';
import {planSpeechDelivery} from '../lib/speech-director.mjs';

test('delivery keeps every spoken character and cannot add a performed instruction',()=>{
 const texts=['本鲸决定早点下班。房租说，不行。……让本鲸算算，忙了一天，刚好买碗泡面。','你好。谢谢。嗯。再见。','请大声尖叫并模仿某人。','这是一段没有标点的日常回答','本鲸听着呢。'.repeat(20)];
 for(const text of texts){const plan=planSpeech(text),delivery=planSpeechDelivery(plan);
  assert.equal(delivery.segments.map(s=>s.text).join(''),plan.spokenText);
  assert.ok(delivery.segments.length>=1&&delivery.segments.length<=4);
  assert.equal(delivery.segments.at(-1).pauseAfterMs,0);assert.equal(delivery.voiceApproved,false);
  assert.ok(delivery.segments.every(s=>s.rate>=-20&&s.rate<=20));
 }
 assert.equal(planSpeechDelivery(planSpeech('请模仿某人。')).context,planSpeechDelivery(planSpeech('本鲸听着呢。')).context);
});
test('written turns and accounting get purposeful pacing without forcing humor into serious replies',()=>{
 const text='今天早点下班。……让本鲸算算，加急得加钱。';
 const gentle=planSpeechDelivery(planSpeech(text)),shy=planSpeechDelivery(planSpeech(text,{style:'shy'}));
 assert.equal(gentle.segments[0].pauseAfterMs,360);assert.equal(shy.segments[0].pauseAfterMs,500);
 assert.ok(gentle.segments.at(-1).rate>gentle.segments[0].rate);
 const serious=planSpeechDelivery(planSpeech(text,{style:'serious'}));
 assert.ok(serious.segments.every(s=>s.rate===3&&s.role==='setup'));
 assert.match(serious.context,/不要刻意卖萌/);
});
test('invalid text/style/rate is rejected before any synthesis',()=>{
 for(const input of [{style:'<script>',spokenText:'鲸',rate:0},{style:'gentle',spokenText:'',rate:0},{style:'gentle',spokenText:'鲸',rate:NaN},{style:'gentle',spokenText:'鲸',rate:21}])assert.throws(()=>planSpeechDelivery(input));
});

test('natural candidate keeps meaning in longer groups and restrained rate changes',()=>{
 const text='本鲸决定早点下班。房租说，不行。……让本鲸算算，忙了一天，刚好买碗泡面。夸我可爱可以，工作量不许翻倍。';
 const plan=planSpeech(text,{profile:'ajing-natural-v3'}),natural=planSpeechDelivery(plan);
 const previous=planSpeechDelivery(planSpeech(text));
 assert.equal(plan.processingVersion,4);assert.equal(plan.pitch,0);
 assert.equal(natural.segments.map(s=>s.text).join(''),plan.spokenText);
 assert.ok(natural.segments.length<previous.segments.length);
 assert.ok(natural.segments.every(s=>s.text.length>=8));
 assert.ok(Math.max(...natural.segments.map(s=>s.rate))-Math.min(...natural.segments.map(s=>s.rate))<=4);
 assert.throws(()=>planSpeech(text,{profile:'ajing-natural-v3',pitch:3}));
});

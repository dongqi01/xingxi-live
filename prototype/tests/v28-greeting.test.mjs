import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {EventEmitter} from 'node:events';
import {nameInfo,speakableName,isUnsafeName,FALLBACK_NAME,NEWCOMER_NAME} from '../public/speakable-name.js';
import {createGreetingWriter,acceptGreeting} from '../lib/greeting.mjs';
import {createAudienceGreeter} from '../public/audience-greeter.js';
import {giftReaction,giftSenderName} from '../public/gift-reactions.js';
import {songLine} from '../public/singing-lines.js';
import {chatTurnContract,promptName,guardDefaultNames,speakableName as hintName} from '../lib/reply-style.mjs';
import {TRAINING_FILES} from '../lib/reply-training.mjs';
import {createAppServer} from '../server.mjs';

function call(server,url,payload){
  return new Promise((resolve,reject)=>{
    const req=Readable.from([Buffer.from(JSON.stringify(payload))]);Object.assign(req,{method:'POST',url,headers:{host:'localhost','content-type':'application/json'}});
    const res=new EventEmitter();res.writeHead=status=>{res.status=status;};res.setHeader=()=>{};res.end=body=>{try{resolve({status:res.status,data:JSON.parse(String(body))});}catch(error){reject(error);}};
    server.emit('request',req,res);
  });
}
const modelAnswer=value=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(value)},finish_reason:'stop'}]}),{status:200,headers:{'Content-Type':'application/json'}});

test('a nickname is said the way people say it: no default digits, no emoji, nothing rude, long names cut naturally',()=>{
  for(const name of ['用户8237461','user_8237461','User8237461','8237461','dy8237461','匿名观众','用户a8b7c6d'])assert.equal(nameInfo(name).kind,'default',name);
  for(const name of ['🐟🐟','~~~','·_·'])assert.equal(nameInfo(name).kind,'symbols',name);
  for(const name of ['傻逼一号','SB王','加微信领福利','qq123456','加v看福利'])assert.equal(nameInfo(name).kind,'unsafe',name);
  for(const [name,say] of [['江南第一剑客','江南第一剑客'],['猫猫不吃鱼','猫猫不吃鱼'],['  🐳小林~~  ','小林'],['小林8237461','小林'],['2023江南剑客','江南剑客'],['阿鲸的头号粉丝','阿鲸的头号粉丝'],
    ['一个很长很长很长的名字','一个很长'],['海盐·不加糖的柠檬水','海盐'],['Lucky Star','Lucky Star'],['Tom 2024','Tom'],['Sbastian','Sbastian'],['qq糖','qq糖']])assert.deepEqual(nameInfo(name),{say,kind:'name'},name);
  assert.equal(speakableName('用户8237461'),FALLBACK_NAME);assert.equal(speakableName('🐟',{fallback:NEWCOMER_NAME}),NEWCOMER_NAME);assert.equal(speakableName(null),FALLBACK_NAME);
  assert.equal(isUnsafeName('你个傻 逼'),true);assert.equal(isUnsafeName('江南第一剑客驾到'),false);
});

test('gift thanks, song lines and the prompt use the same spoken name',()=>{
  const reaction=giftReaction({user:{nickname:'用户8237461'},gift:{name:'小心心',count:1,diamondCount:1}});
  assert.match(reaction.text,/这位海友/);assert.doesNotMatch(reaction.text,/8237461|用户/);
  assert.equal(giftSenderName('🐳小林~~'),'小林');assert.equal(giftSenderName('用户8237461'),FALLBACK_NAME);
  assert.match(songLine('start',{t:'稻香',who:'用户8237461'},0).text,/^海友点的《稻香》/);assert.match(songLine('start',{t:'稻香',who:'小林'},0).text,/小林点的《稻香》/);
  assert.equal(hintName('用户8237461'),'','a hint never names a default nickname');assert.equal(promptName('用户8237461'),FALLBACK_NAME);assert.equal(promptName('小林'),'小林');
  assert.equal(guardDefaultNames('用户8237461你好呀，user_77821早'),'这位海友你好呀，这位海友早');assert.equal(guardDefaultNames('用户体验很重要'),'用户体验很重要');
});

test('a model welcome is used only when it is short, names the viewer and asks for nothing',()=>{
  assert.equal(acceptGreeting({text:'「江南第一剑客驾到，信箱得靠你镇场子了。」'},'江南第一剑客'),'江南第一剑客驾到，信箱得靠你镇场子了。');
  for(const text of ['欢迎欢迎，随便坐。','江南第一剑客，点个关注再走呗。','江南第一剑客来了🐳','江南第一剑客驾到，本鲸今天的信箱终于有高手坐镇了，大家快来围观吧。','江南第一剑客，傻逼'])assert.equal(acceptGreeting({text},'江南第一剑客'),null,text);
  assert.equal(acceptGreeting(null,'小林'),null);
});

test('the welcome writer asks once per name, shares a pending answer, falls back on timeouts and never sends a default or rude name',async()=>{
  let calls=0,now=0;const seen=[];
  const writer=createGreetingWriter({now:()=>now,timeoutMs:50,request:async messages=>{calls++;const {nickname}=JSON.parse(messages[1].content);seen.push(nickname);
    if(nickname==='慢吞吞')return new Promise(resolve=>setTimeout(()=>resolve({text:'慢吞吞来啦，坐稳了。'}),200));
    if(nickname==='乱说的')return {text:'欢迎欢迎。'};
    return {text:`${nickname}来啦，信箱给你开着。`};}});
  const [a,b]=await Promise.all([writer.greet({nickname:'江南第一剑客'}),writer.greet({nickname:'江南第一剑客'})]);
  assert.deepEqual(a,{text:'江南第一剑客来啦，信箱给你开着。',source:'model'});assert.equal(b.text,a.text);assert.equal(calls,1,'one request for two simultaneous entries');
  assert.deepEqual(await writer.greet({nickname:'江南第一剑客'}),{text:a.text,source:'cache'});
  assert.equal((await writer.greet({nickname:'慢吞吞'})).reason,'timeout');
  assert.equal((await writer.greet({nickname:'慢吞吞'})).reason,'recent-failure','a failed name is not retried at once');
  now=61000;assert.equal((await writer.greet({nickname:'乱说的'})).reason,'rejected');
  for(const nickname of ['用户8237461','🐟🐟','傻逼一号',''])assert.equal((await writer.greet({nickname})).text,null,nickname);
  assert.deepEqual(seen,['江南第一剑客','慢吞吞','乱说的'],'default, emoji-only and rude names never reach the model');
  assert.equal((await createGreetingWriter().greet({nickname:'小林'})).reason,'not-configured');
});

test('POST /api/greet: a model line for a real name, nothing for a default name, 400 for bad input',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ajing-greet-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const prompts=[];
  const server=createAppServer({audienceFile:path.join(dir,'v.json'),trainingFiles:{seed:TRAINING_FILES.seed,feedback:path.join(dir,'f.jsonl')},apiKey:'fictional-greet-test-key',credentialStore:null,voiceEnv:{},fetchImpl:async(url,options)=>{
    const body=JSON.parse(options.body);prompts.push(body);return modelAnswer({text:'猫猫不吃鱼？那本鲸就放心了。'});
  }});
  t.after(()=>server.emit('close'));
  const first=await call(server,'/api/greet',{nickname:'猫猫不吃鱼'});
  assert.equal(first.status,200);assert.deepEqual(first.data,{text:'猫猫不吃鱼？那本鲸就放心了。',source:'model'});
  assert.match(prompts[0].messages[0].content,/不超过20个字/);assert.equal(JSON.parse(prompts[0].messages[1].content).nickname,'猫猫不吃鱼');
  assert.equal((await call(server,'/api/greet',{nickname:'猫猫不吃鱼'})).data.source,'cache');
  assert.deepEqual((await call(server,'/api/greet',{nickname:'用户8237461'})).data,{text:null,source:'none',reason:'default'});
  assert.equal(prompts.length,1);
  assert.equal((await call(server,'/api/greet',{nickname:42})).status,400);
});

test('the reply prompt never shows a default nickname and a read-out one is rewritten',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ajing-names-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const prompts=[];
  const server=createAppServer({audienceFile:path.join(dir,'v.json'),trainingFiles:{seed:TRAINING_FILES.seed,feedback:path.join(dir,'f.jsonl')},apiKey:'fictional-names-test-key',credentialStore:null,voiceEnv:{},fetchImpl:async(url,options)=>{
    prompts.push(JSON.parse(options.body).messages);return modelAnswer({text:'用户8237461早啊，今天也来摸鱼？',emotion:'happy',gesture:'wave',voiceStyle:'lively'});
  }});
  t.after(()=>server.emit('close'));
  // 7+ digits were already 海友 in engine.mjs; a shorter default reaches promptName.
  const reply=await call(server,'/api/reply',{sessionId:'names-tests-1',messages:[{id:'d',user:'用户823746',text:'早上好啊阿鲸'}]});
  assert.equal(reply.status,200);assert.equal(reply.data.text,'这位海友早啊，今天也来摸鱼？');
  const task=JSON.parse(prompts[0].at(-1).content);assert.equal(task.messages[0].user,FALLBACK_NAME);
  assert.match(prompts[0][0].content,/【称呼】昵称是平台默认名/);assert.doesNotMatch(JSON.stringify(prompts[0]),/823746/);
});

test('一人一事: the 各说各的 rule appears when a recent line and this message both carry personal details',()=>{
  const recent=['小林生日快乐！二十岁这天想吃啥吃啥。'];
  assert.match(chatTurnContract([{user:'豆豆',text:'没人记得我生日'}],{recent}),/【各说各的】/);
  assert.doesNotMatch(chatTurnContract([{user:'豆豆',text:'阿鲸今天吃了什么'}],{recent}),/【各说各的】/,'a message without personal details');
  assert.doesNotMatch(chatTurnContract([{user:'豆豆',text:'没人记得我生日'}],{recent:['今天信箱好多信。']}),/【各说各的】/,'no personal detail said lately');
  assert.doesNotMatch(chatTurnContract([{user:'小林',text:'你好'}]),/【称呼】/);assert.match(chatTurnContract([{user:'🐟🐟',text:'你好'}]),/【称呼】/);
});

test('the greeter says default and emoji names as 新来的海友 and offers one real-named newcomer for a nickname welcome',()=>{
  let now=0;const g=createAudienceGreeter({now:()=>now,hour:()=>20});
  g.push({type:'enter',user:{id:'a',nickname:'江南第一剑客'}});
  let greeting=g.next();assert.equal(greeting.nickname,'江南第一剑客');assert.match(greeting.text,/江南第一剑客/);
  now=30000;g.push({type:'enter',user:{id:'b',nickname:'用户8237461'}});greeting=g.next();
  assert.equal(greeting.nickname,undefined,'a default name gets the template');assert.match(greeting.text,/新来的海友/);assert.doesNotMatch(greeting.text,/8237461/);
  now=60000;for(const [id,nickname] of [['c','小林'],['d','用户1234567'],['e','🐟🐟']])g.push({type:'enter',user:{id,nickname}});
  greeting=g.next();assert.equal(greeting.nickname,undefined,'several newcomers share the template');assert.match(greeting.text,/小林，还有新来的海友们/);
  g.push({type:'follow',user:{id:'f',nickname:'user_99887766'}});greeting=g.next();assert.match(greeting.text,/这位海友/);
});

test('an emoji-only newcomer is still welcomed, keyed by the opaque viewerKey the page receives',()=>{
  const g=createAudienceGreeter({now:()=>0,hour:()=>9});
  assert.equal(g.push({type:'enter',viewerKey:'dy:fish',user:{nickname:'🐟🐟'}}),true);assert.equal(g.push({type:'enter',viewerKey:'dy:fish',user:{nickname:'🐟🐟'}}),false,'once per viewer');
  const greeting=g.next();assert.match(greeting.text,/新来的海友/);assert.equal(greeting.nickname,undefined);
  assert.equal(g.push({type:'enter',user:{nickname:'🐟'}}),false,'no key and no name: nothing to welcome');
});

test('2026-11-24: the welcome cache is kept per time of day, so a noon greeting is not reused at night',async()=>{
  let calls=0;const writer=createGreetingWriter({timeoutMs:50,request:async messages=>{calls++;const {nickname,period}=JSON.parse(messages[1].content);return {text:`${nickname}${period}好，信箱给你开着。`};}});
  const noon=await writer.greet({nickname:'江南第一剑客',hour:12});
  assert.equal((await writer.greet({nickname:'江南第一剑客',hour:13})).source,'cache','same part of the day: cached');
  const night=await writer.greet({nickname:'江南第一剑客',hour:22});
  assert.equal(night.source,'model');assert.notEqual(night.text,noon.text);assert.equal(calls,2);
  await writer.greet({nickname:'江南第一剑客',hour:20,kind:'follow'});await writer.greet({nickname:'江南第一剑客',hour:12,kind:'follow'});
  assert.equal(calls,4,'thank-you-for-following lines are kept per time of day too');
});

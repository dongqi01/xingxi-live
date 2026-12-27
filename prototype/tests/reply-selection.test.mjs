import test from 'node:test';
import assert from 'node:assert/strict';
import {selectReplyCandidates,partitionReplyCandidates,replyViewerQuote} from '../public/reply-selection.js';
import {buildReplyGroups} from '../lib/reply-planning.mjs';

const question=(id,text,viewerKey='viewer-'+id)=>({id,user:'同一个昵称',viewerKey,text});

test('emotion similarity does not consume distinct questions; fair first-candidate order and objects are retained',()=>{
  const candidates=[question('older','第一次面试有点焦虑，开场白怎么说？'),question('other','考试很焦虑，给我一句英文自我介绍。'),question('third','写Python很焦虑，list与tuple什么区别？')];
  const frozen=Object.freeze(candidates.map(Object.freeze)),result=selectReplyCandidates(frozen);
  assert.deepEqual(result.messages,[candidates[0]]);assert.equal(result.messages[0],candidates[0]);assert.deepEqual(result.remaining,candidates.slice(1));assert.equal(result.kind,'private-task');
  assert.equal(buildReplyGroups(candidates).length,3);
});

test('only context-free greetings or the same literal arithmetic coalesce across viewers',()=>{
  for(const texts of [['你好','你好！'],['12乘以7等于多少','12*7=?']]){
    const candidates=texts.map((text,i)=>question(String(i),text));
    assert.equal(selectReplyCandidates(candidates).messages.length,2);assert.equal(buildReplyGroups(candidates).length,1);
  }
  for(const texts of [['继续','继续'],['好','好'],['你好，我刚被批评了，怎么回应？','你好，我该怎么向朋友道歉？'],['12*7','12*8'],['谢谢，请继续刚才的话题','谢谢，请继续刚才的话题']]){
    assert.equal(selectReplyCandidates(texts.map((text,i)=>question(String(i),text))).messages.length,1,texts.join(' / '));
  }
});

test('same viewer with different tasks is not merged; shared nickname does not erase opaque viewer identity',()=>{
  const messages=[question('a','代写：给海风项目写标题','viewer-a'),question('b','代写：给贝壳项目写标题','viewer-a'),question('c','代写：给海风项目写标题','viewer-b')];
  assert.equal(partitionReplyCandidates(messages).length,3);assert.equal(buildReplyGroups(messages).length,3);
  const repeat=question('copy',messages[0].text,'viewer-a');assert.deepEqual(selectReplyCandidates([messages[0],repeat,messages[1]]).messages,[messages[0],repeat]);
});

test('commissions differing after character 200 survive server normalization and remain separate',()=>{
  const prefix='代写：'+('项目已经完成首页和搜索的改版。'.repeat(18));
  const a=question('a',prefix+'最后只交付标题甲。','viewer-a'),b=question('b',prefix+'最后只交付标题乙。','viewer-a');
  assert.ok(prefix.length>200);const groups=buildReplyGroups([a,b]);assert.equal(groups.length,2);
  assert.ok(groups[0].messages[0].text.endsWith('标题甲。'));assert.ok(groups[1].messages[0].text.endsWith('标题乙。'));
  assert.equal(selectReplyCandidates([a,b]).messages.length,1);
});

test('empty inputs do not invent a selected audience or modify caller data',()=>{
  assert.deepEqual(selectReplyCandidates([]),{messages:[],remaining:[],kind:null});assert.throws(()=>selectReplyCandidates(null),TypeError);
});

test('replyViewerQuote strips Douyin bracketed emotes cleanly while preserving code/math brackets',()=>{
  assert.equal(replyViewerQuote([{user:'lucky',text:'大肥鱼你好可爱[舔屏][色]'}],'deepseek'),'「你好可爱」');
  assert.equal(replyViewerQuote([{user:'lucky',text:'[舔屏][色][666]'}],'deepseek'),'');
  assert.equal(replyViewerQuote([{user:'lucky',text:'a[0] + b[1] 等于多少'}],'deepseek'),'「a[0] + b[1] 等于多少」');
});

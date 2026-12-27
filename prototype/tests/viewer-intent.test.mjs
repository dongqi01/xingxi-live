import test from 'node:test';
import assert from 'node:assert/strict';
import {commandForm, commandText} from '../public/viewer-intent.js';
import {blindBoxRequest} from '../public/blind-box.js';
import {albumAsk} from '../public/pfp-box.js';
import {resolveStageClipCommand} from '../public/stage-clips.js';

const recognises = t => Boolean(blindBoxRequest(t) || albumAsk(t) || resolveStageClipCommand(t)?.any);

test('2026-11-24 夜场: a command with her name at the end, in traditional characters or wrapped in politeness is still the command', () => {
  for (const [said, command] of [['来个才艺阿鲸', '来个才艺'], ['阿鲸能不能来个才艺呀', '来个才艺'], ['求求你来段才艺嘛', '来段才艺'], ['開盲盒', '开盲盒'], ['來個才藝', '来个才艺'], ['我是什么鱼阿鲸', '我是什么鱼']])
    assert.equal(commandText(said, recognises), command, said);
});

test('what is not a command goes to her unchanged (the per-character table would turn 怎么 into 怎幺)', () => {
  for (const said of ['你今天怎么样', '怎么开盲盒', '才艺好看', '我不想看才艺', '晚安阿鲸', '這個直播間好可愛'])
    assert.equal(commandText(said, recognises), said, said);
  assert.equal(commandForm('你今天怎么样'), '今天怎么样', 'the command form keeps 么');
});

test('「我开出过什么盲盒」 and the like ask for her own album', () => {
  for (const said of ['我开出过什么盲盒', '我抽到过哪些', '我都开了几款', '我有几款盲盒', '我一共集了多少款鱼', '我的图鉴'])
    assert.equal(albumAsk(said), true, said);
  for (const said of ['我开盲盒', '我想开盲盒', '盲盒有几款']) assert.equal(albumAsk(said), false, said);
});

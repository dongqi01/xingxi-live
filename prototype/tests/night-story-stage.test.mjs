import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseStoryWho, createNightStoryStage, renderNightStory, mountNightLight} from '../public/night-story-stage.js';

test('the caption heading of a night story is read; anything else is not', () => {
  assert.deepEqual(parseStoryWho('阿鲸 · 深夜故事会 ·《锦心藏针 · 第一集 旧披风》5/6'), {title: '锦心藏针 · 第一集 旧披风', part: 5, parts: 6});
  assert.deepEqual(parseStoryWho('阿鲸 · 深夜故事会 ·《精卫填海》'), {title: '精卫填海', part: null, parts: null});
  for (const who of ['回复 紫檀七七', '阿鲸 · 本场余额', '', null, '阿鲸 · 深夜故事会 ·《x》7/6']) assert.equal(parseStoryWho(who), null);
});

test('the panel holds through the gaps and a reply, turns to 「讲完啦」 on the question, and goes away in the break', () => {
  let t = 0;const stage = createNightStoryStage({now: () => t, holdMs: 90000});
  assert.equal(stage.update({programme: 'chat', who: '阿鲸 · 本场余额'}), null);
  assert.equal(stage.update({programme: 'chat', who: '阿鲸 · 深夜故事会 ·《精卫填海》2/6'}).part, 2);
  t += 40000;assert.equal(stage.update({programme: 'chat', who: '回复 小满'}).title, '精卫填海', 'a reply in the middle keeps the story on screen');
  const done = stage.update({programme: 'chat', who: '阿鲸 · 深夜故事会 ·《精卫填海》'});assert.equal(done.done, true);assert.equal(done.parts, 6);
  t += 60000;assert.equal(stage.update({programme: 'music', who: '阿鲸 · 深夜故事会 ·《精卫填海》'}), null, 'a song is not a story');
  t += 31000;assert.equal(stage.update({programme: 'chat', who: '阿鲸 · 本场余额'}), null, 'the break between stories');
});

// A tiny DOM: enough for the panel (createElement, append, querySelector by class, dataset, style).
class Node {
  constructor(tag, doc) { this.tagName = tag;this.ownerDocument = doc;this.children = [];this.dataset = {};this.className = '';this.textContent = '';this.attributes = {};this.parent = null;this.style = {setProperty: (k, v) => { this.style[k] = v; }}; }
  append(...nodes) { for (const n of nodes) { n.parent = this;this.children.push(n); } }
  replaceChildren(...nodes) { this.children = [];this.append(...nodes); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this);this.parent = null; }
  get isConnected() { return Boolean(this.parent); }
  setAttribute(k, v) { this.attributes[k] = v; }
  all() { return this.children.flatMap(c => [c, ...c.all()]); }
  querySelector(sel) { const cls = sel.replace(/^:scope > /, '').replace(/^\./, '');return this.all().find(n => n.className.split(' ').includes(cls)) || null; }
}
const fakeRoot = () => { const doc = {createElement: tag => new Node(tag, doc)};return new Node('section', doc); };

test('the story panel shows the title, the part and progress dots, and is removed when the story ends', () => {
  const root = fakeRoot();
  let card = renderNightStory(root, {title: '外卖备注', part: 3, parts: 6, done: false});
  assert.equal(root.dataset.nightStory, 'on');assert.equal(card.querySelector('.ns-title').textContent, '《外卖备注》');
  assert.match(card.querySelector('.ns-part').textContent, /第 3 \/ 6 段/);assert.equal(card.querySelector('.ns-dots').children.filter(d => d.className === 'on').length, 3);
  card = renderNightStory(root, {title: '外卖备注', part: null, parts: 6, done: true}, card);assert.match(card.querySelector('.ns-part').textContent, /扣1 扣2/);
  assert.equal(renderNightStory(root, null, card), null);assert.equal(root.dataset.nightStory, 'off');assert.equal(card.isConnected, false);
  assert.equal(renderNightStory(root, {title: 'x', part: 1, parts: 2}, null, {visible: false}), null, 'not on the old look');
  const light = mountNightLight(root);assert.equal(mountNightLight(root), light, 'mounted once');assert.equal(light.children.filter(n => n.className === 'ns-firefly').length, 7);
});

test('the viewer page wires the night story in and the wallet makes room for it', () => {
  const js = fs.readFileSync(new URL('../public/broadcast.js', import.meta.url), 'utf8');
  const html = fs.readFileSync(new URL('../public/broadcast.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/night-story.css', import.meta.url), 'utf8');
  // 2026-11-24 00:41 播主：「这画面不行，还是调回去」——夜色灯光和故事名面板在观众页停用，模块和样式留着。
  assert.doesNotMatch(js, /renderNightStory\(broadcastRoot,nightStoryStage\.update\(latest\)/, 'the night look is off on the viewer page');assert.match(html, /night-story\.css/);
  assert.match(css, /\[data-night-story=on\][^{]*\.stage-wallet\{display:none!important\}/);
  assert.match(css, /\.night-story-card\{display:block;position:absolute;top:5\.5%;left:12%;right:12%/, 'the same top band as the wallet, inside the 12% side margins');
});

test('夜间画面: the director picks 星空 / 烛光 / 关闭; the viewer defaults to 星空 and the server lets only those through', async () => {
  const {sanitizeBroadcastFrame} = await import('../lib/live-hub.mjs');
  const root = fakeRoot();
  renderNightStory(root, {title: 'x', part: 1, parts: 3});assert.equal(root.dataset.nightLook, 'stars', 'no choice yet: 星空');
  renderNightStory(root, {title: 'x', part: 1, parts: 3}, null, {look: 'candle'});assert.equal(root.dataset.nightLook, 'candle');
  renderNightStory(root, {title: 'x', part: 1, parts: 3}, null, {look: 'moon'});assert.equal(root.dataset.nightLook, 'stars', 'an unknown look falls back');
  for (const look of ['stars', 'candle', 'off']) assert.equal(sanitizeBroadcastFrame({programme: 'chat', nightLook: look}).nightLook, look);
  for (const look of ['moon', 'lamp', '<b>', 3]) assert.equal(sanitizeBroadcastFrame({programme: 'chat', nightLook: look}).nightLook, undefined);
  const studio = fs.readFileSync(new URL('../public/live-studio.js', import.meta.url), 'utf8');
  assert.match(studio, /<select data-ref="night-look"><option value="stars">星空（默认）<\/option><option value="candle">烛光<\/option><option value="off">/);
  assert.match(studio, /const output=\{nightLook:nightLookSelect\?\.value\|\|'stars',/);
  const css = fs.readFileSync(new URL('../public/night-story.css', import.meta.url), 'utf8');
  assert.match(css, /\[data-night-look=stars\]/);assert.match(css, /\[data-night-look=candle\]/);assert.match(css, /\[data-night-look=off\] \.night-story-light\{display:none!important\}/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createNightStories, isNightHour, storyChoice, NIGHT_STORY_KEY, NIGHT_STORY_PACE} from '../public/night-stories.js';

const story = (id, parts = 3, extra = {}) => ({id, title: `故事${id}`, origin: '中国', tag: '测试', parts: Array.from({length: parts}, (_, i) => `${id}第${i + 1}段。`), ask: '你会等吗？等扣1，走扣2', ...extra});
const memory = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m}; };
const pace = {startQuietMs: 45000, partGapMs: 4000, midQuietMs: 20000, breakMs: 240000, resumeAfterMs: 60000, forgetMs: 10 * 24 * 3600000, serialEveryMs: 45 * 60000};

test('night hours wrap past midnight', () => {
  assert.equal(isNightHour(23), true);assert.equal(isNightHour(0), true);assert.equal(isNightHour(7), true);
  assert.equal(isNightHour(8), false);assert.equal(isNightHour(15), false);assert.equal(isNightHour(NaN), false);
});

test('a story is told part by part with a gap, ends on its question, then rests before the next', () => {
  let t = 0;const s = createNightStories({library: [story('a'), story('b')], now: () => t, hour: () => 1, pace, random: () => 0});
  assert.equal(s.next({quietFor: 10000}), null, 'someone was chatting just now');
  const first = s.next({quietFor: 60000});assert.equal(first.part, 0);assert.match(first.who, /深夜故事会 ·《故事a》1\/3/);
  t += 2000;assert.equal(s.next({quietFor: 60000}), null, 'the gap counts from when the line ended');
  s.spoken();t += 4000;assert.equal(s.next({quietFor: 60000}).text, 'a第2段。');
  s.spoken();t += 4000;assert.equal(s.next({busy: true}), null, 'a letter or a show goes first');
  assert.equal(s.next({quietFor: 0}), null, '2026-11-24: someone just spoke, followed or sent a gift: the story waits');
  assert.equal(s.next({quietFor: 25000}).text, 'a第3段。', 'once the room is quiet again the story goes on');
  s.spoken();t += 4000;const ask = s.next({quietFor: 25000});assert.equal(ask.kind, 'ask');assert.match(ask.text, /扣1/);
  s.spoken();t += 60000;assert.equal(s.next({quietFor: 600000}), null, 'a rest between two stories');
  t += 240000;assert.equal(s.next({quietFor: 600000}).storyId, 'b', 'a story told lately is not picked again');
});

test('outside the night it starts nothing, but finishes a story it is in the middle of', () => {
  let t = 0, h = 7;const s = createNightStories({library: [story('a')], now: () => t, hour: () => h, pace});
  s.next({quietFor: 60000});h = 8;s.spoken();t += 5000;
  assert.equal(s.next({quietFor: 60000}).part, 1);s.spoken();t += 5000;s.next({});s.spoken();t += 5000;
  assert.equal(s.next({}).kind, 'ask');s.spoken();t += 999999;assert.equal(s.next({quietFor: 999999}), null);
});

test('an interrupted story resumes with a reminder, also after the director page reloads', () => {
  let t = 0;const storage = memory();
  const s = createNightStories({library: [story('a', 4)], now: () => t, hour: () => 2, pace, storage});
  s.next({quietFor: 60000});s.spoken();t += 90000;
  assert.match(s.next({}).text, /^.*《故事a》.*a第2段。$/u, 'a long pause gets a 「刚才讲到」');
  assert.ok(storage.m.has(NIGHT_STORY_KEY));
  const reloaded = createNightStories({library: [story('a', 4)], now: () => t + 5000, hour: () => 2, pace, storage});
  const line = reloaded.next({});assert.equal(line.part, 2);assert.match(line.text, /《故事a》.*a第3段。$/u);
});

test('a serial is told in episode order and starts over after the last one', () => {
  let t = 0;const lib = [3, 1, 2].map(n => story(`s${n}`, 1, {series: '现言', episode: n}));
  const s = createNightStories({library: lib, now: () => t, hour: () => 0, pace: {...pace, serialEveryMs: 0}, random: () => 0.99});
  const order = [];
  for (let i = 0; i < 4; i++) { const line = s.next({quietFor: 1e9});order.push(line.storyId);s.spoken();t += 5000;s.next({});s.spoken();t += pace.breakMs + 1; }
  assert.deepEqual(order, ['s1', 's2', 's3', 's1']);
});

test('the closing question becomes a 1/2 choice; a question without two options is only read', () => {
  const c = storyChoice(story('a'));assert.deepEqual(c.options.map(o => o.label), ['等', '走']);assert.match(c.options[0].lines[0], /\{name\}.*等/);
  assert.deepEqual(storyChoice({id: 'b', ask: '你上学时有过这样的同桌吗？有扣1，没有扣2'}).options.map(o => o.label), ['有', '没有']);
  assert.equal(storyChoice({id: 'c', ask: '你们觉得呢？'}), null);
});

test('stories that break the line limits are left out of the library', () => {
  const s = createNightStories({library: [story('ok'), {id: 'bad', title: 'x', parts: ['长'.repeat(300)]}, {id: 'nop', title: 'y', parts: []}], hour: () => 0});
  assert.equal(s.snapshot().library, 1);
});

test('a serial episode comes about every 45 minutes, the two serials taking turns; single stories fill the rest', () => {
  let t = 0;const lib = [story('one'), story('two'), story('three'), story('four'), ...['古言', '现言'].flatMap(series => [1, 2].map(n => story(`${series === '古言' ? 'g' : 'x'}${n}`, 1, {series, episode: n})))];
  const s = createNightStories({library: lib, now: () => t, hour: () => 0, pace, random: () => 0});
  const told = [];
  for (let i = 0; i < 12; i++) { const line = s.next({quietFor: 1e9});told.push(line.storyId);while (s.next({}) !== null || s.snapshot().current) { s.spoken();t += 5000; }t += 10 * 60000; }
  assert.deepEqual(told.filter(id => /^[gx]\d$/.test(id)), ['g1', 'x1', 'g2'], 'one episode per 45 minutes, alternating');
  assert.equal(told[0], 'g1', 'the first pick of the night is an episode');assert.ok(told.slice(1, 4).every(id => !/^[gx]/.test(id)));
});

test('a viewer letter pauses the story; after the answer she picks up where she stopped with a short bridge', () => {
  let t = 0;const s = createNightStories({library: [story('a', 4)], now: () => t, hour: () => 1, pace: NIGHT_STORY_PACE});
  s.next({quietFor: 1e9});s.spoken();t += 5000;
  assert.equal(s.next({busy: true}), null, 'a letter came in: she answers it first');
  t += 30000;assert.equal(s.next({quietFor: 0}), null, 'the room is still talking');const next = s.next({quietFor: 20000});
  assert.equal(next.part, 1, 'the same story, the next part');assert.match(next.text, /《故事a》.*a第2段。$/u, 'a bridge back into the story');
  s.spoken();t += 5000;assert.equal(s.next({}).text, 'a第3段。', 'no bridge between two parts told back to back');
});

test('2026-11-24: a part cut off by a viewer goes back and is told again from its start, with a bridge', () => {
  let t = 0;const storage = memory();const s = createNightStories({library: [story('a', 4)], now: () => t, hour: () => 1, pace: NIGHT_STORY_PACE, storage});
  s.next({quietFor: 1e9});s.spoken();t += 5000;
  const second = s.next({});assert.equal(second.part, 1);
  assert.equal(s.rewind('a', 0), false, 'only the part last handed out can go back');
  assert.equal(s.rewind('a', 1), true, 'a viewer spoke while part 2 was being read');s.spoken();
  assert.equal(s.snapshot().current.part, 1);assert.match(storage.getItem(NIGHT_STORY_KEY), /"part":1/);
  t += 5000;assert.equal(s.next({quietFor: 5000}), null, 'not while the room is still talking');
  const again = s.next({quietFor: NIGHT_STORY_PACE.midQuietMs});assert.equal(again.part, 1);assert.match(again.text, /《故事a》.*a第2段。$/u, 'the same part again, with a bridge');
  s.spoken();t += 5000;assert.equal(s.next({}).text, 'a第3段。');
});

test('2026-11-24: the first part cut off starts the story over without a bridge', () => {
  let t = 0;const s = createNightStories({library: [story('a', 3)], now: () => t, hour: () => 1, pace: NIGHT_STORY_PACE});
  const first = s.next({quietFor: 1e9});assert.equal(s.rewind('a', first.part), true);s.spoken();t += 5000;
  assert.equal(s.next({}).text, 'a第1段。');
});

test('2026-11-24 白天场复盘: by day a story starts only in a sparse room, skips ghost tales and is not called 深夜', () => {
  let t = 0;const s = createNightStories({library: [story('g', 3, {tag: '志怪奇谈'}), story('c', 3, {tag: '校园'})], now: () => t, hour: () => 15, pace, random: () => 0});
  assert.equal(s.next({quietFor: 600000}), null, 'three or more online: polls and rescue lines get the quiet room');
  assert.equal(s.next({quietFor: 10000, sparse: true}), null, 'someone was chatting just now');
  const first = s.next({quietFor: 60000, sparse: true});
  assert.equal(first.storyId, 'c', 'no ghost tales in the daytime');
  assert.match(first.who, /^阿鲸 · 故事会 ·《故事c》1\/3$/);
  s.spoken();t += 4000;assert.equal(s.next({quietFor: 60000}).part, 1, 'a story under way goes on even if the room fills up');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {decide, lastSpokenAt} from '../../tools/live/overnight-watchdog.mjs';

const opts = {silenceMs: 150000, showLimitMs: 720000, cooldownMs: 180000};

test('overnight watchdog: chat silent past the limit sends 继续对话 once, then waits out the cooldown', () => {
  assert.equal(decide({now: 100000, publisherActive: true, programme: '聊天', lastSpokeAt: 0}, opts).action, 'ok');
  const first = decide({now: 160000, publisherActive: true, programme: '聊天', lastSpokeAt: 0}, opts);
  assert.equal(first.action, 'resume');assert.match(first.why, /160 秒没出声/);
  assert.equal(decide({now: 200000, publisherActive: true, programme: '聊天', lastSpokeAt: 0, lastActionAt: 160000, stuckActions: 1}, opts).action, 'wait');
  assert.equal(decide({now: 341000, publisherActive: true, programme: '聊天', lastSpokeAt: 0, lastActionAt: 160000, stuckActions: 1}, opts).action, 'wait', 'a second try waits twice as long');
  assert.equal(decide({now: 521000, publisherActive: true, programme: '聊天', lastSpokeAt: 0, lastActionAt: 160000, stuckActions: 1}, opts).action, 'resume');
});

test('overnight watchdog: a song or show may run long before it counts as stuck', () => {
  assert.equal(decide({now: 400000, publisherActive: true, programme: '唱歌', lastSpokeAt: 0}, opts).action, 'ok');
  assert.equal(decide({now: 730000, publisherActive: true, programme: '唱歌', lastSpokeAt: 0}, opts).action, 'resume');
});

test('overnight watchdog: no picture output only warns; no log yet waits', () => {
  assert.equal(decide({now: 999999, publisherActive: false, programme: '聊天', lastSpokeAt: 0}, opts).action, 'warn-output');
  assert.equal(decide({now: 999999, publisherActive: true, programme: '聊天', lastSpokeAt: NaN}, opts).action, 'wait');
});

test('overnight watchdog: reads the last spoken event from the newest live log, ignoring stats and comments', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overnight-'));t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  fs.writeFileSync(path.join(dir, 'old.jsonl'), JSON.stringify({t: '2026-11-20T10:00:00.000+08:00', kind: 'beat', text: 'x'}) + '\n');
  const newer = path.join(dir, 'new.jsonl');
  fs.writeFileSync(newer, [
    {t: '2026-11-23T23:00:00.000+08:00', kind: 'beat', text: '笔没水了'},
    {t: '2026-11-23T23:00:05.000+08:00', kind: 'played', speech: 'a'},
    {t: '2026-11-23T23:01:00.000+08:00', kind: 'comment', text: 'hi'},
    {t: '2026-11-23T23:02:00.000+08:00', kind: 'stats', online: 1},
  ].map(row => JSON.stringify(row)).join('\n') + '\n{broken');
  const later = new Date(Date.now() + 1000);fs.utimesSync(newer, later, later);
  assert.equal(lastSpokenAt(dir), Date.parse('2026-11-23T23:00:05.000+08:00'));
  assert.equal(lastSpokenAt(path.join(dir, 'missing')), null);
});

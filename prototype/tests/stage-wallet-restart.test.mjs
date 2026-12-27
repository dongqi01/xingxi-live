import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createStageWallet, liveRestarted, WALLET_START} from '../public/stage-wallet.js';

test('2026-11-24: a big drop in the room\'s total viewers is a new broadcast; small wobbles are not', () => {
  assert.equal(liveRestarted(339, 1), true, '22:19 the evening show started');
  assert.equal(liveRestarted(196, 68), true, '00:27 the stream was restarted');
  assert.equal(liveRestarted(null, 5), false, 'the first sample after a reload');
  assert.equal(liveRestarted(30, 2), true);
  assert.equal(liveRestarted(15, 1), false, 'too few viewers to tell');
  assert.equal(liveRestarted(196, 190), false);assert.equal(liveRestarted(196, 120), false);
});

test('a restart starts the whole payslip over: on-air time, balance, unpaid time and the wage', () => {
  let t = Date.parse('2026-11-23T14:20:00Z');const mem = new Map();
  const storage = {load: () => mem.get('w') ?? null, save: v => mem.set('w', JSON.parse(JSON.stringify(v)))};
  const w = createStageWallet({storage, now: () => t, pleas: false});
  w.frame({onAir: true});
  for (let i = 0; i < 160; i++) { t += 60000;w.frame({onAir: true}); }
  w.gift(28);
  const before = w.snapshot();assert.ok(before.onAirMin >= 150);assert.equal(before.wage, 28);
  w.restart();t += 1000;const after = w.frame({onAir: true});
  assert.equal(after.onAirMin, 0);assert.equal(after.balance, WALLET_START);assert.equal(after.unpaidMin, 0);assert.equal(after.wage, 0, 'the wage starts over too');
  w.gift(3);assert.equal(w.snapshot().wage, 3, 'gifts after the restart count');
});

test('the director page passes the room stats on and the wallet starts over', () => {
  const studio = fs.readFileSync(new URL('../public/live-studio.js', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../public/app-v04.js', import.meta.url), 'utf8');
  assert.match(studio, /liveRestarted\(roomTotal,total\)[^\n]*onLiveRestart\(/u);
  assert.match(app, /onLiveRestart:\(\)=>\{stageWallet\.restart\(\);\}/u);
});

test('2026-11-24: the director has a 工资单归零 button that takes two clicks and starts the wallet over', () => {
  const studio = fs.readFileSync(new URL('../public/live-studio.js', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../public/app-v04.js', import.meta.url), 'utf8');
  assert.match(studio, /data-ref="wallet-reset"[^>]*>工资单归零（新开一场）<\/button>/u);
  assert.match(studio, /el\('wallet-reset'\)\?\.addEventListener\('click'[\s\S]{0,400}再点一次确认归零[\s\S]{0,400}resetWallet\(\)/u);
  assert.doesNotMatch(studio.slice(studio.indexOf("el('wallet-reset')"), studio.indexOf("el('payslip-show').addEventListener")), /confirm\(/u, 'no browser dialog');
  assert.match(app, /resetWallet:\(\)=>\{stageWallet\.restart\(\);return true;\}/u);
});

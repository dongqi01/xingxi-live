#!/usr/bin/env node
// 通宵看门（2026-11-23 播主：「每天晚上通宵直播……没人进来也要一直说话，避免互动率过低被强制停播」）
//
// 11-23 晚场两次长时间没声音都是「要人去点按钮」：模型回坏格式后对话停着等「重试」（10 分钟），跳过后接歌被关（6 分钟）。
// 通宵没人看着，这类卡死就会一直停到天亮。这个程序每 20 秒看一次：
//   - 直播日志里最后一次出声（串场 beat、播完的回复 played、换节目 stage、回复 reply）离现在多久；
//   - 导演台在演什么（聊天 / 唱歌 / 舞蹈 / 才艺，遥控台状态）。
// 聊天时超过 --silence 秒（默认 150）没出声，或演出超过 --show-limit 秒（默认 720）还没结束，就发遥控「继续对话」
// （导演页 chatResume：恢复自动接歌 + 恢复对话，重复发没有副作用）。发完冷却 --cooldown 秒（默认 180）再看。
// 导演台没在输出画面时只提醒，不能替它开（要导演台的授权）。不碰直播伴侣、不碰浏览器、不改任何设置。
//
// 用法（仓库根目录）：node tools/live/overnight-watchdog.mjs [--port 18766] [--silence 150] [--show-limit 720] [--cooldown 180]
// 记录写到 prototype/.runtime/overnight-watchdog.log（北京时间）。
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SPOKEN = new Set(['beat', 'played', 'stage', 'reply']);

/** What to do this tick. Pure: the tests drive it with plain numbers. */
export function decide({now, publisherActive, programme, lastSpokeAt, lastActionAt = -Infinity, stuckActions = 0},
  {silenceMs = 150000, showLimitMs = 720000, cooldownMs = 180000} = {}) {
  if (!publisherActive) return {action: 'warn-output', why: '导演台没在输出画面（publisherActive=false），看门不能替它开'};
  if (!Number.isFinite(lastSpokeAt)) return {action: 'wait', why: '还没读到直播日志'};
  const quiet = now - lastSpokeAt, chatting = !programme || programme === '聊天';
  const limit = chatting ? silenceMs : showLimitMs;
  if (quiet < limit) return {action: 'ok', quiet};
  if (now - lastActionAt < cooldownMs * Math.min(4, 1 + stuckActions)) return {action: 'wait', quiet};
  const what = chatting ? `聊天中已经 ${Math.round(quiet / 1000)} 秒没出声` : `「${programme}」已经 ${Math.round(quiet / 1000)} 秒没出声`;
  return {action: 'resume', quiet, why: what};
}

/** Latest spoken event time (ms) in the newest live log of this port, or null. */
export function lastSpokenAt(logDir) {
  let files;
  try { files = fs.readdirSync(logDir).filter(name => name.endsWith('.jsonl')).map(name => ({name, at: fs.statSync(path.join(logDir, name)).mtimeMs})); } catch { return null; }
  if (!files.length) return null;
  const newest = files.sort((a, b) => b.at - a.at)[0].name, file = path.join(logDir, newest);
  const size = fs.statSync(file).size, length = Math.min(size, 256 * 1024), buffer = Buffer.alloc(length);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buffer, 0, length, size - length); } finally { fs.closeSync(fd); }
  const lines = buffer.toString('utf8').split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    let row; try { row = JSON.parse(lines[i]); } catch { continue; }
    if (SPOKEN.has(row?.kind)) { const t = Date.parse(row.t); if (Number.isFinite(t)) return t; }
  }
  return null;
}

const beijing = (ms = Date.now()) => new Date(ms + 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);

async function main() {
  const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
  const port = Number(arg('port', 18766)), base = `http://localhost:${port}`;
  const options = {silenceMs: Number(arg('silence', 150)) * 1000, showLimitMs: Number(arg('show-limit', 720)) * 1000, cooldownMs: Number(arg('cooldown', 180)) * 1000};
  const logDir = path.join(REPO, 'prototype', '.runtime', 'live-logs', String(port));
  const logFile = path.join(REPO, 'prototype', '.runtime', 'overnight-watchdog.log');
  const log = text => { const line = `[${beijing()}] ${text}`; console.log(line); try { fs.appendFileSync(logFile, line + '\n'); } catch {} };
  const getJson = async (url, init) => { const response = await fetch(url, {...init, signal: AbortSignal.timeout(8000)}); return {status: response.status, body: await response.json().catch(() => null)}; };
  let key = null, lastActionAt = -Infinity, stuckActions = 0, lastSpokeSeen = null, lastWarnAt = -Infinity;
  const remoteKey = async () => { key ??= (await getJson(`${base}/api/remote/session`, {method: 'POST', headers: {'content-type': 'application/json'}, body: '{}'})).body?.key || null; return key; };
  const remote = async (pathname, init = {}) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await getJson(`${base}${pathname}`, {...init, headers: {...init.headers, 'x-remote-key': await remoteKey() || ''}});
      if (result.status !== 403) return result;
      key = null;
    }
    return {status: 403, body: null};
  };
  log(`通宵看门启动：端口 ${port}，聊天 ${options.silenceMs / 1000} 秒没出声 / 演出 ${options.showLimitMs / 1000} 秒没结束就发「继续对话」`);
  const tick = async () => {
    try {
      const now = Date.now(), live = (await getJson(`${base}/api/live/status`)).body, status = (await remote('/api/remote/status')).body;
      const lastSpokeAt = lastSpokenAt(logDir);
      if (lastSpokeAt !== lastSpokeSeen) { if (lastSpokeSeen !== null && lastSpokeAt > lastActionAt) stuckActions = 0; lastSpokeSeen = lastSpokeAt; }
      const verdict = decide({now, publisherActive: !!live?.publisherActive, programme: status?.programme?.kind, lastSpokeAt: lastSpokeAt ?? NaN, lastActionAt, stuckActions}, options);
      if (verdict.action === 'warn-output' && now - lastWarnAt > 300000) { lastWarnAt = now; log(`⚠ ${verdict.why}`); }
      if (verdict.action !== 'resume') return;
      const id = `overnight-${now.toString(36)}`;
      const sent = await remote('/api/remote/command', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({id, kind: 'chat-resume'})});
      lastActionAt = now; stuckActions++;
      log(`${verdict.why}，发「继续对话」：${sent.body?.accepted ? '已送达' : `没送达（${sent.body?.reason || sent.status}）`}${stuckActions > 1 ? `（连续第 ${stuckActions} 次，下次间隔拉长）` : ''}`);
    } catch (error) {
      if (Date.now() - lastWarnAt > 300000) { lastWarnAt = Date.now(); log(`⚠ 读不到直播间（${error.message}），服务可能在重启`); }
    }
  };
  await tick();
  setInterval(tick, 20000);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) void main();

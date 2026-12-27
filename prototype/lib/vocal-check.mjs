// 唱版人声音量检查（2026-11-20 晚场：《诀别书》是很高的戏腔，转出来阿鲸的人声平均 -35.9 dB，伴奏 -14.4 dB，人声比伴奏低 21 dB，
// 观众只听到伴奏，以为「没唱」。正常的歌人声和伴奏差在 ±3 dB 以内）。转完一首就量 vocal.wav 和 instrumental.wav 的平均音量，
// 人声比伴奏低 VOCAL_GAP_MAX_DB 以上判为失败：结果写进同目录 vocal-check.json，lib/song-api.mjs 不再把它当可唱的歌。
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

export const VOCAL_GAP_MAX_DB = 10;
export const VOCAL_CHECK_FILE = 'vocal-check.json';

/** Mean volume (dB) of one file by ffmpeg volumedetect, or null. */
export function meanVolume(file, {ffmpeg = 'ffmpeg', spawnImpl = spawn, timeoutMs = 60000} = {}) {
  return new Promise(resolve => {
    let out = '', done = false;
    const finish = value => { if (!done) { done = true; resolve(value); } };
    let child;
    try { child = spawnImpl(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], {windowsHide: true}); }
    catch { finish(null); return; }
    const timer = setTimeout(() => { try { child.kill(); } catch {} finish(null); }, timeoutMs);
    child.stderr?.on('data', chunk => { out += chunk; });
    child.on('error', () => { clearTimeout(timer); finish(null); });
    child.on('close', () => { clearTimeout(timer); const m = /mean_volume:\s*(-?[\d.]+)\s*dB/u.exec(out); finish(m ? Number(m[1]) : null); });
  });
}

/** {vocalDb, instrumentalDb, gapDb} → verdict. Missing numbers are not a failure (nothing to judge). */
export function vocalVerdict({vocalDb, instrumentalDb} = {}) {
  if (!Number.isFinite(vocalDb) || !Number.isFinite(instrumentalDb)) return {ok: true, unknown: true};
  const gapDb = Math.round((instrumentalDb - vocalDb) * 10) / 10;
  return {ok: gapDb <= VOCAL_GAP_MAX_DB, vocalDb, instrumentalDb, gapDb};
}

/** Measures a render directory and writes vocal-check.json; returns the verdict. */
export async function checkRenderVocal(directory, {measure = meanVolume, now = () => Date.now()} = {}) {
  const [vocalDb, instrumentalDb] = await Promise.all([measure(path.join(directory, 'vocal.wav')), measure(path.join(directory, 'instrumental.wav'))]);
  const verdict = vocalVerdict({vocalDb, instrumentalDb});
  if (!verdict.unknown) {
    try { await fs.writeFile(path.join(directory, VOCAL_CHECK_FILE), JSON.stringify({version: 1, ...verdict, maxGapDb: VOCAL_GAP_MAX_DB, checkedAt: new Date(now()).toISOString()}) + '\n'); } catch {}
  }
  return verdict;
}

/** A render that failed the check (vocal-check.json says ok:false). */
export async function failedVocalCheck(directory) {
  try { return JSON.parse(await fs.readFile(path.join(directory, VOCAL_CHECK_FILE), 'utf8'))?.ok === false; } catch { return false; }
}

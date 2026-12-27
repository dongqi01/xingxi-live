// Can this computer play the dance films? Run before the preview starts, because what usually goes wrong after a pull
// (Git LFS left a small pointer file, dependencies not installed, an old Node) otherwise shows up as a black output page.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {AI_DANCE_CLIPS} from '../public/ai-dance-library.js';
import {STAGE_ROOM_URL} from '../public/stage-lights.js';

const PROTOTYPE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MIN_NODE_MAJOR = 22;   // The Douyin adapter uses the global WebSocket.
const LFS_POINTER = 'version https://git-lfs';
const PULL = '在仓库根目录运行 git lfs install，再运行 git lfs pull';

/** 'missing', 'pointer', 'changed' or 'ok'. */
export function mediaState(file, sha256 = null) {
  let bytes;
  try { bytes = fs.readFileSync(file); } catch { return 'missing'; }
  if (bytes.subarray(0, LFS_POINTER.length).toString() === LFS_POINTER) return 'pointer';
  if (sha256 && crypto.createHash('sha256').update(bytes).digest('hex') !== sha256) return 'changed';
  return 'ok';
}

const ADVICE = {
  missing: (name, url) => `${name}的文件不存在（${url}）。${PULL}；还是没有，就是发布时漏提交了这个文件，请发布的人补上。`,
  pointer: name => `${name}还没下载，现在只是 Git LFS 的指针文件。${PULL}。`,
  changed: name => `${name}和片库记录对不上，可能没下载完整或被改过。重新运行 git lfs pull；还不行就运行 git lfs fsck，把结果发给仓库所有者。`,
};

export function checkDancePlayback({root = PROTOTYPE, clips = AI_DANCE_CLIPS, nodeVersion = process.versions.node, roomUrl = STAGE_ROOM_URL} = {}) {
  const problems = [], publicFile = url => path.join(root, 'public', ...url.split('/').filter(Boolean));
  if (Number.parseInt(nodeVersion, 10) < MIN_NODE_MAJOR) problems.push(`Node.js 版本是 ${nodeVersion}，太旧。安装 Node.js 24 后重新打开窗口。`);
  const wanted = Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).dependencies ?? {});
  const absent = wanted.filter(name => !fs.existsSync(path.join(root, 'node_modules', name, 'package.json')));
  if (absent.length) problems.push(`依赖没装好（${absent.join('、')}）。在 prototype 目录运行 npm.cmd ci。`);
  for (const clip of clips) {
    const state = mediaState(publicFile(clip.url), clip.verification.sha256);
    if (state !== 'ok') problems.push(ADVICE[state](`《${clip.title}》的视频`, clip.url));
  }
  const room = mediaState(publicFile(roomUrl));
  if (room !== 'ok') problems.push(ADVICE[room]('舞台灯光用的房间图', roomUrl));
  return {ok: !problems.length, problems, films: clips.map(clip => clip.title)};
}

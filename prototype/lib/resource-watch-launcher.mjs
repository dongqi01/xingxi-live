// 开播自动开资源监控（2026-11-20 复盘：三位观众说「卡」，本场没开 tools/live-log/resource-watch.ps1，无从判断）。
// 正式直播间（18766）的弹幕源连上一个直播间时，服务拉起一份资源监控；已经有一份在跑就不再开。
// 监控脚本只读、30 秒一行，跑满 hours 小时自己退出；记录写在 .runtime/resource-watch/<北京时间>.csv。
import fs from 'node:fs';
import path from 'node:path';

const alive = pid => {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error?.code === 'EPERM'; }
};

/**
 * ensure() → 'started' | 'running' | 'skipped' | 'failed'.
 * spawn, isAlive and platform are injected so tests never start PowerShell.
 */
export function createResourceWatchLauncher({projectRoot, spawn, platform = process.platform, isAlive = alive, hours = 8, log = () => {}} = {}) {
  const script = path.join(projectRoot, 'tools', 'live-log', 'resource-watch.ps1');
  const pidFile = path.join(projectRoot, 'prototype', '.runtime', 'resource-watch', 'watch.pid');
  const readPid = () => { try { return Number.parseInt(fs.readFileSync(pidFile, 'utf8'), 10); } catch { return null; } };
  return {
    pidFile,
    ensure() {
      if (platform !== 'win32' || typeof spawn !== 'function' || !fs.existsSync(script)) return 'skipped';
      if (isAlive(readPid())) return 'running';
      try {
        const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script, '-Hours', String(hours)],
          // 2026-11-20 晚场: detached (no console) made Windows PowerShell 5.1 exit at once without writing a line; the
          // show ran unwatched. Not detached it runs; on Windows it still outlives a server restart.
          {cwd: projectRoot, detached: false, stdio: 'ignore', windowsHide: true});
        child.on?.('error', () => {});
        child.unref?.();
        if (!Number.isSafeInteger(child.pid)) return 'failed';
        fs.mkdirSync(path.dirname(pidFile), {recursive: true});
        fs.writeFileSync(pidFile, String(child.pid));
        log(`[资源监控] 已开，进程 ${child.pid}，跑 ${hours} 小时`);
        return 'started';
      } catch { return 'failed'; }
    },
  };
}

/** One audio element, one owned playback. Synthesis and billing stay outside. */
export function createSpeechPlayer(audio, options = {}) {
  if (!audio?.addEventListener || typeof audio.play !== 'function') throw new TypeError('A media element is required');
  const now = options.now ?? (() => performance.now());
  const schedule = options.setInterval ?? globalThis.setInterval.bind(globalThis);
  const unschedule = options.clearInterval ?? globalThis.clearInterval.bind(globalThis);
  const visibility = options.visibilityTarget ?? globalThis.document;
  const stallTimeoutMs = options.stallTimeoutMs ?? 90000;
  const checkEveryMs = options.checkEveryMs ?? 1000;
  if (!(stallTimeoutMs > 0) || !Number.isFinite(stallTimeoutMs) || !(checkEveryMs > 0) || !Number.isFinite(checkEveryMs)) {
    throw new RangeError('Playback timer intervals must be positive finite numbers');
  }
  let current = null, sequence = 0, disposed = false;
  let lastState = { state: 'idle', id: null, url: null, currentTime: 0, duration: null, error: null };

  function error(code, message, name = 'SpeechPlaybackError', retryable = false) {
    return Object.assign(new Error(message), { name, code, retryable });
  }
  const aborted = reason => error('ABORTED', reason || '播放已停止', 'AbortError', true);
  const valid = job => current === job && !job.settled;
  const position = () => Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
  const duration = () => Number.isFinite(audio.duration) ? audio.duration : null;
  const hidden = () => Boolean(visibility?.hidden || visibility?.visibilityState === 'hidden');
  const sameSource = job => !job.expectedSrc || (audio.currentSrc || audio.src) === job.expectedSrc;
  function call(callback, ...args) {
    if (typeof callback !== 'function') return;
    try { callback(...args); }
    catch (cause) { try { options.onCallbackError?.(cause); } catch { /* A view callback cannot break cleanup. */ } }
  }
  function snapshot(job, state = job.state, failure = null) {
    return { state, id: job.id, url: job.url, currentTime: position(), duration: duration(), error: failure };
  }
  function state(job, value) {
    if (!valid(job)) return;
    job.state = value;
    const unchanged = lastState.id === job.id && lastState.state === value;
    lastState = snapshot(job);
    if (!unchanged) call(options.onState, { ...lastState });
  }
  function resetProgress(job) { job.lastTime = position(); job.lastProgressAt = now(); }
  function releaseMedia() {
    try { audio.pause(); } catch { /* Already detached media. */ }
    try { audio.removeAttribute('src'); audio.load(); } catch { /* Cleanup still settles the owned promise. */ }
  }
  function finish(job, failure = null) {
    if (job.settled) return;
    job.settled = true;
    const finalPosition = position(), finalDuration = duration();
    for (const remove of job.listeners) remove();
    if (job.timer !== null) unschedule(job.timer);
    if (current === job) {
      current = null;
      const finalState = failure ? (failure.code === 'ABORTED' ? 'stopped' : failure.code === 'AUTOPLAY_BLOCKED' ? 'blocked' : 'failed') : 'ended';
      lastState = snapshot(job, finalState, failure);
      if (failure) releaseMedia();
      call(options.onState, { ...lastState });
    }
    if (failure) job.reject(failure);
    else job.resolve({ status: 'ended', id: job.id, url: job.url, currentTime: finalPosition, duration: finalDuration });
  }
  function started(job) {
    if (!valid(job) || !sameSource(job) || audio.paused || audio.ended) return;
    if (job.manualPause) { audio.pause(); return; }
    const firstStart = !job.started;
    if (firstStart) resetProgress(job);
    job.started = true;
    state(job, 'playing');
    if (firstStart && valid(job)) call(job.onStart, snapshot(job));
  }
  function playbackError(cause) {
    if (cause?.name === 'NotAllowedError') return error('AUTOPLAY_BLOCKED', '浏览器阻止了自动播放，请点击继续或重试播放', 'NotAllowedError', true);
    if (cause?.name === 'AbortError') return aborted('播放请求已中断');
    return error('MEDIA_ERROR', '音频未能播放，请重试同一段音频', 'SpeechPlaybackError', true);
  }
  function requestPlay(job) {
    const attempt = ++job.playAttempt;
    let request;
    try { request = audio.play(); }
    catch (cause) { request = Promise.reject(cause); }
    return Promise.resolve(request).then(() => {
      if (valid(job) && attempt === job.playAttempt && !job.manualPause) started(job);
    }, cause => {
      if (!valid(job) || attempt !== job.playAttempt) return;
      const failure = playbackError(cause);
      finish(job, failure);
      throw failure;
    });
  }
  function watch(job) {
    if (!valid(job)) return;
    // Pausing or hiding a tab is not a stalled stream. Visibility never resumes it.
    if (job.manualPause || job.state === 'paused' || hidden()) { resetProgress(job); return; }
    const time = position();
    if (time > job.lastTime + 0.01) job.lastProgressAt = now();
    job.lastTime = time;
    if (now() - job.lastProgressAt >= stallTimeoutMs) {
      finish(job, error('PLAYBACK_STALLED', `音频连续${Math.ceil(stallTimeoutMs / 1000)}秒没有播放进度，请重试同一段音频`, 'SpeechPlaybackError', true));
    }
  }
  function listen(job, target, type, callback) {
    if (!target?.addEventListener) return;
    target.addEventListener(type, callback);
    job.listeners.push(() => target.removeEventListener(type, callback));
  }

  /** Resolves only on a genuine ended event. Pause leaves this promise pending. */
  function play({ url, signal, onStart, onTime } = {}) {
    if (disposed) return Promise.reject(error('DISPOSED', '播放器已关闭'));
    if (typeof url !== 'string' || !url.trim()) return Promise.reject(error('INVALID_URL', '缺少音频地址'));
    if (signal?.aborted) return Promise.reject(aborted());
    if (current) finish(current, aborted('已切换到新的播放'));
    const job = { id: ++sequence, url, state: 'loading', onStart, onTime, started: false,
      manualPause: false, settled: false, playAttempt: 0, listeners: [], timer: null,
      lastTime: 0, lastProgressAt: now(), expectedSrc: null };
    const result = new Promise((resolve, reject) => { job.resolve = resolve; job.reject = reject; });
    current = job;
    listen(job, audio, 'playing', () => started(job));
    listen(job, audio, 'pause', () => {
      if (!valid(job) || !sameSource(job) || !audio.paused || audio.ended || (!job.started && !job.manualPause)) return;
      // A native pause event is also a real pause, not completion or timeout.
      ++job.playAttempt;
      resetProgress(job);
      state(job, 'paused');
    });
    listen(job, audio, 'timeupdate', () => {
      if (!valid(job) || !sameSource(job)) return;
      watch(job);
      if (valid(job)) call(job.onTime, position(), { id: job.id, url: job.url, duration: duration() });
    });
    listen(job, audio, 'ended', () => {
      if (valid(job) && job.started && sameSource(job) && audio.ended) finish(job);
    });
    listen(job, audio, 'error', () => {
      if (valid(job) && sameSource(job) && audio.error) finish(job, playbackError(audio.error));
    });
    listen(job, visibility, 'visibilitychange', () => { if (valid(job)) resetProgress(job); });
    listen(job, signal, 'abort', () => { if (valid(job)) finish(job, aborted()); });
    try {
      audio.src = url;
      job.expectedSrc = audio.src || url;
      audio.load();
      resetProgress(job);
      state(job, 'loading');
      if (valid(job)) {
        job.timer = schedule(() => watch(job), checkEveryMs);
        // The public result owns errors; this internal request must not be unhandled.
        if (!job.manualPause) void requestPlay(job).catch(() => {});
      }
    } catch (cause) { finish(job, playbackError(cause)); }
    return result;
  }
  function pause() {
    const job = current;
    if (!job || job.manualPause) return false;
    job.manualPause = true;
    ++job.playAttempt; // Ignore a pending pre-pause play() rejection/resolution.
    resetProgress(job);
    try { audio.pause(); } catch { /* State still records the requested pause. */ }
    if (valid(job)) state(job, 'paused');
    return true;
  }
  /** Explicit user action only. Never reloads the source or calls a TTS service. */
  function resume() {
    const job = current;
    if (!job || (!job.manualPause && job.state !== 'paused')) return Promise.resolve(false);
    job.manualPause = false;
    resetProgress(job);
    state(job, 'loading');
    if (!valid(job) || job.manualPause || job.state === 'paused') return Promise.resolve(false);
    return requestPlay(job).then(() => valid(job));
  }
  function stop(reason) {
    if (!current) return false;
    finish(current, aborted(reason));
    return true;
  }
  function getState() { return current ? snapshot(current) : { ...lastState }; }
  function dispose() {
    if (disposed) return;
    stop('播放器已关闭');
    disposed = true;
    lastState = { ...lastState, state: 'disposed' };
    call(options.onState, { ...lastState });
  }
  return { play, pause, resume, stop, getState, dispose };
}

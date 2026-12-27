// Local-file music transport. The caller owns the single shared AudioContext
// and the TTS/music playback arbiter; no network, synthesis or speech recognition.
import {sampleSingingVocalMouth} from './singing-mouth.js';
import {createPresentationClock} from './presentation-clock.js';
const sources = new WeakMap();
const bounded = (value, low = 0, high = 1) => Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : low;
const closedMouth = () => ({ open: 0, openness: 0, round: 0, smile: 0, closure: 1, energy: 0, emphasis: 0, shape: 'closed' });
const failure = (code, message, retryable = true) => Object.assign(new Error(message), { code, retryable });
const aborted = () => Object.assign(failure('ABORTED', '歌曲播放已取消。'), { name: 'AbortError' });

export function createMusicPerformance(options = {}) {
  const { audio, vocalAudio, getAudioContext, beforePlay } = options;
  if (!audio?.addEventListener || typeof audio.play !== 'function') throw new TypeError('需要独立的歌曲音频元素。');
  if (audio === vocalAudio) throw new TypeError('歌曲与纯人声轨必须使用不同音频元素。');
  if (typeof getAudioContext !== 'function') throw new TypeError('必须提供共享 getAudioContext，歌曲模块不会创建第二个音频上下文。');
  const now = options.now ?? (() => performance.now());
  const createUrl = options.createObjectURL ?? (file => URL.createObjectURL(file));
  const revokeUrl = options.revokeObjectURL ?? (url => URL.revokeObjectURL(url));
  let disposed = false, media = null, state = 'idle', error = null, revision = 0, desired = false;
  let playJob = null, vocalJob = null, graph = null, pendingSeek = null, changing = false, ownsPlayback = false;
  let bpm = 90, beatOffset = 0, energy = 0, vocalEnergy = 0, motionEnergy = 0, lastSyncAt = -Infinity;
  const listeners = [];
  const duration = () => Number.isFinite(audio.duration) && audio.duration >= 0 ? audio.duration : null;
  const time = () => pendingSeek ?? (Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0);
  const hasVocals = () => Boolean(media?.vocalUrl);
  const currentSource = () => Boolean(media) && (audio.currentSrc || audio.src) === media.url;
  const snapshot = () => ({ state, loaded: Boolean(media), fileName: media?.fileName ?? '', vocalFileName: media?.vocalFileName ?? '',
    time: time(), currentTime: time(), duration: duration(), bpm, beatOffset, hasVocalTrack: hasVocals(),
    mouthMode: hasVocals() ? 'vocal-envelope' : 'none', ownsPlayback,
    error: error ? { code: error.code, message: error.message, retryable: error.retryable } : null });
  function call(callback, value) { try { callback?.(value); } catch (cause) { try { options.onCallbackError?.(cause); } catch {} } }
  function setState(value, cause = null) { state = value; error = cause; call(options.onState, snapshot()); }
  function cancelFrame() { presentationClock.stop(); }
  function releaseOwnership() { if (ownsPlayback) { ownsPlayback = false; call(options.onReleasePlayback, snapshot()); } }
  function settle(job, cause, value) {
    if (!job || job.settled) return; job.settled = true;
    if (playJob === job) playJob = null;
    cause ? job.reject(cause) : job.resolve(value);
  }
  function invalidate() { revision++; settle(playJob, aborted()); }
  function pauseElements() {
    changing = true;
    try { audio.pause(); vocalAudio?.pause(); } finally { changing = false; }
  }
  function frame(active = state === 'playing' && desired && !audio.paused && !audio.ended) {
    const position = time(), beat = (position - beatOffset) * bpm / 60;
    const beatPhase = ((beat % 1) + 1) % 1, barPhase = ((beat % 4) + 4) % 4 / 4;
    let mouth = closedMouth();
    // Keep the measured tail available to the presentation's soft lip gate.
    // A hard .018 cutoff here caused the last visible opening to disappear in
    // one frame; audio absence/pause/stop still closes the mouth immediately.
    if (active && hasVocals() && !vocalAudio.paused && !vocalAudio.ended && vocalEnergy > 0) {
      mouth = sampleSingingVocalMouth(vocalEnergy);
    }
    const value = { playing: Boolean(active), time: position, currentTime: position, duration: duration(), bpm, beatOffset,
      beat, beatPhase, beatIndex: Math.floor(beat), barPhase, energy: active ? energy : 0,
      vocalEnergy: active ? vocalEnergy : 0, motionEnergy, mouthMode: hasVocals() ? 'vocal-envelope' : 'none', mouth };
    call(options.onFrame, value); return value;
  }
  function quiet() { cancelFrame(); energy = vocalEnergy = 0; frame(false); }
  function sourceFor(context, element) {
    if (!sources.has(context)) sources.set(context, new WeakMap());
    const nodes = sources.get(context);
    if (!nodes.has(element)) nodes.set(element, context.createMediaElementSource(element));
    return nodes.get(element);
  }
  function attach(context, element, silent) {
    const source = sourceFor(context, element), analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    const gain = context.createGain(); gain.gain.value = silent ? 0 : 1;
    source.connect(analyser); analyser.connect(gain); gain.connect(context.destination);
    return { source, analyser, gain, samples: new Float32Array(analyser.fftSize), bytes: new Uint8Array(analyser.fftSize) };
  }
  function ensureGraph(context) {
    if (!context || context.state === 'closed') throw failure('AUDIO_CONTEXT_UNAVAILABLE', '共享音频上下文不可用，请重新打开页面。', false);
    if (graph && graph.context !== context) throw failure('AUDIO_CONTEXT_CHANGED', '歌曲播放需要复用同一个音频上下文。', false);
    if (!graph) graph = { context, main: attach(context, audio, false), vocal: null };
    if (hasVocals() && !graph.vocal) graph.vocal = attach(context, vocalAudio, true);
  }
  function rms(node) {
    if (!node) return 0;
    if (typeof node.analyser.getFloatTimeDomainData === 'function') node.analyser.getFloatTimeDomainData(node.samples);
    else { node.analyser.getByteTimeDomainData(node.bytes); for (let i = 0; i < node.bytes.length; i++) node.samples[i] = (node.bytes[i] - 128) / 128; }
    let sum = 0; for (const sample of node.samples) sum += Number.isFinite(sample) ? sample * sample : 0;
    return bounded((Math.sqrt(sum / node.samples.length) - .005) * 5);
  }
  function syncVocal(force = false) {
    if (!hasVocals() || !vocalAudio || vocalAudio.readyState < 1) return;
    const position = Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0;
    const maximum = Number.isFinite(vocalAudio.duration) ? vocalAudio.duration : Infinity;
    const target = Math.min(position, maximum);
    if (force || (now() - lastSyncAt > 250 && Math.abs((vocalAudio.currentTime || 0) - target) > .12)) {
      try { vocalAudio.currentTime = target; lastSyncAt = now(); } catch {}
    }
    if (Number.isFinite(audio.playbackRate) && audio.playbackRate > 0) vocalAudio.playbackRate = audio.playbackRate;
  }
  function tick(timestamp,dt) {
    if (disposed || state !== 'playing' || !desired || audio.paused || audio.ended) {presentationClock.stop();return;}
    const main = rms(graph?.main), vocal = hasVocals() && !vocalAudio.paused && !vocalAudio.ended ? rms(graph?.vocal) : 0;
    energy += (main - energy) * (1 - Math.exp(-dt / (main > energy ? .03 : .08)));
    vocalEnergy += (vocal - vocalEnergy) * (1 - Math.exp(-dt / (vocal > vocalEnergy ? .025 : .06)));
    // Body dynamics need a slower phrase envelope than the jaw. Hold it when
    // playback pauses so pausing cannot suddenly shift a planted pose.
    const motionTarget = bounded(energy * .7 + vocalEnergy * .3);
    motionEnergy += (motionTarget - motionEnergy) * (1 - Math.exp(-dt / (motionTarget > motionEnergy ? .45 : 1)));
    syncVocal(); frame();
  }
  const presentationClock=createPresentationClock(tick,{now,visibilityTarget:options.visibilityTarget,
    requestAnimationFrame:options.requestAnimationFrame,cancelAnimationFrame:options.cancelAnimationFrame,
    setTimeout:options.setTimeout,clearTimeout:options.clearTimeout,hiddenFps:20,maxDelta:.1});
  function animate() { if(desired&&!disposed)presentationClock.start(); }
  function mapError(cause) {
    if (typeof cause?.code === 'string') return cause;
    if (cause?.name === 'NotAllowedError') return failure('AUTOPLAY_BLOCKED', '浏览器暂未允许播放歌曲，请点击播放重试。');
    return failure('MUSIC_PLAYBACK_ERROR', '歌曲无法播放，请检查音频格式或重新选择文件。');
  }
  function fail(cause) {
    const mapped = mapError(cause); desired = false; pauseElements(); quiet(); releaseOwnership(); setState('error', mapped); settle(playJob, mapped);
    return mapped;
  }
  function listen(target, event, handler) { if (!target) return; target.addEventListener(event, handler); listeners.push(() => target.removeEventListener(event, handler)); }
  function applySeek() {
    if (pendingSeek === null || audio.readyState < 1) return;
    const target = Math.min(pendingSeek, duration() ?? Infinity);
    try { audio.currentTime = target; pendingSeek = null; syncVocal(true); } catch {}
  }
  function startVocalIfNeeded() {
    if (!hasVocals() || !desired || !vocalAudio.paused || vocalAudio.ended || vocalJob?.revision === revision) return;
    syncVocal(true); const request = { revision }; vocalJob = request;
    Promise.resolve().then(() => {
      if (request.revision !== revision || !desired || disposed) throw aborted();
      return vocalAudio.play();
    }).catch(cause => { if (request.revision === revision && desired && !(cause?.name === 'AbortError' && request.bufferingPaused)) fail(cause); })
      .finally(() => { if (vocalJob === request) { vocalJob = null;if(request.bufferingPaused&&desired&&state==='playing')startVocalIfNeeded(); } });
  }
  listen(audio, 'loadedmetadata', () => {
    if (!currentSource() || disposed) return;
    applySeek();
    if (state === 'loading') setState('ready'); else call(options.onState, snapshot());
    frame(false);
  });
  listen(audio, 'playing', () => {
    if (!currentSource() || disposed || !desired) { if (!changing && !audio.paused) pauseElements(); return; }
    if (audio.paused || audio.ended) return;
    setState('playing'); if (!playJob) startVocalIfNeeded(); animate();
  });
  listen(audio, 'pause', () => { if (!changing && desired && !audio.ended && currentSource()) pause(); });
  listen(audio, 'ended', () => {
    if (!currentSource() || disposed || !audio.ended) return;
    desired = false; pauseElements(); quiet(); releaseOwnership(); setState('ended'); settle(playJob, null, snapshot());
  });
  listen(audio, 'waiting', () => {
    if (!desired || !currentSource() || disposed) return;
    if(playJob)playJob.vocalInterrupted=true;
    if(vocalJob)vocalJob.bufferingPaused=true;
    changing = true; try { vocalAudio?.pause(); } finally { changing = false; }
    quiet(); setState('buffering');
  });
  listen(audio, 'seeking', () => { if (currentSource()) quiet(); });
  listen(audio, 'seeked', () => { if (!currentSource() || disposed) return; syncVocal(true); if (desired && !audio.paused) { startVocalIfNeeded(); animate(); } else frame(false); });
  listen(audio, 'error', () => { if (currentSource() && !disposed) fail(failure('MUSIC_DECODE_ERROR', '无法读取这首歌曲，请换一个浏览器支持的音频文件。', false)); });
  listen(vocalAudio, 'loadedmetadata', () => { if (hasVocals()) syncVocal(true); });
  listen(vocalAudio, 'playing', () => { if (!desired || !hasVocals()) { vocalAudio.pause(); return; } syncVocal(); });
  listen(vocalAudio, 'ended', () => { vocalEnergy = 0; frame(); });
  listen(vocalAudio, 'error', () => { if (hasVocals() && !disposed) fail(failure('VOCAL_DECODE_ERROR', '无法读取纯人声轨，请重新选择或移除人声轨。', false)); });

  function clearMedia() {
    const previous = media; media = null; pendingSeek = null;
    changing = true;
    try { for (const element of [audio, vocalAudio]) if (element) { element.pause(); element.removeAttribute('src'); element.load(); } }
    finally { changing = false; if (previous) { revokeUrl(previous.url); if (previous.vocalUrl) revokeUrl(previous.vocalUrl); } }
  }
  function setTiming(value = {}) {
    if ('bpm' in value) bpm = Number.isFinite(value.bpm) ? bounded(value.bpm, 40, 240) : 90;
    if ('beatOffset' in value) beatOffset = Number.isFinite(value.beatOffset) ? bounded(value.beatOffset, -120, 120) : 0;
    call(options.onState, snapshot()); frame(); return snapshot();
  }
  function load({ file, vocalFile = null, bpm: valueBpm = 90, beatOffset: offset = 0 } = {}) {
    if (disposed) throw failure('DISPOSED', '歌曲播放器已关闭。', false);
    if (!file || typeof file.size !== 'number' || typeof file.slice !== 'function') throw failure('MUSIC_FILE_REQUIRED', '请选择本地歌曲文件。', false);
    if (vocalFile && !vocalAudio) throw failure('VOCAL_ELEMENT_REQUIRED', '尚未提供独立的纯人声音频元素。', false);
    let url, vocalUrl;
    try { url = createUrl(file); if (vocalFile) vocalUrl = createUrl(vocalFile); }
    catch (cause) { if (url) revokeUrl(url); throw failure('LOCAL_FILE_ERROR', '无法读取所选本地音频文件。', false); }
    invalidate(); desired = false; pauseElements(); quiet(); releaseOwnership(); clearMedia();
    media = { url, vocalUrl: vocalUrl ?? null, fileName: file.name || '本地歌曲', vocalFileName: vocalFile?.name || '' };
    bpm = Number.isFinite(valueBpm) ? bounded(valueBpm, 40, 240) : 90;
    beatOffset = Number.isFinite(offset) ? bounded(offset, -120, 120) : 0;
    state = 'loading'; error = null; motionEnergy = 0;
    audio.preload = 'auto'; audio.src = url; audio.load();
    if (vocalUrl) { vocalAudio.preload = 'auto'; vocalAudio.src = vocalUrl; vocalAudio.load(); }
    setState(audio.readyState >= 1 ? 'ready' : 'loading'); frame(false); return snapshot();
  }
  function play() {
    if (disposed) return Promise.reject(failure('DISPOSED', '歌曲播放器已关闭。', false));
    if (!media) return Promise.reject(failure('MUSIC_FILE_REQUIRED', '请先导入本地歌曲。', false));
    if (playJob) return playJob.promise;
    if (state === 'playing' && !audio.paused) return Promise.resolve(snapshot());
    const expected = ++revision;
    const job = { settled: false }; job.promise = new Promise((resolve, reject) => Object.assign(job, { resolve, reject })); playJob = job;
    desired = true;
    if (audio.ended || state === 'ended' || state === 'stopped') { motionEnergy = 0; pendingSeek = 0; applySeek(); }
    setState('starting');
    (async () => {
      if (await beforePlay?.() === false) throw failure('PLAYBACK_BUSY', '当前播放尚未让出声音，请稍后重试。');
      if (expected !== revision || !desired || disposed) return;
      ownsPlayback = true;
      const context = await getAudioContext();
      if (expected !== revision || !desired || disposed) return;
      ensureGraph(context); await context.resume();
      if (expected !== revision || !desired || disposed) return;
      applySeek(); syncVocal(true);
      const requestPlay = element => Promise.resolve().then(() => {
        if (expected !== revision || !desired || disposed) throw aborted();
        return element.play();
      }).catch(cause=>{
        // Main-track buffering deliberately pauses the analysis-only stem.
        // Its native play promise can reject after the main track has resumed.
        if(element===vocalAudio&&cause?.name==='AbortError'&&job.vocalInterrupted&&expected===revision&&desired&&!disposed)return;
        throw cause;
      });
      const promises = [requestPlay(audio)];
      if (hasVocals()) promises.push(requestPlay(vocalAudio));
      await Promise.all(promises);
      if (expected !== revision || !desired || disposed || job.settled) return;
      if (!audio.paused && !audio.ended) { setState('playing'); animate(); }
      settle(job, null, snapshot());
      if(state==='playing')startVocalIfNeeded();
    })().catch(cause => { if (expected === revision && !disposed && !job.settled) fail(cause); });
    return job.promise;
  }
  function pause() {
    if (disposed || !media) return false;
    invalidate(); desired = false; pauseElements(); quiet(); releaseOwnership(); setState('paused'); return true;
  }
  function seek(seconds) {
    if (disposed || !media) return false;
    pendingSeek = Math.min(Number.isFinite(seconds) ? Math.max(0, seconds) : 0, duration() ?? Infinity);
    energy = vocalEnergy = 0; applySeek(); syncVocal(true);
    if (state === 'ended') setState('paused');
    frame(false); call(options.onState, snapshot()); return time();
  }
  function stop() {
    if (disposed || !media) return false;
    invalidate(); desired = false; pauseElements(); quiet(); releaseOwnership();
    pendingSeek = 0; applySeek(); setState('stopped'); frame(false); return true;
  }
  function unload() {
    if (disposed) return;
    invalidate(); desired = false; pauseElements(); quiet(); releaseOwnership(); clearMedia(); setState('idle'); frame(false);
  }
  function dispose() {
    if (disposed) return;
    unload(); disposed = true;presentationClock.dispose();
    for (const remove of listeners) remove();
    if (graph) for (const node of [graph.main, graph.vocal]) if (node) {
      try { node.source.disconnect(node.analyser); } catch {}
      node.analyser.disconnect(); node.gain.disconnect();
    }
    graph = null; setState('disposed');
  }
  return { load, play, pause, seek, stop, unload, setTiming, getState: snapshot, dispose };
}

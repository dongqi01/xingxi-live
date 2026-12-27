import {withAiDancePreview} from './ai-dance-library.js';
import {withOriginals} from './stage-loops.js';

let nonceSequence = 0;

// The iframe owns its scene; a navigation/load event alone cannot prove that
// its modules and first frame worked. Keep the caller's stage until it agrees.
export function mountLivePreview({stage, onState = () => {}, timeoutMs = 10000}) {
  const document = stage?.ownerDocument ?? globalThis.document;
  if (!stage || !document?.createElement) throw new TypeError('A preview stage is required');
  const view = document.defaultView ?? globalThis.window ?? globalThis;
  const origin = view.location?.origin ?? globalThis.location?.origin;
  const timerHost = typeof view.setTimeout === 'function' ? view : globalThis;
  const delay = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 10000;
  const iframe = document.createElement('iframe');
  iframe.className = 'live-preview-frame';
  iframe.title = '直播观众画面预览';
  const status = document.createElement('div');
  status.className = 'live-preview-status';
  const description = document.createElement('p');
  description.setAttribute('role', 'status');
  description.setAttribute('aria-live', 'polite');
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = '重新加载预览';
  status.append(description, retry);

  let disposed = false, previewId = '', state = '', timer = null;
  function clearTimer() {
    if (timer !== null) timerHost.clearTimeout(timer);
    timer = null;
  }
  function update(next, message = '') {
    if (disposed) return;
    const changed = next !== state;
    state = next;
    status.dataset.state = next;
    status.hidden = next === 'ready';
    description.textContent = message;
    retry.hidden = next !== 'error';
    if (changed) onState({state: next});
  }
  function fail(message = '直播画面加载失败，点击重新加载') {
    if (disposed) return;
    clearTimer();
    update('error', message);
  }
  function reload() {
    if (disposed) return false;
    clearTimer();
    const random = (view.crypto ?? globalThis.crypto)?.randomUUID?.();
    previewId = random ?? `preview-${Date.now().toString(36)}-${++nonceSequence}-${Math.random().toString(36).slice(2)}`;
    const ticket = previewId;
    update('loading', '直播画面正在加载…');
    iframe.src = withOriginals(withAiDancePreview(`/broadcast.html?preview=1&previewId=${encodeURIComponent(previewId)}`), view.location?.search ?? '');
    timer = timerHost.setTimeout(() => {
      if (!disposed && previewId === ticket && state === 'loading') {
        fail('直播画面暂未加载，点击重新加载');
      }
    }, delay);
    return true;
  }
  function check() {
    if (disposed) return;
    try {
      iframe.contentWindow?.postMessage({type: 'ajing-preview-check', previewId}, origin);
    } catch {
      fail();
    }
  }
  function receive(event) {
    if (disposed || event.origin !== origin || event.source !== iframe.contentWindow) return;
    const data = event.data;
    if (!data || typeof data !== 'object' || data.previewId !== previewId) return;
    if (data.type === 'ajing-preview-ready') {
      clearTimer();
      update('ready');
    } else if (data.type === 'ajing-preview-error') {
      // Child diagnostics may contain paths or a stack. Only expose a stable,
      // actionable status here; a retry affects this iframe alone.
      fail();
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimer();
    view.removeEventListener?.('message', receive);
    iframe.removeEventListener('load', check);
    retry.removeEventListener('click', reload);
    iframe.remove();
    status.remove();
  }
  view.addEventListener?.('message', receive);
  iframe.addEventListener('load', check);
  retry.addEventListener('click', reload);
  reload();
  stage.append(iframe, status);
  return {iframe, frame: iframe, reload, dispose, getState: () => ({state, disposed})};
}

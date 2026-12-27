import {VOICE_CATALOG, DOUBAO_VOICE} from './voice-catalog.js';

const VOICES = VOICE_CATALOG.filter(voice => voice.provider === 'doubao');
const voiceFor = id => VOICES.find(voice => voice.id === id);
const HELP_URL = 'https://docs.volcengine.com/docs/doubao-voice/http-chunked-sse-unidirectional-streaming-v3?lang=zh';
const ERRORS = Object.freeze({
  INVALID_VOICE_CONFIG: '请检查认证方式和所选音色。',
  VOICE_CREDENTIALS_INVALID: '请填写完整凭据，不要使用带星号或省略号的遮罩值。',
  DOUBAO_NOT_CONFIGURED: '豆包语音尚未连接，请先填写凭据。',
  DOUBAO_HTTP_ERROR: '豆包语音验证未通过，请检查凭据、服务开通和音色授权后重试。',
  DOUBAO_SYNTHESIS_ERROR: '音色验证未通过，请检查音色授权或稍后重试。',
  DOUBAO_INVALID_VOICE: '请选择列表中的豆包音色。',
  DOUBAO_TIMEOUT: '豆包语音验证超时，请稍后重试。',
  DOUBAO_NETWORK_ERROR: '豆包语音连接暂未成功，请稍后重试。',
  DOUBAO_NO_AUDIO: '豆包未返回可用的验证音频，请稍后重试。',
  DOUBAO_INCOMPLETE: '豆包验证音频未完整生成，请重试。',
  DOUBAO_INVALID_RESPONSE: '豆包验证结果不完整，请稍后重试。',
  DOUBAO_RESPONSE_TOO_LARGE: '豆包验证结果异常，请稍后重试。',
  VOICE_CONFIG_BUSY: '语音连接验证正在进行，请稍候。',
  VOICE_PERSISTENCE_UNAVAILABLE: '本机加密保存暂不可用，未替换语音连接。',
  VOICE_CREDENTIALS_SAVE_FAILED: '语音验证成功，但本机保存失败，原连接已保留。',
  VOICE_CREDENTIALS_CLEAR_FAILED: '未能清除本机保存的凭据，原连接已保留。',
});

function cleanStatus(value) {
  if (!value || typeof value.configured !== 'boolean') return null;
  const timestamp = value.verifiedAt;
  const verifiedAt = typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp >= 0 ? timestamp
    : typeof timestamp === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/u.test(timestamp) && Number.isFinite(Date.parse(timestamp)) ? timestamp : null;
  return {
    configured: value.configured,
    authMode: ['api-key', 'app-access'].includes(value.authMode) ? value.authMode : null,
    source: ['saved', 'environment', 'none'].includes(value.source) ? value.source : 'none',
    connectionStatus: ['connected', 'restored', 'unverified', 'not-configured'].includes(value.connectionStatus) ? value.connectionStatus : 'unverified',
    verifiedVoice: voiceFor(value.verifiedVoice)?.id || null,
    verifiedAt,
    persistence: {
      available: value.persistence?.available === true,
      saved: value.persistence?.saved === true,
      ...(value.persistence?.error === 'VOICE_CREDENTIALS_RESTORE_FAILED' ? {error: 'VOICE_CREDENTIALS_RESTORE_FAILED'} : {}),
    },
  };
}

/** Mounts UI only. refresh() reads status; only an explicit submit verifies credentials. */
export function mountVoiceSettings({container, onChange = () => {}}) {
  if (!container?.append) throw new TypeError('A voice settings container is required.');
  const document = container.ownerDocument || globalThis.document;
  const make = (tag, ref, content = '') => {
    const element = document.createElement(tag);
    if (ref) element.dataset.voiceSetting = ref;
    if (content) element.textContent = content;
    return element;
  };
  const root = make('form', 'form');
  root.className = 'voice-settings'; root.autocomplete = 'off'; root.noValidate = true;
  const heading = make('h3', null, '豆包语音');
  const statusLine = make('p', 'status', '服务未连接');
  statusLine.className = 'voice-settings-status'; statusLine.setAttribute('role', 'status');
  const helper = make('p', null, '验证会向豆包官方发送一句短句，产生语音用量。成功后加密保存在本机，凭据不写入浏览器存储。');
  helper.className = 'voice-settings-note';
  const link = make('a', null, '查看官方接入说明 ↗');
  link.href = HELP_URL; link.target = '_blank'; link.rel = 'noopener noreferrer';
  helper.append(link);
  const field = (label, element) => {
    const wrapper = make('label'); wrapper.className = 'voice-settings-field';
    wrapper.append(make('span', null, label), element); return wrapper;
  };
  const mode = make('select', 'auth-mode'); mode.name = 'doubao-auth-mode';
  for (const [value, label] of [['api-key', 'API Key（新版）'], ['app-access', 'App ID + Access Key（旧版）']]) {
    const option = make('option', null, label); option.value = value; mode.append(option);
  }
  mode.value = 'api-key';
  const password = (ref, label, limit = 4096) => {
    const input = make('input', ref); input.type = 'password'; input.name = `doubao-new-${ref}`;
    input.autocomplete = 'new-password'; input.spellcheck = false; input.maxLength = limit;
    input.setAttribute('autocapitalize', 'off'); input.placeholder = label;
    return input;
  };
  const apiKey = password('api-key', '粘贴完整 API Key');
  const appId = password('app-id', '填写 App ID', 128);
  const accessKey = password('access-key', '粘贴完整 Access Key');
  const apiFields = make('div', 'api-fields'); apiFields.append(field('API Key', apiKey));
  const legacyFields = make('div', 'app-fields'); legacyFields.append(field('App ID', appId), field('Access Key', accessKey));
  const voice = make('select', 'voice'); voice.name = 'doubao-verification-voice';
  for (const definition of VOICES) {
    const option = make('option', null, definition.label); option.value = definition.id; voice.append(option);
  }
  voice.value = DOUBAO_VOICE;
  const reuse = make('p', 'reuse', '尚未开通时，可先查看官方接入说明。'); reuse.className = 'voice-settings-note';
  const actions = make('div'); actions.className = 'voice-settings-actions';
  const save = make('button', 'save', '验证并保存'); save.type = 'submit'; save.className = 'voice-settings-save';
  const clear = make('button', 'clear', '清除本机保存'); clear.type = 'button';
  actions.append(save, clear);
  const persistence = make('p', 'persistence'); persistence.className = 'voice-settings-note';
  const notice = make('p', 'notice'); notice.className = 'voice-settings-notice'; notice.setAttribute('role', 'status');
  root.append(heading, statusLine, helper, field('认证方式', mode), apiFields, legacyFields, field('验证音色', voice), reuse, actions, persistence, notice);
  container.append(root);

  let status = null, active = null, disposed = false, currentMode = mode.value, modeTouched = false, voiceTouched = false;
  const listeners = [];
  const listen = (element, event, fn) => {element?.addEventListener(event, fn); if (element) listeners.push([element, event, fn]);};
  const snapshot = () => status ? {...status, persistence: {...status.persistence}} : null;
  const tell = (message = '', error = false) => {notice.textContent = message; notice.dataset.kind = error ? 'error' : 'info';};
  const inputsEmpty = () => [apiKey, appId, accessKey].every(input => !input.value.trim());
  function clearInputs() {
    for (const input of [apiKey, appId, accessKey]) input.value = '';
    if (!active) tell();
  }
  function controls() {
    const busy = !!active || disposed;
    for (const element of [mode, voice, apiKey, appId, accessKey, clear]) element.disabled = busy;
    save.disabled = busy || status?.persistence.available === false;
    clear.disabled = busy || !status?.configured && !status?.persistence.saved;
    save.textContent = active?.kind === 'save' ? '正在验证…' : '验证并保存';
    apiFields.hidden = currentMode !== 'api-key'; legacyFields.hidden = currentMode !== 'app-access';
    root.setAttribute('aria-busy', String(!!active));
  }
  function render() {
    const verified = status?.configured && status.connectionStatus === 'connected' && status.verifiedAt !== null && voiceFor(status.verifiedVoice);
    statusLine.textContent = verified ? `已验证 · ${verified.label}` : status?.configured ? '已配置 · 待试音验证' : '服务未连接';
    statusLine.dataset.state = verified ? 'connected' : status?.configured ? 'configured' : 'not-configured';
    reuse.textContent = status?.configured ? '凭据留空可验证当前连接；填写新凭据会在验证成功后替换。' : '尚未开通时，可先查看官方接入说明。';
    persistence.textContent = status?.persistence.error ? '本机凭据未能恢复，请重新填写后验证。'
      : status?.persistence.available === false ? '本机加密保存暂不可用。'
      : status?.source === 'environment' ? '当前使用服务环境中的配置；清除本机保存不会删除环境配置。'
      : status?.persistence.saved ? '凭据已加密保存在本机，输入框保持为空。' : '';
    controls();
  }
  function apply(next, force = false) {
    status = next;
    if (next.authMode && (force || !modeTouched && inputsEmpty())) {currentMode = next.authMode; mode.value = currentMode;}
    if (next.verifiedVoice && (force || !voiceTouched)) voice.value = next.verifiedVoice;
    render();
  }
  function request(kind, payload) {
    if (disposed) return Promise.resolve(null);
    if (active) return active.promise;
    const operation = {kind, controller: new AbortController(), promise: null};
    active = operation; controls();
    tell(kind === 'save' ? '正在向豆包验证所选音色…' : kind === 'clear' ? '正在清除本机保存…' : '正在读取连接状态…');
    const timer = setTimeout(() => operation.controller.abort(), 35000);
    operation.promise = (async () => {
      try {
        const response = await fetch('/api/voice/config', {
          method: kind === 'refresh' ? 'GET' : 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
          signal: operation.controller.signal,
          ...(kind === 'refresh' ? {} : {headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)}),
        });
        if (operation.controller.signal.aborted) throw new Error();
        const result = await response.json();
        if (disposed || active !== operation) return null;
        if (operation.controller.signal.aborted) throw new Error();
        if (!response.ok) {
          const message = typeof result?.code === 'string' && Object.hasOwn(ERRORS, result.code) ? ERRORS[result.code] : '语音连接暂未成功，请稍后重试。';
          tell(message, true); return null;
        }
        const next = cleanStatus(result);
        if (!next || kind !== 'refresh' && result.ok !== true || kind === 'save' && (!next.configured || next.connectionStatus !== 'connected' || next.verifiedVoice !== payload.voice || next.verifiedAt === null || !next.persistence.saved) || kind === 'clear' && next.persistence.saved) {
          tell('返回的连接状态不完整，请重新打开设置检查。', true); return null;
        }
        if (kind !== 'refresh') {clearInputs(); modeTouched = false; voiceTouched = false;}
        apply(next, kind !== 'refresh');
        tell(kind === 'save' ? '验证成功，已保存到本机。' : kind === 'clear' ? next.configured ? '已清除本机保存，仍使用服务环境中的配置。' : '已清除本机保存的语音凭据。' : '');
        if (kind !== 'refresh') {
          try {Promise.resolve(onChange(snapshot())).catch(() => {});} catch {}
        }
        return snapshot();
      } catch {
        if (!disposed && active === operation) tell('暂时无法确认语音连接，请稍后重新打开设置检查。', true);
        return null;
      } finally {
        clearTimeout(timer);
        if (active === operation) active = null;
        if (!disposed) controls();
      }
    })();
    return operation.promise;
  }
  listen(root, 'submit', event => {
    event.preventDefault();
    if (disposed || active || save.disabled) return;
    if (!voiceFor(voice.value)) {tell('请选择列表中的豆包音色。', true); return;}
    let payload;
    if (status?.configured && inputsEmpty()) payload = {reuseSaved: true, voice: voice.value};
    else if (currentMode === 'api-key') {
      if (!apiKey.value.trim()) {tell('请填写完整 API Key。', true); apiKey.focus(); return;}
      payload = {authMode: 'api-key', apiKey: apiKey.value.trim(), voice: voice.value};
    } else {
      if (!appId.value.trim() || !accessKey.value.trim()) {tell('请同时填写 App ID 和 Access Key。', true); (!appId.value.trim() ? appId : accessKey).focus(); return;}
      payload = {authMode: 'app-access', appId: appId.value.trim(), accessKey: accessKey.value.trim(), voice: voice.value};
    }
    return request('save', payload);
  });
  listen(clear, 'click', () => {if (!disposed && !active && !clear.disabled) return request('clear', {clear: true});});
  listen(mode, 'change', () => {
    if (disposed || active) {mode.value = currentMode; return;}
    clearInputs(); currentMode = mode.value === 'app-access' ? 'app-access' : 'api-key'; mode.value = currentMode; modeTouched = true; controls();
  });
  listen(voice, 'change', () => {if (!active && !disposed) voiceTouched = true;});
  listen(container.closest?.('dialog'), 'close', clearInputs);
  render();
  return {
    refresh: () => request('refresh'),
    clearInputs,
    dispose() {
      if (disposed) return;
      disposed = true; clearInputs(); active?.controller.abort();
      for (const [element, event, fn] of listeners) element.removeEventListener(event, fn);
      root.remove();
    },
  };
}

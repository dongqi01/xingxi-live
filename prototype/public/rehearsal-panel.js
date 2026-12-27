import { EXPRESSIONS, ACTIONS, DEFAULT_EXPRESSION } from './character-catalog.js';

const clamp01 = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const expressionLabel = id => EXPRESSIONS.find(item => item.id === id)?.label ?? '平静';
const actionLabel = id => ACTIONS.find(item => item.id === id)?.label ?? '动作';
const accepted = result => result !== false && result?.ok !== false;
const stepDuration = item => item.durationSec > 0 ? item.durationSec : 2.4;

/** Local, cancellable character rehearsal. This module never requests speech or a model. */
export function mountRehearsalPanel({ container, scene, onStatus } = {}) {
  if (!container?.ownerDocument?.createElement || !scene) throw new TypeError('角色试演需要容器和场景。');
  const document = container.ownerDocument;
  const view = document.defaultView ?? globalThis;
  const schedule = view.setTimeout.bind(view), unschedule = view.clearTimeout.bind(view);
  const now = () => (view.performance ?? globalThis.performance).now();
  const dialog = container.closest?.('dialog');
  let disposed = false, timer = null, sequence = null, restorePoint = null, ownsAction = false;
  let currentState = { ready: false, action: null, expression: DEFAULT_EXPRESSION, rehearsalView: false };
  const listeners = [], expressionButtons = new Map(), actionButtons = new Map();

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function listen(target, event, handler) {
    if (!target?.addEventListener) return;
    target.addEventListener(event, handler);
    listeners.push(() => target.removeEventListener(event, handler));
  }
  function button(label, command, handler) {
    const node = element('button', 'rehearsal-button', label);
    node.type = 'button';
    if (command) node.dataset.command = command;
    listen(node, 'click', () => { if (!disposed && !node.disabled) handler(); });
    return node;
  }

  const root = element('details', 'rehearsal-panel'); root.open = true;
  const summary = element('summary', 'rehearsal-summary', `角色试演 · ${EXPRESSIONS.length} 种表情 / ${ACTIONS.length} 个动作`);
  const body = element('div', 'rehearsal-body');
  const status = element('p', 'rehearsal-status', '角色图层加载中，稍后即可试演。');
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const toolbar = element('div', 'rehearsal-toolbar');
  const sequenceButton = button('一键串演', 'sequence', beginSequence);
  sequenceButton.classList.add('rehearsal-primary');
  const stopButton = button('停止动作', 'stop', stop);
  const viewButton = button('全身试演', 'view', toggleView);
  viewButton.setAttribute('aria-pressed', 'false');
  toolbar.append(sequenceButton, stopButton, viewButton);
  const current = element('div', 'rehearsal-now');
  const currentLabel = element('strong', 'rehearsal-current', '等待角色就绪');
  const progress = element('progress', 'rehearsal-progress'); progress.max = 1; progress.value = 0;
  progress.setAttribute('aria-label', '当前试演进度');
  const timing = element('span', 'rehearsal-timing', '');
  current.append(currentLabel, progress, timing);
  const expressionSection = element('section', 'rehearsal-expressions');
  const expressionGrid = element('div', 'rehearsal-expression-grid');
  expressionSection.append(element('h3', '', '表情'), expressionGrid);
  for (const item of EXPRESSIONS) {
    const node = button(item.label, null, () => selectExpression(item));
    node.dataset.expression = item.id;
    node.title = `${item.id} · ${item.description ?? item.label}`;
    node.setAttribute('aria-pressed', 'false');
    expressionButtons.set(item.id, node); expressionGrid.append(node);
  }
  const actionSection = element('section', 'rehearsal-actions');
  actionSection.append(element('h3', '', '动作'));
  const groups = new Map();
  for (const item of ACTIONS) {
    if (!groups.has(item.category)) {
      const group = element('div', 'rehearsal-action-group');
      const grid = element('div', 'rehearsal-action-grid');
      group.append(element('h4', '', item.category), grid); actionSection.append(group);
      groups.set(item.category, grid);
    }
    const node = button(item.label, null, () => selectAction(item));
    node.dataset.action = item.id;
    node.title = `${item.label} · ${item.loop ? '持续播放，可随时停止' : `${item.durationSec.toFixed(1)} 秒`}`;
    node.setAttribute('aria-pressed', 'false');
    actionButtons.set(item.id, node); groups.get(item.category).append(node);
  }
  body.append(status, toolbar, current, expressionSection, actionSection,
    element('p', 'rehearsal-note', '只试演角色，不请求模型或配音；“说话点头”仅展示身体动作。'));
  root.append(summary, body); container.append(root);

  function announce(message) {
    status.textContent = message;
    if (typeof onStatus === 'function') onStatus(message);
  }
  function visible() {
    return !disposed && container.isConnected !== false && !container.hidden && root.open &&
      !document.hidden && (!dialog || dialog.open);
  }
  function readState() {
    try { return scene.getPerformanceState?.() ?? { ready: false }; }
    catch { return { ready: false }; }
  }
  function remember() {
    if (!restorePoint) restorePoint = {
      expression: currentState.expression || DEFAULT_EXPRESSION,
      rehearsalView: Boolean(currentState.rehearsalView),
    };
  }
  function call(name, value) {
    try { return typeof scene[name] === 'function' && accepted(scene[name](value)); }
    catch { return false; }
  }
  function stopSceneAction() { call('stopAction'); ownsAction = false; }
  function clearSequence({ restore = false, stopAction = true } = {}) {
    const previous = sequence; sequence = null;
    if (stopAction && (previous || ownsAction)) stopSceneAction();
    if (restore && previous) {
      call('setExpression', previous.before.expression);
      call('setRehearsalView', previous.before.rehearsalView);
    }
    return previous;
  }
  function leave() {
    clearSequence();
    if (restorePoint) {
      stopSceneAction();
      call('setExpression', restorePoint.expression);
      call('setRehearsalView', restorePoint.rehearsalView);
      restorePoint = null;
    }
    if (timer !== null) { unschedule(timer); timer = null; }
  }
  function usable() {
    refreshAvailability();
    return visible() && currentState.ready === true;
  }
  function selectExpression(item) {
    if (!usable()) return;
    remember(); clearSequence();
    if (!call('setExpression', item.id)) announce('这个表情暂时无法试演，请等待角色准备完成。');
    else announce(`已切换为“${item.label}”。`);
    refreshAvailability();
  }
  function selectAction(item) {
    if (!usable()) return;
    remember(); clearSequence();
    if (!call('setExpression', item.recommendedExpression || DEFAULT_EXPRESSION) || !call('playAction', item.id)) announce('这个动作暂时无法试演，请等待角色准备完成。');
    else { ownsAction = true; announce(`正在试演“${item.label}”。`); }
    refreshAvailability();
  }
  function toggleView() {
    if (!usable()) return;
    remember();
    const fullBody = !currentState.rehearsalView;
    if (call('setRehearsalView', fullBody)) announce(fullBody ? '已切换全身试演视图。' : '已回到直播景。');
    else announce('视图暂时无法切换，请稍后重试。');
    refreshAvailability();
  }
  function stop() {
    if (disposed) return;
    const wasSequence = clearSequence({ restore: true });
    if (!wasSequence) stopSceneAction();
    announce('试演已停止。'); refreshAvailability();
  }
  function startStep(run) {
    if (sequence !== run || !visible()) return;
    const step = run.steps[run.index];
    if (!step) {
      clearSequence({ restore: true });
      announce('串演完成，全部表情和动作已演示。');
      return;
    }
    stopSceneAction();
    const ok = step.type === 'expression' ? call('setExpression', step.item.id) :
      call('setExpression', step.item.recommendedExpression || DEFAULT_EXPRESSION) && call('playAction', step.item.id);
    if (!ok) {
      clearSequence({ restore: true });
      announce(`“${step.item.label}”暂时无法试演，串演已停止。`);
      return;
    }
    ownsAction = step.type === 'action';
    run.startedAt = now(); run.duration = step.type === 'expression' ? 1.8 : stepDuration(step.item);
    announce(`串演 ${run.index + 1}/${run.steps.length} · ${step.item.label}`);
  }
  function beginSequence() {
    if (!usable()) return;
    remember(); clearSequence({ restore: true }); currentState = readState();
    const run = {
      before: { expression: currentState.expression || DEFAULT_EXPRESSION, rehearsalView: Boolean(currentState.rehearsalView) },
      steps: [...EXPRESSIONS.map(item => ({ type: 'expression', item })), ...ACTIONS.map(item => ({ type: 'action', item }))],
      index: 0, startedAt: now(), duration: 1.8,
    };
    sequence = run;
    if (!call('setRehearsalView', true)) {
      clearSequence({ restore: true }); announce('全身视图暂未准备好，串演已停止。'); return;
    }
    startStep(run); refreshAvailability();
  }

  function render() {
    const enabled = visible() && currentState.ready === true;
    for (const [id, node] of expressionButtons) {
      node.disabled = !enabled;
      node.setAttribute('aria-pressed', String(currentState.expression === id));
    }
    for (const [id, node] of actionButtons) {
      node.disabled = !enabled;
      node.setAttribute('aria-pressed', String(currentState.action?.id === id));
    }
    sequenceButton.disabled = !enabled; viewButton.disabled = !enabled;
    stopButton.disabled = !sequence && !ownsAction && !currentState.action;
    sequenceButton.textContent = sequence ? '重新串演' : '一键串演';
    viewButton.textContent = currentState.rehearsalView ? '回直播景' : '全身试演';
    viewButton.setAttribute('aria-pressed', String(Boolean(currentState.rehearsalView)));
    if (!currentState.ready) {
      currentLabel.textContent = '等待角色就绪'; timing.textContent = ''; progress.value = 0;
      status.textContent = typeof currentState.reason === 'string' && currentState.reason.trim() ?
        currentState.reason : '角色图层加载中，稍后即可试演。';
      return;
    }
    const active = currentState.action;
    if (active) {
      const elapsed = Math.max(0, Number.isFinite(active.elapsed) ? active.elapsed : 0);
      const duration = Math.max(0, Number.isFinite(active.duration) ? active.duration : 0);
      currentLabel.textContent = actionLabel(active.id);
      progress.value = clamp01(active.progress);
      timing.textContent = duration > 0 ? `${Math.min(elapsed, duration).toFixed(1)} / ${duration.toFixed(1)} 秒` : '持续播放中 · 可随时停止';
    } else if (sequence) {
      const step = sequence.steps[sequence.index];
      currentLabel.textContent = step.item.label;
      progress.value = clamp01((now() - sequence.startedAt) / (sequence.duration * 1000));
      timing.textContent = `${sequence.index + 1} / ${sequence.steps.length}`;
    } else {
      currentLabel.textContent = `表情：${expressionLabel(currentState.expression)}`;
      progress.value = 0; timing.textContent = '未播放动作';
    }
  }
  function armTimer() {
    if (timer !== null || !visible()) return;
    timer = schedule(tick, 75);
  }
  function tick() {
    timer = null;
    if (disposed) return;
    if (container.isConnected === false) { dispose(); return; }
    if (!visible()) { leave(); return; }
    currentState = readState();
    if (!currentState.ready && sequence) { clearSequence({ restore: true }); announce('角色未就绪，串演已停止。'); }
    const run = sequence;
    if (run) {
      const step = run.steps[run.index], elapsed = (now() - run.startedAt) / 1000;
      if (step.type === 'action' && currentState.action && currentState.action.id !== step.item.id) {
        clearSequence({ stopAction: false }); ownsAction = false;
        announce('已切换到新的动作，串演停止。');
      } else if (elapsed >= run.duration) {
        const unfinished = step.type === 'action' && !step.item.loop && currentState.action?.id === step.item.id && clamp01(currentState.action.progress) < 1;
        if (!unfinished) { run.index += 1; startStep(run); currentState = readState(); }
        else if (elapsed > run.duration + Math.max(1.5, run.duration * .5)) {
          clearSequence({ restore: true }); announce('当前动作未能完成，串演已停止。'); currentState = readState();
        }
      }
    }
    if (!currentState.action && !sequence) ownsAction = false;
    render(); armTimer();
  }
  function refreshAvailability() {
    if (disposed) return;
    const wasReady = currentState.ready;
    currentState = readState();
    if (currentState.ready && !wasReady) status.textContent = '角色已就绪，点击表情或动作开始试演。';
    if (!visible()) leave();
    if (!currentState.ready && sequence) clearSequence({ restore: true });
    render(); armTimer();
  }
  function dispose() {
    if (disposed) return;
    leave(); disposed = true;
    for (const remove of listeners) remove();
    root.remove();
  }
  listen(root, 'toggle', () => { if (!root.open) leave(); refreshAvailability(); });
  listen(dialog, 'close', () => { leave(); refreshAvailability(); });
  listen(dialog, 'cancel', () => { leave(); });
  listen(document, 'visibilitychange', () => {
    if (document.hidden) { leave(); announce('试演已停止，返回页面后可重新开始。'); }
    else refreshAvailability();
  });
  listen(view, 'pagehide', leave);
  refreshAvailability();
  return { dispose, refreshAvailability, stop };
}

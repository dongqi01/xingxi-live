// One standalone narration owns the shared speech transport at a time. Reserve
// synchronously, before audio unlock; an old completion cannot release a new job.
const cancelled = () => new DOMException('战况播报已取消', 'AbortError');
function untilAbort(operation, signal) {
  if (signal.aborted) return Promise.reject(cancelled());
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener('abort', abort); reject(cancelled()); };
    signal.addEventListener('abort', abort, {once:true});
    Promise.resolve(operation).then(value => { signal.removeEventListener('abort', abort); signal.aborted ? reject(cancelled()) : resolve(value); },
      error => { signal.removeEventListener('abort', abort); reject(error); });
  });
}
export function createExclusiveNarration({isBusy=()=>false,unlock=async()=>{},perform,onAcquire=()=>{},onRelease=()=>{},onCancel=()=>{}}) {
  if (typeof perform !== 'function') throw new TypeError('Narration requires a speech performer');
  let active = null;
  function release(ticket) { if (active !== ticket) return; active = null; onRelease(ticket); }
  return {
    async run(payload) {
      if (active || isBusy()) throw Error('阿鲸正在回应观众，稍后可再次标记播报。');
      const ticket = {controller:new AbortController()}; active = ticket;
      try {
        onAcquire(ticket);
        await untilAbort(unlock(), ticket.controller.signal);
        if (active !== ticket || ticket.controller.signal.aborted) throw cancelled();
        return await untilAbort(perform(payload, ticket), ticket.controller.signal);
      } finally { release(ticket); }
    },
    cancel() {
      const ticket = active; if (!ticket) return false;
      ticket.controller.abort();
      try { onCancel(ticket); } finally { release(ticket); }
      return true;
    },
    isActive: () => active !== null,
  };
}

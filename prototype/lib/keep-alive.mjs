// Node's fetch closes a connection after 4 s idle. Live lines are further apart than
// that, so every reply paid a new TLS handshake to the voice service, about 1 s
// (V29 viewer check). Provider calls made with the built-in fetch share a pool that
// keeps an idle connection for 30 s instead. It is built from the global dispatcher's
// own class, so proxy settings from the environment still apply.
let pool=null;

export function keepAliveOptions(fetchImpl){
  if(fetchImpl!==globalThis.fetch)return {};
  if(!pool){
    const Dispatcher=globalThis[Symbol.for('undici.globalDispatcher.1')]?.constructor;
    if(typeof Dispatcher!=='function')return {};
    try{pool=new Dispatcher({keepAliveTimeout:30000,keepAliveMaxTimeout:30000});}catch{return {};}
  }
  return {dispatcher:pool};
}

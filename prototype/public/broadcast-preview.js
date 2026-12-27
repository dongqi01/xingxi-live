// The iframe stays hidden until its real DOM and first accepted actor frame exist.
// Only the same-origin parent holding this navigation's nonce can request a reply.
export function createBroadcastPreview({enabled,previewId,target=window,parent=window.parent,origin=location.origin}={}){
  let initialized=false,rendered=false,failed=false,announced=false,disposed=false;
  const active=enabled&&typeof previewId==='string'&&previewId.length>0;
  const message=type=>{if(!active||disposed)return;try{parent.postMessage({type,previewId},origin);}catch{}};
  function ready(){if(initialized&&rendered&&!failed&&!announced){announced=true;message('ajing-preview-ready');}}
  function error(){if(failed||disposed)return;failed=true;message('ajing-preview-error');}
  function check(event){
    if(event.source!==parent||event.origin!==origin||event.data?.type!=='ajing-preview-check'||event.data.previewId!==previewId)return;
    if(failed)message('ajing-preview-error');else if(initialized&&rendered)message('ajing-preview-ready');
  }
  if(active){target.addEventListener('message',check);target.addEventListener('error',error);target.addEventListener('unhandledrejection',error);}
  return {markInitialized(){initialized=true;ready();},markRendered(){rendered=true;ready();},error,dispose(){disposed=true;if(active){target.removeEventListener('message',check);target.removeEventListener('error',error);target.removeEventListener('unhandledrejection',error);}}};
}

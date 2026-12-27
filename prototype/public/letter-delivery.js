// 委托成品：把写好的信摊在信纸上，然后折成纸飞机飞出去。
// V30 (merged rehearsal 2026-11-05: 「letter card / paper plane … viewer:false」): the letter
// used to be drawn straight into the director page only. It is now a small piece of state
// that travels in the director → broadcast frame like the meal card or the payslip, so
// the audience / OBS page shows the same card and the same plane. Bounded plain text only.
export const LETTER_TIMING=Object.freeze({cardMs:3600,planeMs:2600});
export const LETTER_LIMITS=Object.freeze({title:24,content:360});
const DEFAULT_TITLE='阿鲸工坊 · 成品';
const CONTROL=/[\u0000-\u0008\u000b-\u001f\u007f]/gu;
function clip(value,max){
  if(typeof value!=='string')return '';
  // Blank lines between paragraphs are folded: the card has little room on a 9:16 page.
  const clean=value.replace(/\r\n?/gu,'\n').replace(CONTROL,'').replace(/\n[ \t]*\n+/gu,'\n').trim();
  return clean.length>max?clean.slice(0,max-1).trimEnd()+'…':clean;
}

/** A frame's letter, from untrusted input: {serial,phase:'card'|'plane',title,content} or null. */
export function sanitizeLetter(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  if(!Number.isSafeInteger(value.serial)||value.serial<0||!['card','plane'].includes(value.phase))return null;
  const content=clip(value.content,LETTER_LIMITS.content);if(!content)return null;
  return {serial:value.serial,phase:value.phase,title:clip(value.title,LETTER_LIMITS.title)||DEFAULT_TITLE,content};
}

/** Director side: show(deliverable) starts the card; snapshot() is what goes into the frame. */
export function createLetterDelivery({now=()=>Date.now(),timing=LETTER_TIMING}={}){
  let current=null,serial=0;
  return {
    show(deliverable){
      const content=clip(deliverable?.content,LETTER_LIMITS.content);if(!content)return false;
      current={serial:++serial,title:clip(deliverable.title,LETTER_LIMITS.title)||DEFAULT_TITLE,content,at:now()};return true;
    },
    snapshot(){
      if(!current)return null;
      const elapsed=now()-current.at,total=timing.cardMs+timing.planeMs;
      if(elapsed>=total){current=null;return null;}
      return {serial:current.serial,phase:elapsed<timing.cardMs?'card':'plane',title:current.title,content:current.content};
    },
  };
}

/** Draw a letter state into a stage (director .stage or the broadcast root); idempotent per frame. */
export function renderLetterStage(container,letter,previous=null){
  if(!container)return previous;
  const doc=container.ownerDocument;
  let host=previous?.host?.isConnected?previous.host:container.querySelector(':scope > .letter-stage');
  if(!letter){if(host?.firstChild)host.replaceChildren();return host?{host,serial:null,phase:null}:null;}
  if(!host){host=doc.createElement('div');host.className='letter-stage';host.setAttribute('aria-hidden','true');container.append(host);}
  let serial=previous?.host===host?previous.serial:null,phase=previous?.host===host?previous.phase:null;
  if(letter.serial!==serial){
    host.replaceChildren();serial=letter.serial;phase=null;
    const card=doc.createElement('div');card.className='letter-card';
    const title=doc.createElement('h4');title.textContent=letter.title;
    const body=doc.createElement('p');body.textContent=letter.content;
    card.append(title,body);host.append(card);
    // Seen from the start: it slides in. Joined late (already flying): no card, only the plane.
    if(letter.phase==='card'){void card.offsetWidth;card.classList.add('show');phase='card';}
  }
  if(letter.phase==='plane'&&phase!=='plane'){
    host.querySelector('.letter-card')?.classList.remove('show');
    const plane=doc.createElement('div');plane.className='paper-plane';plane.textContent='✈';host.append(plane);
    void plane.offsetWidth;plane.classList.add('fly');phase='plane';
  }
  return {host,serial,phase};
}

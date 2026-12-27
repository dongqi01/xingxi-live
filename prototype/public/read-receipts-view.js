// V31 已读 on the stage (operator's choice 2026-11-07): in a busy room the viewers waiting for an
// answer see their names, so a letter not answered yet still reads as seen. Names only, drawn with
// textContent; the card leaves when fewer than three viewers are waiting.
export function renderReadReceipts(container,state,card=null){
  if(!container)return null;
  if(!state||!(state.count>0)||!Array.isArray(state.names)){card?.remove();return null;}
  if(!card||!card.isConnected){
    card=container.ownerDocument.createElement('p');card.className='stage-read';
    const label=container.ownerDocument.createElement('b');label.textContent='已读';
    const names=container.ownerDocument.createElement('span');names.className='stage-read-names';
    const more=container.ownerDocument.createElement('i');
    card.append(label,names,more);container.append(card);
  }
  const shown=state.names.slice(0,4),rest=Math.max(0,Math.floor(state.count)-shown.length);
  // Short enough to fit beside the gift legend on a phone (「· 一个个回」 was cut off: screenshot 2026-11-07).
  const names=shown.join('、')||'大家',more=rest>0?`等 ${Math.floor(state.count)} 人`:'';
  if(card.children[1].textContent!==names)card.children[1].textContent=names;
  if(card.children[2].textContent!==more)card.children[2].textContent=more;
  return card;
}

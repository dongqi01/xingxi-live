// Karaoke lyrics on the viewer stage while 阿鲸 sings a rendered cover.
// Lines come from GET /api/songs/lyrics (made offline from the original vocal, see
// tools/singing/make-lyrics.py), looked up by the song title + duration the frame carries,
// the same lookup /api/songs/performance uses. The frame arrives ~10×/s; between frames the
// song time runs on performance.now() so the fill moves smoothly.
import {parseSingingTitle} from './singing-style.js';

export const LYRIC_LEAD_S=.12;        // a line lights up a hair early, like a KTV screen
export const LYRIC_HOLD_S=.6;         // and stays a moment after the voice ends
export const LYRIC_GAP_BRIDGE_S=1.5;  // a short breath between lines keeps the bubble up
const MAX_EXTRAPOLATE_S=1.2,RETRY_MS=60000,MAX_CHARS=24;
const HIDDEN=/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/gu;

export function cleanLine(value){
  if(typeof value!=='string')return '';
  return Array.from(value.replace(HIDDEN,' ').replace(/\s+/gu,' ').trim()).slice(0,MAX_CHARS).join('').trim();
}

// The song being sung, or null: only a singing performance in the music programme that is playing
// (buffering keeps the line up without moving it). A dance or a stopped song shows nothing.
export function lyricsSong(frame){
  if(!frame||frame.programme!=='music'||frame.dance)return null;
  const media=frame.media;
  if(!media||media.performanceKind!=='singing'||media.active!==true||media.releasing)return null;
  if(!['playing','buffering'].includes(media.state))return null;
  const title=parseSingingTitle(frame.songRequests?.current?.title||'').title||String(media.title||'').split(' · ')[0].trim();
  const duration=Number(media.duration);
  if(!title||title.length>120||!(duration>0))return null;
  return {title,duration,key:`${title}\u0000${Math.round(duration*10)}`};
}

export function lyricsUrl(song){
  return `/api/songs/lyrics?title=${encodeURIComponent(song.title)}&duration=${encodeURIComponent(song.duration)}`;
}

// Only well-formed, time-ordered lines survive (the server sanitizes too; this is the stage's own guard).
export function normalizeLines(value){
  if(!value||!Array.isArray(value.lines))return [];
  const lines=[];
  for(const line of value.lines.slice(0,400)){
    const start=Number(line?.start),end=Number(line?.end),text=cleanLine(line?.text);
    if(text&&Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>start)lines.push({start,end,text});
  }
  return lines.sort((a,b)=>a.start-b.start);
}

// The line to show at `time`: {index,line,next,progress} or null when no line is near.
export function lineAt(lines,time,{lead=LYRIC_LEAD_S,hold=LYRIC_HOLD_S,bridge=LYRIC_GAP_BRIDGE_S}={}){
  if(!Array.isArray(lines)||!lines.length||!Number.isFinite(time))return null;
  let lo=0,hi=lines.length-1,index=-1;
  while(lo<=hi){const mid=(lo+hi)>>1;if(lines[mid].start-lead<=time){index=mid;lo=mid+1;}else hi=mid-1;}
  if(index<0)return null;
  const line=lines[index],next=lines[index+1]||null;
  const keep=next&&next.start-line.end<=bridge?next.start-lead:line.end+hold;
  if(time>=Math.max(keep,line.end))return null;
  const progress=Math.max(0,Math.min(1,(time-line.start)/Math.max(.05,line.end-line.start)));
  return {index,line,next,progress};
}

export function mountStageLyrics(root,{fetcher=globalThis.fetch?.bind(globalThis),now=()=>globalThis.performance?.now?.()??Date.now(),raf=globalThis.requestAnimationFrame?.bind(globalThis),caf=globalThis.cancelAnimationFrame?.bind(globalThis),clock=()=>Date.now()}={}){
  const doc=root.ownerDocument||globalThis.document;
  const box=doc.createElement('div');box.className='stage-lyrics';box.hidden=true;box.setAttribute('aria-hidden','true');
  const current=doc.createElement('p');current.className='stage-lyrics-current';
  const upcoming=doc.createElement('p');upcoming.className='stage-lyrics-next';
  box.append(current,upcoming);root.append(box);
  const cache=new Map();
  let song=null,base=null,frameAt=0,shownIndex=-2,chars=[],sung=-1,loop=null,visible=false;

  function load(target){
    const known=cache.get(target.key);
    if(known&&!(known.status==='missing'&&clock()-known.at>RETRY_MS))return known;
    const entry={status:'loading',lines:[],at:clock()};cache.set(target.key,entry);
    while(cache.size>24)cache.delete(cache.keys().next().value);
    if(typeof fetcher!=='function'){entry.status='missing';return entry;}
    Promise.resolve().then(()=>fetcher(lyricsUrl(target))).then(response=>response?.ok?response.json():null).then(value=>{
      const lines=normalizeLines(value);entry.lines=lines;entry.status=lines.length?'ready':'missing';entry.at=clock();
      if(song?.key===target.key)tick();
    }).catch(()=>{entry.status='missing';entry.at=clock();});
    return entry;
  }
  function setVisible(on){
    if(on===visible)return;visible=on;box.hidden=!on;
    if(on)root.dataset.lyrics='on';else delete root.dataset.lyrics;
    if(on&&!loop&&typeof raf==='function'){const step=()=>{loop=null;if(!visible)return;tick();loop=raf(step);};loop=raf(step);}
    if(!on&&loop!==null&&typeof caf==='function'){caf(loop);loop=null;}
  }
  function hide(){setVisible(false);shownIndex=-2;}
  function showLine(index,line,next){
    shownIndex=index;sung=-1;current.textContent='';chars=[];
    for(const ch of Array.from(line.text)){const span=doc.createElement('span');span.textContent=ch;current.append(span);chars.push(span);}
    upcoming.textContent=next?next.text:'';upcoming.hidden=!next;
  }
  function paint(progress){
    // Spaces count as nothing: the fill walks the sung characters.
    const filled=progress*chars.length,whole=Math.floor(filled);
    if(whole!==sung){chars.forEach((span,i)=>{span.className=i<whole?'sung':'';});sung=whole;}
    const part=chars[whole];if(part){part.className='singing';part.style?.setProperty?.('--fill',`${Math.round((filled-whole)*100)}%`);}
  }
  function songTime(){
    if(!base)return NaN;
    const ahead=base.playing?Math.min(MAX_EXTRAPOLATE_S,Math.max(0,(now()-frameAt)/1000)):0;
    return base.time+ahead;
  }
  function tick(){
    if(!song){hide();return null;}
    const entry=cache.get(song.key);
    if(!entry||entry.status!=='ready'){hide();return null;}
    const at=lineAt(entry.lines,songTime());
    if(!at){hide();return null;}
    if(at.index!==shownIndex)showLine(at.index,at.line,at.next);
    paint(at.progress);setVisible(true);
    return at;
  }
  function render(frame){
    const target=lyricsSong(frame);
    if(!target){song=null;base=null;hide();return false;}
    if(song?.key!==target.key){song=target;shownIndex=-2;}
    base={time:Number(frame.media.time)||0,playing:frame.media.playing===true&&frame.media.state==='playing'};frameAt=now();
    load(target);
    return !!tick();
  }
  return {render,tick,element:box,clear(){song=null;base=null;hide();}};
}

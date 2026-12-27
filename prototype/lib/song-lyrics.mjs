// Karaoke lyrics for a rendered cover (tools/singing/make-lyrics.py writes lyrics.json next to
// the render's result.json). They are machine transcriptions, shown on stage only: every line is
// re-checked here so a broken or hand-edited file can never put odd text or timing on air.
export const LYRICS_MAX_BYTES=262144;
export const LYRICS_MAX_LINES=400;
export const LYRIC_MAX_CHARS=24;

// Control, zero-width and bidi-override characters never reach the stage.
const HIDDEN=/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff0-\uffff]/gu;

export function cleanLyricText(value){
  if(typeof value!=='string')return '';
  const text=value.normalize('NFC').replace(HIDDEN,' ').replace(/[<>]/g,' ').replace(/\s+/gu,' ').trim();
  return Array.from(text).slice(0,LYRIC_MAX_CHARS).join('').trim();
}

const round=value=>Math.round(value*100)/100;

// → {lines:[{start,end,text}]} sorted and non-overlapping, or null when nothing usable is left.
export function sanitizeLyrics(value,duration=null){
  if(!value||typeof value!=='object'||!Array.isArray(value.lines))return null;
  const limit=Number.isFinite(duration)&&duration>0?duration+2:86400,lines=[];
  for(const line of value.lines.slice(0,LYRICS_MAX_LINES*2)){
    if(!line||typeof line!=='object')continue;
    const start=Number(line.start),end=Number(line.end),text=cleanLyricText(line.text);
    if(!text||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||start>=limit||end-start>30)continue;
    lines.push({start:round(start),end:round(Math.min(end,limit)),text});
  }
  lines.sort((a,b)=>a.start-b.start);
  const out=[];
  for(const line of lines){
    const last=out.at(-1);
    if(last&&line.start<last.end){if(line.start-last.start<.1)continue;last.end=line.start;}
    out.push(line);
    if(out.length>=LYRICS_MAX_LINES)break;
  }
  return out.length?{lines:out}:null;
}

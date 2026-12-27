// V27 stage map for a finished cover: where the vocal starts and ends, which
// phrases are the louder chorus, the final climax and the sustained notes. It
// is measured from the separated vocal stem once per render, then shared by the
// director and the silent OBS output so both choose the same faces and gestures.
// A map is staging data, not a claim about lyrics, melody or song structure.
import fs from 'node:fs/promises';

const HOP=.05,MAX_SECONDS=7200;
const round=value=>Math.round(value*1000)/1000;
const percentile=(values,p)=>{if(!values.length)return null;const sorted=Float64Array.from(values).sort();return sorted[Math.min(sorted.length-1,Math.max(0,Math.floor(p*(sorted.length-1))))];};

async function readChunk(handle,position,length){const buffer=Buffer.alloc(length);const {bytesRead}=await handle.read(buffer,0,length,position);return buffer.subarray(0,bytesRead);}

/** RMS level in dB per 50 ms hop of a PCM/float WAV file; channels are averaged. */
export async function wavLevels(file){
  const handle=await fs.open(file,'r');
  try{
    const head=await readChunk(handle,0,12);
    if(head.length<12||head.toString('ascii',0,4)!=='RIFF'||head.toString('ascii',8,12)!=='WAVE')throw Error('not a WAV file');
    let offset=12,format=null,data=null;const size=(await handle.stat()).size;
    while(offset+8<=size&&!(format&&data)){
      const chunk=await readChunk(handle,offset,8),id=chunk.toString('ascii',0,4),length=chunk.readUInt32LE(4);
      if(id==='fmt '){const body=await readChunk(handle,offset+8,Math.min(length,40));let code=body.readUInt16LE(0);if(code===0xfffe&&body.length>=26)code=body.readUInt16LE(24);format={code,channels:body.readUInt16LE(2),rate:body.readUInt32LE(4),bits:body.readUInt16LE(14)};}
      else if(id==='data')data={start:offset+8,length:Math.min(length,size-offset-8)};
      offset+=8+length+(length%2);
    }
    if(!format||!data)throw Error('WAV without fmt/data');
    const {code,channels,rate,bits}=format,width=bits/8,frameBytes=width*channels;
    if(!(code===3&&bits===32||code===1&&[16,24,32].includes(bits))||channels<1||channels>8||rate<8000||rate>192000)throw Error('unsupported WAV format');
    const sample=code===3?(b,i)=>b.readFloatLE(i):bits===16?(b,i)=>b.readInt16LE(i)/32768:bits===24?(b,i)=>b.readIntLE(i,3)/8388608:(b,i)=>b.readInt32LE(i)/2147483648;
    const hop=Math.round(rate*HOP),frames=Math.floor(data.length/frameBytes);
    if(frames/rate>MAX_SECONDS)throw Error('audio too long');
    const levels=new Float32Array(Math.ceil(frames/hop)),step=hop*frameBytes*64;
    let sum=0,count=0,index=0;
    for(let position=0;position<frames*frameBytes;position+=step){
      const buffer=await readChunk(handle,data.start+position,Math.min(step,frames*frameBytes-position));
      for(let i=0;i+frameBytes<=buffer.length;i+=frameBytes){
        let value=0;for(let c=0;c<channels;c++)value+=sample(buffer,i+c*width);value/=channels;
        sum+=Number.isFinite(value)?value*value:0;
        if(++count===hop){levels[index++]=20*Math.log10(Math.sqrt(sum/count)+1e-9);sum=0;count=0;}
      }
    }
    if(count)levels[index++]=20*Math.log10(Math.sqrt(sum/count)+1e-9);
    return {levels:levels.subarray(0,index),hop:HOP,duration:frames/rate};
  }finally{await handle.close();}
}

function runs(mask){const result=[];let start=-1;for(let i=0;i<=mask.length;i++){if(i<mask.length&&mask[i]){if(start<0)start=i;}else if(start>=0){result.push([start,i]);start=-1;}}return result;}

/** Builds the stage map from per-hop vocal levels (see wavLevels). */
export function performanceMap({levels,hop=HOP,duration},{bpm=null,beatOffset=0,source='vocal'}={}){
  const n=levels.length,floor=percentile(levels,.1),loud=percentile(levels,.95);
  if(!n||floor===null||!(loud-floor>12))return null;
  const threshold=Math.max(floor+10,loud-28),mask=Array.from(levels,value=>value>=threshold);
  // Close breaths between syllables, then drop clicks shorter than 0.2 s.
  for(const [a,b]of runs(mask.map(v=>!v)))if(a>0&&b<n&&(b-a)*hop<=.3)mask.fill(true,a,b);
  for(const [a,b]of runs(mask))if((b-a)*hop<.2)mask.fill(false,a,b);
  const voiced=runs(mask);if(!voiced.length)return null;
  const firstVocal=voiced[0][0]*hop,lastVocal=voiced.at(-1)[1]*hop;
  // A sustained note: one stretch that stays within 6 dB of its own peak for 0.9 s.
  const holds=[];let onsets=0,voicedSeconds=0;
  for(const [a,b]of voiced){
    voicedSeconds+=(b-a)*hop;
    for(let i=a+1;i<b;i++)if(levels[i]-Math.min(levels[i-1],levels[Math.max(a,i-2)])>6)onsets++;
    let start=a;
    while(start<b){
      let peak=levels[start],end=start+1;
      while(end<b){const next=Math.max(peak,levels[end]);if(levels[end]<next-6||levels[start]<next-6)break;peak=next;end++;}
      if((end-start)*hop>=.9&&holds.length<240)holds.push([round(start*hop),round(end*hop)]);
      start=Math.max(end,start+1);
    }
  }
  const tempo=Number.isFinite(bpm)&&bpm>=40&&bpm<=240,bar=tempo?240/bpm:2,origin=tempo&&Number.isFinite(beatOffset)?((beatOffset%bar)+bar)%bar:0;
  const bars=[];for(let start=origin-bar;start<duration;start+=bar){
    const a=Math.max(0,Math.floor(start/hop)),b=Math.min(n,Math.ceil((start+bar)/hop));if(b<=a)continue;
    let on=0,total=0;for(let i=a;i<b;i++)if(mask[i]){on++;total+=levels[i];}
    bars.push({start:Math.max(0,start),end:Math.min(duration,start+bar),ratio:on/(b-a),level:on?total/on:null});
  }
  const sung=bars.map(item=>item.ratio>=.2),first=sung.indexOf(true),last=sung.lastIndexOf(true);
  if(first<0)return null;
  for(const [index,item]of bars.entries())item.kind=index<first?'intro':index>last?'outro':sung[index]?'vocal':'gap';
  // Two or more silent bars inside the song are an instrumental break.
  for(const [a,b]of runs(bars.map(item=>item.kind==='gap')))for(let i=a;i<b;i++)bars[i].kind=(b-a>=2&&bars[b-1].end-bars[a].start>=3)?'interlude':'vocal';
  // Phrases of four bars: the louder ones read as chorus, the rest as verse.
  const phrases=[];for(let i=first;i<=last;i+=4){const members=bars.slice(i,Math.min(i+4,last+1)).filter(item=>item.kind==='vocal'&&item.level!==null);if(members.length)phrases.push({from:i,to:Math.min(i+4,last+1),level:members.reduce((s,item)=>s+item.level,0)/members.length});}
  const chorusLevel=percentile(phrases.map(p=>p.level),.6);
  for(const phrase of phrases){phrase.kind=phrases.length>=3&&phrase.level>=chorusLevel?'chorus':'verse';for(let i=phrase.from;i<phrase.to;i++)if(bars[i].kind==='vocal')bars[i].kind=phrase.kind;}
  // The climax is the loudest chorus phrase in the second half, with the chorus run around it.
  const late=phrases.filter(p=>p.kind==='chorus'&&bars[p.from].start>=duration*.5);
  if(late.length){
    const top=late.reduce((a,b)=>b.level>a.level?b:a);let from=top.from,to=top.to;
    for(const phrase of phrases){if(phrase.kind!=='chorus')continue;if(phrase.to===from)from=phrase.from;}
    for(const phrase of phrases){if(phrase.kind==='chorus'&&phrase.from===to)to=phrase.to;}
    for(let i=from;i<to;i++)if(bars[i].kind==='chorus')bars[i].kind='climax';
  }
  for(const item of bars)if(item.kind==='gap'||item.kind==='vocal')item.kind='verse';
  const sections=[];for(const item of bars){const previous=sections.at(-1);if(previous&&previous[2]===item.kind)previous[1]=round(item.end);else sections.push([round(item.start),round(item.end),item.kind]);}
  return {version:1,source,duration:round(duration),bpm:tempo?bpm:null,beatOffset:tempo?beatOffset:null,firstVocal:round(firstVocal),lastVocal:round(Math.min(lastVocal,duration)),sections,holds,
    features:{vocalShare:round(voicedSeconds/Math.max(1,duration)),holdShare:round(holds.reduce((s,[a,b])=>s+b-a,0)/Math.max(1,voicedSeconds)),onsetRate:round(onsets/Math.max(1,voicedSeconds))}};
}

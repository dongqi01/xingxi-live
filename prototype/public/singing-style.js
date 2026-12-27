// V27 singing styles and stage sections. The director and the OBS output must
// reach the same choice from data that survives the broadcast whitelist: the
// request tag in the song title, the song's stage map (served by the song API)
// and its tempo. Viewer wording only picks a style; it never selects a voice.
export const SINGING_STYLES=Object.freeze(['pop','gentle','lively','rap','lullaby']);
export const SINGING_STYLE_LABELS=Object.freeze({pop:'流行',gentle:'抒情版',lively:'欢快版',rap:'说唱版',lullaby:'晚安版'});
const TAGS=Object.freeze({gentle:'抒情版',lively:'欢快版',rap:'说唱版',lullaby:'晚安版'});
const EXCERPT_TAG='片段';
const WORDS=[
 ['lullaby',/晚安|哄睡|哄我睡|摇篮曲|催眠|睡前|助眠/u],
 ['rap',/rap|说唱|喊麦|freestyle|嘻哈|饶舌/iu],
 ['lively',/欢快|嗨一点|嗨歌|燃一点|蹦迪|动感/u],
 ['gentle',/抒情|温柔(?:版|(?:地|点|一点)?唱)|深情|慢慢唱/u],
];

/** Style words and an excerpt request in a song command. */
export function singingRequestOptions(text){
 const value=String(text||'').normalize('NFKC');
 const style=WORDS.find(([,pattern])=>pattern.test(value))?.[0]??null;
 const excerpt=/(?:唱|来)(?:一|个)?(?:段|小段)|副歌|片段|高潮(?:部分|那段)?/u.test(value);
 return {style,excerpt};
}
/** 观众是否主动要求「完整版 / 整首 / 全曲」。 */
export function isFullSongAsk(text){
 return /完整版|整首|全曲|唱完一整首/u.test(String(text||'').normalize('NFKC'));
}
/** Removes style words so "唱首晚安曲 稻香" still searches for 稻香. */
export function stripSingingWords(title){
 return String(title||'').replace(/(?:的)?(?:晚安|哄睡|摇篮|催眠|睡前|助眠|说唱|rap|喊麦|欢快|抒情|温柔|深情)(?:曲|版|一段|一下)?/giu,'').replace(/(?:的)?(?:副歌|片段|高潮部分|一小段|一段|完整版|整首|全曲)$/u,'').replace(/^[\s·,，:：的]+|[\s·,，:：的]+$/gu,'').trim();
}
export function singingTitle(title,{style=null,excerpt=false}={}){
 const tags=[TAGS[style],excerpt?EXCERPT_TAG:null].filter(Boolean);
 return tags.length?`${title} · ${tags.join(' · ')}`:title;
}
/** "稻香 · 晚安版 · 片段" -> {title:'稻香',style:'lullaby',excerpt:true}. */
export function parseSingingTitle(value){
 const parts=String(value||'').split(' · ');let style=null,excerpt=false;
 while(parts.length>1){
  const last=parts.at(-1),tagged=Object.entries(TAGS).find(([,tag])=>tag===last);
  if(tagged&&!style){style=tagged[0];parts.pop();}else if(last===EXCERPT_TAG&&!excerpt){excerpt=true;parts.pop();}else break;
 }
 return {title:parts.join(' · '),style,excerpt};
}

/**
 * Song-level style when the viewer did not ask for one. Tempo estimates often
 * double a ballad, so a map full of held notes and few syllables reads gentle.
 */
export function deriveSingingStyle({singingStyle,bpm,performance}={}){
 if(SINGING_STYLES.includes(singingStyle))return singingStyle;
 const f=performance?.features,tempo=Number.isFinite(bpm)&&bpm>=40&&bpm<=240?bpm:null;
 if(f&&f.holdShare>=.25&&f.onsetRate<2.6)return 'gentle';
 if(f&&f.onsetRate>=5.5)return 'rap';
 if(tempo!==null&&tempo<=88)return 'gentle';
 if(tempo!==null&&tempo>=112&&(!f||f.holdShare<.2))return 'lively';
 return 'pop';
}

/** Validates a stage map from the network before the samplers use it. */
export function normalizePerformanceMap(value){
  if(!value||typeof value!=='object'||value.version!==1||!Array.isArray(value.sections))return null;
  const number=(v,max=7200)=>Number.isFinite(v)&&v>=0&&v<=max?v:null;
  const duration=number(value.duration);if(!duration)return null;
  const kinds=new Set(['intro','verse','chorus','climax','interlude','outro']);
  const sections=value.sections.slice(0,400).filter(s=>Array.isArray(s)&&number(s[0])!==null&&number(s[1])!==null&&s[1]>s[0]&&kinds.has(s[2])).map(s=>[s[0],s[1],s[2]]);
  const holds=(Array.isArray(value.holds)?value.holds:[]).slice(0,240).filter(h=>Array.isArray(h)&&number(h[0])!==null&&number(h[1])!==null&&h[1]>h[0]).map(h=>[h[0],h[1]]);
  if(!sections.length)return null;
  const features=value.features&&typeof value.features==='object'?Object.fromEntries(['vocalShare','holdShare','onsetRate'].map(k=>[k,number(value.features[k],100)??0])):{vocalShare:0,holdShare:0,onsetRate:0};
  return {version:1,duration,bpm:number(value.bpm,240),firstVocal:number(value.firstVocal)??sections[0][0],lastVocal:number(value.lastVocal)??duration,sections,holds,features};
}

export function sectionAt(performance,time){
 const sections=performance?.sections;if(!Array.isArray(sections)||!sections.length)return null;
 let low=0,high=sections.length-1;
 while(low<=high){const mid=(low+high)>>1,[start,end]=sections[mid];if(time<start)high=mid-1;else if(time>=end)low=mid+1;else return sections[mid][2];}
 return time<sections[0][0]?'intro':'outro';
}
export function holdAt(performance,time,minimum=.9){
 const holds=performance?.holds;if(!Array.isArray(holds))return null;
 for(const hold of holds){if(hold[0]>time)break;if(time<hold[1]&&hold[1]-hold[0]>=minimum)return hold;}
 return null;
}
/**
 * "唱一段": the first chorus that leads into its own end, about 45–60 seconds,
 * snapped to the map. Without a map the middle of the song is used.
 */
// 2026-11-21 播主：「唱歌时间长了些阔以压短些」. A plain request (no 唱一段, no 完整版/整首) sings about SHORT_SONG_SECONDS: the verse
// leading into the first chorus, through that chorus. 「完整版」「整首」 still sing it all; 「唱一段」 stays 30–60 s (excerptRange).
// A song not much longer than that is sung whole.
export const SHORT_SONG_SECONDS=75; // 2026-11-21 播主「少而短」: 60–90 s
export function shortSongRange(performance,duration,target=SHORT_SONG_SECONDS){
 const total=Number.isFinite(duration)&&duration>0?duration:performance?.duration;if(!(total>0)||total<=target+15)return null;
 const sections=performance?.sections||[];
 const chorus=sections.find(s=>s[2]==='chorus'&&s[0]>=20)||sections.find(s=>s[2]==='chorus')||sections.find(s=>s[2]==='climax');
 let start=Math.max(0,total*.2);
 if(chorus){const verse=sections.filter(s=>s[2]==='verse'&&s[1]<=chorus[0]+.5).at(-1);start=verse&&chorus[0]-verse[0]<=45?verse[0]:Math.max(0,chorus[0]-30);}
 if(start<15)start=0; // close to the top: sing from the top
 let end=Math.min(total,start+target);
 const close=sections.find(s=>s[1]>=start+target-20&&s[1]<=start+target+25&&['chorus','climax'].includes(s[2]));
 if(close)end=Math.min(total,close[1]+1.5,start+90);
 return end-start>=45?{start:Math.round(start*100)/100,end:Math.round(end*100)/100}:null;
}
export function excerptRange(performance,duration){
 const total=Number.isFinite(duration)&&duration>0?duration:performance?.duration;if(!(total>0))return null;
 const sections=performance?.sections||[],length=Math.min(60,Math.max(30,total*.25));
 const chorus=sections.find(s=>s[2]==='chorus'&&s[0]>=8)||sections.find(s=>s[2]==='climax');
 let start=chorus?Math.max(0,chorus[0]-6):Math.max(0,total*.35);
 // Lead in from the start of the phrase before the chorus when it is close.
 const before=sections.filter(s=>s[1]<=chorus?.[0]&&s[2]==='verse').at(-1);
 if(before&&chorus&&chorus[0]-before[0]<=14)start=Math.max(0,before[0]);
 let end=Math.min(total,start+length);
 const close=sections.find(s=>s[1]>=start+40&&s[1]<=start+64&&['chorus','climax'].includes(s[2]));
 if(close)end=Math.min(total,close[1]+1.5);
 return end-start>=20?{start:Math.round(start*100)/100,end:Math.round(end*100)/100}:null;
}

// The OBS page has no audio: it asks the song API for the same stage map the
// director loaded, matched by song title and duration. Until it arrives both
// sides fall back to the tempo grid, so the first second may differ.
const maps=new Map(),RETRY_MS=10000;
export function rememberSongPerformance(title,duration,performance){maps.set(mapKey(parseSingingTitle(title).title,duration),{status:'ready',performance:normalizePerformanceMap(performance)});}
const mapKey=(title,duration)=>`${String(title||'').normalize('NFKC').trim()}|${Math.round((duration||0)*2)/2}`;
export function songPerformanceFor(title,duration,{fetcher=globalThis.fetch,now=Date.now}={}){
 const clean=parseSingingTitle(title).title;if(!clean||!(duration>0))return null;
 const key=mapKey(clean,duration),known=maps.get(key);
 if(known&&!(known.status==='failed'&&now()-known.at>RETRY_MS))return known.performance||null;
 if(typeof fetcher!=='function'||typeof location==='undefined')return null;
 maps.set(key,{status:'loading',performance:null,at:now()});
 Promise.resolve().then(()=>fetcher(`/api/songs/performance?title=${encodeURIComponent(clean)}&duration=${encodeURIComponent(duration)}`)).then(response=>response.ok?response.json():null)
  .then(value=>{const performance=normalizePerformanceMap(value?.map);maps.set(key,performance?{status:'ready',performance}:{status:'failed',performance:null,at:now()});},()=>maps.set(key,{status:'failed',performance:null,at:now()}));
 while(maps.size>24)maps.delete(maps.keys().next().value);
 return null;
}

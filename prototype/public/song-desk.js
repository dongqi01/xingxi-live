// V39 点歌台: a narrow sign on the right of the viewer page that says which song Ajing is learning, singing or has
// waiting. Three small parts: the director's state (createSongDesk: reads the request queue and the making jobs), the
// frame field's cleaning (deskFrameField: the same function runs on the director page and in lib/live-hub.mjs, so a
// second pass changes nothing) and the card (deskCardText, renderSongDeskCard).
// A song's name only ever comes from the title the server recognised, never from what the viewer typed.
import {isUnsafeName,nameInfo} from './speakable-name.js';

export const DESK_STAGES=Object.freeze(['find','listen','learn','tune']);
export const DESK_STATES=Object.freeze([...DESK_STAGES,'failed','unavailable','ready']);
// Four stages a quarter each; inside a stage the bar moves on the time a stage usually takes.
export const STAGE_SECONDS=Object.freeze({find:20,listen:8,learn:30,tune:6});
export const DESK_TITLE_MAX=16,CARD_TITLE_MAX=7,FAIL_HOLD_MS=3000,END_HOLD_MS=3000,FADE_MS=200,DESK_STALE_MS=180000;
export const SAFE_TITLE='一首歌';
const CONTROL=/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯]/g;
// A web address, a phone number or a chat account as a song title is somebody smuggling it onto the screen.
const CONTACT=/https?:|www\.|[a-z0-9-]+\.(?:com|cn|net|org|top|cc|xyz|io|me|tv|vip|site|link)\b|(?:^|\D)1[3-9]\d{9}(?:\D|$)|\d{7,}|微信|薇信|威信|vx|v信|wx\b|加我|扣扣|(?:^|[^a-z])qq(?:$|[^a-z])|\bq{1,2}\s*[:：]?\s*\d{5,}|@\w{3,}/iu;
const clip=(value,max)=>{const chars=Array.from(value);return chars.length>max?chars.slice(0,max-1).join('')+'…':value;};

/** A title that may stand on the screen: no controls, tags or lines, at most 16 characters, a contact or a rude word becomes 一首歌. */
export function deskTitle(value,max=DESK_TITLE_MAX){
  if(typeof value!=='string')return '';
  const plain=value.normalize('NFC').replace(CONTROL,' ').replace(/[<>]/g,'').replace(/\s+/gu,' ').trim();
  if(!plain)return '';
  if(CONTACT.test(plain.normalize('NFKC'))||isUnsafeName(plain))return SAFE_TITLE;
  return clip(plain,max);
}
const deskName=value=>{
  if(typeof value!=='string')return '';
  const plain=value.replace(CONTROL,' ').replace(/[<>]/g,'').replace(/\s+/gu,' ').trim();
  return plain&&!isUnsafeName(plain)&&!CONTACT.test(plain)?clip(plain,16):'';
};
const whole=(value,min,max)=>Number.isFinite(value)?Math.floor(Math.min(max,Math.max(min,value))):null;

/** Cleans the songDesk frame field to what the viewer page may draw; null when nothing is left. Running it twice changes nothing. */
export function deskFrameField(input){
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  let now=null,singing=null;
  const n=input.now;
  if(n&&typeof n==='object'&&!Array.isArray(n)&&DESK_STATES.includes(n.stage)){
    const eta=whole(n.etaSeconds,0,600),progress=Number.isFinite(n.progress)?Math.round(Math.min(1,Math.max(0,n.progress))*100)/100:null,by=deskName(n.by);
    now={title:deskTitle(n.title),stage:n.stage,...(eta!==null&&DESK_STAGES.includes(n.stage)?{etaSeconds:eta}:{}),...(progress!==null&&DESK_STAGES.includes(n.stage)?{progress}:{}),...(by?{by}:{})};
  }
  const s=input.singing;
  if(s&&typeof s==='object'&&!Array.isArray(s)){const by=deskName(s.by);singing={title:deskTitle(s.title),...(by?{by}:{})};}
  const next=(Array.isArray(input.next)?input.next:[]).filter(item=>item&&typeof item==='object').slice(0,2).map(item=>({title:deskTitle(item.title)}));
  const more=whole(input.more,0,99)||0;
  return now||singing||next.length||more?{now,singing,next,more}:null;
}

// Where the bar stands: the finished stages and how far into this one it is.
export function stageProgress(stage,sinceMs){
  const index=DESK_STAGES.indexOf(stage);if(index<0)return 0;
  const within=Math.min(.95,Math.max(0,sinceMs/1000)/STAGE_SECONDS[stage]);
  return Math.round((index+within)/DESK_STAGES.length*100)/100;
}
/** What the server's job status means for the sign. */
export function stageOfJob(status){
  if(['searching','downloading','verifying','resolving'].includes(status))return 'find';
  if(status==='converting'||status==='generating')return 'learn';
  if(status==='mixing'||status==='lyrics')return 'tune'; // 2026-11-21: lyrics are made before she sings a new song
  return 'listen'; // queued, preparing, separating: the making has not got past listening to the original
}
export const STAGE_LABEL=Object.freeze({find:'找歌中',listen:'听原唱',learn:'学唱中',tune:'调音中'});

// One line of progress per song, once it has been in the making for CHIME_AFTER_MS: due(id) is true once.
export const CHIME_AFTER_MS=25000;
export function createProgressChime({now=Date.now,after=CHIME_AFTER_MS}={}){
  const since=new Map(),told=new Set();
  return {
    note(id){if(!id||since.has(id))return;since.set(id,now());while(since.size>200)since.delete(since.keys().next().value);},
    due(id){if(!id||told.has(id)||!since.has(id)||now()-since.get(id)<after)return false;told.add(id);while(told.size>200)told.delete(told.values().next().value);return true;},
  };
}

const MAKING=new Set(['resolving','generating','preparing','waiting-for-render']);
const WAITING=new Set([...MAKING,'queued']);
const ROOM_OWN=/^local:(?:节目单|点赞目标|投票结果|献舞|下班|生日)/u;
const NOT_A_VIEWER=/^(?:本地海友|观众|海友|导演|本地输入)$/u;

/**
 * The director's sign state. update(requests, info) is called on every frame: requests are the song queue's entries
 * (with viewerKey), info maps a request id to what the making job last said ({status,title,etaSeconds,at}).
 */
export function createSongDesk({now=Date.now,staleMs=DESK_STALE_MS}={}){
  const seen=new Set(),stages=new Map(),etas=new Map(),failures=new Map(),waitingSince=new Map();let held=null,lastSinging=null,declined=null;
  const byOf=entry=>{
    if(ROOM_OWN.test(String(entry.viewerKey||''))||/^献给/u.test(entry.displayName||'')||NOT_A_VIEWER.test(String(entry.displayName||'').trim()))return '';
    return nameInfo(entry.displayName).say||'';
  };
  const titleOf=(entry,job)=>deskTitle(entry.song?.title||job?.title||'');
  function update(requests=[],info=new Map()){
    const time=now(),list=requests.filter(entry=>entry&&!['removed','merged'].includes(entry.status));
    for(const entry of list){
      if(WAITING.has(entry.status)||['starting','playing'].includes(entry.status))seen.add(entry.requestId);
      else if(['unavailable','failed'].includes(entry.status)&&seen.has(entry.requestId)&&!failures.has(entry.requestId))failures.set(entry.requestId,{title:titleOf(entry,info.get?.(entry.requestId)),at:time});
    }
    for(const [id,failure] of failures)if(time-failure.at>=FAIL_HOLD_MS)failures.set(id,{...failure,gone:true});
    const singingEntry=list.find(entry=>['starting','playing'].includes(entry.status));
    const rawWaiting=list.filter(entry=>WAITING.has(entry.status)&&entry!==singingEntry);
    for(const entry of rawWaiting){
      const bucket=MAKING.has(entry.status)?'making':'queued',wKey=`${entry.requestId}|${bucket}`;
      if(bucket==='queued'&&singingEntry)waitingSince.set(wKey,time);
      else if(!waitingSince.has(wKey))waitingSince.set(wKey,time);
    }
    while(waitingSince.size>120)waitingSince.delete(waitingSince.keys().next().value);
    const waiting=rawWaiting.filter(entry=>{
      const bucket=MAKING.has(entry.status)?'making':'queued',since=waitingSince.get(`${entry.requestId}|${bucket}`)??time;
      return !(Number.isFinite(staleMs)&&staleMs>0&&time-since>=staleMs);
    });
    const making=waiting.filter(entry=>MAKING.has(entry.status));
    let current=null;
    const failure=[...failures.values()].find(item=>!item.gone);
    if(declined&&time<declined.until)current={stage:'unavailable',title:'',by:declined.by};
    else if(failure)current={title:failure.title,stage:'failed'};
    else if(!singingEntry&&making.length){
      const entry=making[0],job=info.get?.(entry.requestId),stage=stageOfJob(job?.status||entry.status),key=`${entry.requestId}|${stage}`;
      if(!stages.has(key))stages.set(key,time);while(stages.size>60)stages.delete(stages.keys().next().value);
      const rawEta=Number.isFinite(job?.etaSeconds)?Math.max(0,Math.ceil(job.etaSeconds-(time-(job.at||time))/1000)):null,prevEta=etas.get(key);
      const eta=rawEta===null?null:prevEta!==undefined&&rawEta<=prevEta+2?Math.min(prevEta,rawEta):rawEta,by=byOf(entry);
      if(eta===null)etas.delete(key);else{etas.set(key,eta);while(etas.size>60)etas.delete(etas.keys().next().value);}
      current={title:titleOf(entry,job),stage,...(eta!==null?{etaSeconds:eta}:{}),progress:stageProgress(stage,time-stages.get(key)),...(by?{by}:{})};
    }else if(!singingEntry&&!making.length&&waiting.length){const readyBy=byOf(waiting[0]);current={title:titleOf(waiting[0],info.get?.(waiting[0].requestId)),stage:'ready',...(readyBy?{by:readyBy}:{})};}
    const singing=singingEntry?{title:titleOf(singingEntry,null),...(byOf(singingEntry)?{by:byOf(singingEntry)}:{})}:null;
    // What waits behind: every song that is neither the one on the sign nor being sung.
    const behind=waiting.filter(entry=>!(current&&current.stage!=='failed'&&current.stage!=='ready'&&entry===making[0])&&!(current?.stage==='ready'&&entry===waiting[0]));
    const next=behind.slice(0,2).map(entry=>({title:titleOf(entry,info.get?.(entry.requestId))})),more=Math.max(0,behind.length-2);
    const frame=deskFrameField({now:current,singing,next,more});
    if(frame){held=null;lastSinging=singing;return frame;}
    // Nothing left: the sign stays three seconds after a song was sung to its end, then goes.
    if(lastSinging&&!held)held={frame:deskFrameField({now:null,singing:lastSinging,next:[],more:0}),until:time+END_HOLD_MS};
    lastSinging=null;
    if(held&&time<held.until)return held.frame;
    held=null;return null;
  }
  return {update,unavailable(message){declined={by:byOf(message),until:now()+6000};},reset(){seen.clear();stages.clear();etas.clear();failures.clear();waitingSince.clear();held=null;lastSinging=null;declined=null;}};
}

const sung=title=>title?`《${title}》`:'';
const shown=title=>{const chars=Array.from(title||'');return chars.length>CARD_TITLE_MAX?chars.slice(0,CARD_TITLE_MAX-1).join('')+'…':title;};
const shortTag=(value,max=5)=>{const chars=Array.from(value||'');return chars.length>max?chars.slice(0,max-1).join('')+'…':value||'';};
/** What the sign says, from a cleaned songDesk field: {main, parts, stage, eta, wait, sub, progress, failed}; null when it is not shown. parts is main in the columns it is drawn in, right column first. */
export function deskCardText(desk){
  const field=deskFrameField(desk);if(!field)return null;
  const waiting=field.next.length+field.more,wait=waiting>0?`排队 ${waiting}`:'';
  const nextTitle=field.next[0]?.title?shortTag(field.next[0].title,5):'';
  const requester=shortTag(field.singing?.by||field.now?.by||'',5);
  const sub=field.now?.stage==='unavailable'||field.now?.stage==='failed'?'':nextTitle?`下首《${nextTitle}》`:requester?`@${requester}`:'';
  if(field.now?.stage==='unavailable'){
    const who=shown(field.now.by)||'这次点歌';
    return {main:`${who}这首暂缺`,parts:[who,'这首暂缺'],stage:'unavailable',eta:'发歌单',wait,sub:'',progress:null,failed:true};
  }
  const name=shown(field.now?.stage==='failed'?field.now.title:field.singing?.title||field.now?.title||'');
  if(field.now?.stage==='failed')return {main:`${name?sung(name):'这首'}没学会`,parts:[name?sung(name):'这首','没学会'],stage:'failed',eta:'',wait,sub:'',progress:null,failed:true};
  if(field.singing)return {main:`正在唱${sung(shown(field.singing.title)||SAFE_TITLE)}`,parts:['正在唱',sung(shown(field.singing.title)||SAFE_TITLE)],stage:'singing',eta:'',wait,sub,progress:null,failed:false};
  const current=field.now;
  if(!current)return {main:'',parts:['',''],stage:'queued',eta:'',wait,sub:'',progress:null,failed:false};
  if(current.stage==='ready')return {main:`即将唱${sung(name||SAFE_TITLE)}`,parts:['即将唱',sung(name||SAFE_TITLE)],stage:'ready',eta:'',wait,sub,progress:null,failed:false};
  return {main:current.title?`正在学${sung(name)}`:'正在找歌',parts:current.title?['正在学',sung(name)]:['正在找歌',''],stage:current.stage,stageLabel:STAGE_LABEL[current.stage],eta:Number.isFinite(current.etaSeconds)&&current.etaSeconds>0?`约 ${current.etaSeconds} 秒`:'',wait,sub,progress:current.progress??0,failed:false};
}

const node=(doc,tag,className,text)=>{const el=doc.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;};
/** Creates, updates or removes the sign; returns the card or null. It fades in and out over FADE_MS. */
export function renderSongDeskCard(container,desk,card=null,{setTimer=setTimeout}={}){
  if(!container)return null;
  const text=deskCardText(desk);
  if(!text||!text.main){
    if(card){card.classList?.add('is-out');const leaving=card;setTimer(()=>leaving.remove(),FADE_MS);}
    container.classList?.toggle('has-song-desk',false);return null;
  }
  const doc=container.ownerDocument;
  if(!card||!card.isConnected||card.classList.contains('is-out')){
    card=node(doc,'section','stage-songdesk');card.setAttribute('aria-live','polite');
    const mark=node(doc,'p','stage-songdesk-mark');mark.append(node(doc,'b','','♪'),node(doc,'span','','点歌'));
    const bar=node(doc,'i','stage-songdesk-bar');bar.append(node(doc,'i'));
    const main=node(doc,'p','stage-songdesk-main');main.append(node(doc,'span','stage-songdesk-lead'),node(doc,'span','stage-songdesk-name'));
    card.append(mark,bar,main,node(doc,'p','stage-songdesk-eta'),node(doc,'p','stage-songdesk-wait'),node(doc,'p','stage-songdesk-sub'));
    container.append(card);
  }
  const [,bar,main,eta,wait,sub]=card.children;
  card.dataset.stage=text.stage;
  const [lead,name]=main.children;lead.textContent=text.parts[0];name.textContent=text.parts[1];name.hidden=!text.parts[1];
  eta.textContent=text.eta;eta.hidden=!text.eta;wait.textContent=text.wait;wait.hidden=!text.wait;
  if(sub){sub.textContent=text.sub||'';sub.hidden=!text.sub;}
  bar.hidden=text.progress===null;if(text.progress!==null)bar.firstChild.style.height=`${Math.round(text.progress*100)}%`;
  card.title=text.stageLabel||'';
  container.classList?.toggle('has-song-desk',true);
  return card;
}

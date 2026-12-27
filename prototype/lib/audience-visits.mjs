// Regular viewers (plan 2026-11-05: "记住老观众"): one visit per viewer per day,
// kept on this machine only (nicknames are real viewer data, so the file is
// git-ignored). The page uses the count to greet a returning viewer by name.
import fs from 'node:fs';
import path from 'node:path';
import {maskContact} from './live-log.mjs';
import {MINOR_HINT} from '../public/wage-board.js';
import {FACT_PRIVATE} from './reply-style.mjs';

const MAX_VIEWERS=20000;
const clean=value=>String(value??'').normalize('NFKC').replace(/[^\p{L}\p{N}_·]/gu,'').slice(0,12);
const cleanTurnText=(value,max)=>maskContact(String(value??'').normalize('NFKC').replace(/[\u0000-\u001f\u007f<>【】「」]/gu,' ').replace(/\s+/gu,' ').trim()).slice(0,max);
const formatGiftCounts=map=>Object.entries(map||{}).filter(([g,n])=>g&&n>0).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([g,n])=>n>1?`${g}×${n}`:g);
// Small things a viewer told her about themself (V29 "记住你的事", from factNotes):
// one per kind and four at most, the oldest dropped first. What keeps someone busy
// goes stale after two weeks, the rest after two months. One is brought up a day,
// only from an earlier day, and then rests for a week. Earlier kinds come first
// when two were told the same day: being busy dates fastest, a city the least.
const FACT_KINDS=['busy','pet','hobby','job','school','city'],MAX_FACTS=4,FACT_REST_DAYS=7;
const FACT_DAYS={busy:14};
export const SAME_DAY_RETURN_MS=2*3600*1000;

export function createAudienceVisits({file,now=()=>Date.now(),day=at=>new Date(at+8*3600000).toISOString().slice(0,10)}={}){
  let viewers=new Map(),dirty=false;
  try{const saved=JSON.parse(fs.readFileSync(file,'utf8'));for(const [key,value] of Object.entries(saved.viewers||{}))viewers.set(key,value);}catch{}
  function save(){if(!dirty||!file)return;dirty=false;fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify({version:1,viewers:Object.fromEntries(viewers)}));fs.renameSync(temp,file);}
  const ago=days=>day(now()-days*86400000);
  const fresh=fact=>typeof fact?.day==='string'&&fact.day>=ago(FACT_DAYS[fact.kind]??60);
  const sameDayReady=(itemDay,at,today,time)=>itemDay===today&&Number.isFinite(at)&&time-at>=SAME_DAY_RETURN_MS;
  return {
    /** Records today's visit; returns {visits, firstDay, lastDay, returning, sameDayReturn?} with lastDay before today's. */
    visit({viewerKey,name}){
      if(typeof viewerKey!=='string'||!/^[A-Za-z0-9:_-]{4,120}$/.test(viewerKey))throw Object.assign(new Error('观众标识无效'),{status:400,code:'INVALID_VIEWER'});
      const time=now(),today=day(time),record=viewers.get(viewerKey)||{visits:0,firstDay:today,lastDay:null,name:''};
      const previous=record.lastDay,prevSeenAt=Number.isFinite(record.lastSeenAt)?record.lastSeenAt:null;
      const sameDayReturn=previous===today&&prevSeenAt!==null&&time-prevSeenAt>=SAME_DAY_RETURN_MS;
      if(previous!==today){record.visits++;record.lastDay=today;dirty=true;}
      if(record.lastSeenAt!==time){record.lastSeenAt=time;dirty=true;}
      const nickname=clean(name);if(nickname&&nickname!==record.name){record.name=nickname;dirty=true;}
      viewers.delete(viewerKey);viewers.set(viewerKey,record);
      while(viewers.size>MAX_VIEWERS)viewers.delete(viewers.keys().next().value);
      save();
      return {visits:record.visits,firstDay:record.firstDay,lastDay:previous,returning:!!previous&&previous!==today,...(sameDayReturn?{sameDayReturn:true}:{})};
    },
    /**
     * The visit record without recording a visit: {visits, firstDay, lastDay, notes, facts}
     * or null. notes are plans the viewer mentioned on an earlier day (within two
     * weeks) or an earlier session ≥2h ago today, so she can ask how the interview went.
     * facts are the small things that may be brought up today, the one to use first at the front ([] once one was).
     */
    lookup(viewerKey){
      const record=typeof viewerKey==='string'?viewers.get(viewerKey):null;if(!record)return null;
      const time=now(),today=day(time),since=day(time-14*86400000),rested=ago(FACT_REST_DAYS);
      const notes=record.recalled===today?[]:(record.notes||[]).filter(note=>!note.asked&&(note.day<today||sameDayReady(note.day,record.noteAt?.[note.text],today,time))&&note.day>=since).map(note=>({...note}));
      // Never brought up before goes first, then the one told most recently.
      const facts=record.recalled===today?[]:(record.facts||[]).filter(fact=>(fact.day<today||sameDayReady(fact.day,record.factAt?.[fact.kind],today,time))&&fresh(fact)&&!(fact.used>rested))
        .sort((a,b)=>(a.used||'').localeCompare(b.used||'')||b.day.localeCompare(a.day)||FACT_KINDS.indexOf(a.kind)-FACT_KINDS.indexOf(b.kind)).map(fact=>({...fact}));
      return {visits:record.visits,firstDay:record.firstDay,lastDay:record.lastDay,notes,facts};
    },
    /** After she has asked about earlier plans once, they are not raised again (and nothing else is brought up that day). */
    askedAbout(viewerKey){
      const record=typeof viewerKey==='string'?viewers.get(viewerKey):null;if(!record?.notes?.length)return false;
      const time=now(),today=day(time);let changed=false;
      for(const note of record.notes)if(!note.asked&&(note.day<today||sameDayReady(note.day,record.noteAt?.[note.text],today,time))){note.asked=true;changed=true;}
      if(changed){record.recalled=today;dirty=true;save();}return changed;
    },
    /** After she has brought up a small thing, it rests for a week and nothing else is brought up today. */
    factUsed(viewerKey,kind){
      const record=typeof viewerKey==='string'?viewers.get(viewerKey):null,fact=record?.facts?.find(item=>item.kind===kind);if(!fact)return false;
      const today=day(now());fact.used=today;record.recalled=today;dirty=true;save();return true;
    },
    /** Keeps a small thing the viewer said about themself ({kind, label, name?}); the same kind is replaced. */
    rememberFact(viewerKey,fact){
      const kind=FACT_KINDS.includes(fact?.kind)?fact.kind:null,label=String(fact?.label??'').normalize('NFKC').replace(/[^\p{L}\p{N}《》·]/gu,'').slice(0,16),name=String(fact?.name??'').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'').slice(0,10);
      if(typeof viewerKey!=='string'||!/^[A-Za-z0-9:_-]{4,120}$/.test(viewerKey)||!kind||!label)return false;
      const time=now(),today=day(time),record=viewers.get(viewerKey)||{visits:0,firstDay:today,lastDay:null,name:''};
      const kept=(record.facts||[]).filter(fresh),same=kept.find(item=>item.kind===kind&&item.label===label&&(item.name||'')===name);
      // Saying the same thing again does not bring it back before its week of rest is over.
      record.facts=[...kept.filter(item=>item.kind!==kind),{kind,label,...(name?{name}:{}),day:today,...(same?.used?{used:same.used}:{})}].slice(-MAX_FACTS);
      const nextFactAt={...(record.factAt||{})};for(const k of Object.keys(nextFactAt))if(!record.facts.some(item=>item.kind===k))delete nextFactAt[k];
      nextFactAt[kind]=time;record.factAt=nextFactAt;
      viewers.delete(viewerKey);viewers.set(viewerKey,record);while(viewers.size>MAX_VIEWERS)viewers.delete(viewers.keys().next().value);
      dirty=true;save();return true;
    },
    /** Keeps a short note of an upcoming event the viewer mentioned (at most three, latest wins). */
    remember(viewerKey,note){
      const text=String(note??'').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'').slice(0,12);
      if(typeof viewerKey!=='string'||!/^[A-Za-z0-9:_-]{4,120}$/.test(viewerKey)||!text)return false;
      const time=now(),today=day(time),record=viewers.get(viewerKey)||{visits:0,firstDay:today,lastDay:null,name:''};
      record.notes=[...(record.notes||[]).filter(item=>item.text!==text),{text,day:today}].slice(-3);
      const nextNoteAt={...(record.noteAt||{})};for(const k of Object.keys(nextNoteAt))if(!record.notes.some(item=>item.text===k))delete nextNoteAt[k];
      nextNoteAt[text]=time;record.noteAt=nextNoteAt;
      viewers.delete(viewerKey);viewers.set(viewerKey,record);while(viewers.size>MAX_VIEWERS)viewers.delete(viewers.keys().next().value);
      dirty=true;save();return true;
    },
    /**
     * V50 跨场互动记忆：按场次（streamId）记录观众的互动次数与最近几轮对话/礼物摘要，
     * 供下一场进房时识别「上次直播间互动过 3 次以上」的熟人并带上上下文打招呼。
     */
    recordStreamTurn(viewerKey,{streamId='',eventId='',name='',kind='comment',text='',reply='',gift='',count=1,increment=true}={}){
      if(typeof viewerKey!=='string'||!/^[A-Za-z0-9:_-]{4,120}$/.test(viewerKey)||viewerKey.startsWith('anonymous:')||viewerKey.startsWith('local:'))return false;
      const time=now(),today=day(time),sid=String(streamId||today).slice(0,64),eid=String(eventId||'').trim().slice(0,80);
      const record=viewers.get(viewerKey)||{visits:0,firstDay:today,lastDay:null,name:''};
      if(kind==='comment'&&MINOR_HINT.test(String(text??''))){record.minor=true;dirty=true;save();return false;}
      if(record.minor)return false;
      const nickname=clean(name);if(nickname&&nickname!==record.name)record.name=nickname;
      const streams=Array.isArray(record.streams)?[...record.streams]:[];
      let bucket=streams.find(s=>s&&s.id===sid);
      if(!bucket){bucket={id:sid,day:today,at:time,interactions:0,turns:[],gifts:{},seenIds:[]};streams.push(bucket);}
      bucket.at=time;bucket.day=today;
      const seenIds=Array.isArray(bucket.seenIds)?bucket.seenIds:[];
      const alreadyCounted=Boolean(eid&&seenIds.includes(eid));
      if(eid&&!alreadyCounted){seenIds.push(eid);while(seenIds.length>24)seenIds.shift();bucket.seenIds=seenIds;}
      if(increment&&!alreadyCounted)bucket.interactions=Math.min(9999,(bucket.interactions||0)+1);
      if(kind==='comment'){
        // 2026-11-16: 「我在杭州看病，好难受」 was written to disk word for word. Health, money, family loss and break-ups
        // stay in this show's memory only; the saved record keeps that they talked, not what about.
        const privateTalk=FACT_PRIVATE.test(String(text??''));
        const q=privateTalk?'（私事，未记录）':cleanTurnText(text,48),a=privateTalk?'':cleanTurnText(reply,60);
        if(q){
          const matchIdx=a?bucket.turns.findLastIndex(t=>t.q===q&&!t.a):-1;
          if(matchIdx>=0)bucket.turns[matchIdx]={q,a};
          else if(!alreadyCounted||a)bucket.turns=[...bucket.turns.filter(t=>!(t.q===q&&!t.a&&a)),{q,...(a?{a}:{}) }].slice(-6);
        }
      }else if(kind==='gift'){
        const g=clean(gift);
        if(g&&!alreadyCounted){
          bucket.gifts={...(bucket.gifts||{})};
          bucket.gifts[g]=Math.min(99999,(bucket.gifts[g]||0)+Math.max(1,Math.floor(Number(count)||1)));
          const keys=Object.keys(bucket.gifts);while(keys.length>4)delete bucket.gifts[keys.shift()];
        }
      }
      record.streams=streams.slice(-3);
      viewers.delete(viewerKey);viewers.set(viewerKey,record);while(viewers.size>MAX_VIEWERS)viewers.delete(viewers.keys().next().value);
      dirty=true;save();return true;
    },
    /** Returns {interactions, turns, gifts, day} if the viewer interacted >= minInteractions times in their previous stream. */
    previousStreamRegular(viewerKey,{streamId='',minInteractions=3}={}){
      const record=typeof viewerKey==='string'?viewers.get(viewerKey):null;
      if(!record||record.minor||!Array.isArray(record.streams)||!record.streams.length)return null;
      const time=now(),today=day(time),sid=String(streamId||'').slice(0,64);
      const candidates=record.streams.filter(s=>{
        if(!s||!Number.isFinite(s.interactions)||s.interactions<=0)return false;
        if(sid)return s.id!==sid;
        return s.day<today||sameDayReady(s.day,s.at,today,time);
      });
      const prev=candidates.at(-1);
      if(!prev||prev.interactions<minInteractions)return null;
      return {
        interactions:prev.interactions,
        turns:Array.isArray(prev.turns)?prev.turns.slice(-5).map(t=>({q:t.q,...(t.a?{a:t.a}:{}) })):[],
        gifts:formatGiftCounts(prev.gifts),
        day:prev.day,
      };
    },
    size:()=>viewers.size,
  };
}

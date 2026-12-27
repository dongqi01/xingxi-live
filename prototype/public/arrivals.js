// 进场被看见 (2026-11-10, Beijing time; operator: 「阔以，按这个顺序依次都去做」, item 4). The spoken welcome
// (audience-greeter.js) needs a quiet room and names three viewers every 25 seconds, so in a busy room most people who
// come in are never named. Every arrival now also shows on the stage's hint line for a few seconds, without a word
// said: 「欢迎 小林、阿杰 等 5 位 · 发句话，阿鲸点名回你」. Names are the ones she would say (speakable-name.js): a
// default or unsayable nickname is counted, never shown.
import {nameInfo} from './speakable-name.js';

/**
 * push(event): an enter event; one welcome per viewer per show.
 * snapshot(): {serial, names, count} while a welcome is on screen, else null. A welcome stays `holdMs`; arrivals during
 * it wait for the next one, which follows after `gapMs`; one that waited longer than `staleMs` is dropped.
 */
export function createArrivals({now=()=>Date.now(),holdMs=4500,gapMs=1200,staleMs=20000,maxNames=3,maxWaiting=60,maxSeen=5000}={}){
  const seen=new Set();let waiting=[],shown=null,serial=0;
  function push(event){
    if(event?.type!=='enter')return false;
    const nickname=String(event.user?.nickname??event.user?.name??'').slice(0,80),key=String(event.viewerKey??event.user?.id??nickname);
    if(!key||seen.has(key))return false;
    if(seen.size>=maxSeen)seen.delete(seen.values().next().value);
    seen.add(key);
    const info=nameInfo(nickname);
    waiting.push({say:info.kind==='name'?info.say:'',at:now()});
    if(waiting.length>maxWaiting)waiting=waiting.slice(-maxWaiting);
    return true;
  }
  function snapshot(){
    const at=now();
    if(shown&&at-shown.at<holdMs)return {serial:shown.serial,names:[...shown.names],count:shown.count};
    if(shown&&at-shown.at<holdMs+gapMs)return null;
    waiting=waiting.filter(item=>at-item.at<=staleMs);
    if(!waiting.length){shown=null;return null;}
    const names=[...new Set(waiting.map(item=>item.say).filter(Boolean))].slice(0,maxNames);
    shown={serial:++serial,names,count:waiting.length,at};waiting=[];
    return {serial:shown.serial,names:[...names],count:shown.count};
  }
  return {push,snapshot};
}

const COUNT=['','一','两','三','四','五','六','七','八','九'];
/** The hint line for a welcome on screen, or '' when there is none. */
export function arrivalLine(state){
  if(!state||!(state.count>0)||!Array.isArray(state.names))return '';
  const names=state.names.filter(name=>typeof name==='string'&&name.trim()).slice(0,3),count=Math.max(names.length,Math.floor(state.count)),rest=count-names.length;
  const who=names.length?`${names.join('、')}${rest>0?` 等 ${count} 位`:''}`:`新来的${COUNT[count]||count}位海友`;
  return `欢迎 ${who} · 发句话，阿鲸点名回你`;
}

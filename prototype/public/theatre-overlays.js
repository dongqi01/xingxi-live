// What the viewer page lays over a dance film: the change of stage when the dancer comes on and
// goes off, and a banner so that someone who sends a gift during a film still sees it land.
// Both stay between 10% and 70% of the height, clear of Douyin's top bar and comment stream.
import {filmPerformerName} from './dance-film-policy.js';
const SHOWING=new Set(['loading','ready','starting','playing','waiting','paused']);
export const CURTAIN_MS=1100;
// 才艺片段不拉幕：进出各用约 250 毫秒的淡入淡出。
export const CLIP_FADE_MS=250;

/**
 * 才艺片段的淡入淡出。`state` 是上次看到的片段的 playbackId。
 * 一条片段开始（或接着另一条）淡入；离开片段（回聊天或换节目）淡出；中途打开页面不淡。
 */
export function nextClipFade(state,frame,isClip){
 const theatre=frame?.programme==='theatre'?frame.theatre:null;
 if(theatre?.id&&isClip(theatre.id)&&SHOWING.has(theatre.state)){
  if(theatre.playbackId===state)return {state,fade:null};
  return {state:theatre.playbackId,fade:theatre.currentTime>2?null:'in'};
 }
 if(frame?.programme==='theatre')return {state:theatre?.id?null:state,fade:null};
 return {state:null,fade:state?'out':null};
}

/**
 * The next curtain for this frame. `state` keeps the playback id and its performer's name. A film that
 * follows a film brings the dancer on again; a film followed by another programme, or the page
 * opening part way through a film, shows nothing.
 */
export function nextCurtain(state,frame,isFilm){
 const theatre=frame?.programme==='theatre'?frame.theatre:null;
 const film=theatre?.id&&isFilm(theatre.id);
 if(film&&SHOWING.has(theatre.state)){
  if(theatre.playbackId===state?.playbackId)return {state,cue:null};
  const name=filmPerformerName(film);
  return {state:{playbackId:theatre.playbackId,name},cue:theatre.currentTime>2?null:{kind:'in',title:`${name}登台`,detail:theatre.credit||theatre.title||''}};
 }
 if(frame?.programme==='theatre'){
  // A stopped film clears its id for a moment before the programme changes.
  return {state:theatre?.id&&theatre.playbackId!==state?.playbackId?null:state,cue:null};
 }
 return {state:null,cue:state?{kind:'out',title:state.name==='阿鲸'?'阿鲸收工':'汐姐下班',detail:state.name==='阿鲸'?'回信时间':'阿鲸回来了'}:null};
}

export function mountTheatreOverlays(root,{isFilm,isClip=()=>false,setTimer=setTimeout,clearTimer=clearTimeout}){
 const element=(className,inner='')=>{const node=document.createElement('div');node.className=className;node.hidden=true;node.innerHTML=inner;root.append(node);return node;};
 const curtain=element('film-curtain','<strong></strong><small></small>'),banner=element('theatre-gift-banner');
 const fader=element('stage-clip-fade');
 let film=null,clipState=null,timer=null,fadeTimer=null,bannerSerial=null;
 function showFade(kind){
  clearTimer(fadeTimer);fader.hidden=true;fader.dataset.kind=kind;
  void fader.offsetWidth;fader.hidden=false;
  fadeTimer=setTimer(()=>{fader.hidden=true;},CLIP_FADE_MS);
 }
 function showCurtain({kind,title,detail}){
  clearTimer(timer);curtain.hidden=true;curtain.dataset.kind=kind;
  curtain.querySelector('strong').textContent=title;curtain.querySelector('small').textContent=detail;
  // Hidden for one layout, so the same animation runs again for a film right after a film.
  void curtain.offsetWidth;curtain.hidden=false;
  timer=setTimer(()=>{curtain.hidden=true;},CURTAIN_MS);
 }
 return {
  render(frame){
   const next=nextCurtain(film,frame,isFilm);film=next.state;if(next.cue)showCurtain(next.cue);
   const fade=nextClipFade(clipState,frame,isClip);clipState=fade.state;if(fade.fade)showFade(fade.fade);
   const gift=frame?.programme==='theatre'?frame.giftBanner:null;
   if(!gift){banner.hidden=true;bannerSerial=null;return;}
   if(gift.serial!==bannerSerial){bannerSerial=gift.serial;banner.textContent=gift.text;}
   banner.hidden=false;
  },
  clear(){clearTimer(timer);clearTimer(fadeTimer);fader.hidden=true;clipState=null;film=null;bannerSerial=null;curtain.hidden=true;banner.hidden=true;},
 };
}

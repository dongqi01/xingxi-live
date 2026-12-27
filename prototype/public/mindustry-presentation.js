/** Presentation reads real observer snapshots, never infers from video pixels. */
export function mindustryPresentation(telemetry){
 const s=telemetry?.connected===true?telemetry.state:null;
 if(!s||s.source!=='mindustry-mod')return null;
 const wave=Number.isInteger(s.wave)?s.wave:null;
 const health=Number.isFinite(s.core?.ratio)?Math.round(s.core.ratio*100):null;
 const status=s.status==='menu'?'等待进入战局':s.status==='paused'?'战局已暂停':s.status==='game-over'?(s.won===true?'防守成功':s.won===false?'基地失守':'本局结束'):health!==null&&health<=30?'基地告急':wave?'第 '+wave+' 波进行中':'正在建设防线';
 return {title:'阿鲸基地保卫战',status,objective:s.status==='menu'?'进入一张地图，军师团准备出发':`${s.mapName||'当前地图'}${health===null?'':` · 基地 ${health}%`}${s.status==='playing'&&Number.isFinite(s.waveTimeSeconds)?` · 下一波 ${Math.ceil(s.waveTimeSeconds)}s`:''}`,sourceLabel:'Mindustry · 实时游戏状态',tone:s.status==='playing'&&health!==null&&health<=30?'crisis':'calm'};
}

// Lighting scenes for dance films. A film is a dancer on a transparent background: the output page draws the room and
// these lights behind her, so the director can change or switch them off while the film plays. A new scene is one entry
// here and no film has to be made again. Only the lights follow the music, and the room stays still, so nothing strobes.
// `beams` is the look the user scored 90; flow_dance.py bakes the same numbers into the film meant for short videos.
const beam=(origin,base,sweep,hz,phase,spread,colour)=>Object.freeze({origin,base,sweep,hz,phase,spread,colour:Object.freeze(colour)});
const scene=value=>Object.freeze({...value,dim:Object.freeze({...value.dim,tint:Object.freeze(value.dim.tint)}),floor:Object.freeze(value.floor),beams:Object.freeze(value.beams),bokeh:value.bokeh?Object.freeze(value.bokeh):null});

export const STAGE_LIGHT_SCENES=Object.freeze([
 scene({id:'beams',label:'舞台光束',note:'蓝紫粉光束来回扫，随节拍变亮',dim:{base:.30,saturated:.45,tint:[.80,.86,1.12]},level:[.26,.34],floor:{colour:[.78,.86,1],level:[.20,.22]},beams:[
  beam(.10,16,13,.21,0,7,[.25,.75,1]),beam(.34,5,10,.17,1.7,6,[.62,.40,1]),beam(.66,-5,10,.19,3.1,6,[1,.35,.72]),beam(.90,-16,13,.23,4.4,7,[.25,.75,1])]}),
 scene({id:'romance',label:'粉色浪漫',note:'粉色柔光加飘动的光点，适合甜舞',dim:{base:.36,saturated:.40,tint:[1.12,.82,.96]},level:[.20,.20],floor:{colour:[1,.62,.78],level:[.22,.18]},beams:[
  beam(.18,12,7,.10,.4,12,[1,.45,.70]),beam(.50,0,5,.08,2,13,[1,.72,.82]),beam(.82,-12,7,.12,4,12,[.85,.50,1])],
  bokeh:{count:16,colours:[[1,.70,.82],[1,.92,.95]],size:[.012,.034],rise:.028,sway:.025,level:[.30,.35]}}),
 scene({id:'ocean',label:'海底波光',note:'青蓝光柱和上升的气泡，海底的感觉',dim:{base:.30,saturated:.62,tint:[.62,.92,1.18]},level:[.20,.20],floor:{colour:[.35,.90,1],level:[.22,.16]},beams:[
  beam(.12,10,4,.07,0,9,[.30,.85,.95]),beam(.38,3,4,.09,1.5,7,[.40,.95,.95]),beam(.64,-3,4,.06,2.7,8,[.30,.75,1]),beam(.90,-10,4,.08,4.1,9,[.35,.90,.90])],
  bokeh:{count:22,colours:[[.70,1,1],[.55,.90,1]],size:[.006,.022],rise:.07,sway:.018,level:[.35,.30]}}),
 scene({id:'gold',label:'暖金聚光',note:'顶上一束暖光打在人物身上，比较安静',dim:{base:.24,saturated:.35,tint:[1.14,.92,.70]},level:[.26,.20],floor:{colour:[1,.82,.52],level:[.34,.16]},beams:[
  beam(.50,0,3,.09,0,9,[1,.86,.56]),beam(.20,14,3,.07,1.2,6,[1,.70,.35]),beam(.80,-14,3,.08,2.4,6,[1,.70,.35])],
  bokeh:{count:12,colours:[[1,.88,.55]],size:[.005,.014],rise:.016,sway:.03,level:[.30,.30]}}),
 scene({id:'neon',label:'霓虹派对',note:'六道彩色光束快速扫动，最热闹',dim:{base:.20,saturated:.38,tint:[.72,.72,1.2]},level:[.20,.30],floor:{colour:[.9,.4,1],level:[.16,.20]},beams:[
  beam(.06,18,18,.37,0,5,[0,1,.9]),beam(.24,10,16,.43,1.1,4.5,[1,.1,.75]),beam(.42,3,14,.31,2.3,4.5,[.35,.4,1]),beam(.58,-3,14,.41,3.4,4.5,[.75,1,.15]),beam(.76,-10,16,.33,4.5,4.5,[1,.35,.1]),beam(.94,-18,18,.39,5.6,5,[.1,.7,1])]}),
]);

export const DEFAULT_STAGE_LIGHT=Object.freeze({on:false,scene:'beams'});
export const stageLightScene=id=>STAGE_LIGHT_SCENES.find(item=>item.id===id)||null;
export function normalizeStageLight(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||!stageLightScene(value.scene))return null;
 return {on:value.on!==false,scene:value.scene};
}

// The film stores one base-36 digit per video frame (0 quiet, z on the beat), so the lights follow the picture they are behind.
export function pulseAt(code,time,fps=24){
 if(typeof code!=='string'||!code)return .35;
 const level=parseInt(code[Math.max(0,Math.min(code.length-1,Math.floor(time*fps)))],36);
 return Number.isFinite(level)?level/35:.35;
}
export const beamAim=(item,time)=>(item.base+item.sweep*Math.sin(2*Math.PI*item.hz*time+item.phase))*Math.PI/180;
const fraction=value=>value-Math.floor(value);
// Positions are worked out from the index and the film's clock, so a repeat of the film looks the same and nothing is stored.
export function bokehAt(spec,index,time){
 const a=fraction(index*.6180339887),b=fraction(index*.7548776662),c=fraction(index*.569840291);
 return {x:a+spec.sway*Math.sin(time*(.4+b)+index),y:1-fraction(b+time*spec.rise*(.6+c*.8)),size:spec.size[0]+(spec.size[1]-spec.size[0])*c,colour:spec.colours[index%spec.colours.length],twinkle:.55+.45*Math.sin(time*(1+a*2)+index*2)};
}

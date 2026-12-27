// A live telemetry connection alone does not make an ordinary audience reply
// an automatic game narration. Source labels describe the current caption.
export function liveCaptionSource(frame={}) {
  const caption=typeof frame.caption==='string'?frame.caption:'';
  if(frame.programme!=='game'||frame.externalGame?.mode==='local')return caption||'AI 虚拟角色';
  const who=typeof frame.who==='string'?frame.who.replace(/\s/g,''):'';
  const manual=who==='阿鲸·战况播报（导演标记）'||caption.startsWith('导演战况播报');
  if(manual)return '阿鲸陪玩 · 战况由导演标记';
  const automatic=who==='阿鲸·实时战况'||caption.startsWith('游戏状态触发')||caption==='阿鲸陪玩 · 实时战况解说';
  const telemetry=frame.gameTelemetry,state=telemetry?.state;
  const connected=telemetry?.connected===true&&telemetry.reason!=='stale'&&state?.source==='mindustry-mod';
  if(automatic){
    if(!connected)return '阿鲸陪玩 · 等待游戏状态';
    if(state.status==='paused')return '阿鲸陪玩 · 战局已暂停';
    if(state.status==='menu')return '阿鲸陪玩 · 等待进入战局';
    return ['playing','game-over'].includes(state.status)?'阿鲸陪玩 · 实时战况解说':'阿鲸陪玩 · 等待游戏状态';
  }
  if(who&&who!=='阿鲸·观众军师团')return '阿鲸陪玩 · 观众互动';
  if(frame.externalGame?.event?.source==='manual-director')return '阿鲸陪玩 · 战况由导演标记';
  return connected?'阿鲸陪玩 · 游戏状态已连接':'阿鲸陪玩 · 等待游戏状态';
}

// Short-video candidates from a live session (research 2026-11-05: the leading
// comparable account grew to 42k followers in a week by posting 2–4 live clips
// a day titled 「问她X：神回复」). Picks question/answer pairs that work as a
// 30–50 s clip, with a title, hashtags and the time to cut from the recording.
// Viewer names are never included; sad or private topics are skipped.
// Crisis talk and the care line (热线) never become clips.
const PRIVATE=/失恋|分手|被裁|裁员|生病|医院|手术|抑郁|焦虑|去世|离婚|自杀|轻生|不想活|想死|活着.{0,2}没(?:意思|意义|盼头)|割腕|跳楼|心理援助|热线|家暴|电话|地址|身份证|微信号|学校|班级/u;
const COMMAND=/^(?:唱|点歌|跳|代写|写作委托|考试|悬赏|扮演|角色扮演|陪聊|深夜陪聊|商单|外快商单)/u;
const WORK=/上班|下班|加班|工资|房租|老板|房东|摸鱼|五险一金|打工|KPI|牛马|电费|月薪|开会|TK/u;
const SELF=/^(?:阿鲸|你|大肥鱼|鲸鱼)|你(?:有|是|会|几|怎么|为什么|喜欢|最爱|吃|平时)|主人|鱼缸|镜子|御姐|没人看|嘎了/u;
const PUNCH=/……|？|！|啧|那是|才不|本鲸|行吧|反正|别问|懂？|吧。/u;
const clip=(text,max)=>{const value=String(text??'').replace(/\s+/g,'').trim();return value.length>max?value.slice(0,max-1)+'…':value;};
const firstClause=text=>{const part=String(text).split(/[。！!；;]/u).find(piece=>piece.trim().length>=2)||String(text);return clip(part.replace(/[，,、]$/u,''),28);};
export const formatReplayOffset=ms=>{const s=Math.max(0,Math.round(ms/1000));return s>=3600?`${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`:`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;};
export const highlightTitle=(question,answer)=>`问她${clip(question,24).replace(/^(?:阿鲸|大肥鱼)[，,\s]*/u,'').replace(/^你/u,'')}：${firstClause(answer)}`;
export function highlightTags(question,answer){
  const tags=['#鲸鱼娘','#虚拟主播','#AI主播'];
  if(WORK.test(question+answer))tags.unshift('#打工人');
  if(/大肥鱼/u.test(question+answer))tags.push('#大肥鱼');
  return tags;
}

export function scoreHighlight(question,answer){
  if(!question||!answer||PRIVATE.test(question+answer)||COMMAND.test(question))return 0;
  let score=1;
  if(answer.length>=8&&answer.length<=32)score+=2;else if(answer.length>48)score-=1.5;
  if(SELF.test(question))score+=1.5;
  if(WORK.test(question+answer))score+=1.5;
  if(PUNCH.test(answer))score+=1;
  if(question.length<=16)score+=.5;
  if(/大肥鱼|AI|鲸/u.test(question))score+=.5;
  return Math.max(0,score);
}

/** events: SessionLedger events. Returns up to `limit` candidates, best first. */
export function pickHighlights(events=[],{limit=8,startedAt=null}={}){
  const received=new Map(),start=startedAt??events[0]?.at??0;
  for(const event of events)if(event.type==='received'&&event.id)received.set(event.id,event);
  const seen=new Set(),out=[];
  for(const event of events){
    if(event.type!=='reply'||typeof event.text!=='string'||!['deepseek','local-fact'].includes(event.source))continue;
    const asked=(event.replyTo||[]).map(id=>received.get(id)).filter(Boolean);if(!asked.length)continue;
    const question=clip(asked[0].text,24),answer=event.text.trim(),score=scoreHighlight(question,answer);
    if(!score||seen.has(question))continue;seen.add(question);
    const tags=highlightTags(question,answer);
    out.push({score,question,answer,title:highlightTitle(question,answer),tags,cutAt:formatReplayOffset(Math.max(0,asked[0].at-start-3000)),at:formatReplayOffset(asked[0].at-start),replyAt:formatReplayOffset(event.at-start)});
  }
  return out.sort((a,b)=>b.score-a.score).slice(0,limit);
}

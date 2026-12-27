// 深夜故事会的观众页画面（2026-11-24 播主：「加一个夜晚的灯光效果，这样讲故事更加有氛围，然后加个故事名称的片段面板」）。
// 不新增帧字段（服务端 lib/live-hub.mjs 有白名单，加字段要重启正式直播间）：导演台念故事时字幕标题 who 是
// 「阿鲸 · 深夜故事会 ·《标题》3/6」（public/night-stories.js），这里认出它，在 look-boxroom 聊天时：
//   - 打开夜晚灯光（night-story.css：四周压暗、人物身边一圈暖色台灯光、几只慢慢飘的萤火），
//   - 余额条的位置换成故事名面板（标题、第几段、进度点；讲完那句问题时显示「扣1 扣2」）。
// 段与段之间、中途回观众来信时字幕标题会变，所以认出故事后保持 holdMs；故事之间歇 4 分钟，过了 holdMs 灯光和面板就收起。
export const NIGHT_STORY_HOLD_MS=90000;
// 夜间画面（2026-11-24 播主从四套里挑了星空和烛光，默认星空）+ 关闭（只关灯光，故事名面板照常）。
// 导演台「深夜故事会画面」下拉框选，帧字段 nightLook（lib/live-hub.mjs 白名单）；没有这个字段就是星空。
export const NIGHT_LOOKS=Object.freeze([{id:'stars',label:'星空'},{id:'candle',label:'烛光'},{id:'off',label:'关闭灯光'}]);
export const nightLookOf=value=>NIGHT_LOOKS.some(look=>look.id===value)?value:'stars';
const WHO=/^阿鲸 · 深夜故事会 ·《(.{1,60})》(?:(\d{1,2})\/(\d{1,2}))?$/u;

/** 字幕标题里的故事：{title, part, parts}（讲完的提问那句 part/parts 为 null），不是故事就是 null。 */
export function parseStoryWho(who){
  const found=WHO.exec(String(who??'').trim());if(!found)return null;
  const part=found[2]?Number(found[2]):null,parts=found[3]?Number(found[3]):null;
  if(part!==null&&(part<1||parts<part))return null;
  return {title:found[1],part,parts};
}

export function createNightStoryStage({now=()=>Date.now(),holdMs=NIGHT_STORY_HOLD_MS}={}){
  let last=null,at=-Infinity;
  return {
    /** 每帧调用；返回要显示的故事（或 null）。 */
    update(frame){
      const chat=!frame?.programme||frame.programme==='chat';
      const story=chat?parseStoryWho(frame?.who):null;
      if(story){
        // 换了故事从头算；同一个故事的提问那句沿用段数，显示成「讲完了」。
        last=story.part===null&&last?.title===story.title?{...last,done:true}:{...story,done:story.part===null};at=now();
      }
      return chat&&last&&now()-at<holdMs?{...last}:null;
    },
  };
}

const el=(doc,tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};

/** 夜晚灯光层：挂一次，开关靠 root.dataset.nightStory（CSS 淡入淡出）。 */
export function mountNightLight(root){
  if(!root)return null;
  const doc=root.ownerDocument||document;
  let layer=root.querySelector(':scope > .night-story-light');
  if(!layer){
    layer=el(doc,'div','night-story-light');layer.setAttribute('aria-hidden','true');
    layer.append(el(doc,'i','ns-lamp'));
    [[8,9],[22,5],[37,12],[51,4],[66,10],[81,6],[92,14],[15,20],[44,22],[73,19],[29,28],[88,26]].forEach(([x,y],i)=>{const star=el(doc,'i','ns-star');star.style.setProperty('--x',String(x));star.style.setProperty('--y',String(y));star.style.setProperty('--i',String(i));layer.append(star);});
    [0,3,1,4,2,3,1].forEach((y,i)=>{const fly=el(doc,'i','ns-firefly');fly.style.setProperty('--i',String(i));fly.style.setProperty('--y',String(y));layer.append(fly);});
    root.append(layer);
  }
  return layer;
}

/** 故事名面板。story 为 null 或 visible=false 时移除。 */
export function renderNightStory(root,story,node=null,{visible=true,look='stars'}={}){
  if(root){root.dataset.nightStory=visible&&story?'on':'off';root.dataset.nightLook=nightLookOf(look);}
  if(!root||!visible||!story){node?.remove();return null;}
  const doc=root.ownerDocument||document;
  if(!node||!node.isConnected){
    node=el(doc,'section','night-story-card');node.setAttribute('aria-label','深夜故事会');
    const top=el(doc,'div','ns-top');top.append(el(doc,'span','ns-chip','深夜故事会'),el(doc,'b','ns-title'));
    const sub=el(doc,'div','ns-sub');sub.append(el(doc,'span','ns-part'),el(doc,'span','ns-dots'));
    node.append(top,sub);root.append(node);
  }
  const title=node.querySelector('.ns-title'),part=node.querySelector('.ns-part'),dots=node.querySelector('.ns-dots');
  if(title.textContent!==`《${story.title}》`)title.textContent=`《${story.title}》`;
  const parts=Number.isInteger(story.parts)?Math.min(story.parts,12):0,at=story.done?parts:Math.max(0,(story.part||0));
  part.textContent=story.done?'讲完啦 · 你选哪个？扣1 扣2':parts?`第 ${at} / ${parts} 段 · 发弹幕我先回你`:'发弹幕我先回你';
  const want=String(parts)+':'+at;
  if(dots.dataset.key!==want){dots.dataset.key=want;dots.replaceChildren(...Array.from({length:parts},(_,i)=>el(doc,'i',i<at?'on':'')));}
  node.dataset.done=String(Boolean(story.done));
  return node;
}

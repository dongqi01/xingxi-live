// V37 试播参考线 (2026-11-08, Beijing time; operator: 「按这个顺序依次都去做」, recommendation 1). broadcast.html?guides=1
// marks where the project assumes Douyin's own interface sits on a portrait phone: its top bar over the first 10%, and
// the comment stream from 70% down (captions are paginated to end above it, --caption-safe-bottom). A ruler every 10%
// lets a phone screenshot of the trial show be read against it. Only with the parameter: OBS's address never shows it.
export const SAFE_AREA = Object.freeze({top: .10, comments: .70});
// 2026-11-10: a tall phone (about 9:19.5) filling its screen with a 9:16 picture may cut about 9% off each side.
export const SIDE_CROP = .09;

/** Ask the browser for a 9:16 content area, leaving room for window chrome. */
export function openPortraitOutput(event, view=window) {
  if(event.defaultPrevented || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
  const link=event.target.closest?.('a[data-portrait-output]');
  if(!link || link.origin!==view.location.origin)return;
  const unit=Math.floor(Math.min((view.screen.availHeight-100)/16,(view.screen.availWidth-32)/9,80));
  if(!(unit>=20))return;
  const popup=view.open(link.href,'_blank',`popup,width=${unit*9},height=${unit*16}`);
  if(popup){popup.opener=null;event.preventDefault();}
}

export function mountSafeAreaGuides(root, {top = SAFE_AREA.top, comments = SAFE_AREA.comments} = {}) {
  const layer = document.createElement('div');
  layer.className = 'safe-area-guides';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:9999;font:600 2.6cqw/1.25 system-ui,"Microsoft YaHei",sans-serif;color:#fff;text-shadow:0 1px 3px #000';
  const band = (from, to, label) => {
    const el = document.createElement('div');
    el.style.cssText = `position:absolute;left:0;right:0;top:${from * 100}%;height:${(to - from) * 100}%;background:rgba(255,59,107,.2);`
      + 'border-top:2px dashed #ff3b6b;border-bottom:2px dashed #ff3b6b;padding:.8cqw 2cqw;box-sizing:border-box';
    el.textContent = label;
    return el;
  };
  layer.append(band(0, top, `抖音顶栏（项目假设：上面 ${Math.round(top * 100)}%）`), band(comments, 1, `评论区（项目假设：从 ${Math.round(comments * 100)}% 往下；字幕要在这条线以上结束）`));
  layer.style.outline='4px solid #42ffbf';
  layer.style.outlineOffset='-4px';
  const dimensions=document.createElement('div');
  dimensions.style.cssText='position:absolute;top:36%;left:4%;right:4%;padding:2cqw;background:#09283cef;text-align:center';
  layer.append(dimensions);
  const measure=()=>{
    const rect=(root??document.body).getBoundingClientRect(),round=Math.round;
    dimensions.textContent=`舞台 ${round(rect.width)}×${round(rect.height)} · 内容区 ${innerWidth}×${innerHeight}｜只采集绿框以内`;
  };
  measure();window.addEventListener('resize',measure);
  for (let i = 1; i < 10; i++) {
    const tick = document.createElement('div');
    tick.style.cssText = `position:absolute;right:0;top:${i * 10}%;width:9%;border-top:2px solid rgba(255,255,255,.9);text-align:right;padding-right:1cqw;font-size:2.4cqw`;
    tick.textContent = `${i * 10}%`;
    layer.append(tick);
  }
  // 2026-11-10: a ruler across the middle, every 10% of the width, so a phone screenshot shows how much of each side
  // was cut (the first label still visible), and the two lines the side cards were moved inside of.
  for (let i = 0; i <= 10; i++) {
    const mark = document.createElement('div');
    mark.style.cssText = `position:absolute;left:${i * 10}%;top:47%;height:6%;border-left:2px solid rgba(255,255,255,.9);padding-left:.6cqw;font-size:2.4cqw;line-height:1`;
    mark.textContent = `${i * 10}`;
    layer.append(mark);
  }
  for (const x of [SIDE_CROP, 1 - SIDE_CROP]) {
    const edge = document.createElement('div');
    edge.style.cssText = `position:absolute;top:10%;bottom:30%;left:${x * 100}%;border-left:2px dashed #ffd23b;padding:0 .6cqw;font-size:2.2cqw;writing-mode:vertical-rl`;
    edge.textContent = '窄长屏可能裁到这条线';
    layer.append(edge);
  }
  (root ?? document.body).append(layer);
  return layer;
}

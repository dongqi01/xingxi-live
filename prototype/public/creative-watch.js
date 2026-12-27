const DATA_URL='/creative-watch-data.json';
const EVIDENCE=Object.freeze({'link-only':'仅链接线索',metadata:'文字与元数据','frames-reviewed':'画面抽样已核查','video-reviewed':'视频已核查'});
const STAGES=Object.freeze({candidate:'候选创意',planned:'方案阶段','in-production':'制作中',review:'待审片',rejected:'不采用'});
const PLATFORMS=Object.freeze({x:'X',bilibili:'B 站',youtube:'YouTube',douyin:'抖音',xiaohongshu:'小红书',web:'网页'});
const SCORE_KEYS=Object.freeze(['fit','hook','interaction','feasibility']);
const EXTRA_FILTERS=Object.freeze(['platform-filter','tag-filter','sort-order']);
const SOURCE_STATES=new Set(['never','ok','degraded','blocked','failed']);
const OUTCOMES=new Set(['never','new-items','updated-items','no-change-complete','partial-no-change','unavailable']);
const MAX_ITEMS=500;
const text=(value,max=600)=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim().slice(0,max):'';
const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=1000000?value:null;
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(value)&&/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)&&Number.isFinite(Date.parse(value))?value:null;
const list=(value,maxItems=12,maxChars=500)=>Array.isArray(value)?value.slice(0,maxItems).map(s=>text(s,maxChars)).filter(Boolean):[];
const has=(object,key)=>typeof key==='string'&&Object.hasOwn(object,key);
const amount=value=>Number.isSafeInteger(value)&&value>=0?value:null;

// Item data cannot choose a host, a different account, a post ID or a redirect.
// Sources themselves must declare a matching canonical X profile before an
// item referring to that source may expose an external link.
function trustedXUrl(value){
 if(typeof value!=='string'||value.length>500||!/^https:\/\/x\.com\//i.test(value))return null;
 try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='x.com'&&!url.username&&!url.password&&!url.port?url:null;}catch{return null;}
}
export function safeXProfileUrl(value,handle){
 if(typeof handle!=='string'||!/^@?[A-Za-z0-9_]{1,15}$/.test(handle))return null;
 const name=handle.replace(/^@/,'').toLowerCase(),url=trustedXUrl(value);
 return url&&url.pathname.replace(/\/$/,'').toLowerCase()===`/${name}`?`https://x.com/${name}`:null;
}
export function safeXPostUrl(value,source,postId){
 if(!source||!safeXProfileUrl(source.url,source.handle)||typeof postId!=='string'||!/^\d{1,25}$/.test(postId))return null;
 const url=trustedXUrl(value),name=source.handle.replace(/^@/,'').toLowerCase();
 return url&&url.pathname.replace(/\/$/,'').toLowerCase()===`/${name}/status/${postId}`?`https://x.com/${name}/status/${postId}`:null;
}

// Manually researched material may come from other platforms. A link is shown
// only when it is already in the one canonical form the importer writes for
// that platform; anything else (other schemes, hosts, ports, credentials,
// extra path or query) gets no link at all.
const RESEARCH_URLS=Object.freeze({
 x:/^https:\/\/x\.com\/(?!i\/)[a-z0-9_]{1,15}\/status\/[1-9]\d{0,24}$/,
 bilibili:/^https:\/\/www\.bilibili\.com\/video\/BV[1-9A-HJ-NP-Za-km-z]{10}\/$/,
 youtube:/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/,
 douyin:/^https:\/\/(?:www\.douyin\.com\/video\/[1-9]\d{7,23}|v\.douyin\.com\/[A-Za-z0-9_-]{4,24}\/)$/,
 xiaohongshu:/^https:\/\/(?:www\.xiaohongshu\.com\/explore\/[0-9a-f]{24}|xhslink\.com\/(?:a\/)?[A-Za-z0-9]{4,24})$/});
const PLATFORM_DOMAIN=/(?:^|\.)(?:x\.com|twitter\.com|bilibili\.com|b23\.tv|youtube\.com|youtu\.be|douyin\.com|iesdouyin\.com|xiaohongshu\.com|xhslink\.com)$/;
export function safeResearchUrl(value,platform){
 if(typeof value!=='string'||value.length>1024||typeof platform!=='string')return null;
 if(has(RESEARCH_URLS,platform))return RESEARCH_URLS[platform].test(value)?value:null;
 if(platform!=='web')return null;
 try{
  const url=new URL(value),host=url.hostname;
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.hash&&url.href===value&&!PLATFORM_DOMAIN.test(host)&&
   /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(host)&&!/\.(?:local|localhost|internal|lan|home|corp)$/.test(host)?value:null;
 }catch{return null;}
}

export function normaliseWatchData(input){
 if(!input||input.schemaVersion!==1||!Array.isArray(input.sources)||!Array.isArray(input.items))throw Error('本地记录格式不兼容，请重新生成检查结果。');
 const sources=input.sources.slice(0,30).filter(s=>s&&typeof s==='object').map((s,index)=>{
  const handle=text(s.handle,30).replace(/^@/,''),status=SOURCE_STATES.has(s.status)?s.status:'failed';
  return {id:text(s.id,80)||`unknown-${index}`,handle,platform:s.platform==='x'?'x':'unknown',url:s.platform==='x'?safeXProfileUrl(s.url,handle):null,
   priority:s.priority==='primary'?'primary':Number.isFinite(s.priority)?s.priority:0,status,
   coverage:s.coverage==='complete'&&status==='ok'?'complete':['complete','partial'].includes(s.coverage)?'partial':'unavailable',
   outcome:OUTCOMES.has(s.outcome)?s.outcome:'unavailable',lastAttemptAt:date(s.lastAttemptAt),
   lastSuccessfulFetchAt:date(s.lastSuccessfulFetchAt),lastCompleteScanAt:date(s.lastCompleteScanAt),newCount:count(s.newCount),updatedCount:count(s.updatedCount)};
 });
 const sourceMap=new Map(sources.map(s=>[s.id,s])),seen=new Set(),items=[];
 for(const [index,raw] of input.items.slice(0,MAX_ITEMS).entries()){
  if(!raw||typeof raw!=='object')continue;
  const id=text(raw.id,80),key=`${text(raw.sourceId,80)}:${id||index}`;
  if(seen.has(key))continue;seen.add(key);
  const manual=raw.sourceId==='manual'&&!sourceMap.has('manual'),source=manual?null:sourceMap.get(text(raw.sourceId,80)),a=raw.adaptation&&typeof raw.adaptation==='object'?raw.adaptation:null;
  const platform=manual?has(PLATFORMS,raw.platform)?raw.platform:'unknown':source?.platform==='x'?'x':'unknown',r=raw.research&&typeof raw.research==='object'?raw.research:null;
  const related=(Array.isArray(r?.relatedUrls)?r.relatedUrls:[]).slice(0,4).map(link=>{const kind=link&&typeof link==='object'&&has(PLATFORMS,link.platform)?link.platform:null,url=kind&&safeResearchUrl(link.url,kind);return url?{platform:kind,url}:null;}).filter(Boolean);
  const research=r?{author:text(r.author,80),durationSeconds:typeof r.durationSeconds==='number'&&Number.isFinite(r.durationSeconds)&&r.durationSeconds>0&&r.durationSeconds<=86400?r.durationSeconds:null,
   views:amount(r.metrics?.views),likes:amount(r.metrics?.likes),licence:text(r.licence,300),foundBy:list(r.foundBy,8,120),evidenceNote:text(r.evidenceNote,300),rejectReason:text(r.rejectReason,300),related}:null;
  const scores=['fit','hook','interaction','feasibility'].map(k=>raw.score?.[k]);
  const total=scores.every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=5)?scores.reduce((sum,n)=>sum+n,0):null;
  const adaptation=a?{title:text(a.title,120),category:text(a.category,40)||'待分类',hook:text(a.hook,700),beats:list(a.beats),
   audienceCommand:text(a.audienceCommand,120),interaction:text(a.interaction,700),
   feasibility:['high','medium','low'].includes(a.feasibility)?a.feasibility:null,qualityChecks:list(a.qualityChecks)}:null;
  items.push({key,id,manual,platform,platforms:[...new Set([platform,...related.map(link=>link.platform)])],tags:[...new Set(list(r?.tags,12,24))],research,
   scores:total===null?null:Object.fromEntries(SCORE_KEYS.map((name,position)=>[name,scores[position]])),
   sourceId:manual?'manual':source?.id||null,sourceHandle:manual?research?.author||'作者未记录':source?.handle||'未确认来源',url:manual?safeResearchUrl(raw.url,platform):safeXPostUrl(raw.url,source,id),
   title:text(raw.title,180)||'待核查的来源线索',publishedAt:date(raw.publishedAt),firstSeenAt:date(raw.firstSeenAt),lastSeenAt:date(raw.lastSeenAt),
   mediaType:['video','image'].includes(raw.mediaType)?raw.mediaType:'unknown',
   evidence:has(EVIDENCE,raw.evidence)?raw.evidence:'link-only',summary:text(raw.summary,1400),adaptation,
   productionStatus:has(STAGES,raw.productionStatus)?raw.productionStatus:'candidate',score:total});
 }
 items.sort((a,b)=>(b.score??-1)-(a.score??-1)||(Date.parse(b.firstSeenAt)||0)-(Date.parse(a.firstSeenAt)||0)||a.key.localeCompare(b.key));
 return {schemaVersion:1,generatedAt:date(input.generatedAt),sources,items,
  totalItems:Math.max(count(input.summary?.totalItems)||0,items.length),limited:input.items.length>MAX_ITEMS,
  adaptedCount:items.filter(i=>i.adaptation).length,productionCount:items.filter(i=>['in-production','review'].includes(i.productionStatus)).length};
}

export function sourcePresentation(source){
 if(source.status==='never')return {label:'尚未检查',tone:'neutral',outcome:'还没有运行记录，暂不能判断来源是否有更新。',coverage:'没有取得本轮采集范围。'};
 if(source.status==='blocked')return {label:'访问受阻',tone:'problem',outcome:'本轮未能确认来源更新，保留已收录线索。',coverage:'覆盖不可确认；这不等于没有新帖。'};
 if(source.status==='failed')return {label:'检查失败',tone:'problem',outcome:'本轮检查未完成，可重新运行来源检查后刷新。',coverage:'本轮结果不能用于判断是否有新帖。'};
 const complete=source.coverage==='complete'&&source.status==='ok';
 let outcome=source.newCount>0?`本轮发现 ${source.newCount} 条新线索。`:source.updatedCount>0?`本轮更新了 ${source.updatedCount} 条已有记录，可能包含互动量变化。`:
  complete&&source.outcome==='no-change-complete'?'在本轮完整检查范围内，未发现变化。':source.coverage==='partial'?'已查部分暂未发现新增；其余范围尚未确认。':'本轮尚未确认新增数量。';
 if(source.outcome==='new-items'&&!source.newCount)outcome='本轮记录到新线索，数量尚未确认。';
 if(source.outcome==='updated-items'&&!source.updatedCount)outcome='本轮记录到线索更新，数量尚未确认。';
 return {label:complete?'本轮范围完整':source.coverage==='unavailable'?'覆盖未确认':'部分覆盖',tone:complete?'good':'partial',outcome,
  coverage:complete?'仅表示本轮检查范围完整，不代表已查完账号全部历史。':source.coverage==='unavailable'?'本轮覆盖范围尚未确认，不能据此判断有无其他更新。':'只覆盖已获取的部分记录，不能据此断言账号没有其他更新。'};
}

export function filterIdeas(items,{category='all',evidence='all',stage='all',platform='all',tag='all',query=''}={}){
 const needle=text(query,100).toLocaleLowerCase(),any=value=>!value||value==='all';
 return items.filter(item=>(any(category)||(item.adaptation?.category||'待提炼')===category)&&(any(evidence)||item.evidence===evidence)&&(any(stage)||item.productionStatus===stage)&&
  (any(platform)||(item.platforms||[item.platform]).includes(platform))&&(any(tag)||(item.tags||[]).includes(tag))&&
  (!needle||[item.title,item.summary,item.adaptation?.title,item.adaptation?.hook,item.adaptation?.audienceCommand,item.adaptation?.interaction,item.sourceHandle,...(item.tags||[]),...(item.research?.foundBy||[])].filter(Boolean).join(' ').toLocaleLowerCase().includes(needle)));
}

// order: score (four marks added up) | fit | hook | interaction | feasibility | recent.
// Unscored material sorts after scored material; material marked "not used" always goes last.
export function sortIdeas(items,order='score'){
 const total=item=>item.score??-1,mark=SCORE_KEYS.includes(order)?item=>item.scores?.[order]??-1:order==='recent'?()=>0:total;
 const seen=item=>Date.parse(item.firstSeenAt)||0,dropped=item=>item.productionStatus==='rejected'?1:0;
 return [...items].sort((a,b)=>dropped(a)-dropped(b)||mark(b)-mark(a)||(order==='recent'?0:total(b)-total(a))||seen(b)-seen(a)||a.key.localeCompare(b.key));
}

export function mountCreativeWatch(doc=document,{fetcher=globalThis.fetch,refreshMs=60000}={}){
 const el=id=>doc.getElementById(id),state={data:null,category:'all',limit:12,loading:false,disposed:false,controller:null,signature:null,failed:false};
 const node=(tag,className,value)=>{const n=doc.createElement(tag);if(className)n.className=className;if(value!==undefined)n.textContent=value;return n;};
 const time=value=>value?new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value)):'暂无记录';
 const shortDate=value=>value?new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit'}).format(new Date(value)):'时间未确认';
 const external=(label,url,className)=>{const a=node('a',className,label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';return a;};
 const evidenceLabel=value=>EVIDENCE[value]||EVIDENCE['link-only'];
 const scoreLabel=value=>Number.isFinite(value)?`${Number(value.toFixed(1))}/20`:'未评分';
 const platformLabel=value=>PLATFORMS[value]||'平台未确认',host=url=>new URL(url).hostname,wan=value=>value>=10000?`${Number((value/10000).toFixed(1))} 万`:String(value);
 let featuredKey=null,interval=null;

 function notice(message,kind='warning'){el('load-notice').hidden=!message;el('load-notice').dataset.kind=kind;el('load-notice').textContent=message;}
 function overall(data){
  const sources=data.sources,attempts=sources.map(s=>s.lastAttemptAt).filter(Boolean).sort((a,b)=>Date.parse(b)-Date.parse(a));
  const untouched=!sources.length||sources.every(s=>s.status==='never'),problem=sources.some(s=>['blocked','failed'].includes(s.status)),partial=sources.some(s=>s.coverage!=='complete'||s.status==='degraded');
  el('overall-status').textContent=untouched?'尚未执行来源检查':problem?'本轮有来源未完成':partial?'最新结果 · 部分覆盖':'本轮范围检查完成';
  el('latest-at').textContent=attempts.length?`最近尝试 ${time(attempts[0])}`:'尚无检查时间';
  el('overall-description').textContent=untouched?'先运行来源检查，再刷新这里。页面刷新本身不会采集 X。':problem?'当前不能把“未获取”解释为“没有新帖”。已收录的创意仍可继续评估。':partial?'已获取部分记录，可先评估创意；尚未覆盖的历史与更新仍需后续核查。':'本轮采集范围已检查完成；原帖核查和阿鲸成片验收仍分别记录。';
  el('total-count').textContent=String(data.totalItems);el('adapted-count').textContent=String(data.adaptedCount);el('production-count').textContent=String(data.productionCount);
  el('snapshot-time').textContent=data.generatedAt?`记录生成 ${time(data.generatedAt)} · 本机时区`:'检查时间按本机时区显示';
 }
 function renderSources(data){
  const cards=data.sources.map(source=>{
   const info=sourcePresentation(source),card=node('article','source-card'),top=node('div','source-top'),name=node('div');
   name.append(source.url?external(`@${source.handle}`,source.url,'source-name'):node('span','source-name',source.handle?`@${source.handle}`:'未配置来源'));
   name.append(node('span','source-kind',source.platform==='x'?source.priority==='primary'?'X · 重点创意来源':'X · 创意参考来源':'来源平台未确认'));
   const pill=node('span','source-pill',info.label);pill.dataset.tone=info.tone;top.append(name,pill);card.append(top,node('p','source-outcome',info.outcome));
   const times=node('dl','source-times');
   for(const [label,value] of [['最近尝试',source.lastAttemptAt],['最近成功获取',source.lastSuccessfulFetchAt],['上次完整范围检查',source.lastCompleteScanAt]]){const block=node('div');block.append(node('dt',null,label),node('dd',null,time(value)));times.append(block);}
   card.append(times,node('p','coverage-note',info.coverage));return card;
  });
  el('sources').replaceChildren(...(cards.length?cards:[node('p','muted','尚未配置可读取的来源。')]));
 }
 function categories(data){
  const counts=new Map();for(const item of data.items){const c=item.adaptation?.category||'待提炼';counts.set(c,(counts.get(c)||0)+1);}
  if(state.category!=='all'&&!counts.has(state.category))state.category='all';
  const entries=[['all','全部灵感',data.items.length],...[...counts].sort((a,b)=>b[1]-a[1]).map(([name,n])=>[name,name,n])];
  el('categories').replaceChildren(...entries.map(([value,label,n])=>{
   const button=node('button','category-button');button.type='button';button.setAttribute('aria-pressed',String(state.category===value));button.append(node('span',null,label),node('span','count',String(n)));
   button.addEventListener('click',()=>{if(state.disposed)return;state.category=value;state.limit=12;categories(state.data);renderIdeas();});return button;
  }));
 }
 function renderFeatured(data){
  const item=data.items.find(i=>i.productionStatus!=='rejected'&&i.adaptation?.title&&i.adaptation?.hook);featuredKey=item?.key||null;el('featured').hidden=!item;
  if(!item)return;
  el('featured-title').textContent=item.adaptation.title;el('featured-hook').textContent=item.adaptation.hook;
  el('featured-proof').textContent=`${evidenceLabel(item.evidence)} · ${STAGES[item.productionStatus]} · ${item.score===null?'尚无策划评分':`策划参考 ${scoreLabel(item.score)}`} · 不代表现有点播能力`;
 }
 function block(title,body){const box=node('section','card-block');box.append(node('h4',null,title),node('p',null,body));return box;}
 function tagOptions(data){
  const counts=new Map();for(const item of data.items)for(const tag of item.tags)counts.set(tag,(counts.get(tag)||0)+1);
  const select=el('tag-filter'),current=counts.has(select.value)?select.value:'all',option=(value,label)=>{const choice=node('option',null,label);choice.value=value;return choice;};
  select.replaceChildren(option('all','全部标签'),...[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,60).map(([tag,n])=>option(tag,`${tag} · ${n}`)));select.value=current;
 }
 function researchBlock(item){
  const record=item.research,section=node('section','card-block'),facts=node('ul','quality-list'),line=value=>facts.append(node('li',null,value));
  if(!item.manual&&record.author)line(`作者：${record.author}`);
  if(record.durationSeconds!==null)line(`时长：${Number(record.durationSeconds.toFixed(1))} 秒`);
  if(record.views!==null)line(`播放：${wan(record.views)}（调研时看到的数）`);
  if(record.likes!==null)line(`点赞：${wan(record.likes)}（调研时看到的数）`);
  if(record.evidenceNote)line(`怎么看的：${record.evidenceNote}`);
  line(`授权：${record.licence||'没有记录，用之前先确认'}`);
  if(record.foundBy.length)line(`来自：${record.foundBy.join('；')}`);
  section.append(node('h4',null,'调研记录'),facts);return section;
 }
 function cardFor(item,index){
  const card=node('article','idea-card');card.id=`idea-${index}`;card.tabIndex=-1;card.dataset.ideaKey=item.key;card.dataset.stage=item.productionStatus;
  const top=node('div','card-top'),meta=node('div','card-index');
  meta.append(node('span','category-label',item.adaptation?.category||'待提炼'),node('span','card-score',item.score===null?'策划参考 · 未评分':`策划参考 ${scoreLabel(item.score)}`));
  top.append(meta,node('h3',null,item.adaptation?.title||item.title));
  if(item.adaptation?.title&&item.title!==item.adaptation.title)top.append(node('p','source-title',`原帖线索：${item.title}`));
  const badges=node('div','card-badges'),evidence=node('span','badge',evidenceLabel(item.evidence)),stage=node('span','badge',STAGES[item.productionStatus]);
  evidence.dataset.evidence=item.evidence;stage.dataset.stage=item.productionStatus;badges.append(evidence,stage);
  if(item.manual||item.research){const where=node('span','badge',platformLabel(item.platform));where.dataset.kind='platform';badges.append(where);}
  for(const tag of item.tags){const mark=node('span','badge',`#${tag}`);mark.dataset.kind='tag';badges.append(mark);}
  top.append(badges);
  const body=node('div','card-body'),rejected=item.productionStatus==='rejected';
  if(rejected)body.append(block('不采用原因',item.research?.rejectReason||'没有记录原因。'));
  body.append(block('灵感提炼',item.summary||'目前只保留来源线索，尚未整理可核查的内容摘要。'));
  if(item.research)body.append(researchBlock(item));
  const adaptation=item.adaptation;
  if(adaptation){
   body.append(block('阿鲸怎么演',adaptation.hook||'尚未补充具体表演方案。'));
   if(adaptation.audienceCommand){const command=node('div','command-box');command.append(node('small',null,'拟定口令'),node('p','command-text',`「${adaptation.audienceCommand}」`),node('p','command-warning','策划草案，尚不代表已接入观众点播。'));body.append(command);}
   const details=node('details','card-details');details.append(node('summary',null,'查看分镜、互动与制作检查'));
   if(adaptation.beats.length){const section=node('section','card-block'),beats=node('ol','beat-list');section.append(node('h4',null,'表演节拍'));for(const beat of adaptation.beats)beats.append(node('li',null,beat));section.append(beats);details.append(section);}
   if(adaptation.interaction)details.append(block('观众参与想法',adaptation.interaction));
   const checkSection=node('section','card-block');checkSection.append(node('h4',null,'制作时要验证 · 尚非通过记录'));
   if(adaptation.qualityChecks.length){const checks=node('ul','quality-list');for(const check of adaptation.qualityChecks)checks.append(node('li',null,check));checkSection.append(checks);}else checkSection.append(node('p',null,'还需补充动作、画面、声音与交互的具体验收条件。'));
   details.append(checkSection);
   if(adaptation.feasibility)details.append(node('p','feasibility',`预估改编可行性：${({high:'高',medium:'中',low:'低'})[adaptation.feasibility]} · 待制作验证`));
   body.append(details);
  }else if(!rejected)body.append(node('div','unplanned','尚未提炼阿鲸改编方案。先核查原帖，再决定是否值得制作。'));
  const footer=node('footer','card-footer'),stamp=node('p','card-date'),links=node('div','card-links'),short=Boolean(item.url)&&/^https:\/\/(?:v\.douyin\.com|xhslink\.com)\//.test(item.url);
  stamp.append(node('span',null,item.manual?`${platformLabel(item.platform)}${item.platform==='web'&&item.url?` · ${host(item.url)}`:''} · ${item.sourceHandle}`:`@${item.sourceHandle}`),node('br'),node('span',null,`发布 ${shortDate(item.publishedAt)} · 收录 ${shortDate(item.firstSeenAt)}`));
  links.append(item.url?external(short?'打开短链（未解析）↗':item.platform==='web'?'打开网页 ↗':item.manual?'查看原片 ↗':'查看原帖 ↗',item.url,'original-link'):node('span','invalid-link','原帖链接待核验'));
  for(const link of item.research?.related||[])links.append(external(`相关 · ${platformLabel(link.platform)}${link.platform==='web'?` ${host(link.url)}`:''} ↗`,link.url,'original-link'));
  footer.append(stamp,links);card.append(top,body,footer);return card;
 }
 function renderIdeas(){
  const data=state.data;if(!data)return;
  const matches=sortIdeas(filterIdeas(data.items,{category:state.category,evidence:el('evidence-filter').value,stage:el('stage-filter').value,platform:el('platform-filter').value,tag:el('tag-filter').value,query:el('search').value}),el('sort-order').value);
  const visible=matches.slice(0,state.limit);el('idea-list').replaceChildren(...visible.map((item,index)=>cardFor(item,index)));
  el('result-count').textContent=`${matches.length} 条符合筛选 · 已显示 ${visible.length} 条${data.limited?' · 页面仅载入前 500 条':''}`;
  el('show-more').hidden=visible.length>=matches.length;el('show-more').textContent=`再显示 ${Math.min(12,matches.length-visible.length)} 条`;
  el('empty-state').hidden=matches.length>0;
  el('empty-title').textContent=data.items.length?'没有符合筛选的创意':'还没有可展示的候选';
  el('empty-description').textContent=data.items.length?'换一个分类、证据层级或关键词，已有记录不会被删除。':data.sources.some(s=>['blocked','failed'].includes(s.status))?'本轮来源检查未完成，暂无候选不能解释为没有新内容。重新检查来源后，可刷新这里。':'完成来源检查并整理候选后，这里会显示创意、改编方案和制作要求。';
 }
 function render(data){overall(data);renderSources(data);categories(data);tagOptions(data);renderFeatured(data);renderIdeas();}
 function emptyLoad(kind){
  el('overall-status').textContent=kind==='missing'?'尚无本地检查记录':'本地记录读取失败';
  el('latest-at').textContent='无法确认最近检查时间';el('overall-description').textContent='页面不会自动采集 X。生成或恢复本地检查结果后，点击刷新即可重试。';
  el('sources').replaceChildren(node('p','muted','暂时无法确认来源状态。'));el('idea-list').replaceChildren();el('featured').hidden=true;el('show-more').hidden=true;el('empty-state').hidden=false;
  el('empty-title').textContent=kind==='missing'?'先留下一份检查记录':'暂时读不到本地记录';el('empty-description').textContent='可以稍后刷新；页面也会每分钟重试读取。这不是“没有新帖”的结论。';el('result-count').textContent='尚未取得候选记录';
 }
 async function refresh(){
  if(state.loading||state.disposed)return;
  state.loading=true;el('refresh').disabled=true;el('refresh-label').textContent='正在读取…';el('refresh').setAttribute('aria-busy','true');
  const controller=new AbortController();state.controller=controller;const timeout=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetcher(DATA_URL,{cache:'no-store',credentials:'same-origin',signal:controller.signal});
   if(!response.ok)throw Object.assign(Error(response.status===404?'尚未找到本地检查记录。':`本地记录暂时无法读取（HTTP ${response.status}）。`),{missing:response.status===404});
   const data=normaliseWatchData(await response.json());if(state.disposed)return;
   const signature=JSON.stringify(data),changed=signature!==state.signature;state.data=data;state.failed=false;
   if(changed){state.signature=signature;render(data);}else overall(data);
   notice(data.limited?'本地记录较多，当前页面只载入前 500 条候选。':'','info');
  }catch(error){
   if(state.disposed)return;state.failed=true;
   const reason=error?.name==='AbortError'?'读取本地记录超时。':error?.missing?'尚未找到本地检查记录。':error instanceof SyntaxError?'本地记录内容暂时无法解析。':text(error?.message,150)||'读取本地记录失败。';
   notice(`${reason}${state.data?'下方保留的是上次成功读取的结果，并非本次新结果。':'没有取得结果，不代表来源没有更新。'} 可点击“刷新本地结果”重试。`);
   if(!state.data)emptyLoad(error?.missing?'missing':'failed');
   else{el('overall-status').textContent='本地结果读取失败';el('overall-description').textContent='下方保留上次成功读取的记录，本次未取得更新结果。点击刷新可重试。';}
  }finally{
   clearTimeout(timeout);if(state.controller===controller)state.controller=null;state.loading=false;
   if(!state.disposed){el('refresh').disabled=false;el('refresh-label').textContent='刷新本地结果';el('refresh').setAttribute('aria-busy','false');}
  }
 }
 const refreshClick=()=>void refresh(),filterChange=()=>{state.limit=12;renderIdeas();},showMore=()=>{state.limit+=12;renderIdeas();};
 const openFeatured=()=>{
  if(!state.data||!featuredKey)return;state.category='all';state.limit=12;el('search').value='';el('evidence-filter').value='all';el('stage-filter').value='all';el('platform-filter').value='all';el('tag-filter').value='all';el('sort-order').value='score';
  const index=sortIdeas(state.data.items,'score').findIndex(i=>i.key===featuredKey);state.limit=Math.max(12,index+1);categories(state.data);renderIdeas();
  const card=el(`idea-${index}`);if(card){card.querySelector('details')?.setAttribute('open','');card.scrollIntoView({behavior:'auto',block:'start'});card.focus({preventScroll:true});}
 };
 el('refresh').addEventListener('click',refreshClick);el('search').addEventListener('input',filterChange);el('evidence-filter').addEventListener('change',filterChange);el('stage-filter').addEventListener('change',filterChange);el('show-more').addEventListener('click',showMore);el('featured-open').addEventListener('click',openFeatured);
 for(const id of EXTRA_FILTERS)el(id).addEventListener('change',filterChange);
 void refresh();interval=setInterval(()=>void refresh(),Math.max(60000,refreshMs));
 return {refresh,dispose(){if(state.disposed)return;state.disposed=true;state.controller?.abort();clearInterval(interval);el('refresh').removeEventListener('click',refreshClick);el('search').removeEventListener('input',filterChange);el('evidence-filter').removeEventListener('change',filterChange);el('stage-filter').removeEventListener('change',filterChange);el('show-more').removeEventListener('click',showMore);el('featured-open').removeEventListener('click',openFeatured);for(const id of EXTRA_FILTERS)el(id).removeEventListener('change',filterChange);}};
}

if(typeof document!=='undefined'&&document.getElementById('idea-list')){
 let watch=mountCreativeWatch(document);
 window.addEventListener('pagehide',()=>watch.dispose());
 window.addEventListener('pageshow',event=>{if(event.persisted)watch=mountCreativeWatch(document);});
}

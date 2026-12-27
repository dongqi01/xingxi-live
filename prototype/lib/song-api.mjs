import {failedVocalCheck} from './vocal-check.mjs';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createSongLibrary,normalizeSongQuery} from './song-library.mjs';
import {wavLevels,performanceMap} from './song-performance.mjs';
import {trimDb} from './song-loudness.mjs';
import {chooseExcerpt} from './song-excerpt.mjs';
import {sanitizeLyrics,LYRICS_MAX_BYTES} from './song-lyrics.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,24);
const FINGERPRINT_CACHE=4096;
// About how long one excerpt of a song takes on the graphics card (separate ~12 s, convert ~25 s, mix ~5 s for 50 s of
// music, 2026-11-10 measurements scaled). It only feeds 「前面还有 N 首，约 M 秒」; nothing waits on it.
export const SONG_RENDER_ESTIMATE_SECONDS=40;
// The stretch of a song a finished render covers (result.json: excerpt {start,duration}); null for a whole song.
const excerptOf=(value,duration)=>{
  const e=value?.excerpt;
  if(!e||typeof e!=='object'||!Number.isFinite(e.start)||e.start<0||!Number.isFinite(e.duration)||e.duration<10||e.duration>600||!Number.isFinite(duration)||Math.abs(duration-e.duration)>.5)return null;
  return {start:Math.round(e.start*100)/100,duration:Math.round(e.duration*100)/100};
};
// A whole-song render of a title wins over its excerpt when both exist.
// 2026-11-20: a whole-song job (wantsFull with full rendering allowed) must not be finished with the 50-second excerpt
// already on disk; the first try at making 15 whole songs ahead of a show returned every excerpt in 2 s.
export const reusableForJob=(render,job,allowFull)=>Boolean(render)&&!(allowFull&&job?.wantsFull===true&&render.excerpt);
const pickRender=(covers,file)=>{const all=covers.filter(r=>equal(r.source,file));return all.find(r=>!r.excerpt)||all[0]||null;};
// The default KTV levels viewers hear (80% AI lead, 20% original backing); loudness is measured at these.
const KTV_MIX=Object.freeze({instrumental:.75,original:.2,ai:.8});
// Male-vocal originals clash with Ajing's female timbre at 20% backing; auto-suppress original vocal to 3%.
// 2026-11-16: viewers still heard 「男声」 at 3%; male originals are now left out entirely (0).
export const KTV_MALE_MIX=Object.freeze({instrumental:.78,original:0,ai:.88});
// 2026-11-18: a song in Ajing's trained voice is sung in her own key and is hers alone: the original singer is not
// laid under it (viewers heard "a second, different voice"). These are the levels the chosen audition was mixed at.
export const KTV_LEAD_MIX=Object.freeze({instrumental:.75,original:0,ai:.9});
const DEFAULT_REFERENCE=path.join(ROOT,'public','voices','voice-v08-soft.mp3');
// 2026-11-15: 《哥》(秃子2z / 金剑) went out with 20% of the male original audible; these singers were missing.
const MALE_VOCAL_ARTISTS=/(?:谢霆锋|秃子2z|金剑|GOLDENSWORD|梦然|周杰伦|张信哲|林俊杰|薛之谦|李荣浩|陈奕迅|张杰|胡夏|朴树|阿冗|柳爽|柏松|代理仁|王宇宙|五月天|BEYOND|苏打绿|毛不易|汪苏泷|许嵩|陶喆|王力宏|华晨宇|张学友|刘德华|郭富城|黎明|李克勤|谭咏麟|张国荣|陈百强|李宗盛|周华健|伍佰|任贤齐|张宇|郑中基|古巨基|光良|品冠|信乐团|萧敬腾|方大同|赵雷|宋冬野|马頔|痛仰|新裤子|逃跑计划|徐良|理想混蛋|石头|周深|小峰峰)/iu;
const MALE_VOCAL_TITLES=/^(?:不分手的恋爱|剑心|倔强|海阔天空|十年|过火|爱如潮水|稻香|告白气球|七里香|夜曲|青花瓷|简单爱|甜甜的|演员|年少有为|那些年|平凡之路|漠河舞厅|你的答案|世间美好与你环环相扣|若月亮没来|小酒窝|恋爱ing|突然好想你|预谋)$/u;
// 2026-11-16 曲库体检 (tools/singing/catalog-check.py): a sung male line often sits at 200–330 Hz (周杰伦 about 245,
// 张信哲 about 324 in their loudest 40 s), the same range as many female songs, so a measured 「female」 cannot overrule
// the curated singer and title lists: 《点歌》(谢霆锋) and 《哥》(金剑) were measured female at about 240 Hz and went out
// with the male original at 20%. A listed song is male; the measurement only decides songs nobody listed.
export function inferVocalRegister({artist='',title='',vocalRegister=null,sourceMedianF0Hz=null}={}){
  if(typeof artist==='string'&&artist.trim()&&MALE_VOCAL_ARTISTS.test(artist))return 'male';
  if((!artist||!String(artist).trim())&&typeof title==='string'&&MALE_VOCAL_TITLES.test(title.trim()))return 'male';
  if(vocalRegister==='male'||vocalRegister==='female')return vocalRegister;
  if(Number.isFinite(sourceMedianF0Hz)&&sourceMedianF0Hz>=55&&sourceMedianF0Hz<=600)return sourceMedianF0Hz<185?'male':'female';
  return null;
}
const bounded=(root,file)=>{const rel=path.relative(root,file);return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);};
const equal=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
const fault=(status,message)=>Object.assign(Error(message),{status});
const TERMINAL=new Set(['ready','failed','cancelled']);
// Why a worker run failed, read from its own logs (2026-11-10: 「剑心」 failed twice, once with Windows error 1455 and once with CUDA out of
// memory, while the viewer only ever saw 「没学会」). A computer short of memory or video memory is a different answer from a bad song.
const RENDER_MESSAGES={vocal_too_quiet:'这首转出来几乎听不到阿鲸的人声（原唱太高或唱法太特别），没有上台。',render_resource_busy:'电脑内存或显存暂时被占满，稍后会再试。',render_failed:'唱声制作未完成，请在本机制作日志查看原因后重试。'};
const RENDER_PREFLIGHT=/\[PREFLIGHT_RESOURCE_SHORTAGE\]/i;
const RENDER_RESOURCE=/os error 1455|页面文件|paging file|out of memory|CUBLAS_STATUS_ALLOC_FAILED|not enough memory|MemoryError/i;
const SOURCE_MESSAGES={source_search_not_configured:'自动找歌尚未配置搜索服务。',source_search_auth:'搜索服务认证未通过，请检查已配置的连接。',source_search_unavailable:'搜索服务暂时不可用，请稍后重试。',source_not_found:'暂时没有找到这首歌的可用音源。',source_login_required:'找到的音源需要登录或额外访问权限，暂时无法自动获取。',source_region_unavailable:'找到的音源在当前地区不可用，暂时无法自动获取。',source_access_blocked:'平台暂未允许公开音频访问。',source_exhausted:'已尝试多个来源，仍暂无完整可用音源。',source_tools_missing:'本机找歌或音频校验工具尚未准备好。',source_download_failed:'音源下载未完成，请稍后重试。',source_invalid:'找到的文件未通过本机音源校验，暂时不能用于演唱。',source_cancelled:'找歌任务已停止。',voice_model_not_ready:'音源已准备好，阿鲸唱声环境仍在准备。'};
const SOURCE_PROVIDERS={youtube:'YouTube',bilibili:'哔哩哔哩',netease:'网易云音乐',qqmusic:'QQ 音乐',archive:'公开音频曲库',web:'网络检索'};
const SOURCE_FAILURES={source_search_not_configured:'搜索未配置',source_search_auth:'搜索认证未通过',source_search_unavailable:'搜索暂不可用',source_not_found:'未找到匹配歌曲',source_login_required:'需要登录或验证',source_region_unavailable:'存在地区限制',source_access_blocked:'暂未允许公开音频访问',source_exhausted:'已无完整可用音源',source_tools_missing:'获取工具未就绪',source_download_failed:'下载未完成',source_invalid:'校验未通过',source_cancelled:'已取消'};
function sourceProgress(status,details){
  const safe={},value=details&&typeof details==='object'&&!Array.isArray(details)?details:{};
  if(typeof value.provider==='string'&&Object.hasOwn(SOURCE_PROVIDERS,value.provider))safe.provider=value.provider;
  if(['search','try','fallback','download','verify'].includes(value.phase))safe.phase=value.phase;
  for(const name of ['attempt','total'])if(Number.isSafeInteger(value[name])&&value[name]>0&&value[name]<=100)safe[name]=value[name];
  if(safe.attempt&&safe.total&&safe.attempt>safe.total)delete safe.total;
  if(typeof value.previousFailure==='string'&&Object.hasOwn(SOURCE_FAILURES,value.previousFailure))safe.previousFailure=value.previousFailure;
  const provider=SOURCE_PROVIDERS[safe.provider],count=safe.attempt?`（第 ${safe.attempt}${safe.total?'/'+safe.total:''} 个来源）`:'';
  let message={searching:'正在查找歌曲音源',downloading:'正在获取歌曲音源',verifying:'正在校验歌曲音源'}[status];
  const phase=safe.phase||({searching:'search',downloading:'download',verifying:'verify'})[status];
  if(phase==='fallback')message=`${safe.previousFailure?'上一音源'+SOURCE_FAILURES[safe.previousFailure]+'，':''}正在换用${provider||'其他公开音源'}`;
  else if(phase==='try')message=`正在尝试${provider||'可用音源'}`;
  else if(provider)message=phase==='search'?`正在通过${provider}查找歌曲音源`:phase==='download'?`正在从${provider}获取歌曲音源`:`正在校验${provider}音源`;
  return {details:safe,message:message+count};
}

export async function streamSong(req,res,file,mime){
  let handle,st;
  try{
    if((await fsp.lstat(file)).isSymbolicLink()||!equal(await fsp.realpath(file),file))throw Error('unsafe');
    handle=await fsp.open(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));st=await handle.stat();
    const current=await fsp.stat(file);if(!st.isFile()||st.size<1||st.dev!==current.dev||st.ino!==current.ino||(await fsp.lstat(file)).isSymbolicLink()||!equal(await fsp.realpath(file),file))throw Error('changed');
  }catch{await handle?.close().catch(()=>{});throw fault(404,'音频不存在或已更改');}
  let start=0,end=st.size-1,status=200;
  const headers={'Content-Type':mime,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  if(req.headers.range){
    const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if(!m||(!m[1]&&!m[2])){await handle.close();res.writeHead(416,{'Content-Range':`bytes */${st.size}`});res.end();return;}
    if(!m[1])start=Math.max(0,st.size-Number(m[2]));
    else {start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=st.size){await handle.close();res.writeHead(416,{'Content-Range':`bytes */${st.size}`});res.end();return;}
    status=206;headers['Content-Range']=`bytes ${start}-${end}/${st.size}`;
  }
  res.writeHead(status,{...headers,'Content-Length':end-start+1});
  if(req.method==='HEAD'){await handle.close();res.end();return;}
  const stream=handle.createReadStream({start,end});stream.on('error',()=>res.destroy());res.once('close',()=>stream.destroy());stream.pipe(res);
}

/** Local catalog, optional source acquisition and bounded GPU job queue. Original recordings never
 * become character covers merely because they were found by title. */
export function createSongApi({checkVocal=null,library=createSongLibrary(),outputRoot=path.join(ROOT,'audio','singing'),reference=null,python='python',lyricsLaunch=null,worker=path.join(ROOT,'scripts','singing-worker.py'),launch=spawn,sourceProvider=null,measureLoudness=null,fingerprintFile=path.join(outputRoot,'fingerprints.json'),fingerprintSaveMs=1500,renderRetryMs=15000,liveExcerptTimeoutMs=110*1000,excerptFor=chooseExcerpt,resourceCheck=null,allowLiveFullRender=false,blocklistFile=path.join(ROOT,'data','song-blocklist.json'),wishDir=null,now=Date.now}={}){
  const jobs=new Map(),fingerprints=new Map();let scanning=null,initialized=false,current=null,closed=false,sourceIntake=Promise.resolve();
  // The voice is the one engine-status.json names: a Seed-VC reference recording, or a trained model (*.pth) the
  // worker sings with in Ajing's own range. Renders made with any other voice stop counting as ready.
  if(!reference){
    let named=null;try{named=JSON.parse(fs.readFileSync(path.join(outputRoot,'engine-status.json'),'utf8')).reference;}catch{/* No engine status: the default reference. */}
    reference=typeof named==='string'&&named.length<=400&&path.isAbsolute(named)&&fs.existsSync(named)?named:DEFAULT_REFERENCE;
  }
  // Hashes survive a restart (rehearsal 2026-11-05: the first song after a restart waited
  // about a minute while every render's files were hashed again). The keys carry size,
  // times and inode, so a changed file is hashed afresh, never matched to an old hash.
  try{
    const raw=fingerprintFile?fs.readFileSync(fingerprintFile,'utf8'):'',saved=raw&&raw.length<2e6?JSON.parse(raw):null;
    if(saved?.version===1&&saved.entries&&typeof saved.entries==='object')for(const [key,value]of Object.entries(saved.entries).slice(-FINGERPRINT_CACHE))if(typeof value==='string'&&/^[a-f0-9]{64}$/.test(value))fingerprints.set(key,value);
  }catch{/* No saved hashes yet, or an unreadable file: hash as needed. */}
  let saveTimer=null;
  function saveFingerprints(){
    if(!fingerprintFile||saveTimer||closed)return;
    saveTimer=setTimeout(()=>{saveTimer=null;const temporary=`${fingerprintFile}.${process.pid}.tmp`;
      fsp.writeFile(temporary,JSON.stringify({version:1,entries:Object.fromEntries(fingerprints)})).then(()=>fsp.rename(temporary,fingerprintFile)).catch(()=>fsp.rm(temporary,{force:true}).catch(()=>{}));},fingerprintSaveMs);
    saveTimer.unref?.();
  }
  async function refresh(){if(scanning)return scanning;scanning=library.refresh().then(result=>{initialized=true;return result;}).finally(()=>{scanning=null;});return scanning;}
  async function ensure(){if(!initialized)await refresh();}
  async function engineState(){
    try{const file=await safeArtifact(outputRoot,'engine-status.json',1);if(!file||(await fsp.stat(file)).size>32768)return {};const state=JSON.parse(await fsp.readFile(file,'utf8'));return state&&typeof state==='object'&&!Array.isArray(state)?state:{};}catch{return {};}
  }
  const revisionOf=state=>Object.hasOwn(state,'modelRevision')?typeof state.modelRevision==='string'&&state.modelRevision.length>0&&state.modelRevision.length<=160?state.modelRevision:'invalid-model-revision':null;
  const toneRevisionOf=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(value)?value:null;
  const enginePathsExist=state=>(typeof state.python!=='string'||path.isAbsolute(state.python)&&fs.existsSync(state.python))&&(typeof state.engineRoot!=='string'||path.isAbsolute(state.engineRoot)&&fs.existsSync(state.engineRoot))&&(typeof state.worker!=='string'||path.isAbsolute(state.worker)&&fs.existsSync(state.worker));
  async function engine(){
    const state=await engineState(),ready=state.ready===true&&state.cudaAvailable!==false&&revisionOf(state)!=='invalid-model-revision'&&enginePathsExist(state);return {ready,status:ready?'ready':'preparing',message:ready?'阿鲸本机唱声环境已准备好':'阿鲸本机唱声环境正在准备，曲目会保留在待制作清单。',voiceProfile:typeof state.voiceProfile==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,59}$/.test(state.voiceProfile)?state.voiceProfile:'transition-soft',provisional:state.provisional!==false};
  }
  async function safeDirectory(directory,scanCtx=null){
    const cacheKey=scanCtx? (process.platform==='win32'?path.resolve(directory).toLowerCase():path.resolve(directory)):null;
    if(scanCtx&&scanCtx.dirs.has(cacheKey))return scanCtx.dirs.get(cacheKey);
    const pending=(async()=>{
      try{
        if((await fsp.lstat(outputRoot)).isSymbolicLink())return null;
        const root=scanCtx?.realRoot||await fsp.realpath(outputRoot),configured=path.resolve(outputRoot),requested=path.resolve(directory);
        const base=bounded(configured,requested)?configured:bounded(root,requested)?root:null;if(!base)return null;
        const expected=path.resolve(root,path.relative(base,requested)),real=await fsp.realpath(directory);if(!equal(expected,real)||!bounded(root,real))return null;
        let cursor=root;for(const part of path.relative(root,real).split(path.sep).filter(Boolean)){cursor=path.join(cursor,part);if((await fsp.lstat(cursor)).isSymbolicLink())return null;}
        return real;
      }catch{return null;}
    })();
    if(scanCtx)scanCtx.dirs.set(cacheKey,pending);
    return pending;
  }
  async function safeArtifact(directory,name,minBytes=45,scanCtx=null){
    if(typeof name!=='string'||path.isAbsolute(name)||name.split(/[\\/]/).some(part=>part==='..'))return null;
    try{const root=await safeDirectory(directory,scanCtx);if(!root)return null;const expected=path.resolve(root,name),file=await fsp.realpath(expected);if(!bounded(root,file)||!equal(file,expected))return null;let cursor=root;for(const part of path.relative(root,file).split(path.sep)){cursor=path.join(cursor,part);if((await fsp.lstat(cursor)).isSymbolicLink())return null;}const st=await fsp.stat(file);return st.isFile()&&st.size>=minBytes?file:null;}catch{return null;}
  }
  async function fingerprint(file,st){
    const key=[file,st.size,st.mtimeNs,st.ctimeNs,st.ino].join(':');if(fingerprints.has(key))return fingerprints.get(key);
    // The key changes with any edit (size, times, inode), so a stale hash is never reused.
    // It must hold every checked file of every render: at 24 entries a 39-song library
    // re-hashed gigabytes on each audio request, and a song took ~13 s to load (2026-11-05).
    const digest=createHash('sha256');for await(const chunk of fs.createReadStream(file))digest.update(chunk);const value=digest.digest('hex');fingerprints.set(key,value);while(fingerprints.size>FINGERPRINT_CACHE)fingerprints.delete(fingerprints.keys().next().value);saveFingerprints();return value;
  }
  // Each render's measured loudness (EBU R128 of the default KTV mix) lives next to
  // it as loudness.json, tied to the render id so a regenerated voice is measured again.
  async function readLoudness(directory,id,scanCtx=null){
    try{const file=await safeArtifact(directory,'loudness.json',1,scanCtx);if(!file)return null;const raw=await fsp.readFile(file,'utf8');if(raw.length>4096)return null;
      const value=JSON.parse(raw);if(value?.version!==1||value.cover!==id||!Number.isFinite(value.lufs)||value.lufs<-70||value.lufs>0||!Number.isFinite(value.peak)||value.peak>6)return null;
      return {lufs:value.lufs,peak:value.peak};}catch{return null;}
  }
  // Without a meter (tests, a machine without ffmpeg) songs simply play untrimmed.
  const measuring=new Set(),measureQueue=[];let measureRunning=false;
  function scheduleLoudness(render){
    if(!measureLoudness||closed||render.loudness||measuring.has(render.id))return;
    measuring.add(render.id);measureQueue.push(render);if(!measureRunning)void drainLoudness();
  }
  async function drainLoudness(){
    measureRunning=true;
    try{while(measureQueue.length&&!closed){const render=measureQueue.shift();
      const ktv=Boolean(render.instrumentalFile&&render.originalVocalFile),levels=render.leadOnly?KTV_LEAD_MIX:KTV_MIX,inputs=ktv?[{file:render.instrumentalFile,gain:levels.instrumental},...(levels.original>0?[{file:render.originalVocalFile,gain:levels.original}]:[]),{file:render.vocalFile,gain:levels.ai}]:[{file:render.mixFile,gain:1}];
      try{const {lufs,peak}=await measureLoudness(inputs);await fsp.writeFile(path.join(render.directory,'loudness.json'),JSON.stringify({version:1,cover:render.id,lufs,peak,mix:ktv?levels:{mix:1},measuredAt:new Date().toISOString()},null,1));}
      catch{/* An unmeasured song plays untrimmed; it is tried again after a restart. */}}}
    finally{measureRunning=false;}
  }
  async function matchesFile(file,value,prefix,manifestStat){
    const st=await fsp.stat(file,{bigint:true});
    const size=value[prefix+'Size'],mtime=value[prefix+'MtimeNs'],sha=value[prefix+'Sha256'];
    if(size!==undefined&&(!Number.isSafeInteger(size)||BigInt(size)!==st.size))return false;
    if(mtime!==undefined&&(typeof mtime!=='string'||!/^\d+$/.test(mtime)||mtime!==st.mtimeNs.toString()))return false;
    if(sha!==undefined){if(typeof sha!=='string'||!/^[a-f0-9]{64}$/i.test(sha)||await fingerprint(file,st)!==sha.toLowerCase())return false;}
    else if(mtime===undefined&&st.mtimeNs>manifestStat.mtimeNs)return false;
    return true;
  }
  const normKey=file=>process.platform==='win32'?path.resolve(file).toLowerCase():path.resolve(file);
  async function readRender(directory,scanCtx=null){
    try{
      if(await failedVocalCheck(directory))return null;
      const manifest=await safeArtifact(directory,'result.json',1,scanCtx);if(!manifest)return null;const manifestStat=await fsp.stat(manifest,{bigint:true});if(manifestStat.size>32768n)return null;
      const raw=await fsp.readFile(manifest,'utf8');if(raw.length>32768)return null;
      const value=JSON.parse(raw),excerpt=excerptOf(value,value.duration);if(value.complete!==true&&!excerpt||typeof value.source!=='string'||!Number.isFinite(value.duration)||value.duration<=0||value.duration>7200)return null;
      const modelRevision=revisionOf(scanCtx?scanCtx.state:await engineState());if(modelRevision==='invalid-model-revision'||modelRevision!==null&&value.modelRevision!==modelRevision)return null;
      const [mix,vocal]=await Promise.all([safeArtifact(directory,value.mix,45,scanCtx),safeArtifact(directory,value.vocal,45,scanCtx)]);if(!mix||!vocal)return null;
      const source=await fsp.realpath(value.source);let track=scanCtx?scanCtx.tracksByPath.get(normKey(source))||null:null;
      if(!scanCtx)for(const candidate of library.list()){const allowed=await library.resolve(candidate.id);if(allowed&&equal(allowed.path,source)){track=candidate;break;}}
      if(!track)return null;
      if(excerpt){if(Number.isFinite(track.duration)&&excerpt.start+excerpt.duration>track.duration+1.5)return null;}
      else if(Number.isFinite(track.duration)&&Math.abs(value.duration-track.duration)>Math.max(1.5,track.duration*.01))return null;
      if(!await matchesFile(source,value,'source',manifestStat))return null;
      if(value.referenceSha256!==undefined||value.referenceSize!==undefined||value.referenceMtimeNs!==undefined){if(!await matchesFile(reference,value,'reference',manifestStat))return null;}
      else {const referenceStat=scanCtx?await scanCtx.referenceStat:await fsp.stat(reference,{bigint:true}).catch(()=>null);if(referenceStat&&referenceStat.mtimeNs>manifestStat.mtimeNs)return null;}
      // KTV adds separated stems only after the parent render passes validation.
      // Never substitute the complete original, prepared source, or AI mix/vocal.
      const preparedSource=await safeArtifact(directory,'source.wav',45,scanCtx);
      async function stem(name,excluded){
        if(typeof name!=='string'||!/^\.(?:wav|mp3|flac|ogg|opus|m4a|aac)$/i.test(path.extname(name)))return null;
        const file=await safeArtifact(directory,name,45,scanCtx);
        return file&&!excluded.filter(Boolean).some(other=>equal(file,other))?file:null;
      }
      const excluded=[source,preparedSource,mix,vocal];
      const instrumental=await stem(value.instrumental,excluded);
      let originalVocal=null;
      for(const name of new Set([value.sourceVocal,'source-vocals.wav','separated/htdemucs/source/vocals.wav'])){
        originalVocal=await stem(name,[...excluded,instrumental]);if(originalVocal)break;
      }
      // A regenerated voice/file gets a new URL; browser memory caches must not
      // silently reuse the previous waveform under the same directory name.
      const [mixStat,vocalStat]=await Promise.all([fsp.stat(mix,{bigint:true}),fsp.stat(vocal,{bigint:true})]);
      const id='cover_'+hash([path.dirname(manifest),manifestStat.mtimeNs,mixStat.size,mixStat.mtimeNs,vocalStat.size,vocalStat.mtimeNs,value.sourceSha256,value.referenceSha256,modelRevision].join(':'));
      const bpm=value.tempoSource==='estimated'&&Number.isFinite(value.bpm)&&value.bpm>=40&&value.bpm<=240?value.bpm:null;
      const beatOffset=bpm!==null&&Number.isFinite(value.beatOffset)&&value.beatOffset>=0&&value.beatOffset<=60/bpm?value.beatOffset:null;
      const tempoConfidence=bpm!==null&&Number.isFinite(value.tempoConfidence)&&value.tempoConfidence>=0&&value.tempoConfidence<=1?value.tempoConfidence:null;
      const toneRevision=toneRevisionOf(value.vocalProcessing?.revision);
      const sourceMedianF0Hz=Number.isFinite(value.sourceMedianF0Hz)&&value.sourceMedianF0Hz>=50&&value.sourceMedianF0Hz<=800?Math.round(value.sourceMedianF0Hz*10)/10:null;
      const vocalRegister=['male','female'].includes(value.vocalRegister)?value.vocalRegister:null;
      const loudness=await readLoudness(directory,id,scanCtx);
      const built={id,directory,...(loudness?{loudness,gainDb:trimDb(loudness)}:{}),source,manifestFile:manifest,mixFile:mix,vocalFile:vocal,instrumentalFile:instrumental,originalVocalFile:originalVocal,duration:value.duration,elapsedSeconds:value.elapsedSeconds,...(excerpt?{excerpt}:{}),...(sourceMedianF0Hz!==null?{sourceMedianF0Hz}:{}),...(vocalRegister?{vocalRegister}:{}),...(value.leadOnly===true?{leadOnly:true}:{}),provisional:toneRevision==='light-clear-v1'||value.provisional!==false,voiceProfile:value.voiceProfile||'transition-soft',toneRevision,bpm,beatOffset,tempoSource:bpm===null?'unknown':'estimated',tempoConfidence,audioUrl:`/api/songs/audio/${id}_mix`,vocalUrl:`/api/songs/audio/${id}_vocal`,...(instrumental?{instrumentalUrl:`/api/songs/audio/${id}_instrumental`}:{}),...(originalVocal?{originalVocalUrl:`/api/songs/audio/${id}_original`}:{})};
      rendersById.set(id,directory);
      while(rendersById.size>1024)rendersById.delete(rendersById.keys().next().value);
      return built;
    }catch{return null;}
  }
  const rendersById=new Map();
  let pendingRenders=null;
  async function renders(){
    if(pendingRenders)return (await pendingRenders).slice();
    const run=(async()=>{
      const realRoot=await safeDirectory(outputRoot);if(!realRoot)return [];
      const [state,resolvedLibrary]=await Promise.all([
        engineState(),
        Promise.all(library.list().map(async candidate=>[candidate,await library.resolve(candidate.id)])),
      ]);
      const tracksByPath=new Map();
      for(const [candidate,allowed] of resolvedLibrary)if(allowed&&!tracksByPath.has(normKey(allowed.path)))tracksByPath.set(normKey(allowed.path),candidate);
      const scanCtx={
        realRoot,state,tracksByPath,
        dirs:new Map([[normKey(outputRoot),Promise.resolve(realRoot)],[normKey(realRoot),Promise.resolve(realRoot)]]),
        referenceStat:fsp.stat(reference,{bigint:true}).catch(()=>null),
      };
      const manifestDirs=[];let count=0;
      async function walk(dir,depth){
        // Each song adds a few folders (job, separated, converted): 200 would soon hide
        // finished songs (180 folders after two overnight batches) and re-render them.
        if(depth>3||count++>4000||!await safeDirectory(dir,scanCtx))return;
        let entries;try{entries=await fsp.readdir(dir,{withFileTypes:true});}catch{return;}
        const hasManifest=entries.some(e=>e.name==='result.json'&&e.isFile());
        if(hasManifest)manifestDirs.push(dir);
        const childDirs=[];
        for(const e of entries){
          if(!e.isDirectory()||e.isSymbolicLink())continue;
          if(hasManifest&&(e.name==='separated'||e.name==='converted'||e.name==='__pycache__'))continue;
          childDirs.push(path.join(dir,e.name));
        }
        const realChildren=await Promise.all(childDirs.map(child=>fsp.realpath(child).catch(()=>null)));
        for(const real of realChildren)if(real&&bounded(realRoot,real))await walk(real,depth+1);
      }
      await walk(realRoot,0);
      const rawRenders=new Array(manifestDirs.length);
      let cursor=0;
      await Promise.all(Array.from({length:Math.min(16,manifestDirs.length)},async()=>{
        while(cursor<manifestDirs.length){const idx=cursor++;rawRenders[idx]=await readRender(manifestDirs[idx],scanCtx);}
      }));
      const result=rawRenders.filter(Boolean);
      for(const render of result)scheduleLoudness(render);
      // Preferences never authorize a new path. Keep every safely scanned render
      // addressable, while choosing the approved version independently per song.
      const ordered=[],selected=new Set();
      function promote(preferred){
        if(typeof preferred!=='string'||!path.isAbsolute(preferred)||path.basename(preferred)!=='result.json')return;
        // Windows may configure outputRoot with an 8.3 parent alias while the
        // scanned artifacts use realRoot's long names. Translate that known root
        // lexically; never realpath()/open() a path supplied by the pointer.
        const configuredRoot=path.resolve(outputRoot),requested=path.resolve(preferred);
        const canonical=bounded(configuredRoot,requested)?path.resolve(realRoot,path.relative(configuredRoot,requested)):requested;
        const render=result.find(render=>equal(render.manifestFile,canonical));
        if(render&&!selected.has(render)){selected.add(render);ordered.push(render);}
      }
      // Per-song choices beat the legacy single pointer, including its protected
      // 9420 intro repair. Unregistered future songs prefer the active tone version.
      if(Array.isArray(state.validatedResults))for(const preferred of state.validatedResults.slice(0,200))promote(preferred);
      promote(state.validatedResult);
      const toneRevision=toneRevisionOf(state.singingToneRevision);
      if(toneRevision)for(const render of result)if(render.toneRevision===toneRevision&&!selected.has(render)){selected.add(render);ordered.push(render);}
      return [...ordered,...result.filter(render=>!selected.has(render))];
    })();
    pendingRenders=run;
    try{return (await run).slice();}finally{if(pendingRenders===run)pendingRenders=null;}
  }
  function publicCover(track,render){
    const ktv=Boolean(render.instrumentalUrl&&render.originalVocalUrl);
    const vocalRegister=inferVocalRegister({artist:track.artist,title:track.title,vocalRegister:render.vocalRegister,sourceMedianF0Hz:render.sourceMedianF0Hz});
    const maleKtv=ktv&&vocalRegister==='male',leadKtv=ktv&&render.leadOnly===true;
    return {id:render.id,title:track.title,artist:ktv?`${track.artist||'原唱'} / 阿鲸`:'阿鲸',sourceType:'character-cover',...(render.excerpt?{excerpt:render.excerpt}:{}),...(vocalRegister?{vocalRegister}:{}),sourceLabel:leadKtv?'阿鲸专属唱声':maleKtv?'AI主唱 · 去男声垫音':ktv?'AI领唱 · 原唱垫音':render.toneRevision==='light-clear-v1'?'阿鲸试唱 · 轻柔清亮':render.provisional?'阿鲸试唱 · 过渡声线':'阿鲸专属唱声',duration:render.duration,provisional:render.provisional,...(Number.isFinite(render.sourceMedianF0Hz)?{sourceMedianF0Hz:render.sourceMedianF0Hz}:{}),audioUrl:render.audioUrl,vocalUrl:render.vocalUrl,...(render.instrumentalUrl?{instrumentalUrl:render.instrumentalUrl}:{}),...(render.originalVocalUrl?{originalVocalUrl:render.originalVocalUrl}:{}),...(ktv?{mixMode:'ktv',mixDefaults:{...(leadKtv?KTV_LEAD_MIX:maleKtv?KTV_MALE_MIX:KTV_MIX)},...(leadKtv?{leadOnly:true}:{})}:{}),...(Number.isFinite(render.gainDb)?{gainDb:render.gainDb}:{}),bpm:render.bpm,beatOffset:render.beatOffset,tempoSource:render.tempoSource,tempoConfidence:render.tempoConfidence};
  }
  // V27 stage map per render, measured once from the separated original vocal
  // (or the AI vocal) and kept in memory; the render id changes with its files.
  const stageMaps=new Map(),titleKey=value=>String(value||'').normalize('NFKC').toLocaleLowerCase().replace(/[\s《》「」『』“”"'·]/gu,'');
  async function trackFor(render){for(const candidate of library.list()){const allowed=await library.resolve(candidate.id);if(allowed&&equal(allowed.path,render.source))return candidate;}return null;}
  // A song pack (tools/song-pack) carries compressed stems, which wavLevels cannot read. Its map
  // was measured from the WAV before packing and names the packed stem by hash, so a map never
  // outlives the voice it was measured from.
  async function packedStageMap(render,stem){
    const file=await safeArtifact(render.directory,'stage-map.json',1);if(!file||(await fsp.stat(file)).size>262144)return null;
    const value=JSON.parse(await fsp.readFile(file,'utf8'));
    if(value?.version!==1||typeof value.stemSha256!=='string'||!/^[a-f0-9]{64}$/i.test(value.stemSha256)||!value.map||typeof value.map!=='object'||Array.isArray(value.map))return null;
    return await fingerprint(stem,await fsp.stat(stem,{bigint:true}))===value.stemSha256.toLowerCase()?value.map:null;
  }
  async function renderByCoverId(coverId){
    if(!/^cover_[a-f0-9]{24}$/.test(coverId||''))return null;
    const knownDir=rendersById.get(coverId);
    if(knownDir){
      const fresh=await readRender(knownDir);
      if(fresh&&fresh.id===coverId)return fresh;
      rendersById.delete(coverId);
    }
    return (await renders()).find(r=>r.id===coverId)||null;
  }
  // A render by its cover id, or by the title + duration the broadcast frame carries.
  async function renderFor(params){
    const id=params.get('id'),title=params.get('title'),duration=Number(params.get('duration'));
    if(id)return await renderByCoverId(id);
    const covers=await renders();let render=null;
    if(title&&title.length<=120&&Number.isFinite(duration)&&duration>0){
      const wanted=titleKey(title);
      for(const candidate of covers){if(Math.abs(candidate.duration-duration)>.75)continue;const track=await trackFor(candidate);if(track&&titleKey(track.title)===wanted){render=candidate;break;}}
    }
    return render;
  }
  // Karaoke lines made offline from the original vocal (tools/singing/make-lyrics.py). A stem
  // that changed since (re-separated) makes the file stale: no lyrics beat wrong timing.
  async function lyrics(params){
    const render=await renderFor(params);if(!render)return null;
    const file=await safeArtifact(render.directory,'lyrics.json',2);if(!file||(await fsp.stat(file)).size>LYRICS_MAX_BYTES)return null;
    const value=JSON.parse(await fsp.readFile(file,'utf8')),stem=render.originalVocalFile||render.vocalFile;
    if(value?.stem&&Number.isFinite(value.stem.size)&&(await fsp.stat(stem)).size!==value.stem.size)return null;
    const clean=sanitizeLyrics(value,render.duration);return clean?{id:render.id,...clean}:null;
  }
  async function stageMap(params){
    const render=await renderFor(params);
    if(!render)return null;
    if(!stageMaps.has(render.id)){
      const stem=render.originalVocalFile||render.vocalFile;
      const job=wavLevels(stem).then(levels=>performanceMap(levels,{bpm:render.bpm,beatOffset:render.beatOffset,source:render.originalVocalFile?'original-vocal':'ai-vocal'}),()=>packedStageMap(render,stem));
      stageMaps.set(render.id,job);job.catch(()=>stageMaps.delete(render.id));while(stageMaps.size>32)stageMaps.delete(stageMaps.keys().next().value);
    }
    const map=await stageMaps.get(render.id);return map?{id:render.id,map}:null;
  }
  async function existing(track){const source=await library.resolve(track.id);if(!source)return null;return pickRender(await renders(),source.path);}
  const activeCount=()=>[...jobs.values()].filter(job=>!TERMINAL.has(job.status)).length;
  // Where a waiting job stands for the graphics card: the one being made plus the queued jobs that were added before it
  // (pump takes the oldest queued job first). etaSeconds is when this song can be sung, its own making included.
  function queueInfo(job){
    if(job.status!=='queued')return null;
    let ahead=current&&current!==job?1:0;
    for(const other of jobs.values()){if(other===job)break;if(other.status==='queued')ahead++;}
    return {ahead,etaSeconds:(ahead+1)*SONG_RENDER_ESTIMATE_SECONDS};
  }
  // V39 点歌台: the viewer page shows the title the server recognised (never the viewer's words) and a countdown. A song being
  // made counts down from SONG_RENDER_ESTIMATE_SECONDS since its making began; a queued one has queue.etaSeconds.
  function deskFields(job){const title=typeof job.track?.title==='string'?job.track.title.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,80):'',remaining=['preparing','separating','converting','mixing'].includes(job.status)&&job.renderStartedAt?Math.ceil((SONG_RENDER_ESTIMATE_SECONDS*1000-(now()-job.renderStartedAt))/1000):0;return {...(title?{title}:{}),...(remaining>0?{etaSeconds:remaining}:{})};}
  function publicJob(job){const queue=queueInfo(job),message=queue?.ahead>0?`${job.message}，前面还有 ${queue.ahead} 首，约 ${queue.etaSeconds} 秒能唱`:job.message;return {id:job.id,status:job.status,message,progress:job.progress||0,...deskFields(job),...(queue?{queue}:{}),...(job.sourceProgress?{sourceProgress:{...job.sourceProgress}}:{}),...(job.reason?{reason:job.reason}:{}),...(job.song?{song:job.song}:{})};}
  // 2026-11-19 播主：「本地曲库没有的歌是不是第一次唱时不展示歌词了？」 A new song gets its lyrics right after it is made: tools/singing/make-lyrics.py
  // for this one render (QQ Music LRC, then lrclib.net), CPU only, no graphics card. Not in tests (no lyricsLaunch there).
  // 2026-11-21 播主：「歌词需要准备好后才唱歌……排队稍微等几分钟久一点没关系」: a song without lyrics.json waits in 'lyrics' (正在准备歌词)
  // until that run ends, at most LYRICS_WAIT_MS. A song no catalogue has lyrics for is sung after that one try, and is not held
  // again for 12 h (lyrics-raw.json marks the try). One run at a time: two whisper models at once would slow both.
  const LYRICS_WAIT_MS=6*60*1000,LYRICS_RETRY_MS=12*3600*1000,lyricsRuns=new Map();let lyricsChain=Promise.resolve();
  const hasLyrics=directory=>fsp.stat(path.join(directory,'lyrics.json')).then(st=>st.isFile(),()=>false);
  const lyricsTriedLately=directory=>fsp.stat(path.join(directory,'lyrics-raw.json')).then(st=>now()-st.mtimeMs<LYRICS_RETRY_MS,()=>false);
  async function needsLyrics(directory){return Boolean(lyricsLaunch&&directory)&&!(await hasLyrics(directory))&&!(await lyricsTriedLately(directory));}
  function makeLyricsFor(directory){
    if(!lyricsLaunch||!directory)return Promise.resolve();
    if(lyricsRuns.has(directory))return lyricsRuns.get(directory);
    const run=lyricsChain.then(()=>new Promise(resolve=>{
      let child=null,timer=null;const end=()=>{clearTimeout(timer);resolve();};
      try{
        child=lyricsLaunch('python',['-I','-X','utf8',path.join(ROOT,'..','tools','singing','make-lyrics.py'),'--dir',directory,'--threads','4'],{cwd:path.join(ROOT,'..'),stdio:'ignore',windowsHide:true,detached:false});
        timer=setTimeout(()=>{try{child?.kill?.();}catch{}resolve();},LYRICS_WAIT_MS);timer.unref?.();
        child?.on?.('error',end);child?.on?.('close',end);if(!child?.on)end();
      }catch{end();}
    }));
    lyricsChain=run;lyricsRuns.set(directory,run);void run.then(()=>lyricsRuns.delete(directory));
    return run;
  }
  const songReady=job=>{job.status='ready';job.progress=1;job.message='阿鲸试唱制作完成';};
  function finishJob(job,track,render){
    job.track=track;job.song=publicCover(track,render);job.directory=path.dirname(render.manifestFile);delete job.reason;delete job.sourceProgress;
    if(!lyricsLaunch){songReady(job);return;}
    job.status='lyrics';job.progress=.97;job.message='正在准备歌词';
    const directory=job.directory;
    void needsLyrics(directory).then(need=>need?makeLyricsFor(directory):null).catch(()=>{}).then(()=>{if(jobs.get(job.id)===job&&job.status==='lyrics')songReady(job);});
  }
  // 2026-11-21 早场播主：「感觉我们直播间更加适合聊天陪伴类型……万一用户点了一首很难唱、难度很高的歌大肥鱼唱不好影响直接会
  // 大打折扣」，选了「不现学，记下来」。A viewer's request (curatedOnly) plays only a song on the curated list: already made,
  // with lyrics (or never tried for lyrics yet: the lyrics gate makes them first), not Japanese/Korean, not in data/song-blocklist.json.
  // Anything else is not searched for or made on air; it goes to the wish list (wishDir/<北京日期>.jsonl) for after the show.
  const FOREIGN_TITLE=/[\u3040-\u30ff\u31f0-\u31ff\uac00-\ud7af\u1100-\u11ff]/u;let blockCache={at:0,keys:new Set()};
  async function blockedKeys(){
    if(now()-blockCache.at<30000)return blockCache.keys;
    let keys=new Set();try{const value=JSON.parse(await fsp.readFile(blocklistFile,'utf8'));keys=new Set((Array.isArray(value?.titles)?value.titles:[]).map(t=>normalizeSongQuery(String(t))).filter(Boolean));}catch{}
    blockCache={at:now(),keys};return keys;
  }
  async function curated(track,render){
    if(!render?.manifestFile||FOREIGN_TITLE.test(String(track?.title||'')))return false;
    if((await blockedKeys()).has(normalizeSongQuery(String(track?.title||''))))return false;
    const directory=path.dirname(render.manifestFile);
    if(await hasLyrics(directory))return true;
    return !(await fsp.stat(path.join(directory,'lyrics-raw.json')).then(()=>true,()=>false));
  }
  async function recordWish(query,requester){
    if(!wishDir)return;
    const stamp=new Date(now()+8*3600000).toISOString(),day=stamp.slice(0,10);
    await fsp.mkdir(wishDir,{recursive:true});
    await fsp.appendFile(path.join(wishDir,`${day}.jsonl`),JSON.stringify({t:`${stamp.slice(0,19)}+08:00`,query:String(query||'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,80),requester:String(requester||'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,40)})+'\n');
  }
  async function notPracticed(query,requester){await recordWish(query,requester).catch(()=>{});return {status:'unavailable',reason:'not_practiced',message:'这首还没练好，已记进想听清单。'};}
  // A song already made but still without lyrics (made before 11-21, or the lyric sites were down) waits for them the same way.
  async function foundOrLyrics(track,render){
    const directory=path.dirname(render.manifestFile);
    if(!(await needsLyrics(directory)))return {status:'found',song:publicCover(track,render),cacheHit:true};
    const id='job_'+hash(`lyrics:${directory}`);let job=jobs.get(id);
    if(job?.status==='ready')return {status:'found',song:job.song,cacheHit:true};
    if(!job||TERMINAL.has(job.status)){job={id,query:track.title,status:'lyrics',message:'正在准备歌词',progress:.97};jobs.set(id,job);finishJob(job,track,render);}
    return job.status==='ready'?{status:'found',song:job.song,cacheHit:true}:{status:'generating',job:publicJob(job),message:job.message};
  }
  async function renderIdentity(track,source,excerpt=null){
    const stamp=await fsp.stat(source,{bigint:true}),refStamp=await fsp.stat(reference,{bigint:true}).catch(()=>null),state=await engineState(),modelRevision=revisionOf(state),toneRevision=toneRevisionOf(state.singingToneRevision)||'light-clear-v1';
    return {key:'job_'+hash(`${track.id}:${stamp.size}:${stamp.mtimeNs}:${stamp.ctimeNs}:${refStamp?.size}:${refStamp?.mtimeNs}:${refStamp?.ctimeNs}:${modelRevision}:transition-soft:25:${toneRevision}${excerpt?`:excerpt-${excerpt.start}-${excerpt.duration}`:''}`),toneRevision};
  }
  async function inSourceCache(file){
    const cacheRoot=sourceProvider?.cacheRoot;if(typeof cacheRoot!=='string'||!path.isAbsolute(cacheRoot))return false;
    try{const real=await fsp.realpath(cacheRoot);return bounded(path.resolve(cacheRoot),path.resolve(file))||bounded(real,path.resolve(file));}catch{return false;}
  }
  async function acquiredTrack(source,query){
    const cacheRoot=sourceProvider?.cacheRoot;
    if(typeof cacheRoot!=='string'||!path.isAbsolute(cacheRoot)||/^(?:\\\\|\/\/)/.test(cacheRoot)||typeof source?.path!=='string'||!path.isAbsolute(source.path)||/^(?:\\\\|\/\/)/.test(source.path)||!/^[a-f0-9]{64}$/i.test(source.sha256||''))throw Error('source_invalid');
    const configured=path.resolve(cacheRoot),requested=path.resolve(source.path);
    if((await fsp.lstat(configured)).isSymbolicLink())throw Error('source_invalid');
    const root=await fsp.realpath(configured),base=bounded(configured,requested)?configured:bounded(root,requested)?root:null;
    if(!base)throw Error('source_invalid');
    const expected=path.resolve(root,path.relative(base,requested)),real=await fsp.realpath(requested);
    if(!bounded(root,real)||!equal(real,expected))throw Error('source_invalid');
    let cursor=root;for(const part of path.relative(root,real).split(path.sep).filter(Boolean)){cursor=path.join(cursor,part);if((await fsp.lstat(cursor)).isSymbolicLink())throw Error('source_invalid');}
    const stat=await fsp.stat(real,{bigint:true});if(!stat.isFile()||stat.size<=0n||await fingerprint(real,stat)!==source.sha256.toLowerCase())throw Error('source_invalid');
    // Do not reuse a scan that may have started before the provider wrote its file.
    if(scanning)await scanning;await refresh();
    for(const candidate of library.list()){
      const allowed=await library.resolve(candidate.id);if(!allowed||!equal(allowed.path,real))continue;
      const clean=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,160):'';
      const track=await library.setMetadata(candidate.id,{title:clean(source.title)||candidate.title,artist:clean(source.artist)||candidate.artist,aliases:[query,...candidate.aliases],kind:'original-recording'});
      const verified=await library.resolve(track.id);if(!verified||!equal(verified.path,real))throw Error('source_invalid');
      return {track,source:verified.path};
    }
    throw Error('source_invalid');
  }
  async function acquireSource(job){
    const controller=job.controller,alive=()=>!closed&&!controller.signal.aborted&&jobs.get(job.id)===job;let acceptingProgress=true;
    try{
      const result=await sourceProvider.acquire(job.query,{signal:controller.signal,onProgress(status,details={}){
        if(status&&typeof status==='object'){details=status;status=details.status;}
        if(!acceptingProgress||!alive()||!['searching','downloading','verifying'].includes(status))return;
        const update=sourceProgress(status,details);job.status=status;job.message=update.message;job.sourceProgress=update.details;job.progress=Math.max(0,Math.min(.2,Number(details?.progress)*.2||0));
      }});
      acceptingProgress=false;if(!alive())return;
      if(result?.status!=='found')throw Object.assign(Error('source_unavailable'),{reason:Object.hasOwn(SOURCE_MESSAGES,result?.reason)?result.reason:'source_not_found'});
      job.status='verifying';job.message='正在校验歌曲音源';
      let prepared;try{const intake=sourceIntake.then(()=>alive()?acquiredTrack(result.source,job.query):null);sourceIntake=intake.catch(()=>{});prepared=await intake;}catch{throw Object.assign(Error('source_invalid'),{reason:'source_invalid'});}
      if(!alive())return;job.track=prepared.track;job.source=prepared.source;
      const cached=await existing(job.track);if(!alive())return;if(cached){finishJob(job,job.track,cached);return;}
      if(!(await engine()).ready)throw Object.assign(Error('voice_model_not_ready'),{reason:'voice_model_not_ready'});
      // A song made while the room waits is its loudest 50 s; a short song (or an opted-in live full render) is made whole.
      const excerpt=job.wantsFull&&allowLiveFullRender?null:await excerptFor(job.source,{duration:job.track.duration}).catch(()=>null);if(!alive())return;
      const {key,toneRevision}=await renderIdentity(job.track,job.source,excerpt);if(!alive())return;
      job.renderKey=key;job.toneRevision=toneRevision;job.excerpt=excerpt;job.directory=path.join(outputRoot,'jobs',key);job.status='queued';job.message='音源已准备好，已进入唱声制作队列';job.progress=0;delete job.sourceProgress;void pump();
    }catch(error){
      if(jobs.get(job.id)!==job)return;
      const reason=closed||controller.signal.aborted?'source_cancelled':Object.hasOwn(SOURCE_MESSAGES,error?.reason)?error.reason:Object.hasOwn(SOURCE_MESSAGES,error?.code)?error.code:'source_search_unavailable';
      job.status=reason==='source_cancelled'?'cancelled':'failed';job.reason=reason;job.message=SOURCE_MESSAGES[reason];
    }finally{acceptingProgress=false;delete job.controller;}
  }
  async function resourcesOk(context={}){
    if(typeof resourceCheck!=='function')return true;
    try{const res=await resourceCheck(context);return !(res&&res.ok===false);}catch{return true;}
  }
  function discover(query,{wantsFull=false}={}){
    const id='job_'+hash(`source:${normalizeSongQuery(query)}${wantsFull&&allowLiveFullRender?':full':''}`);let job=jobs.get(id);
    if(job&&!TERMINAL.has(job.status))return {status:'generating',job:publicJob(job),message:job.message};
    if(activeCount()>=8)return {status:'unavailable',reason:'render_queue_full',message:'正在准备的曲目较多，请稍后再试。'};
    job={id,query,wantsFull:Boolean(wantsFull),status:'searching',message:'正在查找歌曲音源',progress:0,controller:new AbortController()};jobs.set(id,job);void acquireSource(job);
    return {status:'generating',job:publicJob(job),message:job.message};
  }
  const LOG_NAMES=['job.log','worker.log'];
  async function logMarks(directory){const marks={};for(const name of LOG_NAMES)marks[name]=await fsp.stat(path.join(directory,name)).then(s=>s.size,()=>0);return marks;}
  async function renderFailureReason(directory,marks){
    for(const name of LOG_NAMES){
      let handle;try{
        handle=await fsp.open(path.join(directory,name),'r');const size=(await handle.stat()).size,from=Math.max(marks[name]||0,size-65536),length=size-from;if(length<=0)continue;
        const buffer=Buffer.alloc(length);await handle.read(buffer,0,length,from);const text=buffer.toString('utf8');
        if(RENDER_PREFLIGHT.test(text))return 'render_resource_preflight';
        if(RENDER_RESOURCE.test(text))return 'render_resource_busy';
      }catch{/* No log, no verdict. */}finally{await handle?.close().catch(()=>{});}
    }
    return 'render_failed';
  }
  async function runWorker(job){
    const log=fs.createWriteStream(path.join(job.directory,'worker.log'),{flags:'a'}),timeoutMs=job.excerpt?liveExcerptTimeoutMs:30*60*1000;
    const process=launch(python,[worker,'--source',job.source,'--reference',reference,'--output-dir',job.directory,'--steps','25','--tone-revision',job.toneRevision||'light-clear-v1',...(job.excerpt?['--start',String(job.excerpt.start),'--duration',String(job.excerpt.duration),'--excerpt']:[])],{windowsHide:true,stdio:['ignore','pipe','pipe']});
    job.process=process;process.stdout?.pipe(log,{end:false});process.stderr?.pipe(log,{end:false});
    await new Promise((resolve,reject)=>{let timedOut=false;const timeoutError=()=>Object.assign(Error('制作超时，已暂停此任务'),{reason:'render_resource_busy',timedOut:true});const timer=setTimeout(()=>{timedOut=true;process.kill();reject(timeoutError());},timeoutMs);timer.unref?.();process.once('error',e=>{clearTimeout(timer);reject(timedOut?timeoutError():e);});process.once('close',code=>{clearTimeout(timer);if(timedOut)reject(timeoutError());else code===0?resolve():reject(Error('唱声制作未完成，请查看制作日志'));});}).finally(()=>log.end());
  }
  async function pump(){
    if(current||closed)return;const job=[...jobs.values()].find(j=>j.status==='queued');if(!job)return;
    current=job;job.status='preparing';job.renderStartedAt=now();job.message='正在准备本地唱声制作';
    try{
      // Different names may discover the same source concurrently. A completed
      // earlier job is reused before another request can occupy the GPU.
      const cached=await existing(job.track);if(closed)throw Error('cancelled');if(reusableForJob(cached,job,allowLiveFullRender)){finishJob(job,job.track,cached);return;}
      if(!await resourcesOk({stage:'render',excerpt:Boolean(job.excerpt)}))throw Object.assign(Error('资源不足，暂缓制作'),{reason:'render_resource_busy'});
      await fsp.mkdir(job.directory,{recursive:true});
      if(closed||!await safeDirectory(job.directory))throw Error('cancelled or unsafe directory');
      for(let attempt=0;;attempt++){
        const marks=await logMarks(job.directory);
        try{await runWorker(job);break;}
        catch(error){
          if(closed)throw error;
          const rawReason=error?.timedOut?'render_resource_busy':await renderFailureReason(job.directory,marks);
          const preflight=rawReason==='render_resource_preflight',reason=preflight?'render_resource_busy':rawReason;
          // Memory on this computer comes and goes with other programs: one pause and one more try before anyone is told no, unless a live excerpt already timed out or preflight saw critical commit/VRAM shortage.
          if(reason==='render_resource_busy'&&!error?.timedOut&&!preflight&&attempt<1){job.message='电脑内存或显存暂时紧张，稍后自动重试';job.progress=0;await new Promise(resolve=>{const timer=setTimeout(resolve,renderRetryMs);timer.unref?.();});if(closed)throw error;continue;}
          throw Object.assign(error,{reason});
        }
      }
      // 2026-11-20 晚场《诀别书》: the vocal came out 21 dB under the backing and the room heard only the backing.
      if(checkVocal&&!closed){const verdict=await checkVocal(job.directory).catch(()=>null);if(verdict?.ok===false)throw Object.assign(Error('转出来的人声太弱'),{reason:'vocal_too_quiet'});}
      const render=await readRender(job.directory);if(closed||!render)throw Error('生成结果尚未通过完整曲目检查');
      finishJob(job,job.track,render);
    }catch(error){const reason=Object.hasOwn(RENDER_MESSAGES,error?.reason)?error.reason:'render_failed';job.status=closed?'cancelled':'failed';job.reason=closed?'cancelled':reason;job.message=closed?'制作任务已停止':RENDER_MESSAGES[reason];}
    finally{delete job.process;current=null;void pump();}
  }
  async function resolve(query,selectedId,{wantsFull=false,curatedOnly=false,requester=''}={}){
    await ensure();if(closed)return {status:'unavailable',reason:'closed'};
    const found=selectedId?{status:'match',track:library.list().find(t=>t.id===selectedId)}:library.search(query);
    if(found.status==='ambiguous')return {status:'candidates',candidates:found.candidates.map(t=>({id:t.id,title:t.title,artist:t.artist,sourceType:'original',sourceLabel:t.kind==='instrumental'?'器乐':'待制作音源'}))};
    const track=found.track;
    if(!track&&curatedOnly)return notPracticed(query,requester);
    if(!track){
      if(selectedId||typeof sourceProvider?.acquire!=='function')return {status:'unavailable',reason:'source_missing',message:'还没有这首歌的可用音源，已记录需求。'};
      const available=await engine();
      if(!available.ready)return {status:'unavailable',reason:'voice_model_not_ready',message:available.message};
      if(!await resourcesOk({stage:'discover',query,wantsFull}))return {status:'unavailable',reason:'render_resource_busy',message:RENDER_MESSAGES.render_resource_busy};
      return discover(query,{wantsFull});
    }
    if(track.kind==='voice-reference')return {status:'unavailable',reason:'reference_only',message:'这是声线参考，不是可点播歌曲。'};
    if(track.kind==='instrumental')return {status:'unavailable',reason:'instrumental_only',message:'找到的是器乐曲，可以用于跳舞，尚无可转换的主唱。'};
    if(curatedOnly){const made=await existing(track);return made&&await curated(track,made)?await foundOrLyrics(track,made):notPracticed(query||track.title,requester);}
    const cached=await existing(track);if(cached&&!(wantsFull&&allowLiveFullRender&&cached.excerpt))return await foundOrLyrics(track,cached);
    const available=await engine();
    if(!available.ready){
      if(cached)return await foundOrLyrics(track,cached);
      return {status:'unavailable',reason:'voice_model_not_ready',message:available.message};
    }
    const source=await library.resolve(track.id);if(!source)return {status:'unavailable',reason:'source_missing'};
    // Only a source found on the web is made as an excerpt (unless live full rendering is explicitly enabled); a song the operator put in the library stays a whole song.
    const excerpt=(!(wantsFull&&allowLiveFullRender)&&await inSourceCache(source.path))?await excerptFor(source.path,{duration:track.duration}).catch(()=>null):null;
    const {key:id,toneRevision}=await renderIdentity(track,source.path,excerpt);
    if(closed)return {status:'unavailable',reason:'closed'};
    let job=[...jobs.values()].find(candidate=>candidate.renderKey===id&&!TERMINAL.has(candidate.status))||jobs.get(id);
    if(job?.status==='ready'){
      // The catalog may have stopped seeing a deleted/replaced output while
      // this process still remembers the previously successful GPU job.
      const render=await readRender(job.directory);
      if(render)return await foundOrLyrics(track,render);
      job.status='failed';delete job.song;job.message='缓存曲目已失效，需要重新制作';
    }
    if(!job||job.status==='failed'){
      if(!await resourcesOk({stage:'resolve',query,wantsFull})){
        if(cached)return await foundOrLyrics(track,cached);
        return {status:'unavailable',reason:'render_resource_busy',message:RENDER_MESSAGES.render_resource_busy};
      }
      if(activeCount()>=8)return {status:'unavailable',reason:'render_queue_full',message:'正在制作的曲目较多，请稍后再试。'};
      job={id,renderKey:id,toneRevision,track,source:source.path,excerpt,wantsFull:Boolean(wantsFull),directory:path.join(outputRoot,'jobs',id),status:'queued',message:'已进入唱声制作队列',progress:0};jobs.set(id,job);void pump();
    }
    return job.status==='ready'?{status:'found',song:job.song}:{status:'generating',job:publicJob(job),message:job.message};
  }
  async function jobState(id){
    const job=jobs.get(id);if(!job)return null;
    if(job.status==='ready'&&!await readRender(job.directory)){job.status='failed';delete job.song;job.message='源音频或参考声线已变化，需要重新制作';}
    if(job===current&&!closed){try{const file=await safeArtifact(job.directory,'progress.json',1);if(!file)return publicJob(job);const value=JSON.parse(await fsp.readFile(file,'utf8'));if(['preparing','separating','converting','mixing'].includes(value.status)){job.status=value.status;job.message={preparing:'正在准备唱声制作',separating:'正在分离人声和伴奏',converting:'正在转换阿鲸唱声',mixing:'正在合成完整曲目'}[value.status];job.progress=Math.max(0,Math.min(.99,Number(value.progress)||0));}}catch{}}
    return publicJob(job);
  }
  async function handle(req,res,url,readBody){
    if(!url.pathname.startsWith('/api/songs'))return false;
    await ensure();const method=req.method,p=url.pathname;
    if(method==='GET'&&p==='/api/songs'){const covers=await renders();const tracks=await Promise.all(library.list().filter(t=>!['voice-reference','own-vocal'].includes(t.kind)).map(async t=>{const internal=await library.resolve(t.id),cover=internal&&pickRender(covers,internal.path);return {...t,singReady:!!cover,featured:cover?await curated(t,cover):false,...(cover?{cover:publicCover(t,cover),...(cover.excerpt?{excerpt:cover.excerpt}:{})}:{})};}));json(res,200,{tracks,engine:await engine()});}
    // 2026-11-21: the stage's 「能不能唱」 check reads the blocklist, and a song it turns down goes on the wish list with why.
    else if(method==='GET'&&p==='/api/songs/blocklist')json(res,200,{titles:[...await blockedKeys()]});
    else if(method==='POST'&&p==='/api/songs/wish'){const data=await readBody(req);if(typeof data.query!=='string'||!data.query.trim()||data.query.length>160)throw fault(400,'请提供歌曲名称');await recordWish(`${data.query}${typeof data.reason==='string'&&data.reason?`（${data.reason.slice(0,20)}）`:''}`,typeof data.requester==='string'?data.requester:'').catch(()=>{});json(res,200,{ok:true});}
    else if(method==='GET'&&p==='/api/songs/status')json(res,200,{engine:await engine(),queued:[...jobs.values()].filter(j=>!['ready','failed','cancelled'].includes(j.status)).length});
    else if(method==='POST'&&p==='/api/songs/refresh'){await refresh();json(res,200,{ok:true,count:library.list().length});}
    else if(method==='POST'&&p==='/api/songs/resolve'){const data=await readBody(req);if(typeof data.query!=='string'||!data.query.trim()||data.query.length>160)throw fault(400,'请提供歌曲名称');json(res,200,await resolve(data.query,data.selectedId,{wantsFull:data.wantsFull===true,curatedOnly:data.curatedOnly===true,requester:typeof data.requester==='string'?data.requester:''}));}
    else if(method==='GET'&&p==='/api/songs/performance'){const value=await stageMap(url.searchParams).catch(()=>null);json(res,value?200:404,value||{error:'演唱分段暂不可用'});}
    else if(method==='GET'&&p==='/api/songs/lyrics'){const value=await lyrics(url.searchParams).catch(()=>null);json(res,value?200:404,value||{error:'这首歌还没有歌词'});}
    else if(method==='GET'&&/^\/api\/songs\/jobs\/job_[a-f0-9]{24}$/.test(p)){const value=await jobState(p.split('/').pop());json(res,value?200:404,value||{error:'制作任务不存在'});}
    else if(['GET','HEAD'].includes(method)&&p.startsWith('/api/songs/audio/')){
      const id=p.split('/').pop();let file,mime;
      if(/^song_[a-f0-9]{32}$/.test(id)){const found=await library.resolve(id);file=found?.path;mime=found?.mime;}
      else if(/^cover_[a-f0-9]{24}_(?:mix|vocal|instrumental|original)$/.test(id)){
        const splitAt=id.lastIndexOf('_'),render=await renderByCoverId(id.slice(0,splitAt)),part=id.slice(splitAt+1);
        file=render?.[({mix:'mixFile',vocal:'vocalFile',instrumental:'instrumentalFile',original:'originalVocalFile'})[part]];
        mime=({'.mp3':'audio/mpeg','.flac':'audio/flac','.ogg':'audio/ogg','.opus':'audio/ogg','.m4a':'audio/mp4','.aac':'audio/aac'})[path.extname(file||'').toLowerCase()]||'audio/wav';
      }
      if(!file)json(res,404,{error:'音频不存在'});else await streamSong(req,res,file,mime);
    }else json(res,404,{error:'歌曲接口不存在'});
    return true;
  }
  // Titles she can sing right now (a finished render exists), for the reply prompt.
  async function readyTitles(){
    await ensure();const covers=await renders(),titles=[];
    for(const t of library.list()){
      if(['voice-reference','own-vocal','instrumental'].includes(t.kind)||!t.title||titles.includes(t.title))continue;
      // 2026-11-21: only curated songs (the ones a viewer's request can play) are named as ready.
      const internal=await library.resolve(t.id),cover=internal&&covers.find(c=>equal(c.source,internal.path));if(cover&&await curated(t,cover))titles.push(t.title);
    }
    return titles;
  }
  return {handle,resolve,curated,jobState,refresh,engine,readyTitles,close(){closed=true;clearTimeout(saveTimer);saveTimer=null;for(const job of jobs.values())if(!TERMINAL.has(job.status)){job.status='cancelled';job.reason=job.controller?'source_cancelled':'cancelled';job.message='制作任务已停止';job.controller?.abort();}current?.process?.kill();}};
}

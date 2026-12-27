import fs from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import OpenCC from 'opencc-js';
import {probeSongFile} from './song-library.mjs';
import {identifySong} from './song-identity.mjs';
import {discoverArchiveSongs} from './song-sources/archive.mjs';
import {downloadArchiveAudio} from './song-source-download.mjs';
import {discoverQqSongs} from './song-sources/qqmusic.mjs';
import {getBilibiliAudio,downloadBilibiliAudio} from './song-sources/bilibili.mjs';
import {songSourceMatches,songSourceTrackMatches} from './song-source-match.mjs';
import {findDirect,searchYoutube,searchBilibili,searchNetease,SOURCE_TIMEOUT_MS} from './song-sources/direct.mjs';
export {songSourceMatches} from './song-source-match.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const SONG_SOURCE_ROOT=path.join(ROOT,'audio','song-sources');
const execute=promisify(execFile);
const digest=value=>createHash('sha256').update(value).digest('hex');
const clean=value=>typeof value==='string'?value.replace(/[\x00-\x1f\x7f]/g,' ').trim():'';
const simplified=OpenCC.Converter({from:'tw',to:'cn'});
const key=value=>simplified(clean(value).normalize('NFKC')).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const requestKey=value=>clean(value).split(/\s+[-—–]\s+/).map(key).join('\0');
const inside=(root,file)=>{const rel=path.relative(root,file);return rel===''||!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);};
const messages={source_search_not_configured:'联网找歌需要先连接 DeepSeek。',source_search_auth:'DeepSeek 搜索认证未通过，请检查模型连接。',source_search_unavailable:'联网搜索暂时没有成功，可稍后重试。',source_not_found:'网上暂未找到匹配的完整歌曲。',source_login_required:'已找到歌曲，但音源平台要求登录或验证，暂时不能自动获取。',source_region_unavailable:'已找到歌曲，但音源平台限制了当前地区的访问。',source_tools_missing:'本机音源获取工具尚未安装完整。',source_download_failed:'已找到歌曲，但这次未能取得完整音源。',source_invalid:'取得的音源未通过曲名、时长或解码检查。',source_cancelled:'这次找歌已停止。'};
const unavailable=reason=>({status:'unavailable',reason,message:messages[reason]||messages.source_download_failed});
const fail=reason=>Object.assign(Error(messages[reason]),{reason});
const cancelled=signal=>{if(signal?.aborted)throw fail('source_cancelled');};
messages.source_access_blocked='这个平台暂未允许获取完整音频，已尝试切换其他来源。';
messages.source_exhausted='已尝试多个来源，暂未找到可完整获取的匹配版本。可以补充歌手后重试。';
function defaultDownloader(){
 const executable=path.resolve(ROOT,'..','..','_devtools','ajing-song-sources','.venv',process.platform==='win32'?'Scripts':'bin',process.platform==='win32'?'yt-dlp.exe':'yt-dlp');
 return existsSync(executable)?executable:'yt-dlp';
}
const BASE_ARGS=['--ignore-config','--no-cache-dir','--no-plugin-dirs','--no-remote-components','--no-exec','--no-geo-bypass','--no-playlist','--no-progress','--no-warnings','--socket-timeout','12','--retries','1','--fragment-retries','1','--js-runtimes','node'];
const MAX_SOURCE_ATTEMPTS=12;
// QQ Music's anonymous catalogue answers 「需要登录」 for every recording (2026-11-10, 24 of 24 songs), so it is
// off unless AJING_SONG_QQ=1. The adapter and its tests stay; the switch only changes the default.
export const QQ_MUSIC_ENABLED=process.env.AJING_SONG_QQ==='1';
// Each yt-dlp download has its own ceiling per source (measured downloads take 5-43 s), so a stuck one
// cannot hold the room for minutes.
export const DOWNLOAD_TIMEOUT_MS=Object.freeze({youtube:90000,netease:60000,bilibili:60000,default:180000});
// Searches of the direct sources run at once and are ranked together (lib/song-source-rank.mjs).
export const DIRECT_CANDIDATE_LIMIT=4;
// Finding a song may take this long in all (search, catalogue, metadata of each candidate); after it no new
// source is tried and the request ends as 「没找到」. A download that has already started is allowed to finish:
// 2026-11-10 measurements had downloads of 5-43 s, and killing a nearly finished one would waste the whole find.
export const SONG_FIND_DEADLINE_MS=45000;
export const SONG_ACQUIRE_DEADLINE_MS=105000;
// A login-gated catalogue answered 「需要登录」 four times in a row (25-30 s lost, 2026-11-10): for these hosts the
// first access refusal is the answer for every recording of the same request.
// QQ Music also fails every recording alike when the downloader's own extractor breaks on it (2026-11-10: yt-dlp
// 「expected string or bytes-like object」 in 7-20 s per recording), so a plain download failure counts there too.
const ACCESS_REASONS=['source_login_required','source_access_blocked','source_region_unavailable'];
export const GATED_PROVIDERS=new Map([['qqmusic',new Set([...ACCESS_REASONS,'source_download_failed'])],['netease',new Set(ACCESS_REASONS)]]);
const durationTolerance=duration=>Math.max(10,duration*.05);
function namedPerformanceTitle(title,artist){
 // A leading performance heading is different from a trailing original-artist
 // credit. Only split an attached heading such as “【4K】张信哲原唱《歌名》”.
 const text=simplified(clean(title).normalize('NFKC')).toLowerCase();
 const performer=simplified(clean(artist).normalize('NFKC')).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const wrappers='(?:\\s*(?:\\[[^\\]]{0,80}\\]|【[^】]{0,80}】|\\([^)]{0,80}\\)))*\\s*';
 const heading=new RegExp(`^(${wrappers})(${performer})\\s*原唱(?=\\s*[《〈「『"'(:：])`,'u');
 return text.replace(heading,'$1$2 原唱');
}

/** Canonical public platform pages only. Search results never supply CLI flags. */
export function songSourcePage(value){
 let url;try{url=new URL(value);}catch{return null;}
 if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
 const host=url.hostname.toLowerCase();let id;
 if(['www.youtube.com','youtube.com','m.youtube.com','youtu.be'].includes(host)){
  id=host==='youtu.be'?url.pathname.slice(1):url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:live|shorts)\/([\w-]{11})\/?$/)?.[1];
  return /^[\w-]{11}$/.test(id||'')?{provider:'youtube',id,url:`https://www.youtube.com/watch?v=${id}`}:null;
 }
 if(['www.bilibili.com','bilibili.com','m.bilibili.com'].includes(host)){
  id=url.pathname.match(/^\/video\/(BV[a-zA-Z0-9]{10})\/?$/)?.[1];
  return id?{provider:'bilibili',id,url:`https://www.bilibili.com/video/${id}/`}:null;
 }
 if(['music.163.com','www.music.163.com'].includes(host)){
  const part=url.hash.startsWith('#/song?')?new URL('https://music.163.com'+url.hash.slice(1)):url;
  id=part.pathname==='/song'?part.searchParams.get('id'):null;
  return /^\d{1,15}$/.test(id||'')?{provider:'netease',id,url:`https://music.163.com/song?id=${id}`}:null;
 }
 if(host==='y.qq.com'){
  id=url.pathname.match(/^\/n\/(?:ryqq\/songDetail\/|yqq\/song\/)([a-zA-Z0-9]{14})(?:\.html)?\/?$/)?.[1];
  return id?{provider:'qqmusic',id,url:`https://y.qq.com/n/ryqq/songDetail/${id}`}:null;
 }
 if(host==='archive.org'){
  const parts=url.pathname.split('/').filter(Boolean);
  if(parts[0]!=='details'||parts.length<2||parts.length>3||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,179}$/.test(parts[1]))return null;
  let filename='';try{filename=parts[2]?decodeURIComponent(parts[2]):'';}catch{return null;}
  if(filename&&(/[\\/\x00-\x1f]/.test(filename)||!/^.+\.(mp3|flac|wav)$/i.test(filename)))return null;
  return {provider:'archive',id:parts[1]+(filename?'/'+filename:''),url:`https://archive.org/details/${parts[1]}${filename?'/'+encodeURIComponent(filename):''}`};
 }
 return null;
}

async function fileHash(file){const h=createHash('sha256');const handle=await fs.open(file,'r');try{for await(const chunk of handle.createReadStream())h.update(chunk);}finally{await handle.close().catch(()=>{});}return h.digest('hex');}
async function boundedJson(response,maxBytes=1024*1024){
 if(!response.body){const value=await response.json();if(JSON.stringify(value).length>maxBytes)throw fail('source_search_unavailable');return value;}
 const chunks=[];let length=0;for await(const chunk of response.body){length+=chunk.length;if(length>maxBytes)throw fail('source_search_unavailable');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** Runtime tool: DeepSeek discovers pages, local adapters validate/download audio. */
export function createSongDiscovery({getApiKey=()=>'',fetchImpl=fetch,cacheRoot=SONG_SOURCE_ROOT,run=execute,probe=probeSongFile,ytdlp=defaultDownloader(),ffmpeg='ffmpeg',now=Date.now,findDeadlineMs=SONG_FIND_DEADLINE_MS,acquireDeadlineMs=SONG_ACQUIRE_DEADLINE_MS,gatedProviders=GATED_PROVIDERS,catalogueProviders=QQ_MUSIC_ENABLED?[discoverQqSongs]:[],searchSites=['youtube.com','bilibili.com'],directSources=null}={}){
 const directList=directSources??[
  {name:'youtube',timeoutMs:SOURCE_TIMEOUT_MS.youtube,search:(query,{signal})=>searchYoutube(query,{run,ytdlp,args:BASE_ARGS,signal})},
  {name:'bilibili',timeoutMs:SOURCE_TIMEOUT_MS.bilibili,search:(query,{signal})=>searchBilibili(query,{fetchImpl,signal})},
  {name:'netease',timeoutMs:SOURCE_TIMEOUT_MS.netease,search:(query,{signal})=>searchNetease(query,{fetchImpl,signal})},
 ];
 const root=path.resolve(cacheRoot),stagingRoot=path.join(path.dirname(root),'.song-source-staging'),quarantineRoot=path.join(path.dirname(root),'.song-source-quarantine');let tail=Promise.resolve();
 async function secureDirectory(directory,{create=true}={}){
  // Check every ancestor before creating descendants. realpath can legitimately
  // expand a Windows 8.3 name; lstat still rejects directory links and junctions.
  const absolute=path.resolve(directory),anchor=path.parse(absolute).root;
  let current=anchor;
  for(const segment of ['',...path.relative(anchor,absolute).split(path.sep).filter(Boolean)]){
   if(segment)current=path.join(current,segment);
   let info;
   try{info=await fs.lstat(current);}catch(error){
    if(error.code!=='ENOENT'||!create)throw error;
    try{await fs.mkdir(current);}catch(error){if(error.code!=='EEXIST')throw error;}
    info=await fs.lstat(current);
   }
   if(!info.isDirectory()||info.isSymbolicLink())throw fail('source_invalid');
  }
  return path.resolve(await fs.realpath(absolute));
 }
 async function cached(query){
  const directory=path.join(root,'src_'+digest(requestKey(query)).slice(0,24)),file=path.join(directory,'source.wav'),manifest=path.join(directory,'source.json');
  try{
   const actualRoot=await secureDirectory(root,{create:false}),actualDirectory=await secureDirectory(directory,{create:false});
   if(path.dirname(actualDirectory)!==actualRoot)return null;
   for(const value of [file,manifest]){const info=await fs.lstat(value);if(!info.isFile()||info.isSymbolicLink()||path.dirname(await fs.realpath(value))!==actualDirectory)return null;}
   if((await fs.stat(manifest)).size>32768)return null;
   const data=JSON.parse(await fs.readFile(manifest,'utf8'));
   if(data.version!==1||data.complete!==true||data.queryKey!==key(query)||!songSourcePage(data.url)||data.sha256!==await fileHash(file))return null;
   if(data.requestKey!==undefined?data.requestKey!==requestKey(query):!songSourceMatches(query,data.title,data.artist))return null;
   const media=await probe(file);if(!media.hasAudio||Math.abs(media.duration-data.duration)>.1)return null;
   return {status:'found',source:{...data,path:path.join(actualDirectory,'source.wav')},cacheHit:true};
  }catch{return null;}
 }
 async function search(query,signal,site=''){
  const apiKey=await getApiKey();if(!apiKey)throw fail('source_search_not_configured');
  const phrase=Array.from(clean(query).replace(/["\\]/g,' ')).slice(0,85).join('');
  const response=await fetchImpl('https://api.deepseek.com/v1/tools/search',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+apiKey},body:JSON.stringify({query:`${phrase} 歌曲 官方 完整 音乐 MV${site?' site:'+site:''}`,count:12,need_content:false}),signal:AbortSignal.any([signal,AbortSignal.timeout(25000)].filter(Boolean)),redirect:'error'});
  if(!response.ok)throw fail([401,403].includes(response.status)?'source_search_auth':'source_search_unavailable');
  const result=await boundedJson(response),seen=new Set(),candidates=[];
  if(!Array.isArray(result.results))throw fail('source_search_unavailable');
  for(const item of result.results.slice(0,30)){
   const page=songSourcePage(item.url);if(!page||seen.has(page.url)||!songSourceMatches(query,item.title))continue;seen.add(page.url);
   candidates.push({...page,title:clean(item.title).slice(0,300),score:Number(item.rerank_score)||0,official:/官方|official|provided to youtube|topic/iu.test(item.title)});
  }
  return {candidates:candidates.sort((a,b)=>Number(b.official)-Number(a.official)||b.score-a.score),results:result.results.slice(0,12)};
 }
 async function command(executable,args,{signal,timeout=35000,maxBuffer=2*1024*1024}={}){
  try{return await run(executable,args,{windowsHide:true,encoding:'utf8',timeout,maxBuffer,signal});}
  catch(error){
   if(signal?.aborted||error.name==='AbortError')throw fail('source_cancelled');
   if(error.code==='ENOENT')throw fail('source_tools_missing');
   if(/geo.?restrict|not available in your country|not available from your location/i.test(error.stderr||''))throw fail('source_region_unavailable');
   if(/not a bot|captcha/i.test(error.stderr||''))throw Object.assign(fail('source_login_required'),{scope:'provider'});
   if(/sign in|log.?in|logged.in|registered users|members.only|subscription|purchase required|HTTP Error 401/i.test(error.stderr||''))throw fail('source_login_required');
   if(/HTTP Error 429|too many requests|rate.?limit/i.test(error.stderr||''))throw Object.assign(fail('source_access_blocked'),{scope:'provider'});
   if(/HTTP Error (?:403|412)/i.test(error.stderr||''))throw fail('source_access_blocked');
   const unreachable=Boolean(error.killed||error.code==='ETIMEDOUT'||/timed?\s*out|WinError 1006[01]|connection reset|Connection refused|Failed to establish a new connection|Network is unreachable/i.test((error.stderr||'')+' '+(error.message||'')));
   throw Object.assign(fail('source_download_failed'),unreachable?{scope:'provider'}:{});
  }
 }
 async function download(query,candidate,{signal,findSignal=signal,onProgress,matchQuery=query,attempt=1,total=1,durationEvidence=[]}){
  let info;
  if(candidate.provider==='archive')info={title:candidate.title,track:candidate.title,artist:candidate.artist,duration:candidate.duration,album:candidate.album,license:candidate.license};
  else if(candidate.provider==='bilibili')info=await getBilibiliAudio(candidate,{fetchImpl,signal:findSignal});
  else if(candidate.ranked)info={id:candidate.id,title:candidate.title,uploader:candidate.uploader,artist:candidate.provider==='netease'?candidate.artist:'',duration:Number(candidate.duration),availability:'public'};
  else{const raw=await command(ytdlp,[...BASE_ARGS,'--skip-download','--dump-single-json',candidate.url],{signal:findSignal});try{info=JSON.parse(raw.stdout);}catch{throw fail('source_invalid');}}
  const metadataArtist=clean(info.artist)||(Array.isArray(info.creators)?info.creators.filter(value=>typeof value==='string').map(clean).join(' / '):'');
  const actualArtist=metadataArtist||clean(candidate.catalogue?candidate.artist:'');
  if(candidate.catalogue&&(info.id&&info.id!==candidate.id||metadataArtist&&!songSourceMatches(`${candidate.title} - ${candidate.artist}`,info.title,metadataArtist)))throw fail('source_invalid');
  if(['private','premium_only','subscriber_only','needs_auth'].includes(info.availability))throw fail('source_login_required');
  if(info._type==='playlist'||info.is_live||info.has_drm||!Number.isFinite(info.duration)||info.duration<60||info.duration>900||!candidate.ranked&&!songSourceMatches(matchQuery,info.title,actualArtist))throw fail('source_invalid');
  const requested=matchQuery.split(/\s+[-—–]\s+/);
  if(info.track&&!songSourceTrackMatches(matchQuery,info.track))throw fail('source_invalid');
  let references=[];
  if(!candidate.catalogue&&!candidate.ranked&&['youtube','bilibili'].includes(candidate.provider)){
   references=durationEvidence.filter(reference=>
    songSourceMatches(matchQuery,reference.title,reference.artist)&&
    (!actualArtist||key(actualArtist)===key(reference.artist))&&
    songSourceMatches(`${reference.title} - ${reference.artist}`,actualArtist?info.title:namedPerformanceTitle(info.title,reference.artist),actualArtist));
   // A title naming multiple possible performers is not a grounded duration
   // reference for any one of their recordings.
   if(!actualArtist&&new Set(references.map(reference=>key(reference.artist))).size>1)references=[];
   // Bilibili reports the video timeline here, which may have a longer tail
   // than its separate AAC track. Only reject impossible timing intersections
   // before downloading; the actual audio must still meet both limits below.
   const videoAllowance=candidate.provider==='bilibili'?durationTolerance(info.duration):0;
   if(references.length&&!references.some(reference=>Math.abs(info.duration-reference.duration)<=durationTolerance(reference.duration)+videoAllowance))throw fail('source_invalid');
  }
  let sourceAudioDuration=null;
  let scratch=path.join(stagingRoot,randomUUID());await secureDirectory(stagingRoot);scratch=await secureDirectory(scratch);
  try{
  onProgress?.('downloading',{provider:candidate.provider,attempt,total,phase:'download',message:`已找到《${requested[0]}》，正在获取完整音源。`,progress:.12});
  if(candidate.provider==='archive'||candidate.provider==='bilibili'){
   const isBilibili=candidate.provider==='bilibili',format=isBilibili?'m4a':candidate.format;
   if(!isBilibili&&!['mp3','flac','wav'].includes(format))throw fail('source_invalid');
   const input=path.join(scratch,'source-input.'+format);
   if(isBilibili){
    await downloadBilibiliAudio(info,input,{fetchImpl,signal});cancelled(signal);
    const sourceMedia=await probe(input);cancelled(signal);
    if(sourceMedia?.hasAudio!==true||!Number.isFinite(sourceMedia.duration)||sourceMedia.duration<60||sourceMedia.duration>900||Math.abs(sourceMedia.duration-info.duration)>durationTolerance(info.duration))throw fail('source_invalid');
    if(references.length&&!references.some(reference=>Math.abs(sourceMedia.duration-reference.duration)<=durationTolerance(reference.duration)))throw fail('source_invalid');
    sourceAudioDuration=sourceMedia.duration;
   }else await downloadArchiveAudio(candidate,input,{fetchImpl,signal});
   await command(ffmpeg,['-nostdin','-v','error','-xerror','-protocol_whitelist','file,pipe','-f',isBilibili?'mov':format,'-i',input,'-vn','-c:a','pcm_s16le','-n',path.join(scratch,'source.wav')],{signal,timeout:60000,maxBuffer:131072});
   await fs.unlink(input);
  }else await command(ytdlp,[...BASE_ARGS,'-f','bestaudio/best','--max-filesize','100M','--extract-audio','--audio-format','wav','--paths',scratch,'-o','source.%(ext)s',candidate.url],{signal,timeout:DOWNLOAD_TIMEOUT_MS[candidate.provider]??DOWNLOAD_TIMEOUT_MS.default,maxBuffer:1024*1024});
  cancelled(signal);const file=path.join(scratch,'source.wav');
  if((await fs.lstat(file)).isSymbolicLink()||!inside(scratch,await fs.realpath(file))||(await fs.stat(file)).size>350*1024*1024)throw fail('source_invalid');
  onProgress?.('verifying',{provider:candidate.provider,attempt,total,phase:'verify',message:'正在检查曲名、完整时长和音频解码。',progress:.2});
  const media=await probe(file);
  const expectedDuration=sourceAudioDuration??info.duration;
  const conversionTolerance=sourceAudioDuration===null?Math.max(2,info.duration*.015):.1;
  // A trial clip (30-45 s) of a paid song reports the full length in its metadata: the decoded audio must be a whole song.
  if(!media.hasAudio||!Number.isFinite(media.duration)||Math.abs(media.duration-expectedDuration)>conversionTolerance||candidate.ranked&&media.duration<90)throw fail('source_invalid');
  const durationReference=references.find(reference=>Math.abs(media.duration-reference.duration)<=durationTolerance(reference.duration));
  if(references.length&&!durationReference)throw fail('source_invalid');
  await command(ffmpeg,['-v','error','-xerror','-protocol_whitelist','file,pipe','-f','wav','-i',file,'-f','null','-'],{signal,timeout:30000,maxBuffer:131072});cancelled(signal);
  const record={version:1,complete:true,queryKey:key(query),requestKey:requestKey(query),title:requested[0],artist:actualArtist||durationReference?.artist||clean(requested[1]||''),provider:candidate.provider,url:candidate.url,id:candidate.id,duration:media.duration,sha256:await fileHash(file),sourceTitle:clean(info.title).slice(0,300),sourceUploader:clean(info.uploader).slice(0,100),album:clean(info.album).slice(0,200),license:clean(info.license).slice(0,300),retrievedAt:new Date(now()).toISOString(),acquisition:candidate.provider==='archive'?'public-archive-file':candidate.provider==='bilibili'?'bilibili-public-api':'public-platform-media',decodeValidated:true,...(sourceAudioDuration===null?{}:{videoDuration:info.duration,sourceAudioDuration}),...(durationReference?{durationReference:{...durationReference,toleranceSeconds:durationTolerance(durationReference.duration)}}:{})};
  await fs.writeFile(path.join(scratch,'source.json'),JSON.stringify(record,null,2),{flag:'wx'});
  const actualRoot=await secureDirectory(root),directory=path.join(actualRoot,'src_'+digest(requestKey(query)).slice(0,24));
  const hit=await cached(query);if(hit)return hit;
  let quarantined=null;
  try{
   cancelled(signal);
   const previous=await fs.lstat(directory).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
   if(previous){
    if(previous.isSymbolicLink()||!previous.isDirectory()||path.dirname(await secureDirectory(directory,{create:false}))!==actualRoot)throw fail('source_invalid');
    const actualQuarantine=await secureDirectory(quarantineRoot);
    if(path.dirname(actualQuarantine)!==path.dirname(actualRoot)||actualQuarantine===actualRoot)throw fail('source_invalid');
    cancelled(signal);
    quarantined=path.join(actualQuarantine,randomUUID());
    await fs.rename(directory,quarantined);
   }
   cancelled(signal);
   await fs.rename(scratch,directory);
  }catch(error){
   // Preserve corrupt evidence outside the source library, and restore it if
   // promotion fails. Never remove a competing cache or follow a linked path.
   if(quarantined){
    const target=await fs.lstat(directory).catch(()=>null);
    if(!target&&await secureDirectory(actualRoot,{create:false}).then(value=>value===actualRoot,()=>false)&&await secureDirectory(quarantined,{create:false}).then(value=>value===quarantined,()=>false))await fs.rename(quarantined,directory).catch(()=>{});
   }
   if(error.reason==='source_cancelled')throw error;
   const hit=await cached(query);if(hit)return hit;
   throw fail('source_invalid');
  }
  return {status:'found',source:{...record,path:path.join(directory,'source.wav')},cacheHit:false};
  }finally{
   // Remove only this call's freshly created staging directory, never a source cache.
   const actual=await secureDirectory(scratch,{create:false}).catch(()=>null),actualStaging=await secureDirectory(stagingRoot,{create:false}).catch(()=>null);
   if(actual&&actualStaging&&path.dirname(actual)===actualStaging&&actual===scratch)await fs.rm(scratch,{recursive:true,force:true}).catch(()=>{});
  }
 }
 async function acquireNow(query,{signal:userSignal,onProgress=()=>{}}={}){
  const limit=new AbortController(),hardLimit=new AbortController();let timedOut=false,hardTimedOut=false;
  const timer=setTimeout(()=>{timedOut=true;limit.abort();},findDeadlineMs);timer.unref?.();
  const hardTimer=setTimeout(()=>{hardTimedOut=true;hardLimit.abort();},acquireDeadlineMs);hardTimer.unref?.();
  const signal=userSignal?AbortSignal.any([userSignal,hardLimit.signal]):hardLimit.signal,findSignal=AbortSignal.any([signal,limit.signal]);
  try{
   query=clean(query);if(!query||query.length>160||/https?:\/\//i.test(query))return unavailable('source_invalid');cancelled(signal);
   const hit=await cached(query);if(hit)return hit;
   onProgress('searching',{message:`正在联网查找《${query}》的完整音源。`,progress:.03});
   const failures=[],seen=new Set(),blocked=new Set(),deferred=new Map(),durationEvidence=new Map();let attempt=0;
   const remember=error=>{
    if(signal?.aborted||['source_cancelled','source_tools_missing'].includes(error.reason))throw signal?.aborted?fail('source_cancelled'):error;
    const reason=Object.hasOwn(messages,error.reason)?error.reason:'source_download_failed';failures.push(reason);return reason;
   };
   async function tryCandidates(candidates,matchQuery=query,{limit=4,defer=true}={}){
    const unique=new Map();
    for(const candidate of candidates){
     const page=songSourcePage(candidate.url);
     if(page&&!seen.has(page.url)&&!blocked.has(page.provider)&&!unique.has(page.url))unique.set(page.url,{...candidate,...page});
    }
    const pending=[...unique.values()];let tried=0;
    for(let index=0;index<pending.length;index++){
     const candidate=pending[index];
     cancelled(signal);if(timedOut||attempt>=MAX_SOURCE_ATTEMPTS)return null;if(seen.has(candidate.url)||blocked.has(candidate.provider))continue;
     // Give later providers a turn before spending the rest of the shared budget.
     // Duplicates and a newly gated host never consume that turn's attempt limit.
     if(tried>=limit){if(defer&&!deferred.has(candidate.url))deferred.set(candidate.url,{candidate,matchQuery});continue;}
     seen.add(candidate.url);deferred.delete(candidate.url);attempt++;tried++;
     const remaining=pending.slice(index+1).filter(value=>!seen.has(value.url)&&!blocked.has(value.provider)).length;
     const total=Math.min(MAX_SOURCE_ATTEMPTS,attempt+Math.min(limit-tried,remaining));
     onProgress('searching',{provider:candidate.provider,attempt,total,phase:failures.length?'fallback':'try',previousFailure:failures.at(-1),progress:.08});
     try{return await download(query,candidate,{signal,findSignal,onProgress,matchQuery,attempt,total,durationEvidence:[...durationEvidence.values()]});}
     catch(error){remember(error);if(error.scope==='provider'||gatedProviders.get(candidate.provider)?.has(error.reason))blocked.add(candidate.provider);}
    }
    return null;
   }
   async function tryCatalogues(matchQuery){
    for(const discover of catalogueProviders.slice(0,4)){
     cancelled(signal);if(timedOut||attempt>=MAX_SOURCE_ATTEMPTS)return null;if(blocked.has('qqmusic'))continue;
     onProgress('searching',{provider:'qqmusic',phase:'search',progress:.04});
     let candidates=[];try{candidates=await discover(matchQuery,{fetchImpl,signal:findSignal,matches:songSourceMatches});}catch(error){remember(error);}
     for(const candidate of candidates){
      const page=songSourcePage(candidate.url),title=clean(candidate.title),artist=clean(candidate.artist),duration=candidate.duration;
      if(candidate.catalogue===true&&candidate.official===true&&page&&title&&artist&&title.length<=300&&artist.length<=160&&Number.isFinite(duration)&&duration>=60&&duration<=900&&songSourceMatches(matchQuery,title,artist)){
       durationEvidence.set(`${page.url}\0${key(title)}\0${key(artist)}\0${duration}`,{provider:page.provider,id:page.id,url:page.url,title,artist,duration});
      }
     }
     const found=await tryCandidates(candidates,matchQuery);if(found)return found;
    }
    return null;
   }
   // Public catalogue entries carry their exact title, artist and access flags.
   // This path does not require an LLM search to discover a freely available song.
   const catalogueHit=await tryCatalogues(query);if(catalogueHit)return catalogueHit;
   if(timedOut)return unavailable('source_not_found');
   // YouTube, Bilibili and Netease are searched at once; the best-scoring recordings are tried in order.
   let preferDomestic=false;
   if(directList.length){
    onProgress('searching',{phase:'search',provider:'direct',message:`正在同时查找《${query}》的完整音源。`,progress:.05});
    const apiKey=await getApiKey();
    // The catalogue's first official entry with this exact title names the performer people mean (QQ lists the best known first).
    const catalogueArtist=[...durationEvidence.values()].find(reference=>key(reference.title)===key(query))?.artist||'';
    const direct=await findDirect(query,{sources:directList,signal:findSignal,artistHint:catalogueArtist,identify:apiKey?(title,evidence,{signal:identifySignal})=>identifySong(title,evidence,{apiKey,fetchImpl,signal:identifySignal}):null}).catch(error=>{cancelled(signal);return {ranked:[],report:{}};});
    preferDomestic=Boolean(direct.report?.youtube?.error)&&((direct.report?.bilibili?.count||0)>0||(direct.report?.netease?.count||0)>0);
    const directHit=await tryCandidates(direct.ranked,query,{limit:DIRECT_CANDIDATE_LIMIT,defer:false});if(directHit)return directHit;
   }
   if(timedOut)return unavailable('source_not_found');
   if(attempt>=MAX_SOURCE_ATTEMPTS)return unavailable('source_exhausted');
   let candidates=[],results=[],searchFailure='';
   try{({candidates,results}=await search(query,findSignal));}catch(error){cancelled(signal);searchFailure=error.reason||'source_search_unavailable';}
   const orderedCandidates=preferDomestic?[...candidates.filter(c=>c.provider!=='archive'&&c.provider!=='youtube'),...candidates.filter(c=>c.provider==='youtube')]:candidates.filter(candidate=>candidate.provider!=='archive');
   const platformHit=await tryCandidates(orderedCandidates);if(platformHit)return platformHit;
   if(timedOut)return unavailable('source_not_found');
   if(attempt>=MAX_SOURCE_ATTEMPTS)return unavailable('source_exhausted');
   cancelled(signal);onProgress('searching',{message:'正在查找可直接下载的公开曲库。',progress:.08});
   const identity=await identifySong(query,results,{apiKey:await getApiKey(),fetchImpl,signal:findSignal});cancelled(signal);if(timedOut)return unavailable('source_not_found');
   const archiveArtist=identity?simplified(identity.artist):'';
   const archiveQuery=identity?`${identity.title} - ${archiveArtist}`:query;
   if(key(archiveQuery)!==key(query)){
    const identifiedHit=await tryCatalogues(archiveQuery);if(identifiedHit)return identifiedHit;
    if(attempt>=MAX_SOURCE_ATTEMPTS)return unavailable('source_exhausted');
   }
   const publicSources=await discoverArchiveSongs(archiveQuery,{fetchImpl,signal:findSignal,items:results.map(item=>item.url),searchTerms:archiveArtist?[archiveArtist]:[]}).catch(error=>{if(signal?.aborted)throw fail('source_cancelled');failures.push(error.reason||'source_search_unavailable');return [];});
   const archiveHit=await tryCandidates(publicSources,archiveQuery);if(archiveHit)return archiveHit;
   if(timedOut)return unavailable('source_not_found');
   // A broad web search often returns articles or remixes. Search each remaining
   // public platform once with the grounded identity; never repeat gated hosts.
   const orderedSites=preferDomestic?[...searchSites].sort((a,b)=>(a==='bilibili.com'?-1:1)-(b==='bilibili.com'?-1:1)):searchSites;
   for(const site of (searchFailure?[]:orderedSites).slice(0,2)){
    const provider=site==='youtube.com'?'youtube':site==='bilibili.com'?'bilibili':null;
    if(!provider||blocked.has(provider)||timedOut||attempt>=MAX_SOURCE_ATTEMPTS)continue;
    cancelled(signal);onProgress('searching',{provider,phase:'search',progress:.08});
    try{const targeted=await search(archiveQuery,findSignal,site);const found=await tryCandidates(targeted.candidates.filter(candidate=>candidate.provider===provider),archiveQuery);if(found)return found;}
    catch(error){remember(error);}
   }
   // Revisit only untried candidates. Earlier per-round limits are scheduling,
   // not a reason to report exhaustion while the global budget remains unused.
   for(const {candidate,matchQuery} of deferred.values()){
    if(timedOut||attempt>=MAX_SOURCE_ATTEMPTS)break;
    const found=await tryCandidates([candidate],matchQuery,{limit:1,defer:false});if(found)return found;
   }
   if(timedOut)return unavailable('source_not_found');
   const reasons=[...new Set(failures)];
   return unavailable(attempt>1||reasons.length>1?'source_exhausted':reasons[0]||searchFailure||'source_not_found');
  }catch(error){return unavailable(userSignal?.aborted?'source_cancelled':timedOut||hardTimedOut?'source_not_found':error.reason||'source_search_unavailable');}
  finally{clearTimeout(timer);clearTimeout(hardTimer);}
 }
 return {cacheRoot:root,acquire(query,options={}){const task=tail.then(()=>options?.signal?.aborted?unavailable('source_cancelled'):acquireNow(query,options));tail=task.catch(()=>{});return task;}};
}

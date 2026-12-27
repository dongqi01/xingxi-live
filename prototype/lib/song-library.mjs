import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomBytes,createHmac} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const execute=promisify(execFile);
const PROJECT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const FORMATS={'.mp3':{mime:'audio/mpeg',demuxer:'mp3'},'.ogg':{mime:'audio/ogg',demuxer:'ogg'},'.wav':{mime:'audio/wav',demuxer:'wav'},'.flac':{mime:'audio/flac',demuxer:'flac'},'.m4a':{mime:'audio/mp4',demuxer:'mov'}};
const KINDS=new Set(['original-recording','instrumental','own-vocal','voice-reference','character-cover','unknown']);
const RELATIONS=['vocalId','instrumentalId','ownVocalId','sourceId','referenceId'];
const ID=/^song_[a-f0-9]{32}$/;
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
const clean=(value,max=160)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';
const fault=(code,message)=>Object.assign(new Error(message),{code});
const comparable=value=>process.platform==='win32'?path.normalize(value).toLowerCase():path.normalize(value);
const same=(a,b)=>comparable(a)===comparable(b);
function inside(root,file){const rel=path.relative(root,file);return rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep));}
const digits={'零':'0','〇':'0','一':'1','二':'2','两':'2','三':'3','四':'4','五':'5','六':'6','七':'7','八':'8','九':'9'};
export function normalizeSongQuery(value){
  return clean(value,300).normalize('NFKC').toLowerCase().replace(/[零〇一二两三四五六七八九]{2,}/g,word=>[...word].map(c=>digits[c]).join('')).replace(/[^\p{L}\p{N}]/gu,'');
}
export function parseSongFilename(filename){
  const extension=path.extname(filename).toLowerCase();
  // QQ's terminal quality suffix is not part of the title. Version labels such
  // as "faster version", "Live" and "伴奏" remain meaningful and are preserved.
  const stem=path.basename(filename,path.extname(filename)).replace(/_(?:N|H|L|M|S|HQ|SQ|320|128|192)(?:_\d+)?$/i,'').trim();
  let parts=stem.split(/\s+[-–—]\s+/u);
  if(parts.length===1){const compact=stem.match(/^([\p{Script=Han}\d ]+)[-–—](.+)$/u);if(compact)parts=[compact[1],compact[2]];}
  return {title:clean(parts.length>1?parts.slice(1).join(' - '):stem),artist:clean(parts.length>1?parts[0]:''),format:extension.slice(1)};
}
function numericAliases(title){
  if(!/^\d{2,8}$/.test(title))return [];
  return [[...title].map(c=>'零一二三四五六七八九'[Number(c)]).join('')];
}
function metadata(value){
  if(!plain(value))return {};
  const out={};
  for(const key of ['title','artist'])if(typeof value[key]==='string')out[key]=clean(value[key]);
  if(Array.isArray(value.aliases))out.aliases=[...new Set(value.aliases.map(v=>clean(v,100)).filter(Boolean))].slice(0,24);
  if(KINDS.has(value.kind))out.kind=value.kind;
  if(plain(value.relations))out.relations=Object.fromEntries(RELATIONS.filter(key=>ID.test(value.relations[key]||'')).map(key=>[key,value.relations[key]]));
  return out;
}
function probeData(value){
  if(!plain(value))return null;
  return {hasAudio:value.hasAudio===true,title:clean(value.title),artist:clean(value.artist),duration:Number.isFinite(value.duration)&&value.duration>0?value.duration:null};
}
/** No shell, network protocol, arbitrary demuxer, credential or full tag read. */
export async function probeSongFile(file,{ffprobe='ffprobe',timeoutMs=5000}={}){
  const format=FORMATS[path.extname(file).toLowerCase()];if(!format)return {hasAudio:false};
  const movOptions=format.demuxer==='mov'?['-enable_drefs','0','-use_absolute_path','0']:[];
  const {stdout}=await execute(ffprobe,['-v','error','-protocol_whitelist','file,pipe','-f',format.demuxer,...movOptions,'-i',file,'-show_entries','format=duration:format_tags=title,artist:stream=codec_type,codec_tag_string','-of','json'],{windowsHide:true,timeout:timeoutMs,maxBuffer:131072,encoding:'utf8'});
  const result=JSON.parse(stdout),tags=result.format?.tags||{};
  return {hasAudio:Array.isArray(result.streams)&&result.streams.some(stream=>stream.codec_type==='audio'&&!['enca','drms'].includes(stream.codec_tag_string)),title:clean(tags.title||tags.TITLE),artist:clean(tags.artist||tags.ARTIST),duration:Number(result.format?.duration)||null};
}

/**
 * Public values have no paths. resolve() is server-internal and must never be
 * serialized into a response. Calling code streams only its returned file.
 * Own vocals are explicitly declared by the host, never inferred from a song.
 */
export function createSongLibrary({roots=[{path:path.join(os.homedir(),'Music'),kind:'original-recording'},{path:path.join(PROJECT,'public','art'),kind:'instrumental'},{path:path.join(PROJECT,'audio','song-sources'),kind:'original-recording'}],metadataPath=path.join(PROJECT,'data','song-library.json'),probe=probeSongFile,maxFiles=2000,maxEntries=20000,maxDepth=8,now=Date.now}={}){
  if(!Array.isArray(roots)||!roots.length||typeof probe!=='function')throw new TypeError('Song library roots and probe are required');
  const sources=roots.map(root=>typeof root==='string'?{path:root,kind:'unknown'}:root).map(root=>{
    if(!plain(root)||typeof root.path!=='string'||!path.isAbsolute(root.path)||/^(?:\\\\|\/\/)/.test(root.path))throw new TypeError('Song root must be an absolute local directory');
    return {path:path.resolve(root.path),kind:KINDS.has(root.kind)?root.kind:'unknown'};
  });
  const configPath=metadataPath===null?null:path.resolve(metadataPath);
  let salt,entries={},loaded=false,tracks=new Map(),tail=Promise.resolve();
  const serial=work=>{const task=tail.then(work);tail=task.catch(()=>{});return task;};
  async function load(){
    if(loaded)return;
    if(configPath){
      try{
        const stat=await fs.lstat(configPath);if(stat.isSymbolicLink()||!stat.isFile()||stat.size>8388608)throw fault('SONG_METADATA_INVALID','歌库配置文件无效');
        const value=JSON.parse(await fs.readFile(configPath,'utf8'));
        if(value.version!==1||!/^[a-f0-9]{64}$/.test(value.salt)||!plain(value.entries))throw fault('SONG_METADATA_INVALID','歌库配置格式无效');
        salt=value.salt;entries=Object.fromEntries(Object.entries(value.entries).filter(([id])=>ID.test(id)).map(([id,v])=>[id,{...metadata(v),...(plain(v?.cache)?{cache:{size:v.cache.size,mtimeMs:v.cache.mtimeMs,probe:probeData(v.cache.probe)}}:{})}]));
      }catch(error){if(error.code!=='ENOENT')throw fault('SONG_METADATA_INVALID','歌库配置无法读取，请检查本机配置文件；未覆盖原文件。');}
    }
    salt||=randomBytes(32).toString('hex');loaded=true;
  }
  async function save(){
    if(!configPath)return false;
    await fs.mkdir(path.dirname(configPath),{recursive:true});
    // Other processes (the overnight song batch, a second server) write this file
    // too. Keep the titles and entries they added instead of overwriting them with
    // this process's older copy (2026-11-05: five new songs were left titled "source").
    try{
      const disk=JSON.parse(await fs.readFile(configPath,'utf8'));
      if(disk?.version===1&&disk.salt===salt&&plain(disk.entries))for(const [id,value] of Object.entries(disk.entries)){
        if(!ID.test(id))continue;
        const theirs=metadata(value),mine=entries[id];
        if(!mine){entries[id]={...theirs,...(plain(value?.cache)?{cache:{size:value.cache.size,mtimeMs:value.cache.mtimeMs,probe:probeData(value.cache.probe)}}:{})};continue;}
        for(const [key,field] of Object.entries(theirs))if(mine[key]===undefined)mine[key]=field;
      }
    }catch{}
    const temporary=configPath+'.'+randomBytes(6).toString('hex')+'.tmp';
    try{await fs.writeFile(temporary,JSON.stringify({version:1,salt,entries},null,2)+'\n',{encoding:'utf8',flag:'wx',mode:0o600});await fs.rename(temporary,configPath);}
    finally{await fs.unlink(temporary).catch(()=>{});}
    return true;
  }
  function publicTrack(track){
    const overrides=metadata(entries[track.id]),title=overrides.title||track.title,artist=overrides.artist??track.artist;
    const aliases=[...new Set([...(overrides.aliases||[]),...numericAliases(title),...(track.filenameTitle&&normalizeSongQuery(track.filenameTitle)!==normalizeSongQuery(title)?[track.filenameTitle]:[])])];
    return {id:track.id,title,artist,aliases,format:track.format,duration:track.duration,kind:overrides.kind||track.kind,relations:{...(overrides.relations||{})}};
  }
  function listed(){return [...tracks.values()].map(publicTrack).sort((a,b)=>a.title.localeCompare(b.title,'zh-Hans')||a.artist.localeCompare(b.artist,'zh-Hans')||a.id.localeCompare(b.id));}
  async function secureFile(track){
    try{
      if((await fs.lstat(track.sourcePath)).isSymbolicLink())return null;
      if(!same(await fs.realpath(track.sourcePath),track.root))return null;
      const relative=path.relative(track.root,track.path);if(!inside(track.root,track.path))return null;
      let cursor=track.root;
      for(const part of relative.split(path.sep)){cursor=path.join(cursor,part);if((await fs.lstat(cursor)).isSymbolicLink())return null;}
      const real=await fs.realpath(track.path);if(!inside(track.root,real)||!same(real,track.path))return null;
      const stat=await fs.stat(real);if(!stat.isFile()||stat.size<=0)return null;
      return {path:real,stat};
    }catch{return null;}
  }
  const api={
    list:listed,
    get(id){const track=typeof id==='string'?tracks.get(id):null;return track?publicTrack(track):null;},
    refresh(){return serial(async()=>{
      await load();const next=new Map(),seen=new Set(),ignored={unsupported:0,encrypted:0,symlinks:0,invalidAudio:0,unreadable:0,limit:0},errors=[];let visited=0;
      async function walk(directory,root,source,depth){
        if(depth>maxDepth||visited>=maxEntries||next.size>=maxFiles){ignored.limit++;return;}
        let files;try{
          const real=await fs.realpath(directory);
          if((await fs.lstat(directory)).isSymbolicLink()||!inside(root,real)||!same(real,directory)){ignored.symlinks++;return;}
          files=await fs.readdir(directory,{withFileTypes:true});
        }catch{ignored.unreadable++;return;}
        files.sort((a,b)=>a.name.localeCompare(b.name));
        for(const item of files){
          if(++visited>maxEntries||next.size>=maxFiles){ignored.limit++;break;}
          const file=path.join(directory,item.name);
          if(item.isSymbolicLink()){ignored.symlinks++;continue;}
          if(item.isDirectory()){await walk(file,root,source,depth+1);continue;}
          if(!item.isFile())continue;
          const extension=path.extname(item.name).toLowerCase();
          if(/^\.(?:mgg\d*|qmc\w*|mflac\d*|ncm|kgm|kwm)$/i.test(extension)){ignored.encrypted++;continue;}
          if(!FORMATS[extension]){ignored.unsupported++;continue;}
          const candidate={path:file,root,sourcePath:source.path};const secured=await secureFile(candidate);
          if(!secured){ignored.unreadable++;continue;}
          const key=comparable(secured.path);if(seen.has(key))continue;seen.add(key);
          const id='song_'+createHmac('sha256',salt).update(key).digest('hex').slice(0,32),previous=entries[id]||{};
          let details=previous.cache?.size===secured.stat.size&&previous.cache?.mtimeMs===secured.stat.mtimeMs?probeData(previous.cache.probe):null;
          if(!details){try{details=probeData(await probe(secured.path));}catch(error){ignored.invalidAudio++;if(error.code==='ENOENT'&&!errors.includes('FFPROBE_UNAVAILABLE'))errors.push('FFPROBE_UNAVAILABLE');continue;}}
          if(!details?.hasAudio){ignored.invalidAudio++;continue;}
          const parsed=parseSongFilename(item.name);
          next.set(id,{id,path:secured.path,root,sourcePath:source.path,title:details.title||parsed.title,filenameTitle:parsed.title,artist:details.artist||parsed.artist,format:parsed.format,duration:details.duration,kind:source.kind});
          entries[id]={...metadata(previous),cache:{size:secured.stat.size,mtimeMs:secured.stat.mtimeMs,probe:details}};
        }
      }
      for(const source of sources){
        try{const stat=await fs.lstat(source.path);if(stat.isSymbolicLink()){ignored.symlinks++;continue;}if(!stat.isDirectory()){errors.push('ROOT_NOT_DIRECTORY');continue;}const root=await fs.realpath(source.path);await walk(root,root,source,0);}
        catch(error){errors.push(error.code==='ENOENT'?'ROOT_NOT_FOUND':'ROOT_UNREADABLE');}
      }
      tracks=next;let persisted=false;try{persisted=await save();}catch{errors.push('METADATA_WRITE_FAILED');}
      const result=listed();return {count:result.length,tracks:result,ignored,errors:[...new Set(errors)],refreshedAt:now(),persisted};
    });},
    search(query){
      const q=normalizeSongQuery(query);if(!q)return {status:'not-found',track:null,candidates:[]};
      if(ID.test(query||'')){const track=api.get(query);return track?{status:'match',track,candidates:[track]}:{status:'not-found',track:null,candidates:[]};}
      const scored=listed().map(track=>{
        const titles=[track.title,...track.aliases],artist=normalizeSongQuery(track.artist);
        const names=titles.flatMap(title=>[title,track.artist+' '+title,title+' '+track.artist,track.artist+'的'+title]).map(normalizeSongQuery);
        let score=names.includes(q)?100:artist&&q===artist?80:0;
        if(!score&&q.length>=2&&(names.some(name=>name.includes(q))||artist.includes(q)))score=40;
        return {track,score};
      }).filter(row=>row.score>0).sort((a,b)=>b.score-a.score||a.track.title.localeCompare(b.track.title));
      const top=scored[0]?.score,candidates=scored.filter(row=>row.score===top).map(row=>row.track);
      return {status:candidates.length===1?'match':candidates.length?'ambiguous':'not-found',track:candidates.length===1?candidates[0]:null,candidates:candidates.slice(0,20)};
    },
    async resolve(id){
      if(typeof id!=='string'||!ID.test(id))return null;const track=tracks.get(id);if(!track)return null;
      const resolved=await secureFile(track);return resolved?{path:resolved.path,mime:FORMATS['.'+track.format].mime,size:resolved.stat.size,track:publicTrack(track)}:null;
    },
    setMetadata(id,patch){return serial(async()=>{
      await load();if(typeof id!=='string'||!tracks.has(id))throw fault('SONG_NOT_FOUND','歌库中没有这首歌');
      if(!plain(patch)||('kind'in patch&&!KINDS.has(patch.kind)))throw fault('INVALID_SONG_METADATA','歌曲类型无效');
      const update=metadata(patch);
      for(const related of Object.values(update.relations||{}))if(!tracks.has(related))throw fault('SONG_RELATION_NOT_FOUND','关联的音轨不在歌库中');
      const previous=entries[id];entries[id]={...previous,...update};
      try{await save();}catch(error){entries[id]=previous;throw fault('METADATA_WRITE_FAILED','歌曲设置保存失败');}
      return api.get(id);
    });},
  };
  return api;
}

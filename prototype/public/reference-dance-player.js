import * as THREE from './vendor/three.module.js';

const FORMAT='ajing-layered-baked-v1',PART_SETS=[
 // V25 bakes: split upper-arm/forearm cards. V26 bakes: one continuous sleeve and wrist ruffle per arm.
 ['forearmL','forearmR','handL','handR','head','legL','legR','rearHair','tail','torso','upperArmL','upperArmR'],
 ['cuffL','cuffR','handL','handR','head','legL','legR','rearHair','sleeveL','sleeveR','tail','torso'],
].map(set=>set.join(','));
const clipCache=new Map(),MAX_BYTES=1_000_000,MAX_TRANSFER_BYTES=Math.ceil(MAX_BYTES/3)*4+1024;
const requireValue=(condition,message)=>{if(!condition)throw Error('参考舞蹈：'+message);};
const aborted=signal=>{if(signal?.aborted)throw new DOMException('参考舞蹈准备已取消。','AbortError');};
function arrayBuffer(value){if(value instanceof ArrayBuffer)return value;if(ArrayBuffer.isView(value))return value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength);throw Error('参考舞蹈二进制格式无效。');}

/** Decode verified baked geometry, never re-run a pose estimator or choreography. */
export function decodeReferenceDance(manifest,input){
 requireValue(manifest?.schemaVersion===1&&manifest.format===FORMAT,'不支持的动作包版本。');
 requireValue(typeof manifest.clipId==='string'&&/^[a-z0-9_-]{1,80}$/i.test(manifest.clipId),'片段 ID 无效。');
 const {fps,duration,frameCount}=manifest;
 requireValue(Number.isFinite(fps)&&fps>=6&&fps<=60&&Number.isFinite(duration)&&duration>0&&duration<=60&&Number.isInteger(frameCount)&&frameCount===Math.round(fps*duration),'帧率或时长无效。');
 requireValue(manifest.identity?.rig==='ajing-rig-v07'&&manifest.identity.height===3.7,'精绘角色身份不匹配。');
 requireValue(Array.isArray(manifest.parts)&&PART_SETS.includes(manifest.parts.map(p=>p.name).sort().join(',')),'精绘身体部件不完整。');
 const data=arrayBuffer(input);requireValue(data.byteLength===manifest.data?.byteLength&&data.byteLength<=MAX_BYTES,'动作数据长度不匹配。');
 function view(spec,expected){
  const Type={float32:Float32Array,uint16:Uint16Array,uint32:Uint32Array}[spec?.type];
  requireValue(Type&&Number.isInteger(spec.offset)&&Number.isInteger(spec.length)&&spec.offset>=0&&spec.length>=0&&spec.offset%Type.BYTES_PER_ELEMENT===0&&spec.offset+spec.length*Type.BYTES_PER_ELEMENT<=data.byteLength,'动作数据越界。');
  requireValue(expected===undefined||spec.length===expected,'动作数组形状不匹配。');
  const result=new Type(data,spec.offset,spec.length);if(Type===Float32Array)requireValue(result.every(Number.isFinite),'动作包含无效数字。');return result;
 }
 requireValue(Array.isArray(manifest.programs)&&manifest.programs.length>0&&manifest.programs.length<=8&&Array.isArray(manifest.materials)&&manifest.materials.length<=2000&&Array.isArray(manifest.uniformValues),'材质数据无效。');
 const parts=manifest.parts.map(p=>{
  requireValue(Number.isInteger(p.vertices)&&p.vertices>0&&p.vertices<=2500&&Number.isInteger(p.positions?.rank)&&p.positions.rank>=0&&p.positions.rank<=frameCount,'顶点或基向量数量无效。');
  const n=p.vertices*3,rank=p.positions.rank,attributes={};
  for(const [name,a]of Object.entries(p.attributes??{})){requireValue(['uv','normal','color'].includes(name)&&Number.isInteger(a.size)&&a.size>=1&&a.size<=4,'顶点属性无效。');attributes[name]={size:a.size,array:view(a.view,p.vertices*a.size)};}
  const indices=p.indices?view(p.indices):null;if(indices)requireValue(indices.every(i=>i<p.vertices),'三角索引越界。');
  const materials=view(p.materialIndices,frameCount);requireValue(materials.every(i=>i<manifest.materials.length),'材质索引越界。');
  return {...p,rank,mean:view(p.positions.mean,n),basis:view(p.positions.basis,rank*n),coefficients:view(p.positions.coefficients,frameCount*rank),matrices:view(p.matrices,frameCount*16),orders:view(p.renderOrders,frameCount),materialIndices:materials,attributes,indices};
 });
 return {manifest,clipId:manifest.clipId,fps,duration,frameCount,parts};
}

export function referenceDanceFrame(time,{fps,frameCount}){
 const safe=Number.isFinite(time)?Math.max(0,time):0;
 // The original 24/16 fps reference used frame holds. Do not interpolate
 // categorical hand shapes or make new motion between source observations.
 return Math.min(frameCount-1,Math.floor(safe*fps+1e-7));
}

/** A separate mesh group keeps live singing/idle geometry and hand state intact. */
export function createReferenceDancePlayer(clip,{textures,ownsTextures=false}={}){
 const {manifest}=clip;requireValue(textures instanceof Map,'纹理尚未准备。');
 for(const [id,spec]of Object.entries(manifest.textures)){
  const texture=textures.get(id);requireValue(texture?.isTexture,'缺少原精绘纹理。');
  const source=texture.image??texture.source?.data,width=source?.naturalWidth||source?.width,height=source?.naturalHeight||source?.height;
  requireValue(width===spec.width&&height===spec.height,'精绘纹理尺寸已改变。');
  texture.colorSpace=spec.colorSpace;texture.flipY=spec.flipY;texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=false;texture.needsUpdate=true;
 }
 const uniform=value=>{
  if(value&&typeof value==='object'&&!Array.isArray(value)&&value.texture){const texture=textures.get(value.texture);requireValue(texture?.isTexture,'材质纹理缺失。');return texture;}
  if(value?.matrix){requireValue(value.matrix.length===9||value.matrix.length===16,'矩阵 uniform 无效。');return(value.matrix.length===9?new THREE.Matrix3():new THREE.Matrix4()).fromArray(value.matrix);}
  if(Array.isArray(value)){requireValue(value.length>=2&&value.length<=4&&value.every(Number.isFinite),'向量 uniform 无效。');return(value.length===2?new THREE.Vector2():value.length===3?new THREE.Vector3():new THREE.Vector4()).fromArray(value);}
  requireValue(value===null||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value),'材质 uniform 无效。');return value;
 };
 const materials=manifest.materials.map(record=>{
  const program=manifest.programs[record.program];requireValue(program&&typeof program.vertexShader==='string'&&typeof program.fragmentShader==='string'&&Array.isArray(program.uniformNames)&&record.values.length===program.uniformNames.length,'生产 shader 状态不匹配。');
  const uniforms=Object.fromEntries(program.uniformNames.map((name,i)=>{requireValue(typeof name==='string'&&/^u[A-Za-z0-9_]+$/.test(name)&&Number.isInteger(record.values[i])&&record.values[i]<manifest.uniformValues.length,'uniform 索引无效。');return[name,{value:uniform(manifest.uniformValues[record.values[i]])}];}));
  requireValue([THREE.NormalBlending,THREE.NoBlending].includes(record.blending),'混合方式无效。');
  return new THREE.ShaderMaterial({vertexShader:program.vertexShader,fragmentShader:program.fragmentShader,defines:program.defines,uniforms,transparent:record.transparent,premultipliedAlpha:record.premultipliedAlpha,depthTest:record.depthTest,depthWrite:record.depthWrite,side:record.side,opacity:record.opacity,alphaTest:record.alphaTest,blending:record.blending,toneMapped:false});
 });
 const group=new THREE.Group();group.name='reference-dance:'+clip.clipId;group.visible=false;
 group.userData={referenceDance:true,clipId:clip.clipId,identity:manifest.identity};
 const parts=clip.parts.map(part=>{
  const geometry=new THREE.BufferGeometry(),positions=new THREE.BufferAttribute(new Float32Array(part.vertices*3),3);positions.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute('position',positions);
  for(const [name,a]of Object.entries(part.attributes))geometry.setAttribute(name,new THREE.BufferAttribute(a.array,a.size));
  if(part.indices)geometry.setIndex(new THREE.BufferAttribute(part.indices,1));geometry.setDrawRange(part.drawStart,part.drawCount);
  const mesh=new THREE.Mesh(geometry,materials[part.materialIndices[0]]);mesh.name='part:'+part.name;mesh.matrixAutoUpdate=false;mesh.frustumCulled=false;group.add(mesh);return {...part,geometry,positions,mesh};
 });
 let frame=-1,time=0,disposed=false;
 const player={
  clipId:clip.clipId,duration:clip.duration,fps:clip.fps,frameCount:clip.frameCount,group,
  apply(value){
   requireValue(!disposed,'播放器已释放。');time=Number.isFinite(value)?Math.max(0,Math.min(value,clip.duration)):0;const next=referenceDanceFrame(time,clip);
   if(next!==frame){
    for(const part of parts){
     const out=part.positions.array,n=out.length,start=next*part.rank;
     for(let i=0;i<n;i++){let value=part.mean[i];for(let k=0;k<part.rank;k++)value+=part.coefficients[start+k]*part.basis[k*n+i];out[i]=value;}
     part.positions.needsUpdate=true;part.geometry.computeBoundingBox();part.mesh.matrix.fromArray(part.matrices,next*16);part.mesh.matrixWorldNeedsUpdate=true;part.mesh.material=materials[part.materialIndices[next]];part.mesh.renderOrder=part.orders[next];
    }
    frame=next;
   }
   group.visible=true;group.updateMatrixWorld(true);return {clipId:clip.clipId,frame,time,sourceFrameTime:frame/clip.fps,ended:time>=clip.duration};
  },
  reset(){group.visible=false;frame=-1;time=0;},
  getState(){return{clipId:clip.clipId,frame,time,visible:group.visible,disposed};},
  dispose(){if(disposed)return;disposed=true;group.visible=false;group.removeFromParent();for(const part of parts)part.geometry.dispose();materials.forEach(m=>m.dispose());if(ownsTextures)new Set(textures.values()).forEach(t=>t.dispose());group.clear();},
 };
 player.apply(0);player.reset();return player;
}

async function sha256(bytes){requireValue(globalThis.crypto?.subtle,'浏览器缺少动作完整性校验能力。');const result=await globalThis.crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(result),v=>v.toString(16).padStart(2,'0')).join('');}
function sameOriginUrl(value,base){const result=new URL(value,base);requireValue(['http:','https:'].includes(result.protocol)&&result.origin===base.origin,'只加载本站动作与精绘资源。');return result;}

/** JSON is an explicit transport envelope; the original binary hash stays authoritative. */
export function decodeReferenceDanceTransport(manifest,input){
 const bytes=arrayBuffer(input),spec=manifest.data;
 requireValue(bytes.byteLength<=MAX_TRANSFER_BYTES,'动作传输超过预算。');
 if(spec.transport===undefined||spec.transport==='binary')return bytes;
 requireValue(spec.transport==='json-base64','不支持的动作传输格式。');
 requireValue(Number.isInteger(spec.transferByteLength)&&bytes.byteLength===spec.transferByteLength,'动作传输长度不匹配。');
 let envelope;try{envelope=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Error('参考舞蹈：动作 JSON 传输无效。');}
 requireValue(envelope?.encoding==='base64'&&envelope.byteLength===spec.byteLength&&envelope.sha256===spec.sha256,'动作传输声明不匹配。');
 const encoded=envelope.data;
 requireValue(typeof encoded==='string'&&encoded.length===4*Math.ceil(spec.byteLength/3)&&encoded.length%4===0&&/^[A-Za-z0-9+/]*={0,2}$/.test(encoded),'动作 Base64 无效。');
 let raw;try{raw=globalThis.atob(encoded);}catch{throw Error('参考舞蹈：动作 Base64 无效。');}
 requireValue(raw.length===spec.byteLength&&globalThis.btoa(raw)===encoded,'动作 Base64 长度或规范编码无效。');
 return Uint8Array.from(raw,char=>char.charCodeAt(0)).buffer;
}

/** Fetch/cache a compact motion package and prepare its original textures. */
export async function loadReferenceDance(url,{signal,fetchImpl=globalThis.fetch,textureLoader}={}){
 aborted(signal);const base=new URL(url,globalThis.location?.href??'http://localhost/');sameOriginUrl(base.href,new URL(globalThis.location?.href??base.href));
 let clip=clipCache.get(base.href);
 if(!clip){
  const response=await fetchImpl(base.href,{signal,cache:'no-cache'});requireValue(response.ok,'动作清单加载失败。');
  const bytes=await response.arrayBuffer();requireValue(bytes.byteLength<=MAX_BYTES,'动作清单超过预算。');const manifest=JSON.parse(new TextDecoder().decode(bytes));
  const dataUrl=sameOriginUrl(manifest.data?.url,base);requireValue(Number.isInteger(manifest.data?.byteLength)&&manifest.data.byteLength>0&&manifest.data.byteLength<=MAX_BYTES,'动作数据预算无效。');
  const dataResponse=await fetchImpl(dataUrl.href,{signal});requireValue(dataResponse.ok,'动作数据加载失败。');const payload=await dataResponse.arrayBuffer();aborted(signal);const data=decodeReferenceDanceTransport(manifest,payload);
  requireValue(data.byteLength===manifest.data.byteLength&&await sha256(data)===manifest.data.sha256,'动作数据校验失败。');aborted(signal);clip=decodeReferenceDance(manifest,data);clipCache.set(base.href,clip);
 }
 aborted(signal);const textures=new Map(),loader=textureLoader??new THREE.TextureLoader();
 try{
  const results=await Promise.allSettled(Object.entries(clip.manifest.textures).map(async([id,spec])=>{
   const asset=sameOriginUrl(spec.url,base);requireValue(asset.pathname.startsWith('/art/')&&asset.pathname.endsWith('.png'),'只允许当前精绘 PNG 资源。');const texture=await loader.loadAsync(asset.href);textures.set(id,texture);return texture;
  }));
  aborted(signal);const failure=results.find(r=>r.status==='rejected');if(failure)throw failure.reason;
  return createReferenceDancePlayer(clip,{textures,ownsTextures:true});
 }catch(error){new Set(textures.values()).forEach(t=>t.dispose());throw error;}
}

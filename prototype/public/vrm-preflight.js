// Independent VRM 1.0 envelope. The ordinary GLB importer remains unchanged.
import {AVATAR_LIMITS,AvatarAssetError,inspectEmbeddedGlb} from './avatar-asset.js';
export const VRM_LIMITS=Object.freeze({...AVATAR_LIMITS,expressions:64,expressionBinds:1024,springs:64,springJoints:256,colliders:64,constraints:256});
const vrmExtensions=new Set(['VRMC_vrm','VRMC_materials_mtoon','VRMC_springBone','VRMC_springBone_extended_collider','VRMC_node_constraint']);
const baseExtensions=new Set(['KHR_materials_unlit','KHR_materials_clearcoat','KHR_materials_emissive_strength','KHR_materials_ior','KHR_materials_iridescence','KHR_materials_sheen','KHR_materials_specular','KHR_materials_transmission','KHR_materials_volume','KHR_texture_transform']);
const fail=(code,message)=>{throw new AvatarAssetError(code,message);};
const integer=(x,min=0)=>Number.isSafeInteger(x)&&x>=min;
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const checkedArray=(x,max,label)=>{if(!Array.isArray(x)||x.length>max)fail('INVALID_VRM',`${label} 无效或超出预算。`);return x;};
const number=(x,min,max,label)=>{if(!Number.isFinite(x)||x<min||x>max)fail('INVALID_VRM',`${label} 数值无效。`);};
const vector=(x,n,label,min=-100,max=100)=>{if(!Array.isArray(x)||x.length!==n)fail('INVALID_VRM',`${label} 向量无效。`);x.forEach(v=>number(v,min,max,label));};
export const REQUIRED_HUMAN_BONES=Object.freeze(['hips','spine','head',...['left','right'].flatMap(side=>['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot'].map(k=>side+k))]);
export const HUMAN_BONES=Object.freeze([...REQUIRED_HUMAN_BONES,'chest','upperChest','neck','jaw','leftEye','rightEye',...['left','right'].flatMap(s=>[s+'Shoulder',s+'Toes',...['ThumbMetacarpal','ThumbProximal','ThumbDistal',...['Index','Middle','Ring','Little'].flatMap(f=>['Proximal','Intermediate','Distal'].map(j=>f+j))].map(f=>s+f)])]);

function unpack(input){
 const bytes=input instanceof ArrayBuffer?new Uint8Array(input):input;
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<28||bytes.byteLength>VRM_LIMITS.fileBytes)fail('INVALID_FILE','请选择预算内的完整自包含 VRM 文件。');
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==bytes.length)fail('INVALID_GLB','VRM 必须使用完整 glTF 2.0 二进制容器。');
 let cursor=12,json,bin;
 while(cursor<bytes.length){
  if(cursor+8>bytes.length)fail('INVALID_GLB','VRM 数据块不完整。');
  const length=d.getUint32(cursor,true),type=d.getUint32(cursor+4,true);if(length%4||cursor+8+length>bytes.length)fail('INVALID_GLB','VRM 数据块越界。');
  const chunk=bytes.subarray(cursor+8,cursor+8+length);
  if(cursor===12&&type===0x4e4f534a){if(length>VRM_LIMITS.jsonBytes)fail('BUDGET_EXCEEDED','模型描述超出预算。');try{json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(chunk));}catch{fail('INVALID_GLTF','VRM JSON 无效。');}}
  else if(json&&!bin&&type===0x004e4942)bin=chunk;else fail('INVALID_GLB','只接受一个 JSON 与一个内嵌 BIN 数据块。');cursor+=8+length;
 }
 if(!object(json)||!bin)fail('INVALID_GLB','模型缺少 JSON 或 BIN 数据。');return {json,bin};
}
function pack(json,bin){
 const text=new TextEncoder().encode(JSON.stringify(json)),n=Math.ceil(text.length/4)*4,result=new Uint8Array(28+n+bin.length),d=new DataView(result.buffer);
 d.setUint32(0,0x46546c67,true);d.setUint32(4,2,true);d.setUint32(8,result.length,true);d.setUint32(12,n,true);d.setUint32(16,0x4e4f534a,true);result.fill(32,20,20+n);result.set(text,20);d.setUint32(20+n,bin.length,true);d.setUint32(24+n,0x004e4942,true);result.set(bin,28+n);return result;
}
function checkTree(value,path=[],depth=0){
 if(depth>64)fail('INVALID_VRM','模型字段嵌套过深。');
 if(typeof value==='number'&&!Number.isFinite(value))fail('INVALID_VRM','模型包含非有限数值。');
 if(!value||typeof value!=='object')return;
 for(const[key,child]of Object.entries(value)){
  if(key==='uri')fail('EXTERNAL_RESOURCE','VRM 不允许外部、data 或已有 blob 资源。');
  if(['__proto__','prototype','constructor'].includes(key))fail('INVALID_VRM','模型包含不支持的字段。');
  if(key==='extensions'){
   if(!object(child))fail('INVALID_VRM','扩展字段必须是对象。');
   for(const name of Object.keys(child)){
    if(!vrmExtensions.has(name)&&!baseExtensions.has(name))fail('UNSUPPORTED_EXTENSION','VRM 含未支持的扩展。');
    if(vrmExtensions.has(name)){
    const valid=(name==='VRMC_vrm'||name==='VRMC_springBone')?path.length===0:name==='VRMC_springBone_extended_collider'?path.length===4&&path[1]==='VRMC_springBone'&&path[2]==='colliders':name==='VRMC_node_constraint'?path.length===2&&path[0]==='nodes':path.length===2&&path[0]==='materials';
    if(!valid)fail('INVALID_VRM','VRM 扩展出现在不允许的位置。');
   }}
  }
  checkTree(child,[...path,key],depth+1);
 }
}
export function inspectEmbeddedVrm(input){
 try{return inspect(input);}catch(error){if(error instanceof AvatarAssetError)throw error;fail('INVALID_VRM','VRM 描述或扩展结构无效。');}
}
function inspect(input){
 const {json,bin}=unpack(input);checkTree(json);
 const vrm=json.extensions?.VRMC_vrm;if(!object(vrm)||vrm.specVersion!=='1.0')fail('UNSUPPORTED_VRM','仅接受 VRM 1.0；旧 VRM0 或仅改后缀的 GLB 不可载入。');
 // Strip only the explicitly validated VRM payloads from a validation copy.
 // All binary accessors, textures, nodes, animations and other extensions still
 // go through the existing strict GLB validator; the original bytes are parsed.
 const projection=structuredClone(json);delete projection.extensions.VRMC_vrm;delete projection.extensions.VRMC_springBone;
 for(const m of projection.materials??[])if(m.extensions)delete m.extensions.VRMC_materials_mtoon;
 for(const n of projection.nodes??[])if(n.extensions)delete n.extensions.VRMC_node_constraint;
 for(const k of ['extensionsUsed','extensionsRequired'])if(projection[k]!==undefined)projection[k]=checkedArray(projection[k],32,k).filter(x=>!vrmExtensions.has(x));
 const {stats}=inspectEmbeddedGlb(pack(projection,bin));
 const node=i=>{if(!integer(i)||!json.nodes[i])fail('INVALID_VRM','VRM 引用了不存在的节点。');return json.nodes[i];};
 const material=i=>{if(!integer(i)||!json.materials?.[i])fail('INVALID_VRM','VRM 引用了不存在的材质。');return json.materials[i];};
 const texture=info=>{if(!object(info)||!integer(info.index)||!json.textures?.[info.index])fail('INVALID_VRM','MToon 引用了不存在的纹理。');if(info.texCoord!==undefined)number(info.texCoord,0,1,'纹理坐标集');};
 const bones=vrm.humanoid?.humanBones;if(!object(bones))fail('INVALID_HUMANOID','缺少标准 humanoid 骨骼映射。');
 const used=new Set();for(const[name,bone]of Object.entries(bones)){if(!HUMAN_BONES.includes(name)||!object(bone))fail('INVALID_HUMANOID','未知的人形骨骼字段。');node(bone.node);if(used.has(bone.node))fail('INVALID_HUMANOID','一个节点不能重复映射多个人形骨骼。');used.add(bone.node);}
 for(const name of REQUIRED_HUMAN_BONES)if(!bones[name])fail('INVALID_HUMANOID',`缺少必需骨骼 ${name}。`);
 const parents=new Map();json.nodes.forEach((n,i)=>(n.children??[]).forEach(c=>parents.set(c,i)));
 const childOf=(child,parent)=>{if(!bones[child]||!bones[parent])return;let p=parents.get(bones[child].node),depth=0;while(p!==undefined&&p!==bones[parent].node&&depth++<128)p=parents.get(p);if(p!==bones[parent].node)fail('INVALID_HUMANOID',`${child} 不在 ${parent} 的骨架链中。`);};
 childOf('spine','hips');childOf('head','spine');for(const s of ['left','right']){childOf(s+'UpperArm','spine');childOf(s+'LowerArm',s+'UpperArm');childOf(s+'Hand',s+'LowerArm');childOf(s+'UpperLeg','hips');childOf(s+'LowerLeg',s+'UpperLeg');childOf(s+'Foot',s+'LowerLeg');childOf(s+'Eye','head');}
 let chest='spine';for(const name of ['chest','upperChest','neck'])if(bones[name]){childOf(name,chest);chest=name;}childOf('head',chest);childOf('jaw','head');
 for(const s of ['left','right']){childOf(s+'Shoulder','spine');if(bones[s+'Shoulder'])childOf(s+'UpperArm',s+'Shoulder');childOf(s+'Toes',s+'Foot');for(const finger of ['Thumb','Index','Middle','Ring','Little']){let parent=s+'Hand';for(const joint of finger==='Thumb'?['Metacarpal','Proximal','Distal']:['Proximal','Intermediate','Distal']){const name=s+finger+joint;if(bones[name]){childOf(name,parent);parent=name;}}}}
 if(!object(vrm.meta)||typeof vrm.meta.name!=='string'||!Array.isArray(vrm.meta.authors)||!vrm.meta.authors.length||vrm.meta.authors.length>32||vrm.meta.authors.some(x=>typeof x!=='string'||x.length>256))fail('INVALID_VRM','缺少有效模型署名。');
 if(vrm.meta.thumbnailImage!==undefined&&(!integer(vrm.meta.thumbnailImage)||!json.images?.[vrm.meta.thumbnailImage]))fail('INVALID_VRM','模型缩略图索引无效。');
 let expressionBinds=0;const expressions={...(vrm.expressions?.preset??{}),...(vrm.expressions?.custom??{})};
 if(Object.keys(expressions).length>VRM_LIMITS.expressions)fail('BUDGET_EXCEEDED','表情数量超出预算。');
 for(const[name,expression]of Object.entries(expressions)){
  if(name.length>80||!object(expression))fail('INVALID_VRM','表情定义无效。');
  for(const bind of checkedArray(expression.morphTargetBinds??[],VRM_LIMITS.expressionBinds,'表情绑定')){
   const n=node(bind.node),mesh=json.meshes[n.mesh];if(!mesh||!integer(bind.index)||mesh.primitives.some(p=>!p.targets?.[bind.index]))fail('INVALID_VRM','表情引用不存在的形态键。');number(bind.weight,0,1,'表情权重');expressionBinds++;
  }
  for(const bind of checkedArray(expression.materialColorBinds??[],128,'颜色绑定')){material(bind.material);if(!['color','emissionColor','shadeColor','matcapColor','rimColor','outlineColor'].includes(bind.type))fail('INVALID_VRM','颜色绑定类型无效。');vector(bind.targetValue,4,'颜色绑定',0,100);expressionBinds++;}
  for(const bind of checkedArray(expression.textureTransformBinds??[],128,'纹理绑定')){material(bind.material);vector(bind.scale,2,'纹理缩放');vector(bind.offset,2,'纹理位移');expressionBinds++;}
  for(const k of ['overrideBlink','overrideLookAt','overrideMouth'])if(expression[k]!==undefined&&!['none','block','blend'].includes(expression[k]))fail('INVALID_VRM','表情覆盖模式无效。');
 }
 if(expressionBinds>VRM_LIMITS.expressionBinds)fail('BUDGET_EXCEEDED','表情绑定总数超出预算。');
 if(vrm.firstPerson?.meshAnnotations)for(const a of checkedArray(vrm.firstPerson.meshAnnotations,VRM_LIMITS.nodes,'第一人称设置')){node(a.node);if(!['auto','both','thirdPersonOnly','firstPersonOnly'].includes(a.type))fail('INVALID_VRM','第一人称类型无效。');}
 if(vrm.lookAt){
  const look=vrm.lookAt;if(!['bone','expression'].includes(look.type))fail('INVALID_VRM','视线驱动类型无效。');if(look.offsetFromHeadBone)vector(look.offsetFromHeadBone,3,'视线偏移',-2,2);
  for(const key of ['rangeMapHorizontalInner','rangeMapHorizontalOuter','rangeMapVerticalDown','rangeMapVerticalUp']){const r=look[key];if(!object(r))fail('INVALID_VRM','视线范围映射缺失。');number(r.inputMaxValue,0.001,180,'视线输入范围');number(r.outputScale,0,look.type==='bone'?90:1,'视线输出范围');}
 }
 let mtoonCount=0,outlines=0;
 for(const m of json.materials??[]){const toon=m.extensions?.VRMC_materials_mtoon;if(!toon)continue;mtoonCount++;if(toon.specVersion!=='1.0')fail('UNSUPPORTED_VRM','仅支持 MToon 1.0。');
  for(const[k,v]of Object.entries(toon))if(k.endsWith('Texture'))texture(v);
  for(const k of ['shadeColorFactor','matcapFactor','parametricRimColorFactor','outlineColorFactor'])if(toon[k]!==undefined)vector(toon[k],3,'MToon 颜色',0,100);
  for(const k of ['shadingToonyFactor','giEqualizationFactor','rimLightingMixFactor','outlineLightingMixFactor'])if(toon[k]!==undefined)number(toon[k],0,1,'MToon 因子');
  for(const k of ['shadingShiftFactor','parametricRimLiftFactor'])if(toon[k]!==undefined)number(toon[k],-1,1,'MToon 明暗偏移');
  for(const k of ['uvAnimationScrollXSpeedFactor','uvAnimationScrollYSpeedFactor','uvAnimationRotationSpeedFactor'])if(toon[k]!==undefined)number(toon[k],-20,20,'MToon 动画速度');
  if(toon.parametricRimFresnelPowerFactor!==undefined)number(toon.parametricRimFresnelPowerFactor,0,100,'MToon 菲涅尔指数');
  if(toon.outlineWidthMode!==undefined&&!['none','worldCoordinates','screenCoordinates'].includes(toon.outlineWidthMode))fail('INVALID_VRM','描边模式无效。');
  if(toon.outlineWidthFactor!==undefined)number(toon.outlineWidthFactor,0,.1,'描边宽度');if(toon.outlineWidthMode&&toon.outlineWidthMode!=='none')outlines++;
 }
 if(outlines&&(stats.renderVertices*2>VRM_LIMITS.vertices||stats.drawCalls*2>VRM_LIMITS.drawCalls))fail('BUDGET_EXCEEDED','包括 MToon 描边的渲染预算超限。');
 const spring=json.extensions?.VRMC_springBone;
 if(spring){
  if(spring.specVersion!=='1.0')fail('UNSUPPORTED_VRM','仅支持 springBone 1.0。');
  const colliders=checkedArray(spring.colliders??[],VRM_LIMITS.colliders,'碰撞体'),groups=checkedArray(spring.colliderGroups??[],64,'碰撞组');
  colliders.forEach(c=>{node(c.node);const shapes=Object.entries(c.shape??{});if(shapes.length!==1||!['sphere','capsule'].includes(shapes[0][0]))fail('INVALID_VRM','碰撞体形状无效。');const[k,s]=shapes[0];vector(s.offset,3,'碰撞中心',-10,10);number(s.radius,0,2,'碰撞半径');if(k==='capsule')vector(s.tail,3,'胶囊末端',-10,10);});
  groups.forEach(g=>checkedArray(g.colliders,64,'碰撞组引用').forEach(i=>{if(!integer(i)||!colliders[i])fail('INVALID_VRM','碰撞组引用越界。');}));
  let count=0;const unique=new Set();for(const s of checkedArray(spring.springs??[],VRM_LIMITS.springs,'弹簧骨链')){
   if(s.center!==undefined)node(s.center);for(const i of checkedArray(s.colliderGroups??[],64,'弹簧碰撞组'))if(!integer(i)||!groups[i])fail('INVALID_VRM','弹簧碰撞组越界。');
   for(const j of checkedArray(s.joints,VRM_LIMITS.springJoints,'弹簧关节')){node(j.node);if(unique.has(j.node))fail('INVALID_VRM','弹簧关节不能重复模拟。');unique.add(j.node);count++;for(const[k,min,max]of [['hitRadius',0,2],['stiffness',0,10],['gravityPower',0,10],['dragForce',0,1]])if(j[k]!==undefined)number(j[k],min,max,'弹簧参数');if(j.gravityDir)vector(j.gravityDir,3,'重力方向',-1,1);}
  }if(count>VRM_LIMITS.springJoints)fail('BUDGET_EXCEEDED','弹簧关节总数超限。');
 }
 const usableExpressions=Object.keys(expressions).filter(k=>expressions[k].morphTargetBinds?.some(b=>b.weight>0)||expressions[k].materialColorBinds?.length||expressions[k].textureTransformBinds?.length);
 // Twist helpers (VRMC_node_constraint): one roll, aim or rotation per node, from a real node, no loops.
 const constraintOf=i=>json.nodes[i]?.extensions?.VRMC_node_constraint,nodeParent=new Map();
 json.nodes?.forEach((n,i)=>{for(const c of n.children??[])nodeParent.set(c,i);});
 const lineage=i=>{const seen=[];for(let at=i;at!==undefined&&seen.length<=json.nodes.length;at=nodeParent.get(at))seen.push(at);return seen;};
 const constraintLinks=new Map();
 json.nodes?.forEach((n,i)=>{const ext=constraintOf(i);if(ext===undefined)return;
  if(!object(ext)||ext.specVersion!=='1.0'||!object(ext.constraint))fail('UNSUPPORTED_VRM','仅支持 node constraint 1.0。');
  const kinds=Object.keys(ext.constraint);if(kinds.length!==1||!['roll','aim','rotation'].includes(kinds[0]))fail('INVALID_VRM','节点约束类型无效。');
  const c=ext.constraint[kinds[0]];if(!object(c))fail('INVALID_VRM','节点约束内容无效。');node(c.source);if(c.source===i)fail('INVALID_VRM','节点约束不能以自身为来源。');
  if(c.weight!==undefined)number(c.weight,0,1,'约束权重');
  if(kinds[0]==='roll'&&!['X','Y','Z'].includes(c.rollAxis))fail('INVALID_VRM','扭转轴无效。');
  if(kinds[0]==='aim'&&!['PositiveX','NegativeX','PositiveY','NegativeY','PositiveZ','NegativeZ'].includes(c.aimAxis))fail('INVALID_VRM','瞄准轴无效。');
  const parent=nodeParent.get(i),needs=[...lineage(c.source),...(kinds[0]==='aim'&&parent!==undefined?lineage(parent):[])];constraintLinks.set(i,needs.filter(x=>constraintOf(x)!==undefined));});
 if(constraintLinks.size>VRM_LIMITS.constraints)fail('BUDGET_EXCEEDED','节点约束数量超限。');
 const constraintState=new Map(),walk=i=>{if(constraintState.get(i)===1)fail('INVALID_VRM','节点约束存在循环依赖。');if(constraintState.get(i)===2)return;constraintState.set(i,1);for(const x of constraintLinks.get(i)??[])walk(x);constraintState.set(i,2);};
 for(const i of constraintLinks.keys())walk(i);
 return {json,stats:{...stats,bytes:input.byteLength,mtoonCount,humanoidBones:Object.keys(bones).length,expressionCount:Object.keys(expressions).length},capabilities:{bones:Object.keys(bones),expressions:usableExpressions,lookAt:vrm.lookAt?.type==='bone'?!!bones.leftEye&&!!bones.rightEye:vrm.lookAt?.type==='expression'&&['lookLeft','lookRight','lookUp','lookDown'].every(k=>usableExpressions.includes(k)),springBone:!!spring?.springs?.length}};
}

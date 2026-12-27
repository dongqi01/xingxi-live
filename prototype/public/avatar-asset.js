import * as THREE from './vendor/three.module.js';
import {createSingingMicrophone, poseSingingMicrophone} from './singing-microphone-3d.js';
import {canUpgradeSingingLegRig,installSingingLegRig,poseSingingLegRig} from './singing-leg-rig-3d.js';
import {poseDanceClap} from './dance-arm-rig-3d.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { clone as cloneSkeleton } from './vendor/SkeletonUtils.js';
import {ACTIONS} from './character-catalog.js';

export const AVATAR_LIMITS = Object.freeze({
  fileBytes: 40 * 1024 * 1024, jsonBytes: 2 * 1024 * 1024,
  nodes: 512, meshes: 96, primitives: 128, drawCalls: 256, materials: 64,
  vertices: 200000, triangles: 250000, accessors: 2048, accessorElements: 8000000,
  morphTargetsPerPrimitive: 64, morphVertices: 4000000,
  joints: 256, animations: 32, animationKeys: 200000,
  images: 16, textures: 32, textureDimension: 2048, texturePixels: 16 * 1024 * 1024,
});
export const AVATAR_CAPABILITY_LABELS = Object.freeze({ mouthOpen: '开口口型', mouthRound: '圆唇口型', mouthSmile: '微笑口型', blink: '双眼眨眼', expressions: '情绪表情', wave: '挥手动作', nod: '点头动作', celebrate: '庆祝动作', blush: '害羞反应', authoredIdle: '预制待机动作', skinned: '蒙皮骨骼', speechEnergy: '语音能量形态键', speechEmphasis: '语音重音形态键' });

export class AvatarAssetError extends Error {
  constructor(code, message) { super(message); this.name = 'AvatarAssetError'; this.code = code; }
}
const fail = (code, message) => { throw new AvatarAssetError(code, message); };
const integer = (v, min = 0) => Number.isSafeInteger(v) && v >= min;
const normalized = name => String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
const clamp = value => Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0;
const allowedExtensions = new Set([
  'KHR_materials_unlit', 'KHR_materials_clearcoat', 'KHR_materials_emissive_strength',
  'KHR_materials_ior', 'KHR_materials_iridescence', 'KHR_materials_sheen',
  'KHR_materials_specular', 'KHR_materials_transmission', 'KHR_materials_volume',
  'KHR_texture_transform',
]);
const componentBytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const typeSize = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
function indexIn(value, array, label) {
  if (!integer(value) || value >= array.length) fail('INVALID_REFERENCE', `${label} 引用了不存在的对象。`);
  return array[value];
}
function limit(value, cap, label) {
  if (value > cap) fail('BUDGET_EXCEEDED', `${label} 超出原型预算（${value} / ${cap}）。`);
}
function list(json, key, cap) {
  const value = json[key] ?? [];
  if (!Array.isArray(value)) fail('INVALID_GLTF', `${key} 必须是数组。`);
  if (!key.startsWith('extensions') && value.some(item => !item || typeof item !== 'object' || Array.isArray(item))) fail('INVALID_GLTF', `${key} 含无效对象。`);
  if (cap !== undefined) limit(value.length, cap, key);
  return value;
}
function checkJsonTree(value, depth = 0) {
  if (depth > 64) fail('INVALID_GLTF', '模型 JSON 嵌套过深。');
  if (typeof value === 'number' && !Number.isFinite(value)) fail('INVALID_GLTF', '模型包含非有限数值。');
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    // Even data: and blob: URIs are rejected: images must use the GLB BIN chunk.
    if (key === 'uri') fail('EXTERNAL_RESOURCE', '只接受内嵌单文件 GLB；模型含 URI 资源引用，请重新导出并嵌入贴图。');
    if (key === 'extensions' && child && typeof child === 'object') {
      for (const name of Object.keys(child)) if (!allowedExtensions.has(name)) fail('UNSUPPORTED_EXTENSION', `暂不支持扩展 ${name}，请导出普通、未压缩的 GLB。`);
    }
    checkJsonTree(child, depth + 1);
  }
}

export function embeddedImageDimensions(bytes, mime) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === 'image/png') {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 33 || signature.some((n, i) => bytes[i] !== n) || view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) fail('INVALID_TEXTURE', 'PNG 贴图头无效。');
    let p = 8;
    while (p + 12 <= bytes.length) {
      const length = view.getUint32(p), kind = view.getUint32(p + 4);
      if (p + length + 12 > bytes.length) fail('INVALID_TEXTURE', 'PNG 贴图数据截断。');
      if (kind === 0x6163544c) fail('INVALID_TEXTURE', '不支持动画 PNG 贴图。');
      p += length + 12;
      if (kind === 0x49454e44) break;
    }
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (mime === 'image/jpeg') {
    if (bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216) fail('INVALID_TEXTURE', 'JPEG 贴图头无效。');
    let p = 2;
    const sof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
    while (p + 3 < bytes.length) {
      if (bytes[p++] !== 255) fail('INVALID_TEXTURE', 'JPEG 贴图标记无效。');
      while (bytes[p] === 255) p++;
      const marker = bytes[p++];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (p + 2 > bytes.length) break;
      const length = view.getUint16(p);
      if (length < 2 || p + length > bytes.length) fail('INVALID_TEXTURE', 'JPEG 贴图数据截断。');
      if (sof.has(marker)) {
        if (length < 8) fail('INVALID_TEXTURE', 'JPEG 尺寸信息无效。');
        return { width: view.getUint16(p + 5), height: view.getUint16(p + 3) };
      }
      p += length;
    }
    fail('INVALID_TEXTURE', 'JPEG 缺少可识别的尺寸信息。');
  }
  fail('UNSUPPORTED_TEXTURE', '内嵌贴图仅支持 PNG / JPEG，不支持 SVG、WebP、KTX 或外部贴图。');
}

/** Pure preflight: no image decoding, network request, DOM or GPU allocation. */
export function inspectEmbeddedGlb(input) {
  try { return inspectGlbData(input); }
  catch (error) { if (error instanceof AvatarAssetError) throw error; fail('INVALID_GLTF', '模型结构或二进制属性无效。'); }
}
function inspectGlbData(input) {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  if (!(bytes instanceof Uint8Array)) fail('INVALID_FILE', 'GLB 数据必须是 ArrayBuffer。');
  limit(bytes.byteLength, AVATAR_LIMITS.fileBytes, '文件大小');
  if (bytes.byteLength < 28) fail('INVALID_GLB', '文件不是完整的 GLB。');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.length) fail('INVALID_GLB', '只支持长度正确的 glTF 2.0 GLB。');
  let offset = 12, jsonBytes, bin;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) fail('INVALID_GLB', 'GLB 数据块头截断。');
    const length = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    if (length % 4 || offset + 8 + length > bytes.length) fail('INVALID_GLB', 'GLB 数据块长度无效。');
    const chunk = bytes.subarray(offset + 8, offset + 8 + length);
    if (offset === 12 && type === 0x4e4f534a) jsonBytes = chunk;
    else if (jsonBytes && !bin && type === 0x004e4942) bin = chunk;
    else fail('INVALID_GLB', 'GLB 必须仅含一个 JSON 块和一个 BIN 块。');
    offset += 8 + length;
  }
  if (!jsonBytes || !bin) fail('INVALID_GLB', '模型必须包含内嵌 JSON 和 BIN 数据块。');
  limit(jsonBytes.length, AVATAR_LIMITS.jsonBytes, '模型描述大小');
  let json;
  try { json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(jsonBytes)); }
  catch { fail('INVALID_GLTF', '模型 JSON 无法解析。'); }
  if (json?.asset?.version !== '2.0') fail('INVALID_GLTF', '只支持 glTF 2.0。');
  checkJsonTree(json);
  for (const name of [...list(json, 'extensionsUsed'), ...list(json, 'extensionsRequired')]) {
    if (!allowedExtensions.has(name)) fail('UNSUPPORTED_EXTENSION', `暂不支持扩展 ${name}，请重新导出普通 GLB。`);
  }
  const buffers = list(json, 'buffers'), views = list(json, 'bufferViews'), accessors = list(json, 'accessors', AVATAR_LIMITS.accessors);
  if (buffers.length !== 1 || !integer(buffers[0]?.byteLength, 1) || buffers[0].byteLength > bin.length || bin.length - buffers[0].byteLength > 3) fail('INVALID_BUFFER', '模型必须使用一个完整的内嵌二进制缓冲区。');
  views.forEach(v => {
    if (!v || v.buffer !== 0 || !integer(v.byteOffset ?? 0) || !integer(v.byteLength, 1) || (v.byteOffset ?? 0) + v.byteLength > buffers[0].byteLength) fail('INVALID_BUFFER', 'bufferView 越界或格式无效。');
    if (v.byteStride !== undefined && (!integer(v.byteStride, 4) || v.byteStride > 252 || v.byteStride % 4)) fail('INVALID_BUFFER', '顶点步长无效。');
  });
  let accessorElements = 0;
  function region(viewIndex, byteOffset, count, elementBytes, strideOverride) {
    const b = indexIn(viewIndex, views, 'bufferView'), stride = strideOverride ?? elementBytes;
    if (!integer(byteOffset) || stride < elementBytes || byteOffset + (count - 1) * stride + elementBytes > b.byteLength) fail('INVALID_ACCESSOR', '顶点或动画数据超出二进制缓冲区。');
    return b;
  }
  accessors.forEach(a => {
    if (!a || !integer(a.count, 1) || !componentBytes[a.componentType] || !typeSize[a.type]) fail('INVALID_ACCESSOR', 'Accessor 类型或数量无效。');
    accessorElements += a.count * typeSize[a.type];
    limit(accessorElements, AVATAR_LIMITS.accessorElements, '属性元素总数');
    const cb = componentBytes[a.componentType], matrix = a.type.startsWith('MAT') ? Number(a.type.slice(3)) : 0;
    const size = matrix ? matrix * Math.ceil(matrix * cb / 4) * 4 : typeSize[a.type] * cb;
    if (a.bufferView !== undefined) {
      const b = indexIn(a.bufferView, views, 'accessor.bufferView'), stride = b.byteStride ?? size;
      region(a.bufferView, a.byteOffset ?? 0, a.count, size, stride);
      if (((b.byteOffset ?? 0) + (a.byteOffset ?? 0)) % cb) fail('INVALID_ACCESSOR', '属性字节偏移未对齐。');
      if (a.componentType === 5126) {
        const d = new DataView(bin.buffer, bin.byteOffset + (b.byteOffset ?? 0), b.byteLength);
        for (let i = 0; i < a.count; i++) for (let j = 0; j < typeSize[a.type]; j++) {
          if (!Number.isFinite(d.getFloat32((a.byteOffset ?? 0) + i * stride + j * cb, true))) fail('INVALID_ACCESSOR', '模型二进制属性包含 NaN / Infinity。');
        }
      }
    }
    if (a.sparse) {
      const s = a.sparse;
      if (!integer(s.count, 1) || s.count > a.count || ![5121, 5123, 5125].includes(s.indices?.componentType)) fail('INVALID_ACCESSOR', '稀疏属性无效。');
      const ib = componentBytes[s.indices.componentType], iv = region(s.indices.bufferView, s.indices.byteOffset ?? 0, s.count, ib);
      const vv = region(s.values?.bufferView, s.values?.byteOffset ?? 0, s.count, size);
      if (a.componentType === 5126) {
        const v = new DataView(bin.buffer, bin.byteOffset + (vv.byteOffset ?? 0), vv.byteLength);
        for (let i = 0; i < s.count; i++) for (let j = 0; j < typeSize[a.type]; j++) if (!Number.isFinite(v.getFloat32((s.values.byteOffset ?? 0) + i * size + j * cb, true))) fail('INVALID_ACCESSOR', '稀疏属性包含 NaN / Infinity。');
      }
      const d = new DataView(bin.buffer, bin.byteOffset + (iv.byteOffset ?? 0), iv.byteLength);
      let previous = -1;
      for (let i = 0; i < s.count; i++) {
        const p = (s.indices.byteOffset ?? 0) + i * ib, ix = ib === 1 ? d.getUint8(p) : ib === 2 ? d.getUint16(p, true) : d.getUint32(p, true);
        if (ix <= previous || ix >= a.count) fail('INVALID_ACCESSOR', '稀疏属性索引无效。');
        previous = ix;
      }
    }
  });
  const meshes = list(json, 'meshes', AVATAR_LIMITS.meshes), materials = list(json, 'materials', AVATAR_LIMITS.materials);
  let vertices = 0, triangles = 0, primitives = 0, morphVertices = 0;
  const meshStats = [];
  meshes.forEach(m => {
    const beforeVertices = vertices, beforeTriangles = triangles;
    if (!Array.isArray(m.primitives) || !m.primitives.length) fail('INVALID_MESH', '网格缺少图元。');
    m.primitives.forEach(p => {
      primitives++; const position = indexIn(p.attributes?.POSITION, accessors, 'POSITION');
      if (position.type !== 'VEC3' || position.componentType !== 5126) fail('INVALID_MESH', '顶点位置必须导出为 FLOAT VEC3。');
      vertices += position.count;
      const mode = p.mode ?? 4;
      if (![4, 5, 6].includes(mode)) fail('INVALID_MESH', '角色仅支持三角形网格。');
      const indices = p.indices !== undefined ? indexIn(p.indices, accessors, 'indices') : null;
      if (indices && (indices.type !== 'SCALAR' || ![5121, 5123, 5125].includes(indices.componentType))) fail('INVALID_MESH', '三角形索引类型无效。');
      if (indices) {
        const cb = componentBytes[indices.componentType];
        const checkIndices = (viewIndex, offset, count, stride) => {
          const bv = views[viewIndex], d = new DataView(bin.buffer, bin.byteOffset + (bv.byteOffset ?? 0), bv.byteLength);
          for (let i = 0; i < count; i++) { const o = offset + i * stride, ix = cb === 1 ? d.getUint8(o) : cb === 2 ? d.getUint16(o, true) : d.getUint32(o, true); if (ix >= position.count) fail('INVALID_MESH', '三角形索引引用了不存在的顶点。'); }
        };
        if (indices.bufferView !== undefined) checkIndices(indices.bufferView, indices.byteOffset ?? 0, indices.count, views[indices.bufferView].byteStride ?? cb);
        if (indices.sparse) checkIndices(indices.sparse.values.bufferView, indices.sparse.values.byteOffset ?? 0, indices.sparse.count, cb);
      }
      const count = indices?.count ?? position.count;
      if (mode === 4 && count % 3) fail('INVALID_MESH', '三角形索引数量必须是 3 的倍数。');
      triangles += mode === 4 ? count / 3 : Math.max(0, count - 2);
      if (p.material !== undefined) indexIn(p.material, materials, 'material');
      for (const ai of Object.values(p.attributes)) if (indexIn(ai, accessors, 'attribute').count !== position.count) fail('INVALID_MESH', '网格属性顶点数量不一致。');
      const targets = p.targets ?? [];
      if (!Array.isArray(targets)) fail('INVALID_MESH', '形态键列表无效。');
      limit(targets.length, AVATAR_LIMITS.morphTargetsPerPrimitive, '单图元形态键');
      morphVertices += targets.length * position.count;
      for (const target of targets) for (const [semantic, ai] of Object.entries(target)) { const a = indexIn(ai, accessors, 'morph target'); if (!['POSITION', 'NORMAL', 'TANGENT'].includes(semantic) || a.type !== 'VEC3' || a.componentType !== 5126 || a.count !== position.count) fail('INVALID_MESH', '形态键必须是与网格一致的 FLOAT VEC3 属性。'); }
    });
    meshStats.push({ vertices: vertices - beforeVertices, triangles: triangles - beforeTriangles, primitives: m.primitives.length });
  });
  if (!meshes.length) fail('INVALID_MESH', 'GLB 不含角色网格。');
  for (const [v, cap, label] of [[vertices, AVATAR_LIMITS.vertices, '顶点'], [triangles, AVATAR_LIMITS.triangles, '三角面'], [primitives, AVATAR_LIMITS.primitives, '图元'], [morphVertices, AVATAR_LIMITS.morphVertices, '形态键顶点']]) limit(v, cap, label);
  const nodes = list(json, 'nodes', AVATAR_LIMITS.nodes), skins = list(json, 'skins'), scenes = list(json, 'scenes');
  if (!scenes.length) fail('INVALID_SCENE', '模型缺少场景。');
  indexIn(json.scene ?? 0, scenes, 'scene');
  const parents = new Set(), states = new Uint8Array(nodes.length);
  const visit = (i, depth = 0) => {
    const node = indexIn(i, nodes, 'node');
    if (depth > 128 || states[i] === 1) fail('INVALID_SCENE', '节点包含循环或层级过深。');
    if (states[i] === 2) return;
    states[i] = 1;
    if (node.mesh !== undefined) indexIn(node.mesh, meshes, 'node.mesh');
    if (node.skin !== undefined) indexIn(node.skin, skins, 'node.skin');
    for (const [key, length] of [['translation', 3], ['rotation', 4], ['scale', 3], ['matrix', 16]]) if (node[key] !== undefined && (!Array.isArray(node[key]) || node[key].length !== length || !node[key].every(Number.isFinite))) fail('INVALID_SCENE', '节点变换格式无效。');
    if (node.children !== undefined && !Array.isArray(node.children)) fail('INVALID_SCENE', 'children 必须为数组。');
    for (const child of node.children ?? []) { if (parents.has(child)) fail('INVALID_SCENE', '一个节点不能拥有多个父节点。'); parents.add(child); visit(child, depth + 1); }
    states[i] = 2;
  };
  nodes.forEach((_, i) => visit(i));
  let renderVertices = 0, renderTriangles = 0, drawCalls = 0;
  for (const node of nodes) if (node.mesh !== undefined) { const m = meshStats[node.mesh]; renderVertices += m.vertices; renderTriangles += m.triangles; drawCalls += m.primitives; }
  limit(renderVertices, AVATAR_LIMITS.vertices, '实例顶点总数'); limit(renderTriangles, AVATAR_LIMITS.triangles, '实例三角面总数'); limit(drawCalls, AVATAR_LIMITS.drawCalls, '实例图元总数');
  scenes.forEach(s => { if (!Array.isArray(s.nodes)) fail('INVALID_SCENE', '场景根节点无效。'); for (const i of s.nodes) indexIn(i, nodes, 'scene.nodes'); });
  let joints = 0;
  skins.forEach(s => { if (!Array.isArray(s.joints)) fail('INVALID_SKIN', '骨骼列表无效。'); joints += s.joints.length; s.joints.forEach(i => indexIn(i, nodes, 'joint')); if (s.inverseBindMatrices !== undefined) { const a = indexIn(s.inverseBindMatrices, accessors, 'inverseBindMatrices'); if (a.type !== 'MAT4' || a.componentType !== 5126 || a.count < s.joints.length) fail('INVALID_SKIN', '骨骼绑定矩阵无效。'); } });
  limit(joints, AVATAR_LIMITS.joints, '关节');
  let animationKeys = 0;
  const animations = list(json, 'animations', AVATAR_LIMITS.animations);
  animations.forEach(a => {
    if (!Array.isArray(a.samplers) || !Array.isArray(a.channels)) fail('INVALID_ANIMATION', '动画结构无效。');
    a.samplers.forEach(s => { const input = indexIn(s.input, accessors, 'animation.input'); if (input.type !== 'SCALAR' || input.componentType !== 5126) fail('INVALID_ANIMATION', '动画时间必须是 FLOAT SCALAR。'); indexIn(s.output, accessors, 'animation.output'); animationKeys += input.count; });
    a.channels.forEach(c => { indexIn(c.sampler, a.samplers, 'animation.sampler'); indexIn(c.target?.node, nodes, 'animation.target'); if (!['translation', 'rotation', 'scale', 'weights'].includes(c.target.path)) fail('INVALID_ANIMATION', '动画目标无效。'); });
  });
  limit(animationKeys, AVATAR_LIMITS.animationKeys, '动画关键帧');
  const images = list(json, 'images', AVATAR_LIMITS.images), textures = list(json, 'textures', AVATAR_LIMITS.textures);
  let imagePixels = 0;
  const imageDimensions = images.map(im => {
    const b = indexIn(im.bufferView, views, 'image.bufferView'), start = b.byteOffset ?? 0;
    const dimensions = embeddedImageDimensions(bin.subarray(start, start + b.byteLength), im.mimeType);
    if (!integer(dimensions.width, 1) || !integer(dimensions.height, 1)) fail('INVALID_TEXTURE', '贴图尺寸无效。');
    limit(Math.max(dimensions.width, dimensions.height), AVATAR_LIMITS.textureDimension, '贴图最长边');
    imagePixels += dimensions.width * dimensions.height;
    return dimensions;
  });
  limit(imagePixels, AVATAR_LIMITS.texturePixels, '图片像素总数');
  let texturePixels = 0;
  textures.forEach(t => { indexIn(t.source, images, 'texture.source'); const d = imageDimensions[t.source]; texturePixels += d.width * d.height; });
  limit(texturePixels, AVATAR_LIMITS.texturePixels, '纹理像素总数');
  return { json, stats: { bytes: bytes.length, vertices, triangles, renderVertices, renderTriangles, drawCalls, primitives, meshes: meshes.length, nodes: nodes.length, joints, morphVertices, animations: animations.length, images: images.length, texturePixels, imageDimensions } };
}

const MORPHS = {
  blinkBoth: ['ajing_blink', 'eyeBlink', 'blink'],
  blinkLeft: ['ajing_blink_left', 'eyeBlinkLeft', 'blink_L', 'blinkLeft'],
  blinkRight: ['ajing_blink_right', 'eyeBlinkRight', 'blink_R', 'blinkRight'],
  mouthOpen: ['ajing_mouth_open', 'jawOpen', 'mouthOpen', 'viseme_aa', 'vrc.v_aa', 'aa', 'A'],
  mouthRound: ['ajing_mouth_round', 'mouthFunnel', 'mouthPucker', 'mouthRound', 'viseme_oh', 'vrc.v_oh', 'oh', 'O'],
  mouthSmile: ['ajing_mouth_smile', 'mouthSmile', 'smile'],
  smileLeft: ['mouthSmileLeft'], smileRight: ['mouthSmileRight'],
  happy: ['ajing_happy', 'happy', 'joy'], shy: ['ajing_shy', 'shy', 'blush'],
  thinking: ['ajing_thinking', 'thinking'], tired: ['ajing_tired', 'tired', 'sleepy'],
  warm: ['ajing_warm', 'warm'], surprised: ['ajing_surprised', 'surprised', 'surprise'],
  speechEnergy: ['ajing_speech_energy'], speechEmphasis: ['ajing_speech_emphasis'],
  ...Object.fromEntries(Array.from({length:15},(_,i)=>{const id='E'+String(i+2).padStart(2,'0');return [id,['ajing_expression_'+id]];})),
};
const CLIPS = { ...Object.fromEntries(ACTIONS.map(a=>[a.id,['ajing_'+a.id,a.id]])),idle: ['ajing_idle', 'idle', 'breathing'], wave: ['ajing_wave', 'wave', 'waving'], nod: ['ajing_nod', 'nod'], celebrate: ['ajing_celebrate', 'celebrate','ajing_cheer'], blush: ['ajing_blush', 'blush', 'shy','ajing_shy_sway'] };
function disposeScenes(scenes) {
  const geometries = new Set(), materials = new Set(), textures = new Set(), skeletons = new Set(), images = new Set();
  for (const root of scenes) root?.traverse(o => {
    if (o.geometry) geometries.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) materials.add(m);
    if (o.skeleton) skeletons.add(o.skeleton);
  });
  for (const m of materials) for (const v of Object.values(m)) if (v?.isTexture) textures.add(v);
  for (const t of textures) { if (t.source?.data?.close) images.add(t.source.data); t.dispose(); }
  for (const i of images) i.close();
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  for (const s of skeletons) s.dispose();
}

/** Returned actor owns the parsed resources. It remains detached until the caller commits it. */
export function createAvatarAdapter(gltf, { fileName = 'local-avatar.glb', stats = {}, placement = {} } = {}) {
  if (!gltf?.scene) fail('INVALID_SCENE', '解析结果缺少角色场景。');
  const sourceScenes = gltf.scenes ?? [gltf.scene], model = cloneSkeleton(gltf.scene), group = new THREE.Group();
  group.name = 'local-avatar'; group.add(model);
  const removed = [];
  model.traverse(o => { if (o.isCamera || o.isLight) removed.push(o); }); removed.forEach(o => o.removeFromParent());
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model), size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
  if (![...size.toArray(), ...center.toArray()].every(Number.isFinite) || size.y < 1e-5 || size.y > 1e6 || size.x / size.y > 5 || size.z / size.y > 5) { disposeScenes([...sourceScenes, model]); fail('INVALID_BOUNDS', '模型尺寸异常，请检查导出单位和坐标。'); }
  const height = placement.height ?? 3.55, floorY = placement.floorY ?? .10, yaw = placement.yaw ?? 0;
  if (![height, floorY, yaw].every(Number.isFinite) || height <= 0 || height > 10) { disposeScenes([...sourceScenes, model]); fail('INVALID_PLACEMENT', '模型摆放参数无效。'); }
  const scale = height / size.y;
  // A separate wrapper preserves animated nodes and authored skeleton transforms.
  const normalizedRoot = new THREE.Group(); group.remove(model); normalizedRoot.add(model); group.add(normalizedRoot);
  normalizedRoot.scale.setScalar(scale); normalizedRoot.position.set(-center.x * scale, floorY - bounds.min.y * scale, -center.z * scale); group.rotation.y = yaw;
  const bindings = Object.fromEntries(Object.keys(MORPHS).map(k => [k, []])), morphNames = new Set(), meshList = [];
  let skinnedMeshes = 0;
  model.traverse(o => {
    if (!o.isMesh) return;
    meshList.push(o); o.castShadow = true; o.receiveShadow = true; if (o.isSkinnedMesh) skinnedMeshes++;
    const p = o.geometry?.attributes?.position;
    if (!p) fail('INVALID_MESH', '模型网格缺少顶点。');
    for (let i = 0; i < p.count; i++) if (![p.getX(i), p.getY(i), p.getZ(i)].every(Number.isFinite)) fail('INVALID_MESH', '模型顶点包含非有限数值。');
    const dict = o.morphTargetDictionary ?? {}, named = new Map(Object.keys(dict).map(n => [normalized(n), n]));
    for (const name of Object.keys(dict)) morphNames.add(name);
    for (const [channel, aliases] of Object.entries(MORPHS)) {
      const name = aliases.map(a => named.get(normalized(a))).find(Boolean);
      if (name !== undefined && integer(dict[name]) && dict[name] < (o.morphTargetInfluences?.length ?? 0)) bindings[channel].push({ mesh: o, index: dict[name], name });
    }
  });
  if (!meshList.length) { disposeScenes([...sourceScenes, model]); fail('INVALID_MESH', '默认场景不含可显示网格。'); }
  const mixer = new THREE.AnimationMixer(model), clips = {};
  const authoredClips = gltf.animations ?? [];
  for (const [name, aliases] of Object.entries(CLIPS)) clips[name] = authoredClips.find(c => aliases.map(normalized).includes(normalized(c.name)) && Number.isFinite(c.duration) && c.duration > 0);
  const idle = clips.idle ? mixer.clipAction(clips.idle).play() : null;
  const has = key => (bindings[key]?.length ?? 0) > 0;
  const ajingRig=canUpgradeSingingLegRig(model);
  const singingLegRig=ajingRig?installSingingLegRig(model):null;
  model.updateMatrixWorld(true);
  const restBones=new Map();if(ajingRig)model.traverse(o=>{if(o.isBone)restBones.set(o.name,{node:o,position:o.position.clone(),quaternion:o.quaternion.clone(),scale:o.scale.clone(),world:o.getWorldQuaternion(new THREE.Quaternion()),parentWorld:o.parent.getWorldQuaternion(new THREE.Quaternion())});});
  if(ajingRig)for(const side of ['L','R'])for(const [name,child]of [[`upperArm${side}`,`forearm${side}`],[`forearm${side}`,`hand${side}`]]){
    const rest=restBones.get(name),end=restBones.get(child);if(!rest||!end)continue;
    const vector=end.node.getWorldPosition(new THREE.Vector3()).sub(rest.node.getWorldPosition(new THREE.Vector3()));rest.length=vector.length();rest.axisWorld=vector.normalize();
  }
  if(ajingRig)for(const side of ['L','R'])restBones.get('hand'+side).axisWorld=new THREE.Vector3(0,-1,0);
  const singingMicrophone=ajingRig?createSingingMicrophone():null;
  if(singingMicrophone)restBones.get('handR').node.add(singingMicrophone);
  const isMicrophonePose=value=>value?.actionId==='singing'||value?.actionId==='comedy';
  const isProgramPose=value=>value?.actionId==='dance'||isMicrophonePose(value);
  const hasFootTargets=value=>value?.actionId==='dance'&&value.feet?.left&&value.feet?.right;
  const expressions = Object.fromEntries(['happy', 'shy', 'thinking', 'tired', 'warm', 'surprised'].map(k => [k, has(k)]));
  const capabilities = Object.freeze({
    mouthOpen: has('mouthOpen'), mouthRound: has('mouthRound'), mouthSmile: has('mouthSmile') || (has('smileLeft') && has('smileRight')),
    blink: has('blinkBoth') || (has('blinkLeft') && has('blinkRight')),
    expressions: Object.values(expressions).some(Boolean), wave: !!clips.wave, nod: !!clips.nod,
    celebrate: !!clips.celebrate, blush: !!clips.blush || has('shy'), authoredIdle: !!clips.idle, skinned: skinnedMeshes > 0,
    speechEnergy: has('speechEnergy'), speechEmphasis: has('speechEmphasis'),
    full3d:true,actionIds:Object.keys(clips).filter(k=>clips[k]),
  });
  const missingCapabilities = ['mouthOpen', 'mouthRound', 'mouthSmile', 'blink', 'expressions', 'wave', 'nod'].filter(k => !capabilities[k]);
  const warnings = [];
  if (!capabilities.mouthOpen) warnings.push('模型缺少可识别的开口形态键，音频可播放，但不能表现口型。');
  if (!capabilities.blink) warnings.push('模型缺少完整眨眼形态键，将保留模型原有眼睛。');
  if (!capabilities.wave || !capabilities.nod) warnings.push('未提供对应的命名动作片段，不会假造挥手或点头绑定。');
  if (missingCapabilities.length) warnings.push('当前资产只有已检测到的能力；骨骼存在不代表表情和动作已完整绑定。');
  if (removed.length) warnings.push('已忽略模型自带的摄像机和灯光，使用工作室场景。');
  const metadata = Object.freeze({ fileName, ...stats, ajingRig,skinnedMeshes, runtimeLegRig:singingLegRig?.diagnostics??null, morphNames: [...morphNames], mappedMorphs: Object.fromEntries(Object.entries(bindings).map(([k, v]) => [k, [...new Set(v.map(b => b.name))]])), expressions, clips: Object.keys(clips).filter(k => clips[k]), normalization: { sourceHeight: size.y, height, floorY, scale, yaw } });
  const speech = { open: 0, round: 0, smile: 0, energy: 0, emphasis: 0 }, target = { ...speech }, emotion = Object.fromEntries(Object.keys(expressions).map(k => [k, 0]));
  let mood = 'neutral', speaking = false, elapsed = 0, nextBlink = 2.8, blinkAt = -10, disposed = false, activeAction = null, gestureEnd = 0,expressionOverride=null,programPose=null,actionId='idle',actionSerial=0,streamPose=null,attention={},atDesk=false,deskWeight=0,exitBlend=null;
  const activeExpression=()=>programPose&&(programPose.expressionId==='E01'||has(programPose.expressionId))?programPose.expressionId:expressionOverride;
  const captureBones=()=>new Map([...restBones].map(([name,{node}])=>[name,{position:node.position.clone(),quaternion:node.quaternion.clone(),scale:node.scale.clone()}]));
  function restoreBones(values){for(const [name,value]of values){const bone=restBones.get(name).node;bone.position.copy(value.position);bone.quaternion.copy(value.quaternion);bone.scale.copy(value.scale);}}
  function beginProgramExit(){
    exitBlend={elapsed:0,duration:.32,start:captureBones(),target:null,keepFloor:!!hasFootTargets(programPose)};
    // Re-activate the authored idle from bind transforms. PropertyMixer caches
    // constant channels, so simply resetting the new bones can leave old hips
    // holding the last IK rotation when update(0) or a static channel is used.
    idle?.stop();restoreBones(restBones);if(idle)idle.reset().play();
  }
  const armActions=new Set(['wave','goodbye','face_cover','rub_eyes','ponder','cheer','shy_sway','arms_cross','desk_rest','opening','desk_slap','calculator','read_letter','count_money','present','shrug','stretch','spout']);
  function supportDeskArms(dt){
    if(!ajingRig)return;deskWeight=THREE.MathUtils.damp(deskWeight,atDesk&&!programPose?1:0,16,dt);
    if(atDesk&&!programPose)restBones.get('propDesk')?.node.scale.setScalar(.0001);
    if(deskWeight<.0001)return;
    group.updateMatrixWorld(true);const torso=restBones.get('torso').node.getWorldPosition(new THREE.Vector3());
    const cue=ACTIONS.find(a=>a.id===actionId),clock=activeAction?.time||0;
    let actionWeight=activeAction&&armActions.has(actionId)?1:0;
    if(actionWeight&&cue){const {prepare,perform,recover}=cue.phases;const raw=Math.min(clock/Math.max(.001,prepare),(prepare+perform+recover-clock)/Math.max(.001,recover),1);const u=Math.max(0,raw);actionWeight=u*u*u*(u*(u*6-15)+10);}
    for(const side of ['L','R']){
      const sign=side==='L'?1:-1,single=['wave','goodbye','rub_eyes','ponder','desk_slap'].includes(actionId),unused=single&&side==='L'||actionId==='present'&&side==='R';
      const weight=deskWeight*(unused?1:1-actionWeight);if(weight<.0001)continue;
      const upper=restBones.get('upperArm'+side),lower=restBones.get('forearm'+side),hand=restBones.get('hand'+side);
      const start=upper.node.getWorldPosition(new THREE.Vector3());
      // The painted and geometric studio share a 1.468 tabletop in scene units.
      const goal=new THREE.Vector3(torso.x+sign*.49*scale,1.515,start.z+.34*scale),delta=goal.clone().sub(start),direction=delta.clone().normalize();
      const a=upper.length,b=lower.length,d=Math.max(Math.abs(a-b)+.004,Math.min(a+b-.002,delta.length()));
      const along=(a*a-b*b+d*d)/(2*d),pole=new THREE.Vector3(sign*.26,-.50,.12);pole.addScaledVector(direction,-pole.dot(direction)).normalize();
      const elbow=start.clone().addScaledVector(direction,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      const orient=(rest,target)=>{
        const wanted=new THREE.Quaternion().setFromUnitVectors(rest.axisWorld,target.clone().normalize()).multiply(rest.world);
        const parent=rest.node.parent.getWorldQuaternion(new THREE.Quaternion());wanted.premultiply(parent.invert());rest.node.quaternion.slerp(wanted,weight);group.updateMatrixWorld(true);
      };
      orient(upper,elbow.clone().sub(start));orient(lower,goal.clone().sub(lower.node.getWorldPosition(new THREE.Vector3())));orient(hand,new THREE.Vector3(-sign,-.04,.02));
    }
  }
  function drive(channel, value, weights) { for (const b of bindings[channel]) { const key = `${b.mesh.uuid}:${b.index}`, prior = weights.get(key); weights.set(key, { ...b, value: Math.max(prior?.value ?? 0, clamp(value)) }); } }
  const actor = {
    group, capabilities, missingCapabilities, metadata, warnings,
    setMood(value) { mood = value === 'neutral' || Object.hasOwn(expressions, value) ? value : 'neutral';expressionOverride=null; },
    setExpression(id){if(id!=='E01'&&!has(id))return false;expressionOverride=id;return true;},
    setPose(value){if(!ajingRig)return;if(isProgramPose(programPose)&&!isProgramPose(value))beginProgramExit();if(isProgramPose(value)&&(!isProgramPose(programPose)||programPose.actionId!==value.actionId)){exitBlend=null;actor.stopAction();}if(programPose&&!isProgramPose(value)){actor.setSpeaking(false);actor.setSpeechFrame({});}programPose=isProgramPose(value)?value:null;if(singingMicrophone&&!isMicrophonePose(programPose))singingMicrophone.visible=false;},
    setDeskPose(value){atDesk=value===true;},
    setPerformance(value){attention=value||{};},
    getPresentationPose(){if(programPose)return {...programPose,actionSerial,atDesk:false};const age=(elapsed-blinkAt)/.18;return {actionId,actionElapsed:activeAction?.time||0,actionSerial,atDesk,actionPaused:!!activeAction?.paused,expressionId:expressionOverride||({happy:'E05',shy:'E04',thinking:'E13',tired:'E06',warm:'E12',surprised:'E07'})[mood]||'E01',speaking,mouth:{...target},time:elapsed,phase:activeAction?'perform':'idle',eyes:{blink:age>=0&&age<=1?Math.sin(age*Math.PI):0}};},
    setPresentationPose(value){if(!ajingRig)return;streamPose=value;atDesk=value?.atDesk===true;if(!value){actor.stopAction();actor.setPose(null);actor.setSpeaking(false);return;}actor.setPose(isProgramPose(value)?value:null);if(!isProgramPose(value))actor.setExpression(value.expressionId);actor.setSpeaking(value.speaking);actor.setSpeechFrame(value.mouth);
      if(!isProgramPose(value)&&clips[value.actionId]){if(actionId!==value.actionId||actionSerial!==value.actionSerial){actor.gesture(value.actionId);actionSerial=value.actionSerial||0;}if(activeAction){activeAction.stopFading().setEffectiveWeight(1);activeAction.time=clamp(value.actionElapsed/clips[value.actionId].duration)*clips[value.actionId].duration;activeAction.paused=!!value.actionPaused;mixer.update(0);}}
    },
    stopAction(){if(activeAction)activeAction.stop();activeAction=null;actionId='idle';if(idle)idle.reset().play();return true;},
    setActionPaused(value){if(activeAction)activeAction.paused=!!value;},
    getState(){return {expressionId:activeExpression()||'E01',action:activeAction?{id:actionId,elapsed:activeAction.time,duration:activeAction.getClip().duration,progress:activeAction.time/activeAction.getClip().duration}:null};},
    setSpeaking(value) { speaking = Boolean(value); if (!speaking) for (const k in target) target[k] = 0; },
    setSpeechFrame(value = {}) { for (const k in target) target[k] = clamp(value?.[k]); },
    setMouth(value) { actor.setSpeechFrame({ open: value, energy: value }); },
    gesture(name) {
      if (disposed) return false;
      if(name==='idle'){actor.stopAction();return true;}
      if (name === 'blush' && has('shy')) actor.setMood('shy');
      if (name === 'celebrate' && has('happy')) actor.setMood('happy');
      if (!clips[name]) return name === 'blush' && has('shy');
      if (activeAction) activeAction.stop();
      activeAction = mixer.clipAction(clips[name]).reset().setLoop(THREE.LoopOnce, 1); activeAction.clampWhenFinished = false;
      activeAction.fadeIn(.15).play(); if (idle) idle.fadeOut(.15);
      actionId=name;actionSerial++;gestureEnd = elapsed + Math.min(clips[name].duration, 8); return true;
    },
    update(delta) {
      if (disposed) return;
      const dt = Number.isFinite(delta) ? Math.max(0, Math.min(delta, .1)) : 0; elapsed += dt;
      if(exitBlend?.target)restoreBones(exitBlend.target);
      singingLegRig?.reset();
      // Every authored programme samples the same absolute media clock. A
      // paused or backwards-seeked dance must not keep advancing hidden idle
      // channels underneath its explicit skeleton pose.
      if(isProgramPose(programPose)&&idle){idle.time=Math.max(0,Number(programPose.time)||0)%idle.getClip().duration;mixer.update(0);}else mixer.update(dt);
      if (activeAction && !activeAction.paused&&activeAction.time>=activeAction.getClip().duration) { activeAction.stop(); activeAction = null;actionId='idle'; if (idle) idle.reset().fadeIn(.15).play(); }
      if(programPose){
        const aliases={torso:'body',head:'head',upperArmL:'armL',upperArmR:'armR',forearmL:'forearmL',forearmR:'forearmR',handL:'wristL',handR:'wristR',legL:'legL',legR:'legR',tail:'tail'};
        for(const [name,channel]of Object.entries(aliases)){
          const rest=restBones.get(name),p=programPose[channel];if(!rest)continue;
          // Modern dance feet are world-anchored bind-sole offsets, NOT hip
          // translations. The two-bone solver below owns these leg joints.
          if(hasFootTargets(programPose)&&/^leg[LR]$/.test(name)){rest.node.position.copy(rest.position);rest.node.quaternion.copy(rest.quaternion);continue;}
          if(!p)continue;
          const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx||0,p.ry||0,p.rz||0));
          rest.node.quaternion.copy(rest.quaternion).multiply(rest.world.clone().invert()).multiply(q).multiply(rest.world);
          rest.node.position.copy(rest.position).add(new THREE.Vector3(p.x||0,p.y||0,p.z||0).multiplyScalar(3.7).applyQuaternion(rest.parentWorld.clone().invert()));
        }
        for(const [side,label]of [['L','left'],['R','right']]){
          const fingers=programPose.fingers?.[label];if(!fingers)continue;
          for(const [index,name]of ['index','middle','ring','pinky'].entries()){
            const rest=restBones.get('finger'+side+(side==='L'?index:3-index));if(!rest)continue;
            rest.node.quaternion.copy(rest.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(clamp(fingers[name])*1.15,0,0)));
          }
          const thumb=restBones.get('thumb'+side);if(thumb){const spread=Number.isFinite(fingers.thumbSpread)?THREE.MathUtils.clamp(fingers.thumbSpread,-1,1):0;
            thumb.node.quaternion.copy(thumb.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(clamp(fingers.thumb)*.85,0,spread*(side==='L'?1:-1)*.65)));
          }
        }
        actor.setSpeaking(programPose.speaking);actor.setSpeechFrame(programPose.mouth);
      }
      if(ajingRig&&!streamPose&&!programPose){const head=restBones.get('head');if(head){const q=new THREE.Quaternion().setFromEuler(new THREE.Euler((attention.headPitch||0)*.3,(attention.headYaw||0)*.3,(attention.headRoll||0)*.18));head.node.quaternion.multiply(q);}}
      supportDeskArms(dt);
      if(singingLegRig)poseSingingLegRig(singingLegRig,programPose);
      if(ajingRig)poseDanceClap({group,bones:restBones,pose:programPose});
      if(singingMicrophone)poseSingingMicrophone({group,bones:restBones,prop:singingMicrophone,cue:isMicrophonePose(programPose)?programPose.props?.microphone:null});
      if(exitBlend){
        exitBlend.target=captureBones();exitBlend.elapsed+=dt;
        const u=Math.min(1,exitBlend.elapsed/exitBlend.duration),weight=u*u*u*(u*(u*6-15)+10);
        for(const [name,start]of exitBlend.start){const bone=restBones.get(name).node,target=exitBlend.target.get(name);bone.position.lerpVectors(start.position,target.position,weight);bone.quaternion.slerpQuaternions(start.quaternion,target.quaternion,weight);bone.scale.lerpVectors(start.scale,target.scale,weight);}
        group.updateMatrixWorld(true);if(exitBlend.keepFloor)singingLegRig?.keepAboveFloor(floorY);if(u>=1)exitBlend=null;
      }
      if (elapsed > nextBlink) { blinkAt = elapsed; nextBlink = elapsed + 2.8 + Math.random() * 3.6; }
      const blink = offset => { const t = (elapsed - blinkAt - offset) / .18; return t >= 0 && t <= 1 ? Math.sin(t * Math.PI) : 0; };
      for (const k in speech) speech[k] = THREE.MathUtils.damp(speech[k], speaking ? target[k] : 0, k === 'open' ? 24 : 12, dt);
      for (const k in emotion) emotion[k] = THREE.MathUtils.damp(emotion[k], mood === k ? 1 : 0, 5, dt);
      const weights = new Map();
      for (const k in bindings) drive(k, 0, weights);
      drive('mouthOpen', speech.open, weights); drive('mouthRound', speech.round * Math.max(speech.open, .05), weights);
      const selectedExpression=activeExpression(),displayedExpression=selectedExpression==='E10'&&speaking?'E01':selectedExpression;
      const smile = Math.max(speech.smile,clamp(programPose?.faceSmile),({E04:.18,E05:.5,E09:.75,E12:.35,E14:.65,E15:.45,E16:.5})[displayedExpression]||0,mood === 'happy' && !has('happy') ? .65 : mood === 'warm' && !has('warm') ? .4 : 0);
      if (has('mouthSmile')) drive('mouthSmile', smile, weights);
      else { drive('smileLeft', smile, weights); drive('smileRight', smile, weights); }
      if (capabilities.blink) {
        if(ajingRig&&has('blinkLeft')&&has('blinkRight')){
          const emotionalOpening=1-.38*emotion.happy-.18*emotion.warm-.57*emotion.tired;
          const baseline=({E02:[.38,.38],E03:[.8,.8],E05:[.55,.82],E06:[.43,.43],E08:[.78,.78],E09:[.025,.025],E10:[0,0],E11:[.92,.92],E12:[.82,.82],E13:[.86,1],E14:[.4,.4]})[displayedExpression]||(displayedExpression?[1,1]:[emotionalOpening,emotionalOpening]);
          const eyes=programPose?.eyes??streamPose?.eyes,b=eyes?.blink??blink(0);
          const opening=key=>Number.isFinite(eyes?.[key])?clamp(eyes[key]):1;
          drive('blinkLeft',(1-(1-b)*opening('openL'))*baseline[0],weights);drive('blinkRight',(1-(1-b)*opening('openR'))*baseline[1],weights);
        }else if (has('blinkBoth')) drive('blinkBoth', programPose?.eyes?.blink??streamPose?.eyes?.blink??blink(0), weights);
        else { drive('blinkLeft', blink(0), weights); drive('blinkRight', blink(.018), weights); }
      }
      drive('speechEnergy', speech.energy, weights); drive('speechEmphasis', speech.emphasis, weights);
      for (const k in emotion) drive(k, displayedExpression?0:emotion[k], weights);
      if(displayedExpression&&displayedExpression!=='E01')drive(displayedExpression,1,weights);
      for (const b of weights.values()) b.mesh.morphTargetInfluences[b.index] = b.value;
      // Subtle whole-body breathing is a fallback, not a claim of anatomical rigging.
      group.position.y = idle ? 0 : Math.sin(elapsed * 1.35) * .0025;
    },
    dispose() { if (disposed) return; disposed = true; mixer.stopAllAction(); mixer.uncacheRoot(model); group.removeFromParent(); disposeScenes([...sourceScenes, model]); group.clear(); },
  };
  return actor;
}

export async function loadAvatarAsset(file, { signal, onProgress = () => {}, placement } = {}) {
  const aborted = () => { if (signal?.aborted) throw new DOMException('模型导入已取消。', 'AbortError'); };
  aborted();
  if (!file || typeof file.arrayBuffer !== 'function' || !/\.glb$/i.test(file.name ?? '')) fail('INVALID_FILE', '请选择一个本地 .glb 文件。');
  if (!integer(file.size, 1)) fail('INVALID_FILE', '模型文件为空或大小无效。');
  limit(file.size, AVATAR_LIMITS.fileBytes, '文件大小');
  onProgress({ stage: 'reading', progress: .1 });
  const buffer = await file.arrayBuffer(); aborted();
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== file.size) fail('INVALID_FILE', '读取的文件长度与声明不一致。');
  onProgress({ stage: 'validating', progress: .25 });
  const { stats } = inspectEmbeddedGlb(buffer); aborted();
  const manager = new THREE.LoadingManager(), blobUrls = new Set();
  manager.setURLModifier(url => {
    // The preflight forbids every URI. Only GLTFLoader's embedded-image blobs remain.
    if (!url.startsWith('blob:')) fail('EXTERNAL_RESOURCE', '已阻止模型访问外部资源。');
    blobUrls.add(url); return url;
  });
  let gltf, actor;
  try {
    onProgress({ stage: 'parsing', progress: .5 }); aborted();
    gltf = await new GLTFLoader(manager).parseAsync(buffer, '');
    aborted();
    actor = createAvatarAdapter(gltf, { fileName: file.name, stats, placement });
    aborted(); onProgress({ stage: 'ready', progress: 1 }); return actor;
  } catch (error) {
    if (actor) actor.dispose(); else if (gltf) disposeScenes(gltf.scenes ?? [gltf.scene]);
    if (error?.name === 'AbortError' || error instanceof AvatarAssetError) throw error;
    throw new AvatarAssetError('PARSE_FAILED', 'GLB 解析失败，请检查网格、贴图和导出格式。原角色可继续使用。');
  } finally { for (const url of blobUrls) URL.revokeObjectURL(url); }
}

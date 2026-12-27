import * as THREE from './vendor/three.module.js';

/** Illustration renderer: local transparent images, fixed body, composited facial regions. */
const MAX_FRAMES = 64, MAX_TEXTURES = 16, MAX_EDGE = 4096, MAX_PIXELS = 32 * 1024 * 1024;
const moods = ['neutral', 'happy', 'shy', 'thinking', 'tired', 'warm', 'surprised'];
const clamp = x => Number.isFinite(x) ? THREE.MathUtils.clamp(x, 0, 1) : 0;
const signed = x => Number.isFinite(x) ? THREE.MathUtils.clamp(x, -1, 1) : 0;
const smooth = x => x * x * (3 - 2 * x);
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const fullRect = [0, 0, 1, 1];

function rectangle(value, label) {
  const rect = value?.rect ?? value ?? fullRect;
  assert(Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite), `${label} 必须为 [x,y,width,height]。`);
  const [x, y, w, h] = rect;
  assert(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.000001 && y + h <= 1.000001, `${label} 超出单帧的 0–1 范围。`);
  return [...rect];
}
/** Input rectangles use image coordinates: origin at top left. Shader UVs use bottom left. */
export function illustratedRectToUv(rect) {
  const [x, y, w, h] = rectangle(rect, '区域'); return [x, 1 - y - h, w, h];
}

function frameSpecs(config) {
  assert(config && typeof config === 'object', '缺少插画角色配置。');
  const input = config.frames ?? { neutral_closed: 0 };
  assert(input && typeof input === 'object' && !Array.isArray(input), 'frames 必须为帧名称映射。');
  const entries = Object.entries(input);
  assert(entries.length > 0 && entries.length <= MAX_FRAMES, `插画帧数需为 1–${MAX_FRAMES}。`);
  const specs = new Map();
  for (const [name, value] of entries) {
    const separate = typeof value === 'string';
    const info = separate ? { url: value } : typeof value === 'number' ? { index: value } : value;
    assert(info && typeof info === 'object' && !Array.isArray(info), `帧 ${name} 的配置无效。`);
    const url = info.url ?? config.url;
    assert(typeof url === 'string' && url.length > 0, `帧 ${name} 缺少图片 URL。`);
    const columns = info.columns ?? (info.url ? 1 : config.columns ?? 1);
    const rows = info.rows ?? (info.url ? 1 : config.rows ?? 1);
    assert(Number.isInteger(columns) && Number.isInteger(rows) && columns > 0 && rows > 0 && columns * rows <= MAX_FRAMES, `帧 ${name} 的图集行列无效。`);
    const index = info.index ?? 0;
    assert(Number.isInteger(index) && index >= 0 && index < columns * rows, `帧 ${name} 的图集索引无效。`);
    const rect = info.rect ? rectangle(info.rect, name) : [(index % columns) / columns, Math.floor(index / columns) / rows, 1 / columns, 1 / rows];
    specs.set(name, { name, url, rect });
  }
  const baseName = config.baseFrame ?? ['neutral_closed', 'neutral', 'base', 'idle'].find(k => specs.has(k));
  assert(baseName && specs.has(baseName), '至少需要 neutral_closed 中性闭口立绘。');
  return { specs, baseName };
}

function safeAssetUrl(value) {
  if (value.startsWith('blob:')) return value;
  if (/^data:image\/(png|webp|jpeg);base64,/i.test(value)) {
    assert(value.length <= 24 * 1024 * 1024, '内嵌图片数据过大。'); return value;
  }
  const base = globalThis.location?.href ?? 'http://localhost.invalid/';
  const parsed = new URL(value, base), origin = new URL(base).origin;
  assert(['http:', 'https:'].includes(parsed.protocol) && parsed.origin === origin, '插画资源必须由本地页面同源提供；不自动加载外部网站图片。');
  assert(/\.(png|webp|jpe?g)$/i.test(parsed.pathname), '插画资源需为 PNG、WebP 或 JPEG 图片。');
  return parsed.href;
}

function dimensions(texture) {
  const image = texture?.image ?? texture?.source?.data;
  return { width: image?.naturalWidth || image?.videoWidth || image?.width, height: image?.naturalHeight || image?.videoHeight || image?.height };
}

const vertexShader = `
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;

const fragmentShader = `
  varying vec2 vUv;
  uniform sampler2D uBase, uFaceA, uFaceB, uMouth, uEyes, uGesture;
  uniform vec4 uBaseRect, uFaceARect, uFaceBRect, uMouthRect, uEyesRect, uGestureRect;
  uniform vec2 uBaseTexel, uFaceATexel, uFaceBTexel, uMouthTexel, uEyesTexel, uGestureTexel;
  uniform vec4 uFaceRegion, uMouthRegion, uEyesRegion;
  uniform vec3 uFeather;
  uniform vec2 uMouthCenter, uPupilLeft, uPupilRight, uGaze;
  uniform float uFaceMix, uMouthWeight, uEyeWeight, uGestureWeight, uMouthScale, uMouthWidth, uBrowLift, uSquint;
  vec4 frame(sampler2D map,vec4 r,vec2 texel,vec2 p){
    vec2 q=r.xy+clamp(p,0.,1.)*r.zw;
    q=clamp(q,r.xy+texel*.5,r.xy+r.zw-texel*.5);
    return texture2D(map,q);
  }
  float region(vec2 p,vec4 r,float f){
    vec2 q=(p-r.xy)/r.zw;
    return smoothstep(0.,f,q.x)*smoothstep(0.,f,q.y)*(1.-smoothstep(1.-f,1.,q.x))*(1.-smoothstep(1.-f,1.,q.y));
  }
  vec4 blend(vec4 a,vec4 b,float amount){
    float t=clamp(amount,0.,1.),alpha=mix(a.a,b.a,t);
    vec3 premul=mix(a.rgb*a.a,b.rgb*b.a,t);
    return vec4(alpha>0.00001?premul/alpha:vec3(0.),alpha);
  }
  float ellipse(vec2 p,vec2 center,vec2 radius){
    return 1.-smoothstep(.45,1.,length((p-center)/radius));
  }
  // A bounded, monotonic warp fixes the patch's edges. Unlike sampling a scaled
  // rectangle, compression cannot pull chin, nose or costume pixels into it.
  vec2 pinch(vec2 p,vec2 center,vec4 bounds,vec2 scale){
    vec2 d=p-center;
    vec2 edge=mix(center-bounds.xy,bounds.xy+bounds.zw-center,step(vec2(0.),d));
    edge=max(edge,vec2(.0001));
    vec2 q=d/edge;
    vec2 warped=q/(scale+(1.-scale)*min(abs(q),vec2(1.)));
    return center+warped*edge;
  }
  vec2 brows(vec2 p){
    float weight=max(ellipse(p,uPupilLeft+vec2(-.006,.036),vec2(.045,.018)),ellipse(p,uPupilRight+vec2(-.006,.036),vec2(.045,.018)));
    return p-vec2(0.,uBrowLift*.003)*weight;
  }
  vec2 eyeUv(vec2 p,float blink){
    vec2 center=distance(p,uPupilLeft)<distance(p,uPupilRight)?uPupilLeft:uPupilRight;
    vec4 eyeBounds=vec4(center-vec2(.048,.030),vec2(.096,.060));
    float local=ellipse(p,center,vec2(.048,.030));
    vec2 q=mix(p,pinch(p,center,eyeBounds,vec2(1.,1.-min(.62,blink)*.85-uSquint*.22)),local);
    float iris=ellipse(q,center,vec2(.030,.021));
    q-=uGaze*vec2(.009,.006)*iris*(1.-blink);
    return brows(q);
  }
  void main(){
    vec4 color=frame(uBase,uBaseRect,uBaseTexel,vUv);
    // Full gesture frames are optional; facial edits always retain their fixed canvas anchor.
    color=blend(color,frame(uGesture,uGestureRect,uGestureTexel,vUv),uGestureWeight);
    vec2 faceUv=brows(vUv);
    vec4 face=blend(frame(uFaceA,uFaceARect,uFaceATexel,faceUv),frame(uFaceB,uFaceBRect,uFaceBTexel,faceUv),uFaceMix);
    color=blend(color,face,region(vUv,uFaceRegion,uFeather.x));
    // Expressions never own the lips. The neutral closed mouth is restored even
    // when an authored "closed" expression contains an open mouth.
    vec4 lips=frame(uBase,uBaseRect,uBaseTexel,vUv);
    if(uMouthWeight>.5){
      vec2 mouthUv=pinch(vUv,uMouthCenter,uMouthRegion,vec2(uMouthWidth,uMouthScale));
      lips=frame(uMouth,uMouthRect,uMouthTexel,mouthUv);
    }
    color=blend(color,lips,region(vUv,uMouthRegion,uFeather.y));
    // Keep one eye source, rather than dissolving open irises over closed lids.
    // Mood frames cannot hold the eyes shut; a blink owns this brief substitution.
    vec4 eyes=frame(uBase,uBaseRect,uBaseTexel,eyeUv(vUv,uEyeWeight));
    if(uEyeWeight>.62)eyes=frame(uEyes,uEyesRect,uEyesTexel,brows(vUv));
    color=blend(color,eyes,region(vUv,uEyesRegion,uFeather.z));
    if(color.a<.004)discard;
    gl_FragColor=color;
    #include <colorspace_fragment>
    #include <premultiplied_alpha_fragment>
  }
`;

/** Synchronous constructor for already loaded textures. Does not attach itself to a scene. */
export function createIllustratedAvatar(config, textures, { ownsTextures = false } = {}) {
  const { specs, baseName } = frameSpecs(config), frames = new Map(), uniqueTextures = new Set();
  let pixels = 0, baseAspect;
  for (const [name, spec] of specs) {
    const texture = textures instanceof Map ? textures.get(spec.url) : textures?.[spec.url];
    assert(texture?.isTexture, `图片 ${spec.url} 尚未加载。`);
    const { width, height } = dimensions(texture);
    assert(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 && width <= MAX_EDGE && height <= MAX_EDGE, `图片 ${spec.url} 的尺寸无效或超过 ${MAX_EDGE}px。`);
    if (!uniqueTextures.has(texture)) { uniqueTextures.add(texture); pixels += width * height; }
    assert(uniqueTextures.size <= MAX_TEXTURES && pixels <= MAX_PIXELS, '插画图片数量或解码像素超过预算。');
    texture.colorSpace = THREE.SRGBColorSpace; texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = texture.magFilter = THREE.LinearFilter; texture.generateMipmaps = false; texture.needsUpdate = true;
    const aspect = width * spec.rect[2] / (height * spec.rect[3]);
    frames.set(name, { ...spec, texture, width, height, aspect, uv: illustratedRectToUv(spec.rect) });
    if (name === baseName) baseAspect = aspect;
  }
  for (const f of frames.values()) assert(Math.abs(f.aspect / baseAspect - 1) < .01, '所有表情帧必须使用相同的画布宽高比，不能自动缩放裁切来对齐。');
  const base = frames.get(baseName), height = config.height ?? 3.5, width = config.width ?? height * baseAspect;
  const anchor = config.anchor ?? [.5, 1], position = config.position ?? [0, .55, .25];
  assert(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 && width <= 12 && height <= 12, '插画角色的场景尺寸无效。');
  assert(Array.isArray(anchor) && anchor.length === 2 && anchor.every(v => Number.isFinite(v) && v >= 0 && v <= 1), 'anchor 必须为0–1的[x,y]。');
  assert(Array.isArray(position) && position.length === 3 && position.every(Number.isFinite), 'position 必须为[x,y,z]。');
  const regions = Object.fromEntries(['face', 'mouth', 'eyes'].map(k => [k, rectangle(config.regions?.[k], k)]));
  function landmark(key, fallback, region, horizontal=.5) {
    let point=config.landmarks?.[key] ?? fallback;
    assert(Array.isArray(point)&&point.length===2&&point.every(v=>Number.isFinite(v)&&v>=0&&v<=1), `${key} 必须为 0–1 的图片坐标。`);
    if(region&&(point[0]<=region[0]||point[0]>=region[0]+region[2]||point[1]<=region[1]||point[1]>=region[1]+region[3])) {
      assert(!config.landmarks?.[key], `${key} 必须位于对应表情区域内。`);
      point=[region[0]+region[2]*horizontal,region[1]+region[3]*.5];
    }
    return new THREE.Vector2(point[0],1-point[1]);
  }
  const mouthCenter=landmark('mouth',[.484,.284],regions.mouth);
  const pupilLeft=landmark('leftPupil',[.414,.249],regions.eyes,.28),pupilRight=landmark('rightPupil',[.529,.227],regions.eyes,.72);
  const neck=landmark('neck',[.5,.345]);
  const feather = key => {
    const supplied = config.regions?.[key]?.feather;
    return THREE.MathUtils.clamp(Number.isFinite(supplied) ? supplied : key === 'face' ? .08 : key === 'eyes' ? .04 : .12, .015, .4);
  };
  const uniforms = {
    uTime: { value: 0 }, uBreath: { value: 0 }, uTilt: { value: 0 }, uNod: { value: 0 }, uSway: { value: 0 },
    uMouthCenter: { value: mouthCenter }, uPupilLeft: { value: pupilLeft }, uPupilRight: { value: pupilRight },
    uGaze: { value: new THREE.Vector2() }, uBrowLift: { value: 0 }, uSquint: { value: 0 },
    uFaceRegion: { value: new THREE.Vector4(...illustratedRectToUv(regions.face)) },
    uMouthRegion: { value: new THREE.Vector4(...illustratedRectToUv(regions.mouth)) },
    uEyesRegion: { value: new THREE.Vector4(...illustratedRectToUv(regions.eyes)) },
    uFeather: { value: new THREE.Vector3(feather('face'), feather('mouth'), feather('eyes')) },
    uFaceMix: { value: 1 }, uMouthWeight: { value: 0 }, uEyeWeight: { value: 0 }, uGestureWeight: { value: 0 }, uMouthScale: { value: 1 }, uMouthWidth: { value: 1 },
  };
  function layer(key, frame) {
    const f = frame ?? base;
    if (!uniforms[`u${key}`]) {
      uniforms[`u${key}`] = { value: f.texture };
      uniforms[`u${key}Rect`] = { value: new THREE.Vector4(...f.uv) };
      uniforms[`u${key}Texel`] = { value: new THREE.Vector2(1 / f.width, 1 / f.height) };
    } else {
      uniforms[`u${key}`].value = f.texture; uniforms[`u${key}Rect`].value.set(...f.uv); uniforms[`u${key}Texel`].value.set(1 / f.width, 1 / f.height);
    }
  }
  for (const key of ['Base', 'FaceA', 'FaceB', 'Mouth', 'Eyes', 'Gesture']) layer(key, base);
  const geometry = new THREE.PlaneGeometry(width, height, 36, 52);
  geometry.translate((.5 - anchor[0]) * width, (anchor[1] - .5) * height, 0);
  const positions=geometry.attributes.position,rest=new Float32Array(positions.array),uvs=geometry.attributes.uv;
  positions.setUsage(THREE.DynamicDrawUsage);
  const neckX=(neck.x-anchor[0])*width,neckY=(neck.y+anchor[1]-1)*height;
  const weights=Array.from({length:positions.count},(_,i)=>{
    const x=uvs.getX(i),y=uvs.getY(i);
    return {x,y,head:THREE.MathUtils.smoothstep(y,neck.y-.045,neck.y+.09),
      body:THREE.MathUtils.smoothstep(y,.16,.57),
      hair:THREE.MathUtils.smoothstep(Math.abs(x-.5),.16,.31)*THREE.MathUtils.smoothstep(y,.24,.35)*(1-THREE.MathUtils.smoothstep(y,.65,.82))};
  });
  let hairLag=0;
  const pose={yaw:0,pitch:0,roll:0,lean:0};
  function deform(dt){
    // Rotation is about the neck, with a soft skinning band; lower dress/hands
    // stay anchored. Secondary hair motion trails the head, not the whole card.
    const cy=Math.cos(pose.yaw),sy=Math.sin(pose.yaw),cp=Math.cos(pose.pitch),sp=Math.sin(pose.pitch),cr=Math.cos(pose.roll),sr=Math.sin(pose.roll);
    hairLag=THREE.MathUtils.damp(hairLag,-pose.roll*height*.11-pose.yaw*width*.045,3.4,dt);
    for(let i=0;i<positions.count;i++){
      const w=weights[i],j=i*3,rx=rest[j],ry=rest[j+1],qx=rx-neckX,qy=ry-neckY;
      const rollX=qx*cr-qy*sr,rollY=qx*sr+qy*cr;
      const turnX=rollX*cy,turnZ=-rollX*sy;
      const turnY=rollY*cp-turnZ*sp,depth=rollY*sp+turnZ*cp;
      let x=rx+(turnX-qx)*w.head+pose.lean*height*.018*w.body;
      let y=ry+(turnY-qy)*w.head+uniforms.uBreath.value*w.body;
      let z=depth*w.head;
      x+=(hairLag+Math.sin(uniforms.uTime.value*.94+w.y*8.+w.x*3.)*height*.0013)*w.hair;
      z+=Math.sin(uniforms.uTime.value*.71+w.y*6.)*height*.0012*w.hair;
      positions.setXYZ(i,x,y,z);
    }
    positions.needsUpdate=true;
  }
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, toneMapped: false });
  const plane = new THREE.Mesh(geometry, material); plane.name = 'illustrated-avatar-plane'; plane.frustumCulled = false; plane.renderOrder = 2;
  const group = new THREE.Group(); group.name = 'illustrated-avatar'; group.position.set(...position); group.add(plane);
  const accentGeometry = new THREE.BufferGeometry();
  accentGeometry.setAttribute('position', new THREE.Float32BufferAttribute([0,.5,0,.105,.105,0,.5,0,0,.105,-.105,0,0,-.5,0,-.105,-.105,0,-.5,0,0,-.105,.105,0],3));
  accentGeometry.setIndex([0,1,7,1,2,3,3,4,5,5,6,7,1,3,5,1,5,7]);accentGeometry.computeVertexNormals();
  const accentMaterial = new THREE.MeshBasicMaterial({ color: '#e8c898', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const accents = new THREE.Group(); group.add(accents);
  for (let i = 0; i < 4; i++) { const star = new THREE.Mesh(accentGeometry, accentMaterial); star.position.set((i % 2 ? 1 : -1) * width * (.36 + i * .015), height * (.69 + (i % 2) * .13), .025); star.scale.setScalar(.055 + i * .009); star.visible = false; star.renderOrder = 3; accents.add(star); }

  const first = names => names.map(n => frames.get(n)).find(Boolean);
  const moodFrame = name => first([config.moods?.[name], `${name}_closed`, name, name === 'warm' ? 'happy_closed' : '', baseName]);
  const openFrame = (name, round, amount) => first([round > .6 ? `${name}_round` : '', amount < .5 ? `${name}_open_small` : '', `${name}_open`, round > .6 ? 'neutral_round' : '', amount < .5 ? 'neutral_open_small' : '', 'neutral_open', 'open']);
  const eyeFrame = name => first([`${name}_blink`, 'neutral_blink', 'blink']);
  const availableMoods = Object.fromEntries(moods.map(k => [k, moodFrame(k) !== base || k === 'neutral']));
  const capabilities = Object.freeze({ mouthOpen: !!openFrame('neutral', 0, 1), mouthRound: !!openFrame('neutral', 0, 1), mouthSmile: !!openFrame('neutral', 0, 1), blink: !!eyeFrame('neutral'), expressions: Object.entries(availableMoods).some(([k, v]) => k !== 'neutral' && v), wave: frames.has(config.gestures?.wave ?? 'wave'), nod: true, celebrate: frames.has(config.gestures?.celebrate ?? 'celebrate'), blush: availableMoods.shy, gestureFeedback: true, localHeadMotion: true, gaze: true, continuousMouth: true, full3d: false });
  const missingCapabilities = ['mouthOpen', 'blink', 'expressions', 'wave'].filter(k => !capabilities[k]);
  const warnings = ['这是插画驱动的 2.5D 角色，保留三维场景，但不等同于可自由转身的三维模型。'];
  if (!capabilities.mouthOpen) warnings.push('尚无开口帧：播音时保留原画嘴型，不伪造口型。');
  if (!capabilities.blink) warnings.push('尚无闭眼帧：保留原画眼睛。');
  if (!config.regions?.face && capabilities.expressions) warnings.push('尚未指定 face 区域，情绪会使用整帧替换。');
  if (!config.regions?.mouth && capabilities.mouthOpen) warnings.push('尚未指定 mouth 区域，开口会使用整帧替换；建议配置区域避免身体跳动。');
  if (!capabilities.wave) warnings.push('尚无挥手画稿，招呼仅表现为小幅侧倾和光点反馈。');
  let elapsed = 0, disposed = false, mood = 'neutral', speaking = false, faceFrom = base, faceTo = base, faceProgress = 1;
  let nextBlink = Number.isFinite(config.blinkInterval) ? THREE.MathUtils.clamp(config.blinkInterval, .5, 30) : 3.1, blinkStart = -10, gestureName = '', gestureAt = -10, smileAt=-10, openGate = false, hasPerformance=false;
  const speech = { open: 0, round: 0, smile: 0, energy: 0, emphasis: 0, closure: 0 }, target = { ...speech };
  const performance={headYaw:0,headPitch:0,headRoll:0,gazeX:0,gazeY:0,bodyLean:0,browLift:0,smile:0,blink:0},performanceTarget={...performance};
  const transition = THREE.MathUtils.clamp(Number.isFinite(config.transitionSeconds) ? config.transitionSeconds : .16, .04, .5);
  const openThreshold = Number.isFinite(config.mouthThresholds?.open) ? clamp(config.mouthThresholds.open) : .14;
  const closeThreshold = Number.isFinite(config.mouthThresholds?.close) ? clamp(config.mouthThresholds.close) : .075;
  assert(openThreshold > closeThreshold, '开口阈值必须高于闭口阈值。');
  const actor = {
    group, capabilities, missingCapabilities, warnings,
    metadata: Object.freeze({ mode: 'illustrated-2.5d', frames: [...frames.keys()], baseFrame: baseName, availableMoods, regions, width, height, anchor: [...anchor], textureCount: uniqueTextures.size, texturePixels: pixels }),
    setMood(value) {
      const nextMood=moods.includes(value) ? value : 'neutral';
      if(nextMood!==mood&&['happy','warm'].includes(nextMood))smileAt=elapsed;
      mood = nextMood; const next = moodFrame(mood);
      if (next !== faceTo) { faceFrom = faceProgress > .5 ? faceTo : faceFrom; faceTo = next; faceProgress = 0; layer('FaceA', faceFrom); layer('FaceB', faceTo); }
    },
    setSpeaking(value) {
      speaking = Boolean(value);
      if (!speaking) {
        for (const k in target) target[k] = speech[k] = 0;
        openGate=false;uniforms.uMouthWeight.value=0;uniforms.uMouthScale.value=1;uniforms.uMouthWidth.value=1;
      }
    },
    setSpeechFrame(value = {}) {
      for (const k in target) target[k] = clamp(value?.[k]);
      if(target.open===0)speech.open=0;
      if(target.closure>=.95)speech.closure=target.closure;
    },
    setMouth(value) { actor.setSpeechFrame({ open: value, energy: value }); },
    setPerformance(value={}) {
      hasPerformance=true;
      if(performanceTarget.smile<=.45&&clamp(value?.smile)>.45)smileAt=elapsed;
      for(const key in performanceTarget)performanceTarget[key]=['smile','blink'].includes(key)?clamp(value?.[key]):signed(value?.[key]);
    },
    gesture(value) {
      if (!['nod', 'wave', 'blush', 'celebrate'].includes(value)) return false;
      gestureName = value; gestureAt = elapsed;
      if (value === 'blush') actor.setMood('shy'); if (value === 'celebrate') actor.setMood('happy');
      layer('Gesture', frames.get(config.gestures?.[value] ?? value)); return true;
    },
    update(delta) {
      if (disposed) return;
      const dt = Number.isFinite(delta) ? THREE.MathUtils.clamp(delta, 0, .1) : 0; elapsed += dt;
      for (const k in speech) speech[k] = THREE.MathUtils.damp(speech[k], speaking ? target[k] : 0, k === 'open' ? 32 : k==='closure'?40:14, dt);
      for(const key in performance)performance[key]=key==='blink'?performanceTarget[key]:THREE.MathUtils.damp(performance[key],performanceTarget[key],key.startsWith('gaze')?14:7,dt);
      faceProgress = Math.min(1, faceProgress + dt / transition); uniforms.uFaceMix.value = smooth(faceProgress);
      const opening=speech.open*(1-speech.closure)*(1-speech.closure);
      const mouth = openFrame(mood, speech.round, opening);
      // Silence and plosive closure are immediate: neither an old amplitude nor
      // an authored expression may leave the mouth visibly open between words.
      if (!speaking || !mouth || target.open===0 || target.closure>=.95) openGate = false;
      else if (opening >= openThreshold) openGate = true;
      else if (opening <= closeThreshold) openGate = false;
      layer('Mouth', mouth);
      // Select a single source; shape, not cross-faded opacity, carries vowels.
      uniforms.uMouthWeight.value = openGate ? 1 : 0;
      uniforms.uMouthScale.value = openGate ? .06+.94*clamp(opening)+speech.round*.10*clamp(opening) : 1;
      uniforms.uMouthWidth.value = openGate ? .94-.34*speech.round+.20*Math.max(speech.smile,performance.smile) : 1;
      if (!hasPerformance&&elapsed >= nextBlink) { blinkStart = elapsed; nextBlink = elapsed + 2.8 + Math.random() * 3.5; }
      const blinkPhase = (elapsed - blinkStart) / .19;
      // Hold the authored closed-eye frame briefly instead of dissolving two eyes for 190 ms.
      const blink = hasPerformance?performance.blink:THREE.MathUtils.smoothstep(blinkPhase, .08, .2) * (1 - THREE.MathUtils.smoothstep(blinkPhase, .78, .92));
      const eyes = eyeFrame('neutral'); layer('Eyes', eyes); uniforms.uEyeWeight.value = eyes ? blink : 0;
      const smileAge=elapsed-smileAt;
      uniforms.uSquint.value=smileAge>0&&smileAge<.48?Math.sin(smileAge/.48*Math.PI)*.55:0;
      uniforms.uGaze.value.set(hasPerformance?performance.gazeX:Math.sin(elapsed*.29)*.24,hasPerformance?performance.gazeY:Math.sin(elapsed*.23+.7)*.12);
      uniforms.uBrowLift.value=performance.browLift;
      const age = elapsed - gestureAt, duration = gestureName === 'nod' ? 1.1 : 2.1;
      const response = age >= 0 && age < duration ? Math.sin(age / duration * Math.PI) : 0;
      const explicitGesture = frames.has(config.gestures?.[gestureName] ?? gestureName);
      uniforms.uGestureWeight.value = explicitGesture ? response : 0;
      const tiltTarget = (mood === 'shy' ? -.035 : mood === 'thinking' ? .03 : mood === 'warm' ? -.015 : 0) + (gestureName === 'wave' ? Math.sin(age * 5) * response * .02 : 0);
      uniforms.uTilt.value = THREE.MathUtils.damp(uniforms.uTilt.value, tiltTarget, 4, dt);
      uniforms.uTime.value = elapsed; uniforms.uBreath.value = Math.sin(elapsed * 1.35) * .008;
      uniforms.uSway.value = Math.sin(elapsed * .37) * .007;
      uniforms.uNod.value = (gestureName === 'nod' ? Math.sin(age * 6.2) * response * .055 : 0) - speech.emphasis * .012;
      // The performance planner is already restrained (typically .1–.3).
      // Map it to visible 2–7 degree reactions rather than attenuating twice.
      pose.yaw=THREE.MathUtils.clamp(performance.headYaw*.38,-.21,.21)+(hasPerformance?0:Math.sin(elapsed*.31)*.012);
      pose.pitch=THREE.MathUtils.clamp(performance.headPitch*.4,-.17,.17)+(hasPerformance?0:uniforms.uNod.value+Math.sin(elapsed*.43+.8)*.008);
      pose.roll=THREE.MathUtils.clamp(performance.headRoll*.55,-.18,.18)+(hasPerformance?0:uniforms.uTilt.value+Math.sin(elapsed*.27)*.009);
      pose.lean=performance.bodyLean+(hasPerformance?0:Math.sin(elapsed*.37)*.11);
      deform(dt);
      const sparkle = ['celebrate', 'blush', 'wave'].includes(gestureName) ? response : 0;
      accentMaterial.opacity = sparkle * .65;
      accents.children.forEach((star, i) => { star.visible = sparkle > .01; star.rotation.z = elapsed * .25 + i * .3; });
    },
    getState() { return { mode: 'illustrated-2.5d', mood, speaking, speechOpen: speech.open, speechClosure:speech.closure, mouthActive: openGate, mouthWeight: uniforms.uMouthWeight.value, mouthScale:uniforms.uMouthScale.value,mouthWidth:uniforms.uMouthWidth.value,closedMouthFrame:baseName,openEyeFrame:baseName,blinkWeight: uniforms.uEyeWeight.value, squint:uniforms.uSquint.value,headPose:{...pose},performance:{...performance},baseFrame: baseName, expressionFrame: faceTo.name }; },
    dispose() {
      if (disposed) return; disposed = true; group.removeFromParent(); geometry.dispose(); material.dispose(); accentGeometry.dispose(); accentMaterial.dispose();
      if (ownsTextures) {
        const sources = new Set();
        for (const texture of uniqueTextures) { texture.dispose(); if (typeof texture.source?.data?.close === 'function') sources.add(texture.source.data); }
        for (const source of sources) source.close();
      }
      group.clear();
    },
  };
  actor.update(0); return actor;
}

/** Load same-origin image assets; returns a detached actor only after every image is ready. */
export async function loadIllustratedAvatar(config, { signal, onProgress = () => {} } = {}) {
  const aborted = () => { if (signal?.aborted) throw new DOMException('插画载入已取消。', 'AbortError'); };
  aborted(); const { specs } = frameSpecs(config), urls = [...new Set([...specs.values()].map(f => f.url))];
  assert(urls.length <= MAX_TEXTURES, `最多加载 ${MAX_TEXTURES} 张插画图片。`);
  // Validate every address before starting any request.
  const resolved = urls.map(safeAssetUrl), loader = new THREE.TextureLoader(), loaded = new Map(); let complete = 0, actor;
  try {
    onProgress({ stage: 'loading', progress: 0 });
    const results = await Promise.allSettled(urls.map(async (url, i) => {
      const texture = await loader.loadAsync(resolved[i]); loaded.set(url, texture); complete++;
      onProgress({ stage: 'loading', progress: complete / urls.length }); return texture;
    }));
    aborted();
    if (results.some(r => r.status === 'rejected')) throw new Error('角色插画未能完整加载，已保留原角色。请检查本地图片文件。');
    actor = createIllustratedAvatar(config, loaded, { ownsTextures: true }); aborted();
    onProgress({ stage: 'ready', progress: 1 }); return actor;
  } catch (error) {
    if (actor) actor.dispose(); else for (const texture of loaded.values()) texture.dispose();
    throw error;
  }
}

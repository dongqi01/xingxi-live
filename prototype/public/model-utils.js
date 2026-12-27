import * as THREE from './vendor/three.module.js';

// Realtime shape/acting study, not a production character model.
// The production asset needs hand-authored topology, facial blendshapes and skin weights.
export function createWhaleCharacter(scene, resources) {
  const group = new THREE.Group(); scene.add(group);
  const material=(color,options={})=>{const m=new THREE.MeshStandardMaterial({color,roughness:.78,...options});resources.push(m);return m;};
  const skin=material('#f3c9b5',{roughness:.86}), lip=material('#b47670',{roughness:.88});
  const shirt=material('#ece9df',{roughness:.94}), seam=material('#c5c6be',{roughness:1});
  const denim=material('#24394e',{roughness:.97}), stitch=material('#7b8a91',{roughness:1});
  const hair=material('#20354f',{roughness:.65}), hairMid=material('#2b4562',{roughness:.64});
  const hairLight=material('#3e5f7c',{roughness:.66}), hairGroove=material('#56748a',{roughness:.75});
  const coral=material('#ec866b',{roughness:.68}), brass=material('#c3a06c',{metalness:.62,roughness:.48});
  const ink=material('#29323f',{roughness:.9}), earShadow=material('#dca58e',{roughness:1});
  const innerMat=material('#50353f',{roughness:1}), tongueMat=material('#ce8a8e',{roughness:.9});
  const toothMat=material('#f4e7da',{roughness:.8});
  const mesh=(geometry,mat,parent=group,position=[0,0,0],scale=[1,1,1])=>{
    resources.push(geometry);const m=new THREE.Mesh(geometry,mat);m.position.set(...position);m.scale.set(...scale);
    m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
  };
  const ell=(parent,mat,pos,scale)=>{
    const size=Math.max(...scale),segments=size<.06?[12,8]:size<.15?[20,14]:[32,24];
    return mesh(new THREE.SphereGeometry(1,...segments),mat,parent,pos,scale);
  };
  const tube=(parent,mat,points,r=.01)=>mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),28,r,7,false),mat,parent);
  function patch(parent,mat,points,depth=.014) {
    const s=new THREE.Shape();s.moveTo(points[0][0],points[0][1]);for(const p of points.slice(1))s.lineTo(p[0],p[1]);s.closePath();
    return mesh(new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelSize:.008,bevelThickness:.006,bevelSegments:2}),mat,parent);
  }
  function torso(parent,mat,profile) {
    const a=[],ids=[],sides=48;
    profile.forEach(([y,w,d])=>{for(let j=0;j<=sides;j++){const u=j/sides*Math.PI*2;a.push(Math.sin(u)*w,y,Math.cos(u)*d);}});
    for(let i=0;i<profile.length-1;i++)for(let j=0;j<sides;j++){const q=i*(sides+1)+j;ids.push(q,q+1,q+sides+1,q+1,q+sides+2,q+sides+1);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(a,3));geo.setIndex(ids);geo.computeVertexNormals();return mesh(geo,mat,parent);
  }
  // Stable, front-facing swept volumes; no Frenet-frame flips or thin open ribbons.
  function strand(parent,points,width,depth,mat,tip=.025) {
    const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),sides=12,steps=34,pos=[],ids=[];
    for(let i=0;i<=steps;i++){
      const t=i/steps,p=curve.getPoint(t),tangent=curve.getTangent(t);
      const across=new THREE.Vector3(-tangent.y,tangent.x,0).normalize();
      if(across.lengthSq()<.1)across.set(1,0,0);
      const taper=(.6+.4*Math.sin(Math.PI*t))*(1-(1-tip)*Math.pow(t,2.7));
      for(let j=0;j<=sides;j++){
        const a=j/sides*Math.PI*2;
        pos.push(p.x+across.x*Math.cos(a)*width*taper,p.y+across.y*Math.cos(a)*width*taper,p.z+Math.sin(a)*depth*taper);
        if(i<steps&&j<sides){const q=i*(sides+1)+j;ids.push(q,q+1,q+sides+1,q+1,q+sides+2,q+sides+1);}
      }
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setIndex(ids);geo.computeVertexNormals();
    const m=mesh(geo,mat,parent);m.material.side=THREE.DoubleSide;return m;
  }
  const torsoRoot=new THREE.Group();group.add(torsoRoot);
  torso(torsoRoot,shirt,[[1.1,.34,.21],[1.36,.38,.24],[1.73,.43,.255],[2.08,.48,.24],[2.27,.505,.205],[2.38,.32,.17],[2.43,.16,.14]]);
  torso(torsoRoot,denim,[[.65,.39,.23],[.95,.4,.24],[1.3,.375,.25],[1.43,.37,.24]]);
  ell(torsoRoot,skin,[0,2.47,0],[.155,.255,.145]);
  // A lightly tailored work shirt, open collar and substantial denim straps.
  const bib=patch(torsoRoot,denim,[[-.3,1.35],[.3,1.35],[.285,1.98],[-.285,1.98]],.027);bib.position.z=.248;
  for(const s of [-1,1]){
    const collar=patch(torsoRoot,shirt,[[s*.02,2.39],[s*.18,2.43],[s*.32,2.29],[s*.15,2.12]],.018);collar.position.z=.192;
    const strap=patch(torsoRoot,denim,[[s*.22,1.82],[s*.30,1.82],[s*.39,2.3],[s*.315,2.33]],.018);strap.position.z=.24;
    tube(torsoRoot,stitch,[[s*.256,1.82,.292],[s*.337,2.22,.268]],.003);
    const buckle=mesh(new THREE.TorusGeometry(.04,.008,8,4),brass,torsoRoot,[s*.295,2.03,.29]);buckle.rotation.z=Math.PI/4;buckle.scale.y=1.25;
    ell(torsoRoot,brass,[s*.26,1.87,.29],[.022,.022,.012]);
  }
  for(let i=0;i<2;i++)ell(torsoRoot,brass,[0,2.28-i*.12,.222],[.013,.013,.007]);
  const pocket=patch(torsoRoot,denim,[[-.18,1.51],[.15,1.51],[.19,1.76],[-.19,1.76]],.015);pocket.position.z=.292;
  tube(torsoRoot,stitch,[[-.17,1.74,.316],[-.15,1.54,.316],[.12,1.54,.316],[.16,1.73,.316]],.003);
  const pen=mesh(new THREE.CylinderGeometry(.012,.012,.19,12),coral,torsoRoot,[.105,1.8,.32]);pen.rotation.z=-.08;
  const kpi=patch(torsoRoot,coral,[[-.045,0],[.045,0],[.045,.105],[-.045,.105]],.006);kpi.position.set(-.075,1.69,.317);
  tube(torsoRoot,shirt,[[-.095,1.752,.327],[-.055,1.752,.327]],.003);
  // Seams and a few fabric folds make the cloth distinct from skin and hair.
  for(const s of [-1,1]){
    tube(torsoRoot,seam,[[s*.33,1.55,.215],[s*.39,1.72,.22],[s*.44,1.81,.18]],.004);
    tube(torsoRoot,seam,[[s*.42,2.16,.16],[s*.31,2.13,.215],[s*.22,2.12,.222]],.003);
  }

  // True shoulder > elbow > wrist hierarchy. Hands have a readable palm and fingers.
  const arms=[];
  for(const side of [-1,1]){
    const shoulder=new THREE.Group();shoulder.position.set(side*.49,2.245,.005);torsoRoot.add(shoulder);
    ell(shoulder,shirt,[0,-.205,0],[.145,.275,.145]);
    const elbow=new THREE.Group();elbow.position.y=-.425;shoulder.add(elbow);
    const cuff=mesh(new THREE.CylinderGeometry(.13,.122,.115,32),shirt,elbow,[0,.038,0]);
    tube(elbow,seam,[[-.1,.082,.072],[0,.086,.125],[.1,.082,.072]],.004);
    ell(elbow,skin,[0,-.15,0],[.091,.225,.089]);
    const wrist=new THREE.Group();wrist.position.set(0,-.345,0);elbow.add(wrist);
    ell(wrist,skin,[0,-.064,0],[.087,.115,.05]);
    for(let i=0;i<4;i++){
      const finger=ell(wrist,skin,[(i-1.5)*.038,-.157-(i===1?.019:i===2?.012:0),.006],[.021,.066-(i===3?.012:0),.025]);finger.rotation.z=(i-1.5)*-.045;
    }
    const thumb=ell(wrist,skin,[-side*.087,-.065,.025],[.03,.068,.029]);thumb.rotation.z=-side*.48;
    arms.push({shoulder,elbow,wrist,side});
  }

  // Head is 1.06 units high, against a roughly 4.7-unit full silhouette.
  // The shoulder span and explicit neck prevent the old toddler proportions.
  const head=new THREE.Group();head.position.set(0,3.03,.015);torsoRoot.add(head);
  const faceGeo=new THREE.SphereGeometry(1,64,44),facePos=faceGeo.attributes.position;
  const faceZ=(x,y)=>{
    const yy=Math.max(-.999,Math.min(.999,y/.53)),w=.445*(1-.17*Math.pow(Math.max(0,-yy),1.3));
    return .355*Math.sqrt(Math.max(.005,1-x*x/(w*w)-yy*yy))+.014*Math.exp(-Math.pow((y+.1)/.23,2))*Math.exp(-Math.pow(x/.3,2));
  };
  for(let i=0;i<facePos.count;i++){
    const x=facePos.getX(i),y=facePos.getY(i),z=facePos.getZ(i),xx=x*.445*(1-.17*Math.pow(Math.max(0,-y),1.3)),yy=y*.53;
    facePos.setXYZ(i,xx,yy,z>0?faceZ(xx,yy):z*.345-.025);
  }
  faceGeo.computeVertexNormals();const face=mesh(faceGeo,skin,head);const faceRest=Float32Array.from(facePos.array);
  for(const s of [-1,1]){
    const ear=ell(head,skin,[s*.418,-.045,-.005],[.071,.115,.049]);ear.rotation.z=-s*.15;
    ell(head,earShadow,[s*.447,-.045,.03],[.025,.062,.013]);
  }
  ell(head,skin,[0,-.08,.364],[.033,.035,.023]);
  ell(head,skin,[0,-.015,.352],[.021,.056,.015]);

  // Continuous navy scalp. Front hairline is high enough to show expressive brows.
  const scalpPos=[],scalpIdx=[],rings=22,cols=64;
  for(let i=0;i<=rings;i++)for(let j=0;j<=cols;j++){
    const phi=j/cols*Math.PI*2,front=(Math.cos(phi)+1)/2;
    const theta=(i/rings)*(2.7-1.54*Math.pow(front,3));
    scalpPos.push(Math.sin(theta)*Math.sin(phi)*.467,Math.cos(theta)*.57+.025,Math.sin(theta)*Math.cos(phi)*.381-.025);
    if(i<rings&&j<cols){const q=i*(cols+1)+j;scalpIdx.push(q,q+cols+1,q+1,q+1,q+cols+1,q+cols+2);}
  }
  const scalpGeo=new THREE.BufferGeometry();scalpGeo.setAttribute('position',new THREE.Float32BufferAttribute(scalpPos,3));scalpGeo.setIndex(scalpIdx);scalpGeo.computeVertexNormals();mesh(scalpGeo,hair,head);
  const longHair=[];
  for(const side of [-1,1])for(let i=0;i<5;i++){
    const root=new THREE.Group();root.position.set(side*(.27+i*.038),.26-i*.04,-.16-i*.025);head.add(root);
    const points=[[0,0,0],[side*(.1+i*.012),-.5,.015],[side*(.11+Math.sin(i)*.07),-1.08,.06],[side*(.02+Math.sin(i*2)*.14),-1.55+(i%2)*.12,.11],[side*(-.14+(i%2)*.1),-1.76+(i%3)*.1,.13]];
    strand(root,points,.115-i*.007,.072,[hairMid,hair,hairLight,hairMid,hair][i]);
    longHair.push({root,phase:i+side*1.4,angle:0,velocity:0});
  }
  // Deliberately swept, overlapping locks rather than ellipsoid bangs.
  const fringe=[
    [[.12,.54,.14],[-.1,.48,.3],[-.31,.31,.33],[-.39,.1,.255]],
    [[.14,.54,.17],[-.035,.45,.365],[-.19,.32,.399],[-.29,.19,.32]],
    [[.19,.52,.2],[.08,.43,.385],[-.055,.29,.405],[-.15,.225,.36]],
    [[.22,.51,.19],[.19,.39,.37],[.235,.28,.358],[.31,.18,.285]],
    [[.29,.46,.16],[.35,.32,.3],[.4,.15,.25],[.4,-.055,.18]],
    [[-.28,.44,.22],[-.4,.24,.25],[-.455,-.12,.16],[-.39,-.33,.16]],
    [[.37,.28,.19],[.45,.02,.18],[.41,-.31,.16],[.34,-.44,.2]],
  ];
  fringe.forEach((p,i)=>strand(head,p,[.09,.086,.073,.078,.068,.073,.07][i],[.053,.048,.044,.045,.046,.043,.04][i],[hair,hairMid,hairMid,hair,hairMid,hairMid,hairLight][i]));
  // Narrow secondary ridges follow the same flow, without white plastic streaks.
  fringe.slice(0,5).forEach((p,i)=>{
    const q=p.map((v,k)=>[v[0]+.008,v[1]+.004,v[2]+.043*(1-k/(p.length+1))]);
    strand(head,q,.008,.004,i%2?hairGroove:hairLight,.02);
  });
  for(const s of [-1,1]){
    strand(head,[[s*.36,.23,.22],[s*.43,-.13,.19],[s*.35,-.46,.24],[s*.47,-.58,.2]],.035,.025,hairLight);
    strand(head,[[s*.39,.13,.15],[s*.5,-.25,.07],[s*.47,-.6,.13],[s*.6,-.64,.12]],.029,.019,hairMid);
  }
  // Whale fins use a sculpted tapered shape, with speckles and a coral clip.
  const finMat=material('#52738b',{roughness:.59});
  for(const s of [-1,1]){
    const fin=new THREE.Group();fin.position.set(s*.415,.12,-.01);fin.rotation.z=s*.21;head.add(fin);
    strand(fin,[[0,0,0],[s*.15,.035,0],[s*.3,.13,-.04],[s*.39,.19,-.07]],.105,.047,finMat);
    for(let i=0;i<7;i++)ell(fin,shirt,[s*(.065+(i%4)*.057),.012+(i%3)*.037,.043],[.008+(i%2)*.003,.006,.003]);
  }
  for(const pts of [ [[.396,.19,.3],[.413,.27,.33],[.395,.32,.32]], [[.413,.265,.33],[.444,.29,.33]], [[.407,.235,.33],[.379,.257,.33]] ])tube(head,coral,pts,.009);
  strand(head,[[.055,.56,-.055],[.1,.78,-.07],[.26,.8,-.035],[.31,.7,-.01]],.024,.018,hairMid);
  ell(head,finMat,[.31,.703,-.006],[.032,.048,.022]);

  // Shader-clipped almond eyes allow real eyelid occlusion, not stretched eyeballs.
  const eyes=[];
  const eyeShader=`
    varying vec2 vUv; uniform float openness; uniform float tilt; uniform vec2 gaze;
    uniform vec3 irisColor; uniform vec3 darkColor;
    void main(){
      vec2 p=vUv*2.-1.; float edge=sqrt(max(0.,1.-p.x*p.x));
      float bottom=-.52*edge+tilt*p.x, top=.69*edge+tilt*p.x;
      float lid=mix(bottom,top,openness); if(p.y<bottom||p.y>lid||abs(p.x)>.999)discard;
      vec2 ip=(p-gaze)/vec2(.435,.77);float r=length(ip);
      vec3 col=vec3(.83,.795,.72);
      col*=1.-.12*smoothstep(.38,.72,p.y);
      if(r<1.){
        float fibers=sin(atan(ip.y,ip.x)*48.+r*14.)*.5+.5;
        col=mix(irisColor,darkColor,smoothstep(.55,1.,r));
        col+=irisColor*fibers*.12*(1.-r);
        col*=.72+.28*(1.-smoothstep(-.5,.9,ip.y));
        if(r<.43)col=darkColor*.45;
        float shine=1.-smoothstep(.1,.15,length(ip-vec2(-.31,.44)));
        col=mix(col,vec3(.95,.96,.91),shine*.88);
        col+=vec3(.15,.19,.19)*(1.-smoothstep(.04,.075,length(ip-vec2(.36,-.36))));
      }
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  function curveGeometry(segments=32){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array((segments+1)*2*3),3));const idx=[];for(let i=0;i<segments;i++){let k=i*2;idx.push(k,k+1,k+2,k+1,k+3,k+2);}g.setIndex(idx);return g;}
  const eyeWidth=.132,eyeHeight=.104;
  for(const side of [-1,1]){
    const cx=side*.191,cy=.015,uniforms={openness:{value:.77},tilt:{value:side*.105},gaze:{value:new THREE.Vector2(0,-.02)},irisColor:{value:new THREE.Color('#387c91')},darkColor:{value:new THREE.Color('#172a3e')}};
    const mat=new THREE.ShaderMaterial({uniforms,vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:eyeShader,transparent:true,side:THREE.DoubleSide});resources.push(mat);
    const geo=new THREE.PlaneGeometry(eyeWidth*2,eyeHeight*2,24,16),p=geo.attributes.position;
    for(let i=0;i<p.count;i++){const x=p.getX(i)+cx,y=p.getY(i)+cy;p.setXYZ(i,x,y,faceZ(x,y)+.006);}
    geo.computeVertexNormals();const eye=mesh(geo,mat,head);eye.castShadow=false;
    const upper=mesh(curveGeometry(),ink,head),lower=mesh(curveGeometry(),lip,head),brow=mesh(curveGeometry(),hair,head);
    upper.material.side=THREE.DoubleSide;lower.material.side=THREE.DoubleSide;brow.material.side=THREE.DoubleSide;
    upper.castShadow=false;lower.castShadow=false;brow.castShadow=false;
    eyes.push({side,cx,cy,uniforms,upper,lower,brow});
  }
  // Diffuse cheek colour with feathered borders, rather than hard pink face stickers.
  const blushCanvas=document.createElement('canvas');blushCanvas.width=128;blushCanvas.height=128;
  const bctx=blushCanvas.getContext('2d'),gradient=bctx.createRadialGradient(64,64,4,64,64,60);
  gradient.addColorStop(0,'rgba(211,101,94,.54)');gradient.addColorStop(.55,'rgba(223,119,108,.25)');gradient.addColorStop(1,'rgba(225,126,116,0)');bctx.fillStyle=gradient;bctx.fillRect(0,0,128,128);
  const blushTex=new THREE.CanvasTexture(blushCanvas);blushTex.colorSpace=THREE.SRGBColorSpace;resources.push(blushTex);
  const blushMat=new THREE.MeshBasicMaterial({map:blushTex,transparent:true,depthWrite:false,opacity:.46});resources.push(blushMat);
  for(const side of [-1,1]){
    const g=new THREE.PlaneGeometry(.235,.115,12,6),a=g.attributes.position;
    for(let i=0;i<a.count;i++){const x=a.getX(i)+side*.275,y=a.getY(i)-.13;a.setXYZ(i,x,y,faceZ(x,y)+.009);}
    g.computeVertexNormals();const m=mesh(g,blushMat,head);m.castShadow=false;
  }
  // Mouth cavity, lip rims, teeth and tongue are independent moving surfaces.
  const mouthY=-.249,segments=48,mouthGeo=new THREE.BufferGeometry();
  mouthGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array((segments+2)*3),3));const mouthIdx=[];
  for(let i=1;i<=segments;i++)mouthIdx.push(0,i,i+1);mouthGeo.setIndex(mouthIdx);
  innerMat.side=THREE.DoubleSide;const mouth=mesh(mouthGeo,innerMat,head);mouth.castShadow=false;
  const upperLip=mesh(curveGeometry(),lip,head),lowerLip=mesh(curveGeometry(),lip,head);upperLip.castShadow=false;lowerLip.castShadow=false;
  const teeth=ell(head,toothMat,[0,mouthY,faceZ(0,mouthY)+.014],[.045,.009,.005]);teeth.castShadow=false;
  const tongue=ell(head,tongueMat,[0,mouthY-.03,faceZ(0,mouthY)+.015],[.035,.012,.005]);tongue.castShadow=false;

  // Broad, weighted whale tail; one clear identifying silhouette behind the body.
  const tail=new THREE.Group();tail.position.set(.34,1.25,-.34);group.add(tail);
  strand(tail,[[0,0,0],[.54,.02,-.1],[.82,.4,-.18],[1.03,.8,-.17]],.21,.16,hairMid);
  strand(tail,[[1.01,.75,-.16],[.81,.91,-.14],[.58,1.08,-.1],[.53,1.28,-.1]],.24,.095,finMat);
  strand(tail,[[1.01,.75,-.16],[1.25,.86,-.13],[1.46,1.07,-.12],[1.51,1.26,-.16]],.24,.095,finMat);
  for(let i=0;i<20;i++){
    const x=.68+(i%5)*.145,y=.9+Math.floor(i/5)*.048;
    if(Math.abs(x-1.02)>.11)ell(tail,shirt,[x,y,-.024],[.009+(i%3)*.003,.005,.003]);
  }
  const sparkles=new THREE.Group();head.add(sparkles);
  for(let i=0;i<8;i++){const star=mesh(new THREE.OctahedronGeometry(.025),brass,sparkles,[Math.cos(i*.8)*.69,Math.sin(i*.8)*.56+.05,.03]);star.visible=false;}

  const damp=(a,b,k,dt)=>THREE.MathUtils.damp(a,b,k,dt),clamp=v=>Number.isFinite(v)?THREE.MathUtils.clamp(v,0,1):0;
  const moodPresets={neutral:{lid:.78,brow:0,tilt:0,smile:.25,blush:.38},happy:{lid:.81,brow:.018,tilt:-.01,smile:.85,blush:.55},shy:{lid:.7,brow:.016,tilt:-.06,smile:.48,blush:.95},thinking:{lid:.71,brow:.028,tilt:.065,smile:.12,blush:.32},tired:{lid:.43,brow:-.017,tilt:.035,smile:.06,blush:.29},warm:{lid:.76,brow:.004,tilt:-.025,smile:.66,blush:.52},surprised:{lid:1,brow:.065,tilt:-.018,smile:.05,blush:.48}};
  let mood='neutral',speaking=false,elapsed=0,gestureName='',gestureStart=-100;
  const expr={...moodPresets.neutral},speech={open:0,round:0,smile:0,energy:0,emphasis:0},speechTarget={...speech};
  let nextBlink=2.7,blinkStart=-10,blinkDelay=.018,nextGaze=1.8,gazeX=0,gazeY=0,targetGazeX=0,targetGazeY=0;
  function updateEyeLines(eye,openness,browOffset,browTilt){
    const up=eye.upper.geometry.attributes.position,lo=eye.lower.geometry.attributes.position,br=eye.brow.geometry.attributes.position;
    for(let i=0;i<=32;i++){
      const x=i/32*2-1,root=Math.sqrt(Math.max(0,1-x*x));
      const xx=eye.cx+x*eyeWidth,bot=-.52*root+eye.side*.105*x,top=.69*root+eye.side*.105*x;
      const yy=eye.cy+(bot+(top-bot)*openness)*eyeHeight;
      const thickness=(.006+.007*(.5+.5*x*eye.side))*Math.pow(root,.25);
      up.setXYZ(i*2,xx,yy,faceZ(xx,yy)+.013);up.setXYZ(i*2+1,xx,yy+thickness,faceZ(xx,yy+thickness)+.013);
      const ly=eye.cy+bot*eyeHeight;lo.setXYZ(i*2,xx,ly,faceZ(xx,ly)+.009);lo.setXYZ(i*2+1,xx,ly-.002*root,faceZ(xx,ly)+.009);
      const bx=eye.cx+x*.14,by=.171+browOffset+.029*(1-x*x)+browTilt*x;
      const bw=(.007+.006*(1-x*eye.side)*.5)*root;
      br.setXYZ(i*2,bx,by,faceZ(bx,by)+.015);br.setXYZ(i*2+1,bx,by+bw,faceZ(bx,by+bw)+.015);
    }
    for(const a of [up,lo,br])a.needsUpdate=true;
    for(const m of [eye.upper,eye.lower,eye.brow])m.geometry.computeVertexNormals();
  }
  function updateMouth(){
    const opening=speech.open,round=speech.round,smile=Math.min(1,expr.smile+speech.smile*.35);
    const width=(.071+smile*.025)*(1-round*.36),height=.0025+opening*(.051+round*.027),centerY=mouthY-opening*.013;
    const a=mouthGeo.attributes.position;a.setXYZ(0,0,centerY,faceZ(0,centerY)+.011);
    for(let i=0;i<=segments;i++){
      const theta=i/segments*Math.PI*2,x=Math.cos(theta)*width;
      const y=centerY+Math.sin(theta)*height+smile*.016*Math.pow(x/width,2);
      a.setXYZ(i+1,x,y,faceZ(x,y)+.01);
    }
    a.needsUpdate=true;mouthGeo.computeVertexNormals();mouth.visible=opening>.025;
    for(const [m,sgn] of [[upperLip,1],[lowerLip,-1]]){
      const p=m.geometry.attributes.position;
      for(let i=0;i<=32;i++){
        const u=i/32*2-1,x=u*width,y=centerY+sgn*Math.sqrt(Math.max(0,1-u*u))*height+smile*.016*u*u;
        const thickness=.0025*Math.sqrt(Math.max(0,1-u*u));
        p.setXYZ(i*2,x,y,faceZ(x,y)+.016);p.setXYZ(i*2+1,x,y+sgn*thickness,faceZ(x,y)+.017);
      }
      p.needsUpdate=true;m.geometry.computeVertexNormals();
    }
    lowerLip.visible=opening>.025;
    teeth.visible=opening>.2&&round<.72;teeth.scale.x=width*.69;teeth.position.y=centerY+height*.54;teeth.position.z=faceZ(0,teeth.position.y)+.015;
    tongue.visible=opening>.38;tongue.scale.x=width*.58;tongue.position.y=centerY-height*.58;tongue.position.z=faceZ(0,tongue.position.y)+.017;
    // The lower face follows the jaw by a few millimetres; it never scales the entire head.
    for(let i=0;i<facePos.count;i++){
      const y=faceRest[i*3+1],weight=Math.max(0,Math.min(1,(-y-.2)/.3));
      facePos.setY(i,y-opening*.012*weight);
    }
    facePos.needsUpdate=true;
  }
  return {
    group,
    setMood(value){mood=Object.hasOwn(moodPresets,value)?value:'neutral';},
    setSpeaking(value){speaking=Boolean(value);if(!speaking)for(const key in speechTarget)speechTarget[key]=0;},
    setMouth(value){speechTarget.open=clamp(value);speechTarget.energy=clamp(value);speechTarget.round=0;speechTarget.smile=0;speechTarget.emphasis=0;},
    setSpeechFrame(value={}){for(const key in speechTarget)speechTarget[key]=clamp(value[key]);},
    gesture(value){gestureName=value;gestureStart=elapsed;if(value==='blush')mood='shy';if(value==='celebrate')mood='happy';},
    update(dt,time){
      elapsed=time;const preset=moodPresets[mood];for(const k in expr)expr[k]=damp(expr[k],preset[k],4.5,dt);
      for(const k in speech)speech[k]=damp(speech[k],speaking?speechTarget[k]:0,k==='open'?24:9,dt);
      if(time>nextBlink){blinkStart=time;blinkDelay=.012+Math.random()*.022;nextBlink=time+2.6+Math.random()*3.8;}
      if(time>nextGaze){targetGazeX=(Math.random()-.5)*.18;targetGazeY=(Math.random()-.5)*.08;nextGaze=time+2.1+Math.random()*3.7;}
      gazeX=damp(gazeX,targetGazeX+(mood==='shy'?-.13:mood==='thinking'?.12:0),2.1,dt);gazeY=damp(gazeY,targetGazeY+(mood==='thinking'?.09:0),2.1,dt);
      for(const eye of eyes){
        const bt=(time-blinkStart-(eye.side===1?blinkDelay:0))/.19;
        const blink=bt>0&&bt<1?Math.sin(Math.PI*bt):0;
        const opening=Math.max(.012,expr.lid*(1-blink));eye.uniforms.openness.value=opening;
        eye.uniforms.gaze.value.set(gazeX,-.025+gazeY);
        updateEyeLines(eye,opening,expr.brow+(mood==='thinking'&&eye.side===-1?.025:0),mood==='shy'?-eye.side*.017:mood==='thinking'?eye.side*.012:-eye.side*.006);
      }
      const age=time-gestureStart;
      const nod=gestureName==='nod'&&age<1.1?Math.sin(age*Math.PI)*Math.sin(age*6)*.055:0;
      group.position.x=Math.sin(time*.28)*.022;group.position.y=Math.sin(time*1.3)*.006;
      torsoRoot.rotation.z=damp(torsoRoot.rotation.z,Math.sin(time*.32)*.014+(mood==='shy'?-.017:0),2.3,dt);
      torsoRoot.scale.y=1+Math.sin(time*1.3)*.0016;
      head.rotation.y=damp(head.rotation.y,gazeX*.23+(mood==='shy'?-.06:0),2.4,dt);
      head.rotation.z=damp(head.rotation.z,expr.tilt+Math.sin(time*.41)*.008,2.8,dt);
      head.rotation.x=damp(head.rotation.x,(mood==='tired'?.045:0)+nod-speech.emphasis*.026+speech.energy*.008,5,dt);
      longHair.forEach(({root,phase},i)=>{
        const h=longHair[i],target=-head.rotation.z*.35+Math.sin(time*.78+phase)*.012;
        h.velocity+=(target-h.angle)*17*dt;h.velocity*=Math.exp(-5.4*dt);h.angle+=h.velocity*dt;
        root.rotation.z=h.angle;root.rotation.x=Math.sin(time*.6+phase)*.008;
      });
      tail.rotation.z=damp(tail.rotation.z,Math.sin(time*.82)*.045+(mood==='happy'?.055:0),2,dt);tail.rotation.y=Math.sin(time*.57)*.03;
      blushMat.opacity=expr.blush;
      updateMouth();
      for(const arm of arms){
        let sz=arm.side*.11,sx=-.11,ez=arm.side*.035,ex=-.14,wz=arm.side*.025,wx=.08;
        const wave=gestureName==='wave'&&age<3.2&&arm.side===1;
        if(wave){const envelope=Math.sin(Math.min(1,age/3.2)*Math.PI);sz+=.7*envelope;ez+=1.5*envelope;sx-=.12*envelope;ex=-.16;wz+=Math.sin(age*7.8)*.19*envelope;wx=-.12;}
        if(gestureName==='celebrate'&&age<2.6){const e=Math.sin(age/2.6*Math.PI);sz+=arm.side*.48*e;ez+=arm.side*1.75*e;wz=arm.side*.15;}
        if(mood==='shy'&&arm.side===-1){sz=.15;ez=1.68;sx=-.19;ex=-.12;wz=.2;}
        if(mood==='thinking'&&arm.side===-1){sz=.22;ez=1.76;sx=-.27;ex=-.17;wz=.2;}
        arm.shoulder.rotation.z=damp(arm.shoulder.rotation.z,sz,5,dt);arm.shoulder.rotation.x=damp(arm.shoulder.rotation.x,sx,5,dt);
        arm.elbow.rotation.z=damp(arm.elbow.rotation.z,ez,6,dt);arm.elbow.rotation.x=damp(arm.elbow.rotation.x,ex,6,dt);
        arm.wrist.rotation.z=damp(arm.wrist.rotation.z,wz,8,dt);arm.wrist.rotation.x=damp(arm.wrist.rotation.x,wx,6,dt);
      }
      sparkles.children.forEach((star,i)=>{const active=(gestureName==='blush'||gestureName==='celebrate')&&age<2.4;star.visible=active;star.rotation.y=time+i;star.scale.setScalar(active?Math.sin(age/2.4*Math.PI)*(.8+Math.sin(time*3+i)*.15):0);});
    },
  };
}

import * as THREE from './vendor/three.module.js';

// V30 干饭 bowl (operator reference 2026-11-05, output/ajing-v30/lucky-1105/meal-bowl-reference.png):
// a big round stainless-steel bowl, like a pet bowl, held in both hands. Drawn as flat
// cel-shaded layers in the rig's toon style (ink outline, banded steel, white glints), so no
// painted part atlas changes. Origin: the centre of the rim. World units of the 3.7-tall rig.
// Two layer sets: `inside` (the interior seen from above, the rice, the far rim) and `front`
// (the outer wall, the near lip, glints, flying grains). The chibi retarget orders them
// around the face each frame, so her face can go into the bowl.
export const MEAL_BOWL=Object.freeze({rx:.42,ry:.11,depth:.29,grip:.07});
const INK='#34405a';
const ellipse=(rx,ry,from=0,to=Math.PI*2,steps=36,cx=0,cy=0)=>Array.from({length:steps+1},(_,i)=>{const a=from+(to-from)*i/steps;return [cx+Math.cos(a)*rx,cy+Math.sin(a)*ry];});

export function buildMealBowl(){
  const root=new THREE.Group();root.name='meal-bowl';
  const inside=new THREE.Group();inside.name='meal-bowl-inside';
  const front=new THREE.Group();front.name='meal-bowl-front';
  root.add(inside,front);
  const grains=[];
  function layer(parent,name,points,color,z,opacity=1){
    const path=new THREE.Shape();points.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath();
    const mesh=new THREE.Mesh(new THREE.ShapeGeometry(path),new THREE.MeshBasicMaterial({color,transparent:true,opacity,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));
    mesh.name=name;mesh.position.z=z;parent.add(mesh);return mesh;
  }
  const {rx,ry,depth}=MEAL_BOWL;
  // Outer wall: between the near half of the rim and a deep U, slightly narrower at the foot.
  const wall=(m=0)=>[...ellipse(rx+m,ry+m,Math.PI,Math.PI*2,30).map(([x,y])=>[x,y]),
    ...ellipse(rx*.93+m,depth+m,0,-Math.PI,30).map(([x,y])=>[x,y-.012])];
  // --- inside: far rim, interior, rice ---
  layer(inside,'bowl-rim-ink',ellipse(rx+.026,ry+.026),INK,0);
  layer(inside,'bowl-rim',ellipse(rx+.014,ry+.014),'#e9eef2',.001);
  layer(inside,'bowl-interior',ellipse(rx-.012,ry-.010),'#7f8d9a',.002);
  // Bright reflection on the far inner wall, darker near wall in shadow.
  layer(inside,'bowl-interior-glow',[...ellipse(rx-.03,ry-.025,Math.PI*.08,Math.PI*.92,20),...ellipse(rx*.62,ry*.35,Math.PI*.92,Math.PI*.08,20).map(([x,y])=>[x,y+ry*.25])],'#d5dee6',.003);
  // A heaped bowl of rice with a fried egg and greens: a mound rising over the far rim.
  layer(inside,'bowl-rice-shadow',ellipse(rx*.84,ry*.62,0,Math.PI*2,30,0,-.004),'#dcd4c4',.004);
  layer(inside,'bowl-rice',[...ellipse(rx*.82,ry*.55,Math.PI,Math.PI*2,20),...ellipse(rx*.82,.13,0,Math.PI,24)],'#fffaf0',.005);
  layer(inside,'bowl-rice-shade',[...ellipse(rx*.82,ry*.55,Math.PI*1.5,Math.PI*2,10),...ellipse(rx*.82,.13,0,Math.PI*.35,10),[rx*.25,.05]],'#efe6d4',.006);
  layer(inside,'bowl-egg-white',ellipse(.11,.055,0,Math.PI*2,24,-.07,.075),'#fffefb',.007);
  layer(inside,'bowl-egg-ink',ellipse(.115,.06,0,Math.PI*2,24,-.07,.075),'#e5dccb',.0065);
  layer(inside,'bowl-egg-yolk',ellipse(.045,.032,0,Math.PI*2,18,-.06,.08),'#ffb627',.008);
  layer(inside,'bowl-egg-shine',ellipse(.014,.009,0,Math.PI*2,10,-.075,.09),'#fff1b8',.009);
  for(const [i,[x,y]]of [[.12,.07],[.19,.03],[.07,.015],[-.2,.045],[.15,.09]].entries())layer(inside,`bowl-green-${i}`,ellipse(.024,.013,0,Math.PI*2,10,x,y),i%2?'#5aa65a':'#78c070',.009);
  layer(inside,'bowl-sausage',ellipse(.034,.022,0,Math.PI*2,14,.02,.10),'#e8737a',.009);
  // --- front: outer wall, near lip, glints ---
  layer(front,'bowl-wall-ink',wall(.022),INK,0);
  layer(front,'bowl-wall',wall(),'#b9c4cd',.001);
  // Banded steel: a dark band low on the wall, a light band under the lip.
  layer(front,'bowl-wall-dark',[...ellipse(rx*.93,depth*.98,0,-Math.PI,30).map(([x,y])=>[x,y-.012]),...ellipse(rx*.88,depth*.62,Math.PI,Math.PI*2,30).map(([x,y])=>[x,y-.02])].reverse(),'#7d8a97',.002);
  layer(front,'bowl-wall-light',[...ellipse(rx,ry,Math.PI,Math.PI*2,30),...ellipse(rx*.98,ry+.07,0,-Math.PI,30)],'#e3e9ee',.003);
  layer(front,'bowl-wall-blue',[[-rx*.62,-ry-.09],[-rx*.40,-ry-.08],[-rx*.32,-depth*.82],[-rx*.48,-depth*.76]],'#a9c3da',.004);
  layer(front,'bowl-glint-1',[[-rx*.30,-ry-.035],[-rx*.20,-ry-.04],[-rx*.15,-depth*.86],[-rx*.24,-depth*.84]],'#ffffff',.005);
  layer(front,'bowl-glint-2',[[-rx*.12,-ry-.04],[-rx*.08,-ry-.04],[-rx*.05,-depth*.80],[-rx*.09,-depth*.80]],'#f6fbff',.005);
  layer(front,'bowl-glint-3',[[rx*.55,-ry-.03],[rx*.62,-ry-.02],[rx*.55,-depth*.6],[rx*.50,-depth*.64]],'#f2f7fb',.005);
  layer(front,'bowl-lip-ink',[...ellipse(rx+.026,ry+.026,Math.PI,Math.PI*2,30),...ellipse(rx-.004,ry-.006,0,-Math.PI,30)],INK,.006);
  layer(front,'bowl-lip',[...ellipse(rx+.014,ry+.014,Math.PI,Math.PI*2,30),...ellipse(rx+.002,ry+.0,0,-Math.PI,30)],'#f4f7fa',.007);
  layer(front,'bowl-foot-ink',ellipse(rx*.48,.045,0,Math.PI*2,24,0,-depth-.012),INK,-.001);
  layer(front,'bowl-foot',ellipse(rx*.45,.032,0,Math.PI*2,24,0,-depth-.012),'#97a4b0',-.0005);
  // Grains that fly out while she shovels; the retarget moves and fades them.
  // Each grain has an ink rim so it still reads in front of her pale cheeks.
  for(let i=0;i<7;i++){const grain=layer(front,`bowl-grain-${i}`,ellipse(.044,.028,0,Math.PI*2,12),INK,.01);layer(grain,`bowl-grain-${i}-rice`,ellipse(.035,.02,0,Math.PI*2,12),'#fffdf4',.001);grain.visible=false;grains.push(grain);}
  return {root,inside,front,grains};
}

// Flying grains for burst (0..1): each arcs up and out of the bowl and fades.
export function placeGrains(grains,burst,shake=0){
  grains.forEach((grain,i)=>{
    const on=burst>0&&burst<1;grain.visible=on;if(!on)return;
    const k=(burst+i*.137)%1,side=i%2?1:-1,spread=.12+.05*(i%3);
    grain.position.set(side*(spread+.35*k)+shake*.03,.06+Math.sin(k*Math.PI)*(.26+.04*(i%4))-.1*k*k,.01);
    grain.rotation.z=k*4*side;grain.material.opacity=grain.children[0].material.opacity=1-k*k;
  });
}

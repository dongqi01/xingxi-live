import * as THREE from './vendor/three.module.js';
import {createPortholeSea,PORTHOLE_ART} from './porthole-sea.js';

// Shared artwork coordinates for the control preview, output and legacy poses.
export const STUDIO_VIEW=Object.freeze({width:5,height:80/9,centerY:1.468+(.524-.5)*80/9,tableY:1.468,frontFraction:.529});
// Sing/dance output (V27): the whole chibi from the soles (y≈.10) to the head
// top (y≈3.60) with a little headroom for bounces. The short chibi arms reach
// y≈3.0 at most, so raised hands stay below the head top.
export const PERFORMANCE_VIEW=Object.freeze({bottom:.02,top:3.74});
export function fitStudioCamera(camera,aspect,{rehearsal=false,close=false,performance=false}={}){
  if(performance){
    const {bottom,top}=PERFORMANCE_VIEW,height=top-bottom,center=(top+bottom)/2;
    camera.left=-height*aspect/2;camera.right=height*aspect/2;camera.top=height/2;camera.bottom=-height/2;
    camera.position.set(0,center,8);camera.lookAt(0,center,0);camera.updateProjectionMatrix();return;
  }
  const height=rehearsal?6.1:close?7.5:STUDIO_VIEW.height;
  camera.left=-height*aspect/2;camera.right=height*aspect/2;camera.top=height/2;camera.bottom=-height/2;
  const center=rehearsal?1.9:STUDIO_VIEW.centerY;
  camera.position.set(0,center,8);camera.lookAt(0,center,0);camera.updateProjectionMatrix();
}

export function createStudioRoom(scene,{onReady=()=>{},onError=()=>{}}={}){
  const group=new THREE.Group();group.name='painted-workshop-v08';scene.add(group);
  let disposed=false,texture=null;const resources=[];
  const ready=new THREE.TextureLoader().loadAsync('/art/deepsea-room-v10.png').then(value=>{
    if(disposed){value.dispose();return;}
    texture=value;texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
    const material=new THREE.MeshBasicMaterial({map:texture,toneMapped:false,depthWrite:false});
    resources.push(material);const {width,height,centerY}=STUDIO_VIEW;
    const geometry=new THREE.PlaneGeometry(width,height);resources.push(geometry);
    const background=new THREE.Mesh(geometry,material);background.position.set(0,centerY,-3);background.renderOrder=-100;group.add(background);
    onReady();
  }).catch(error=>{if(!disposed)onError(error);});
  // V35: the moving sea in the porthole (public/porthole-sea.js) replaces seven faint bubbles and three fish at 16%.
  const sea=createPortholeSea({center:[(PORTHOLE_ART.u-.5)*STUDIO_VIEW.width,STUDIO_VIEW.centerY+(.5-PORTHOLE_ART.v)*STUDIO_VIEW.height],radius:PORTHOLE_ART.radius*STUDIO_VIEW.width-.03});
  group.add(sea.group);
  return {group,ready,sea,setRehearsal(value){sea.setVisible(!value);},update(t){sea.update(t);},dispose(){disposed=true;sea.dispose();group.removeFromParent();texture?.dispose();resources.forEach(r=>r.dispose());}};
}

export function mountRoomHud(container){
  const root=document.createElement('div');root.className='room-hud';
  root.innerHTML='<div class="room-programmes" aria-label="今日节目"><div data-room-programme="chat" class="active"><i>✉</i><b>深海信箱</b><small>正在营业</small></div><div data-room-programme="music"><i>♫</i><b>月潮音乐会</b><small>才艺时刻</small></div><div data-room-programme="game"><i>≈</i><b>漂流救援</b><small>一起出发</small></div></div><div class="room-kpi"><small>本月工资</small><strong data-room="completed">0</strong><span>封来信已回应</span><div class="kpi-track"><i></i></div><em data-room="progress">0 / 6000 TK</em></div><div class="room-register"><small>本月入账 · 剧情</small><div><strong data-room="earned">+0</strong><span>TK</span></div><em>余额 <b data-room="balance">800</b></em></div><div class="room-bills"><span>房租 <b data-room="rent">2000</b> TK · <em data-room="rent-status">未到期</em></span><span data-room="power">电 · 正常</span><span data-room="daily">每日开销 100 TK</span></div><div class="room-open"><i></i>信箱营业中</div><div class="room-vitals"><span>体力 <b data-room="energy">100</b></span><span>心情 <b data-room="mood">80</b></span></div><div class="room-usage"><span>本场回复用量</span><strong data-room="tokens">—</strong><small data-room="usage-note">尚无模型回复</small></div><div class="room-reaction" aria-live="polite"></div>';
  // Story beats (operator feedback 2026-11-04). The knock is a short event that
  // replays whenever the knock counter moves, so the OBS page sees it too. While
  // money is owed, a ribbon shows how far viewers are from paying it. The dark
  // layer sits above the 3D canvas but below captions: she keeps working in the
  // dark and the audience can still read her replies.
  const knock=document.createElement('div');knock.className='story-knock';knock.innerHTML='<b>咚咚咚！</b><span>房东：这个月的房租呢？</span>';
  const ribbon=document.createElement('div');ribbon.className='story-ribbon';ribbon.innerHTML='<span data-story="label"></span><i><b data-story="bar"></b></i><em data-story="amount"></em>';
  const blackout=document.createElement('div');blackout.className='story-blackout';blackout.innerHTML='<span>停电了……牛马摸黑也得干活</span>';
  const canvas=container.querySelector('canvas');
  if(canvas&&canvas.parentElement===container)canvas.after(blackout);else container.prepend(blackout);
  container.append(root,knock,ribbon);
  let previousBalance=null,previousKnocks=null,previousRentStatus=null,settledRent=0,settledMode=null,settledUntil=0,settledTimer=null,lastSnap=null,timer,knockTimer;
  function syncRibbon(rentStatus,knocking,dark,rent,electricity,balance){
    const due=rentStatus==='due',need=(due?rent:0)+(dark?electricity:0),saved=Math.min(balance,need);
    const settled=need===0&&settledMode!==null&&Date.now()<settledUntil&&(settledMode==='grace'?rentStatus==='pending':rentStatus==='paid');
    ribbon.classList.toggle('active',need>0||settled);ribbon.classList.toggle('settled',settled);
    if(need>0){
      ribbon.querySelector('[data-story="label"]').textContent=due&&dark?'摸黑打工中 · 凑房租和电费':due?(knocking?'房东在门外 · 凑房租':'房租待交 · 凑房租'):'停电中 · 凑电费';
      ribbon.querySelector('[data-story="bar"]').style.width=Math.min(100,saved/need*100)+'%';
      ribbon.querySelector('[data-story="amount"]').textContent=`${saved.toLocaleString()} / ${need.toLocaleString()} TK`;
    }else if(settled){
      ribbon.querySelector('[data-story="label"]').textContent=settledMode==='grace'?'房东宽限几日 · 先安心营业':'本月房租已结清 · 安心营业';
      ribbon.querySelector('[data-story="bar"]').style.width='100%';
      ribbon.querySelector('[data-story="amount"]').textContent=settledMode==='grace'?'暂缓交租':`−${settledRent.toLocaleString()} TK 已付清`;
    }
  }
  return {render(s={}){lastSnap=s;const n=(key,fallback)=>Math.max(0,Math.round(Number.isFinite(s[key])?s[key]:fallback));const completed=n('completed',0),balance=n('balance',800),earned=n('earned',0),goal=Math.max(1,n('goal',6000));
    for(const [key,value]of Object.entries({completed,earned:'+'+earned.toLocaleString(),balance:balance.toLocaleString(),progress:`${earned.toLocaleString()} / ${goal.toLocaleString()} TK`,energy:n('energy',100),mood:n('mood',80)}))root.querySelector(`[data-room="${key}"]`).textContent=value;
    const tokens=s.tokens||{},reported=(tokens.reportedRequests||0)>0,pending=(tokens.pendingRequests||0)>0,partial=tokens.status==='partial'||(tokens.unreportedRequests||0)>0;
    root.querySelector('[data-room="tokens"]').textContent=reported?`${Math.max(0,Math.round(tokens.total||0)).toLocaleString()} tokens`:pending?'统计中':'—';
    root.querySelector('[data-room="usage-note"]').textContent=partial?'部分请求用量未返回':pending?'含待结算请求':reported?`输入 ${(tokens.input||0).toLocaleString()} · 输出 ${(tokens.output||0).toLocaleString()}`:'尚无模型回复';
    root.querySelector('.kpi-track i').style.width=Math.min(100,earned/goal*100)+'%';
    const hasRentStatus=['pending','due','paid'].includes(s.rentStatus),rentStatus=hasRentStatus?s.rentStatus:'pending',knocking=s.landlord==='knocking',dark=s.power==='off',rent=n('rent',2000),electricity=n('electricity',150);
    root.querySelector('[data-room="rent"]').textContent=rent.toLocaleString();root.querySelector('[data-room="rent-status"]').textContent={pending:'未到期',due:'待交',paid:'已交'}[rentStatus];
    root.querySelector('[data-room="power"]').textContent=dark?`电 · 已停（欠 ${electricity} TK）`:'电 · 正常';
    root.querySelector('[data-room="daily"]').textContent=`每日开销 ${n('dailyCost',100)} TK`;
    // Rent is paid before electricity; when due/pending → paid or due → pending (landlord grace), hold a 7s notice so the ribbon change is legible.
    const rentPaidNow=hasRentStatus&&previousRentStatus!==null&&previousRentStatus!=='paid'&&rentStatus==='paid';
    const rentGracedNow=hasRentStatus&&previousRentStatus==='due'&&rentStatus==='pending';
    if(rentPaidNow||rentGracedNow){settledRent=rent;settledMode=rentPaidNow?'paid':'grace';settledUntil=Date.now()+7000;clearTimeout(settledTimer);settledTimer=setTimeout(()=>{settledUntil=0;settledMode=null;if(lastSnap)syncRibbon(['pending','due','paid'].includes(lastSnap.rentStatus)?lastSnap.rentStatus:'pending',lastSnap.landlord==='knocking',lastSnap.power==='off',Math.max(0,Math.round(Number.isFinite(lastSnap.rent)?lastSnap.rent:2000)),Math.max(0,Math.round(Number.isFinite(lastSnap.electricity)?lastSnap.electricity:150)),Math.max(0,Math.round(Number.isFinite(lastSnap.balance)?lastSnap.balance:800)));},7000);}
    if(hasRentStatus)previousRentStatus=rentStatus;
    syncRibbon(rentStatus,knocking,dark,rent,electricity,balance);
    const knocks=n('knocks',0);
    if(previousKnocks!==null&&knocks!==previousKnocks&&knocks>0&&knocking){knock.classList.remove('active');void knock.offsetWidth;knock.classList.add('active');container.classList.add('story-knocking');clearTimeout(knockTimer);knockTimer=setTimeout(()=>{knock.classList.remove('active');container.classList.remove('story-knocking');},6000);}
    if(!knocking){clearTimeout(knockTimer);knock.classList.remove('active');container.classList.remove('story-knocking');}
    previousKnocks=knocks;
    blackout.classList.toggle('active',dark);container.classList.toggle('story-dark',dark);
    if(previousBalance!==null&&balance!==previousBalance){root.querySelector('.room-register').classList.remove('income');void root.offsetWidth;root.querySelector('.room-register').classList.add('income');}previousBalance=balance;
  },setProgramme(value){const selected=['chat','music','game'].includes(value)?value:'chat';for(const item of root.querySelectorAll('[data-room-programme]')){item.classList.toggle('active',item.dataset.roomProgramme===selected);item.querySelector('small').textContent=item.dataset.roomProgramme===selected?'正在进行':item.dataset.roomProgramme==='chat'?'慢慢聊':item.dataset.roomProgramme==='music'?'才艺时刻':'一起出发';}},reaction(text){const el=root.querySelector('.room-reaction');el.textContent=text;el.classList.toggle('visible',!!text);clearTimeout(timer);timer=setTimeout(()=>el.classList.remove('visible'),4200);},dispose(){clearTimeout(timer);clearTimeout(knockTimer);clearTimeout(settledTimer);root.remove();knock.remove();ribbon.remove();blackout.remove();container.classList.remove('story-knocking','story-dark');}};
}

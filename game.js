(() => {
"use strict";
const $=id=>document.getElementById(id);
const COLORS=["#50e3c2","#ffb454","#7b9cff","#ff6f91","#c18cff"];
const ARENA=2600, ORB_TARGET=260, TICK=50;
const state={net:null,room:"",id:"",role:"",name:"",color:COLORS[0],players:{},snakes:{},orbs:[],started:false,hostId:"",gameOver:false,lang:"en",lastState:0,snapshots:[],renderSnakes:null,renderOrbs:null,lastInput:0,lastInputKey:"",target:0,boost:false,keys:{},camera:{x:0,y:0,z:1},lastFrame:0,hostTimer:0,heartbeat:0,orbSeq:0};
const canvas=$("gameCanvas"),ctx=canvas.getContext("2d"),mini=$("minimap"),mctx=mini.getContext("2d");
const I18N={
 en:{yourName:"Your name",create:"Create Room",join:"Join Room",note:"No bots. Up to 5 human players.",back:"Back",roomCode:"ROOM CODE",players:"Players",start:"Start Game",lobbyHint:"Share the code with friends. The host must stay connected.",score:"SCORE",leaderboard:"LEADERBOARD",gameOver:"Game Over",finalScore:"Final score",respawn:"Respawn",home:"Home"},
 fa:{yourName:"نام شما",create:"ساخت اتاق",join:"ورود به اتاق",note:"بدون ربات؛ حداکثر ۵ بازیکن واقعی.",back:"بازگشت",roomCode:"کد اتاق",players:"بازیکنان",start:"شروع بازی",lobbyHint:"کد را برای دوستان بفرستید. میزبان باید متصل بماند.",score:"امتیاز",leaderboard:"جدول رتبه‌بندی",gameOver:"پایان بازی",finalScore:"امتیاز نهایی",respawn:"شروع دوباره",home:"خانه"}
};
function tr(k){return I18N[state.lang][k]||k}
function toast(s){const t=$("toast");t.textContent=s;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2300)}
function show(id){["home","lobby","game"].forEach(x=>$(x).classList.toggle("hidden",x!==id))}
function setLang(l){state.lang=l;document.body.classList.toggle("rtl",l==="fa");document.documentElement.lang=l==="fa"?"fa":"en";document.querySelectorAll("[data-i18n]").forEach(e=>e.textContent=tr(e.dataset.i18n));$("langEn").classList.toggle("active",l==="en");$("langFa").classList.toggle("active",l==="fa")}
function idgen(){return Math.random().toString(36).slice(2,10)}
function codegen(){return String(1000+Math.floor(Math.random()*9000))}
function randomPos(){const a=Math.random()*Math.PI*2,r=Math.sqrt(Math.random())*ARENA*.72;return{x:Math.cos(a)*r,y:Math.sin(a)*r}}
function makeSnake(p,x,y,angle=0){const pts=[];for(let i=0;i<34;i++)pts.push([x-Math.cos(angle)*i*7,y-Math.sin(angle)*i*7]);return{id:p.id,name:p.name,color:p.color,angle,pts,len:34,score:0,alive:true,boost:false,inputAngle:angle,lastSeen:Date.now()}}
function makeOrb(x,y,v=1,c=null){return[x,y,v,c||COLORS[Math.floor(Math.random()*COLORS.length)]]}
function randomOrbs(n){for(let i=0;i<n;i++){const p=randomPos();state.orbs.push(makeOrb(p.x,p.y,1+Math.random()*1.5))}}
function topics(){return `${window.SNAKE4_ROOT}/${state.room}`}
function sendInput(kind=1){
 if(!state.net?.connected||state.role==="host")return;
 const a=state.target;
 const key=`${a.toFixed(2)}:${state.boost?1:0}:${kind}`;
 const now=performance.now();
 if(key===state.lastInputKey&&now-state.lastInput<420)return;
 if(now-state.lastInput<35&&key===state.lastInputKey)return;
 state.lastInputKey=key;state.lastInput=now;
 state.net.publish(`in/${state.id}`,[kind,state.id,a,state.boost?1:0,state.name,state.color]);
}
function setupNetListeners(){
 state.net.addEventListener("message",e=>{
  const {topic,payload,retained}=e.detail;let data;try{data=JSON.parse(payload)}catch{return}
  if(topic.endsWith("/presence")){
   if(Array.isArray(data)&&data[0]==="room")state.roomFound=true;
   if(state.role==="host"&&Array.isArray(data)&&data[0]==="left"&&data[1]!==state.id){removePlayer(data[1]);}
   if(state.role==="guest"&&Array.isArray(data)&&data[0]==="left"&&data[1]===state.hostId){hostLeft();}
   return;
  }
  if(state.role==="guest"&&topic.endsWith(`/in/${state.id}`)&&Array.isArray(data)&&data[0]===9){state.joinRejected=data[1]||"full";return;}
  if(state.role==="host"&&topic.includes("/in/")){
   if(!Array.isArray(data))return;
   const [kind,pid,angle,boost,name,color]=data;
   if(kind===3){if(state.snakes[pid]&&!state.snakes[pid].alive){const p=findSafeSpawn();state.snakes[pid]=makeSnake(state.players[pid],p.x,p.y,Math.random()*Math.PI*2);state.players[pid].alive=true;broadcastState()}
   }else if(kind===0){ // join/hello
    if(!state.players[pid]){
     if(Object.keys(state.players).length>=5){state.net.publish(`in/${pid}`,[9,"full"]);return}
     state.players[pid]={id:pid,name:String(name||"Player").slice(0,14),color:color||COLORS[1],host:false,alive:true};
     const p=randomPos();state.snakes[pid]=makeSnake(state.players[pid],p.x,p.y);
    }
    broadcastState();
   }else if(state.players[pid]&&state.snakes[pid]){
    const sn=state.snakes[pid];sn.inputAngle=Number(angle)||0;sn.boost=!!boost;sn.lastSeen=Date.now();
   }
   return;
  }
  if(state.role==="guest"&&topic.endsWith("/state"))receiveState(data);
 });
 state.net.addEventListener("status",e=>{const t=e.detail.text;$("lobbyStatus").textContent=t;$("gameConnection").textContent=e.detail.connected?"● Connected":"● Reconnecting";});
}
async function connectRoom(code,role){
 const net=new SnakeNet();state.net=net;state.room=code;state.role=role;state.roomFound=false;state.joinRejected="";state.id=idgen();state.name=($("nameInput").value.trim()||"Player").slice(0,14);state.color=COLORS[Math.floor(Math.random()*COLORS.length)];setupNetListeners();
 await net.connect(code,role,state.id,s=>$("homeStatus").textContent="● "+s);
 if(role==="host"){
  await net.subscribe("presence");
  await new Promise(r=>setTimeout(r,350));
  if(state.roomFound){await net.close();throw new Error("Room code already in use");}
  await net.subscribe("in/+ ".trim());
  // Retained room descriptor lets joiners distinguish missing rooms from active rooms.
  net.publish("presence",["room",state.id,state.name,0,Date.now()],true);
  state.hostId=state.id;state.players[state.id]={id:state.id,name:state.name,color:state.color,host:true,alive:true};
  const p=randomPos();state.snakes[state.id]=makeSnake(state.players[state.id],p.x,p.y);
  randomOrbs(ORB_TARGET);broadcastState();
 }else{
  await net.subscribe("state");await net.subscribe("presence");await net.subscribe(`in/${state.id}`);
  await new Promise(r=>setTimeout(r,500));
  // Retained room presence is checked by broker delivery.
  if(!state.roomFound){await net.close();throw new Error("Room does not exist");}
  net.publish(`in/${state.id}`,[0,state.id,0,0,state.name,state.color]);
  await new Promise(r=>setTimeout(r,700));
  if(state.joinRejected==="full"){await net.close();throw new Error("Room is full");}
  if(state.joinRejected==="full"){await net.close();throw new Error("Room is full");}
  if(!state.players[state.id]){ // host state may be delayed; request once more
   net.publish(`in/${state.id}`,[0,state.id,0,0,state.name,state.color]);await new Promise(r=>setTimeout(r,900));
  }
  if(state.joinRejected==="full"){await net.close();throw new Error("Room is full");}
  if(!state.players[state.id]){await net.close();throw new Error("Could not join room");}
 }
 show("lobby");renderLobby();
 state.heartbeat=setInterval(()=>{
  if(!state.net?.connected)return;
  if(state.role==="host")state.net.publish("presence",["room",state.id,state.name,state.started?1:0,Date.now()],true);
  else sendInput(2);
 },1500);
}
state.roomFound=false;
function receiveState(d){
 if(!Array.isArray(d)||d[0]!==1)return;
 state.roomFound=true;
 const [,started,players,snakes,orbs,hostId]=d;
 state.started=!!started;state.hostId=hostId;
 state.players={};for(const p of players||[])state.players[p[0]]={id:p[0],name:p[1],color:p[2],host:!!p[3],alive:!!p[4]};
 state.snakes={};for(const s of snakes||[]){
  const [id,name,color,angle,score,len,alive,boost,pts]=s;
  state.snakes[id]={id,name,color,angle,score,len,alive,boost,pts:pts.map(p=>[p[0],p[1]])};
 }
 state.orbs=orbs||[];
 if(state.role==="guest"){
  state.snapshots.push({at:performance.now(),snakes:JSON.parse(JSON.stringify(state.snakes)),orbs:state.orbs.map(o=>o.slice())});
  if(state.snapshots.length>8)state.snapshots.shift();
 }
 if(state.started){if($("game").classList.contains("hidden")){show("game");resize();requestAnimationFrame(loop)}}
 renderLobby();
 const me=state.snakes[state.id];if(me&&!me.alive&&!state.gameOver)showGameOver(me.score||0);
 if(me?.alive&&state.gameOver){state.gameOver=false;$("gameOver").classList.add("hidden")}
}
function interpolateGuest(){
 const q=state.snapshots;
 if(!q.length)return {snakes:state.snakes,orbs:state.orbs};
 // Render slightly behind real time so two host snapshots are usually available.
 const renderAt=performance.now()-125;
 let a=q[0],b=q[q.length-1];
 for(let i=0;i<q.length-1;i++){
  if(q[i].at<=renderAt&&q[i+1].at>=renderAt){a=q[i];b=q[i+1];break}
 }
 if(a===b||b.at<=a.at)return {snakes:a.snakes,orbs:a.orbs};
 const t=Math.max(0,Math.min(1,(renderAt-a.at)/(b.at-a.at))),snakes={};
 for(const [id,sa] of Object.entries(a.snakes)){
  const sb=b.snakes[id];
  if(!sb){snakes[id]=sa;continue}
  const pts=sa.pts.map((p,i)=>{const q=sb.pts[i]||p;return [p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]});
  snakes[id]={...sa,angle:sa.angle+angleDiff(sa.angle,sb.angle)*t,score:sa.score+(sb.score-sa.score)*t,len:sa.len+(sb.len-sa.len)*t,pts};
 }
 return {snakes,orbs:t<.5?a.orbs:b.orbs};
}
function compactState(){
 const players=Object.values(state.players).map(p=>[p.id,p.name,p.color,p.host?1:0,p.alive?1:0]);
 const snakes=Object.values(state.snakes).map(s=>[s.id,s.name,s.color,round(s.angle,2),Math.round(s.score),Math.round(s.len),s.alive?1:0,s.boost?1:0,s.pts.filter((_,i)=>i%2===0).map(p=>[Math.round(p[0]),Math.round(p[1])])]);
 return [1,state.started?1:0,players,snakes,state.orbs.map(o=>[Math.round(o[0]),Math.round(o[1]),Math.round(o[2]*10)/10,o[3]]),state.hostId];
}
function broadcastState(){if(state.role==="host")state.net.publish("state",compactState(),true)}
function renderLobby(){
 $("roomCode").textContent=state.room;
 const list=$("playerList");list.innerHTML="";
 Object.values(state.players).forEach(p=>{const row=document.createElement("div");row.className="player";row.innerHTML=`<i class="dot" style="background:${p.color};color:${p.color}"></i><span></span><small class="host-tag">${p.host?"HOST":""}</small>`;row.querySelector("span").textContent=p.name;list.append(row)});
 $("startBtn").classList.toggle("hidden",state.role!=="host"||state.started);
 if(state.started&&state.role==="host"){show("game");resize();requestAnimationFrame(loop)}
}
function removePlayer(id){
 if(!state.players[id])return;
 const sn=state.snakes[id];if(sn?.alive)dropSnake(sn);
 delete state.players[id];delete state.snakes[id];broadcastState();renderLobby();
}
function hostLeft(){clearInterval(state.heartbeat);state.net?.close();toast("Host left the game");resetHome("Host left the game")}
function resetHome(msg=""){clearInterval(state.heartbeat);clearInterval(state.hostTimer);state.net?.close();state.net=null;state.players={};state.snakes={};state.orbs=[];state.started=false;state.gameOver=false;state.roomFound=false;show("home");if(msg)toast(msg)}
function round(n,d=0){const m=10**d;return Math.round(n*m)/m}
function startGame(){
 state.started=true;Object.values(state.snakes).forEach(s=>{if(s.alive)s.lastSeen=Date.now()});
 $("startBtn").classList.add("hidden");broadcastState();show("game");resize();state.lastFrame=0;requestAnimationFrame(loop);
 state.hostTimer=setInterval(hostStep, TICK);state.lastBroadcast=0;
}
function hostStep(){
 if(!state.started||state.role!=="host")return;
 const now=Date.now();
 for(const [id,s] of Object.entries(state.snakes)){
  if(!s.alive)continue;
  if(id!==state.id&&now-s.lastSeen>5200){removePlayer(id);continue}
  const diff=angleDiff(s.angle,s.inputAngle);s.angle+=Math.max(-.075,Math.min(.075,diff));
  const boosting=s.boost&&s.len>17;s.boost=boosting;
  const speed=boosting?4.9:2.75;
  const nx=s.pts[0][0]+Math.cos(s.angle)*speed,ny=s.pts[0][1]+Math.sin(s.angle)*speed;
  s.pts.unshift([nx,ny]);
  const spacing=7.2;const wanted=Math.max(18,Math.floor(s.len));
  while(s.pts.length>wanted)s.pts.pop();
  if(boosting&&Math.random()<.28){s.len=Math.max(17,s.len-.08);const tail=s.pts[s.pts.length-1];state.orbs.push(makeOrb(tail[0],tail[1],.7,s.color))}
  if(Math.hypot(nx,ny)>ARENA-14){killSnake(s);continue}
 }
 // Body collision; head-to-head: both snakes die if heads come within 24 units.
 const alive=Object.values(state.snakes).filter(s=>s.alive);
 for(let i=0;i<alive.length;i++)for(let j=i+1;j<alive.length;j++){
  const a=alive[i],b=alive[j];if(!a.alive||!b.alive)continue;
  if(dist(a.pts[0],b.pts[0])<24){killSnake(a);killSnake(b);continue}
  checkBodyHit(a,b);checkBodyHit(b,a);
 }
 for(const s of alive){if(!s.alive)continue;const h=s.pts[0];
  for(let i=state.orbs.length-1;i>=0;i--){const o=state.orbs[i];if(dist(h,o)<11+o[2]+5){s.score+=Math.max(1,Math.round(o[2]*2));s.len=Math.min(260,s.len+o[2]*.42);state.orbs.splice(i,1)}}
 }
 while(state.orbs.length<ORB_TARGET){const p=randomPos();state.orbs.push(makeOrb(p.x,p.y,1+Math.random()*1.5))}
 // prevent own-body collision: deliberately not checked.
 if(now-state.lastBroadcast>=50){broadcastState();state.lastBroadcast=now}
}
function checkBodyHit(head,other){
 const h=head.pts[0];for(let i=7;i<other.pts.length;i+=2){if(dist(h,other.pts[i])<13){killSnake(head);return}}
}
/* body collision radius is fixed in checkBodyHit */
function killSnake(s){if(!s.alive)return;s.alive=false;dropSnake(s);const p=state.players[s.id];if(p)p.alive=false}
function dropSnake(s){
 for(let i=0;i<s.pts.length;i+=3){const p=s.pts[i];state.orbs.push(makeOrb(p[0],p[1],2.1,s.color))}
}
function dist(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1])}
function angleDiff(a,b){return Math.atan2(Math.sin(b-a),Math.cos(b-a))}
function showGameOver(score){state.gameOver=true;$("finalScore").textContent=Math.round(score);$("gameOver").classList.remove("hidden")}
function respawn(){
 if(state.role!=="host"){state.net.publish(`in/${state.id}`,[3,state.id]);toast("Respawn request sent");return}
 const p=findSafeSpawn();const pl=state.players[state.id];state.snakes[state.id]=makeSnake(pl,p.x,p.y,Math.random()*Math.PI*2);pl.alive=true;state.gameOver=false;$("gameOver").classList.add("hidden");broadcastState()
}
function findSafeSpawn(){for(let n=0;n<80;n++){const p=randomPos();let ok=true;for(const s of Object.values(state.snakes))if(s.alive&&dist([p.x,p.y],s.pts[0])<260)ok=false;if(ok)return p}return{x:0,y:0}}
function guestRespawn(){
 if(state.role==="host"){respawn();return}
 state.net.publish(`in/${state.id}`,[3,state.id]);
}
function updateLeaderboard(){
 const items=Object.values(state.snakes).filter(s=>s.alive).sort((a,b)=>b.score-a.score).slice(0,5);
 $("leaderboard").innerHTML="";items.forEach(s=>{const li=document.createElement("li");li.textContent=`${s.name}  ${Math.round(s.score)}`;li.style.color=s.color;$("leaderboard").append(li)});
 const me=state.snakes[state.id];if(me){$("scoreValue").textContent=Math.round(me.score);$("lengthValue").textContent=`Length ${Math.round(me.len)}`}
}
function resize(){const dpr=Math.min(2,devicePixelRatio||1);canvas.width=Math.floor(innerWidth*dpr);canvas.height=Math.floor(innerHeight*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)}
function loop(t){
 if($("game").classList.contains("hidden"))return;
 const dt=Math.min(.04,(t-state.lastFrame)/1000||.016);state.lastFrame=t;
 if(state.role==="host"&&state.started){const s=state.snakes[state.id];if(s?.alive){s.inputAngle=state.target;s.boost=state.boost}}
 else if(state.role==="guest")sendInput();
 render(dt);requestAnimationFrame(loop);
}
function render(){
 const w=innerWidth,h=innerHeight;
 const view=state.role==="guest"?interpolateGuest():{snakes:state.snakes,orbs:state.orbs};
 state.renderSnakes=view.snakes;state.renderOrbs=view.orbs;
 const me=view.snakes[state.id];
 if(me?.pts?.length){const head=me.pts[0];state.camera.x+=(head[0]-state.camera.x)*.12;state.camera.y+=(head[1]-state.camera.y)*.12;const desired=Math.max(.42,Math.min(1.02,1.02-Math.max(0,(me.len||34)-34)*.0022));state.camera.z+=(desired-state.camera.z)*.04}
 const z=state.camera.z||.75;ctx.clearRect(0,0,w,h);ctx.fillStyle="#091522";ctx.fillRect(0,0,w,h);
 ctx.save();ctx.translate(w/2,h/2);ctx.scale(z,z);ctx.translate(-state.camera.x,-state.camera.y);
 // subtle grid
 ctx.strokeStyle="#29415855";ctx.lineWidth=1/z;const step=100,x0=Math.floor((state.camera.x-w/z/2)/step)*step,y0=Math.floor((state.camera.y-h/z/2)/step)*step;
 for(let x=x0;x<state.camera.x+w/z/2+step;x+=step){ctx.beginPath();ctx.moveTo(x,state.camera.y-h/z/2);ctx.lineTo(x,state.camera.y+h/z/2);ctx.stroke()}
 for(let y=y0;y<state.camera.y+h/z/2+step;y+=step){ctx.beginPath();ctx.moveTo(state.camera.x-w/z/2,y);ctx.lineTo(state.camera.x+w/z/2,y);ctx.stroke()}
 ctx.beginPath();ctx.arc(0,0,ARENA,0,Math.PI*2);ctx.strokeStyle="#6d91ae";ctx.lineWidth=14;ctx.stroke();ctx.beginPath();ctx.arc(0,0,ARENA-10,0,Math.PI*2);ctx.strokeStyle="#233e56";ctx.lineWidth=3;ctx.stroke();
 for(const o of (state.renderOrbs||state.orbs)){if(Math.abs(o[0]-state.camera.x)>w/(2*z)+20||Math.abs(o[1]-state.camera.y)>h/(2*z)+20)continue;ctx.beginPath();ctx.arc(o[0],o[1],o[2]+2,0,Math.PI*2);ctx.fillStyle=o[3]+"22";ctx.fill();ctx.beginPath();ctx.arc(o[0],o[1],o[2],0,Math.PI*2);ctx.fillStyle=o[3];ctx.shadowColor=o[3];ctx.shadowBlur=12;ctx.fill();ctx.shadowBlur=0}
 Object.values(state.snakes).forEach(s=>{if(!s.alive||!s.pts?.length)return;const hp=s.pts[0],margin=1900;if(Math.abs(hp[0]-state.camera.x)<w/(2*z)+margin&&Math.abs(hp[1]-state.camera.y)<h/(2*z)+margin)drawSnake(s)});
 ctx.restore();drawMini();updateLeaderboard();$("boostFx").classList.toggle("on",!!me?.boost);
}
function drawSnake(s){
 const pts=s.pts;ctx.lineCap="round";ctx.lineJoin="round";
 for(let i=pts.length-1;i>=0;i--){const p=pts[i],r=Math.max(4,11-i*.008);ctx.beginPath();ctx.arc(p[0],p[1],r,0,Math.PI*2);ctx.fillStyle=s.color;ctx.fill()}
 const h=pts[0],a=s.angle||0;ctx.save();ctx.translate(h[0],h[1]);ctx.rotate(a);ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(3,-5,3.5,0,Math.PI*2);ctx.arc(3,5,3.5,0,Math.PI*2);ctx.fill();ctx.fillStyle="#102033";ctx.beginPath();ctx.arc(4,-5,1.6,0,Math.PI*2);ctx.arc(4,5,1.6,0,Math.PI*2);ctx.fill();ctx.restore();
 ctx.font="12px Inter";ctx.textAlign="center";ctx.fillStyle="#dbe8f5";ctx.fillText(s.name,h[0],h[1]-20);
}
function drawMini(snakes=state.snakes){
 const w=mini.width,h=mini.height;mctx.clearRect(0,0,w,h);mctx.fillStyle="#0b1b2b";mctx.fillRect(0,0,w,h);mctx.strokeStyle="#9cb7ce";mctx.lineWidth=3;mctx.beginPath();mctx.arc(w/2,h/2,w*.46,0,Math.PI*2);mctx.stroke();
 Object.values(snakes).forEach(s=>{if(!s.alive)return;const p=s.pts[0],x=w/2+p[0]/ARENA*w*.46,y=h/2+p[1]/ARENA*h*.46;mctx.fillStyle=s.color;mctx.beginPath();mctx.arc(x,y,3,0,Math.PI*2);mctx.fill()});
}
function pointerAngle(x,y){const me=state.snakes[state.id];if(!me?.pts?.length)return state.target;const rect=canvas.getBoundingClientRect();const dx=(x-rect.width/2),dy=(y-rect.height/2);return Math.atan2(dy,dx)}
canvas.addEventListener("pointermove",e=>{if(e.pointerType==="mouse"){state.target=pointerAngle(e.clientX,e.clientY)}});
canvas.addEventListener("pointerdown",e=>{if(e.pointerType==="mouse"){state.target=pointerAngle(e.clientX,e.clientY);state.boost=true}});
window.addEventListener("pointerup",e=>{if(e.pointerType==="mouse")state.boost=false});
window.addEventListener("keydown",e=>{if(e.code==="Space"){e.preventDefault();state.boost=true}if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","KeyA","KeyD","KeyW","KeyS"].includes(e.code))state.keys[e.code]=true});
window.addEventListener("keyup",e=>{if(e.code==="Space")state.boost=false;state.keys[e.code]=false});
function keySteer(){if(state.keys.ArrowLeft||state.keys.KeyA)state.target-=.07;if(state.keys.ArrowRight||state.keys.KeyD)state.target+=.07}
setInterval(keySteer,30);
let touchActive=false;
$("touchPad").addEventListener("pointerdown",e=>{touchActive=true;$("touchPad").setPointerCapture(e.pointerId);moveStick(e)});
$("touchPad").addEventListener("pointermove",e=>{if(touchActive)moveStick(e)});
$("touchPad").addEventListener("pointerup",()=>{touchActive=false;$("stick").style.transform="translate(0,0)"});
function moveStick(e){const r=$("touchPad").getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let dx=e.clientX-cx,dy=e.clientY-cy;const l=Math.hypot(dx,dy),max=39;if(l>max){dx=dx/l*max;dy=dy/l*max}$("stick").style.transform=`translate(${dx}px,${dy}px)`;if(l>4)state.target=Math.atan2(dy,dx)}
$("boostBtn").addEventListener("pointerdown",e=>{e.preventDefault();state.boost=true});["pointerup","pointercancel","pointerleave"].forEach(ev=>$("boostBtn").addEventListener(ev,()=>state.boost=false));
$("createBtn").onclick=async()=>{try{let last;for(let i=0;i<5;i++){const code=codegen();try{await connectRoom(code,"host");last=null;break}catch(e){last=e;if(!String(e.message).includes("already in use"))throw e;}}if(last)throw last;$("lobbyMessage").textContent="You are the host.";}catch(e){toast("Connection failed: "+e.message);resetHome()}};
$("joinBtn").onclick=async()=>{const c=$("codeInput").value.trim();if(!/^\d{4}$/.test(c)){toast("Enter a valid 4-digit code");return}state.roomFound=false;try{await connectRoom(c,"guest")}catch(e){toast(e.message.includes("exist")?"Room does not exist":e.message.includes("full")?"Room is full":"Connection failed: "+e.message);resetHome()}};
$("startBtn").onclick=startGame;
$("copyCode").onclick=()=>navigator.clipboard?.writeText(state.room).then(()=>toast("Room code copied")).catch(()=>toast("Copy unavailable"));
$("leaveLobby").onclick=()=>resetHome();
$("gameLeave").onclick=()=>resetHome();
$("respawnBtn").onclick=guestRespawn;
$("backHome").onclick=()=>resetHome();
$("langEn").onclick=()=>setLang("en");$("langFa").onclick=()=>setLang("fa");
window.addEventListener("resize",resize);
setLang("en");
})();
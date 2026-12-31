export const SEATS=['s0','s1','s2','s3'], SIDES=['blue','red'], DURATIONS=[5,10,15];
export const W=1000,H=600,DISC_R=25,BALL_R=12,GOAL_HALF=104,STEP=1/120,TURN_MS=18000;
export const other=t=>t==='blue'?'red':'blue';
export const occupied=l=>SEATS.filter(s=>l?.seats?.[s]?.uid);
export const mySeat=(l,uid)=>occupied(l).find(s=>l.seats[s].uid===uid)||null;
export const teamSeats=(l,t)=>occupied(l).filter(s=>l.seats[s].team===t);
export const teamName=t=>t==='blue'?'MAVİ':'KIRMIZI';
export const validCode=c=>typeof c==='string'&&/^[A-HJ-NP-Z2-9]{8}$/.test(c);
export function makeCode(){const bytes=new Uint8Array(8);crypto.getRandomValues(bytes);return [...bytes].map(x=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x%32]).join('')}
const err=s=>{throw new Error(s)};
export const seatData=(uid,name)=>({uid,name:String(name).trim().slice(0,22),team:'none',ready:false});
export function lobbyData(uid,name,minutes,now=Date.now()){
 if(!DURATIONS.includes(minutes)||!String(name).trim())err('Geçersiz masa bilgisi.');
 return {owner:uid,createdAt:now,duration:minutes,phase:'lobby',seats:{s0:seatData(uid,name)}}
}
export function canStart(l){
 const seats=occupied(l);return !!l&&l.phase==='lobby'&&seats.length>=2&&seats.length<=4&&SIDES.every(t=>teamSeats(l,t).length>=1&&teamSeats(l,t).length<=2)&&seats.every(s=>SIDES.includes(l.seats[s].team)&&(s==='s0'||l.seats[s].ready===true))
}
export function joinSeat(l,uid){if(!l)err('Oda bulunamadı.');const existing=mySeat(l,uid);if(existing)return existing;if(l.phase!=='lobby')err('Maç başlamış.');const s=SEATS.find(s=>!l.seats?.[s]);if(!s)err('Oda dolu (4/4).');return s}
export function changeSeat(l,uid,team,ready){
 const s=mySeat(l,uid);if(!s||l.phase!=='lobby')err('Takım seçimi kapalı.');
 const p=l.seats[s];if(!['none',...SIDES].includes(team))err('Takım seç.');
 if(team!==p.team&&team!=='none'&&teamSeats(l,team).length>=2)err('Bu takım dolu.');
 if(ready&&(!SIDES.includes(team)||team!==p.team))err('Önce takımını seç.');
 return {...p,team,ready:s==='s0'?false:!!ready}
}
export const initialBoard=()=>[
 ['b0',120,300],['b1',300,150],['b2',300,450],['b3',405,235],['b4',405,365],
 ['r0',880,300],['r1',700,150],['r2',700,450],['r3',595,235],['r4',595,365],['ball',500,300]
].map(([id,x,y])=>({id,x,y}));
const round=x=>Math.round(x*1000)/1000;
const cleanBoard=a=>a.map(({id,x,y})=>({id,x:round(x),y:round(y)}));
export const discTeam=id=>id?.[0]==='b'&&id!=='ball'?'blue':id?.[0]==='r'?'red':null;
export function normalizeShot(shot,team){
 if(!shot||discTeam(shot.disc)!==team||!/^([br][0-4])$/.test(shot.disc))err('Kendi takımının taşını seç.');
 const {dx,dy,power}=shot,mag=Math.hypot(dx,dy);
 if(!Number.isFinite(dx)||!Number.isFinite(dy)||!Number.isFinite(power)||mag<0.01||power<.08||power>1.001)err('Geçersiz şut.');
 return {disc:shot.disc,dx:round(dx/mag),dy:round(dy/mag),power:round(Math.min(1,power))}
}
// Local, fixed-step physics. The network carries a single shot plus final positions.
export function simulateShot(board,shot,{capture=false}={}){
 const a=board.map(o=>({...o,vx:0,vy:0,r:o.id==='ball'?BALL_R:DISC_R,m:o.id==='ball'?.42:1}));
 const d=a.find(o=>o.id===shot.disc);if(!d)err('Taş bulunamadı.');
 const n=Math.hypot(shot.dx,shot.dy);d.vx=shot.dx/n*1140*shot.power;d.vy=shot.dy/n*1140*shot.power;
 const frames=capture?[cleanBoard(a)]:null;let goal=null,quiet=0,steps=0;
 for(let k=0;k<420;k++){
  steps=k+1;
  for(const o of a){
   const friction=o.id==='ball'?.987:.984;o.vx*=friction;o.vy*=friction;
   o.x+=o.vx*STEP;o.y+=o.vy*STEP;
   if(o.y<o.r){o.y=o.r;o.vy=Math.abs(o.vy)*.74}if(o.y>H-o.r){o.y=H-o.r;o.vy=-Math.abs(o.vy)*.74}
   const gate=o.id==='ball'&&Math.abs(o.y-H/2)<GOAL_HALF-o.r;
   if(!gate){
    if(o.x<o.r){o.x=o.r;o.vx=Math.abs(o.vx)*.74}if(o.x>W-o.r){o.x=W-o.r;o.vx=-Math.abs(o.vx)*.74}
   }else if(o.x<=-o.r){goal='red'}else if(o.x>=W+o.r){goal='blue'}
  }
  if(goal){if(capture)frames.push(cleanBoard(a));break}
  // Two deterministic collision passes suppress overlap near clusters.
  for(let pass=0;pass<2;pass++)for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){
   const u=a[i],v=a[j];let dx=v.x-u.x,dy=v.y-u.y,dist=Math.hypot(dx,dy),need=u.r+v.r;
   if(dist>=need)continue;if(dist<.0001){dx=1;dy=0;dist=1}
   const nx=dx/dist,ny=dy/dist,iu=1/u.m,iv=1/v.m,over=need-dist;
   u.x-=nx*over*iu/(iu+iv);u.y-=ny*over*iu/(iu+iv);v.x+=nx*over*iv/(iu+iv);v.y+=ny*over*iv/(iu+iv);
   const speed=(v.vx-u.vx)*nx+(v.vy-u.vy)*ny;if(speed>=0)continue;
   const impulse=-(1+.86)*speed/(iu+iv);u.vx-=impulse*iu*nx;u.vy-=impulse*iu*ny;v.vx+=impulse*iv*nx;v.vy+=impulse*iv*ny;
  }
  // Clamp non-ball bodies after collision correction.
  for(const o of a){o.y=Math.max(o.r,Math.min(H-o.r,o.y));if(o.id!=='ball'||Math.abs(o.y-H/2)>=GOAL_HALF-o.r)o.x=Math.max(o.r,Math.min(W-o.r,o.x))}
  if(capture&&k%2===1)frames.push(cleanBoard(a));
  if(a.every(o=>Math.hypot(o.vx,o.vy)<8)){quiet++;if(quiet>12)break}else quiet=0;
 }
 const duration=Math.max(400,Math.ceil(steps*STEP*1000));const end=cleanBoard(a);
 if(capture)frames.push(end);
 return {board:goal?initialBoard():end,goal,duration,frames}
}
export function newMatch(lobby,now=Date.now()){
 if(!canStart(lobby))err('İki taraf da dolu ve tüm misafirler hazır olmalı.');
 const start=now+800,players=Object.fromEntries(occupied(lobby).map(s=>[s,{...lobby.seats[s]}]));
 const blue=teamSeats(lobby,'blue'),red=teamSeats(lobby,'red');
 return {seq:0,startedAt:start,endAt:start+lobby.duration*60000,turnAt:start,deadline:start+TURN_MS,turnTeam:'blue',turnSeat:blue[0],rotation:{blue:0,red:0},teams:{blue,red},players,score:{blue:0,red:0},board:initialBoard(),status:'playing',lastShot:null,lastEvent:'Başlama vuruşu: Mavi'}
}
const clone=o=>JSON.parse(JSON.stringify(o));
function nextTurn(g,now){
 const played=g.turnTeam;g.rotation[played]=(g.rotation[played]+1)%g.teams[played].length;
 const team=other(played);g.turnTeam=team;g.turnSeat=g.teams[team][g.rotation[team]];g.turnAt=now;g.deadline=Math.min(g.endAt,now+TURN_MS)
}
export function finishMatch(state,now){
 if(state.status!=='playing'||now<state.endAt||now<state.turnAt)return state;
 const g=clone(state);g.seq++;g.status='finished';g.winner=g.score.blue===g.score.red?'draw':g.score.blue>g.score.red?'blue':'red';g.lastEvent=g.winner==='draw'?'Maç berabere bitti':teamName(g.winner)+' kazandı!';return g
}
export function expireTurn(state,now){
 const ended=finishMatch(state,now);if(ended!==state)return ended;
 if(state.status!=='playing'||now<state.deadline||now<state.turnAt||now>=state.endAt)return state;
 const g=clone(state);g.seq++;g.lastShot=null;g.lastEvent=g.players[g.turnSeat].name+' · süre doldu';nextTurn(g,now);return g
}
export function applyShot(state,uid,command,now=Date.now()){
 if(!state||state.status!=='playing'||state.seq!==command.seq)err('Sıra değişti.');
 if(state.players[state.turnSeat]?.uid!==uid)err('Sıra sende değil.');
 if(now<state.turnAt||now>=state.deadline||now>=state.endAt)err('Hamle süresi dışında.');
 const shot=normalizeShot(command.shot,state.turnTeam),result=simulateShot(state.board,shot);
 const g=clone(state);g.seq++;g.board=result.board;if(result.goal)g.score[result.goal]++;
 g.lastShot={from:state.seq,shot,at:now+120,duration:result.duration,goal:result.goal||''};
 g.lastEvent=result.goal?'GOL! '+teamName(result.goal):state.players[state.turnSeat].name+' şut çekti';
 nextTurn(g,now+result.duration+350);return g
}
export function botShot(state){
 const ball=state.board.find(o=>o.id==='ball'),side=state.turnTeam;
 const ds=state.board.filter(o=>discTeam(o.id)===side).sort((a,b)=>Math.hypot(a.x-ball.x,a.y-ball.y)-Math.hypot(b.x-ball.x,b.y-ball.y));
 const d=ds[0],dx=ball.x-d.x,dy=ball.y-d.y;return {disc:d.id,dx,dy,power:Math.min(1,.55+Math.hypot(dx,dy)/630)}
}
export const idleLimit=lobby=>lobby?.phase==='playing'?3600000:900000;
export function cleanupDue(r,now){return !!r&&Number.isFinite(r.activityAt)&&!Object.keys(r.presence||{}).length&&now-r.activityAt>=idleLimit(r.lobby)}

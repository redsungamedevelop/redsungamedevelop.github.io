import {W,H,DISC_R,BALL_R,GOAL_HALF,SEATS,occupied,mySeat,teamSeats,teamName,canStart,validCode,makeCode,initialBoard,discTeam,simulateShot,TURN_MS} from './game.js?v=1';
import {onlineTransport,localTransport,connectedSeats} from './transport.js?v=2';
const $=id=>document.getElementById(id),show=(id,on=true)=>$(id).hidden=!on,el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const params=new URLSearchParams(location.search),DEMO=params.get('demo')==='1';
const config=window.FOOTBALL_FIREBASE_CONFIG||{},configured=!!(config.apiKey&&config.projectId&&config.databaseURL&&config.appId);
let transport,lobby=null,g=null,presence={},code='',unsub=null,busy=false,minutes=5,toastTimer,teamDrag=null,aim=null,animation=null,tickBusy=false;
const uiNow=()=>transport?.now()??Date.now(),ownSeat=()=>mySeat(lobby,transport?.uid),ownPlayer=()=>lobby?.seats?.[ownSeat()],ownHost=()=>lobby?.owner===transport?.uid;
function isOnline(s){const u=lobby?.seats?.[s]?.uid||g?.players?.[s]?.uid;return !!u&&(u.startsWith('bot-')||u===transport?.uid&&transport?.connected||Object.values(presence[u]||{}).some(Boolean))}
function hostOnline(){return isOnline('s0')}
function toast(msg){const n=$('toast');n.textContent=msg;n.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.hidden=true,3700)}
function errorMessage(e){return /permission.denied|permission_denied/i.test(e?.message||'')?'Firebase işlemi reddetti. Kuralları veya takım doluluğunu kontrol et.':e?.message||String(e)}
const screen=id=>{for(const s of ['home','lobby','game'])show(s,s===id);show('leave',id!=='home')};
function ready(){return !!transport?.connected&&!busy}
function nameValue(){const n=$('name').value.trim();if(!n)throw Error('Önce oyuncu adını yaz.');sessionStorage.setItem('redsun-football-name',n);return n}
async function run(fn){if(busy)return;busy=true;render();try{await fn()}catch(e){console.warn(e);toast(errorMessage(e))}finally{busy=false;render()}}
function setUrl(){const u=new URL(location.href);if(code)u.searchParams.set('room',code);else u.searchParams.delete('room');history.replaceState(null,'',u)}
function reset(){
 clearTeamDrag();clearAim();animation=null;const off=unsub;unsub=null;code='';lobby=null;g=null;presence={};off?.();sessionStorage.removeItem('redsun-football-room');setUrl();render()
}
function enter(c){
 const off=unsub;unsub=null;off?.();clearTeamDrag();clearAim();animation=null;lobby=null;g=null;presence={};code=c;setUrl();sessionStorage.setItem('redsun-football-room',c);
 const stop=transport.subscribe(c,l=>{
  if(c!==code)return;if(!l||!mySeat(l,transport.uid)){toast(l?'Masadan çıkarıldın.':'Oda kapandı veya süresi doldu.');reset();return}lobby=l;render()
 },m=>{if(c===code)receiveMatch(m)},p=>{if(c===code){presence=p;render()}},e=>{if(c===code)toast(errorMessage(e))});
 if(c===code)unsub=stop;else stop()
}
function receiveMatch(next){
 if(g&&next.seq===g.seq&&next.status===g.status)return;
 const old=g;clearAim();g=next;
 if(old&&next.lastShot&&next.lastShot.from===old.seq&&next.seq===old.seq+1){
  const shot=next.lastShot,sim=simulateShot(old.board,shot.shot,{capture:true});const elapsed=uiNow()-shot.at;
  if(elapsed<shot.duration+180)animation={frames:sim.frames,at:shot.at,duration:shot.duration,goal:shot.goal,seq:next.seq}
  else animation=null
 }else if(!animation||next.seq!==animation.seq)animation=null;
 render()
}
function card(s){
 const p=lobby.seats[s],own=p.uid===transport.uid,n=el('div','player-card '+p.team+(own?' own':''));
 if(own){n.dataset.ownCard='1';n.setAttribute('aria-label','Kendi oyuncu kartını sürükle')}
 n.append(el('span','avatar',p.name.slice(0,1).toLocaleUpperCase('tr-TR')));
 const info=el('div','player-info'),status=!isOnline(s)?'Bağlantı yok':s==='s0'?'Oda sahibi':p.ready?'Hazır ✓':p.team==='none'?'Takım seçiyor':'Hazır değil';
 info.append(el('div','player-name',p.name+(own?' (Sen)':'')),el('div','player-status'+(p.ready?' is-ready':''),status));n.append(info);if(own)n.append(el('span','player-grip','↔'));else if(ownHost()&&s!=='s0'){const kick=el('button','quiet','×');kick.style.padding='3px 6px';kick.style.minHeight='25px';kick.title='Oyuncuyu çıkar';kick.disabled=busy;kick.onclick=()=>{if(confirm(p.name+' masadan çıkarılsın mı?'))run(()=>transport.leave(code,s))};n.append(kick)}return n
}
function renderLobby(){
 screen('lobby');const seats=occupied(lobby),own=ownPlayer(),blue=teamSeats(lobby,'blue'),red=teamSeats(lobby,'red'),neutral=seats.filter(s=>lobby.seats[s].team==='none'),guests=seats.filter(s=>s!=='s0');
 $('lobbyCount').textContent=seats.length+' / 4';$('roomCode').textContent=code;$('roomDuration').textContent=lobby.duration+' dakika';$('blueCount').textContent=blue.length+'/2';$('redCount').textContent=red.length+'/2';
 if(!teamDrag){
  const fill=(id,list,max)=>$(id).replaceChildren(...list.map(card),...Array.from({length:Math.max(0,max-list.length)},()=>el('div','empty-seat','Boş koltuk')));
  fill('blueSlots',blue,2);fill('redSlots',red,2);$('neutralSlots').replaceChildren(...(neutral.length?neutral.map(card):[el('div','empty-seat','Takım bekleyen yok')]))
 }
 $('selectBlue').disabled=!ready()||!own||own.team==='blue'||blue.length>=2||lobby.phase!=='lobby';$('selectRed').disabled=!ready()||!own||own.team==='red'||red.length>=2||lobby.phase!=='lobby';$('selectNone').disabled=!ready()||!own||own.team==='none'||lobby.phase!=='lobby';
 const allOnline=connectedSeats(lobby,presence,transport.uid),valid=canStart(lobby),host=ownHost(),count=guests.filter(s=>lobby.seats[s].ready).length;
 $('readyCount').textContent=count+' / '+guests.length+' misafir hazır'+(host?' · Kurucu takımını seçer':'');
 $('lobbyMessage').textContent=lobby.phase!=='lobby'?'Saha hazırlanıyor…':seats.length<2?'En az iki oyuncu gerekli':!blue.length||!red.length?'Her takımda en az bir oyuncu olmalı':!valid?'Herkes takımını seçip hazır olmalı':!allOnline?'Oyuncu bağlantısı bekleniyor':'Herkes hazır!';
 show('ready',!host);$('ready').disabled=!ready()||!own||own.team==='none'||lobby.phase!=='lobby';$('ready').textContent=own?.ready?'Hazır değilim':'Hazırım ✓';
 show('start',host);$('start').disabled=!ready()||!valid||!allOnline
}
function roster(s){const p=g.players[s],n=el('div','roster-player'+(g.status==='playing'&&s===g.turnSeat?' current':''));
 n.append(el('i','online-dot'+(isOnline(s)?'':' offline')),el('span','',p.name+(p.uid===transport.uid?' (Sen)':'')));return n}
function renderGame(){
 screen('game');$('gameRoom').textContent='ODA '+code+(DEMO?' · DENEME':'');$('scoreBlue').textContent=g.score.blue;$('scoreRed').textContent=g.score.red;
 $('blueRoster').replaceChildren(...g.teams.blue.map(roster));$('redRoster').replaceChildren(...g.teams.red.map(roster));
 show('result',g.status==='finished');if(g.status==='finished'){$('resultTitle').textContent=g.winner==='draw'?'Berabere!':teamName(g.winner)+' TAKIM KAZANDI';$('resultDetail').textContent=g.score.blue+' – '+g.score.red+' · '+lobby.duration+' dakika'}
 updateClock()
}
function render(){
 $('create').disabled=$('join').disabled=!ready();$('practice').disabled=!ready();$('leave').disabled=busy;
 if(!lobby){screen('home');return}if(g)renderGame();else renderLobby()
}
function choose(team){if(!lobby||!ownPlayer()||ownPlayer().team===team)return;return run(()=>transport.choose(code,team,false))}
$('selectBlue').onclick=()=>choose('blue');$('selectRed').onclick=()=>choose('red');$('selectNone').onclick=()=>choose('none');
$('ready').onclick=()=>{const p=ownPlayer();if(p&&p.team!=='none')run(()=>transport.choose(code,p.team,!p.ready))};
$('start').onclick=()=>run(()=>transport.start(code));
const teamBoard=$('teamBoard'),zones=[['blue',$('zoneBlue')],['none',$('zoneNone')],['red',$('zoneRed')]];
function targetZone(x,y){for(const [side,n] of zones){const b=n.getBoundingClientRect();if(x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom)return side}return null}
function highlight(side){for(const [s,n] of zones)n.classList.toggle('drop-target',s===side)}
function clearTeamDrag(){if(!teamDrag)return;const d=teamDrag;teamDrag=null;d.source?.classList.remove('drag-source');d.ghost?.remove();highlight(null);try{teamBoard.releasePointerCapture(d.pointer)}catch{}}
teamBoard.addEventListener('pointerdown',e=>{
 const source=e.target.closest('[data-own-card]');if(!source||!ready()||lobby?.phase!=='lobby'||e.button>0)return;e.preventDefault();const b=source.getBoundingClientRect(),ghost=source.cloneNode(true);ghost.classList.add('team-ghost');ghost.style.width=b.width+'px';ghost.style.height=b.height+'px';document.body.append(ghost);source.classList.add('drag-source');teamDrag={source,ghost,pointer:e.pointerId,dx:e.clientX-b.left,dy:e.clientY-b.top};teamBoard.setPointerCapture(e.pointerId);moveTeam(e)
});
function moveTeam(e){if(!teamDrag||teamDrag.pointer!==e.pointerId)return;e.preventDefault();const d=teamDrag;d.ghost.style.transform='translate3d('+(e.clientX-d.dx)+'px,'+(e.clientY-d.dy)+'px,0) rotate(-2deg)';highlight(targetZone(e.clientX,e.clientY))}
teamBoard.addEventListener('pointermove',moveTeam);
teamBoard.addEventListener('pointerup',e=>{if(!teamDrag||teamDrag.pointer!==e.pointerId)return;e.preventDefault();const target=targetZone(e.clientX,e.clientY);clearTeamDrag();render();if(target)choose(target)});
teamBoard.addEventListener('pointercancel',()=>{clearTeamDrag();render()});teamBoard.addEventListener('lostpointercapture',()=>{if(teamDrag){clearTeamDrag();render()}});
const pitch=$('pitch'),ctx=pitch.getContext('2d'),preview=$('previewPitch').getContext('2d');
function circle(c,x,y,r,fill,stroke,width=1){c.beginPath();c.arc(x,y,r,0,Math.PI*2);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}}
function field(c){
 const bg=c.createLinearGradient(0,0,0,H);bg.addColorStop(0,'#387f4c');bg.addColorStop(1,'#1d6042');c.fillStyle=bg;c.fillRect(0,0,W,H);
 for(let i=0;i<10;i++){c.fillStyle=i%2?'#ffffff09':'#00000008';c.fillRect(i*100,0,100,H)}
 c.strokeStyle='#dbefcfb5';c.lineWidth=3;c.strokeRect(8,8,W-16,H-16);c.beginPath();c.moveTo(W/2,8);c.lineTo(W/2,H-8);c.stroke();circle(c,W/2,H/2,78,null,'#d9efcdb5',3);circle(c,W/2,H/2,4,'#d9efcd');
 for(const side of ['blue','red']){
  const left=side==='blue',x=left?0:W;c.strokeStyle='#d9efcdb5';c.strokeRect(left?8:W-162,152,154,296);c.strokeRect(left?8:W-74,242,66,116);circle(c,left?112:W-112,H/2,3,'#d9efcd');
  const color=left?'#80c6ff':'#ff8187';c.fillStyle=left?'#1b69b47a':'#a43e4a7a';c.fillRect(left?0:W-15,H/2-GOAL_HALF,15,GOAL_HALF*2);
  c.strokeStyle=color;c.lineWidth=5;c.beginPath();c.moveTo(x,H/2-GOAL_HALF);c.lineTo(x,H/2+GOAL_HALF);c.stroke();
  circle(c,left?8:W-8,H/2-GOAL_HALF,7,'#f6e9c8','#59635c',2);circle(c,left?8:W-8,H/2+GOAL_HALF,7,'#f6e9c8','#59635c',2);
 }
}
function drawPiece(c,p,active=false){
 if(p.id==='ball'){
  circle(c,p.x+3,p.y+5,BALL_R,'#183a3160');circle(c,p.x,p.y,BALL_R,'#fff7e1','#202c31',1.6);
  circle(c,p.x-1,p.y-2,4,'#323c40');for(let i=0;i<5;i++){const a=i*Math.PI*2/5;circle(c,p.x+Math.cos(a)*8,p.y+Math.sin(a)*8,2.5,'#39454a')}return
 }
 const blue=discTeam(p.id)==='blue',r=DISC_R,g1=c.createLinearGradient(p.x-r,p.y-r,p.x+r,p.y+r);g1.addColorStop(0,blue?'#77c9ff':'#ff999b');g1.addColorStop(.5,blue?'#2084df':'#db4658');g1.addColorStop(1,blue?'#134777':'#862b39');
 circle(c,p.x+4,p.y+6,r+1,'#102f2370');circle(c,p.x,p.y,r,g1,blue?'#a9d5fc':'#ffc4c7',2.5);circle(c,p.x,p.y,r-6,null,blue?'#225f99':'#942c3a',2);c.fillStyle='#fff7ec';c.font='900 19px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillText(String(Number(p.id[1])+1),p.x,p.y+1);
 if(active)circle(c,p.x,p.y,r+5,null,'#ffdd79',3)
}
function drawAim(c,a){
 if(!a)return;const dx=a.startX-a.x,dy=a.startY-a.y,mag=Math.hypot(dx,dy);if(mag<2)return;
 const p=a.disc,ux=dx/mag,uy=dy/mag,len=55+Math.min(175,mag),ex=p.x+ux*len,ey=p.y+uy*len;
 c.save();c.lineWidth=5;c.strokeStyle='#ffdf6d';c.fillStyle='#ffdf6d';c.setLineDash([10,7]);c.beginPath();c.moveTo(p.x+ux*32,p.y+uy*32);c.lineTo(ex,ey);c.stroke();c.setLineDash([]);c.beginPath();c.moveTo(ex,ey);c.lineTo(ex-ux*23-uy*10,ey-uy*23+ux*10);c.lineTo(ex-ux*23+uy*10,ey-uy*23-ux*10);c.closePath();c.fill();c.restore()
}
function draw(c,board,selectSide=null,a=null){field(c);for(const p of board)drawPiece(c,p,a?.disc.id===p.id||(!a&&selectSide&&discTeam(p.id)===selectSide));drawAim(c,a)}
draw(preview,initialBoard());
function visibleBoard(){
 if(!g)return initialBoard();const a=animation;if(!a)return g.board;
 const elapsed=uiNow()-a.at;if(elapsed>=a.duration+120){animation=null;return g.board}
 const i=Math.max(0,Math.min(a.frames.length-1,Math.floor(elapsed/a.duration*(a.frames.length-1))));return a.frames[i]||g.board
}
function canShoot(){const t=uiNow();return !!g&&g.status==='playing'&&ready()&&hostOnline()&&g.players[g.turnSeat]?.uid===transport?.uid&&t>=g.turnAt&&t<g.deadline&&t<g.endAt&&!animation}
function coords(e){const b=pitch.getBoundingClientRect();return {x:(e.clientX-b.left)*W/b.width,y:(e.clientY-b.top)*H/b.height}}
function powerOf(a){return Math.min(1,Math.hypot(a.startX-a.x,a.startY-a.y)/175)}
function clearAim(){if(!aim)return;const a=aim;aim=null;try{pitch.releasePointerCapture(a.pointer)}catch{}$('powerFill').style.width='0%'}
pitch.addEventListener('pointerdown',e=>{
 if(e.button>0||!canShoot()||aim)return;const z=coords(e),disc=g.board.filter(o=>discTeam(o.id)===g.turnTeam).sort((a,b)=>Math.hypot(a.x-z.x,a.y-z.y)-Math.hypot(b.x-z.x,b.y-z.y))[0];
 if(!disc||Math.hypot(disc.x-z.x,disc.y-z.y)>45)return;e.preventDefault();aim={disc,seq:g.seq,startX:z.x,startY:z.y,x:z.x,y:z.y,pointer:e.pointerId};pitch.setPointerCapture(e.pointerId)
});
pitch.addEventListener('pointermove',e=>{if(!aim||aim.pointer!==e.pointerId)return;e.preventDefault();Object.assign(aim,coords(e));$('powerFill').style.width=Math.round(powerOf(aim)*100)+'%'});
pitch.addEventListener('pointerup',e=>{
 if(!aim||aim.pointer!==e.pointerId)return;e.preventDefault();const a=aim;Object.assign(a,coords(e));const power=powerOf(a),command={seq:a.seq,shot:{disc:a.disc.id,dx:a.startX-a.x,dy:a.startY-a.y,power}};clearAim();if(power>=.08&&canShoot())run(()=>transport.shoot(code,command))
});
pitch.addEventListener('pointercancel',clearAim);pitch.addEventListener('lostpointercapture',clearAim);pitch.addEventListener('contextmenu',e=>e.preventDefault());window.addEventListener('blur',()=>{clearAim();clearTeamDrag();render()});
function clockText(ms){const s=Math.max(0,Math.ceil(ms/1000));return Math.floor(s/60).toString().padStart(2,'0')+':'+(s%60).toString().padStart(2,'0')}
function updateClock(){
 if(!g)return;const t=uiNow(),can=canShoot(),ended=g.status==='finished',playing=t<g.turnAt,host=hostOnline();
 $('clock').textContent=clockText(g.endAt-t);$('matchLabel').textContent=ended?'MAÇ BİTTİ':'MAÇ SÜRESİ';
 $('turnBanner').classList.toggle('my-turn',can);
 $('turnName').textContent=ended?'MAÇ TAMAMLANDI':'SIRA: '+g.players[g.turnSeat].name.toLocaleUpperCase('tr-TR')+' · '+teamName(g.turnTeam);
 $('turnDetail').textContent=ended?'':!host?'Oda sahibi bağlantısı bekleniyor':!transport.connected?'Bağlantı bekleniyor':playing?'Hamle tamamlanıyor…':can?'SENİN SIRAN':'Rakibin / takım arkadaşın oynuyor';
 $('turnSeconds').textContent=ended?'':playing?'':Math.max(0,Math.ceil((g.deadline-t)/1000))+' sn';
 $('shotHint').textContent=ended?'Maç sonucu aşağıda.':can?'Taşına basılı tut, geriye çek ve bırak.':playing?'Taşlar durunca sıra değişir.':'Sıranı bekle.';
 $('eventText').textContent=g.lastEvent||'';
}
function frame(){if(g&&!$('game').hidden){const board=visibleBoard();const can=canShoot();if(aim&&!can)clearAim();draw(ctx,board,can?g.turnTeam:null,aim);const gol=animation?.goal&&uiNow()>=animation.at+animation.duration-350;show('goalBanner',!!gol);if(gol)$('goalBanner').textContent='GOL! '+teamName(animation.goal)}requestAnimationFrame(frame)}
requestAnimationFrame(frame);
setInterval(async()=>{if(!g||!lobby||!transport)return;updateClock();if(tickBusy||!ownHost()||g.status!=='playing')return;const t=uiNow(),bot=DEMO&&g.players[g.turnSeat].uid.startsWith('bot-')&&t>=g.turnAt+700;const due=t>=Math.min(g.endAt,g.deadline)&&t>=g.turnAt;if(!bot&&!due)return;tickBusy=true;try{await transport.tick(code)}catch(e){console.warn(e)}finally{tickBusy=false}},250);
document.querySelectorAll('[data-min]').forEach(b=>b.onclick=()=>{minutes=Number(b.dataset.min);document.querySelectorAll('[data-min]').forEach(x=>x.classList.toggle('active',x===b))});
$('create').onclick=()=>run(async()=>{const n=nameValue(),c=makeCode();await transport.create(c,n,minutes);enter(c)});
$('join').onclick=()=>run(async()=>{const n=nameValue(),c=$('code').value.trim().toUpperCase();if(!validCode(c))throw Error('8 karakterli oda kodunu yaz.');await transport.join(c,n);enter(c)});
$('practice').onclick=()=>run(async()=>{const n=nameValue(),c=makeCode();await transport.practice(c,n,minutes);enter(c)});
$('code').oninput=()=>{$('code').value=$('code').value.toUpperCase().replace(/[^A-Z0-9]/g,'')};
$('demo').onclick=()=>{const u=new URL(location.href);u.searchParams.delete('room');if(DEMO)u.searchParams.delete('demo');else u.searchParams.set('demo','1');location.href=u.href};
$('leave').onclick=()=>run(async()=>{if(!lobby)return;const s=ownSeat();if(lobby.phase==='lobby'&&s==='s0'&&!confirm('Bekleme masasını kapat?'))return;if(lobby.phase==='playing'&&!confirm('Masadan ayrıl? Oda duruyorsa aynı kodla geri gelebilirsin. Saat işlemeye devam eder.'))return;await transport.leave(code,s);reset()});
$('newTable').onclick=()=>run(async()=>{await transport.leave(code,ownSeat());reset()});
async function copy(v){try{await navigator.clipboard.writeText(v);toast('Kopyalandı.')}catch{const a=document.createElement('textarea');a.value=v;document.body.append(a);a.select();if(document.execCommand('copy'))toast('Kopyalandı.');else prompt('Kopyala',v);a.remove()}}
$('copyCode').onclick=()=>copy(code);async function invite(){const u=new URL(location.href);u.searchParams.set('room',code);if(!DEMO&&navigator.share){try{await navigator.share({title:'RedSun Masa Futbolu',text:'Takımını seç, maçımıza katıl!',url:u.href});return}catch(e){if(e.name==='AbortError')return}}copy(u.href)}
$('invite').onclick=invite;$('gameInvite').onclick=invite;$('helpButton').onclick=()=>$('help').showModal();$('closeHelp').onclick=$('okHelp').onclick=()=>$('help').close();
$('name').value=sessionStorage.getItem('redsun-football-name')||'';$('code').value=(params.get('room')||'').toUpperCase();
async function init(){
 if(!DEMO&&!configured){$('connectionText').textContent='Firebase ayarı yok';$('homeStatus').textContent='Masa futbolu Firebase yapılandırması bulunamadı. Yerel deneme çalışır.';return}
 try{transport=DEMO?localTransport():await onlineTransport(config);transport.onConnection(on=>{$('connection').className='conn '+(on?'online':'offline');$('connectionText').textContent=on?(DEMO?'Yerel deneme':'Çevrim içi'):'Bağlantı bekleniyor';render()});
  if(DEMO){show('practice');$('demo').textContent='Çevrim içi moda dön';$('homeStatus').textContent='Yerel deneme · Sekmeler arası veya botla'}
  const c=(params.get('room')||sessionStorage.getItem('redsun-football-room')||'').toUpperCase();if(validCode(c)){const l=await transport.getLobby(c);if(l&&mySeat(l,transport.uid))enter(c)}render()
 }catch(e){console.error(e);$('connectionText').textContent='Bağlantı başarısız';$('homeStatus').textContent='Firebase Auth ve ayarlarını kontrol et.';toast(errorMessage(e))}
}
init();

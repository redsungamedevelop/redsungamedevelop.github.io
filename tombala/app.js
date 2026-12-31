import {SEATS,roomCode,occupied,ownSeat,playersCount,unpackCard,drawnList,milestones,isFinished} from './game-core.js';
import {localTransport,onlineTransport} from './transport.js';
const $=id=>document.getElementById(id), show=(id,on=true)=>$(id).hidden=!on;
const params=new URLSearchParams(location.search), DEMO=params.get('demo')==='1';
const config=window.TOMBALA_FIREBASE_CONFIG||{}, configured=!!(config.apiKey&&config.projectId&&config.databaseURL&&config.appId);
let transport, room=null, code='', unsubscribe=null, busy=false, lastBall=null, sound=false, toastTimer;
const validCode=c=>/^[A-HJ-NP-Z2-9]{8}$/.test(c);
function toast(text){$('toast').textContent=text;show('toast');clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('toast',false),4200)}
function screen(id){['home','lobby','game'].forEach(s=>show(s,s===id));show('sound',id==='game');if(id!=='game')lastBall=null}
function updateLocation(){const u=new URL(location.href);if(code)u.searchParams.set('room',code);else u.searchParams.delete('room');history.replaceState(null,'',u)}
function errorMessage(e){const m=e?.message||String(e);if(/permission.denied|permission_denied/i.test(m))return 'İşlem kabul edilmedi. Oda durumu değişmiş olabilir veya Firebase kuralları kontrol edilmeli.';if(/network|disconnected|fetch/i.test(m))return 'Bağlantı kurulamadı. İnternetini kontrol et.';return m}
async function run(fn){if(busy)return;busy=true;render();try{await fn()}catch(e){console.warn(e);toast(errorMessage(e))}finally{busy=false;render()}}
function setConnection(connected){
  $('connection').className='connection '+(connected?'online':'failed');
  $('connection-text').textContent=connected?(DEMO?'Yerel deneme · aynı tarayıcı':'Çevrim içi · oyuncular bağlanabilir'):'Bağlantı bekleniyor…';
  render();
}
function nameValue(){const n=$('name').value.trim();if(!n)throw new Error('Önce oyuncu adını yaz.');sessionStorage.setItem('tombalaName',n);return n}
function enter(c){if(unsubscribe)unsubscribe();code=c;room=null;updateLocation();sessionStorage.setItem('tombalaRoom',c);unsubscribe=transport.listen(c,r=>{
    if(!r||!ownSeat(r,transport.uid)){reset();toast(r?'Odadan çıkarıldın.':'Oda kapatılmış.');return}
    room=r;render();
  },e=>toast(errorMessage(e)));
}
function reset(){if(unsubscribe)unsubscribe();unsubscribe=null;room=null;code='';sessionStorage.removeItem('tombalaRoom');updateLocation();render()}
function safeEl(tag,className,text){let el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el}
function playerRow(r,s,game){
  const p=r.seats?.[s], selected=p?.uid===r.selected, owner=transport.uid===r.owner;
  const row=safeEl('div','player'+(p?'':' empty')+(selected?' selected':''));
  row.append(safeEl('span','avatar',p?Array.from(p.name)[0]?.toLocaleUpperCase('tr-TR'):'·'));
  const info=safeEl('div','player-info');
  info.append(safeEl('div','player-name',p?p.name+(p.uid===transport.uid?' (Sen)':''):'Boş yer'));
  if(p){const roles=[];if(p.uid===r.owner)roles.push('Oda sahibi');if(selected)roles.push('Kuracı');if(!roles.length)roles.push('Oyuncu');info.append(safeEl('div','player-role',roles.join(' · ')))}
  row.append(info);
  if(p&&owner&&playersCount(r)>=2&&(!game||!isFinished(r))){
    const pick=safeEl('button','pick'+(selected?' active':''),selected?'✓ Kuracı':'Kuracıyı seç');
    pick.disabled=busy||!transport.connected||selected;pick.onclick=()=>run(()=>transport.select(code,p.uid));row.append(pick);
    if(!game&&p.uid!==r.owner){const kick=safeEl('button','plain','×');kick.title='Oyuncuyu çıkar';kick.setAttribute('aria-label',p.name+' adlı oyuncuyu çıkar');kick.disabled=busy||!transport.connected;kick.onclick=()=>{if(confirm(p.name+' odadan çıkarılsın mı?'))run(()=>transport.leave(code,s))};row.append(kick)}
  }else if(p&&selected){row.append(safeEl('span','pick active','✓ Kuracı'))}
  return row;
}
function render(){
  const ready=transport?.connected&&!busy;
  $('create').disabled=$('join').disabled=!ready;
  if(!room){screen('home');return}
  const r=room, seat=ownSeat(r,transport.uid), owner=r.owner===transport.uid, count=playersCount(r), drawerSeat=occupied(r).find(s=>r.seats[s].uid===r.selected);
  if(!seat){reset();return}
  if(!r.game){
    screen('lobby');$('lobbyCode').textContent=code;$('playerCount').textContent=count+' / 8';
    $('players').replaceChildren(...SEATS.map(s=>playerRow(r,s,false)));
    $('lobbyHint').textContent=count<2?'Bir arkadaşının daha katılması gerekiyor.':drawerSeat?'Kuracı: '+r.seats[drawerSeat].name:'Oda sahibi bir kuracı seçmeli.';
    show('hostStart',owner&&count>=2);show('guestWait',!owner);
    $('start').disabled=!ready||count<2||!drawerSeat;
    $('startHint').textContent=drawerSeat?'Oyun başladığında yeni katılımlar kapanır.':'Başlatmak için önce bir kuracı seç.';
    $('leaveLobby').disabled=busy;return
  }
  screen('game');$('gameRoom').textContent='ODA '+code+(DEMO?' · DENEME':'');
  const list=drawnList(r), latest=list.at(-1), called=new Set(list), awards=milestones(r), finished=isFinished(r), isDrawer=r.selected===transport.uid;
  $('drawerName').textContent='Kuracı: '+(drawerSeat?r.seats[drawerSeat].name:'Belirlenmedi');
  $('drawCounter').textContent=list.length+' / 90';$('drawProgress').style.width=list.length/90*100+'%';
  $('latestBall').textContent=latest??'?';
  if(latest!=null&&latest!==lastBall){$('latestBall').classList.remove('pulse');void $('latestBall').offsetWidth;$('latestBall').classList.add('pulse');if(sound&&'speechSynthesis'in window){speechSynthesis.cancel();const msg=new SpeechSynthesisUtterance(String(latest));msg.lang='tr-TR';speechSynthesis.speak(msg)}}
  lastBall=latest??null;
  show('draw',isDrawer&&!finished);$('draw').disabled=!ready||finished;
  $('drawWait').textContent=finished?'🎉 Oyun tamamlandı!':!transport.connected?'Bağlantı kesildi, yeniden bağlanılıyor.':isDrawer?'Torba hazır. Bir sayı çek!':'Kuracının sayı çekmesi bekleniyor.';
  $('recent').replaceChildren(...list.slice(-8).map(n=>safeEl('span','mini-ball',n)));
  const card=unpackCard(r.game.cards?.[seat]);
  if(card){$('card').replaceChildren(...card.flat().map(n=>safeEl('div','cell'+(!n?' empty':called.has(n)?' marked':''),n||'')));$('matched').textContent=card.flat().filter(n=>n&&called.has(n)).length+' / 15'}
  else{$('card').textContent='Kart bulunamadı.';$('matched').textContent='—'}
  $('wins').replaceChildren(...['1. Çinko','2. Çinko','Tombala'].map((name,i)=>{const a=awards[i];const e=safeEl('div','win'+(a?' awarded':''));e.append(safeEl('strong','',name),safeEl('span','',a?a.winners.map(w=>w.name+(w.seat===seat?' (Sen)':'')).join(', '):'Bekleniyor'));return e}));
  $('historyCount').textContent=list.length+' sayı';
  $('historyGrid').replaceChildren(...Array.from({length:90},(_,i)=>safeEl('span','history-number'+(called.has(i+1)?' called':''),i+1)));
  $('gamePlayers').replaceChildren(...occupied(r).map(s=>playerRow(r,s,true)));
  show('finishActions',finished);
  $('leaveGame').disabled=busy;
}
$('create').onclick=()=>run(async()=>{const name=nameValue();const c=roomCode();await transport.create(c,name);enter(c)});
$('join').onclick=()=>run(async()=>{const name=nameValue(), c=$('code').value.trim().toUpperCase();if(!validCode(c))throw new Error('8 karakterli oda kodunu yaz.');await transport.join(c,name);enter(c)});
$('code').addEventListener('input',()=>{$('code').value=$('code').value.toUpperCase().replace(/[^A-Z0-9]/g,'')});
$('start').onclick=()=>run(()=>transport.start(code));
$('draw').onclick=()=>run(()=>transport.draw(code));
$('leaveLobby').onclick=()=>run(async()=>{if(!room)return;const s=ownSeat(room,transport.uid);if(room.owner===transport.uid&&!confirm('Odadan çıkarsan oda kapanır. Emin misin?'))return;await transport.leave(code,s);reset()});
$('leaveGame').onclick=()=>{if(confirm('Oyun ekranından ayrılacaksın. Aynı oda koduyla tekrar girebilirsin.'))reset()};
$('newRoom').onclick=()=>reset();
async function copy(value){try{await navigator.clipboard.writeText(value);toast('Kopyalandı.')}catch{const el=document.createElement('textarea');el.value=value;el.style.position='fixed';el.style.opacity='0';document.body.append(el);el.select();const ok=document.execCommand('copy');el.remove();if(ok)toast('Kopyalandı.');else prompt('Kopyala:',value)}}
$('copyCode').onclick=()=>copy(code);
$('copyLink').onclick=()=>{const u=new URL(location.href);u.searchParams.set('room',code);copy(u.href)};
$('sound').onclick=()=>{sound=!sound;$('sound').textContent=sound?'🔊':'🔇';$('sound').setAttribute('aria-label',sound?'Sesli anonsu kapat':'Sesli anonsu aç');if(sound&&'speechSynthesis'in window){const msg=new SpeechSynthesisUtterance('Ses açık');msg.lang='tr-TR';speechSynthesis.speak(msg)}else if(!sound&&'speechSynthesis'in window)speechSynthesis.cancel()};
$('demo').onclick=()=>{const u=new URL(location.href);u.searchParams.set('demo','1');location.href=u.href};
$('name').value=sessionStorage.getItem('tombalaName')||'';
$('code').value=(params.get('room')||'').toUpperCase();
async function init(){
  if(!DEMO&&!configured){$('connection-text').textContent='Firebase kurulumu gerekiyor';$('connection').className='connection failed';show('setup');return}
  try{
    transport=DEMO?localTransport():await onlineTransport(config);transport.onConnection(setConnection);
    const c=(params.get('room')||sessionStorage.getItem('tombalaRoom')||'').toUpperCase();
    if(validCode(c)){const r=await transport.get(c);if(r&&ownSeat(r,transport.uid))enter(c)}
    render();
  }catch(e){console.error(e);$('connection-text').textContent='Bağlantı kurulamadı';$('connection').className='connection failed';show('setup');toast(errorMessage(e))}
}
init();

import {SEATS,occupied,ownSeat,unpack,numbers,canStart,online,makeCode,validCode,progress,recent,onTable,filledRows,nextDeclaration,resultText,DRAW_MS} from './game.js?v=2';
import {demoTransport,onlineTransport} from './transport.js?v=2';
const $=id=>document.getElementById(id),show=(id,yes=true)=>$(id).hidden=!yes,el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const params=new URLSearchParams(location.search),DEMO=params.get('demo')==='1',config=window.TOMBALA_V2_FIREBASE_CONFIG||{};
let transport,lobby=null,match=null,presence={},code='',unsub=null,busy=false,toastTimer,selected=null,drag=null,paintPending=false,tickBusy=false,lastSeq=0,votePending=0,declarePending=0;
const pending=new Set(),storageKey='redsun-tombala-v2-'+(DEMO?'demo':'online'),own=()=>ownSeat(lobby,transport?.uid),canAct=()=>!!transport?.connected&&!busy,now=()=>transport?.now()??Date.now(),inPlay=()=>lobby?.phase==='playing'&&match?.status==='playing';
const on=(s)=>{const p=lobby?.seats?.[s];return !!p&&(p.uid==='bot'||online(presence,p.uid))};
function toast(msg){$('toast').textContent=msg;show('toast');clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('toast',false),3800)}
function message(e){const m=e?.message||String(e);return /permission.denied/i.test(m)?'Firebase işlemi reddetti. Tombala V2 kurallarını kontrol et.':/auth\/operation-not-allowed/i.test(m)?'Firebase Anonymous girişini aç.':m}
let lastError='',lastErrorAt=0;function fail(e){console.warn(e);const m=message(e);if(m!==lastError||Date.now()-lastErrorAt>6000){lastError=m;lastErrorAt=Date.now();toast(m)}}
async function run(fn){if(busy)return;busy=true;render();try{await fn()}catch(e){fail(e)}finally{busy=false;render()}}
function nameValue(){const n=$('name').value.trim();if(!n)throw Error('Önce oyuncu adını yaz.');sessionStorage.setItem('redsun-tombala-v2-name',n);return n}
function url(){const u=new URL(location.href);if(code)u.searchParams.set('room',code);else u.searchParams.delete('room');history.replaceState(null,'',u)}
function reset(){const off=unsub;unsub=null;code='';lobby=null;match=null;presence={};selected=null;lastSeq=0;votePending=0;declarePending=0;pending.clear();clearDrag();off?.();sessionStorage.removeItem(storageKey+'-room');url();render()}
function enter(c){unsub?.();code=c;url();sessionStorage.setItem(storageKey+'-room',c);lobby=null;match=null;presence={};lastSeq=0;pending.clear();selected=null;votePending=0;declarePending=0;
 const stop=transport.subscribe(c,(l,m,p)=>{if(c!==code)return;if(!l||!ownSeat(l,transport.uid)){toast('Masa kapandı veya ayrıldın.');reset();return}lobby=l;match=m;presence=p;
 if(match){for(const n of pending)if(!onTable(match).includes(n))pending.delete(n);if(selected&&!onTable(match).includes(selected))selected=null;if(match.seq!==lastSeq){lastSeq=match.seq;votePending=0}if(match.votes?.[own()])votePending=0;if(declarePending&&match.declared?.[own()]>=declarePending)declarePending=0}
 render()
 },fail);if(code===c)unsub=stop;else stop()
}
function roomPlayers(){
 const frag=document.createDocumentFragment();
 for(const s of SEATS){const p=lobby.seats[s];if(!p){frag.append(el('div','player-tile empty','Boş koltuk'));continue}
 const mine=s===own(),n=el('div','player-tile'+(mine?' own':'')),avatar=el('div','avatar',p.name.slice(0,1).toLocaleUpperCase('tr-TR')),info=el('div','player-info'),b=el('b','',p.name+(mine?' (Sen)':''));b.title=p.name;
 let txt='',ok=false;
 if(lobby.phase==='lobby'){txt=p.ready?'Hazır ✓':on(s)?'Hazır değil':'Bağlantı bekleniyor';ok=p.ready&&on(s)}
 else if(match){const d=match.declared?.[s]||0;txt=progress(match,s)+'/15'+(d?' · '+d+' Ç':'')+(match.votes?.[s]?' ✓':'');ok=!!match.votes?.[s]}else txt='Oyun hazırlanıyor';
 if(s==='s0')b.title=p.name+' · Masa sahibi';info.append(b,el('small',ok?'is-ready':'',txt));n.append(avatar,info);frag.append(n)
 }$('players').replaceChildren(frag)
}
function makeBall(n,big=false){const b=el('button','ball'+(big?' latest':'')+(selected===n?' selected':'')+(pending.has(n)?' pending':''),String(n));b.type='button';b.dataset.ball=String(n);b.setAttribute('aria-label',n+' sayısını al');b.disabled=!inPlay()||pending.has(n)||!canAct();return b}
function drawBoard(){
 const r=recent(match),free=onTable(match),latest=match.drawn.at(-1),prior=r.slice(0,-1),slots=Array(4-prior.length).fill(null).concat(prior);
 const fill=(id,arr)=>$(id).replaceChildren(...arr.map(n=>{const f=el('div','stone-slot'+(!n||!free.includes(n)?' empty':''));if(n&&free.includes(n))f.append(makeBall(n));return f}));
 fill('olderLeft',slots.slice(0,2));fill('olderRight',slots.slice(2));$('latestBall').replaceChildren(free.includes(latest)?makeBall(latest,true):el('span','taken-label','Alındı'));
 $('latestCaption').textContent='YENİ SAYI · '+latest;$('drawnCount').textContent=match.drawn.length;
 const total=occupied(lobby).length,votes=occupied(lobby).filter(s=>match.votes?.[s]).length;
 $('voteCount').textContent=votes+' / '+total+' oyuncu seçti';
 const voted=!!match.votes?.[own()]||votePending===match.seq;
 $('vote').disabled=!canAct()||!inPlay()||voted;$('vote').textContent=voted?'Seçildi ✓':'Seç »';
 const mine=numbers(lobby.seats[own()].card);
 $('dragHint').textContent=match.status==='finished'?'Çekiliş sona erdi.':!on('s0')?'Masa sahibi bağlantısı bekleniyor.':selected?'Şimdi kartındaki '+selected+' sayısına bırak veya dokun.':free.some(n=>mine.includes(n))?'Kartındaki sayıyı tut, yerine sürükle.':'Kartında sayı yoksa Seç ile beklemeyi kısalt.';
 updateClock()
}
function ownCard(){
 const s=own(),p=lobby.seats[s],marks=match?.marks?.[s]||[],free=onTable(match);
 $('ownName').textContent=p.name;$('cardCount').textContent=marks.length+' / 15';
 show('readyBtn',lobby.phase==='lobby');$('readyBtn').disabled=!canAct()||!on(s);$('readyBtn').textContent=p.ready?'Hazır ✓ (Geri al)':'Hazırım ✓';
 const stage=nextDeclaration(lobby,match,s);show('declareBtn',!!stage);$('declareBtn').disabled=!canAct()||!inPlay()||!!declarePending;
 $('declareBtn').textContent=stage===3?'3. Çinko / Tombala!':stage?stage+'. Çinko yaptım!':'';
 const f=document.createDocumentFragment();
 for(const n of unpack(p.card).flat()){if(!n){f.append(el('div','number-cell blank'));continue}
  const marked=marks.includes(n),available=inPlay()&&free.includes(n)&&!marked;const cell=el('button','number-cell'+(marked?' marked':'')+(available?' available':'')+(selected===n?' target':'')+(pending.has(n)?' pending':''),String(n));
  cell.type='button';cell.dataset.number=String(n);cell.setAttribute('aria-label',n+(marked?' alındı':''));cell.tabIndex=available?0:-1;f.append(cell)
 }$('ownCard').replaceChildren(f);
 const count=match?.declared?.[s]||0,rows=filledRows(p.card,marks);
 $('declaredText').textContent=match?'Çinko onayı: '+count+'/3':'';
 $('cardHint').textContent=lobby.phase==='lobby'?'Kartın hazır. Hazırım dedikten sonra masa sahibi başlatır.':stage?'Bir satırı tamamladın! '+stage+'. çinkonu onayla.':match?.status==='finished'?'Oyun bitti.':rows>count?'Çinkonu onayla.':'Her tamamlanan satır için çinkonu ilan et.'
}
function render(){
 $('create').disabled=$('join').disabled=!canAct();$('practice').disabled=busy;
 show('home',!lobby);show('room',!!lobby);show('exit',!!lobby);if(!lobby)return;
 if(drag){paintPending=true;updateClock();return}paintPending=false;
 const waiting=lobby.phase==='lobby',s=own(),seats=occupied(lobby),allConnected=seats.every(on),readyCount=seats.filter(s=>lobby.seats[s].ready).length,host=lobby.owner===transport.uid;
 $('roomHeading').textContent=waiting?'Tombala masası':match?.status==='finished'?'Maç sonucu':'Tombala';$('phaseLabel').textContent=waiting?'BEKLEME ALANI':match?.status==='finished'?'OYUN TAMAMLANDI':'OYUN DEVAM EDİYOR';
 $('roomCode').textContent=code;$('playerCount').textContent=seats.length+' / 6 oyuncu';
 roomPlayers();show('waiting',waiting);show('start',waiting&&host);$('start').disabled=!canAct()||!canStart(lobby)||!allConnected;
 $('waitStatus').textContent=seats.length<2?'En az iki oyuncu gerekli. '+readyCount+'/'+seats.length+' hazır.':!allConnected?'Oyuncu bağlantıları bekleniyor.':readyCount!==seats.length?readyCount+'/'+seats.length+' oyuncu hazır.':host?'Herkes hazır. İstersen şimdi başlat!':'Herkes hazır. Masa sahibinin başlatması bekleniyor.';
 show('drawArea',!waiting&&!!match);show('awards',!!match);
 if(match){drawBoard();for(let i=1;i<=3;i++)$('award'+i).textContent=match.awards[i-1]?.name||'—'}
 ownCard();const finished=match?.status==='finished';show('result',finished);
 if(finished){$('resultTitle').textContent=resultText(lobby,match);$('resultText').textContent=match.winner?'Üç çinko bildirimi tamamlandı.':'Üç çinkoyu onaylayan oyuncu olmadı.'}
}
function updateClock(){if(!match)return;const running=match.status==='playing',onlineHost=on('s0'),left=Math.max(0,match.deadline-now());$('seconds').textContent=running?(onlineHost?Math.ceil(left/1000)+' sn':'—'):'Bitti';$('timerLabel').textContent=running?(onlineHost?'Yeni sayıya':'Masa sahibi bekleniyor'):'Çekiliş sona erdi';$('timerFill').style.width=running&&onlineHost?(left/DRAW_MS*100)+'%':'0%'}
async function submitClaim(n){if(!inPlay()||!canAct()||pending.has(n)||!onTable(match).includes(n))return;if(!numbers(lobby.seats[own()].card).includes(n)){toast('Bu sayı senin kartında yok.');selected=null;render();return}pending.add(n);selected=null;render();try{await transport.send(code,{type:'claim',number:n})}catch(e){pending.delete(n);fail(e);render()}setTimeout(()=>{if(pending.delete(n))render()},4500)}
function selectBall(n){if(!inPlay()||!canAct()||!onTable(match).includes(n))return;if(!numbers(lobby.seats[own()].card).includes(n)){toast('Bu sayı senin kartında yok.');return}selected=selected===n?null:n;render()}
function clearDrag(){if(!drag)return;const d=drag;drag=null;d.source?.classList.remove('in-hand');d.ghost?.remove();document.querySelectorAll('.number-cell.target').forEach(n=>n.classList.remove('target'));try{d.source?.releasePointerCapture(d.pointer)}catch{}}
$('drawArea').addEventListener('pointerdown',e=>{const source=e.target.closest('[data-ball]');if(!source||source.disabled||!inPlay()||e.button>0)return;e.preventDefault();const n=+source.dataset.ball;if(!numbers(lobby.seats[own()].card).includes(n)){toast('Bu sayı senin kartında yok.');return}drag={source,number:n,pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false,ghost:null};try{source.setPointerCapture(e.pointerId)}catch{}});
window.addEventListener('pointermove',e=>{const d=drag;if(!d||e.pointerId!==d.pointer)return;if(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>6){d.moved=true;const b=d.source.getBoundingClientRect();d.ghost=d.source.cloneNode(true);d.ghost.classList.add('ghost');d.ghost.style.width=b.width+'px';d.ghost.style.height=b.height+'px';document.body.append(d.ghost);d.source.classList.add('in-hand')}if(!d.moved)return;d.ghost.style.left=e.clientX+'px';d.ghost.style.top=e.clientY+'px';const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-number]');document.querySelectorAll('.number-cell.target').forEach(n=>n.classList.remove('target'));if(cell&&+cell.dataset.number===d.number)cell.classList.add('target')});
window.addEventListener('pointerup',e=>{const d=drag;if(!d||e.pointerId!==d.pointer)return;const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-number]'),valid=cell&&+cell.dataset.number===d.number;clearDrag();if(d.moved){if(valid)submitClaim(d.number);else toast('Taşı kartındaki aynı sayının üzerine bırak.')}else selectBall(d.number);if(paintPending||d.moved)render()});
window.addEventListener('pointercancel',()=>{clearDrag();render()});
$('drawArea').addEventListener('click',e=>{if(e.detail===0&&e.target.closest('[data-ball]'))selectBall(+e.target.closest('[data-ball]').dataset.ball)});
$('ownCard').addEventListener('click',e=>{const c=e.target.closest('[data-number]');if(!c||!selected)return;const n=+c.dataset.number;if(n===selected)submitClaim(n);else toast('Seçtiğin taş başka bir sayıya ait.')});
$('create').onclick=()=>run(async()=>{const n=nameValue(),c=makeCode();await transport.create(c,n);enter(c)});
$('join').onclick=()=>run(async()=>{const n=nameValue(),c=$('codeInput').value.trim().toUpperCase();if(!validCode(c))throw Error('8 karakterli oda kodunu yaz.');await transport.join(c,n);enter(c)});
$('practice').onclick=()=>{if(!DEMO){const u=new URL(location.href);u.search='?demo=1';sessionStorage.setItem('redsun-tombala-v2-name',$('name').value.trim());location.href=u.href;return}run(async()=>{const n=$('name').value.trim()||'Sen',c=makeCode();await transport.create(c,n,true);enter(c)})};
$('readyBtn').onclick=()=>run(()=>transport.ready(code,!lobby.seats[own()].ready));
$('start').onclick=()=>run(()=>transport.start(code));
$('vote').onclick=async()=>{if(!inPlay()||votePending||match.votes?.[own()])return;const seq=match.seq;votePending=seq;render();try{await transport.send(code,{type:'vote',seq})}catch(e){votePending=0;fail(e);render()}setTimeout(()=>{if(votePending===seq){votePending=0;render()}},4500)};
$('declareBtn').onclick=async()=>{const stage=nextDeclaration(lobby,match,own());if(!stage||declarePending)return;declarePending=stage;render();try{await transport.send(code,{type:'declare',stage})}catch(e){declarePending=0;fail(e);render()}setTimeout(()=>{if(declarePending===stage){declarePending=0;render()}},4500)};
async function copy(text){try{await navigator.clipboard.writeText(text);toast('Kopyalandı.')}catch{window.prompt('Kopyala:',text)}}
$('copyCode').onclick=()=>copy(code);$('invite').onclick=()=>copy(location.href);
$('exit').onclick=()=>{if(lobby&&confirm(lobby.phase==='playing'?'Masadan ayrılmak istiyor musun?':'Masadan çıkılsın mı?'))run(async()=>{await transport.leave(code);reset()})};
$('newHome').onclick=()=>reset();$('help').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();
$('codeInput').addEventListener('input',e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''));
async function boot(){$('name').value=sessionStorage.getItem('redsun-tombala-v2-name')||'';const invite=params.get('room')?.toUpperCase();if(validCode(invite||''))$('codeInput').value=invite;
 if(!DEMO&&!(config.apiKey&&config.projectId&&config.databaseURL&&config.appId)){$('connectionText').textContent='Firebase ayarı yok';$('homeStatus').textContent='Firebase yapılandırmasını kontrol et.';return}
 try{transport=DEMO?demoTransport():await onlineTransport(config);transport.onConnection(on=>{$('connection').className='connection '+(on?'online':'');$('connectionText').textContent=on?(DEMO?'Yerel deneme':'Çevrim içi'):'Bağlantı bekleniyor';$('homeStatus').textContent=on?(DEMO?'Deneme modu · Firebase kullanılmaz.':'Yeni masa açabilir veya kod ile katılabilirsin.'):'Bağlantı bekleniyor…';render()});
 const saved=sessionStorage.getItem(storageKey+'-room');if(saved&&validCode(saved)&&(!invite||invite===saved)){try{const l=await transport.getLobby(saved);if(l&&ownSeat(l,transport.uid))enter(saved)}catch(e){fail(e)}}
 setInterval(()=>{if(match){updateClock();if(inPlay()&&transport.connected&&!tickBusy){tickBusy=true;Promise.resolve(transport.tick(code)).catch(fail).finally(()=>tickBusy=false)}}},250)
 }catch(e){$('connection').className='connection error';$('connectionText').textContent='Bağlantı başarısız';$('homeStatus').textContent=message(e);fail(e)}render()}
boot();

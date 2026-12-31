import {MENU,MENU_BY_ID,SEATS,occupied,mySeat,previousSeat,nextSeat,code as makeCode,validCode,tileInfo,resolveMeld,sortTiles} from './game.js';
import {localTransport,firebaseTransport} from './transport.js';
const $=id=>document.getElementById(id), show=(id,on=true)=>$(id).hidden=!on, el=(tag,cls,t)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(t!==undefined)n.textContent=t;return n};
const params=new URLSearchParams(location.search),DEMO=params.get('demo')==='1';
const config=window.OKEY101_FIREBASE_CONFIG||{},configured=!!(config.apiKey&&config.projectId&&config.databaseURL&&config.appId);
const dialog=id=>$(id),openDialog=id=>{const d=dialog(id);if(!d.open)d.showModal()},closeDialog=id=>{const d=dialog(id);if(d.open)d.close()};
let transport,lobby=null,roomCode='',unsub=null,latestGame=null,latestHand=null,g=null,hand=[],order=[],selected=new Set(),drafts=[],selectedMeld=null,busy=false,openedResult=0,filter='all',toastTimer,botTimer,drag=null,dragSuppress=0;
let savedBalance=100;
function storageKey(){return 'redsun101-wallet:'+(DEMO?'demo:':'online:')+(transport?.uid||'guest')}
function getBalance(){const v=localStorage.getItem(storageKey());return v===null?100:Math.max(0,Math.min(100000,Math.floor(Number(v)||0)))}
function saveBalance(v){savedBalance=v;localStorage.setItem(storageKey(),String(v));$('homeWallet').textContent=v}
function toast(t){const d=[...document.querySelectorAll('dialog')].find(x=>x.open);const n=$('toast');if(d)d.append(n);else document.body.append(n);n.textContent=t;n.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{n.hidden=true;document.body.append(n)},3800)}
function errorMessage(e){const m=e?.message||String(e);return /permission.denied|permission_denied/i.test(m)?'Firebase işlemi reddetti. Güvenlik kurallarını kontrol edin.':m}
function screen(id){['home','lobby','game'].forEach(s=>show(s,s===id));show('leave',id!=='home');}
function nameValue(){const n=$('name').value.trim();if(!n)throw Error('Önce adını yaz.');sessionStorage.setItem('redsun101-name',n);return n}
function setUrl(){const u=new URL(location.href);if(roomCode)u.searchParams.set('room',roomCode);else u.searchParams.delete('room');history.replaceState(null,'',u)}
function reset(){unsub?.();unsub=null;clearTimeout(botTimer);botTimer=null;roomCode='';lobby=null;g=null;latestGame=null;latestHand=null;hand=[];order=[];selected.clear();drafts=[];selectedMeld=null;openedResult=0;sessionStorage.removeItem('redsun101-room');['menuDialog','scoresDialog'].forEach(closeDialog);setUrl();render()}
function enter(c){
 if(unsub)unsub();roomCode=c;lobby=null;g=null;latestGame=null;latestHand=null;hand=[];order=[];selected.clear();drafts=[];selectedMeld=null;openedResult=0;setUrl();sessionStorage.setItem('redsun101-room',c);
 const stop=transport.subscribe(c,l=>{
  if(c!==roomCode)return;
  if(!l||!mySeat(l,transport.uid)){toast(l?'Odadan çıkarıldın.':'Oda kapatıldı.');reset();return}
  lobby=l;render();
 },p=>{if(c===roomCode){latestGame=p;sync()}},h=>{if(c===roomCode){latestHand=h;sync()}},e=>toast(errorMessage(e)));
 if(roomCode===c)unsub=stop;else stop();
}
function sync(){
 if(!latestGame||!latestHand||latestGame.version!==latestHand.version)return;
 const changedRound=g?.round!==latestGame.round;g=latestGame;hand=latestHand.ids||[];
 if(changedRound){order=[];selected.clear();drafts=[];selectedMeld=null;openedResult=0}
 order=order.filter(id=>hand.includes(id));for(const id of hand)if(!order.includes(id))order.push(id);
 selected=new Set([...selected].filter(id=>hand.includes(id)));drafts=drafts.filter(group=>group.every(id=>hand.includes(id)));if(!g.melds.some(m=>m.id===selectedMeld))selectedMeld=null;
 const seat=mySeat(lobby,transport.uid);if(seat)saveBalance(g.players[seat].balance);
 render();
 if(g.phase==='over'&&openedResult!==g.round){openedResult=g.round;closeDialog('menuDialog');renderScores();openDialog('scoresDialog')}
 scheduleBot();
}
function setConnection(on){$('connection').className='connection '+(on?'online':'offline');$('connectionText').textContent=on?(DEMO?'Yerel deneme':'Çevrim içi'):'Bağlantı bekleniyor';render()}
async function run(fn){if(busy)return;busy=true;render();try{await fn()}catch(e){console.warn(e);toast(errorMessage(e))}finally{busy=false;render()}}
async function send(action,after){await run(async()=>{if(!g||!roomCode)throw Error('Oyun başlamadı.');await transport.command(roomCode,{...action,turnId:g.turnId});after?.()})}
function tile(id,{small=false,resolved=null,indicator=false,button=false}={}){
 const t=tileInfo(id,g?.joker||{c:'red',n:1});if(!t)return el('span','tile small-tile','?');
 const n=el(button?'button':'span','tile '+t.c+(t.w?' wild':'')+(small?' small-tile':'')+(indicator?' indicator':''));
 n.append(el('span','tile-number',resolved&&t.w?resolved.n:t.n));n.append(el('span','tile-mark',t.w?'★':t.fake?'S':'●'));
 if(resolved&&t.w){n.classList.remove(t.c);n.classList.add(resolved.c)}
 n.title=t.w?'Gerçek okey (joker)':t.fake?'Sahte okey ('+t.n+')':t.c+' '+t.n;
 if(button){n.type='button';n.dataset.id=id;n.setAttribute('aria-label',n.title)}
 return n
}
function foodImage(product,left=product.portions){const v=el('span','food-image');v.style.backgroundPosition=(product.sprite%4*100/3)+'% '+(Math.floor(product.sprite/4)*100/3)+'%';v.style.setProperty('--food-scale',String(.78+.22*left/product.portions));if(product.type==='food')v.style.setProperty('--food-crop',String((1-left/product.portions)*30)+'%');return v}
function foodObject(item,own){const product=MENU_BY_ID[item.product];if(!product)return el('span','','?');const n=el('button','food-object');n.type='button';n.disabled=!own||busy||!transport.connected;n.title=product.name+' · '+item.left+' '+(product.type==='drink'?'yudum':'lokma')+' kaldı'+(own?' · Tıkla':'');n.setAttribute('aria-label',n.title);
 const prog=el('span','food-progress'),bar=el('i');bar.style.width=100*item.left/product.portions+'%';prog.append(bar);
 n.append(foodImage(product,item.left),el('span','food-label',product.name),prog,el('span','portion',item.left+'/'+product.portions));
 if(own)n.onclick=()=>send({type:'consume',id:item.id});return n}
function playerHead(p,s,own=false){
 const wrapper=el('div','seat-head'),av=el('span','avatar',p.name.slice(0,1).toLocaleUpperCase('tr-TR')),info=el('div','seat-label');
 info.append(el('div','seat-name',p.name+(own?' (Sen)':'')),el('div','seat-detail',p.count+' taş · '+(p.opened==='pairs'?'Çift':p.opened==='series'?'Açtı':'Kapalı')));wrapper.append(av,info);return wrapper
}
function seatView(id,s){const p=g.players[s],n=$(id);n.classList.toggle('current',g.turn===s&&g.phase!=='over');const orders=el('div','seat-orders');orders.append(...p.items.map(i=>foodObject(i,false)));const discard=el('div','seat-discard','Attığı: ');if(p.last)discard.append(tile(p.last,{small:true}));else discard.append(el('span','','—'));n.replaceChildren(playerHead(p,s),orders,discard)}
function renderLobby(){
 screen('lobby');$('lobbyCount').textContent=occupied(lobby).length+' / 4';$('roomCode').textContent=roomCode;
 const owner=lobby.owner===transport.uid,n=occupied(lobby).length;
 $('lobbySeats').replaceChildren(...SEATS.map(s=>{const p=lobby.seats?.[s];const row=el('div','panel lobby-seat'+(!p?' empty':'')),av=el('span','avatar',p?p.name[0].toLocaleUpperCase('tr-TR'):'·'),info=el('div','lobby-name');info.append(el('strong','',p?p.name+(p.uid===transport.uid?' (Sen)':''):'Boş koltuk'),el('p','muted small',p?(s==='s0'?'Oda sahibi':'Oyuncu'):'Arkadaşını davet et'));row.append(av,info);if(owner&&p&&s!=='s0'){const b=el('button','quiet','×');b.title='Oyuncuyu çıkar';b.disabled=busy;b.onclick=()=>{if(confirm(p.name+' çıkarılsın mı?'))run(()=>transport.leave(roomCode,s))};row.append(b)}return row}));
 $('lobbyMessage').textContent=n===4?'Herkes masada!':(4-n)+' oyuncu daha bekleniyor';
 $('lobbyRounds').textContent=(lobby.roundLimit||'Sınırsız')+(lobby.roundLimit?' el':'')+' · 4 kişilik masa';
 show('start',owner);$('start').disabled=busy||!transport.connected||n!==4||lobby.phase!=='lobby';
 if(lobby.phase==='playing')$('lobbyMessage').textContent='Taşlar hazırlanıyor…';
}
function renderRack(){
 const draftSet=new Set(drafts.flat());$('rack').replaceChildren(...order.map(id=>{const isDraft=draftSet.has(id),n=tile(id,{button:true});n.classList.toggle('selected',selected.has(id));n.classList.toggle('drafted',isDraft);n.disabled=isDraft;n.onclick=()=>{if(Date.now()<dragSuppress)return;if(selected.has(id))selected.delete(id);else selected.add(id);render()};return n}),...Array.from({length:Math.max(0,22-order.length)},()=>el('div','placeholder')));
 const groups=drafts.map(ids=>resolveMeld(ids,g.joker)),points=groups.reduce((a,m)=>a+(m?.points||0),0),pairs=groups.filter(m=>m?.kind==='pair').length;
 show('drafts',drafts.length>0);$('drafts').replaceChildren(el('strong','',pairs?pairs+' çift':points+' puan'),...drafts.map((ids,i)=>{const d=el('div','draft-group');d.append(...ids.map(id=>tile(id,{small:true})));const x=el('button','draft-remove','×');x.title='Peri geri al';x.onclick=()=>{drafts.splice(i,1);render()};d.append(x);return d}));
}
function renderGame(){
 screen('game');const s=mySeat(lobby,transport.uid);if(!s)return;const p=g.players[s],acting=g.turn===s&&g.phase==='action',drawing=g.turn===s&&g.phase==='draw',ready=!busy&&transport.connected&&latestGame?.version===latestHand?.version;
 $('roundLabel').textContent=g.round+'. el'+(g.roundLimit?' / '+g.roundLimit:'');$('roomLabel').textContent='Oda '+roomCode+(DEMO?' · Deneme':'');
 $('turnStatus').textContent=g.phase==='over'?'El tamamlandı':g.turn===s?(drawing?'Sıra sende · Taş çek':'Sıra sende · Per aç veya taş at'):(g.players[g.turn].name+' oynuyor');
 $('walletBalance').textContent=p.balance+' TL';$('menuWallet').textContent=p.balance;$('stockCount').textContent=g.remaining+' taş';
 $('indicatorTile').replaceChildren(tile(g.indicator,{indicator:true}));$('jokerTile').replaceChildren(tile(g.joker.c+'-'+g.joker.n+'-0',{indicator:true}));
 seatView('leftSeat',previousSeat(s));seatView('topSeat',nextSeat(nextSeat(s)));seatView('rightSeat',nextSeat(s));
 const prev=g.players[previousSeat(s)].last;$('previousTile').replaceChildren(prev?tile(prev,{small:true}):el('span','','—'));
 $('drawStock').disabled=!ready||!drawing;$('drawDiscard').disabled=!ready||!drawing||!prev;
 $('melds').replaceChildren(...(g.melds.length?g.melds.map(m=>{const n=el('button','meld'+(m.id===selectedMeld?' selected':''));n.type='button';n.setAttribute('aria-label',g.players[m.owner].name+' '+(m.kind==='run'?'seri':m.kind==='group'?'grup':'çift'));n.append(...m.tiles.map(t=>tile(t.id,{small:true,resolved:t})));n.onclick=()=>{selectedMeld=selectedMeld===m.id?null:m.id;render()};return n}):[el('p','empty-meld','Henüz açılan per yok.')]));
 $('meldSelection').textContent=selectedMeld?'Per seçildi':g.melds.length+' per';
 $('eventLine').textContent=g.events.at(-1)?.text||'';
 $('selfInfo').replaceChildren(playerHead(p,s,true));$('ownOrders').replaceChildren(...(p.items.length?p.items.map(i=>foodObject(i,true)):[el('div','empty-orders','☕ Menüden sipariş ver')]));
 $('ownTip').textContent=p.items.length?'Ürününe dokun: iç veya ye.':'+50 TL her elin kazananına';
 renderRack();
 const cur=[...selected],valid=resolveMeld(cur,g.joker);
 $('addDraft').disabled=!acting||!ready||!valid;$('lay').disabled=!acting||!ready||!drafts.length;
 $('extend').disabled=!acting||!ready||!p.opened||cur.length!==1||!selectedMeld;$('swap').disabled=$('extend').disabled;
 $('discard').disabled=!acting||!ready||cur.length!==1||drafts.length>0;show('returnTile',acting&&g.taken?.seat===s&&!g.taken.used);$('returnTile').disabled=!ready||!acting;
 $('rackHint').textContent=!transport.connected?'Bağlantı kesildi.':drafts.length?'Hazırlanan perleri masaya göndermek için Yere aç.':cur.length>1?(valid?((valid.kind==='pair'?'Geçerli çift':valid.points+' puanlık geçerli per')+' · Per ayır'): 'Seçili taşlar geçerli bir per oluşturmuyor.'):g.phase==='over'?'El sona erdi. Skor ekranından devam et.':'Taşları tıkla veya sürükleyerek sırala. Bir per seçip “Per ayır”a bas.';
 if(dialog('menuDialog').open)renderMenu();if(dialog('scoresDialog').open)renderScores();
}
function renderMenu(){
 if(!g||!lobby)return;const s=mySeat(lobby,transport.uid);if(!s)return;const p=g.players[s],old=$('giftTarget').value||s;
 $('menuWallet').textContent=p.balance;$('giftTarget').replaceChildren(...SEATS.map(t=>{const o=el('option','',g.players[t].name+(t===s?' (Kendime)':''));o.value=t;return o}));$('giftTarget').value=SEATS.includes(old)?old:s;
 const target=$('giftTarget').value;
 $('menuItems').replaceChildren(...MENU.filter(m=>filter==='all'||m.type===filter).map(product=>{const n=el('div','menu-item');n.append(foodImage(product),el('h3','',product.name));const b=el('button','primary',product.price+' TL · Al');b.disabled=busy||!transport.connected||p.balance<product.price||g.players[target].items.length>=4;b.onclick=()=>send({type:'buy',product:product.id,target},()=>toast(product.name+' masaya geldi.'));n.append(b);return n}));
}
function renderScores(){
 if(!g)return;const current=g.result,ranking=[...SEATS].sort((a,b)=>g.players[a].score-g.players[b].score),s=mySeat(lobby,transport.uid);
 $('scoreTitle').textContent=current?.sessionOver?'Oyun bitti':current?'El tamamlandı':'Mevcut skor';
 $('resultInfo').replaceChildren();if(current){const name=current.winner?g.players[current.winner].name+' kazandı! +50 sanal TL':'Taşlar bitti. Bu elde kazanan yok.';const final=current.sessionOver?' · Genel lider: '+g.players[ranking[0]].name:'';$('resultInfo').append(el('div','result-banner',name+final))}
 const header=el('div','score-row score-header');['Oyuncu','Bu el','Toplam','Bakiye'].forEach(v=>header.append(el('span','',v)));
 $('scoreRows').replaceChildren(header,...ranking.map(t=>{const p=g.players[t],row=el('div','score-row');row.append(el('span','',p.name+(s===t?' (Sen)':'')),el('span','score-delta',current?String(current.deltas[t]):'—'),el('span','',p.score),el('span','',p.balance+' TL'));return row}));
 show('nextRound',!!current&&!current.sessionOver&&lobby.owner===transport.uid);$('nextRound').disabled=busy||!transport.connected;
}
function render(){
 const ready=!!transport?.connected&&!busy;$('create').disabled=$('join').disabled=!ready;$('practice').disabled=!ready;$('leave').disabled=busy;
 if(!lobby){screen('home');$('homeWallet').textContent=savedBalance;return}
 if(g)renderGame();else renderLobby()
}
function scheduleBot(){clearTimeout(botTimer);botTimer=null;if(DEMO&&g&&g.phase!=='over'&&g.players[g.turn]?.uid.startsWith('bot-')&&lobby.owner===transport.uid){botTimer=setTimeout(()=>transport.bot(roomCode).catch(e=>toast(e.message)),g.phase==='draw'?550:650)}}
$('create').onclick=()=>run(async()=>{const n=nameValue(),c=makeCode();await transport.create(c,n,Number($('rounds').value),savedBalance);enter(c)});
$('join').onclick=()=>run(async()=>{const n=nameValue(),c=$('code').value.trim().toUpperCase();if(!validCode(c))throw Error('8 karakterli oda kodunu yaz.');await transport.join(c,n,savedBalance);enter(c)});
$('practice').onclick=()=>run(async()=>{const n=nameValue(),c=makeCode();await transport.practice(c,n,savedBalance);enter(c)});
$('start').onclick=()=>run(()=>transport.start(roomCode));
$('drawStock').onclick=()=>send({type:'draw',source:'stock'});$('drawDiscard').onclick=()=>send({type:'draw',source:'discard'});
$('returnTile').onclick=()=>{if(confirm('Yandan alınan taş geri verilsin mi? +101 ceza alırsın.'))send({type:'return'})};
$('discard').onclick=()=>{if(selected.size===1)send({type:'discard',id:[...selected][0]},()=>selected.clear())};
$('addDraft').onclick=()=>{const ids=[...selected],m=resolveMeld(ids,g.joker);if(!m){toast('Geçersiz per.');return}drafts.push(ids);selected.clear();render()};
$('lay').onclick=()=>send({type:'lay',groups:drafts.map(a=>[...a])},()=>{selected.clear();drafts=[];render()});
$('extend').onclick=()=>send({type:'extend',id:[...selected][0],meld:selectedMeld},()=>selected.clear());
$('swap').onclick=()=>send({type:'swap',id:[...selected][0],meld:selectedMeld},()=>selected.clear());
$('sortColor').onclick=()=>{order=sortTiles(hand,g.joker,'color');render()};$('sortNumber').onclick=()=>{order=sortTiles(hand,g.joker,'number');render()};$('clear').onclick=()=>{selected.clear();drafts=[];selectedMeld=null;render()};
$('rack').addEventListener('pointerdown',e=>{const n=e.target.closest('button[data-id]');if(!n||n.disabled)return;drag={id:n.dataset.id,x:e.clientX,y:e.clientY,pointer:e.pointerId,active:false};n.setPointerCapture?.(e.pointerId)});
$('rack').addEventListener('pointermove',e=>{if(!drag||drag.pointer!==e.pointerId)return;if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>7){drag.active=true;$('rack').querySelector('[data-id="'+drag.id+'"]')?.classList.add('dragging')}});
$('rack').addEventListener('pointerup',e=>{if(!drag)return;const d=drag;drag=null;if(!d.active)return;dragSuppress=Date.now()+300;const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('button[data-id]');if(target&&target.dataset.id!==d.id){const from=order.indexOf(d.id),to=order.indexOf(target.dataset.id);if(from>=0&&to>=0){order.splice(from,1);order.splice(to,0,d.id)}}render()});
$('rack').addEventListener('pointercancel',()=>{drag=null;render()});
$('menuButton').onclick=()=>{renderMenu();openDialog('menuDialog')};$('giftTarget').onchange=renderMenu;
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));renderMenu()});
$('scoreButton').onclick=()=>{renderScores();openDialog('scoresDialog')};$('nextRound').onclick=()=>send({type:'next'},()=>closeDialog('scoresDialog'));$('backToGame').onclick=()=>closeDialog('scoresDialog');
$('help').onclick=()=>openDialog('helpDialog');document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>closeDialog(b.dataset.close));
$('leave').onclick=()=>run(async()=>{if(!lobby)return;const s=mySeat(lobby,transport.uid);if(lobby.phase==='lobby'){if(s==='s0'&&!confirm('Masayı kapatmak istiyor musun?'))return;await transport.leave(roomCode,s);reset()}else if(confirm('Masadan ayrıl? Aynı oda koduyla aynı tarayıcıdan geri girebilirsin. Oda sahibi ayrılırsa çevrim içi oyun duraklar.'))reset()});
async function copy(text){try{await navigator.clipboard.writeText(text);toast('Kopyalandı.')}catch{const a=document.createElement('textarea');a.value=text;a.style.position='fixed';a.style.opacity='0';document.body.append(a);a.select();if(document.execCommand('copy'))toast('Kopyalandı.');else prompt('Kopyala',text);a.remove()}}
$('copyCode').onclick=()=>copy(roomCode);$('invite').onclick=()=>{const u=new URL(location.href);u.searchParams.set('room',roomCode);copy(u.href)};
$('code').oninput=()=>{$('code').value=$('code').value.toUpperCase().replace(/[^A-Z0-9]/g,'')};
$('demo').onclick=()=>{const u=new URL(location.href);if(DEMO){u.searchParams.delete('demo');u.searchParams.delete('room')}else{u.searchParams.set('demo','1');u.searchParams.delete('room')}location.href=u.href};
$('name').value=sessionStorage.getItem('redsun101-name')||'';$('code').value=(params.get('room')||'').toUpperCase();
async function init(){
 if(!DEMO&&!configured){$('connectionText').textContent='Firebase ayarı yok';$('homeStatus').textContent='Tombala Firebase ayarı bulunamadı. Yerel deneme yapabilirsin.';return}
 try{transport=DEMO?localTransport():await firebaseTransport(config);savedBalance=getBalance();transport.onConnection(setConnection);
  if(DEMO){show('practice');$('demo').textContent='Çevrim içi moda dön';$('homeStatus').textContent='Deneme modu · aynı tarayıcı sekmeleri veya 3 basit bot'}
  const c=(params.get('room')||sessionStorage.getItem('redsun101-room')||'').toUpperCase();
  if(validCode(c)){const l=await transport.getLobby(c);if(l&&mySeat(l,transport.uid))enter(c)}render();
 }catch(e){console.error(e);$('connectionText').textContent='Bağlantı başarısız';$('homeStatus').textContent='Firebase Auth ve ayarları kontrol edin. Yerel demo çalışır.';toast(errorMessage(e))}
}
init();

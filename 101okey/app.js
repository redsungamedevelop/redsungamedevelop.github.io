import {MENU,MENU_BY_ID,SEATS,occupied,mySeat,previousSeat,nextSeat,code as makeCode,validCode,tileInfo,resolveMeld,sortTiles,arrangeHand,REACTIONS,REACTION_BY_ID,swapIndex} from './game.js?v=20261231-r3';
import {localTransport,firebaseTransport} from './transport.js?v=20261231-r3';
const $=id=>document.getElementById(id), show=(id,on=true)=>$(id).hidden=!on, el=(tag,cls,t)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(t!==undefined)n.textContent=t;return n};
const params=new URLSearchParams(location.search),DEMO=params.get('demo')==='1';
const config=window.OKEY101_FIREBASE_CONFIG||{},configured=!!(config.apiKey&&config.projectId&&config.databaseURL&&config.appId);
const dialog=id=>$(id),openDialog=id=>{const d=dialog(id);if(!d.open)d.showModal()},closeDialog=id=>{const d=dialog(id);if(d.open)d.close()};
let transport,lobby=null,roomCode='',unsub=null,latestGame=null,latestHand=null,g=null,hand=[],order=[],selected=new Set(),drafts=[],selectedMeld=null,busy=false,openedResult=0,filter='all',toastTimer,botTimer,drag=null,dragSuppress=0;
const RACK_SLOTS=30;
const blankRack=()=>Array(RACK_SLOTS).fill(null);
let savedBalance=100,presence={},landedSlot=-1,autoGroups=new Map(),assistEnabled=localStorage.getItem('redsun101-assist')!=='off';
function saveAssist(on){assistEnabled=on;localStorage.setItem('redsun101-assist',on?'on':'off');$('assistance').value=on?'on':'off';render()}
function reconcileOrder(old,ids){const used=new Set(),slots=blankRack();old.slice(0,RACK_SLOTS).forEach((id,i)=>{if(id&&ids.includes(id)&&!used.has(id)){slots[i]=id;used.add(id)}});for(const id of ids){if(used.has(id))continue;let pos=slots.findLastIndex(Boolean)+1;if(pos>=RACK_SLOTS)pos=slots.indexOf(null);if(pos>=0){slots[pos]=id;used.add(id)}}return slots}
function setSorted(ids){order=reconcileOrder([],ids);autoGroups.clear();render()}
function arrange(mode){if(!g||!assistEnabled)return;const reserved=new Set(drafts.flat()),available=hand.filter(id=>!reserved.has(id)),a=arrangeHand(available,g.joker,mode),parts=[...a.groups,a.leftover,[...reserved]].filter(x=>x.length);let spare=RACK_SLOTS-hand.length,offset=0;order=blankRack();autoGroups.clear();
 for(let i=0;i<parts.length;i++){for(const id of parts[i]){if(offset>=RACK_SLOTS)break;order[offset++]=id;if(i<a.groups.length)autoGroups.set(id,i)}if(i<parts.length-1&&spare>0){offset++;spare--}}
 render();toast(a.groups.length?(a.groups.length+' '+(mode==='pairs'?'çift':'seri/grup')+' dizildi.'):'Uygun '+(mode==='pairs'?'çift':'seri')+' bulunamadı. Taşlar sıralandı.')
}
function seatOnline(s){const p=lobby?.seats?.[s];return !!p&&(p.uid===transport?.uid||p.uid.startsWith('bot-')||Object.values(presence[p.uid]||{}).some(Boolean))}
function tableReady(){return !!g&&occupied(lobby).length===4&&SEATS.every(s=>lobby.seats[s].uid===g.players[s].uid)}

function storageKey(){return 'redsun101-wallet:'+(DEMO?'demo:':'online:')+(transport?.uid||'guest')}
function getBalance(){const v=localStorage.getItem(storageKey());return v===null?100:Math.max(0,Math.min(100000,Math.floor(Number(v)||0)))}
function saveBalance(v){savedBalance=v;localStorage.setItem(storageKey(),String(v));$('homeWallet').textContent=v}
function toast(t){const d=[...document.querySelectorAll('dialog')].find(x=>x.open);const n=$('toast');if(d)d.append(n);else document.body.append(n);n.textContent=t;n.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{n.hidden=true;document.body.append(n)},3800)}
function errorMessage(e){const m=e?.message||String(e);return /permission.denied|permission_denied/i.test(m)?'Firebase işlemi reddetti. Güvenlik kurallarını kontrol edin.':m}
function screen(id){['home','lobby','game'].forEach(s=>show(s,s===id));show('leave',id!=='home');}
function nameValue(){const n=$('name').value.trim();if(!n)throw Error('Önce adını yaz.');sessionStorage.setItem('redsun101-name',n);return n}
function setUrl(){const u=new URL(location.href);if(roomCode)u.searchParams.set('room',roomCode);else u.searchParams.delete('room');history.replaceState(null,'',u)}
function reset(){abortDrag(false);presence={};autoGroups.clear();unsub?.();unsub=null;clearTimeout(botTimer);botTimer=null;roomCode='';lobby=null;g=null;latestGame=null;latestHand=null;hand=[];order=[];selected.clear();drafts=[];selectedMeld=null;openedResult=0;sessionStorage.removeItem('redsun101-room');['menuDialog','scoresDialog','playersDialog'].forEach(closeDialog);setUrl();render()}
function enter(c){
 abortDrag(false);presence={};autoGroups.clear();if(unsub)unsub();roomCode=c;lobby=null;g=null;latestGame=null;latestHand=null;hand=[];order=[];selected.clear();drafts=[];selectedMeld=null;openedResult=0;setUrl();sessionStorage.setItem('redsun101-room',c);
 const stop=transport.subscribe(c,l=>{
  if(c!==roomCode)return;
  if(!l||!mySeat(l,transport.uid)){toast(l?'Odadan çıkarıldın.':'Oda kapatıldı.');reset();return}
  lobby=l;render();
 },p=>{if(c===roomCode){latestGame=p;sync()}},h=>{if(c===roomCode){latestHand=h;sync()}},e=>toast(errorMessage(e)),p=>{if(c===roomCode){presence=p||{};render()}});
 if(roomCode===c)unsub=stop;else stop();
}
function sync(){
 if(!latestGame||!latestHand||latestGame.version!==latestHand.version)return;
 const changedRound=(g?.dealId??g?.round)!==(latestGame.dealId??latestGame.round);g=latestGame;hand=latestHand.ids||[];
 if(changedRound){abortDrag(false);order=[];autoGroups.clear();selected.clear();drafts=[];selectedMeld=null;openedResult=0}
 order=reconcileOrder(order,hand);if(drag&&!hand.includes(drag.id))abortDrag(false);for(const id of autoGroups.keys())if(!hand.includes(id))autoGroups.delete(id);
 selected=new Set([...selected].filter(id=>hand.includes(id)));drafts=drafts.filter(group=>group.every(id=>hand.includes(id)));if(!g.melds.some(m=>m.id===selectedMeld))selectedMeld=null;
 const seat=mySeat(lobby,transport.uid);if(seat)saveBalance(g.players[seat].balance);
 render();
 if(g.phase==='over'&&openedResult!==(g.dealId??g.round)){openedResult=g.dealId??g.round;abortDrag(false);closeDialog('menuDialog');closeDialog('playersDialog');renderScores();openDialog('scoresDialog')}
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
function reactionBubble(p){const r=p?.reaction,v=REACTION_BY_ID[r?.key];if(!v||Date.now()-r.at>=4200)return null;const b=el('span','reaction-bubble',v.emoji+' '+v.label);setTimeout(()=>b.remove(),Math.max(150,4200-(Date.now()-r.at)));return b}
function playerHead(p,s,own=false){
 const wrapper=el('div','seat-head'),av=el('span','avatar'+(!seatOnline(s)?' offline-avatar':''),p.name.slice(0,1).toLocaleUpperCase('tr-TR')),info=el('div','seat-label');
 info.append(el('div','seat-name',p.name+(own?' (Sen)':'')),el('div','seat-detail',p.count+' taş · '+(p.opened==='pairs'?'Çift':p.opened==='series'?'Açtı':'Kapalı')+(!seatOnline(s)?' · Dışarıda':'')));if(g.turn===s&&g.phase!=='over'&&tableReady())info.append(el('span','seat-turn','SIRA BURADA'));if(p.penalty)info.append(el('span','seat-penalty','+'+p.penalty+' ceza'));wrapper.append(av,info);const bubble=reactionBubble(p);if(bubble)wrapper.append(bubble);return wrapper
}
function seatView(id,s){const p=g.players[s],occupant=lobby.seats?.[s],n=$(id);n.classList.toggle('current',g.turn===s&&g.phase!=='over'&&tableReady());
 if(!occupant||occupant.uid!==p.uid){n.replaceChildren(el('div','avatar','·'),el('div','seat-name',occupant?occupant.name:'Boş koltuk'),el('div','small muted',occupant?'Taşlar hazırlanıyor':p.count+' taş bekliyor'));return}
 const orders=el('div','seat-orders');orders.append(...p.items.map(i=>foodObject(i,false)));const discard=el('div','seat-discard','Attığı: ');if(p.last)discard.append(tile(p.last,{small:true}));else discard.append(el('span','','—'));n.replaceChildren(playerHead(p,s),orders,discard)}
function renderPlayers(){if(!lobby)return;const owner=lobby.owner===transport.uid;
 $('managePlayers').replaceChildren(...SEATS.map(s=>{const occupant=lobby.seats?.[s],row=el('div','manage-row'),info=el('div','manage-info');
  row.append(el('div','avatar'+(!seatOnline(s)?' offline-avatar':''),occupant?occupant.name[0].toLocaleUpperCase('tr-TR'):'·'));
  info.append(el('strong','',occupant?occupant.name+(occupant.uid===transport.uid?' (Sen)':''):'Boş koltuk'),el('span','small muted',occupant?(s==='s0'?'Oda sahibi':seatOnline(s)?'Çevrim içi':'Bağlantısı kesilmiş / ayrılmış'):(g?.players[s]?.count??0)+' taş ile yeni oyuncu bekleniyor'));row.append(info);
  if(owner&&occupant&&s!=='s0'){const b=el('button','quiet kick-player','Masadan çıkar');b.disabled=busy||!transport.connected;b.onclick=()=>{if(confirm(occupant.name+' masadan çıkarılsın mı? Kalan eli yeni oyuncuya verilecek.'))run(()=>transport.leave(roomCode,s))};row.append(b)}return row
 }))
}
function renderLobby(){
 screen('lobby');$('lobbyCount').textContent=occupied(lobby).length+' / 4';$('roomCode').textContent=roomCode;
 const owner=lobby.owner===transport.uid,n=occupied(lobby).length;
 $('lobbySeats').replaceChildren(...SEATS.map(s=>{const p=lobby.seats?.[s];const row=el('div','panel lobby-seat'+(!p?' empty':'')),av=el('span','avatar',p?p.name[0].toLocaleUpperCase('tr-TR'):'·'),info=el('div','lobby-name');info.append(el('strong','',p?p.name+(p.uid===transport.uid?' (Sen)':''):'Boş koltuk'),el('p','muted small',p?(s==='s0'?'Oda sahibi':'Oyuncu'):'Arkadaşını davet et'));row.append(av,info);if(owner&&p&&s!=='s0'){const b=el('button','quiet','×');b.title='Oyuncuyu çıkar';b.disabled=busy;b.onclick=()=>{if(confirm(p.name+' çıkarılsın mı?'))run(()=>transport.leave(roomCode,s))};row.append(b)}return row}));
 $('lobbyMessage').textContent=n===4?'Herkes masada!':(4-n)+' oyuncu daha bekleniyor';
 $('lobbyRounds').textContent=(lobby.roundLimit||'Sınırsız')+(lobby.roundLimit?' el':'')+' · 4 kişilik masa';
 show('start',owner);$('start').disabled=busy||!transport.connected||n!==4||lobby.phase!=='lobby';
 if(lobby.phase==='playing')$('lobbyMessage').textContent='Taşlar hazırlanıyor…';
}
function toggleTile(id){if(!hand.includes(id)||drafts.some(a=>a.includes(id)))return;if(selected.has(id))selected.delete(id);else selected.add(id);render()}
function renderRack(){
 if(drag)return;
 const draftSet=new Set(drafts.flat()),slots=reconcileOrder(order,hand);order=slots;
 $('rack').replaceChildren(...slots.map((id,i)=>{const slot=el('div','rack-slot'+(!id?' vacant':'')+(i===landedSlot?' landed':''));
  slot.dataset.slot=String(i);
  if(id){const n=tile(id,{button:true});const isDraft=draftSet.has(id);n.classList.toggle('selected',selected.has(id));n.classList.toggle('drafted',isDraft);
   if(isDraft)n.title+=' · Hazırlanan perde';if(autoGroups.has(id))slot.classList.add('assist-group','group-'+(autoGroups.get(id)%4));
   n.onclick=e=>{if(Date.now()<dragSuppress&&e?.detail!==0)return;toggleTile(id)};slot.append(n)
  }return slot
 }));landedSlot=-1;
 const groups=drafts.map(ids=>resolveMeld(ids,g.joker)),points=groups.reduce((a,m)=>a+(m?.points||0),0),pairs=groups.filter(m=>m?.kind==='pair').length;
 show('drafts',drafts.length>0);$('drafts').replaceChildren(el('strong','',pairs?(pairs+' çift'):(points+' puan')), ...drafts.map((ids,i)=>{const d=el('div','draft-group');d.append(...ids.map(id=>tile(id,{small:true})));const x=el('button','draft-remove','×');x.title='Peri geri al';x.onclick=()=>{drafts.splice(i,1);render()};d.append(x);return d}));
}
function renderGame(){
 screen('game');const s=mySeat(lobby,transport.uid);if(!s)return;const p=g.players[s],full=tableReady(),acting=full&&g.turn===s&&g.phase==='action',drawing=full&&g.turn===s&&g.phase==='draw',ready=!busy&&transport.connected&&latestGame?.version===latestHand?.version;
 $('roundLabel').textContent=g.round+'. el'+(g.roundLimit?' / '+g.roundLimit:'');$('roomLabel').textContent='Oda '+roomCode+(DEMO?' · Deneme':'');
 const active=full&&g.phase!=='over',turnName=active?g.players[g.turn].name.toLocaleUpperCase('tr-TR'):'';
 $('turnStatus').classList.toggle('my-turn',active&&g.turn===s);
 $('turnStatus').replaceChildren(el('strong','turn-name',!full?'OYUNCU BEKLENİYOR':g.phase==='over'?'EL TAMAMLANDI':'SIRA: '+turnName),el('span','turn-instruction',!full?'Boş koltuk dolunca devam eder.':g.phase==='over'?'Skor tablosunu açabilirsin.':g.turn===s?(drawing?'SENİN SIRAN · Taş çek':'SENİN SIRAN · Per aç veya taş at'):(g.phase==='draw'?'Taş çekecek':'Oynuyor')));
 const lastStock=g.remaining===0&&g.phase==='action';show('lastStock',lastStock);
 const lastPenalty=g.penalties?.at(-1);show('penaltyLine',!!lastPenalty);if(lastPenalty)$('penaltyLine').textContent='SON CEZA · '+lastPenalty.name+' · '+lastPenalty.reason+' +101';
 $('walletBalance').textContent=p.balance+' TL';$('menuWallet').textContent=p.balance;$('stockCount').textContent=g.remaining+' taş';
 $('indicatorTile').replaceChildren(tile(g.indicator,{indicator:true}));$('jokerTile').replaceChildren(tile(g.joker.c+'-'+g.joker.n+'-0',{indicator:true}));
 seatView('leftSeat',previousSeat(s));seatView('topSeat',nextSeat(nextSeat(s)));seatView('rightSeat',nextSeat(s));
 const prev=g.players[previousSeat(s)].last;$('previousTile').replaceChildren(prev?tile(prev,{small:true}):el('span','','—'));
 $('drawStock').disabled=!ready||!drawing;$('drawDiscard').disabled=!ready||!drawing||!prev;
 $('melds').replaceChildren(...(g.melds.length?g.melds.map(m=>{const n=el('button','meld'+(m.id===selectedMeld?' selected':''));n.type='button';n.setAttribute('aria-label',g.players[m.owner].name+' '+(m.kind==='run'?'seri':m.kind==='group'?'grup':'çift'));const tiles=el('span','meld-tiles');tiles.append(...m.tiles.map(t=>tile(t.id,{small:true,resolved:t})));n.append(el('span','meld-owner',g.players[m.owner].name+(m.kind==='pair'?' · Çift':'')),tiles);n.onclick=()=>{selectedMeld=selectedMeld===m.id?null:m.id;render()};return n}):[el('p','empty-meld','Henüz açılan per yok.')]));
 const targetMeld=g.melds.find(m=>m.id===selectedMeld);$('meldSelection').textContent=targetMeld?g.players[targetMeld.owner].name+' · '+(targetMeld.kind==='pair'?'Çift seçildi':'Per seçildi'):g.melds.length+' per';
 $('eventLine').textContent=g.events.at(-1)?.text||'';
 $('selfInfo').replaceChildren(playerHead(p,s,true));$('ownOrders').replaceChildren(...(p.items.length?p.items.map(i=>foodObject(i,true)):[el('div','empty-orders','☕ Menüden sipariş ver')]));
 $('ownTip').textContent=p.items.length?'Ürününe dokun: iç veya ye.':'+50 TL her elin kazananına';
 renderRack();
 const cur=[...selected],valid=resolveMeld(cur,g.joker);
 $('addDraft').disabled=g.phase==='over'||!valid;$('lay').disabled=!acting||!ready||!drafts.length;
 const canProcess=!!p.opened&&!!targetMeld&&(targetMeld.kind==='pair'?cur.length===2&&valid?.kind==='pair':cur.length>=1&&cur.length<=2)&&hand.length>cur.length;
 $('extend').disabled=!acting||!ready||!canProcess;$('extend').textContent=targetMeld?.kind==='pair'?'Çift işle':'İşle';
 $('swap').disabled=!acting||!ready||!p.opened||cur.length!==1||swapIndex(targetMeld,cur[0],g.joker)<0;
 $('discard').disabled=!acting||!ready||cur.length!==1;show('returnTile',acting&&g.taken?.seat===s&&!g.taken.used);$('returnTile').disabled=!ready||!acting;
 $('assistToggle').textContent=assistEnabled?'Yardım: Açık':'Yardım: Kapalı';$('assistToggle').setAttribute('aria-pressed',String(assistEnabled));show('autoSeries',assistEnabled);show('autoPairs',assistEnabled);
 $('reactionBar').replaceChildren(...REACTIONS.map(r=>{const b=el('button','reaction-button',r.emoji+' '+r.label);b.title=r.label;b.disabled=!ready;b.onclick=()=>send({type:'react',reaction:r.id});return b}));
 $('rackHint').textContent=g.phase==='over'?'El sona erdi.':cur.length>1?(valid?((valid.kind==='pair'?'Geçerli çift':valid.points+' puanlık per')+' · Per ayır'): 'Seçili taşlar geçerli bir per oluşturmuyor.'):drafts.length?(acting?'Hazırlanan perler korunur; seçili taşı atabilir veya perleri açabilirsin.':'Perlerin hazır; sırası gelince açabilir veya yeni per hazırlayabilirsin.'):'Taşı basılı tutup istediğin yuvaya bırak. Sıra beklerken per ayırabilirsin.';if(targetMeld&&p.opened&&!drafts.length)$('rackHint').textContent=targetMeld.kind==='pair'?'Çift işlemek için eş iki taşı, okey almak için karşılık gelen tek taşı seç.':'Seçili pere bir veya iki uygun taş işleyebilirsin.';
 if(dialog('playersDialog').open)renderPlayers();
 if(dialog('menuDialog').open)renderMenu();if(dialog('scoresDialog').open)renderScores();
}
function renderMenu(){
 if(!g||!lobby)return;const s=mySeat(lobby,transport.uid);if(!s)return;const p=g.players[s],old=$('giftTarget').value||s;
 $('menuWallet').textContent=p.balance;$('giftTarget').replaceChildren(...occupied(lobby).filter(t=>lobby.seats[t].uid===g.players[t].uid).map(t=>{const o=el('option','',g.players[t].name+(t===s?' (Kendime)':''));o.value=t;return o}));$('giftTarget').value=occupied(lobby).includes(old)&&lobby.seats[old].uid===g.players[old].uid?old:s;
 const target=$('giftTarget').value;
 $('menuItems').replaceChildren(...MENU.filter(m=>filter==='all'||m.type===filter).map(product=>{const n=el('div','menu-item');n.append(foodImage(product),el('h3','',product.name));const b=el('button','primary',product.price+' TL · Al');b.disabled=busy||!transport.connected||p.balance<product.price||g.players[target].items.length>=4;b.onclick=()=>send({type:'buy',product:product.id,target},()=>toast(product.name+' masaya geldi.'));n.append(b);return n}));
}
function renderScores(){
 if(!g)return;const current=g.result,ranking=[...SEATS].sort((a,b)=>g.players[a].score-g.players[b].score),s=mySeat(lobby,transport.uid);
 $('scoreTitle').textContent=current?.sessionOver?'Oyun bitti':current?'El tamamlandı':'Mevcut skor';
 $('resultInfo').replaceChildren();if(current){const name=current.winner?g.players[current.winner].name+' kazandı! +50 sanal TL':current.reason==='all_pairs'?'Herkes çift açtı. Bu el iptal, tekrar oynanacak.':'Son kapalı taş oynandı. Kazanan yok; eldeki taşlar puanlandı.';const final=current.sessionOver?' · Genel lider: '+g.players[ranking[0]].name:'';$('resultInfo').append(el('div','result-banner',name+final))}
 const header=el('div','score-row score-header');['Oyuncu','Bu el','Ek ceza¹','Toplam','Bakiye'].forEach(v=>header.append(el('span','',v)));
 $('scoreRows').replaceChildren(header,...ranking.map(t=>{const p=g.players[t],row=el('div','score-row');row.append(el('span','',p.name+(s===t?' (Sen)':'')),el('span','score-delta',current?String(current.deltas[t]):p.penalty?String(p.penalty):'—'),el('span','score-penalty',String(current?.penalties?.[t]??p.penalty??0)),el('span','',p.score),el('span','',p.balance+' TL'));return row}));
 $('scoreNote').textContent='¹ Ek cezalar Bu el ve Toplam puanlarına dahildir; ikinci kez eklenmez.';const penaltyHistory=g.penalties||[];show('scorePenaltyList',penaltyHistory.length>0);$('scorePenaltyList').replaceChildren(...penaltyHistory.map(x=>el('div','score-penalty-entry',x.name+' · '+x.reason+' · +'+x.points)));$('nextRound').textContent=current?.reason==='all_pairs'?'Bu eli tekrar başlat':'Sonraki eli başlat';show('nextRound',!!current&&!current.sessionOver&&lobby.owner===transport.uid);$('nextRound').disabled=busy||!transport.connected||!tableReady();
}
function render(){
 const ready=!!transport?.connected&&!busy;$('create').disabled=$('join').disabled=!ready;$('practice').disabled=!ready;$('leave').disabled=busy;
 if(!lobby){screen('home');$('homeWallet').textContent=savedBalance;return}
 if(g)renderGame();else renderLobby()
}
function scheduleBot(){clearTimeout(botTimer);botTimer=null;if(DEMO&&g&&g.phase!=='over'&&tableReady()&&g.players[g.turn]?.uid.startsWith('bot-')&&lobby.owner===transport.uid){botTimer=setTimeout(()=>transport.bot(roomCode).catch(e=>toast(e.message)),g.phase==='draw'?550:650)}}
$('create').onclick=()=>run(async()=>{const n=nameValue(),c=makeCode();await transport.create(c,n,Number($('rounds').value),savedBalance);enter(c)});
$('join').onclick=()=>run(async()=>{const n=nameValue(),c=$('code').value.trim().toUpperCase();if(!validCode(c))throw Error('8 karakterli oda kodunu yaz.');await transport.join(c,n,savedBalance);enter(c)});
$('practice').onclick=()=>run(async()=>{const n=nameValue(),c=makeCode();await transport.practice(c,n,savedBalance);enter(c)});
$('start').onclick=()=>run(()=>transport.start(roomCode));
$('drawStock').onclick=()=>send({type:'draw',source:'stock'});$('drawDiscard').onclick=()=>send({type:'draw',source:'discard'});
$('returnTile').onclick=()=>{if(confirm('Yandan alınan taş geri verilsin mi? +101 ceza alırsın.'))send({type:'return'})};
$('discard').onclick=()=>{if(selected.size===1&&!$('discard').disabled)return send({type:'discard',id:[...selected][0]},()=>selected.clear())};
$('addDraft').onclick=()=>{const ids=[...selected],m=resolveMeld(ids,g.joker);if(!m||g.phase==='over'||ids.some(id=>drafts.flat().includes(id))){toast('Geçersiz per.');return}drafts.push(ids);selected.clear();render()};
$('lay').onclick=()=>{if($('lay').disabled)return;const groups=drafts.map(a=>[...a]);return send({type:'lay',groups},()=>{selected.clear();drafts=[];render()})};
$('extend').onclick=()=>send({type:'extend',ids:[...selected],meld:selectedMeld},()=>selected.clear());
$('swap').onclick=()=>send({type:'swap',id:[...selected][0],meld:selectedMeld},()=>selected.clear());
$('sortColor').onclick=()=>setSorted(sortTiles(hand,g.joker,'color'));$('sortNumber').onclick=()=>setSorted(sortTiles(hand,g.joker,'number'));$('clear').onclick=()=>{selected.clear();drafts=[];selectedMeld=null;render()};
$('assistance').value=assistEnabled?'on':'off';$('assistance').onchange=()=>saveAssist($('assistance').value==='on');$('assistToggle').onclick=()=>saveAssist(!assistEnabled);$('autoSeries').onclick=()=>arrange('series');$('autoPairs').onclick=()=>arrange('pairs');

// Pointer capture: a tile follows the actual contact point until released.
const rack=$('rack');
function hitSlot(x,y){const hit=document.elementFromPoint(x,y)?.closest('.rack-slot');if(hit&&rack.contains(hit))return Number(hit.dataset.slot);
 const bounds=rack.getBoundingClientRect();if(x<bounds.left||x>bounds.right||y<bounds.top||y>bounds.bottom)return -1;
 let best=-1,dist=Infinity;for(const slot of rack.children){const r=slot.getBoundingClientRect(),d=Math.hypot(x-(r.left+r.width/2),y-(r.top+r.height/2));if(d<dist){dist=d;best=Number(slot.dataset.slot)}}return best
}
function markTarget(d,idx){if(d.target===idx)return;d.targetEl?.classList.remove('drop-target');d.target=idx;d.targetEl=idx>=0?rack.children[idx]:null;d.targetEl?.classList.add('drop-target')}
function moveGhost(d){if(!d.ghost)return;d.ghost.style.transform='translate3d('+(d.x-d.dx)+'px,'+(d.y-d.dy)+'px,0) rotate(-3deg) scale(1.08)';markTarget(d,hitSlot(d.x,d.y))}
function lift(d){if(drag!==d||d.active)return;d.active=true;clearTimeout(d.timer);d.source.classList.remove('held');d.source.parentElement.classList.add('drag-origin');
 const ghost=d.source.cloneNode(true);ghost.classList.remove('drafted','selected','held');ghost.classList.add('rack-ghost');ghost.removeAttribute('data-id');ghost.setAttribute('aria-hidden','true');ghost.tabIndex=-1;
 ghost.style.width=d.rect.width+'px';ghost.style.height=d.rect.height+'px';ghost.style.fontSize=getComputedStyle(d.source).fontSize;document.body.append(ghost);d.ghost=ghost;moveGhost(d)
}
function abortDrag(repaint=true){if(!drag)return;const d=drag;drag=null;clearTimeout(d.timer);d.ghost?.remove();d.targetEl?.classList.remove('drop-target');d.source?.classList.remove('held');d.source?.parentElement?.classList.remove('drag-origin');try{if(rack.hasPointerCapture?.(d.pointer))rack.releasePointerCapture(d.pointer)}catch{}if(repaint)render()}
rack.addEventListener('pointerdown',e=>{const source=e.target.closest('button[data-id]');if(!source||drag||e.button>0||!g)return;
 e.preventDefault();const rect=source.getBoundingClientRect();drag={id:source.dataset.id,source,rect,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,dx:e.clientX-rect.left,dy:e.clientY-rect.top,pointer:e.pointerId,active:false,target:-1};
 source.classList.add('held');rack.setPointerCapture?.(e.pointerId);const d=drag;d.timer=setTimeout(()=>lift(d),170)
});
rack.addEventListener('pointermove',e=>{const d=drag;if(!d||d.pointer!==e.pointerId)return;e.preventDefault();d.x=e.clientX;d.y=e.clientY;if(!d.active&&Math.hypot(d.x-d.startX,d.y-d.startY)>5)lift(d);if(d.active)moveGhost(d)});
rack.addEventListener('pointerup',e=>{const d=drag;if(!d||d.pointer!==e.pointerId)return;e.preventDefault();const active=d.active,id=d.id,target=active?hitSlot(e.clientX,e.clientY):-1;dragSuppress=Date.now()+350;
 if(active){const from=order.indexOf(id);if(from>=0&&target>=0&&target!==from){[order[from],order[target]]=[order[target],order[from]];autoGroups.clear();landedSlot=target}}
 abortDrag(false);if(!active)toggleTile(id);else render()
});
rack.addEventListener('pointercancel',()=>abortDrag());rack.addEventListener('lostpointercapture',()=>{if(drag)abortDrag()});window.addEventListener('blur',()=>abortDrag());rack.addEventListener('contextmenu',e=>e.preventDefault());
$('menuButton').onclick=()=>{renderMenu();openDialog('menuDialog')};$('giftTarget').onchange=renderMenu;
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));renderMenu()});
$('playersButton').onclick=()=>{renderPlayers();openDialog('playersDialog')};$('scoreButton').onclick=()=>{renderScores();openDialog('scoresDialog')};$('nextRound').onclick=()=>send({type:'next'},()=>closeDialog('scoresDialog'));$('backToGame').onclick=()=>closeDialog('scoresDialog');
$('help').onclick=()=>openDialog('helpDialog');document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>closeDialog(b.dataset.close));
$('leave').onclick=()=>run(async()=>{if(!lobby)return;const s=mySeat(lobby,transport.uid);if(lobby.phase==='lobby'){if(s==='s0'&&!confirm('Masayı kapatmak istiyor musun?'))return;await transport.leave(roomCode,s);reset()}else if(confirm('Masadan ayrıl? Aynı oda koduyla aynı tarayıcıdan geri girebilirsin. Oda sahibi ayrılırsa çevrim içi oyun duraklar.'))reset()});
async function copy(text){try{await navigator.clipboard.writeText(text);toast('Kopyalandı.')}catch{const a=document.createElement('textarea');a.value=text;a.style.position='fixed';a.style.opacity='0';document.body.append(a);a.select();if(document.execCommand('copy'))toast('Kopyalandı.');else prompt('Kopyala',text);a.remove()}}
$('copyCode').onclick=()=>copy(roomCode);function inviteUrl(){const u=new URL(location.href);u.searchParams.set('room',roomCode);return u.href}function shareInvite(){return copy(inviteUrl())}async function nativeInvite(){const url=inviteUrl();if(navigator.share&&!DEMO){try{await navigator.share({title:'RedSun 101 Kahvehane',text:'101 Okey masasına katıl!',url});return}catch(e){if(e.name==='AbortError')return}}return copy(url)}$('invite').onclick=shareInvite;$('gameInvite').onclick=nativeInvite;$('inviteFromPlayers').onclick=shareInvite;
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

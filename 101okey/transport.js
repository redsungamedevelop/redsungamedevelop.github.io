import {SEATS,occupied,mySeat,deal,applyAction,publicState,validCode,practiceMove,replacePlayers} from './game.js?v=20261231-r2';
const E=m=>new Error(m);
const parse=(s,f=null)=>{try{return JSON.parse(s)||f}catch{return f}};
const str=JSON.stringify;
const key=c=>'redsun101-demo:'+c;
function seatData(uid,name,balance){return {uid,name,balance:Math.max(0,Math.min(100000,Math.floor(Number(balance)||0)))}}
function lobbyData(uid,name,roundLimit,balance){return {owner:uid,createdAt:Date.now(),phase:'lobby',roundLimit, seats:{s0:seatData(uid,name,balance)}}}
function canJoin(l,uid){if(!l)throw E('Oda bulunamadı.');if(mySeat(l,uid))return mySeat(l,uid);const s=SEATS.find(s=>!l.seats?.[s]);if(!s)throw E('Oda dolu (4/4).');return s}
function createId(){return crypto.randomUUID().replaceAll('-','')}
export function localTransport(){
 const uid=sessionStorage.getItem('redsun101-demo-uid')||createId();sessionStorage.setItem('redsun101-demo-uid',uid);
 let callbacks=new Map();
 const get=c=>parse(localStorage.getItem(key(c)));
 function notify(c){for(const cb of callbacks.get(c)||[])cb(get(c))}
 window.addEventListener('storage',e=>{if(e.key?.startsWith('redsun101-demo:'))notify(e.key.slice('redsun101-demo:'.length))});
 function tx(c,fn){const change=()=>{const r=fn(get(c));if(!r)localStorage.removeItem(key(c));else localStorage.setItem(key(c),str(r));notify(c);return r};return navigator.locks?navigator.locks.request(key(c),change):Promise.resolve().then(change)}
 return {uid,mode:'demo',connected:true,onConnection(cb){cb(true)},async getLobby(c){return get(c)?.lobby||null},
 async create(c,name,limit,balance){await tx(c,r=>{if(r)throw E('Kod zaten kullanılıyor. Tekrar dene.');return {lobby:lobbyData(uid,name,limit,balance)}})},
 async join(c,name,balance){await tx(c,r=>{const s=canJoin(r?.lobby,uid);if(!mySeat(r.lobby,uid)){r.lobby.seats[s]=seatData(uid,name,balance);if(r.game)r.game=replacePlayers(r.game,r.lobby)}return r})},
 subscribe(c,onLobby,onGame,onHand,onError,onPresence=()=>{}){
  const conn=createId(), cb=r=>{onLobby(r?.lobby||null);if(!r)return;const s=mySeat(r.lobby,uid);onPresence(r.presence||{});if(r.game&&s){onGame(publicState(r.game));onHand({version:r.game.version,ids:r.game.hands[s]})}};
  if(!callbacks.has(c))callbacks.set(c,new Set());callbacks.get(c).add(cb);cb(get(c));
  tx(c,r=>{if(r&&mySeat(r.lobby,uid)){r.presence||={};r.presence[uid]||={};r.presence[uid][conn]=true}return r}).catch(()=>{});
  return ()=>{callbacks.get(c)?.delete(cb);tx(c,r=>{if(r?.presence?.[uid]){delete r.presence[uid][conn];if(!Object.keys(r.presence[uid]).length)delete r.presence[uid]}return r}).catch(()=>{})}
 },
 async start(c){await tx(c,r=>{if(!r||r.lobby.owner!==uid||r.lobby.phase!=='lobby')throw E('Başlatma yetkin yok.');r.game=deal(r.lobby);r.lobby.phase='playing';return r})},
 async command(c,action){await tx(c,r=>{if(!r?.game)throw E('Oyun başlamadı.');const s=mySeat(r.lobby,uid);if(!s)throw E('Odada değilsin.');r.game=applyAction(r.game,s,action,r.lobby);return r})},
 async leave(c,seat){await tx(c,r=>{if(!r)return r;const owner=r.lobby.owner===uid;if(owner&&seat==='s0'&&r.lobby.phase==='lobby')return null;if(seat!=='s0'&&(owner||(r.lobby.phase==='lobby'&&r.lobby.seats[seat]?.uid===uid))){const old=r.lobby.seats[seat]?.uid;delete r.lobby.seats[seat];if(old&&r.presence)delete r.presence[old]}return r})},
 // Test/demo helper: load a practice room with three artificial players. They play simple automatic turns.
 async practice(c,name,balance){await tx(c,r=>{if(r)throw E('Kod çakıştı.');const l=lobbyData(uid,name,3,balance);['Ayşe','Mehmet','Zeynep'].forEach((n,i)=>l.seats[SEATS[i+1]]=seatData('bot-'+i,n,100));l.phase='playing';return {lobby:l,game:deal(l)}})},
 async bot(c){await tx(c,r=>{const g=r?.game;if(!g||g.result||occupied(r.lobby).length!==4||!r.lobby.seats[g.turn]?.uid.startsWith('bot-')||r.lobby.owner!==uid)return r;
  const s=g.turn,a=practiceMove(g);if(a)r.game=applyAction(g,s,{...a,turnId:g.turnId},r.lobby);return r})}
 }
}
export async function firebaseTransport(config){
 const base='https://www.gstatic.com/firebasejs/10.14.1/';
 const [app,auth,db]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
 const a=app.initializeApp(config),au=auth.getAuth(a);
 // Persistent anonymous identity on this browser enables a saved wallet and re-entry.
 await auth.setPersistence(au,auth.browserLocalPersistence);
 await new Promise((res,rej)=>{let unsub=auth.onAuthStateChanged(au,()=>{unsub();res()},rej)});
 if(!au.currentUser)await auth.signInAnonymously(au);
 const uid=au.currentUser.uid,database=db.getDatabase(a);
 const ref=(c,p='')=>db.ref(database,'okey101Rooms/'+c+(p?'/'+p:''));
 const get=async(c,p)=>(await db.get(ref(c,p))).val();
 let currentCode=null,hostUnsub=null,hostLock=false,queued=false,hostLobby=null,pending=new Map(),receiptUnsub=null,presencePath=null,presenceJob=null;
 async function markPresence(){const path=presencePath;if(!path||!transport.connected||presenceJob?.path===path)return;const job={path};presenceJob=job;try{await db.onDisconnect(path).remove();if(presencePath!==path){await db.onDisconnect(path).cancel();return}await db.set(path,true)}catch(e){console.warn('presence',e)}finally{if(presenceJob===job)presenceJob=null}}
 function clearPresence(){const path=presencePath;presencePath=null;if(path){db.remove(path).catch(()=>{});db.onDisconnect(path).cancel().catch(()=>{})}}
 function clearHost(){hostUnsub?.();hostUnsub=null;hostLobby=null;queued=false}
 const transport={uid,mode:'online',connected:false,
 onConnection(cb){return db.onValue(db.ref(database,'.info/connected'),s=>{transport.connected=!!s.val();cb(transport.connected);if(transport.connected){markPresence();if(hostLobby)drain(currentCode)}})},
 async getLobby(c){return get(c,'lobby')},
 async create(c,name,limit,balance){const l=lobbyData(uid,name,limit,balance);l.createdAt=db.serverTimestamp();await db.set(ref(c,'lobby'),l)},
 async join(c,name,balance){for(let i=0;i<5;i++){const l=await get(c,'lobby'),s=canJoin(l,uid);if(mySeat(l,uid))return;try{await db.set(ref(c,'lobby/seats/'+s),seatData(uid,name,balance));return}catch(e){const latest=await get(c,'lobby');canJoin(latest,uid);if(!latest.seats[s]||i===4)throw e}}},
 subscribe(c,onLobby,onGame,onHand,onError,onPresence=()=>{}){
    currentCode=c;clearHost();clearPresence();const subs=[];let gameSubscribed=false,presenceSubscribed=false;
    const subscribePlaying=()=>{if(gameSubscribed)return;gameSubscribed=true;
      subs.push(db.onValue(ref(c,'public'),s=>{const v=parse(s.val());if(v)onGame(v)},onError));
      subs.push(db.onValue(ref(c,'hands/'+uid),s=>{const v=parse(s.val());if(v)onHand(v)},onError));
      receiptUnsub=db.onValue(ref(c,'receipts/'+uid),s=>{const x=parse(s.val());if(!x)return;const p=pending.get(x.id);if(p){pending.delete(x.id);clearTimeout(p.timer);x.ok?p.resolve(x.version):p.reject(E(x.error||'İşlem başarısız.'))}},onError);subs.push(receiptUnsub)
    };
    subs.push(db.onValue(ref(c,'lobby'),s=>{const l=s.val();onLobby(l);if(c!==currentCode||!l||!mySeat(l,uid))return;
      if(!presenceSubscribed){presenceSubscribed=true;presencePath=ref(c,'presence/'+uid+'/'+createId());subs.push(db.onValue(ref(c,'presence'),s=>onPresence(s.val()||{}),e=>console.warn('presence',e)));markPresence()}
      if(l.phase==='playing')subscribePlaying();
      if(l.owner===uid&&l.phase==='playing'){hostLobby=l;if(!hostUnsub)hostUnsub=db.onValue(ref(c,'commands'),()=>drain(c),onError);drain(c)}
    },onError));return ()=>{subs.forEach(f=>f());clearHost();clearPresence();currentCode=null;for(const p of pending.values()){clearTimeout(p.timer);p.reject(E('Odadan ayrıldın.'))}pending.clear()}
 },
 async start(c){const l=await get(c,'lobby');if(!l||l.owner!==uid||l.phase!=='lobby'||occupied(l).length!==4)throw E('Başlatmak için 4 oyuncu gerekli.');
   const g=deal(l);await db.update(ref(c),{...snapshotWrites(g,l),'lobby/phase':'playing'});
 },
 async command(c,action){
  if(!transport.connected)throw E('Bağlantın yok.');const id=createId(),cmd={id,action,at:Date.now()};
  const promise=new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(E('İşlem yanıtı gelmedi. Oda sahibi bağlantısını kontrol etsin.'))},18000);pending.set(id,{resolve,reject,timer})});
  db.set(ref(c,'commands/'+uid+'/'+id),str(cmd)).catch(e=>{const p=pending.get(id);if(p){pending.delete(id);clearTimeout(p.timer);p.reject(e)}});return promise
 },
 async leave(c,seat){const l=await get(c,'lobby');if(!l)return;const owner=l.owner===uid;if(owner&&seat==='s0'&&l.phase==='lobby'){await db.remove(ref(c,'lobby'));return}if(seat!=='s0'&&(owner||(l.phase==='lobby'&&l.seats[seat]?.uid===uid)))await db.remove(ref(c,'lobby/seats/'+seat))}
 };
 function snapshotWrites(g,l){const w={private:str(g),public:str(publicState(g))};for(const s of occupied(l)){if(l.seats[s].uid===g.players[s].uid)w['hands/'+g.players[s].uid]=str({version:g.version,ids:g.hands[s]})}return w}
 async function syncPlayers(c,l,g){if(!g||!l)return g;const next=replacePlayers(g,l);if(next===g)return g;const w=snapshotWrites(next,l),active=new Set(occupied(l).map(s=>l.seats[s].uid));for(const s of SEATS){const former=g.players[s].uid;if(former!==next.players[s].uid&&!active.has(former))w['hands/'+former]=null}await db.update(ref(c),w);return next}
 async function drain(c){
  if(!hostLobby||!c||c!==currentCode||!transport.connected)return;
  if(hostLock){queued=true;return}hostLock=true;
  const process=async()=>{
   do{
    queued=false;if(c!==currentCode||!hostLobby||!transport.connected)break;
    const liveLobby=await get(c,'lobby');await syncPlayers(c,liveLobby,parse(await get(c,'private')));
    const commands=await get(c,'commands')||{},items=[];
    for(const [u,vals] of Object.entries(commands))for(const [id,value] of Object.entries(vals||{})){const parsed=parse(value);items.push({u,id,parsed})}
    items.sort((a,b)=>(Number(a.parsed?.at)||0)-(Number(b.parsed?.at)||0)||a.id.localeCompare(b.id));
    if(!items.length)break;
    for(const item of items){if(c!==currentCode||!transport.connected)break;
     const {u,id,parsed}=item;const l=await get(c,'lobby'),seat=mySeat(l,u),g=await syncPlayers(c,l,parse(await get(c,'private')));let result,updates={};
     if(parsed?.id!==id||!seat||!g){result={id,ok:false,error:'Geçersiz komut.'}}
     else try{const next=applyAction(g,seat,parsed.action,l);updates=snapshotWrites(next,l);result={id,ok:true,version:next.version}}
     catch(e){result={id,ok:false,error:e.message||'Geçersiz hareket.'}}
     updates['commands/'+u+'/'+id]=null;updates['receipts/'+u]=str(result);
     await db.update(ref(c),updates)
    }
   }while(queued)
  };
  try{if(navigator.locks)await navigator.locks.request('redsun101-host-'+c,process);else await process()}catch(e){console.error('host queue',e);if(c===currentCode&&transport.connected)setTimeout(()=>drain(c),1500)}finally{hostLock=false;if(queued&&currentCode)setTimeout(()=>drain(currentCode),0)}
 }
 return transport
}

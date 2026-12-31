import {SEATS,occupied,mySeat,lobbyData,seatData,joinSeat,changeSeat,canStart,newMatch,applyShot,expireTurn,botShot,validCode,cleanupDue} from './game.js?v=1';
export const ROOMS='footballRooms',INDEX='footballCleanupIndex',SWEEP_MS=300000,IDLE_MS=900000;
const str=JSON.stringify,parse=v=>{try{return typeof v==='string'?JSON.parse(v):v||null}catch{return null}},id=()=>crypto.randomUUID().replaceAll('-',''),E=s=>new Error(s);
const path=(c,p='')=>ROOMS+'/'+c+(p?'/'+p:'');
export function activityWrites(c,t,{uid=null,conn=null,present=null}={}){
 const w={[path(c,'activityAt')]:t,[INDEX+'/'+c]:t};
 if(uid&&conn&&present!==null)w[path(c,'presence/'+uid+'/'+conn)]=present?true:null;return w
}
export function connectedSeats(l,presence,own=null){return occupied(l).every(s=>{const u=l.seats[s].uid;return u===own||u.startsWith('bot-')||Object.values(presence?.[u]||{}).some(Boolean)})}
const key=c=>'redsun-football-demo:'+c;
// Local demo and same-origin multi-tab transport, no Firebase calls.
export function localTransport(){
 const uid=sessionStorage.getItem('redsun-football-demo-uid')||id();sessionStorage.setItem('redsun-football-demo-uid',uid);
 const listeners=new Map();const read=c=>parse(localStorage.getItem(key(c)));
 function notify(c){for(const f of listeners.get(c)||[])f(read(c))}
 window.addEventListener('storage',e=>{if(e.key?.startsWith('redsun-football-demo:'))notify(e.key.slice('redsun-football-demo:'.length))});
 const tx=(c,fn)=>{const go=()=>{const n=fn(read(c));if(n)localStorage.setItem(key(c),str(n));else localStorage.removeItem(key(c));notify(c);return n};return navigator.locks?navigator.locks.request(key(c),go):Promise.resolve().then(go)};
 const check=r=>{if(!r)throw E('Oda bulunamadı.');return r};
 return {uid,mode:'demo',connected:true,now:()=>Date.now(),onConnection(cb){cb(true)},getLobby:async c=>read(c)?.lobby||null,
 async create(c,name,min){await tx(c,r=>{if(r)throw E('Oda kodu çakıştı.');return {lobby:lobbyData(uid,name,min),activityAt:Date.now()}})},
 async join(c,name){await tx(c,r=>{check(r);const s=joinSeat(r.lobby,uid);if(!mySeat(r.lobby,uid))r.lobby.seats[s]=seatData(uid,name);r.activityAt=Date.now();return r})},
 async choose(c,team,ready){await tx(c,r=>{check(r);const s=mySeat(r.lobby,uid);r.lobby.seats[s]=changeSeat(r.lobby,uid,team,ready);return r})},
 async start(c){await tx(c,r=>{check(r);if(r.lobby.owner!==uid)throw E('Masayı kuran başlatabilir.');if(!connectedSeats(r.lobby,r.presence,uid))throw E('Oyuncu bağlantısı bekleniyor.');r.match=newMatch(r.lobby);r.lobby.phase='playing';return r})},
 async shoot(c,command){await tx(c,r=>{check(r);r.match=applyShot(r.match,uid,command);return r})},
 async tick(c){await tx(c,r=>{if(!r?.match||r.lobby.owner!==uid||r.match.status!=='playing')return r;const now=Date.now(),g=r.match;let n=expireTurn(g,now);if(n===g&&g.players[g.turnSeat].uid.startsWith('bot-')&&now>=g.turnAt+700&&now<g.deadline){n=applyShot(g,g.players[g.turnSeat].uid,{seq:g.seq,shot:botShot(g)},now)}if(n===g)return r;r.match=n;if(n.status==='finished')r.lobby.phase='finished';return r})},
 async practice(c,name,min){await tx(c,r=>{if(r)throw E('Kod çakıştı.');const l=lobbyData(uid,name,min);l.seats.s0.team='blue';l.seats.s1={uid:'bot-red',name:'Deneme rakibi',team:'red',ready:true};const match=newMatch(l);l.phase='playing';return {lobby:l,match,activityAt:Date.now(),practice:true}})},
 subscribe(c,cbLobby,cbMatch,cbPresence,cbError){const conn=id();const cb=r=>{cbLobby(r?.lobby||null);if(r){cbPresence(r.presence||{});if(r.match)cbMatch(r.match)}};
  if(!listeners.has(c))listeners.set(c,new Set());listeners.get(c).add(cb);cb(read(c));
  tx(c,r=>{if(r&&mySeat(r.lobby,uid)){r.presence||={};r.presence[uid]||={};r.presence[uid][conn]=true;r.activityAt=Date.now()}return r}).catch(cbError);
  return ()=>{listeners.get(c)?.delete(cb);tx(c,r=>{if(r?.presence?.[uid]){delete r.presence[uid][conn];if(!Object.keys(r.presence[uid]).length)delete r.presence[uid];r.activityAt=Date.now()}return r}).catch(()=>{})}
 },
 async leave(c,s){await tx(c,r=>{if(!r)return null;if(r.practice&&r.lobby.owner===uid)return null;if(r.lobby.phase==='lobby'&&r.lobby.owner===uid&&s==='s0')return null;if(r.lobby.phase==='lobby'&&s!=='s0'&&(r.lobby.owner===uid||r.lobby.seats[s]?.uid===uid)){delete r.lobby.seats[s]}return r})}
 }
}
export async function onlineTransport(config){
 const base='https://www.gstatic.com/firebasejs/10.14.1/';
 const [app,auth,db]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
 const a=app.initializeApp(config),au=auth.getAuth(a);await auth.setPersistence(au,auth.browserLocalPersistence);
 await new Promise((res,rej)=>{const off=auth.onAuthStateChanged(au,()=>{off();res()},rej)});
 if(!au.currentUser)await auth.signInAnonymously(au);
 const uid=au.currentUser.uid,database=db.getDatabase(a),root=db.ref(database),ref=(c,p='')=>db.ref(database,path(c,p)),index=db.ref(database,INDEX);
 const get=async(c,p)=>(await db.get(ref(c,p))).val(),stamp=()=>db.serverTimestamp();
 let offset=0,epoch=0,current=null,roomSession=null,presenceChain=Promise.resolve(),hostLobby=null,hostMatch=null,hostOff=null,hostBusy=false,queued=false,lastSweep=0,sweeping=false;
 const pending=new Map(),now=()=>Date.now()+offset;
 const touch=c=>db.update(root,activityWrites(c,stamp()));
 const pw=(s,active)=>activityWrites(s.code,stamp(),{uid,conn:s.conn,present:active});
 const serial=fn=>{const p=presenceChain.catch(()=>{}).then(fn);presenceChain=p.catch(e=>console.warn('presence',e));return p};
 // Schedule only the per-connection removal. Cross-room server timestamp writes
 // at onDisconnect registration can be denied by the existing football rules.
 const presenceRef=s=>ref(s.code,'presence/'+uid+'/'+s.conn);
 const cancel=s=>db.onDisconnect(presenceRef(s)).cancel();
 function mark(){
  const s=roomSession;if(!s||!transport.connected||s.ready)return;
  if(s.marking)return s.pending;
  s.marking=true;s.error=null;const generation=epoch;
  s.pending=serial(async()=>{
   if(s!==roomSession||!transport.connected||epoch!==generation)return;
   await db.onDisconnect(presenceRef(s)).remove();
   if(s!==roomSession||!transport.connected||epoch!==generation){if(transport.connected&&epoch===generation)await cancel(s);return}
   await db.update(root,pw(s,true));
   if(s===roomSession&&transport.connected&&epoch===generation){s.ready=true;if(hostLobby)pump(s.code)}
  }).catch(e=>{s.error=e;console.warn('presence registration',e);if(s===roomSession&&transport.connected)setTimeout(()=>{if(s===roomSession)mark()},3000)}).finally(()=>{s.marking=false;s.pending=null;if(s===roomSession&&transport.connected&&epoch!==generation)mark()});
  return s.pending
 }
 function release(){
  const s=roomSession;roomSession=null;if(!s)return;
  serial(async()=>{if(!transport.connected)return;try{
   try{await db.update(root,pw(s,false))}catch(e){await db.remove(presenceRef(s))}
   await cancel(s)
  }catch(e){console.warn('presence release',e)}}).catch(()=>{})
 }
 async function sweep(){
  if(!transport.connected||sweeping||Date.now()-lastSweep<SWEEP_MS)return;sweeping=true;lastSweep=Date.now();
  try{
   const k='redsun-football-sweep:'+config.projectId;try{if(Date.now()-Number(localStorage.getItem(k)||0)<SWEEP_MS)return;localStorage.setItem(k,String(Date.now()))}catch{}
   const query=db.query(index,db.orderByValue(),db.endAt(now()-IDLE_MS-15000),db.limitToFirst(25));
   const list=(await db.get(query)).val()||{};
   for(const c of Object.keys(list)){if(!transport.connected)break;if(!validCode(c)||c===current)continue;try{await db.remove(ref(c))}catch{}try{await db.remove(db.ref(database,INDEX+'/'+c))}catch{}}
  }catch(e){console.warn('football cleanup',e)}finally{sweeping=false}
 }
 function maintain(){if(!transport.connected)return;const s=roomSession;if(s){if(!s.ready)mark();else serial(()=>s===roomSession&&transport.connected?touch(s.code):null).catch(()=>{})}sweep()}
 function stopHost(){hostOff?.();hostOff=null;hostLobby=null;hostMatch=null;queued=false}
 async function ready(c){
  if(!transport.connected)throw E('Bağlantın yok.');
  const s=roomSession;
  if(s?.code!==c)throw E('Masa bağlantısı hazırlanıyor. Tekrar dene.');
  if(!s.ready){
   let timer;
   try{await Promise.race([mark(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(E('Masa bağlantısı zaman aşımına uğradı. Tekrar dene.')),8000)})])}finally{clearTimeout(timer)}
  }
  if(roomSession!==s||!transport.connected)throw E('Masa bağlantısı kesildi.');
  if(!s.ready)throw s.error||E('Masa bağlantısı hazırlanıyor. Tekrar dene.')
 }
 async function pump(c){
  if(c!==current||!hostLobby||!transport.connected||!roomSession?.ready)return;if(hostBusy){queued=true;return}hostBusy=true;
  const process=async()=>{
   do{queued=false;if(c!==current||!transport.connected||!hostLobby)break;
    const l=await get(c,'lobby');if(!l||l.owner!==uid||l.phase!=='playing')break;
    let g=parse(await get(c,'match'));if(!g)break;
    const commands=await get(c,'commands')||{},entries=[];
    for(const [u,items] of Object.entries(commands))for(const [token,raw] of Object.entries(items||{}))entries.push({u,token,cmd:parse(raw)});
    entries.sort((x,y)=>(Number(x.cmd?.at)||0)-(Number(y.cmd?.at)||0)||x.token.localeCompare(y.token));
    for(const {u,token,cmd} of entries){
      if(c!==current||!transport.connected)break;
      const writes={['commands/'+u+'/'+token]:null};let receipt;
      try{if(cmd?.id!==token||!mySeat(l,u))throw E('Geçersiz komut.');
       g=applyShot(g,u,cmd,now());writes.match=str(g);receipt={id:token,ok:true,seq:g.seq}
      }catch(e){receipt={id:token,ok:false,error:e.message||'Hamle geçersiz.'}}
      writes['receipts/'+u]=str(receipt);await db.update(ref(c),writes)
    }
    if(c!==current||!transport.connected)break;
    const n=expireTurn(g,now());if(n!==g){const writes={match:str(n)};if(n.status==='finished')writes['lobby/phase']='finished';await db.update(ref(c),writes)}
   }while(queued)
  };
  try{if(navigator.locks)await navigator.locks.request('redsun-football-host:'+c,process);else await process()}catch(e){console.warn('football host',e);if(c===current&&transport.connected)setTimeout(()=>pump(c),1200)}finally{hostBusy=false;if(queued&&current)setTimeout(()=>pump(current),0)}
 }
 const transport={uid,mode:'online',connected:false,now,
 onConnection(cb){
  const off1=db.onValue(db.ref(database,'.info/serverTimeOffset'),s=>{offset=Number(s.val())||0});
  const off2=db.onValue(db.ref(database,'.info/connected'),s=>{const on=!!s.val();if(on!==transport.connected)epoch++;transport.connected=on;if(!on&&roomSession)roomSession.ready=false;cb(on);if(on){mark();sweep();if(hostLobby)pump(current)}});
  const timer=setInterval(maintain,SWEEP_MS);const visible=()=>{if(document.visibilityState==='visible')maintain()};document.addEventListener('visibilitychange',visible);
  return ()=>{off1();off2();clearInterval(timer);document.removeEventListener('visibilitychange',visible)}
 },
 async getLobby(c){return get(c,'lobby')},
 async create(c,name,min){const l=lobbyData(uid,name,min);l.createdAt=stamp();await db.update(root,{[path(c,'lobby')]:l,...activityWrites(c,stamp())})},
 async join(c,name){for(let i=0;i<4;i++){const l=await get(c,'lobby'),s=joinSeat(l,uid);if(mySeat(l,uid)){await touch(c);return}try{await db.update(root,{[path(c,'lobby/seats/'+s)]:seatData(uid,name),...activityWrites(c,stamp())});return}catch(e){const n=await get(c,'lobby');joinSeat(n,uid);if(i===3||!n?.seats?.[s])throw e}}},
 async choose(c,team,readyFlag){await ready(c);const l=await get(c,'lobby'),s=mySeat(l,uid),p=changeSeat(l,uid,team,readyFlag);await db.set(ref(c,'lobby/seats/'+s),p)},
 async start(c){await ready(c);const l=await get(c,'lobby'),presence=await get(c,'presence');if(l?.owner!==uid||!canStart(l)||!connectedSeats(l,presence,uid))throw E('Her iki taraf ve tüm misafirler hazır olmalı.');const g=newMatch(l,now());await db.update(ref(c),{match:str(g),'lobby/phase':'playing'})},
 async shoot(c,command){await ready(c);const token=id(),cmd={...command,id:token,at:now()};const p=new Promise((res,rej)=>{const timer=setTimeout(()=>{pending.delete(token);rej(E('Yanıt gelmedi. Oda sahibinin bağlantısını kontrol et.'))},15000);pending.set(token,{res,rej,timer})});
  db.set(ref(c,'commands/'+uid+'/'+token),str(cmd)).catch(e=>{const v=pending.get(token);if(v){pending.delete(token);clearTimeout(v.timer);v.rej(e)}});return p
 },
 async tick(c){if(c===current&&hostLobby&&hostMatch?.status==='playing'&&now()>=Math.min(hostMatch.endAt,hostMatch.deadline)&&now()>=hostMatch.turnAt)pump(c)},
 subscribe(c,cbLobby,cbMatch,cbPresence,cbError){
  current=c;stopHost();release();let playing=false,presenceListening=false;const off=[];
  off.push(db.onValue(ref(c,'lobby'),snap=>{
   const l=snap.val();cbLobby(l);if(current!==c||!l||!mySeat(l,uid))return;
   if(!presenceListening){presenceListening=true;roomSession={code:c,conn:id(),ready:false,marking:false};off.push(db.onValue(ref(c,'presence'),s=>cbPresence(s.val()||{}),cbError));mark()}
   if(l.phase!=='lobby'&&!playing){playing=true;off.push(db.onValue(ref(c,'match'),s=>{const m=parse(s.val());if(m){hostMatch=m;cbMatch(m)}},cbError));off.push(db.onValue(ref(c,'receipts/'+uid),s=>{const r=parse(s.val()),p=pending.get(r?.id);if(p){pending.delete(r.id);clearTimeout(p.timer);r.ok?p.res(r.seq):p.rej(E(r.error||'Hamle reddedildi.'))}},cbError))}
   if(l.owner===uid&&l.phase==='playing'){hostLobby=l;if(!hostOff)hostOff=db.onValue(ref(c,'commands'),()=>pump(c),cbError);pump(c)}
   else if(l.phase==='finished'){hostOff?.();hostOff=null;hostLobby=null}
  },cbError));
  return ()=>{off.forEach(f=>f());stopHost();release();current=null;for(const p of pending.values()){clearTimeout(p.timer);p.rej(E('Masadan ayrıldın.'))}pending.clear()}
 },
 async leave(c,s){const l=await get(c,'lobby');if(!l||l.phase!=='lobby')return;if(s==='s0'&&l.owner===uid){await db.remove(ref(c,'lobby'));await db.remove(ref(c));await db.remove(db.ref(database,INDEX+'/'+c)).catch(()=>{});return}if(s!=='s0'&&(l.owner===uid||l.seats[s]?.uid===uid))await db.remove(ref(c,'lobby/seats/'+s))}
 };
 return transport
}

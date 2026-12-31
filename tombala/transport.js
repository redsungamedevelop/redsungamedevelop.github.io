import {SEATS,occupied,ownSeat,player,lobby,canStart,newMatch,act,advance,allVoted,nextDeclaration,onTable,numbers,online,validCode} from './game.js?v=2';
export const ROOMS='tombalaV2Rooms',INDEX='tombalaV2CleanupIndex',SWEEP=300000,IDLE=900000;
const id=()=>crypto.randomUUID().replaceAll('-',''),parse=v=>{try{return typeof v==='string'?JSON.parse(v):v??null}catch{return null}},err=s=>Error(s),path=(c,p='')=>ROOMS+'/'+c+(p?'/'+p:'');
export const writes=(c,t,u,k,active)=>({[path(c,'activityAt')]:t,[INDEX+'/'+c]:t,...(u&&k?{[path(c,'presence/'+u+'/'+k)]:active?true:null}:{})});
function seatFor(l,uid){if(!l)throw err('Oda bulunamadı.');const own=ownSeat(l,uid);if(own)return own;if(l.phase!=='lobby')throw err('Oyun zaten başladı.');const s=SEATS.find(s=>!l.seats[s]);if(!s)throw err('Masa dolu (6/6).');return s}
export function demoTransport(){
 const uid=sessionStorage.getItem('redsun-tombala-v2-demo-uid')||id();sessionStorage.setItem('redsun-tombala-v2-demo-uid',uid);
 const k=c=>'redsun-tombala-v2-demo:'+c,subs=new Map,read=c=>parse(localStorage.getItem(k(c)));
 const notice=c=>{for(const f of subs.get(c)||[])f(read(c))};
 window.addEventListener('storage',e=>{if(e.key?.startsWith('redsun-tombala-v2-demo:'))notice(e.key.split(':').at(-1))});
 const tx=(c,fn)=>{const go=()=>{const n=fn(read(c));if(n)localStorage.setItem(k(c),JSON.stringify(n));else localStorage.removeItem(k(c));notice(c);return n};return navigator.locks?navigator.locks.request(k(c),go):Promise.resolve().then(go)};
 const check=r=>{if(!r)throw err('Oda bulunamadı.');return r};
 const t={uid,mode:'demo',connected:true,now:()=>Date.now(),onConnection(cb){cb(true)},
 getLobby:async c=>read(c)?.lobby||null,
 async create(c,name,bot=false){await tx(c,r=>{if(r)throw err('Oda kodu çakıştı.');const l=lobby(uid,name);if(bot)l.seats.s1={...player('bot','Deneme rakibi',l.cards.s1),ready:true};return {lobby:l,presence:bot?{bot:{bot:true}}:{},activityAt:Date.now()}})},
 async join(c,name){await tx(c,r=>{check(r);const s=seatFor(r.lobby,uid);if(!ownSeat(r.lobby,uid))r.lobby.seats[s]=player(uid,name,r.lobby.cards[s]);return r})},
 async ready(c,value){await tx(c,r=>{check(r);if(r.lobby.phase!=='lobby')throw err('Oyun başladı.');r.lobby.seats[ownSeat(r.lobby,uid)].ready=value;return r})},
 async start(c){await tx(c,r=>{check(r);if(r.lobby.owner!==uid||!canStart(r.lobby)||!occupied(r.lobby).every(s=>online(r.presence,r.lobby.seats[s].uid)))throw err('En az iki oyuncu ve herkes hazır olmalı.');r.match=newMatch(r.lobby);r.lobby.phase='playing';return r})},
 async send(c,cmd){await tx(c,r=>{check(r);r.match=act(r.lobby,r.match,uid,cmd);return finish(r)})},
 async tick(c){const r=read(c);if(!r?.match||r.lobby.owner!==uid||r.match.status!=='playing')return;const bot=r.lobby.seats.s1?.uid==='bot',m=r.match,botDue=bot&&Date.now()>=m.deadline-8000&&(onTable(m).some(n=>numbers(r.lobby.seats.s1.card).includes(n))||nextDeclaration(r.lobby,m,'s1')||(m.votes.s0&&!m.votes.s1));if(!botDue&&Date.now()<m.deadline&&!allVoted(r.lobby,m))return;
 await tx(c,r=>{if(!r?.match||r.lobby.owner!==uid)return r;let m=r.match;if(bot){const b=r.lobby.seats.s1.card;if(Date.now()>=m.deadline-8000){for(const n of onTable(m))if(numbers(b).includes(n))m=act(r.lobby,m,'bot',{type:'claim',number:n});const stage=nextDeclaration(r.lobby,m,'s1');if(stage)m=act(r.lobby,m,'bot',{type:'declare',stage});if(m.votes.s0)m=act(r.lobby,m,'bot',{type:'vote',seq:m.seq})}}r.match=advance(r.lobby,m);return finish(r)})},
 subscribe(c,cb,fail){const conn=id();const f=r=>cb(r?.lobby||null,r?.match||null,r?.presence||{});if(!subs.has(c))subs.set(c,new Set());subs.get(c).add(f);f(read(c));tx(c,r=>{if(r){r.presence||={};r.presence[uid]||={};r.presence[uid][conn]=true}return r}).catch(fail);return ()=>{subs.get(c)?.delete(f);tx(c,r=>{if(r?.presence?.[uid])delete r.presence[uid][conn];return r}).catch(()=>{})}},
 async leave(c){await tx(c,r=>{if(!r)return null;const s=ownSeat(r.lobby,uid);if(r.lobby.phase==='lobby'){if(r.lobby.owner===uid)return null;delete r.lobby.seats[s]}return r})}
 };function finish(r){if(r.match?.status==='finished')r.lobby.phase='finished';return r}return t
}
export async function onlineTransport(config){
 const base='https://www.gstatic.com/firebasejs/10.14.1/';
 const [app,auth,db]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
 const a=app.initializeApp(config),au=auth.getAuth(a);await auth.setPersistence(au,auth.browserLocalPersistence);await new Promise((res,rej)=>{const off=auth.onAuthStateChanged(au,()=>{off();res()},rej)});if(!au.currentUser)await auth.signInAnonymously(au);
 const uid=au.currentUser.uid,database=db.getDatabase(a),root=db.ref(database),ref=(c,p='')=>db.ref(database,path(c,p)),idx=db.ref(database,INDEX),stamp=()=>db.serverTimestamp(),get=async(c,p)=>(await db.get(ref(c,p))).val();
 let offset=0,epoch=0,session=null,chain=Promise.resolve(),current=null,lastSweep=0,sweeping=false,hostBusy=false,queued=false;
 const now=()=>Date.now()+offset,serial=fn=>{const p=chain.catch(()=>{}).then(fn);chain=p.catch(()=>{});return p};
 const connRef=s=>ref(s.code,'presence/'+uid+'/'+s.conn),touch=c=>db.update(root,writes(c,stamp()));
 function mark(s){
  if(!s||s!==session||!t.connected||s.ready)return Promise.resolve();if(s.pending)return s.pending;
  const gen=epoch;s.error=null;
  s.pending=serial(async()=>{if(s!==session||!t.connected||epoch!==gen)return;
   await db.onDisconnect(connRef(s)).remove();
   if(s!==session||!t.connected||epoch!==gen){if(t.connected&&epoch===gen)await db.onDisconnect(connRef(s)).cancel();return}
   await db.update(root,writes(s.code,stamp(),uid,s.conn,true));
   if(s===session&&t.connected&&epoch===gen){s.ready=true;s.notify();if(current)pump(current)}
  }).catch(e=>{s.error=e;s.fail(e);if(s===session&&t.connected)setTimeout(()=>mark(s),4000)}).finally(()=>{s.pending=null;if(s===session&&t.connected&&epoch!==gen)mark(s)});
  return s.pending
 }
 function release(){const s=session;session=null;if(!s)return;serial(async()=>{if(!t.connected)return;try{await db.update(root,writes(s.code,stamp(),uid,s.conn,false))}catch(e){await db.remove(connRef(s))}await db.onDisconnect(connRef(s)).cancel()}).catch(e=>console.warn('presence release',e))}
 async function ensure(c){const s=session;if(!t.connected)throw err('Bağlantı bekleniyor.');if(s?.code!==c)throw err('Masa bağlantısı hazırlanıyor.');if(!s.ready){let timer;try{await Promise.race([mark(s),new Promise((_,reject)=>timer=setTimeout(()=>reject(err('Bağlantı zaman aşımı.')),8000))])}finally{clearTimeout(timer)}}if(s!==session||!s.ready||!t.connected)throw s.error||err('Masa bağlantısı hazırlanıyor.')}
 async function sweep(){if(!t.connected||sweeping||Date.now()-lastSweep<SWEEP)return;sweeping=true;lastSweep=Date.now();
  try{const key='redsun-tombala-v2-sweep';if(Date.now()-Number(localStorage.getItem(key)||0)<SWEEP)return;localStorage.setItem(key,String(Date.now()));const q=db.query(idx,db.orderByValue(),db.endAt(now()-IDLE-15000),db.limitToFirst(25)),list=(await db.get(q)).val()||{};for(const c of Object.keys(list)){if(!t.connected)break;if(!validCode(c)||c===session?.code)continue;try{await db.remove(ref(c))}catch{}try{await db.remove(db.ref(database,INDEX+'/'+c))}catch{}}}catch(e){console.warn('tombala cleanup',e)}finally{sweeping=false}
 }
 async function pump(ctx){
  if(ctx!==current||!t.connected||!session?.ready||!ctx.match||ctx.lobby?.owner!==uid||ctx.lobby.phase!=='playing')return;
  if(hostBusy){queued=true;return}hostBusy=true;
  try{
   do{queued=false;if(ctx!==current||!t.connected||ctx.lobby?.phase!=='playing')break;
    const l=ctx.lobby,cmds=await get(ctx.code,'commands')||{},entries=[];
    for(const [u,items] of Object.entries(cmds))for(const [k,x] of Object.entries(items||{}))entries.push({u,k,x});
    entries.sort((a,b)=>(Number(a.x.at)||0)-(Number(b.x.at)||0)||a.k.localeCompare(b.k));
    if(ctx!==current||!t.connected)break;
    const transaction=await db.runTransaction(ref(ctx.code,'match'),raw=>{
     let m=parse(raw);if(!m)return;const before=m,timestamp=now();
     for(const {u,x} of entries)m=act(l,m,u,x,timestamp);
     m=advance(l,m,timestamp);return m===before?undefined:JSON.stringify(m)
    },{applyLocally:false});
    const match=parse(transaction.snapshot.val())||ctx.match;
    const clear={};for(const {u,k} of entries)clear['commands/'+u+'/'+k]=null;
    if(match?.status==='finished'&&ctx.lobby.phase==='playing')clear['lobby/phase']='finished';
    if(Object.keys(clear).length&&ctx===current&&t.connected)await db.update(ref(ctx.code),clear)
   }while(queued)
  }catch(e){console.warn('tombala host',e);ctx.fail(e)}finally{hostBusy=false;if(queued&&current)setTimeout(()=>pump(current),0)}
 }
 const t={uid,mode:'online',connected:false,now,onConnection(cb){
  const off1=db.onValue(db.ref(database,'.info/serverTimeOffset'),s=>offset=Number(s.val())||0);
  const off2=db.onValue(db.ref(database,'.info/connected'),snap=>{const on=!!snap.val();if(on!==t.connected)epoch++;t.connected=on;if(!on&&session)session.ready=false;cb(on);if(on){mark(session);sweep();if(current)pump(current)}});
  const maintain=()=>{if(!t.connected)return;if(session?.ready)serial(()=>session?.ready?touch(session.code):null).catch(e=>console.warn(e));else mark(session);sweep()};
  const timer=setInterval(maintain,SWEEP);return ()=>{off1();off2();clearInterval(timer)}
 },
 async getLobby(c){return get(c,'lobby')},
 async create(c,name){const l=lobby(uid,name);l.createdAt=stamp();await db.update(root,{[path(c,'lobby')]:l,...writes(c,stamp())})},
 async join(c,name){for(let i=0;i<6;i++){const l=await get(c,'lobby'),s=seatFor(l,uid);if(ownSeat(l,uid)){await touch(c);return}try{await db.update(root,{[path(c,'lobby/seats/'+s)]:player(uid,name,l.cards[s]),...writes(c,stamp())});return}catch(e){const n=await get(c,'lobby');if(ownSeat(n,uid))return;seatFor(n,uid);if(!n.seats[s]||i===5)throw e}}},
 async ready(c,value){await ensure(c);const l=await get(c,'lobby'),s=ownSeat(l,uid);if(!s||l.phase!=='lobby')throw err('Oyun başladı.');await db.set(ref(c,'lobby/seats/'+s+'/ready'),!!value)},
 async start(c){await ensure(c);const l=await get(c,'lobby'),p=await get(c,'presence');if(l?.owner!==uid||!canStart(l)||!occupied(l).every(s=>online(p,l.seats[s].uid)))throw err('En az iki oyuncu ve herkes hazır olmalı.');await db.update(ref(c),{match:JSON.stringify(newMatch(l,now())),'lobby/phase':'playing'})},
 async send(c,cmd){await ensure(c);await db.set(ref(c,'commands/'+uid+'/'+id()),{...cmd,at:stamp()})},
 async tick(c){const ctx=current;if(ctx?.code===c&&ctx.lobby?.owner===uid&&ctx.match?.status==='playing'&&(now()>=ctx.match.deadline||allVoted(ctx.lobby,ctx.match)))pump(ctx)},
 subscribe(c,cb,fail){
  release();const ctx={code:c,lobby:null,match:null,presence:{},fail,off:[],started:false,hostListening:false,notify:()=>{if(current===ctx)cb(ctx.lobby,ctx.match,ctx.presence)}};current=ctx;
  ctx.off.push(db.onValue(ref(c,'lobby'),snap=>{if(current!==ctx)return;ctx.lobby=snap.val();ctx.notify();if(!ctx.lobby||!ownSeat(ctx.lobby,uid)||current!==ctx)return;
   if(!session){session={code:c,conn:id(),ready:false,notify:ctx.notify,fail};ctx.off.push(db.onValue(ref(c,'presence'),s=>{ctx.presence=s.val()||{};ctx.notify()},fail));mark(session)}
   if(ctx.lobby.phase!=='lobby'&&!ctx.started){ctx.started=true;ctx.off.push(db.onValue(ref(c,'match'),s=>{const first=!ctx.match;ctx.match=parse(s.val());ctx.notify();if((first||ctx.match?.status==='finished')&&ctx.lobby?.phase==='playing'&&ctx.lobby.owner===uid)pump(ctx)},fail))}
   if(ctx.lobby.owner===uid&&ctx.lobby.phase==='playing'&&!ctx.hostListening){ctx.hostListening=true;ctx.off.push(db.onValue(ref(c,'commands'),()=>pump(ctx),fail));pump(ctx)}
  },fail));
  return ()=>{ctx.off.forEach(f=>f());if(current===ctx){current=null;release()}}
 },
 async leave(c){const l=await get(c,'lobby');if(!l||l.phase!=='lobby')return;const s=ownSeat(l,uid);if(!s)return;if(l.owner===uid){await db.remove(ref(c,'lobby'));await db.remove(ref(c));await db.remove(db.ref(database,INDEX+'/'+c)).catch(()=>{})}else await db.remove(ref(c,'lobby/seats/'+s))}
 };
 return t
}

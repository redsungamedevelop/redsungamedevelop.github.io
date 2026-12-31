import {SEATS,ownSeat,occupied,playersCount,newGame,nextNumber,drawKey,isFinished} from './game-core.js';
const storageKey=c=>'redsun-tombala-demo:'+c;
const canStart=r=>r&&!r.game&&playersCount(r)>=2&&occupied(r).some(s=>r.seats[s].uid===r.selected);
const error=msg=>new Error(msg);
function validateJoin(r,uid){
  if(!r)throw error('Oda bulunamadı. Kodu kontrol et.');
  if(ownSeat(r,uid))return ownSeat(r,uid);
  if(r.game)throw error('Bu oda oyuna başlamış.');
  const seat=SEATS.find(s=>!r.seats?.[s]);if(!seat)throw error('Oda dolu (8/8).');return seat;
}
const initial=(uid,name)=>({owner:uid,createdAt:Date.now(),selected:'',seats:{s0:{uid,name}}});
export function localTransport(){
  const uid=sessionStorage.getItem('tombalaDemoUid')||crypto.randomUUID();
  sessionStorage.setItem('tombalaDemoUid',uid);
  const listeners=new Map();
  const get=c=>JSON.parse(localStorage.getItem(storageKey(c))||'null');
  function notify(c){for(const cb of listeners.get(c)||[])cb(get(c))}
  window.addEventListener('storage',e=>{if(e.key?.startsWith('redsun-tombala-demo:'))notify(e.key.slice('redsun-tombala-demo:'.length))});
  const transact=(c,f)=>{
    const change=()=>{const next=f(get(c));if(next===null)localStorage.removeItem(storageKey(c));else localStorage.setItem(storageKey(c),JSON.stringify(next));notify(c);return next};
    return navigator.locks?navigator.locks.request(storageKey(c),change):Promise.resolve().then(change);
  };
  return {uid,mode:'demo',connected:true,onConnection(cb){cb(true)},get:async c=>get(c),
    listen(c,cb){if(!listeners.has(c))listeners.set(c,new Set());listeners.get(c).add(cb);cb(get(c));return ()=>listeners.get(c)?.delete(cb)},
    create:(c,name)=>transact(c,r=>{if(r)throw error('Oda kodu çakıştı. Tekrar dene.');return initial(uid,name)}),
    join:(c,name)=>transact(c,r=>{const s=validateJoin(r,uid);if(!ownSeat(r,uid))r.seats[s]={uid,name};return r}),
    select:(c,target)=>transact(c,r=>{if(r?.owner!==uid||!occupied(r).some(s=>r.seats[s].uid===target))throw error('Kuracıyı seçme yetkin yok veya oyuncu ayrıldı.');r.selected=target;return r}),
    start:c=>transact(c,r=>{if(r?.owner!==uid||!canStart(r))throw error('En az iki oyuncu ve bir kuracı gerekli.');r.game=newGame(r);return r}),
    draw:c=>transact(c,r=>{if(!r?.game||r.selected!==uid||!ownSeat(r,uid))throw error('Sayı çekme yetkin yok.');if(isFinished(r))throw error('Oyun tamamlandı.');const n=nextNumber(r);r.draws||={};r.draws[drawKey(n)]=Math.max(Date.now(),...Object.values(r.draws).map(v=>v+1));return r}),
    leave:(c,seat)=>transact(c,r=>{if(!r||r.game)return r;if(r.owner===uid&&seat==='s0')return null;if(r.owner===uid||r.seats?.[seat]?.uid===uid)delete r.seats[seat];return r})
  };
}
export async function onlineTransport(config){
  const base='https://www.gstatic.com/firebasejs/10.14.1/';
  const [app,auth,db]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
  const a=app.initializeApp(config), au=auth.getAuth(a);
  await auth.setPersistence(au,auth.browserSessionPersistence);
  await new Promise((resolve,reject)=>{const off=auth.onAuthStateChanged(au,()=>{off();resolve()},reject)});
  if(!au.currentUser)await auth.signInAnonymously(au);
  const uid=au.currentUser.uid, database=db.getDatabase(a);
  const ref=(c,path='')=>db.ref(database,'tombalaRooms/'+c+(path?'/'+path:''));
  const get=async c=>(await db.get(ref(c))).val();
  const transport={uid,mode:'online',connected:false,
    onConnection(cb){return db.onValue(db.ref(database,'.info/connected'),s=>{transport.connected=!!s.val();cb(transport.connected)})},
    get,
    listen(c,cb,onError){return db.onValue(ref(c),s=>cb(s.val()),onError)},
    async create(c,name){const r=initial(uid,name);r.createdAt=db.serverTimestamp();await db.set(ref(c),r)},
    async join(c,name){
      for(let i=0;i<9;i++){
        const r=await get(c), seat=validateJoin(r,uid);
        if(ownSeat(r,uid))return r;
        try{await db.set(ref(c,'seats/'+seat),{name,uid});return}
        catch(e){if(i===8)throw e;const latest=await get(c);validateJoin(latest,uid);if(!latest?.seats?.[seat])throw e}
      }
    },
    async select(c,target){const r=await get(c);if(r?.owner!==uid||!occupied(r).some(s=>r.seats[s].uid===target))throw error('Kuracıyı seçme yetkin yok veya oyuncu ayrıldı.');await db.set(ref(c,'selected'),target)},
    async start(c){
      // If someone joins/leaves between read and write the rules reject the old card set.
      for(let i=0;i<3;i++){const r=await get(c);if(r?.owner!==uid||!canStart(r))throw error('En az iki oyuncu ve bir kuracı gerekli.');const g=newGame(r);g.startedAt=db.serverTimestamp();try{await db.set(ref(c,'game'),g);return}catch(e){if(i===2)throw e}}
    },
    async draw(c){const r=await get(c);if(!r?.game||r.selected!==uid||!ownSeat(r,uid))throw error('Sayı çekme yetkin yok.');if(isFinished(r))throw error('Oyun tamamlandı.');const n=nextNumber(r);if(n===null)return;await db.set(ref(c,'draws/'+drawKey(n)),db.serverTimestamp())},
    async leave(c,seat){const r=await get(c);if(!r||r.game)return;if(r.owner===uid&&seat==='s0'){await db.remove(ref(c));return}if(r.owner===uid||r.seats?.[seat]?.uid===uid)await db.remove(ref(c,'seats/'+seat))}
  };
  return transport;
}

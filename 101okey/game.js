export const SEATS=['s0','s1','s2','s3'];
export const REACTIONS=[{id:'laugh',emoji:'😂',label:'Gül'},{id:'angry',emoji:'😠',label:'Kız'},{id:'hurry',emoji:'⏩',label:'Hadi!'},{id:'clap',emoji:'👏',label:'Bravo'},{id:'ok',emoji:'👍',label:'Tamam'},{id:'think',emoji:'🤔',label:'Düşünüyorum'}];
export const REACTION_BY_ID=Object.fromEntries(REACTIONS.map(r=>[r.id,r]));
export const COLORS=['red','blue','black','yellow'];
export const MENU=[
 ['tea','Çay',5,3,'drink',0,'🫖'],['oralet','Oralet',7,3,'drink',1,'🍊'],['hazelnut','Fındıklı oralet',8,3,'drink',2,'🥛'],['kiwi','Kivi çayı',8,3,'drink',3,'🥝'],
 ['apple','Elma çayı',8,3,'drink',4,'🍎'],['coffee','Türk kahvesi',10,3,'drink',5,'☕'],['nescafe','Nescafe',12,3,'drink',6,'☕'],['cocoa','Kakao',12,3,'drink',7,'🍫'],
 ['cheese','Kaşarlı tost',20,4,'food',8,'🥪'],['sucuk','Sucuklu tost',22,4,'food',9,'🥪'],['med','Akdeniz tost',24,4,'food',10,'🥪'],['mixed','Karışık tost',25,4,'food',11,'🥪'],
 ['beef','Kavurmalı tost',35,4,'food',12,'🥪'],['simit','Simit',8,4,'food',13,'🥨']
].map(([id,name,price,portions,type,sprite,emoji])=>({id,name,price,portions,type,sprite,emoji}));
export const MENU_BY_ID=Object.fromEntries(MENU.map(i=>[i.id,i]));
const fail=m=>{throw new Error(m)};
const clone=x=>JSON.parse(JSON.stringify(x));
export function rand(n){const a=new Uint32Array(1),limit=2**32-(2**32%n);do{crypto.getRandomValues(a)}while(a[0]>=limit);return a[0]%n}
export function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
export const code=()=>Array.from({length:8},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[rand(32)]).join('');
export const validCode=c=>/^[A-HJ-NP-Z2-9]{8}$/.test(c);
export const occupied=l=>SEATS.filter(s=>l?.seats?.[s]?.uid);
export const mySeat=(l,uid)=>occupied(l).find(s=>l.seats[s].uid===uid)||null;
export const nextSeat=s=>SEATS[(SEATS.indexOf(s)+1)%4];
export const previousSeat=s=>SEATS[(SEATS.indexOf(s)+3)%4];
export function allTiles(){
 const tiles={};for(const c of COLORS)for(let n=1;n<=13;n++)for(let i=0;i<2;i++){// black and blue use distinct keys
 const key=c+'-'+n+'-'+i;tiles[key]={id:key,c,n,false:false}}
 for(let i=0;i<2;i++){const key='fake-'+i;tiles[key]={id:key,c:'fake',n:0,false:true}}
 return tiles
}
export function jokerValue(ind){return {c:ind.c,n:ind.n%13+1}}
export function tileInfo(id,joker){
 const t=TILES[id];if(!t)return null;
 return t.false?{id,c:joker.c,n:joker.n,w:false,fake:true}: {...t,w:t.c===joker.c&&t.n===joker.n,fake:false}
}
const TILES=allTiles();
export const tileLabel=(id,joker)=>{const t=tileInfo(id,joker);return !t?'?':t.w?'OKEY':t.fake?'Sahte okey':String(t.n)};
export function resolveMeld(ids,joker){
 if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.length<2||ids.length>13)return null;
 const a=ids.map(id=>tileInfo(id,joker));if(a.some(t=>!t))return null;
 const fixed=a.filter(t=>!t.w), wild=a.filter(t=>t.w), n=a.length;
 const put=(t,c,k)=>({id:t.id,c,n:k,w:t.w,fake:t.fake});
 if(n===2){
   if(fixed.length===2&&(fixed[0].c!==fixed[1].c||fixed[0].n!==fixed[1].n))return null;
   const base=fixed[0]||{c:joker.c,n:joker.n};return {kind:'pair',points:0,tiles:a.map(t=>put(t,base.c,base.n))}
 }
 let options=[];
 if(n<=4&&fixed.every(t=>t.n===fixed[0]?.n)&&new Set(fixed.map(t=>t.c)).size===fixed.length){
   const v=fixed[0]?.n||13,avail=COLORS.filter(c=>!fixed.some(t=>t.c===c));
   if(wild.length<=avail.length){const items=fixed.map(t=>put(t,t.c,v));wild.forEach((t,i)=>items.push(put(t,avail[i],v)));options.push({kind:'group',points:v*n,tiles:items.sort((a,b)=>COLORS.indexOf(a.c)-COLORS.indexOf(b.c))})}
 }
 if(fixed.every(t=>t.c===fixed[0]?.c)&&new Set(fixed.map(t=>t.n)).size===fixed.length){
   const c=fixed[0]?.c||joker.c;
   for(let start=1;start+n-1<=13;start++){
     const end=start+n-1;if(fixed.some(t=>t.n<start||t.n>end))continue;
     let wi=0;const items=[];for(let v=start;v<=end;v++){const t=fixed.find(f=>f.n===v)||wild[wi++];items.push(put(t,c,v))}
     options.push({kind:'run',points:items.reduce((s,t)=>s+t.n,0),tiles:items});
   }
 }
 return options.sort((a,b)=>b.points-a.points||a.kind.localeCompare(b.kind))[0]||null
}
export function addToMeld(m,id,joker,side='auto'){
 if(m.kind==='pair'||m.tiles.length>=13)return null;
 const t=tileInfo(id,joker);if(!t)return null;
 const put=(c,n)=>({...t,c,n}), a=m.tiles;
 if(m.kind==='group'){
   if(a.length>=4)return null;
   const avail=COLORS.filter(c=>!a.some(v=>v.c===c)),n=a[0].n;
   const c=t.w?avail[0]:t.c;if(!avail.includes(c)||(!t.w&&t.n!==n))return null;
   return [...a,put(c,n)].sort((x,y)=>COLORS.indexOf(x.c)-COLORS.indexOf(y.c))
 }
 const c=a[0].c,lo=a[0].n-1,hi=a.at(-1).n+1;
 if(!t.w&&t.c!==c)return null;
 if(side!=='left'&&hi<=13&&(t.w||t.n===hi))return [...a,put(c,hi)];
 if(side!=='right'&&lo>=1&&(t.w||t.n===lo))return [put(c,lo),...a];
 return null
}
export function deal(lobby,previous,replay=false){
 if(occupied(lobby).length!==4)fail('Başlatmak için 4 oyuncu gerekli.');
 const round=previous?previous.round+(replay?0:1):1,dealer=SEATS[(round-1)%4];
 const ids=shuffle(Object.keys(TILES)),ii=ids.findIndex(id=>!TILES[id].false),indicator=ids.splice(ii,1)[0],joker=jokerValue(TILES[indicator]);
 const hands={},players={},piles={};
 for(const s of SEATS){hands[s]=ids.splice(0,s===dealer?22:21);piles[s]=[];const old=previous?.players[s];players[s]={uid:lobby.seats[s].uid,name:lobby.seats[s].name,opened:'',penalty:0,score:old?.score||0,wins:old?.wins||0,balance:old?.balance??Math.max(0,Math.min(100000,Math.floor(lobby.seats[s].balance??100))),items:old?.items||[]}}
 return {version:(previous?.version||0)+1,round,dealId:(previous?.version||0)+1,roundLimit:lobby.roundLimit,turn:dealer,phase:'action',indicator,joker,hands,players,stock:ids,piles,melds:[],taken:null,firstOpen:false,penalties:[],nextId:previous?.nextId||1,events:[{text:round+'. el başladı.',id:0}],result:null,turnId:(previous?.turnId||0)+1}
}
export function publicState(st){
 const {version,round,roundLimit,turn,phase,indicator,joker,melds,events,result,turnId}=st;
 return {version,round,dealId:st.dealId??round,roundLimit,turn,phase,indicator,joker,melds,events,result,turnId,penalties:st.penalties||[],remaining:st.stock.length,
 taken:st.taken?{id:st.taken.id,seat:st.turn,used:st.taken.used}:null,
 players:Object.fromEntries(SEATS.map(s=>[s,{...st.players[s],count:st.hands[s].length,last:st.piles[s].at(-1)||null}]))}
}
const log=(g,text)=>{g.events=[...g.events,{text,id:g.nextId++}].slice(-12)};
// A guest inherits the seat, not the departing player's personal wallet.
export function replacePlayers(state,lobby){
 let g=null;for(const seat of SEATS){const occupant=lobby?.seats?.[seat];if(!occupant||state.players[seat].uid===occupant.uid)continue;
  g||=clone(state);const p=g.players[seat];const oldName=p.name;p.uid=occupant.uid;p.name=occupant.name;
  p.balance=Math.max(0,Math.min(100000,Math.floor(Number(occupant.balance)||0)));p.items=[];delete p.reaction;
  log(g,occupant.name+' '+oldName+' koltuğuna oturdu.');
 }if(g){g.version++;g.turnId++;return g}return state
}

const remove=(hand,ids)=>{const set=new Set(ids);return hand.filter(id=>!set.has(id))};
function owns(g,s,ids){return Array.isArray(ids)&&ids.every(id=>g.hands[s].includes(id))&&new Set(ids).size===ids.length}
function requireTurn(g,s,phase){if(g.result)fail('El sona erdi.');if(g.turn!==s)fail('Sıra sende değil.');if(g.phase!==phase)fail(phase==='draw'?'Önce taş atmalısın.':'Önce taş çekmelisin.')}
// Penalties are committed immediately, recorded separately, and included exactly once in hand totals.
function penalize(g,s,reason){
 const p=g.players[s];p.penalty=(p.penalty||0)+101;p.score+=101;g.penalties||=[];
 g.penalties.push({seat:s,name:p.name,reason,points:101});
 log(g,p.name+' · '+reason+' (+101 CEZA)');
}
export function swapIndex(m,id,joker){
 const t=tileInfo(id,joker);if(!m||!t||t.w)return -1;
 return m.tiles.findIndex(x=>x.w&&x.c===t.c&&x.n===t.n)
}
export function isWorkable(g,id){
 const t=tileInfo(id,g.joker);if(!t)return false;
 // A real joker is always penalized when thrown before a winning discard.
 return t.w||g.melds.some(m=>!!addToMeld(m,id,g.joker)||swapIndex(m,id,g.joker)>=0)
}
function finish(g,winner,last,reason=winner?'win':'stock'){
 const p=winner?g.players[winner]:null;
 let mult=1;if(winner){if(p.opened==='pairs')mult*=2;if(tileInfo(last,g.joker)?.w)mult*=2;if(g.firstOpen)mult*=2}
 const deltas={},base={},penalties={};
 for(const s of SEATS){
  const pp=g.players[s],penalty=pp.penalty||0;
  let points=0;
  if(reason==='all_pairs'){
   // All four opened pairs: replay this hand, with no score or award.
   pp.score-=penalty;pp.penalty=0;penalties[s]=0;
  }else{
   penalties[s]=penalty;
   if(s===winner){points=-101*mult;pp.wins++;pp.balance+=50}
   else{points=pp.opened?g.hands[s].reduce((v,id)=>{const t=tileInfo(id,g.joker);return v+(t.w?101:t.n)},0)*(pp.opened==='pairs'?2:1):202;points*=mult}
  }
  pp.score+=points;base[s]=points;deltas[s]=points+penalties[s];
 }
 if(reason==='all_pairs')g.penalties=[];
 g.phase='over';g.result={winner:winner||null,last:last||null,reason,deltas,base,penalties,mult,sessionOver:reason!=='all_pairs'&&g.roundLimit>0&&g.round>=g.roundLimit};
 log(g,winner?g.players[winner].name+' eli kazandı! +50 TL':reason==='all_pairs'?'Dört oyuncu çift açtı. El iptal; tekrar oynanacak.':'Kapalı deste bitti. El tamamlandı; kazanan yok.');
}
function useTaken(g,ids){if(g.taken&&ids.includes(g.taken.id))g.taken.used=true}
export function applyAction(state,seat,action,lobby){
 if(!state||!SEATS.includes(seat)||!action||typeof action.type!=='string')fail('Geçersiz işlem.');
 const g=clone(state),p=g.players[seat],hand=g.hands[seat], type=action.type;
 if(!p||p.uid!==lobby?.seats?.[seat]?.uid)fail('Oyuncu değişti.');
 if(!['buy','consume','react'].includes(type)&&occupied(lobby).length!==4)fail('Masa eksik. Yeni oyuncu bekleniyor.');
 // Purchases and food consumption are independent of playing turns.
 if(type==='react'){
   if(!Object.hasOwn(REACTION_BY_ID,action.reaction))fail('Geçersiz tepki.');
   if(p.reaction&&Date.now()-p.reaction.at<650)fail('Biraz bekle.');
   p.reaction={key:action.reaction,id:'r'+g.nextId++,at:Date.now()};
 }else if(type==='buy'){
   const product=Object.hasOwn(MENU_BY_ID,action.product)?MENU_BY_ID[action.product]:null,target=g.players[SEATS.includes(action.target)?action.target:seat];
   if(!product||!target||!occupied(lobby).some(s=>g.players[s].uid===target.uid&&lobby.seats[s].uid===target.uid))fail('Ürün veya hedef oyuncu bulunamadı.');if(p.balance<product.price)fail('Yetersiz bakiye.');
   if(target.items.length>=4)fail('Masada 4 ürün var. Önce birini bitir.');
   p.balance-=product.price;target.items.push({id:'i'+g.nextId++,product:product.id,left:product.portions});
   log(g,p.name+(target.uid===p.uid?' '+product.name+' aldı.':' → '+target.name+' : '+product.name+' ısmarladı.'))
 }else if(type==='consume'){
   const item=p.items.find(i=>i.id===action.id);if(!item)fail('Ürün zaten bitti.');item.left--;
   if(item.left<=0){p.items=p.items.filter(i=>i.id!==action.id);log(g,p.name+' '+MENU_BY_ID[item.product].name+' bitirdi.')}
 }else if(type==='next'){
   if(seat!=='s0')fail('Sadece oda sahibi yeni el başlatabilir.');if(g.phase!=='over'||g.result?.sessionOver)fail('Yeni el başlatılamaz.');return deal(lobby,g,g.result?.reason==='all_pairs')
 }else{
   if(action.turnId!==g.turnId)fail('Oyun sırası değişti. Yeniden dene.');
   if(type==='draw'){
      requireTurn(g,seat,'draw');
      if(action.source==='discard'){
        const from=previousSeat(seat),id=g.piles[from].pop();if(!id)fail('Alınabilecek taş yok.');hand.push(id);g.taken={id,from,used:false};
      }else if(action.source==='stock'){
        const id=g.stock.pop();if(!id){finish(g,null,null);g.version++;return g}hand.push(id);g.taken=null
      }else fail('Geçersiz taş kaynağı.');
      g.phase='action';g.firstOpen=false;log(g,p.name+(g.stock.length===0?' son kapalı taşı çekti. Bu tur son.':' taş çekti.'))
   }else if(type==='return'){
      requireTurn(g,seat,'action');if(!g.taken||g.taken.used||!hand.includes(g.taken.id))fail('Yandan alınan taş geri verilemiyor.');
      g.piles[g.taken.from].push(g.taken.id);g.hands[seat]=remove(hand,[g.taken.id]);g.taken=null;g.phase='draw';penalize(g,seat,'Yandan alınan taşı geri verdi')
   }else if(type==='lay'){
      requireTurn(g,seat,'action');const groups=action.groups;
      if(!Array.isArray(groups)||!groups.length||groups.length>11||groups.some(a=>!Array.isArray(a)))fail('En az bir geçerli per seç.');
      const flat=groups.flat();if(!owns(g,seat,flat))fail('Aynı taş iki kez kullanılamaz.');
      if(hand.length-flat.length<1)fail('Bitmek için atılacak son bir taş bırak.');
      const resolved=groups.map(ids=>resolveMeld(ids,g.joker));if(resolved.some(x=>!x)){if(p.opened)fail('Geçersiz per var.');penalize(g,seat,'Geçersiz açılış');g.version++;return g}
      const pairs=resolved.every(m=>m.kind==='pair'),series=resolved.every(m=>m.kind!=='pair');
      if(!pairs&&!series){if(p.opened)fail('Çift ve seri aynı açılışta kullanılamaz.');penalize(g,seat,'Çift ve seri karışık açılış');g.version++;return g}
      const mode=pairs?'pairs':'series',points=resolved.reduce((v,m)=>v+m.points,0);
      if(p.opened&&p.opened!==mode)fail('Açtığın türle devam etmelisin.');
      if(!p.opened){
        const full=hand.length-flat.length===1;
        if(pairs&&groups.length<5){penalize(g,seat,'Eksik çift açılışı (en az 5 çift)');g.version++;return g}
        if(series&&points<101&&!full){penalize(g,seat,'Eksik seri açılışı ('+points+'/101)');g.version++;return g}
        if(g.taken&&!g.taken.used&&!flat.includes(g.taken.id))fail('Yandan aldığın taşı açılışta kullanmalısın.');
        g.firstOpen=!Object.values(g.players).some(v=>v.opened);p.opened=mode;log(g,p.name+(pairs?' çift açtı.':' '+points+' puan açtı.'));
      }else log(g,p.name+' yeni per koydu.');
      for(const m of resolved)g.melds.push({...m,id:'m'+g.nextId++,owner:seat});g.hands[seat]=remove(hand,flat);useTaken(g,flat);
      if(SEATS.every(s=>g.players[s].opened==='pairs'))finish(g,null,null,'all_pairs');
   }else if(type==='extend'){
      requireTurn(g,seat,'action');if(!p.opened)fail('Önce elini açmalısın.');
      const ids=action.ids??[action.id];
      if(!Array.isArray(ids)||ids.length<1||ids.length>2||!owns(g,seat,ids)||hand.length<=ids.length)fail('Bir veya iki taş seç ve bitiş taşı bırak.');
      const m=g.melds.find(x=>x.id===action.meld);if(!m)fail('Per bulunamadı.');
      if(m.kind==='pair'){
        if(g.players[m.owner].opened!=='pairs')fail('Çift açmış oyuncunun perini seç.');
        const pair=resolveMeld(ids,g.joker);if(pair?.kind!=='pair')fail('İşlemek için birbirinin aynı iki taş seç.');
        // Add a separate pair to the chosen pair-opener; the contributor keeps their opening mode.
        g.melds.push({...pair,id:'m'+g.nextId++,owner:m.owner,contributor:seat});
        log(g,p.name+' → '+g.players[m.owner].name+' çift işledi.');
      }else{
        const compute=chosen=>{let tiles=m.tiles;for(const id of chosen){tiles=addToMeld({...m,tiles},id,g.joker,action.side);if(!tiles)return null}return tiles};
        const add=compute(ids)||(ids.length===2?compute([...ids].reverse()):null);if(!add)fail('Seçilen taşlar bu pere işlenemez.');
        m.tiles=add;m.points=add.reduce((sum,t)=>sum+t.n,0);log(g,p.name+' '+ids.length+' taş işledi.');
      }
      g.hands[seat]=remove(hand,ids);useTaken(g,ids);
   }else if(type==='swap'){
      requireTurn(g,seat,'action');if(!p.opened)fail('Önce elini açmalısın.');
      if(!owns(g,seat,[action.id]))fail('Taş sende değil.');
      const m=g.melds.find(x=>x.id===action.meld),t=tileInfo(action.id,g.joker),i=swapIndex(m,action.id,g.joker);
      if(i<0)fail('Bu taş yerdeki okeyin karşılığı değil.');
      const back=m.tiles[i].id;m.tiles[i]={...t};g.hands[seat]=[...remove(hand,[action.id]),back];useTaken(g,[action.id]);log(g,p.name+' yerdeki okeyi aldı.');
      const owner=m.contributor||m.owner;if(owner!==seat)penalize(g,owner,'Perindeki okey alındı');
   }else if(type==='discard'){
      requireTurn(g,seat,'action');if(!owns(g,seat,[action.id]))fail('Seçilen taş sende değil.');
      if(g.taken&&!g.taken.used)fail('Yandan aldığın taşı per açarken veya işlerken kullanmalısın.');
      const id=action.id;g.hands[seat]=remove(hand,[id]);g.piles[seat].push(id);g.taken=null;
      if(g.hands[seat].length===0){if(!p.opened)fail('Önce elini açmalısın.');finish(g,seat,id)}
      else{
       const t=tileInfo(id,g.joker);if(isWorkable(g,id))penalize(g,seat,t.w?'Okey attı':'İşlek taş attı');
       if(g.stock.length===0)finish(g,null,null);
       else{g.turn=nextSeat(seat);g.turnId++;g.phase='draw';g.firstOpen=false;if(!isWorkable(g,id))log(g,p.name+' taş attı.')}
      }
   }else fail('Bilinmeyen işlem.');
 }
 g.version++;return g
}
export function checkInvariant(g){
 const all=[g.indicator,...g.stock,...Object.values(g.hands).flat(),...Object.values(g.piles).flat(),...g.melds.flatMap(m=>m.tiles.map(t=>t.id))];
 return all.length===106&&new Set(all).size===106&&all.every(id=>TILES[id])
}
export function sortTiles(ids,joker,mode='color'){
 return [...ids].sort((a,b)=>{const x=tileInfo(a,joker),y=tileInfo(b,joker);if(x.w!==y.w)return Number(x.w)-Number(y.w);return mode==='number'?x.n-y.n||COLORS.indexOf(x.c)-COLORS.indexOf(y.c):COLORS.indexOf(x.c)-COLORS.indexOf(y.c)||x.n-y.n})
}

// Only used in the local practice room. Simple greedy opponent, not a tournament AI.
export function practiceMove(g){
 const s=g.turn,h=g.hands[s],p=g.players[s];if(g.phase==='draw')return {type:'draw',source:'stock'};
 if(g.phase!=='action')return null;const pairs=[],series=[];
 for(let a=0;a<h.length;a++)for(let b=a+1;b<h.length;b++){
   const pair=[h[a],h[b]],m=resolveMeld(pair,g.joker);if(m)pairs.push({ids:pair,m});
   for(let c=b+1;c<h.length;c++){const ids=[h[a],h[b],h[c]],m=resolveMeld(ids,g.joker);if(m)series.push({ids,m})}
 }
 const greedy=options=>{const used=new Set(),groups=[];for(const o of [...options].sort((a,b)=>b.m.points-a.m.points)){if(o.ids.some(id=>used.has(id))||used.size+o.ids.length>=h.length)continue;o.ids.forEach(id=>used.add(id));groups.push(o)}return groups};
 const gSeries=greedy(series),gPairs=greedy(pairs),score=gSeries.reduce((a,o)=>a+o.m.points,0);
 if(!p.opened){if(gSeries.length&&(score>=101||gSeries.length*3===h.length-1))return {type:'lay',groups:gSeries.map(o=>o.ids)};if(gPairs.length>=5)return {type:'lay',groups:gPairs.map(o=>o.ids)}}
 else{const list=p.opened==='pairs'?gPairs:gSeries;if(list.length)return {type:'lay',groups:list.map(o=>o.ids)};if(h.length>1)for(const m of g.melds)for(const id of h)if(addToMeld(m,id,g.joker))return {type:'extend',id,meld:m.id};if(p.opened==='series'&&gPairs.length){const target=g.melds.find(m=>m.kind==='pair');if(target)return {type:'extend',ids:gPairs[0].ids,meld:target.id}}}
 const fitness=id=>{const t=tileInfo(id,g.joker);if(t.w)return 1000;return h.filter(x=>x!==id).reduce((v,x)=>{const u=tileInfo(x,g.joker);return v+(u.w?1:u.c===t.c&&Math.abs(u.n-t.n)<=2?3:u.n===t.n?2:0)},0)-t.n*.012};
 return {type:'discard',id:[...h].sort((a,b)=>Number(isWorkable(g,a))-Number(isWorkable(g,b))||fitness(a)-fitness(b))[0]};
}

// Local assistance: find disjoint valid groups. Never sends actions or changes the actual hand.
export function arrangeHand(ids,joker,mode='series'){
 const tiles=ids.map(id=>tileInfo(id,joker)).filter(Boolean), wild=tiles.filter(t=>t.w), normals=tiles.filter(t=>!t.w), candidates=[], seen=new Set();
 const by=(c,n)=>normals.filter(t=>t.c===c&&t.n===n);
 const add=(ts)=>{if(ts.some(t=>!t))return;const ids=ts.map(t=>t.id),key=[...ids].sort().join('|');if(seen.has(key))return;const m=resolveMeld(ids,joker);if(!m||(mode==='pairs')!==(m.kind==='pair'))return;seen.add(key);candidates.push({ids,points:m.points,kind:m.kind,w:ts.filter(t=>t.w).length,ordered:m.tiles.map(t=>t.id)})};
 if(mode==='pairs'){
   for(let i=0;i<tiles.length;i++)for(let j=i+1;j<tiles.length;j++)add([tiles[i],tiles[j]]);
 }else{
   // Consecutive intervals plus groups of the same number in different colors.
   for(const c of COLORS)for(let lo=1;lo<=11;lo++)for(let hi=lo+2;hi<=13;hi++){
     let missing=0;const a=[];for(let n=lo;n<=hi;n++){const opts=by(c,n);a.push(opts);if(!opts.length)missing++}
     if(missing>wild.length)continue;
     const build=(idx,usedWild,acc)=>{if(idx===a.length){add(acc);return}const choices=a[idx];if(choices.length){for(const t of choices)build(idx+1,usedWild,[...acc,t])}else if(usedWild<wild.length){for(const w of wild.filter(w=>!acc.includes(w)))build(idx+1,usedWild+1,[...acc,w])}};
     build(0,0,[]);
   }
   for(let n=1;n<=13;n++)for(let mask=1;mask<16;mask++){
     const cs=COLORS.filter((_,i)=>mask&(1<<i));if(cs.length<3)continue;
     const a=cs.map(c=>by(c,n));
     const build=(idx,acc)=>{if(idx===a.length){add(acc);return}const choices=a[idx];if(choices.length)for(const t of choices)build(idx+1,[...acc,t]);else for(const w of wild.filter(w=>!acc.includes(w)))build(idx+1,[...acc,w])};build(0,[]);
   }
 }
 // Several greedy passes prefer maximum number of arranged tiles, then opening points.
 const comparators=[(a,b)=>b.ids.length-a.ids.length||b.points-a.points||a.w-b.w,(a,b)=>b.points-a.points||b.ids.length-a.ids.length||a.w-b.w,(a,b)=>a.w-b.w||b.ids.length-a.ids.length||b.points-a.points,(a,b)=>a.ids.length-b.ids.length||b.points-a.points||a.w-b.w];
 let best=[],bestScore=-1;
 for(const compare of comparators){const used=new Set(),groups=[];for(const c of [...candidates].sort(compare)){if(c.ids.some(id=>used.has(id)))continue;c.ids.forEach(id=>used.add(id));groups.push(c)}
  const score=used.size*1000+groups.reduce((p,g)=>p+g.points-g.w*.1,0);if(score>bestScore){bestScore=score;best=groups}}
 const used=new Set(best.flatMap(g=>g.ids));return {groups:best.map(g=>g.ordered),leftover:sortTiles(ids.filter(id=>!used.has(id)),joker,'color')}
}

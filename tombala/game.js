export const SEATS=Array.from({length:6},(_,i)=>'s'+i),DRAW_MS=10000,WINDOW=5;
export const occupied=l=>SEATS.filter(s=>l?.seats?.[s]?.uid),ownSeat=(l,uid)=>occupied(l).find(s=>l.seats[s].uid===uid)||null;
export const randomInt=n=>{const a=new Uint32Array(1),limit=2**32-2**32%n;do{crypto.getRandomValues(a)}while(a[0]>=limit);return a[0]%n};
export const makeCode=()=>Array.from({length:8},()=> 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');
export const validCode=c=>/^[A-HJ-NP-Z2-9]{8}$/.test(c);
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
// Deal all 90 numbers exactly once across the six available cards.
export function makeCards(){
 const order=shuffle(SEATS),cols=shuffle([0,1,2,3,4,5,6,7,8]),counts=Object.fromEntries(SEATS.map(s=>[s,Array(9).fill(1)]));
 let cursor=0;
 for(const c of cols){const extra=c===0?3:c===8?5:4;for(let i=0;i<extra;i++)counts[order[(cursor++)%6]][c]++}
 const layouts=Object.fromEntries(SEATS.map(s=>{
  const rows=shuffle([0,1,2]),grid=Array.from({length:3},()=>Array(9).fill(0));let pos=randomInt(3);
  for(const c of shuffle([0,1,2,3,4,5,6,7,8]))for(let i=0;i<counts[s][c];i++)grid[rows[(pos++)%3]][c]=-1;
  return [s,grid]
 }));
 for(let c=0;c<9;c++){const lo=c===0?1:c*10,hi=c===8?90:c*10+9,nums=shuffle(Array.from({length:hi-lo+1},(_,i)=>lo+i));let pos=0;
  for(const s of shuffle(SEATS)){const rr=[0,1,2].filter(r=>layouts[s][r][c]===-1),values=nums.slice(pos,pos+rr.length).sort((a,b)=>a-b);pos+=rr.length;rr.forEach((r,i)=>layouts[s][r][c]=values[i])}
 }
 return Object.fromEntries(SEATS.map(s=>[s,layouts[s].flat().map(n=>String(n).padStart(2,'0')).join('')]))
}
export const makeCard=()=>makeCards().s0;
export function unpack(p){const a=typeof p==='string'&&/^\d{54}$/.test(p)?p.match(/../g).map(Number):Array(27).fill(0);return [a.slice(0,9),a.slice(9,18),a.slice(18)]}
export function validCard(p){const r=unpack(p),a=r.flat().filter(Boolean);return a.length===15&&new Set(a).size===15&&r.every(row=>row.filter(Boolean).length===5)&&Array.from({length:9},(_,c)=>r.map(row=>row[c]).filter(Boolean)).every((col,c)=>col.length>0&&col.every((n,i)=>n>=(c===0?1:c*10)&&n<=(c===8?90:c*10+9)&&(!i||n>col[i-1])))}
export const numbers=p=>unpack(p).flat().filter(Boolean);
export const player=(uid,name,card)=>({uid,name:name.trim().slice(0,22),card,ready:false});
export function lobby(uid,name){const cards=makeCards();return {owner:uid,phase:'lobby',createdAt:Date.now(),cards,seats:{s0:player(uid,name,cards.s0)}}}
export const canStart=l=>l?.phase==='lobby'&&occupied(l).length>=2&&occupied(l).every(s=>l.seats[s].ready===true);
export const online=(p,uid)=>Object.values(p?.[uid]||{}).some(Boolean);
export const recent=m=>m?.drawn?.slice(-WINDOW)||[];
export const filledRows=(p,marks)=>unpack(p).filter(row=>row.filter(Boolean).every(n=>marks?.includes(n))).length;
export const progress=(m,s)=>m?.marks?.[s]?.length||0;
export const onTable=m=>recent(m).filter(n=>!Object.values(m?.marks||{}).some(a=>a.includes(n)));
export const nextDeclaration=(l,m,s)=>m?.status==='playing'&&s&&filledRows(l.seats[s].card,m.marks[s])>(m.declared?.[s]||0)?(m.declared?.[s]||0)+1:0;
export function newMatch(l,now=Date.now(),first=randomInt(90)+1){
 if(!canStart(l))throw Error('En az iki oyuncu ve herkes hazır olmalı.');
 return {status:'playing',seq:1,drawn:[first],deadline:now+DRAW_MS,marks:Object.fromEntries(occupied(l).map(s=>[s,[]])),votes:{},declared:{},awards:[null,null,null],winner:null,startedAt:now,endedAt:0}
}
export function act(l,m,uid,cmd,now=Date.now()){
 const s=ownSeat(l,uid);
 if(!s||!m||m.status!=='playing')return m;
 if(cmd.type==='vote'){if(cmd.seq!==m.seq||m.votes[s])return m;return {...m,votes:{...m.votes,[s]:true}}}
 if(cmd.type==='declare'){
  const next=nextDeclaration(l,m,s);
  if(!next||cmd.stage!==next)return m;
  const declared={...m.declared,[s]:next},awards=[...m.awards];
  if(!awards[next-1])awards[next-1]={seat:s,name:l.seats[s].name,seq:m.seq};
  return next===3?{...m,declared,awards,status:'finished',winner:s,endedAt:now}:{...m,declared,awards}
 }
 if(cmd.type!=='claim'||!Number.isInteger(cmd.number)||!onTable(m).includes(cmd.number)||!numbers(l.seats[s].card).includes(cmd.number))return m;
 return {...m,marks:{...m.marks,[s]:[...(m.marks[s]||[]),cmd.number]}}
}
export const allVoted=(l,m)=>occupied(l).length>0&&occupied(l).every(s=>m?.votes?.[s]);
export function advance(l,m,now=Date.now(),pick=randomInt){
 if(!m||m.status!=='playing'||(now<m.deadline&&!allVoted(l,m)))return m;
 if(m.drawn.length===90)return {...m,status:'finished',endedAt:now};
 const used=new Set(m.drawn),rest=Array.from({length:90},(_,i)=>i+1).filter(n=>!used.has(n));
 return {...m,seq:m.seq+1,drawn:[...m.drawn,rest[pick(rest.length)]],deadline:now+DRAW_MS,votes:{}}
}
export const resultText=(l,m)=>m?.winner?(l.seats[m.winner]?.name||'Oyuncu')+' TOMBALA YAPTI!':'Tüm sayılar çekildi';

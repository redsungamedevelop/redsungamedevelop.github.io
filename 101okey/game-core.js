export const SEATS=Array.from({length:8},(_,i)=>'s'+i);
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const randomInt=n=>{const a=new Uint32Array(1),limit=2**32-(2**32%n);do{crypto.getRandomValues(a)}while(a[0]>=limit);return a[0]%n};
export function roomCode(){return Array.from({length:8},()=>alphabet[randomInt(alphabet.length)]).join('')}
export function shuffle(array){const a=[...array];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
export const occupied=r=>SEATS.filter(s=>r?.seats?.[s]?.uid);
export const ownSeat=(r,uid)=>occupied(r).find(s=>r.seats[s].uid===uid)||null;
export const playersCount=r=>occupied(r).length;
export function makeCard(){
  // Every row contains exactly five numbers. Every column has at least one number.
  // Values ascend from top to bottom within their decade.
  for(;;){
    const layout=Array.from({length:3},()=>new Set(shuffle([...Array(9).keys()]).slice(0,5)));
    if([...Array(9).keys()].some(c=>layout.every(row=>!row.has(c))))continue;
    const card=Array.from({length:3},()=>Array(9).fill(0));
    for(let c=0;c<9;c++){
      const a=c===0?1:c*10,b=c===8?90:c*10+9;
      const rows=[0,1,2].filter(r=>layout[r].has(c));
      const nums=shuffle(Array.from({length:b-a+1},(_,i)=>a+i)).slice(0,rows.length).sort((a,b)=>a-b);
      rows.forEach((r,i)=>card[r][c]=nums[i]);
    }return card;
  }
}
export const packCard=card=>card.flat().map(n=>String(n).padStart(2,'0')).join('');
export function unpackCard(packed){if(typeof packed!=='string'||!/^\d{54}$/.test(packed))return null;const flat=packed.match(/../g).map(Number);return [flat.slice(0,9),flat.slice(9,18),flat.slice(18,27)]}
export function newGame(r){const cards={};const used=new Set();for(const s of occupied(r)){let c;do{c=packCard(makeCard())}while(used.has(c));used.add(c);cards[s]=c}return {cards,startedAt:Date.now()}}
export const drawKey=n=>'n'+String(n).padStart(2,'0');
export function drawnList(r){return Object.entries(r?.draws||{}).filter(([k,v])=>/^n(?:0[1-9]|[1-8][0-9]|90)$/.test(k)&&Number.isFinite(v)).sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0])).map(([k])=>Number(k.slice(1)))}
export function nextNumber(r){const called=new Set(drawnList(r));const remaining=Array.from({length:90},(_,i)=>i+1).filter(n=>!called.has(n));return remaining.length?remaining[randomInt(remaining.length)]:null}
export function milestones(r){
  const list=drawnList(r),turn=new Map(list.map((n,i)=>[n,i+1]));const scores=[[],[],[]];
  for(const s of occupied(r)){
    const card=unpackCard(r?.game?.cards?.[s]);if(!card)continue;
    const rowTimes=card.map(row=>Math.max(...row.filter(Boolean).map(n=>turn.get(n)||Infinity))).sort((a,b)=>a-b);
    rowTimes.forEach((t,i)=>{if(Number.isFinite(t))scores[i].push({seat:s,turn:t,name:r.seats[s].name})});
  }
  return scores.map(score=>{if(!score.length)return null;const earliest=Math.min(...score.map(x=>x.turn));return {turn:earliest,winners:score.filter(x=>x.turn===earliest)}});
}
export const isFinished=r=>Boolean(milestones(r)[2])||drawnList(r).length===90;

export function hand(x,y,k='open'){
  const pos=(dx,dy)=>({x:x+dx,y:y+dy})
  const h=Array.from({length:21},()=>pos(0,95))
  h[0]=pos(0,180);h[5]=pos(-35,90);h[17]=pos(35,90)
  for(const [j,i] of [8,12,16,20].entries()){
    h[i-2]=pos(j*25-30,55);h[i]=pos(j*25-30,0)
  }
  h[4]=pos(-85,75)
  if(k==='four'||k==='six'){
    for(const i of (k==='four'?[12,16,20]:[16,20]))h[i]=pos(0,110)
  }else if(k!=='open'){
    h[4]=pos(0,0);h[8]=pos(70,0);h[12]=pos(-70,0)
    if(k!=='spin')h[8]=pos(1,0)
    if(k!=='grab')h[12]=pos(0,2)
    if(k==='all')h[16]=h[20]=pos(2,2)
  }
  return h
}
export const pair=(a,b,k,y=300)=>[hand(a,y,k),hand(b,y,k)]

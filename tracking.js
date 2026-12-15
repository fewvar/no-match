const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const size=h=>Math.max(1,distance(h[0],h[9]),distance(h[5],h[17]))
const anchors=[0,5,9,13,17]
function cost(track,input,t){
  const dt=Math.min(75,t-track.t)
  let d=0
  for(const i of anchors){
    const p=input.h[i],q=track.h[i]
    d+=Math.hypot(p.x-q.x-track.vx*dt,p.y-q.y-track.vy*dt)
  }
  const swap=track.side&&input.side&&input.side!==track.side
  return d/(anchors.length*input.s)+(swap?.48:0)+Math.min(.4,Math.max(0,t-track.t-50)*.003)
}
// Optimise the pair jointly. Greedy matching can steal the second hand's only match.
function match(inputs,tracks,t){
  const [a,b]=inputs
  if(!a)return
  let best=Infinity
  const options=[null,...tracks]
  for(const x of options){
    const ca=x?cost(x,a,t):1.65
    if(ca>=best||ca>1.65)continue
    for(const y of b?options:[null]){
      if(x&&x===y)continue
      const total=ca+(y?cost(y,b,t):1.65)
      if(total<best){best=total;a.track=x;if(b)b.track=y}
    }
  }
}
function smooth(track,h,s,t){
  const dt=Math.max(1,t-track.t),old=track.h
  const fresh=dt>110
  let dx=0,dy=0
  for(const i of anchors){dx+=h[i].x-old[i].x;dy+=h[i].y-old[i].y}
  dx/=anchors.length;dy/=anchors.length
  const speed=Math.hypot(dx,dy)/s*16.67/dt
  const palmGain=1-Math.exp(-dt/(5+48/(1+Math.pow(speed/.05,3))))
  const mix=1-Math.exp(-dt/20)
  track.vx=fresh?0:track.vx*(1-mix)+mix*dx*palmGain/dt
  track.vy=fresh?0:track.vy*(1-mix)+mix*dy*palmGain/dt
  for(let i=0;i<21;i++){
    const p=h[i],q=old[i]
    const rx=p.x-q.x-dx,ry=p.y-q.y-dy
    const jump=Math.hypot(rx,ry)/s
    // Damp isolated landmark jumps once, without slowing the whole palm.
    const outlier=jump>.58&&dt<55&&!q.spike
    const gain=outlier?.16:1-Math.exp(-dt/(6+58/(1+(jump*16.67/dt/.10)**3)))
    if(!fresh){
      p.x=q.x+dx*palmGain+rx*gain
      p.y=q.y+dy*palmGain+ry*gain
    }
    p.spike=outlier
    const alpha=outlier||fresh?0:1-Math.exp(-dt/23)
    p.vx=alpha?((q.vx||0)*(1-alpha)+alpha*(p.x-q.x)/dt):0
    p.vy=alpha?((q.vy||0)*(1-alpha)+alpha*(p.y-q.y)/dt):0
    p.span=s
  }
  track.frames=fresh?1:track.frames+1
  track.h=h;track.t=t;track.s=s
}
// Predict only displayed positions. Gesture decisions always use measured poses.
export function predict(p,age,out){
  const speed=Math.hypot(p.vx||0,p.vy||0),s=p.span||1
  const lead=Math.min(32,Math.max(0,age),.27*s/(speed||1))
  const k=lead*Math.max(0,Math.min(1,speed*230/s-.11))*Math.max(0,Math.min(1,(105-age)/48))
  out.x=p.x+(p.vx||0)*k;out.y=p.y+(p.vy||0)*k
  return out
}
export class Tracks{
  constructor(){this.items=[];this.serial=0}
  update(raw,sides,time){
    this.items=this.items.filter(o=>time-o.t<240)
    const inputs=[]
    raw.forEach((h,i)=>{
      const s=size(h)
      if(inputs.some(q=>distance(q.h[0],h[0])+distance(q.h[9],h[9])<.43*Math.min(q.s,s)))return
      inputs.push({h,s,side:sides[i]})
    })
    match(inputs,this.items,time)
    return inputs.map(({h,s,side,track})=>{
      if(!track){
        track={id:++this.serial,h,side,t:time,vx:0,vy:0,frames:1}
        this.items.push(track)
      }else smooth(track,h,s,time)
      return track
    }).filter(o=>o.frames>=2).sort((a,b)=>a.id-b.id)
  }
}

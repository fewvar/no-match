const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const size=h=>Math.max(1,distance(h[0],h[9]),distance(h[5],h[17]))
// Match palms before smoothing. Never pair fingertips from different tracks.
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
    const pairs=[]
    for(const input of inputs)for(const track of this.items){
      const {h,s,side}=input
      const old=track.h,dt=Math.min(75,time-track.t)
      const error=[0,5,9,17].reduce((d,i)=>d+Math.hypot(h[i].x-old[i].x-track.vx*dt,h[i].y-old[i].y-track.vy*dt),0)/(4*s)
      const cost=error+(track.side&&side&&side!==track.side?.56:0)
      if(cost<1.6)pairs.push({input,track,cost})
    }
    const used=new Set()
    for(const pair of pairs.sort((a,b)=>a.cost-b.cost)){
      if(pair.input.track||used.has(pair.track))continue
      pair.input.track=pair.track;used.add(pair.track)
    }
    return inputs.map(({h,s,side,track})=>{
      if(!track){
        track={id:++this.serial,h,side,t:time,vx:0,vy:0,frames:1}
        this.items.push(track)
      }else{
        const dt=Math.max(1,time-track.t),old=track.h
        const dx=h[9].x-old[9].x,dy=h[9].y-old[9].y
        track.vx=.55*track.vx+.45*dx/dt;track.vy=.55*track.vy+.45*dy/dt
        track.h=h.map((p,i)=>{
          const q=old[i],jump=Math.hypot(p.x-q.x-dx,p.y-q.y-dy)/s
          const gain=1-Math.exp(-dt/(distance(p,q)>.09*s?9:35))
          const k=jump>.62&&dt<55?.22:gain
          return {...p,x:q.x+(p.x-q.x)*k,y:q.y+(p.y-q.y)*k}
        })
        track.frames=dt>125?1:track.frames+1
        track.t=time
      }
      return track
    }).filter(o=>o.frames>=2).sort((a,b)=>a.id-b.id)
  }
}

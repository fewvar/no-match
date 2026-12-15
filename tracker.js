// Grayscale patch tracking at reduced resolution. All coordinates here are sample pixels.
let points=[],prev,w,h,uid=0,epoch=-1
function corners(g){
  const best=new Map()
  for(let y=10;y<h-10;y+=2)for(let x=10;x<w-10;x+=2){
    let xx=0,xy=0,yy=0
    for(let i=-2;i<=2;i+=2)for(let j=-2;j<=2;j+=2){
      const k=(y+i)*w+x+j,a=g[k+1]-g[k-1],b=g[k+w]-g[k-w]
      xx+=a*a;xy+=a*b;yy+=b*b
    }
    const score=xx+yy-Math.sqrt((xx-yy)**2+4*xy*xy)
    if(score<1400)continue
    const cell=(y>>4)*1000+(x>>4)
    if(!(best.get(cell)?.score>=score))best.set(cell,{x,y,score})
  }
  return [...best.values()].sort((a,b)=>b.score-a.score)
}
function follow(p,g){
  let cost=Infinity,bx,by
  const ox=p.x,oy=p.y
  function test(x,y,step){
    if(x<6||y<6||x>=w-6||y>=h-6)return
    let error=0
    for(let i=-5;i<=5;i+=step){
      const a=(oy+i)*w+ox,b=(y+i)*w+x
      for(let j=-5;j<=5;j+=step)error+=Math.abs(prev[a+j]-g[b+j])
    }
    error/=step===2?36:121
    error+=.055*((x-ox-p.dx)**2+(y-oy-p.dy)**2)
    if(error<cost){cost=error;bx=x;by=y}
  }
  test(ox,oy,2)
  for(let i=-12;i<=12;i+=2)for(let j=-12;j<=12;j+=2)test(ox+j+p.dx,oy+i+p.dy,2)
  const cx=bx,cy=by
  cost=Infinity
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)test(cx+j,cy+i,1)
  // A flat region cannot sustain a lock after an occlusion.
  let lo=255,hi=0
  for(let i=-5;i<=5;i+=2)for(let j=-5;j<=5;j+=2){
    const value=g[(by+i)*w+bx+j]
    lo=Math.min(lo,value);hi=Math.max(hi,value)
  }
  if(cost>30||hi-lo<14)return ++p.lost<3
  p.dx=bx-ox;p.dy=by-oy;p.x=bx;p.y=by;p.lost=0
  return true
}
function add(x,y,locked){
  points.push({id:++uid,x,y,dx:0,dy:0,lost:0,locked})
}
onmessage=({data:d})=>{
  if(epoch!==d.epoch){points=[];prev=null;epoch=d.epoch}
  w=d.w;h=d.h
  const g=new Uint8Array(w*h),a=new Uint8Array(d.buffer)
  for(let i=0;i<g.length;i++)g[i]=(a[4*i]+2*a[4*i+1]+a[4*i+2])>>2
  let changed=0
  if(prev){
    for(let i=0;i<g.length;i+=4)if(Math.abs(g[i]-prev[i])>27)changed++
    points=points.filter(p=>follow(p,g))
  }
  const candidates=corners(g),radius=Math.min(w,h)*.15
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
  let missed=false
  for(const tap of d.taps){
    const t={x:tap.x*w,y:tap.y*h}
    const hit=points.filter(p=>p.locked).sort((a,b)=>dist(t,a)-dist(t,b))[0]
    if(hit&&dist(hit,t)<radius){points.splice(points.indexOf(hit),1);continue}
    const near=candidates.filter(p=>dist(t,p)<radius).sort((a,b)=>dist(t,a)-dist(t,b))[0]
    if(!near){missed=true;continue}
    if(!tap.multi)points.forEach(p=>p.locked=false)
    if(points.filter(p=>p.locked).length>=7)continue
    points=points.filter(p=>dist(near,p)>radius*.45)
    add(near.x,near.y,true)
  }
  const visible=[]
  for(const p of points.sort((a,b)=>Number(b.locked)-Number(a.locked))){
    if(p.locked||p.y>h*.1&&p.y<h*.81&&visible.every(q=>dist(p,q)>radius*.48))visible.push(p)
  }
  points=visible
  for(const p of candidates){
    if(points.length>=18)break
    if(p.y>h*.1&&p.y<h*.81&&points.every(q=>dist(p,q)>radius*.53))add(p.x,p.y,false)
  }
  for(const p of points){
    let delta=0
    if(prev)for(let y=-4;y<=4;y+=2)for(let x=-4;x<=4;x+=2){
      const k=(p.y+y)*w+p.x+x
      delta+=Math.abs(g[k]-prev[k])
    }
    p.energy=Math.max((p.energy||0)*.62,delta/25)
  }
  prev=g
  postMessage({epoch,missed,change:changed*4/g.length,points:points.map(p=>({...p,x:p.x/w,y:p.y/h}))})
}

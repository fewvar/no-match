const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})
const mean=points=>points.reduce((p,q,i)=>mix(p,q,1/(i+1)),{x:0,y:0})
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const ids=[4,8,12,16,20]
function angle(p,c){return Math.atan2(p.y-c.y,p.x-c.x)}
function around(points){
  const c=mean(points)
  return points.sort((a,b)=>angle(a,c)-angle(b,c))
}
export function pose(h){
  const s=Math.max(1,dist(h[0],h[9]),dist(h[5],h[17]))
  const tips=ids.map(i=>h[i]),center=mean(tips)
  const index=dist(h[4],h[8])/s,middle=dist(h[4],h[12])/s
  const triple=Math.max(index,middle)<.41
  const kind=triple?'corner':index<.31?'grab':middle<.31?'spin':'open'
  const p=triple?mean(tips.slice(0,3)):mix(h[4],h[kind==='spin'?12:8],.5)
  const curled=i=>dist(h[i],h[0])<dist(h[i-2],h[0])*1.06
  const form=index>.6&&!curled(8)&&curled(16)&&curled(20)?(curled(12)?4:6):0
  const palm=mean([h[0],h[5],h[9],h[17]])
  const open=kind==='open'&&[8,12,16,20].every(i=>!curled(i))
  return {s,tips,center,kind,p,form,palm,open,fist:[8,12,16,20].every(curled),bunch:tips.every(v=>dist(v,center)<.52*s)}
}
function rotate(o,dx,dy,dz=0){
  const cx=Math.cos(dx),sx=Math.sin(dx),cy=Math.cos(dy),sy=Math.sin(dy)
  const cz=Math.cos(dz),sz=Math.sin(dz)
  for(const p of o.v){
    const x=p.x*cx-p.z*sx,z=p.x*sx+p.z*cx
    const y=p.y*cy-z*sy
    p.z=p.y*sy+z*cy
    p.x=x*cz-y*sz;p.y=x*sz+y*cz
  }
}
function model(points,n=0){
  const c=mean(points),v=points.map(p=>({x:p.x-c.x,y:p.y-c.y,z:p.z||0}))
  const base=Array.from({length:n||v.length},(_,i)=>i)
  const faces=n?[base,base.map(i=>i+n),...base.map(i=>[i,(i+1)%n,(i+1)%n+n,i+n])]:[base]
  const edges=new Map()
  for(const f of faces)f.forEach((a,i)=>{
    const b=f[(i+1)%f.length]
    edges.set(Math.min(a,b)+':'+Math.max(a,b),[a,b])
  })
  return {...c,v,faces,edges:[...edges.values()]}
}
function cube(a,b){
  const c=mix(a,b,.5),d=dist(a,b)*.32
  const obj=model([-d,d].flatMap(z=>[[-d,-d],[d,-d],[d,d],[-d,d]].map(([x,y])=>({x:x+c.x,y:y+c.y,z}))),4)
  rotate(obj,.51,-.39,.08)
  return obj
}
function project(o){
  return o.v.map(v=>{
    const f=1/Math.max(.5,1+v.z/1900)
    return {x:o.x+v.x*f,y:o.y+v.y*f}
  })
}
function hit(o,p,r){
  const v=project(o)
  if(v.some(q=>dist(q,p)<r))return true
  return o.faces.some(face=>{
    let inside=false
    face.forEach((i,j)=>{
      const a=v[i],b=v[face[(j+1)%face.length]]
      if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside
    })
    return inside
  })
}
function stroke(c,v,closed=true){
  c.beginPath();c.moveTo(v[0].x,v[0].y)
  for(const p of v.slice(1))c.lineTo(p.x,p.y)
  if(closed)c.closePath()
}
function hologram(c,o,active,unit){
  const v=project(o)
  c.save()
  const depth=f=>f.reduce((z,i)=>z+o.v[i].z,0)/f.length
  for(const f of [...o.faces].sort((a,b)=>depth(b)-depth(a))){
    const pts=f.map(i=>v[i])
    stroke(c,pts)
    const grad=c.createLinearGradient(pts[0].x,pts[0].y,pts[2].x,pts[2].y)
    grad.addColorStop(0,active?'#ceff9b55':'#95ffed44')
    grad.addColorStop(1,'#5581ff12')
    c.fillStyle=grad;c.fill()
  }
  c.beginPath()
  for(const [a,b] of o.edges){c.moveTo(v[a].x,v[a].y);c.lineTo(v[b].x,v[b].y)}
  c.strokeStyle=active?'#aaff80':'#afffff'
  c.globalAlpha=.16;c.lineWidth=4*unit;c.stroke()
  c.globalAlpha=1;c.lineWidth=1.35*unit;c.stroke()
  c.lineWidth=.65*unit;c.strokeStyle='#fff';c.stroke()
  c.restore()
}
// Particles start on the edges of every object. A cell index bounds link searches.
export function scatter(objects,now,unit){
  const edges=objects.flatMap(o=>{
    const v=project(o)
    return o.edges.map(([a,b])=>[v[a],v[b]])
  })
  const count=Math.min(1800,680+edges.length*24)
  const particles=Array.from({length:count},(_,i)=>{
    const [a,b]=edges[i%edges.length],p=mix(a,b,Math.random())
    const t=Math.random()*Math.PI*2,s=unit*(55+Math.random()**2*600)
    return {...p,u:s*Math.cos(t),v:s*Math.sin(t),size:unit*(1+Math.random()*2.5)}
  })
  return (c,time)=>{
    const t=(time-now)/1000
    if(t>2.65)return false
    const travel=1-Math.exp(-2.2*t),cell=42*unit,map=new Map()
    c.save();c.globalAlpha=clamp((2.65-t)/1.15,0,1)
    c.beginPath()
    for(let i=0;i<particles.length;i++){
      const p=particles[i]
      p.a=p.x+p.u*travel;p.b=p.y+p.v*travel+unit*28*t*t
      if(i%4)continue
      const k=Math.floor(p.a/cell)+Math.floor(p.b/cell)*8192
      let links=0
      for(const d of [-8193,-8192,-8191,-1,0,1,8191,8192,8193]){
        const q=map.get(k+d)
        if(q&&(p.a-q.a)**2+(p.b-q.b)**2<cell*cell*1.6){
          c.moveTo(p.a,p.b);c.lineTo(q.a,q.b)
          if(++links===3)break
        }
      }
      map.set(k,p)
    }
    c.lineWidth=.85*unit;c.strokeStyle='#a1faff88';c.stroke()
    c.fillStyle='#ccffff'
    for(const p of particles)c.fillRect(p.a,p.b,p.size,p.size)
    c.restore();return true
  }
}
export class Space{
  constructor(status){
    this.drawing=false;this.fistLocked=false;this.prevTime=0
    this.status=msg=>status(this.drawing?('РИСОВАНИЕ'+(msg?' · '+msg:'')):msg)
    this.objects=[];this.draft=[];this.w=this.h=0
    this.clearInput()
  }
  clearInput(){
    this.action=null;this.preview=null;this.join=null;this.hold=null
    this.fistStart=this.openStart=null
    this.last=0;this.block=false;this.cursor=null;this.swipe=null
    this.dirty=true
  }
  resize(w,h){
    if(w===this.w&&h===this.h)return
    if(this.w){
      for(const o of this.objects){o.x*=w/this.w;o.y*=h/this.h}
      this.draft=[];this.clearInput()
    }
    this.w=w;this.h=h;this.unit=Math.min(w,h)/720
  }
  add(o){
    this.dirty=true;this.objects.push(o);this.preview=null;this.draft=[]
    this.block=true;this.action=null;this.hold=null
    this.status('Фигура закреплена · разожми пальцы')
  }
  togglePen(hs,sides,t){
    const right=hs.find((h,i)=>sides[i]==='Right')
    if(!right||!right.fist)this.fistStart=null
    if(!right||!right.open)this.openStart=null
    if(this.fistLocked){
      if(right?.open){
        this.openStart??=t
        if(t-this.openStart>=100){this.fistLocked=false;this.fistStart=null;this.status('')}
      }
      return true
    }
    if(!right?.fist||hs.length===2&&hs.every(h=>h.bunch))return false
    this.fistStart??=t
    if(t-this.fistStart>=230){
      this.drawing=!this.drawing;this.fistLocked=true;this.draft=[]
      this.clearInput();this.status(this.drawing?'Раскрой ладонь':'Рисование выключено')
    }
    return true
  }
  flick(hand,t){
    if(!hand?.open||this.action||this.drawing||!this.objects.length||t<this.cooldown){
      this.swipe=null;return
    }
    const p=hand.palm,start=this.swipe
    if(!start||t-start.t>230||t-start.last>95||dist(p,start.prev)>hand.s*1.35){
      this.swipe={p,t,last:t,prev:p};return
    }
    const dx=p.x-start.p.x,dy=p.y-start.p.y,dt=t-start.t
    start.prev=p;start.last=t
    if(dt<45||Math.abs(dx)<Math.max(hand.s*.85,80*this.unit)||Math.abs(dx)<Math.abs(dy)*2)return
    const speed=dx/(dt*this.unit)
    if(Math.abs(speed)<.67)return
    // Positive rotation moves the near face to the right.
    for(const o of this.objects)o.speed=Math.sign(dx)*clamp(Math.abs(speed)*4.5,3,11)
    this.cooldown=t+520;this.swipe=null
  }
  advance(t){
    const dt=clamp((t-(this.prevTime||t))/1000,0,.08)
    this.prevTime=t
    const decay=Math.exp(-1.18*dt)
    for(const o of this.objects){
      if(!o.speed)continue
      if(this.action?.o===o){o.speed=0;continue}
      rotate(o,o.speed*(1-decay)/1.18,0)
      o.speed*=decay
      if(Math.abs(o.speed)<.04)o.speed=0
      this.dirty=true
    }
  }
  update(hands,t,sides=[]){
    const u=this.unit,hs=hands.map(pose),[a,b]=hs
    if(this.burst)return
    if(!a){
      this.fistStart=this.openStart=null
      if(t-this.last>260&&this.last){this.clearInput();this.status(this.drawing||this.objects.length?'':'Два щипка в воздухе · разведи руки')}
      return
    }
    if(t-this.last>180)this.fistStart=this.openStart=null
    this.last=t
    if(this.togglePen(hs,sides,t)){this.swipe=null;return}
    this.flick(!b?a:null,t)
    if(this.drawing){
      // A point commits only after a deliberate single pinch and release.
      if(this.block){
        if(hs.every(h=>h.kind==='open'))this.block=false
        return
      }
      const pen=hs.find(h=>h.kind==='grab'&&!h.fist)
      if(pen){
        this.action={type:'point',p:pen.p}
        this.status('Отпусти для точки')
      }else if(this.action?.type==='point'){
        const act=this.action
        act.release??=t
        if(t-act.release<85)return
        this.action=null
        if(this.draft.length>=3&&dist(act.p,this.draft[0])<55*u){
          this.add(model(this.draft));return
        }
        if(!this.draft.length||dist(act.p,this.draft.at(-1))>24*u)this.draft.push(act.p)
      }else this.status(this.draft.length>=3?'Замкни у первой точки':'Щипок для точки')
      this.cursor=pen?.p||a.tips[1];this.dirty=true
      return
    }
    if(this.action||this.preview)this.dirty=true
    if(b&&this.objects.length){
      const scale=(a.s+b.s)/2,gap=dist(a.center,b.center)
      const close=a.kind==="open"&&b.kind==="open"&&!a.fist&&!b.fist&&a.tips.every((p,i)=>dist(p,b.tips[i])<.88*scale)
      if((close||a.bunch&&b.bunch&&gap<1.3*scale)&&gap<1.4*scale){
        this.join??={time:t,scale,gap}
        if(t-this.join.time>180)this.join.armed=true
        this.action=this.preview=this.hold=null
        this.status(this.join.armed?'Разведи руки в стороны':'Удерживай кончики вместе')
        return
      }
      if(this.join?.armed&&t-this.join.time<2000){
        if(Math.abs(a.center.x-b.center.x)>this.join.gap+1.35*this.join.scale){
          this.burst=scatter(this.objects,t,u)
          this.objects=[];this.draft=[];this.clearInput();this.status('')
        }
        return
      }
      this.join=null
    }
    if(this.join&&t-this.join.time<2000)return
    this.join=null
    if(this.block){
      if(hs.every(h=>h.kind==='open'&&!h.form)){this.block=false;this.status('')}
      return
    }
    const grips=hs.filter(h=>h.kind==='grab')
    const pick=p=>this.objects.findLast(o=>hit(o,p,24*u))
    let act=this.action
    if(act?.type==='cube'||act?.type==='scale'){
      if(grips.length===2){
        const [l,r]=grips.map(h=>h.p).sort((a,b)=>a.x-b.x)
        if(act.type==='cube')this.preview=cube(l,r)
        else{
          const d=dist(l,r),ang=angle(r,l),m=mix(l,r,.5)
          const k=clamp(d/act.d,.85,1.15)
          const size=Math.max(...act.o.v.map(v=>Math.hypot(v.x,v.y,v.z)))
          if(size*k>25*u&&size*k<780*u)for(const v of act.o.v){v.x*=k;v.y*=k;v.z*=k}
          rotate(act.o,0,0,ang-act.ang)
          act.o.x+=m.x-act.m.x;act.o.y+=m.y-act.m.y
          Object.assign(act,{d:Math.max(1,d),ang,m})
        }
        act.release=null;return
      }
      if(!b)return
      act.release??=t
      if(t-act.release<90)return
      if(this.preview)this.add(this.preview)
      else{this.action=null;this.block=true;this.status('')}
      return
    }
    if(grips.length===2&&(!act||act.type==='grab')){
      const [l,r]=grips.map(h=>h.p).sort((a,b)=>a.x-b.x)
      const o=act?.o||pick(l)||pick(r)
      if(dist(l,r)<55*u)return
      this.action=o?{type:'scale',o,d:dist(l,r),ang:angle(r,l),m:mix(l,r,.5)}:{type:'cube'}
      if(!o)this.preview=cube(l,r)
      this.status(o?'Масштаб и наклон':'Разожми пальцы для фиксации')
      return
    }
    if(act&&act.type!=='corner'&&hs.some(h=>h.kind==='corner'&&dist(h.p,act.p)<h.s*.55)){
      this.action=act=null
    }
    if(act){
      const h=hs.reduce((x,y)=>dist(x.p,act.p)<dist(y.p,act.p)?x:y)
      if(h.kind!==act.kind&&!(act.kind==='grab'&&dist(h.tips[0],h.tips[1])<h.s*.42)){
        act.release??=t
        if(t-act.release<85)return
        this.action=null;this.status('')
        return
      }
      act.release=null
      const p=h.p,dx=p.x-act.p.x,dy=p.y-act.p.y,o=act.o
      if(act.type==='grab'){o.x+=dx;o.y+=dy}
      if(act.type==='spin')rotate(o,dx/(120*u),dy/(120*u))
      if(act.type==='corner'){
        const v=o.v[act.i],k=Math.max(.5,1+v.z/1900)
        v.x=(p.x-o.x)*k;v.y=(p.y-o.y)*k
      }
      act.p=p;return
    }
    if(b&&a.form&&a.form===b.form&&!this.draft.length){
      if(this.hold?.n!==a.form)this.hold={n:a.form,t}
      const pts=a.form===4?around([...a.tips.slice(0,2),...b.tips.slice(0,2)]):
        [...a.tips.slice(0,3),...b.tips.slice(0,3)].map((p,i)=>({...p,z:(i<3?-1:1)*65*u}))
      if(a.form===6){
        const c=mean(pts)
        for(const p of pts){p.x+=(p.x-c.x)*p.z/1900;p.y+=(p.y-c.y)*p.z/1900}
      }
      this.preview=model(pts,a.form===6?3:0)
      this.status('Фиксация '+Math.min(100,Math.round((t-this.hold.t)/6))+'%')
      if(t-this.hold.t>=600)this.add(this.preview)
      return
    }
    this.preview=this.hold=null
    const h=hs.find(h=>h.kind!=='open')
    this.cursor=h?.p||a.tips[1]
    if(!h){this.status('');return}
    const {p,kind}=h
    let o=pick(p),type=kind,i
    if(kind==='corner'){
      let best=Math.max(45*u,h.s*.42)
      for(const obj of this.objects)project(obj).forEach((q,j)=>{
        if(dist(q,p)<best){best=dist(q,p);i=j;o=obj}
      })
      if(i===undefined)return
    }else if(!o)return
    this.dirty=true
    this.action={type,kind,p,o,i}
    this.status({spin:'Вращение',corner:'Вершина',grab:'Перемещение'}[type])
  }
  draw(c,t){
    this.advance(t)
    // Keep an unchanged transparent canvas in the compositor over live video.
    if(!this.dirty&&!this.preview&&!this.burst)return
    this.dirty=false
    c.clearRect(0,0,this.w,this.h)
    if(this.burst){
      if(!this.burst(c,t)){this.burst=null;this.status('')}
      return
    }
    for(const o of this.objects)hologram(c,o,o===this.action?.o,this.unit)
    if(this.preview)hologram(c,this.preview,true,this.unit)
    if(this.draft.length||this.action?.type==='point'){
      c.save();c.strokeStyle='#bcffea';c.lineWidth=1.6*this.unit
      const v=[...this.draft]
      const tip=this.action?.p||this.cursor
      if(tip)v.push(tip)
      stroke(c,v,false);c.stroke()
      for(const p of v)c.strokeRect(p.x-4,p.y-4,8,8)
      c.restore()
    }
  }
}

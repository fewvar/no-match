import {predict} from './tracking.js'
import {FaceMenu,faceAt,fallbackFX} from './faces.js'
import {renderer} from './gpu.js'
import {Stars} from './stars.js'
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
// World-space knuckle bend plus the vertical component of the palm normal.
function cupped(h,s){
  const w=h.map(p=>p.world)
  if(!w.every(Boolean))return false
  const vec=(a,b)=>[b.x-a.x,b.y-a.y,b.z-a.z]
  const len=v=>Math.hypot(...v)
  const a=vec(w[0],w[5]),b=vec(w[0],w[17])
  const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  const sign=h[0].side==='Left'?-1:1
  const up=-sign*n[1]/Math.max(len(n),1e-8)
  const back=sign*n[2]/Math.max(len(n),1e-8)
  const bend=[8,12,16,20].filter(i=>{
    const v=vec(w[i-3],w[i-2]),u=vec(w[i-2],w[i])
    const dot=v.reduce((r,x,j)=>r+x*u[j],0)/(len(v)*len(u))
    return dot<.94&&dot>-.55
  }).length
  const raised=mean([h[8],h[12],h[16],h[20]]).y<mean([h[5],h[9],h[17]]).y-.06*s
  return up>.52&&back<.55&&raised&&bend>=2&&dist(h[4],h[20])>.82*s
}
export function pose(h,id){
  const s=Math.max(1,dist(h[0],h[9]),dist(h[5],h[17]))
  const tips=ids.map(i=>h[i]),center=mean(tips)
  const index=dist(h[4],h[8])/s,middle=dist(h[4],h[12])/s
  const triple=Math.max(index,middle)<.31&&dist(h[8],h[12])<.34*s
  const kind=triple?'corner':index<.31?'grab':middle<.31?'spin':'open'
  const p=triple?mean(tips.slice(0,3)):mix(h[4],h[kind==='spin'?12:8],.5)
  const curled=i=>dist(h[i],h[0])<dist(h[i-2],h[0])*1.06
  const form=index>.6&&!curled(8)&&curled(16)&&curled(20)?(curled(12)?4:6):0
  const palm=mean([h[0],h[5],h[9],h[17]])
  const open=kind==='open'&&[8,12,16,20].every(i=>!curled(i))
  return {id,index,middle,tip:h[8],cup:kind==='open'&&cupped(h,s),s,tips,center,kind,p,form,palm,open,fist:[8,12,16,20].every(curled),bunch:tips.every(v=>dist(v,center)<.52*s)}
}
function turn(m,a,b,r=0){
  const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),cr=Math.cos(r),sr=Math.sin(r)
  for(let i=0;i<9;i+=3){
    const oldY=m[i+1],x=m[i]*ca-m[i+2]*sa,z=m[i]*sa+m[i+2]*ca,y=m[i+1]*cb-z*sb
    m[i]=x*cr-y*sr;m[i+1]=x*sr+y*cr;m[i+2]=z*cb+sb*oldY
  }
}
function rotate(o,dx,dy,dz=0){
  if(o.matrix)turn(o.matrix,dx,dy,dz)
  const cx=Math.cos(dx),sx=Math.sin(dx),cy=Math.cos(dy),sy=Math.sin(dy)
  const cz=Math.cos(dz),sz=Math.sin(dz)
  for(const p of o.v){
    const x=p.x*cx-p.z*sx,z=p.x*sx+p.z*cx
    const y=p.y*cy-z*sy
    p.z=p.y*sy+z*cy
    p.x=x*cz-y*sz;p.y=x*sz+y*cz
  }
}
function model(points,n=0,custom){
  const c=mean(points),v=points.map(p=>({x:p.x-c.x,y:p.y-c.y,z:p.z||0}))
  const base=Array.from({length:n||v.length},(_,i)=>i)
  const faces=custom||(n?[[...base].reverse(),base.map(i=>i+n),...base.map(i=>[i,(i+1)%n,(i+1)%n+n,i+n])]:[base])
  const edges=new Map()
  for(const f of faces)f.forEach((a,i)=>{
    const b=f[(i+1)%f.length]
    edges.set(Math.min(a,b)+':'+Math.max(a,b),[a,b])
  })
  return {...c,v,faces,edges:[...edges.values()],solid:faces.length>1}
}
function cube(a,b){
  const c=mix(a,b,.5),d=dist(a,b)*.32
  const obj=model([-d,d].flatMap(z=>[[-d,-d],[d,-d],[d,d],[-d,d]].map(([x,y])=>({x:x+c.x,y:y+c.y,z}))),4)
  rotate(obj,.68,.43,0)
  return obj
}
// Two convex caps over a shared outline. Extra rings round out the lobes of the heart.
function jewel(i,c,d){
  const n=i===0?80:i===1?16:7
  const ring=(scale,z,offset=0)=>Array.from({length:n},(_,j)=>{
    const t=j*2*Math.PI/n+offset
    const r=i===1?(j%2?.54:1.28):.85
    const x=i===0?1.13*Math.sin(t)**3:r*Math.sin(t)
    const y=i===0?-(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t)+2)/14:-r*Math.cos(t)
    return {x:c.x+d*x*scale,y:c.y+d*y*scale,z:z*d}
  })
  let pts=ring(1,0),faces=[]
  for(const sign of [-1,1]){
    let start=0
    const add=(...f)=>faces.push(sign===1?f:f.reverse())
    if(i===0){
      for(let layer=1;layer<=6;layer++){
        const a=layer*Math.PI/14,offset=pts.length
        const k=Math.cos(a)
        const row=ring(k,sign*.61*Math.sin(a))
        row.forEach((p,j)=>{
          const t=j*2*Math.PI/n,blend=Math.sin(a)**2
          p.x+=(c.x+d*k*Math.sin(t)-p.x)*blend
          p.y+=(c.y-d*k*Math.cos(t)-p.y)*blend
        })
        pts.push(...row)
        for(let j=0;j<n;j++){
          const k=(j+1)%n
          add(start+j,start+k,offset+k);add(start+j,offset+k,offset+j)
        }
        start=offset
      }
    }else if(i!==1){
      const offset=pts.length
      pts.push(...ring(.82,sign*.52,sign*.48))
      for(let j=0;j<n;j++){
        const k=(j+1)%n
        add(j,k,offset+k);add(j,offset+k,offset+j)
      }
      start=offset
    }
    const pole=pts.length
    pts.push({x:c.x,y:c.y,z:sign*d*[.61,.47,1.52][i]})
    for(let j=0;j<n;j++)add(start+j,start+(j+1)%n,pole)
  }
  const o=model(pts,0,faces)
  o.x=c.x;o.y=c.y;o.jewel=i
  if(i===2)rotate(o,.42,1.3,-.24)
  else rotate(o,.23,-.12)
  return o
}
export const labels=['Сердце','Звезда','Кристалл','Куб','Призма','Пирамида','Октаэдр','Квадрат','Треугольник']
export function createObject(i,c,d){
  if(i<3)return jewel(i,c,d)
  i-=3
  if(i===0)return cube({x:c.x-d/.64,y:c.y},{x:c.x+d/.64,y:c.y})
  const points=arr=>arr.map(([x,y,z=0])=>({x:c.x+x*d,y:c.y+y*d,z:z*d}))
  const tri=[[0,-1.15],[1,.65],[-1,.65]]
  const sq=[[-1,-1],[1,-1],[1,1],[-1,1]]
  let o
  if(i===1)o=model(points([-1,1].flatMap(z=>tri.map(([x,y])=>[x,y,z]))),3)
  if(i===2)o=model(points([...sq.map(([x,y])=>[x,y,.6]),[0,0,-1.4]]),0,[[0,1,2,3],[1,0,4],[2,1,4],[3,2,4],[0,3,4]])
  if(i===3)o=model(points([[0,-1.35],[1.2,0],[0,1.35],[-1.2,0],[0,0,-1.2],[0,0,1.2]]),0,
    [0,1,2,3].flatMap(j=>[[j,(j+1)%4,5],[(j+1)%4,j,4]]))
  if(i>=4)o=model(points(i===4?sq:tri))
  o.x=c.x;o.y=c.y
  if(i<4)rotate(o,.52,i===2?-.88:-.32)
  return o
}
function lens(o){
  return Math.max(840,2.4*Math.max(...o.v.map(p=>Math.hypot(p.x,p.y,p.z))))
}
function project(o){
  const focal=lens(o)
  return o.v.map(v=>{
    const f=1/Math.max(.5,1+v.z/focal)
    return {x:o.x+v.x*f,y:o.y+v.y*f,inv:f}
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
  const v=project(o),front=new Set()
  c.save();c.lineJoin='round'
  for(const f of o.faces){
    const pts=f.map(i=>v[i])
    const [a,b,d]=pts
    const cross=(b.x-a.x)*(d.y-a.y)-(b.y-a.y)*(d.x-a.x)
    if(o.solid&&cross>=0)continue
    for(let i=0;i<f.length;i++){
      const x=f[i],y=f[(i+1)%f.length]
      front.add(Math.min(x,y)*o.v.length+Math.max(x,y))
    }
    stroke(c,pts)
    const A=o.v[f[0]],B=o.v[f[1]],D=o.v[f[2]]
    const x=B.x-A.x,y=B.y-A.y,z=B.z-A.z,l=D.x-A.x,m=D.y-A.y,n=D.z-A.z
    const nx=y*n-z*m,ny=z*l-x*n,nz=x*m-y*l
    const light=clamp((-nx*.42-ny*.73-nz*.55)/(Math.hypot(nx,ny,nz)||1),0,1)
    if(o.jewel!==undefined){
      const hue=[355,42,270][o.jewel]
      c.fillStyle='hsl('+hue+',96%,'+Math.round(39+light*41)+'%)'
      c.globalAlpha=.95
    }else{
      c.fillStyle=active?'#a1ffac':'#79e5ff'
      c.globalAlpha=.11+light*.31
    }
    c.fill()
    if(o.jewel===0){c.strokeStyle=c.fillStyle;c.lineWidth=.85;c.stroke()}
  }
  if(o.jewel===0){c.restore();return}
  for(const visible of o.jewel!==undefined?[true]:[false,true]){
    c.beginPath()
    for(const [a,b] of o.edges){
      if(front.has(Math.min(a,b)*o.v.length+Math.max(a,b))!==visible)continue
      c.moveTo(v[a].x,v[a].y);c.lineTo(v[b].x,v[b].y)
    }
    c.setLineDash(visible?[]:[5*unit,6*unit])
    if(o.jewel!==undefined){
      c.strokeStyle=['#ffd4ea','#fff2c2','#f6dfff'][o.jewel]
      c.globalAlpha=active?.75:.4;c.lineWidth=unit;c.stroke()
      continue
    }
    c.strokeStyle=active?'#afff96':'#a8faff'
    if(visible){c.globalAlpha=.16;c.lineWidth=4*unit;c.stroke()}
    c.globalAlpha=visible?1:.32;c.lineWidth=(visible?1.7:1)*unit;c.stroke()
    if(visible){c.lineWidth=.72*unit;c.strokeStyle='#fff';c.stroke()}
  }
  c.restore()
}
// Sample the currently projected edges so both breakup gestures start on the mesh.
function edgesOf(objects){
  return objects.flatMap(o=>{
    const v=project(o)
    return o.edges.map(([a,b])=>[v[a],v[b]])
  })
}

function dissolve(o,now,unit){
  const edges=edgesOf([o])
  const dust=Array.from({length:920},(_,i)=>{
    const [a,b]=edges[i%edges.length],p=mix(a,b,Math.random())
    const angle=Math.random()*Math.PI*2,speed=unit*(22+Math.random()**2*245)
    return {...p,dx:speed*Math.cos(angle),dy:speed*Math.sin(angle),size:unit*(1+Math.random()*2.8),life:620+Math.random()*750}
  })
  return (c,t)=>{
    if(t-now>1370)return false
    c.save();c.fillStyle='#fff'
    for(const p of dust){
      const f=clamp((t-now)/p.life,0,1),k=1-(1-f)**3
      if(f===1)continue
      c.globalAlpha=1-f*f
      c.fillRect(p.x+p.dx*k,p.y+p.dy*k-unit*84*f*f,p.size,p.size)
    }
    c.restore();return true
  }
}
export class Space{
  constructor(status){
    this.fx=new FaceMenu(status)
    this.prevTime=0;this.status=status
    this.dust=[];this.objects=[];this.w=this.h=0
    this.clearInput()
  }
  clearInput(){
    this.fx.reset()
    this.crushAt=null
    this.action=this.preview=this.join=this.hold=this.cursor=this.swipe=null
    this.dualAt=this.fistId=this.owner=this.floatId=this.floating=this.since=this.pinchAt=null
    this.closed=this.first=this.needOpen=this.menu=this.pinched=this.block=false
    this.firstPinch=this.last=0;this.choice=-1;this.dirty=true
  }
  resize(w,h){
    if(w===this.w&&h===this.h)return
    if(this.w){
      for(const o of this.objects){o.x*=w/this.w;o.y*=h/this.h}
      this.clearInput()
    }
    this.w=w;this.h=h;this.unit=Math.min(w,h)/720
  }
  add(o){
    this.dirty=true;this.objects.push(o);this.preview=null
    this.block=true;this.action=null;this.hold=null
    this.status('Фигура закреплена · разожми пальцы')
  }
  layout(){
    const cols=3,rows=3
    const size=Math.min(this.w*.93/cols,this.h*.68/rows,245*this.unit)
    return labels.map((label,i)=>({label,size,x:this.w/2+(i%cols-(cols-1)/2)*size,y:this.h*.46+(Math.floor(i/cols)-(rows-1)/2)*size}))
  }
  fist(hs,t){
    const h=hs.find(h=>h.id===this.fistId)||hs.find(h=>h.fist)
    if(!h||h.cup||this.join||this.burst)return false
    if(h.id!==this.fistId||t-this.fistTime>1150&&!this.closed){
      this.fistId=h.id;this.fistTime=t;this.closed=false;this.first=false;this.since=null
    }
    if(!h.fist){
      this.since=null
      if(h.open){
        this.closed=false
        if(this.needOpen){this.needOpen=false;this.status(this.menu?'Наведи указательный на фигуру':'')}
      }
      return this.needOpen||this.closed
    }
    this.since??=t
    if(!this.closed&&t-this.since>=100){
      this.closed=true;this.fistTime=t;this.swipe=null
      if(!this.first){this.first=true;this.status('Ещё один кулак');return true}
      const wasOpen=this.menu
      this.clearInput()
      this.menu=!wasOpen;this.needOpen=true;this.fistId=h.id;this.closed=true;this.fistTime=t
      this.status('Раскрой ладонь')
    }
    return true
  }
  choose(hs,t){
    const h=hs.find(v=>v.id===this.owner)||(!this.owner&&hs[0])
    if(!h)return
    this.owner=h.id;this.cursor=h.tip
    const hit=this.layout().findIndex(r=>Math.abs(h.tip.x-r.x)<r.size*.5&&Math.abs(h.tip.y-r.y)<r.size*.5)
    if(this.firstPinch&&t-this.firstPinch>1150){this.firstPinch=0;this.choice=-1;this.status('Наведи указательный на фигуру')}
    if(h.index>.46){
      this.pinched=false;this.pinchAt=null
      if(!this.firstPinch&&hit>=0){this.choice=hit;this.aimed=t}
      if(!this.firstPinch&&hit<0&&t-this.aimed>300)this.choice=-1
    }
    if(h.index>.29||this.pinched||this.choice<0)return
    this.pinchAt??=t
    if(t-this.pinchAt<42)return
    this.pinched=true
    if(!this.firstPinch){
      this.firstPinch=t;this.status('Ещё щипок · удерживай второй')
      return
    }
    const p=mix(h.tips[0],h.tips[1],.5)
    const o=createObject(this.choice,p,99*this.unit)
    this.clearInput();this.objects.push(o)
    this.action={type:'grab',kind:'grab',o,p,id:h.id}
    this.status('Перетащи и разожми пальцы')
  }
  hover(hs,t){
    const h=this.floatId?hs.find(v=>v.id===this.floatId&&v.cup):hs.find(v=>v.cup)
    if(!h||!this.objects.length||this.action||this.hold){
      if(this.floating&&t-this.lastCup<(hs.some(v=>v.id===this.floatId&&v.open)?155:320))return true
      if(this.floating){this.floating.speed=1.45;this.status('')}
      this.floating=null;this.floatId=null;return false
    }
    if(this.floatId!==h.id){this.floatId=h.id;this.cupAt=t}
    this.lastCup=t
    if(t-this.cupAt<180)return true
    if(!this.floating){
      this.floating=this.objects.reduce((a,b)=>dist(h.palm,a)<dist(h.palm,b)?a:b)
      this.status('Парение')
    }
    const o=this.floating
    const radius=Math.max(...o.v.map(v=>Math.hypot(v.x,v.y,v.z)))
    const top=Math.min(radius,this.h*.35,this.w*.46)
    this.goal={x:clamp(h.palm.x,top,this.w-Math.min(this.w*.46,top)),y:Math.max(top,h.palm.y-radius-h.s*.45)}
    o.speed=1.45
    return true
  }
  flick(hand,t){
    if(!hand?.open||this.action||!this.objects.length||t<this.cooldown){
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
    const decay=Math.exp(-.72*dt)
    for(const o of this.objects){
      if(!o.speed)continue
      if(this.action?.o===o){o.speed=0;continue}
      rotate(o,o.speed*(1-decay)/.72,0)
      if(o===this.floating){
        const f=1-Math.exp(-10*dt)
        o.x+=(this.goal.x-o.x)*f;o.y+=(this.goal.y-o.y)*f
      }else o.speed*=decay
      if(Math.abs(o.speed)<.04)o.speed=0
      this.dirty=true
    }
  }
  tap(x,y){
    if(this.burst||this.menu||this.action)return
    if(this.fx.selected){this.fx.apply(this.fx.hit({x,y}),this);return}
    const hit=faceAt(this.objects,{x,y},project)
    if(hit){this.clearInput();this.fx.open(hit,this)}
  }
  update(hands,t,ids=[]){
    const u=this.unit,hs=hands.map((h,i)=>pose(h,ids[i]??i+1)),[a,b]=hs
    if(this.burst){this.burst.hands(hs,t);return}
    if(this.fx.selected){this.fx.update(hs,t,this);return}
    if(!a||b||a.form!==4)this.fx.hover=null
    const carrier=this.floating&&hs.find(h=>h.id===this.floatId)
    if(carrier?.fist&&!carrier.cup&&t-this.lastCup<480){
      this.last=t
      this.crushAt??=t
      if(t-this.crushAt>=100){
        this.dust.push(dissolve(this.floating,t,u))
        this.objects=this.objects.filter(o=>o!==this.floating)
        this.clearInput()
        this.closed=this.needOpen=true;this.fistId=carrier.id;this.fistTime=t
        this.status('')
      }
      return
    }
    this.crushAt=null
    if(!a){
      if(t-this.last>280&&this.last){
        const menu=this.menu
        this.clearInput();this.menu=menu
        this.status(menu?'Наведи указательный на фигуру':this.objects.length?'':'Дважды сожми кулак')
      }
      return
    }
    this.last=t
    if(this.menu&&this.owner&&!hs.some(h=>h.id===this.owner)){
      if(t-this.ownedAt<250)return
      this.owner=null;this.firstPinch=0;this.choice=-1;this.pinched=false;this.pinchAt=null
    }
    this.ownedAt=t
    if(this.first&&t-this.fistTime>1150){this.first=false;this.status('')}
    if(this.needOpen&&this.closed&&b&&hs.some(h=>h.id===this.fistId)){this.fist(hs,t);return}
    if(!b&&this.fist(hs,t))return
    if(this.menu){this.choose(hs,t);return}
    if(this.hover(hs,t)){this.swipe=null;return}
    if(!b&&!this.action&&!this.block&&this.objects.length&&this.fx.aim(a,t,this,project)){
      this.swipe=null;return
    }
    this.flick(!b?a:null,t)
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
          this.dust=[];this.burst=new Stars(edgesOf(this.objects),t,this.w,this.h)
          this.objects=[];this.clearInput();this.status('')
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
          act.o.changed=true;act.o.matrix=null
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
    if(grips.length!==2)this.dualAt=null
    if(grips.length===2&&(!act||act.type==='grab'&&grips.some(h=>h.id===act.id))){
      const [l,r]=grips.map(h=>h.p).sort((a,b)=>a.x-b.x)
      this.dualAt??=t
      if(t-this.dualAt<55)return
      const o=act?.o||pick(l)||pick(r)
      if(dist(l,r)<55*u)return
      this.action=o?{type:'scale',o,d:dist(l,r),ang:angle(r,l),m:mix(l,r,.5)}:{type:'cube'}
      if(!o)this.preview=cube(l,r)
      this.status(o?'Масштаб и наклон':'Разожми пальцы для фиксации')
      return
    }
    if(act){
      const h=hs.find(h=>h.id===act.id)
      if(!h){
        act.lost??=t
        if(t-act.lost>220){this.action=null;this.status('')}
        return
      }
      act.lost=null
      const held=act.type==='grab'?h.index<.44:act.type==='spin'?h.middle<.44:Math.max(h.index,h.middle)<.48
      if(!held){
        act.release??=t
        if(t-act.release<85)return
        this.action=null;this.status('')
        return
      }
      act.release=null
      // An active pinch always uses its original pair, even when other tips approach.
      const p=act.type==='corner'?mean(h.tips.slice(0,3)):mix(h.tips[0],h.tips[act.type==='spin'?2:1],.5)
      const dx=p.x-act.p.x,dy=p.y-act.p.y,o=act.o
      if(act.type==='grab'||act.type==='spin'){
        const tip=h.tips[act.type==='spin'?2:1],thumb=h.tips[0]
        act.motion={x:0,y:0,span:h.s,vx:((tip.vx||0)+(thumb.vx||0))*.5,vy:((tip.vy||0)+(thumb.vy||0))*.5}
        act.sample=t
      }
      if(act.type==='grab'){o.x+=dx;o.y+=dy}
      if(act.type==='spin')rotate(o,dx/(120*u),dy/(120*u))
      if(act.type==='corner'){
        o.changed=true;o.matrix=null
        const v=o.v[act.i],k=1+v.z/lens(o)
        v.x=(p.x-o.x)*k;v.y=(p.y-o.y)*k
      }
      act.p=p;return
    }
    if(b&&a.form&&a.form===b.form){
      if(this.hold?.n!==a.form)this.hold={n:a.form,t}
      const pts=a.form===4?around([...a.tips.slice(0,2),...b.tips.slice(0,2)]):
        [...a.tips.slice(0,3),...b.tips.slice(0,3)].map((p,i)=>({...p,z:(i<3?-1:1)*65*u}))
      this.preview=model(pts,a.form===6?3:0)
      const focal=lens(this.preview)
      for(const v of this.preview.v){v.x*=1+v.z/focal;v.y*=1+v.z/focal}
      this.status('Фиксация '+Math.min(100,Math.round((t-this.hold.t)/6))+'%')
      if(t-this.hold.t>=600)this.add(this.preview)
      return
    }
    this.preview=this.hold=null
    const h=hs.find(h=>h.kind!=='open')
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
    this.action={type,kind,p,o,i,id:h.id}
    this.status({spin:'Вращение',corner:'Вершина',grab:'Перемещение'}[type])
  }
  render(c,list){
    let texture=null
    if(this.camera&&list.some(o=>o.filtered)){
      if(!this.tex){
        const src=document.createElement('canvas')
        this.tex=src.getContext('2d',{alpha:false})
      }
      texture=this.tex.canvas
      const k=720/Math.max(this.w,this.h)
      if(texture.width!==Math.round(this.w*k)||texture.height!==Math.round(this.h*k)){
        texture.width=Math.round(this.w*k);texture.height=Math.round(this.h*k)
      }
      this.camera(this.tex)
    }
    if(this.gpu===undefined){
      const layer=document.getElementById('solids')
      const init=()=>{
        try{this.gpu=renderer(layer)}catch(error){console.warn(error);this.gpu=null}
        this.dirty=true
      }
      layer.addEventListener('webglcontextlost',e=>{
        e.preventDefault();layer.hidden=true;this.gpu=null;this.dirty=true
      })
      layer.addEventListener('webglcontextrestored',init)
      init()
    }
    if(this.gpu){
      for(const o of list){
        o.matrix??=[1,0,0,0,1,0,0,0,1]
        o.focal=lens(o)
      }
      if(this.gpu(list,this.w,this.h,texture,this.prevTime))return
    }
    for(const o of list){
      hologram(c,o,o.active,this.unit)
      if(texture&&o.filtered)fallbackFX(c,o,project(o),texture,this.prevTime)
    }
  }
  draw(c,t,frame=t){
    this.advance(t)
    if(frame!==this.fxFrame&&this.objects.some(o=>o.filtered)){
      this.dirty=true;this.fxFrame=frame
    }
    // Keep an unchanged transparent canvas in the compositor over live video.
    const act=this.action
    if(!this.dirty&&!this.preview&&!this.burst&&!this.dust.length&&!act?.motion)return
    if(this.burst?.still(t,this.w,this.h)&&!this.dirty)return
    this.dirty=false
    c.clearRect(0,0,this.w,this.h)
    if(this.burst){
      if(!this.burst.started||!document.getElementById('solids').hidden){this.render(c,[]);this.burst.started=true}
      if(!this.burst.draw(c,t,this.w,this.h)){this.burst=null;this.clearInput();this.status('')}
      return
    }
    for(const o of this.objects)o.active=o===this.action?.o||o===this.floating
    if(this.preview)this.preview.active=true
    // Only the displayed transform leads the last sample. Hit tests and releases
    // use observed positions, so prediction never changes a gesture.
    const o=act?.o
    const list=this.preview?[...this.objects,this.preview]:this.objects
    if(act?.motion&&!act.release&&!act.lost){
      const {x,y,matrix}=o,delta=predict(act.motion,t-act.sample,{})
      if(act.type==='grab'){o.x+=delta.x;o.y+=delta.y}
      else if(matrix&&this.gpu&&!o.changed){
        o.matrix=matrix.slice()
        turn(o.matrix,delta.x/(120*this.unit),delta.y/(120*this.unit))
      }
      this.render(c,list)
      o.x=x;o.y=y
      if(matrix&&act.type==='spin')o.matrix=matrix
    }else this.render(c,list)
    if(this.dust.length)this.dust=this.dust.filter(draw=>draw(c,t))

  }
}

// Separate overlay: the palette and the fingertip cursor never enter exports.
export function palette(canvas){
  const c=canvas.getContext('2d')
  let key='',tiles
  const buffer=document.createElement('canvas'),b=buffer.getContext('2d')
  return scene=>{
    if(scene&&(scene.fx.selected||scene.fx.hover)){
      canvas.hidden=false
      if(canvas.width!==scene.w||canvas.height!==scene.h){canvas.width=scene.w;canvas.height=scene.h}
      c.clearRect(0,0,scene.w,scene.h)
      scene.fx.draw(c,scene);key=''
      return
    }
    canvas.hidden=!scene?.menu
    if(canvas.hidden)return
    const {w,h,unit,choice,firstPinch,cursor}=scene
    const id=[w,h,choice,firstPinch].join('-')
    if(id!==key){
      key=id
      tiles=scene.layout()
      canvas.width=buffer.width=w;canvas.height=buffer.height=h
      b.fillStyle='#02070899';b.fillRect(0,0,w,h)
      b.textAlign='center';b.fillStyle='#fff';b.font='bold '+32*unit+'px Tall'
      b.fillText('SPACE  /  09',w/2,tiles[0].y-tiles[0].size*.62)
      tiles.forEach(({x,y,size,label},i)=>{
        b.beginPath();b.roundRect(x-size*.47,y-size*.47,size*.94,size*.94,16*unit)
        b.fillStyle=i===choice?'#193228f5':'#0a1116ef';b.fill()
        b.strokeStyle=i===choice?'#65ff46':'#42515c';b.lineWidth=(i===choice?3:1)*unit;b.stroke()
        hologram(b,createObject(i,{x,y:y-size*.085},size*.177),i===choice,unit)
        b.font='500 '+size*.111+'px system-ui';b.fillStyle=i===choice?'#adff91':'white'
        b.fillText(label,x,y+size*.35)
        if(i===choice&&firstPinch){
          b.fillStyle='#adff91';b.font=size*.09+'px Mono';b.fillText('1/2',x+size*.32,y-size*.32)
        }
      })
    }
    c.clearRect(0,0,w,h);c.drawImage(buffer,0,0)
    if(cursor){
      c.beginPath();c.arc(cursor.x,cursor.y,14*unit,0,Math.PI*2)
      c.strokeStyle='#fff';c.lineWidth=3*unit;c.stroke()
    }
  }
}

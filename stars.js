const TAU=Math.PI*2
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
function glow(color){
  const img=document.createElement('canvas')
  img.width=img.height=96
  const c=img.getContext('2d'),g=c.createRadialGradient(48,48,0,48,48,48)
  for(const [t,a] of [[0,'ff'],[.065,'de'],[.16,'65'],[.42,'20'],[1,'00']])g.addColorStop(t,color+a)
  c.fillStyle=g;c.fillRect(0,0,96,96)
  return img
}
let sprites
function connect(a,b){
  const length=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
  const delay=25+length*255
  a.links.push({node:b,delay});b.links.push({node:a,delay})
}
// Staggered rings keep a connected graph across both shells.
export class Stars{
  constructor(edges,now,width,height){
    this.start=this.last=now;this.width=width;this.height=height
    this.yaw=this.pitch=this.vx=this.vy=0;this.zoom=1
    this.nodes=[];this.visible=[]
    this.touchUntil=0;this.end=Infinity
    // Two staggered shells share radial links. Neighbours are fixed in 3D.
    const shells=[]
    for(const [rings,radius] of [[17,1],[10,.58]]){
      const shell=[]
      let previous=[]
      for(let i=0;i<rings;i++){
        const lat=Math.PI*((i+.5)/rings-.5)
        const n=Math.max(3,Math.round(2*rings*Math.cos(lat))),row=[]
        for(let j=0;j<n;j++){
          const angle=(j+Math.random()*.86)/n,az=angle*TAU
          const el=lat+(Math.random()-.5)*.8*Math.PI/rings
          const r=radius*(.86+.14*Math.random()),a=Math.cos(el)*r
          const [u,v]=edges[Math.floor(Math.random()*edges.length)],f=Math.random()
          const p={x:a*Math.sin(az),y:r*Math.sin(el),z:a*Math.cos(az),
            originX:(u.x+(v.x-u.x)*f)/width,originY:(u.y+(v.y-u.y)*f)/height,
            phase:Math.random()*TAU,size:2.1+Math.random()**3*4.8,bright:Math.random()<.14,
            links:[],at:Infinity,lag:Math.random()*.26}
          if(previous.length){
            const k=Math.floor(angle*previous.length)
            connect(p,previous[k])
            if(Math.random()<.35)connect(p,previous[(k+1)%previous.length])
          }
          row.push(p);shell.push(p);this.nodes.push(p)
        }
        row.forEach((p,j)=>connect(p,row[(j+1)%n]))
        previous=row
      }
      shells.push(shell)
    }
    for(const p of shells[1]){
      const dot=q=>p.x*q.x+p.y*q.y+p.z*q.z
      connect(p,shells[0].reduce((best,q)=>dot(best)>dot(q)?best:q))
    }
  }
  rotate(dx,dy,dt){
    if(this.exploding)return
    const scale=1.5/(Math.min(this.width,this.height)*this.zoom)
    this.yaw+=dx*scale;this.pitch+=dy*scale
    const rate=1000/clamp(dt,12,70)
    this.vx=clamp(dx*scale*rate,-3,3);this.vy=clamp(dy*scale*rate,-3,3)
  }
  magnify(value){
    if(!this.exploding)this.zoom=clamp(value,.62,3.8)
  }
  nearest(x,y,r){
    let best=null
    for(const p of this.visible){
      const d=Math.hypot(p.u-x,p.v-y)
      if(d<r){best=p;r=d}
    }
    return best
  }
  ignite(source,now){
    if(!source||this.exploding||now-this.start<780)return false
    this.exploding=true;this.focus=null;this.vx=this.vy=0
    // Relax travel times along actual edges. All nodes share one connected graph.
    const queue=[source]
    source.at=now
    for(let i=0;i<queue.length;i++){
      const p=queue[i]
      for(const {node:q,delay} of p.links){
        const arrival=p.at+delay
        if(arrival<q.at){
          q.at=arrival;q.parent=p;queue.push(q)
        }
      }
    }
    this.end=Math.max(...this.nodes.map(p=>p.at))+650
    this.source=source
    return true
  }
  tap(x,y,now){
    return this.ignite(this.nearest(x,y,Math.min(this.width,this.height)*.048),now)
  }
  hands(hs,t){
    if(this.exploding||t<this.touchUntil||t-this.start<850)return
    const [a,b]=hs
    const last=this.input
    this.input=null;this.focus=null
    if(!a)return
    if(b&&a.index<.4&&b.index<.4){
      const span=Math.max(30,distance(a.p,b.p))
      if(last?.span)this.magnify(this.zoom*span/last.span)
      this.input={span};return
    }
    if(b)return
    if(a.open){
      if(last?.p&&last.id===a.id&&t-last.time<110){
        const dx=a.palm.x-last.p.x,dy=a.palm.y-last.p.y
        if(Math.hypot(dx,dy)>1.5)this.rotate(dx,dy,t-last.time)
      }
      this.input={p:a.palm,time:t,id:a.id};return
    }
    if(a.fist)return
    if(a.index>.44&&a.form===4){
      const p=this.nearest(a.tip.x,a.tip.y,Math.min(this.width,this.height)*.065)
      this.focus=p
      this.input={aim:p,id:a.id,time:t}
    }else if(a.index<=.44&&last?.aim&&last.id===a.id&&t-last.time<550){
      this.input=last;this.focus=last.aim
      if(a.index<.3){
        last.since??=t
        if(t-last.since>=90)this.ignite(last.aim,t)
      }else last.since=null
    }
  }
  still(now,w,h){
    return !this.exploding&&now-this.start>1200&&this.last-this.start>1100&&
      w===this.width&&h===this.height&&this.paintedFocus===this.focus&&
      this.paintedYaw===this.yaw&&this.paintedPitch===this.pitch&&this.paintedZoom===this.zoom&&
      Math.abs(this.vx)+Math.abs(this.vy)<.003
  }
  draw(c,now,w,h){
    if(now>this.end)return false
    this.width=w;this.height=h
    sprites??=['#88ffb2','#ebfff6'].map(glow)
    const dt=clamp((now-this.last)/1000,0,.06),age=(now-this.start)/1000
    this.last=now
    this.yaw+=this.vx*dt;this.pitch+=this.vy*dt
    const decay=Math.exp(-4.3*dt)
    this.vx*=decay;this.vy*=decay
    const cy=Math.cos(this.yaw),sy=Math.sin(this.yaw),cx=Math.cos(this.pitch),sx=Math.sin(this.pitch)
    const min=Math.min(w,h),unit=min/720,fade=clamp((this.end-now)/550,0,1)
    const view=min*.453*this.zoom,arrival=clamp(age,0,1)
    c.save()
    c.globalAlpha=arrival*fade*.46;c.fillStyle='#030906';c.fillRect(0,0,w,h)
    this.visible.length=0
    for(const p of this.nodes){
      const x=cy*p.x+sy*p.z,z=cy*p.z-sy*p.x,y=cx*p.y+sx*z,d=cx*z-sx*p.y
      p.show=false
      p.depth=(d+1)/2
      const scale=view/(1-.19*d)
      const f=clamp((age-p.lag)*1.24,0,1),k=1-(1-f)**3
      p.u=p.originX*w*(1-k)+(w/2+x*scale)*k
      p.v=p.originY*h*(1-k)+(h/2+y*scale)*k
      if(p.u< -80||p.u>w+80||p.v< -80||p.v>h+80||now-p.at>650)continue
      p.show=true
      this.visible.push(p)
    }
    c.lineWidth=unit*1.22;c.strokeStyle='#c6f9e3'
    for(let i=0;i<3;i++){
      c.globalAlpha=(.13+i*.2)*arrival*fade
      c.beginPath()
      for(const p of this.visible){
        if(now>p.at||Math.floor(p.depth*3)!==i)continue
        for(const {node:q} of p.links){
          if(!q.show||q.phase>p.phase||now>q.at)continue
          c.moveTo(p.u,p.v);c.lineTo(q.u,q.v)
        }
      }
      c.stroke()
    }
    for(const p of this.visible){
      const x=p.u,y=p.v,elapsed=now-p.at
      if(elapsed>=0){
        const f=elapsed/650,big=p===this.source
        const r=(1-(1-f)**3)*unit*(big?175:p.bright?53:26)
        c.globalAlpha=(1-f)**2*fade
        if(p.bright||big){
          const size=(big?260:62)*unit*(1+f)
          c.drawImage(sprites[1],x-size,y-size,size*2,size*2)
          c.strokeStyle=big?'#ffd19d':'#94ebff';c.lineWidth=(big?3:1.2)*unit
          c.beginPath();c.arc(x,y,r,0,TAU);c.stroke()
        }
        c.fillStyle=p.bright?'#ffeac9':'#8fcfff'
        for(let i=0;i<(big?28:p.bright?7:3);i++){
          const a=p.phase+i*2.4,s=r*(.55+(i%4)*.14)
          c.fillRect(x+Math.cos(a)*s,y+Math.sin(a)*s,unit*2,unit*2)
        }
        continue
      }
      if(p.parent?.show&&p.parent.at<=now){
        const q=p.parent,k=(now-q.at)/(p.at-q.at)
        c.globalAlpha=.88;c.strokeStyle='#ffcb88';c.lineWidth=unit*1.6
        c.beginPath();c.moveTo(q.u,q.v);c.lineTo(q.u+(x-q.u)*k,q.v+(y-q.v)*k);c.stroke()
      }
      const r=unit*p.size*(.67+.65*p.depth)*Math.sqrt(this.zoom)
      c.globalAlpha=fade*(.24+.76*p.depth)
      if(p.bright){
        c.drawImage(sprites[0],x-r*5,y-r*5,r*10,r*10)
        c.fillStyle='#84ffab'
      }else c.fillStyle='#f0fff9'
      c.beginPath();c.arc(x,y,r,0,TAU);c.fill()
    }
    if(this.focus?.show){
      c.globalAlpha=.92;c.strokeStyle='#adff87';c.lineWidth=2*unit
      c.beginPath();c.arc(this.focus.u,this.focus.v,18*unit,0,TAU);c.stroke()
    }
    this.paintedFocus=this.focus;this.paintedZoom=this.zoom
    this.paintedYaw=this.yaw;this.paintedPitch=this.pitch
    c.restore()
    return true
  }
}

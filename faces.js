const labels=['Без эффекта','Глич','Размытие','Мозаика','Негатив','Моно','Закрыть']
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)

// Test the same triangle fan and perspective depth as the WebGL pass.
export function faceAt(objects,p,project){
  let best=null,depth=Infinity
  for(const o of objects){
    const v=project(o)
    for(let i=0;i<o.faces.length;i++){
      const f=o.faces[i],a=v[f[0]]
      for(let j=2;j<f.length;j++){
        const b=v[f[j-1]],c=v[f[j]],d=cross(a,b,c)
        if(Math.abs(d)<1e-6||o.solid&&d>=0)continue
        const u=cross(b,c,p)/d,w=cross(c,a,p)/d,r=1-u-w
        if(Math.min(u,w,r)<-1e-6)continue
        const z=1-(u*a.inv+w*b.inv+r*c.inv)
        if(z>depth)continue
        depth=z
        // Smooth hearts have two continuous skins instead of tiny individual facets.
        const n=o.jewel===0?o.faces.length/2:1,first=Math.floor(i/n)*n
        best={o,first,n,v,p}
      }
    }
  }
  return best
}
export class FaceMenu{
  constructor(status){this.status=status;this.reset()}
  reset(){
    this.hover=this.selected=this.cursor=null;this.choice=-1;this.since=null
    this.owner=null;this.armed=false
  }
  open(hit,scene){
    this.reset();this.selected=hit
    for(const o of scene.objects)o.speed=0
    const width=Math.min(scene.w*.91,660*scene.unit)
    const col=width/3,row=Math.min(105*scene.unit,scene.h*.112)
    const top=hit.p.y>scene.h*.44?scene.h*.14:scene.h*.54
    this.tiles=labels.map((label,i)=>({
      label,x:scene.w/2+(i===6?0:i%3-1)*col,y:top+Math.floor(i/3)*row,w:col,h:row
    }))
    this.status('Выбери эффект щипком или касанием')
  }
  hit(p){
    return this.tiles.findIndex(b=>Math.abs(p.x-b.x)<b.w*.49&&Math.abs(p.y-b.y)<b.h*.49)
  }
  apply(i,scene){
    const {o,first,n}=this.selected
    if(i>=0&&i<6){
      o.fx??=new Uint8Array(o.faces.length)
      o.fx.fill(i,first,first+n)
      o.filtered=o.fx.some(Boolean)
      o.changed=true;scene.dirty=true
    }
    this.reset();this.status('')
  }
  aim(a,t,scene,project){
    if(!a||a.form!==4||a.fist||a.cup||a.index<.62){
      this.hover=null;return false
    }
    const hit=faceAt(scene.objects,a.tip,project)
    if(!hit){this.hover=null;return false}
    const h=this.hover
    if(!h||h.o!==hit.o||h.first!==hit.first||h.id!==a.id||dist(h.start,a.tip)>30*scene.unit||t-h.last>150){
      this.hover={...hit,id:a.id,start:a.tip,time:t,last:t,progress:0}
    }else{
      h.last=t;h.p=a.tip;h.v=hit.v;h.progress=Math.min(1,(t-h.time)/550)
      if(h.progress===1)this.open(hit,scene)
    }
    return true
  }
  update(hs,t,scene){
    const a=hs.find(h=>h.id===this.owner)||hs[0]
    if(!a||this.owner!==a.id||t-this.last>180){
      this.armed=false;this.since=null;this.choice=-1;this.owner=a?.id;this.cursor=null
    }
    if(!a)return
    this.last=t;this.cursor=a.tip
    if(a.index>.46){
      this.since=null;this.armed=true
      const i=this.hit(a.tip)
      if(i>=0||t-this.aimed>180){this.choice=i;if(i>=0)this.aimed=t}
    }else if(a.index<.29&&this.armed&&this.choice>=0&&!a.fist){
      this.since??=t
      if(t-this.since>=55){this.apply(this.choice,scene);scene.block=true;this.status('Раскрой ладонь')}
    }else this.since=null
  }
  draw(c,scene){
    const {w,h,unit}=scene,hit=this.selected||this.hover
    const {o,v,first,n,p}=hit
    c.save()
    if(this.selected){c.fillStyle='#02060955';c.fillRect(0,0,w,h)}
    c.beginPath()
    for(let i=first;i<first+n;i++){
      const f=o.faces[i]
      if(o.solid&&cross(v[f[0]],v[f[1]],v[f[2]])>=0)continue
      c.moveTo(v[f[0]].x,v[f[0]].y)
      for(let j=1;j<f.length;j++)c.lineTo(v[f[j]].x,v[f[j]].y)
      c.closePath()
    }
    c.fillStyle='#83ff7255';c.fill()
    if(n===1){c.strokeStyle='#acff98';c.lineWidth=2*unit;c.stroke()}
    if(this.selected){
      c.textAlign='center';c.textBaseline='middle'
      for(const [i,tile] of this.tiles.entries()){
        const {x,y,w,h,label}=tile,active=i===this.choice
        c.beginPath();c.roundRect(x-w*.48,y-h*.46,w*.96,h*.92,14*unit)
        c.fillStyle=active?'#98ff76':'#091419f5';c.fill()
        c.strokeStyle=(o.fx?.[first]||0)===i?'#86ff70':'#637674'
        c.lineWidth=2*unit;c.stroke()
        c.font='500 '+Math.min(h*.29,w*.135)+'px system-ui'
        c.fillStyle=active?'#031206':'white';c.fillText(label,x,y,w*.9)
      }
    }
    const point=this.selected?this.cursor:p
    if(point){
      c.beginPath();c.arc(point.x,point.y,17*unit,-Math.PI/2,Math.PI*2*(hit.progress??1)-Math.PI/2)
      c.strokeStyle='#fff';c.lineWidth=4*unit;c.stroke()
    }
    c.restore()
  }
}

// Canvas fallback for devices without WebGL. Clip each live filter to the mesh.
export function fallbackFX(c,o,v,texture,time){
  const w=c.canvas.width,h=c.canvas.height
  for(let mode=1;mode<=5;mode++){
    if(!o.fx.includes(mode))continue
    c.save();c.beginPath()
    o.faces.forEach((f,i)=>{
      if(o.fx[i]!==mode||o.solid&&cross(v[f[0]],v[f[1]],v[f[2]])>=0)return
      c.moveTo(v[f[0]].x,v[f[0]].y)
      for(let j=1;j<f.length;j++)c.lineTo(v[f[j]].x,v[f[j]].y)
      c.closePath()
    })
    c.clip();c.drawImage(texture,0,0,w,h)
    if(mode===1){
      for(let y=0;y<h;y+=17){
        const dx=Math.sin(y+Math.floor(time/83))*28
        c.drawImage(texture,0,y*texture.height/h,texture.width,17*texture.height/h,dx,y,w,17)
      }
    }else if(mode===2||mode===3){
      const small=fallbackFX.small??=document.createElement('canvas')
      small.width=Math.max(1,Math.floor(w/16));small.height=Math.max(1,Math.floor(h/16))
      small.getContext('2d').drawImage(texture,0,0,small.width,small.height)
      c.imageSmoothingEnabled=mode===2;c.drawImage(small,0,0,w,h)
    }else{
      c.globalCompositeOperation=mode===4?'difference':'saturation'
      c.fillStyle='white';c.fillRect(0,0,w,h)
    }
    c.restore()
  }
}

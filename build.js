// Grid coordinates never change when the assembly turns.
const sides=[
  [0,0,-1,3,2,1,0],[0,0,1,4,5,6,7],[0,-1,0,0,1,5,4],
  [1,0,0,1,2,6,5],[0,1,0,2,3,7,6],[-1,0,0,3,0,4,7]
]
const corners=[-1,1].flatMap(z=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>[x,y,z]))
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const neighbor=(cell,d)=>cell.map((x,i)=>x+d[i])
const identity=()=>[1,0,0,0,1,0,0,0,1]
export function turn(m,a,b,r=0){
  const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),cr=Math.cos(r),sr=Math.sin(r)
  for(let i=0;i<9;i+=3){
    const oldY=m[i+1],x=m[i]*ca-m[i+2]*sa,z=m[i]*sa+m[i+2]*ca,y=m[i+1]*cb-z*sb
    m[i]=x*cr-y*sr;m[i+1]=x*sr+y*cr;m[i+2]=z*cb+sb*oldY
  }
}
function mesh(cells,origin,ghost=false){
  const occupied=new Set(cells.map(String)),v=[],faces=[],edges=[],targets=[]
  for(const cell of cells){
    const offset=v.length
    for(const [x,y,z] of corners)v.push({x:cell[0]-origin[0]+x*.5,y:cell[1]-origin[1]+y*.5,z:cell[2]-origin[2]+z*.5})
    for(const d of sides){
      const next=neighbor(cell,d)
      if(occupied.has(String(next)))continue
      const f=d.slice(3).map(i=>offset+i)
      faces.push(f);targets.push({cell,next})
      for(let j=0;j<4;j++)edges.push([f[j],f[(j+1)%4]])
    }
  }
  return {v,faces,edges,targets,solid:true,grid:true,ghost}
}
export function transformed(o){
  const m=o.matrix
  return o.v.map(({x,y,z})=>({
    x:o.size*(m[0]*x+m[3]*y+m[6]*z),
    y:o.size*(m[1]*x+m[4]*y+m[7]*z),
    z:o.size*(m[2]*x+m[5]*y+m[8]*z)
  }))
}
export class Build{
  constructor(status){
    this.status=status;this.cells=[];this.history=[];this.matrix=identity()
    turn(this.matrix,.64,.52)
    this.speed=0;this.reset()
  }
  reset(){
    this.action=this.preview=this.swipe=null
    this.fistAt=null;this.first=-Infinity;this.lock=false;this.dirty=true;this.speed=0
  }
  resize(w,h){
    const u=Math.min(w,h)/720
    this.x=this.w?this.x*w/this.w:w/2;this.y=this.h?this.y*h/this.h:h/2
    this.size=this.u?this.size*u/this.u:132*u
    this.u=u;this.w=w;this.h=h;this.reset()
  }
  rebuild(cells){
    this.cells=cells
    this.center=[0,1,2].map(i=>{
      const xs=cells.map(c=>c[i])
      return xs.length?(Math.min(...xs)+Math.max(...xs))/2:0
    })
    this.model=mesh(cells,this.center)
    this.preview=null;this.dirty=true
  }
  edit(cell,remove){
    if(!remove&&this.cells.some(c=>String(c)===String(cell)))return
    this.history.push(this.cells)
    if(this.history.length>64)this.history.shift()
    this.replace(remove?this.cells.filter(c=>c!==cell):[...this.cells,cell])
    this.status('Кубиков · '+this.cells.length)
  }
  replace(cells){
    const old=this.center||[0,0,0]
    this.rebuild(cells)
    if(this.cells.length){
      const m=this.matrix
      for(let i=0;i<3;i++){
        this.x+=m[i*3]*(this.center[i]-old[i])*this.size
        this.y+=m[i*3+1]*(this.center[i]-old[i])*this.size
      }
    }
  }
  undo(){
    if(!this.history.length){this.status('Нет действий для отмены');return}
    this.replace(this.history.pop())
    this.status('Отмена · '+this.cells.length)
  }
  place(o){
    return Object.assign(o,{matrix:this.matrix,size:this.size,x:this.x,y:this.y,focal:Math.max(this.w,this.h)*3+this.size*this.cells.length})
  }
  // Test the nearest front-facing polygon under the pinch, with a small edge magnet.
  pick(p){
    if(!this.cells.length)return null
    const o=this.place(this.model),v=transformed(o)
    for(const q of v){const k=1+q.z/o.focal;q.x=o.x+q.x/k;q.y=o.y+q.y/k}
    let best=null,depth=Infinity,margin=18*this.u
    o.faces.forEach((face,i)=>{
      const [a,b,c,d]=face.map(j=>v[j])
      const cross=(a,b,q)=>(b.x-a.x)*(q.y-a.y)-(b.y-a.y)*(q.x-a.x)
      if(cross(a,b,c)>=0)return
      const gap=(a,b)=>cross(a,b,p)/(distance(a,b)||1)
      const outside=Math.max(0,gap(a,b),gap(b,c),gap(c,d),gap(d,a))
      const z=(a.z+b.z+c.z+d.z)/4
      if(outside<margin||outside===margin&&z<depth){
        margin=outside;depth=z;best=o.targets[i]
      }
    })
    return best
  }
  update(hs,t){
    const [a,b]=hs
    if(!a){
      if(t-this.last>200&&(this.lock||this.action||this.swipe||this.fistAt!=null)){
        this.action=this.preview=this.swipe=this.fistAt=null;this.lock=false;this.dirty=true
        this.status('')
      }
      return
    }
    this.last=t
    if(t-this.first>1150&&this.first!==-Infinity){this.first=-Infinity;this.status('')}
    if(this.lock){if(hs.every(h=>h.open))this.lock=false;return}
    if(b&&hs.every(h=>h.kind==='grab')){
      const p={x:(a.p.x+b.p.x)/2,y:(a.p.y+b.p.y)/2},span=Math.max(30,distance(a.p,b.p))
      const prev=this.action
      if(prev?.type==='scale'){
        this.size=Math.max(24*this.u,Math.min(320*this.u,this.size*span/prev.span))
        this.x+=p.x-prev.p.x;this.y+=p.y-prev.p.y
      }
      this.action={type:'scale',p,span};this.preview=null;this.speed=0;this.dirty=true
      this.status('Перенос и масштаб');return
    }
    const act=this.action
    if(act?.type==='scale'){
      this.action=null;this.lock=true;this.status('');return
    }
    if(act&&act.id!==a.id){this.action=this.preview=null;this.dirty=true;return}
    if(!act&&a.fist&&!a.cup&&!b){
      this.fistAt??=t
      if(t-this.fistAt>100){
        if(t-this.first<1150){this.undo();this.first=-Infinity}
        else{this.first=t;this.status('Ещё кулак для отмены')}
        this.lock=true;this.fistAt=null
      }
      return
    }
    this.fistAt=null
    if(!act&&a.open){
      const s=this.swipe,dx=s?a.palm.x-s.x:0
      if(!s||t-s.t>190)this.swipe={...a.palm,t}
      else if(Math.abs(dx)>95*this.u&&Math.abs(dx)>2*Math.abs(a.palm.y-s.y)){
        this.speed=Math.sign(dx)*4;this.swipe=null
      }
      return
    }
    this.swipe=null
    if(!act){
      if(a.kind==='open'||b||a.fist)return
      this.speed=0
      this.action={type:a.kind,id:a.id,p:a.p,start:t}
    }
    const op=this.action
    if(a.kind==='corner'&&op.type!=='corner'&&this.cells.length&&t-op.start<190){
      op.type='corner';op.cell=null;this.preview=null
    }
    const held=op.type==='spin'?a.middle<.44:op.type==='corner'?Math.max(a.index,a.middle)<.47:a.index<.44
    if(!held){
      op.release??=t
      if(t-op.release<85)return
      if(op.cell&&op.release-op.start>=100&&!a.fist)this.edit(op.cell,op.type==='corner')
      else this.status('')
      this.action=this.preview=null;this.dirty=true;return
    }
    op.release=null;this.dirty=true
    if(op.type==='spin'){
      turn(this.matrix,(a.p.x-op.p.x)/(150*this.u),(a.p.y-op.p.y)/(150*this.u))
      op.p=a.p;this.status('Вращение');return
    }
    const remove=op.type==='corner',target=this.pick(a.p)
    let cell=remove?target?.cell:target?.next
    if(!this.cells.length&&!remove){cell=[0,0,0];this.x=a.p.x;this.y=a.p.y}
    if(String(cell)!==String(op.cell)){
      op.cell=cell
      this.preview=cell?mesh([cell],this.center||[0,0,0],true):null
      if(this.preview)this.preview.remove=remove
    }
    this.status(cell?(remove?'Разожми, чтобы убрать':'Разожми, чтобы закрепить'):'Наведи щипок на грань')
  }
  frame(t){
    const dt=Math.min(.06,(t-(this.time||t))/1000);this.time=t
    if(Math.abs(this.speed)>.025){
      turn(this.matrix,this.speed*dt,0)
      this.speed*=Math.exp(-.72*dt);this.dirty=true
    }
    if(!this.dirty)return null
    this.dirty=false
    const list=this.cells.length?[this.place(this.model)]:[]
    if(this.preview)list.push(this.place(this.preview))
    return list
  }
}

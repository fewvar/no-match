const names=['Спектр','Негатив','Тепловизор','Мозаика','Моно']
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
export function rectangle([a,b]){
  const l=mid(a[0],a[1]),r=mid(b[0],b[1])
  const h=(distance(a[0],a[1])+distance(b[0],b[1]))/4
  const k=h/Math.max(1,distance(l,r)),dx=(l.y-r.y)*k,dy=(r.x-l.x)*k
  return [{x:l.x+dx,y:l.y+dy},{x:r.x+dx,y:r.y+dy},{x:r.x-dx,y:r.y-dy},{x:l.x-dx,y:l.y-dy}]
}
// One latch for both hands. The shape stays still until both pinches open.
export class Gesture {
  reset(){
    this.armed=false;this.since=null;this.pending=null;this.cooldown=0
  }
  constructor(){this.reset()}
  update(hands,now){
    const gaps=hands.flatMap(h=>{
      const scale=Math.max(distance(h[0],h[9]),distance(h[5],h[17]),1)
      return [distance(h[4],h[8])/scale,distance(h[4],h[12])/scale]
    })
    const min=Math.min(...gaps)
    if(min>.42){
      this.armed=true;this.pending=null;this.since=null
      return {freeze:false}
    }
    if(!this.armed)return {freeze:true}
    if(min>.26||now<this.cooldown){
      this.pending=null
      return {freeze:min<.36}
    }
    const idx=gaps.indexOf(min),action=idx%2?'effect':'shape'
    if(gaps[idx^1]-min<.08){this.pending=null;return {freeze:true}}
    if(action!==this.pending){this.pending=action;this.since=now}
    if(now-this.since<62)return {freeze:true}
    this.armed=false;this.cooldown=now+380
    return {freeze:true,action}
  }
}
function filtered(source,mode,layer){
  const w=source.width,h=source.height
  layer??=document.createElement('canvas')
  if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
  const ctx=layer.getContext('2d',{willReadFrequently:true})
  const tiny=mode===3
  ctx.drawImage(source,0,0,tiny?Math.ceil(w/10):w,tiny?Math.ceil(h/10):h)
  if(tiny){
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(layer,0,0,Math.ceil(w/10),Math.ceil(h/10),0,0,w,h)
    return layer
  }
  const pixels=ctx.getImageData(0,0,w,h),a=pixels.data
  for(let i=0;i<a.length;i+=4){
    const y=(77*a[i]+150*a[i+1]+29*a[i+2])>>8
    if(mode===1){a[i]=255-a[i];a[i+1]=255-a[i+1];a[i+2]=255-a[i+2]}
    else if(mode===2){a[i]=3*y-95;a[i+1]=3*y-355;a[i+2]=170-Math.abs(y-60)*2+Math.max(0,y-205)*5}
    else a[i]=a[i+1]=a[i+2]=y
  }
  ctx.putImageData(pixels,0,0)
  return layer
}
export function createPrism(camera,notify,status){
  let worker,ready=false,busy=false,epoch=0,sent=-Infinity,seen=-Infinity
  let flat=false,mode=0,target=null,shape=null,layer=null
  const gesture=new Gesture()
  const src=document.createElement('canvas'),ctx=src.getContext('2d',{willReadFrequently:true})
  function reset(){
    epoch++;target=shape=layer=null;gesture.reset();seen=-Infinity
  }
  function stop(){
    worker?.terminate();worker=null;busy=ready=false;reset()
  }
  function fail(error){
    console.warn(error);stop();status('Ошибка распознавания. Выключи и включи «Призму» при подключении к сети.')
  }
  function change(action){
    if(action==='shape')flat=!flat
    if(action==='effect')mode=(mode+1)%names.length
    if(layer)layer=filtered(src,mode,layer)
    notify((flat?'Прямоугольник':'Призма')+' · '+names[mode])
  }
  function start(){
    stop();flat=false;mode=0
    status('Загрузка модели рук…')
    worker=new Worker('./hands-worker.js')
    worker.onerror=fail
    worker.onmessage=({data})=>{
      busy=false
      if(data.error)return fail(data.error)
      if(data.ready){ready=true;status('Покажи обе руки');return}
      if(data.epoch!==epoch||data.hands.length!==2)return
      const now=performance.now()
      const hands=data.hands.map(h=>h.map(p=>({x:p.x*src.width,y:p.y*src.height})))
      const {freeze,action}=gesture.update(hands,now)
      if(action)change(action)
      if(!freeze||!target){
        const next=hands.map(h=>[h[4],h[8],h[12]])
        if(target&&distance(next[0][0],target[0][0])+distance(next[1][0],target[1][0])>
          distance(next[1][0],target[0][0])+distance(next[0][0],target[1][0]))next.reverse()
        target=next
        if(!shape)shape=structuredClone(next)
      }
      seen=now;status('')
    }
  }
  function draw(c,W,H,now){
    if(!ready)return
    if(!busy&&now-sent>=40){
      sent=now;busy=true
      const k=512/Math.max(W,H)
      if(src.width!==Math.round(W*k)||src.height!==Math.round(H*k)){
        src.width=Math.round(W*k);src.height=Math.round(H*k)
      }
      camera(ctx)
      if(shape)layer=filtered(src,mode,layer)
      const current=worker,id=epoch
      createImageBitmap(src).then(image=>{
        if(current!==worker){image.close();return}
        current.postMessage({image,time:now,epoch:id},[image])
      }).catch(e=>{if(current===worker)fail(e)})
    }
    if(now-seen>360){
      if(shape){shape=target=layer=null;gesture.reset()}
      status('Покажи обе руки')
      return
    }
    if(!shape||!layer)return
    for(let i=0;i<2;i++)for(let j=0;j<3;j++){
      const p=shape[i][j],to=target[i][j]
      p.x+=(to.x-p.x)*.5;p.y+=(to.y-p.y)*.5
    }
    const w=src.width,h=src.height
    const [a,b]=shape
    const faces=flat?[rectangle(shape)]:[[a[0],b[0],b[1],a[1]],[a[1],b[1],b[2],a[2]],[a[2],b[2],b[0],a[0]]]
    c.save();c.scale(W/w,H/h)
    c.imageSmoothingEnabled=mode!==3
    c.lineWidth=1.1;c.lineJoin='round';c.strokeStyle='#fff'
    function path(face){
      c.beginPath();c.moveTo(face[0].x,face[0].y)
      for(const p of face.slice(1))c.lineTo(p.x,p.y)
      c.closePath()
    }
    faces.forEach((face,i)=>{
      c.save();path(face);c.clip();c.drawImage(layer,0,0)
      if(mode===0){
        c.globalCompositeOperation='multiply'
        if(flat){
          const grad=c.createLinearGradient(face[0].x,face[0].y,face[1].x,face[1].y)
          grad.addColorStop(0,'#ff8383');grad.addColorStop(.5,'white');grad.addColorStop(1,'#8585ff')
          c.fillStyle=grad
        }else c.fillStyle=['white','#ff8c8c','#8c8cff'][i]
        c.fillRect(0,0,w,h)
      }
      c.restore()
    })
    for(const face of faces){path(face);c.stroke()}
    c.fillStyle='#ffeb37'
    for(const p of flat?faces[0]:shape.flat()){
      c.beginPath();c.arc(p.x,p.y,2.4,0,Math.PI*2);c.fill()
    }
    c.restore()
  }
  return {start,stop,reset,change,draw}
}

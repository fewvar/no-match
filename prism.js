import {Tracks,predict} from './tracking.js'
import {Space,palette} from './space.js'
const names=['Спектр','Негатив','Тепловизор','Мозаика','Моно']
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
// Follow the four real fingertips around their centre, even when one hand flips.
export function quadrilateral([a,b]){
  const tips=[a[0],a[1],b[0],b[1]]
  const x=tips.reduce((v,p)=>v+p.x,0)/4,y=tips.reduce((v,p)=>v+p.y,0)/4
  return tips.sort((p,q)=>Math.atan2(p.y-y,p.x-x)-Math.atan2(q.y-y,q.x-x))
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
    if(!this.armed)return {freeze:this.pending!==null&&min<.34}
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
// Keep the camera texture independent of the landmark inference cadence.
function makeFilter(camera){
  const normal=document.createElement('canvas'),heat=document.createElement('canvas')
  const paint=normal.getContext('2d',{alpha:false})
  const cpu=heat.getContext('2d',{alpha:false,willReadFrequently:true})
  return (W,H,mode)=>{
    const thermal=mode===2,tiny=mode===3
    const scale=(thermal?256:tiny?52:640)/Math.max(W,H)
    const w=Math.round(W*scale),h=Math.round(H*scale)
    const layer=thermal?heat:normal,ctx=thermal?cpu:paint
    if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
    camera(ctx)
    if(thermal){
      const pixels=ctx.getImageData(0,0,w,h),a=pixels.data
      for(let i=0;i<a.length;i+=4){
        const y=(77*a[i]+150*a[i+1]+29*a[i+2])>>8
        a[i]=3*y-95;a[i+1]=3*y-355;a[i+2]=170-Math.abs(y-60)*2+Math.max(0,y-205)*5
      }
      ctx.putImageData(pixels,0,0)
    }else if(!tiny){
      ctx.globalCompositeOperation=mode===1?'difference':'saturation'
      ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h)
      ctx.globalCompositeOperation='source-over'
    }
    return layer
  }
}
export function createPrism(camera,notify,status){
  const pool=[]
  const scene=new Space(status)
  scene.camera=camera
  const menu=palette(document.getElementById('palette'))
  let space=false
  const tracks=new Tracks()
  let poseTime=0,frozen=false,latency=0
  let missed=0,expanded=false,latest=-Infinity,epoch=0,sent=-Infinity,seen=-Infinity
  let flat=false,mode=0,target=null,shape=null,layer=null
  const gesture=new Gesture()
  const filtered=makeFilter(camera)
  const src=typeof OffscreenCanvas==='function'?new OffscreenCanvas(1,1):document.createElement('canvas')
  const ctx=src.getContext('2d',{alpha:false})
  let lastFrame,textureFrame,updates=0
  let previous=0,slow=0,samples=0,relief=0,empty=0
  const settings=document.getElementById('settings'),result=document.getElementById('result')
  // When presentation misses frames, reduce inference duty before sacrificing preview frames.
  function budget(now){
    const gap=now-previous;previous=now
    if(gap>24&&gap<180)slow++
    if(++samples===40){
      if(slow>5)relief=Math.min(2,relief+1)
      else if(slow<2)relief=Math.max(0,relief-1)
      samples=slow=0
    }
    return empty>12?38:[12,23,32][relief]
  }
  function takeUpdates(){const n=updates;updates=0;return n}
  function reset(){
    tracks.items=[];scene.clearInput();menu(null)
    previous=slow=samples=relief=empty=0
    latency=0;missed=0;updates=0;lastFrame=textureFrame=undefined
    epoch++;target=shape=layer=null;gesture.reset();seen=-Infinity
  }
  function stop(){
    for(const slot of pool)slot.worker.terminate()
    pool.length=0;missed=0;expanded=false;reset()
  }
  function fail(error){
    console.warn(error);stop();status('Ошибка распознавания. Выключи и включи «Призму» при подключении к сети.')
  }
  function change(action){
    if(action==='shape')flat=!flat
    if(action==='effect')mode=(mode+1)%names.length
    layer=null
    notify((flat?'Четырёхугольник':'Призма')+' · '+names[mode])
  }
  function start(useSpace=false){
    space=useSpace
    stop();flat=false;mode=0
    status('Загрузка модели рук…')
    addWorker()
  }
  function addWorker(){
    const worker=new Worker('./hands-worker.js')
    const slot={worker,busy:true,ready:false,time:0}
    pool.push(slot)
    worker.onerror=error=>{
      if(!pool.includes(slot))return
      if(pool.length===1)return fail(error)
      worker.terminate();pool.splice(pool.indexOf(slot),1)
    }
    worker.onmessage=({data})=>{
      if(!pool.includes(slot))return
      slot.busy=false
      slot.buffer=data.packed
      if(data.error)return worker.onerror(data.error)
      if(data.ready){
        if(space&&!pool.some(s=>s.ready))status(scene.burst?'':scene.objects.length?'':'Дважды сожми кулак')
        slot.ready=true;return
      }
      // Each slot has at most one frame in flight. Never rewind the pose.
      if(data.epoch!==epoch||slot.time<=latest)return
      latest=slot.time
      const now=performance.now()
      if(settings.open||result.open||space&&scene.burst?.exploding)return
      const elapsed=now-slot.time
      // Discard a delayed result only if a recent pose can replace it.
      if(elapsed>175&&now-Math.max(scene.last||0,seen)<125)return
      updates++
      latency=latency ? .88*latency+.12*elapsed : elapsed
      empty=data.count?0:empty+1
      const w=slot.w,h=slot.h,raw=[],buf=data.packed
      let k=0
      for(let i=0;i<data.count;i++){
        const hand=[]
        for(let j=0;j<21;j++){
          const p={x:buf[k++]*w,y:buf[k++]*h}
          if(space){
            p.z=buf[k++]*w;p.side=data.sides[i]
            p.world={x:buf[k++],y:buf[k++],z:buf[k++]}
          }
          hand.push(p)
        }
        raw.push(hand)
      }
      const tracked=tracks.update(raw,data.sides||[],slot.time)
      const hands=tracked.map(o=>o.h)
      if(space){
        scene.update(hands,slot.time,tracked.map(o=>o.id))
        return
      }
      if(hands.length!==2){frozen=true;gesture.reset();return}
      const {freeze,action}=gesture.update(hands,slot.time)
      if(action)change(action)
      frozen=freeze
      if(!freeze||!target){
        poseTime=slot.time
        const next=hands.map(h=>[h[4],h[8],h[12]])
        // Hands already have stable track IDs. Never swap on thumb proximity.
        target=next
        if(!shape)shape=next.map(hand=>hand.map(()=>({x:0,y:0})))
      }
      seen=now;status('')
    }
  }
  function draw(c,W,H,now,frame){
    if(!pool.some(slot=>slot.ready))return
    if(!space&&(settings.open||result.open))return
    if(space){
      scene.resize(W,H)
      if(settings.open||result.open){
        if(scene.last||scene.menu||scene.fx.selected){scene.clearInput();menu(null)}
        return
      }
      if(scene.burst?.exploding){scene.draw(c,now,frame);return}
    }
    const interval=Math.max(space&&scene.burst?28:0,budget(now))
    const fresh=frame!==lastFrame&&now-sent>=interval
    const slot=pool.find(s=>!s.busy)
    if(fresh&&!slot&&!expanded&&!relief&&latency>14&&latency<55&&now-sent<38&&++missed>=5){
      // Stay single-threaded when the camera or the detector is already the limit.
      expanded=true
      try{addWorker()}catch(error){console.warn(error)}
    }
    if(fresh&&slot){
      sent=slot.time=now;slot.busy=true;lastFrame=frame
      const k=(relief===2?512:640)/Math.max(W,H)
      if(src.width!==Math.round(W*k)||src.height!==Math.round(H*k)){
        src.width=Math.round(W*k);src.height=Math.round(H*k)
      }
      slot.w=W;slot.h=H
      camera(ctx)
      const current=slot.worker,id=epoch
      function submit(image){
        if(!pool.includes(slot)){image.close();return}
        const buffer=slot.buffer
        current.postMessage({image,time:now,epoch:id,space,buffer},buffer?[image,buffer.buffer]:[image])
      }
      try{
        if(src.transferToImageBitmap)submit(src.transferToImageBitmap())
        else createImageBitmap(src).then(submit).catch(e=>{if(pool.includes(slot))fail(e)})
      }catch(e){fail(e);return}
    }
    if(space){scene.draw(c,now,frame);menu(scene);return}
    if(now-seen>220){
      if(shape){shape=target=layer=null;gesture.reset()}
      status('Покажи обе руки')
      return
    }
    if(!shape)return
    if(!layer||frame!==textureFrame){
      layer=filtered(W,H,mode);textureFrame=frame
    }
    if(!frozen)for(let i=0;i<2;i++)for(let j=0;j<3;j++){
      predict(target[i][j],now-poseTime,shape[i][j])
    }
    const w=W,h=H
    const [a,b]=shape
    const faces=flat?[quadrilateral(shape)]:[[a[0],b[0],b[1],a[1]],[a[1],b[1],b[2],a[2]],[a[2],b[2],b[0],a[0]]]
    c.save()
    c.imageSmoothingEnabled=mode!==3
    function path(face){
      c.beginPath();c.moveTo(face[0].x,face[0].y)
      for(const p of face.slice(1))c.lineTo(p.x,p.y)
      c.closePath()
    }
    faces.forEach((face,i)=>{
      c.save();path(face);c.clip();c.drawImage(layer,0,0,w,h)
      if(mode===0){
        c.globalCompositeOperation='multiply'
        if(flat){
          const grad=c.createLinearGradient(a[0].x,a[0].y,b[0].x,b[0].y)
          grad.addColorStop(0,'#ff8383');grad.addColorStop(.5,'white');grad.addColorStop(1,'#8585ff')
          c.fillStyle=grad
        }else c.fillStyle=['white','#ff8c8c','#8c8cff'][i]
        c.fillRect(0,0,w,h)
      }
      c.restore()
    })
    c.restore()
  }
  return {tap:(x,y)=>scene.tap(x,y),start,stop,reset,change,draw,takeUpdates,get stars(){return space?scene.burst:null}}
}

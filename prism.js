import {Space} from './space.js'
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
  let space=false,history=[],lastPose=0
  // Keep wrist identities across detector reordering. Smooth small jitter more than deliberate motion.
  function stabilize(hands,t){
    const old=t-lastPose<210?[...history]:[]
    history=hands.map(h=>{
      let best=-1,d=Infinity
      old.forEach((prev,i)=>{
        const delta=distance(h[0],prev[0])+distance(h[9],prev[9])
        if(delta<d){best=i;d=delta}
      })
      const size=Math.max(1,distance(h[0],h[9]))
      if(best<0||d>size*1.65)return h
      const prior=old.splice(best,1)[0]
      return h.map((p,i)=>{
        const q=prior[i],speed=distance(p,q)/size
        const k=Math.min(.94,.24+speed*3.2)
        return {x:q.x+(p.x-q.x)*k,y:q.y+(p.y-q.y)*k}
      })
    })
    lastPose=t
    return history
  }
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
    return empty>12?55:[14,30,44][relief]
  }
  function takeUpdates(){const n=updates;updates=0;return n}
  function reset(){
    history=[];scene.clearInput()
    previous=slow=samples=relief=empty=0
    updates=0;lastFrame=textureFrame=undefined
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
    if(space!==useSpace){scene.drawing=false;scene.draft=[];scene.fistLocked=false}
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
      if(data.error)return worker.onerror(data.error)
      if(data.ready){slot.ready=true;return}
      // Each slot has at most one frame in flight. Never rewind the pose.
      if(data.epoch!==epoch||slot.time<=latest)return
      latest=slot.time
      updates++
      const now=performance.now()
      if(space&&(settings.open||result.open||scene.burst))return
      empty=data.hands.length?0:empty+1
      const hands=stabilize(data.hands.map(h=>h.map(p=>({x:p.x*src.width,y:p.y*src.height}))),now)
      if(space){
        const sx=scene.w/src.width,sy=scene.h/src.height
        // Front-facing input was mirrored for display before detection.
        const sides=(data.sides||[]).map(side=>slot.mirror?(side==='Left'?'Right':'Left'):side)
        scene.update(hands.map(h=>h.map(p=>({x:p.x*sx,y:p.y*sy}))),slot.time,sides)
        return
      }
      if(hands.length!==2)return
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
  function draw(c,W,H,now,frame,mirror){
    if(!pool.some(slot=>slot.ready))return
    if(space){
      scene.resize(W,H)
      if(settings.open||result.open){
        if(scene.last)scene.clearInput()
        return
      }
      if(scene.burst){scene.draw(c,now);return}
    }
    const interval=space?budget(now):14
    const fresh=frame!==lastFrame&&now-sent>=interval
    const slot=pool.find(s=>!s.busy)
    if(fresh&&!slot&&!expanded&&(space||shape)&&now-sent<26&&++missed>=8){
      // Stay single-threaded when the camera or the detector is already the limit.
      expanded=true
      try{addWorker()}catch(error){console.warn(error)}
    }
    if(fresh&&slot){
      sent=slot.time=now;slot.mirror=mirror;slot.busy=true;lastFrame=frame
      const k=(space&&relief===2?512:640)/Math.max(W,H)
      if(src.width!==Math.round(W*k)||src.height!==Math.round(H*k)){
        src.width=Math.round(W*k);src.height=Math.round(H*k)
      }
      camera(ctx)
      const current=slot.worker,id=epoch
      function submit(image){
        if(!pool.includes(slot)){image.close();return}
        current.postMessage({image,time:now,epoch:id},[image])
      }
      try{
        if(src.transferToImageBitmap)submit(src.transferToImageBitmap())
        else createImageBitmap(src).then(submit).catch(e=>{if(pool.includes(slot))fail(e)})
      }catch(e){fail(e);return}
    }
    if(space){scene.draw(c,now);return}
    if(now-seen>450){
      if(shape){shape=target=layer=null;gesture.reset()}
      status('Покажи обе руки')
      return
    }
    if(!shape)return
    if(!layer||frame!==textureFrame){
      layer=filtered(W,H,mode);textureFrame=frame
    }
    for(let i=0;i<2;i++)for(let j=0;j<3;j++){
      const p=shape[i][j],to=target[i][j]
      p.x+=(to.x-p.x)*.5;p.y+=(to.y-p.y)*.5
    }
    const w=src.width,h=src.height
    const [a,b]=shape
    const faces=flat?[quadrilateral(shape)]:[[a[0],b[0],b[1],a[1]],[a[1],b[1],b[2],a[2]],[a[2],b[2],b[0],a[0]]]
    c.save();c.scale(W/w,H/h)
    c.imageSmoothingEnabled=mode!==3
    c.lineWidth=w/W;c.lineJoin='round';c.strokeStyle='#ffffffe6'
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
    // Each shared prism edge is stroked once.
    if(flat)path(faces[0])
    else{
      c.beginPath()
      for(const hand of shape){
        c.moveTo(hand[0].x,hand[0].y)
        c.lineTo(hand[1].x,hand[1].y);c.lineTo(hand[2].x,hand[2].y)
        c.closePath()
      }
      for(let j=0;j<3;j++){c.moveTo(a[j].x,a[j].y);c.lineTo(b[j].x,b[j].y)}
    }
    c.stroke();c.restore()
  }
  return {start,stop,reset,change,draw,takeUpdates}
}

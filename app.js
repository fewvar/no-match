import {createPrism} from './prism.js'
import {overlay} from './effect.js'
import {pulse,silence,soundTracks} from './sound.js'
const $=id=>document.getElementById(id)
const video=$('feed'),canvas=$('view'),c=canvas.getContext('2d')
const sample=document.createElement('canvas'),sc=sample.getContext('2d',{willReadFrequently:true})
const worker=new Worker('./tracker.js')
let stream,front=false,zoom=1,epoch=0,busy=false,taps=[],points=[],nodes=[],lastSample=-1
let startTime=0,beat=0,last=-1,frames=0,measure=0,raf,inset=0,baseline=0,session=0
const output=document.createElement('canvas'),out=output.getContext('2d',{alpha:false})
let incoming=0,frameHandle,sourceMode='',motion=false,previousMotion=0,lastMotion=-1
let recorder,started,url,toastTimer
function toast(msg){
  $('toast').textContent=msg;clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').textContent='',2100)
}
let handsMode=false,spaceMode=false
const prism=createPrism(camera,toast,msg=>{
  if($('hint').textContent!==msg)$('hint').textContent=msg
})
function switchMode(useHands,space=false,build=false){
  $('solids').hidden=true
  $('build').classList.toggle('selected',build)
  $('buildHelp').hidden=!build
  measure=performance.now();baseline=count();frames=0
  handsMode=useHands;spaceMode=space
  c.clearRect(0,0,canvas.width,canvas.height)
  $('grid').classList.toggle('selected',!useHands)
  $('prism').classList.toggle('selected',useHands&&!space)
  $('space').classList.toggle('selected',space&&!build)
  $('spaceHelp').hidden=!space||build
  $('gestures').hidden=!useHands||space
  $('gridHelp').hidden=useHands
  $('hint').textContent=''
  reset()
  if(useHands)prism.start(space,build)
  else prism.stop()
}
function showGuide(on){
  $('panel').hidden=on;$('manual').hidden=!on
  $('guideTab').classList.toggle('active',on)
  $('configTab').classList.toggle('active',!on)
  $('settings').scrollTop=0
}
$('guideTab').onclick=()=>showGuide(true)
$('configTab').onclick=()=>showGuide(false)
$('build').onclick=()=>switchMode(true,true,true)
$('space').onclick=()=>switchMode(true,true)
$('grid').onclick=()=>switchMode(false)
$('prism').onclick=()=>switchMode(true)
$('shape').onclick=()=>prism.change('shape')
$('filter').onclick=()=>prism.change('effect')
function reset(){
  prism.reset()
  epoch++;points=[];nodes=[];taps=[];lastSample=-1
}
function resize(){
  if(recorder){
    if((canvas.width>canvas.height)!==(innerWidth>innerHeight)&&recorder.state==='recording')recorder.stop()
    return
  }
  const scale=Math.min(1600/Math.max(innerWidth,innerHeight),720/Math.min(innerWidth,innerHeight))
  const w=Math.round(innerWidth*scale/2)*2,h=Math.round(innerHeight*scale/2)*2
  canvas.width=output.width=w;canvas.height=output.height=h
  sample.width=Math.round(w*256/Math.max(w,h));sample.height=Math.round(h*256/Math.max(w,h))
  inset=parseFloat(getComputedStyle($('launch')).paddingTop)*720/Math.min(innerHeight,innerWidth)
  reset()
}
window.addEventListener('resize',resize)
worker.onmessage=({data})=>{
  busy=false
  if(data.epoch!==epoch)return
  const was=points.some(p=>p.locked)
  points=data.points
  const moving=points.some(p=>p.energy>22)
  if(data.change>.022 || moving && data.change>.002 || data.missed===false && !was && points.some(p=>p.locked))motion=true
  previousMotion=data.change
  if(data.missed)toast("Выбери более контрастную деталь")
  else if(was&&!points.some(p=>p.locked))toast('Поиск')
  for(const n of nodes)n.dead=true
  for(const p of points){
    let n=nodes.find(a=>a.id===p.id)
    if(!n){n=lastSample-startTime<200?{...p,x:.5,y:.46}:{...p};nodes.push(n)}
    Object.assign(n,{tx:p.x,ty:p.y,dead:false,energy:p.energy,locked:p.locked})
  }
  nodes=nodes.filter(n=>!n.dead)
}
worker.onerror=()=>toast('Ошибка отслеживания. Перезагрузи страницу.')
// Preview is a composited video layer. Only export needs a full camera copy.
function camera(context){
  const W=context.canvas.width,H=context.canvas.height
  const scale=Math.max(W/video.videoWidth,H/video.videoHeight)*zoom
  const w=video.videoWidth*scale,h=video.videoHeight*scale
  context.setTransform(front?-1:1,0,0,1,front?W:0,0)
  context.drawImage(video,(W-w)/2,(H-h)/2,w,h)
  context.resetTransform()
}
function compose(){
  camera(out)
  if(!$('solids').hidden)out.drawImage($('solids'),0,0)
  out.drawImage(canvas,0,0)
}
function transform(){
  video.style.transform='scale('+(front?-zoom:zoom)+','+zoom+')'
}
function observeFrames(current){
  if(current!==session||!video.requestVideoFrameCallback)return
  frameHandle=video.requestVideoFrameCallback((_,meta)=>{
    incoming=meta.presentedFrames
    observeFrames(current)
  })
}
function count(){
  return video.requestVideoFrameCallback?incoming:video.getVideoPlaybackQuality?.().totalVideoFrames
}
function draw(ms){
  raf=requestAnimationFrame(draw)
  if(video.readyState<2||!video.videoWidth)return
  const t=Math.max(0,ms-startTime)/1000,W=canvas.width,H=canvas.height
  if(!spaceMode)c.clearRect(0,0,W,H)
  if(handsMode)prism.draw(c,W,H,ms,incoming||video.currentTime||ms,front)
  else drawGrid(ms,t,W,H)
  if(!spaceMode&&t<.2){c.fillStyle='rgba(0,0,0,'+(1-t*5)+')';c.fillRect(0,0,W,H)}
  if(recorder){
    compose()
    const label=new Date(Math.max(0,ms-started)).toISOString().slice(14,19)
    if($('timer').textContent!==label)$('timer').textContent=label
  }
  frames++
  if(ms-measure>=1500){
    const current=count(),rate=1000/(ms-measure)
    const cam=current==null?'—':Math.round((current-baseline)*rate)
    $('fps').textContent='CAM '+cam+' · FX '+Math.round(frames*rate)+(handsMode?' · HANDS '+Math.round(prism.takeUpdates()*rate):'')
    $('stats').textContent=sourceMode+' · '+$('fps').textContent
    measure=ms;frames=0;baseline=current
  }
}
function drawGrid(ms,t,W,H){
  if(!busy&&ms-lastSample>=46){
    const w=sample.width,h=sample.height
    camera(sc)
    const buffer=sc.getImageData(0,0,w,h).data.buffer
    worker.postMessage({buffer,w,h,epoch,taps},[buffer])
    busy=true;taps=[];lastSample=ms
  }
  const hit=pulse(t)
  const burst=motion&&t-lastMotion>(previousMotion>.07?.065:.105)
  if(hit||burst&&t-last>.085){
    beat++;last=t
    if(burst)lastMotion=t
  }
  motion=false
  for(const p of nodes){p.x+=(p.tx-p.x)*.54;p.y+=(p.ty-p.y)*.54}
  overlay(c,W,H,nodes,t,beat,last,(Math.sin(t*.7-Math.PI/2)+1)/2,inset,sample)
}
async function requestCamera(){
  const facingMode={ideal:front?'user':'environment'}
  const get=video=>navigator.mediaDevices.getUserMedia({video:{facingMode,...video},audio:false})
  const size={width:{ideal:1280},height:{ideal:720}}
  try{
    return await get({...size,frameRate:{min:60,ideal:60}})
  }catch(e){
    if(!['OverconstrainedError','ConstraintNotSatisfiedError','TypeError','NotFoundError'].includes(e.name))throw e
  }
  const s=await get({...size,frameRate:{ideal:60}})
  const lens=s.getVideoTracks()[0],max=lens.getCapabilities?.().frameRate?.max
  const target=Math.min(max||60,60)
  if((lens.getSettings().frameRate||0)<target){
    try{await lens.applyConstraints({frameRate:{min:target,ideal:target},width:{ideal:960},height:{ideal:540}})}catch{}
  }
  return s
}
function stop(){
  session++;cancelAnimationFrame(raf)
  if(frameHandle!=null)video.cancelVideoFrameCallback?.(frameHandle)
  stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null
  $('controls').hidden=true;$('launch').hidden=false
}
async function openCamera(){
  stop();const current=session
  $('message').textContent='Разреши доступ к камере'
  $('start').disabled=true
  try{
    const s=await requestCamera()
    if(current!==session){s.getTracks().forEach(t=>t.stop());return}
    stream=s;video.srcObject=s
    await video.play()
    if(current!==session)return
    const lens=s.getVideoTracks()[0]
    if(lens.getSettings().facingMode)front=lens.getSettings().facingMode==='user'
    lens.onended=()=>{if(current===session)suspend()}
    const {width,height,frameRate}=lens.getSettings()
    sourceMode=width+'×'+height+' · режим '+(frameRate?Math.round(frameRate):'—')+' FPS'
    $('stats').textContent=sourceMode
    $('fps').textContent='CAM … · FX …'
    if(frameRate&&frameRate<59.5)toast('Камера выдала '+Math.round(frameRate)+' FPS вместо 60')
    frames=incoming=0;baseline=count();observeFrames(current)
    motion=false;lastMotion=-1
    zoom=1;transform();resize();startTime=measure=performance.now();beat=0;last=-1
    $('launch').hidden=true;$('controls').hidden=false
    raf=requestAnimationFrame(draw)
  }catch(error){console.warn(error.name,error.message)
    if(current===session){
      stop();$('message').textContent=isSecureContext?'Камера недоступна. Проверь разрешения сайта и закрой другие приложения с камерой.':'Открой приложение по HTTPS.'
    }
  }finally{$('start').disabled=false}
}
$('start').onclick=openCamera
$('flip').onclick=()=>{front=!front;openCamera()}
$('prefs').onclick=()=>{showGuide(false);$('settings').showModal()}
$('meter').onchange=e=>$('fps').hidden=!e.target.checked
const fingers=new Map()
let origin,base,distance
function span(){
  const [a,b]=fingers.values();return Math.hypot(a.x-b.x,a.y-b.y)
}
function sky(){
  const field=spaceMode&&prism.stars
  if(!field)return null
  field.touchUntil=performance.now()+900
  field.input=field.focus=null
  return field
}
canvas.addEventListener('wheel',e=>{
  const field=sky()
  if(!field)return
  e.preventDefault()
  field.magnify(field.zoom*Math.exp(-e.deltaY*.002))
},{passive:false})
canvas.onpointerdown=e=>{
  const field=sky()
  if(field)field.vx=field.vy=0
  canvas.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId,e)
  origin=fingers.size===1?e:null
  if(fingers.size===2){base=field?.zoom??zoom;distance=Math.max(1,span())}
}
canvas.onpointermove=e=>{
  const prev=fingers.get(e.pointerId)
  if(!prev)return
  fingers.set(e.pointerId,e)
  const field=sky()
  if(field){
    if(fingers.size===2)field.magnify(base*span()/distance)
    else if(fingers.size===1){
      if(origin&&Math.hypot(e.x-origin.x,e.y-origin.y)<6)return
      origin=null
      field.rotate((e.x-prev.x)*field.width/innerWidth,(e.y-prev.y)*field.height/innerHeight,e.timeStamp-prev.timeStamp)
    }
    return
  }
  if(fingers.size===2){
    zoom=Math.max(1,Math.min(5,base*span()/distance))
    transform();toast(zoom.toFixed(1)+'×')
  }
}
canvas.onpointercancel=e=>{fingers.delete(e.pointerId);origin=null}
canvas.onpointerup=e=>{
  fingers.delete(e.pointerId)
  if(!origin)return
  const field=sky()
  if(field){
    if(Math.hypot(e.x-origin.x,e.y-origin.y)<8)field.tap(e.x*field.width/innerWidth,e.y*field.height/innerHeight,performance.now())
    origin=null;return
  }
  if(origin.y-e.y>65&&!recorder)$('prefs').click()
  else if(!handsMode&&Math.hypot(e.x-origin.x,e.y-origin.y)<18){
    taps.push({x:e.x/innerWidth,y:e.y/innerHeight,multi:e.timeStamp-origin.timeStamp>450})
  }
  origin=null
}
function preview(blob,ext){
  if(!blob?.size){toast('Не удалось сохранить кадр');return}
  const photo=ext==='jpg',file=new File([blob],'NO-MATCH-'+Date.now()+'.'+ext,{type:blob.type.split(';')[0]})
  url=URL.createObjectURL(file)
  $('still').hidden=!photo;$('clip').hidden=photo
  $(photo?'still':'clip').src=url
  $('download').href=url;$('download').download=file.name
  $('share').hidden=!navigator.canShare?.({files:[file]})
  $('share').onclick=async()=>{try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')toast('Используй «Скачать»')}}
  $('result').showModal()
}
$('result').onclose=()=>{
  $('clip').pause();$('clip').removeAttribute('src');$('clip').load();$('still').removeAttribute('src')
  const released=url
  setTimeout(()=>URL.revokeObjectURL(released),1000)
}
$('photo').onclick=()=>{compose();output.toBlob(b=>preview(b,'jpg'),'image/jpeg',.95)}
function lock(on){
  for(const id of ['prefs','flip','photo'])$(id).disabled=on
  $('record').classList.toggle('on',on)
  $('record').ariaLabel=on?'Остановить':'Записать видео'
  if(!on){
    $('timer').textContent=''
    if((canvas.width>canvas.height)!==(innerWidth>innerHeight))resize()
  }
}
$('record').onclick=()=>{
  if(recorder){if(recorder.state==='recording')recorder.stop();return}
  let videoStream
  try{
    compose();videoStream=output.captureStream(60)
    const tracks=soundTracks()
    const mix=new MediaStream([...videoStream.getVideoTracks(),...tracks])
    const mimeType=['video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))
    const r=new MediaRecorder(mix,mimeType?{mimeType}:{}),chunks=[]
    r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
    r.onerror=()=>toast('Ошибка записи')
    r.onstop=()=>{
      videoStream.getTracks().forEach(t=>t.stop())
      recorder=null;lock(false)
      const type=chunks[0]?.type||r.mimeType
      preview(new Blob(chunks,{type}),type.includes('mp4')?'mp4':'webm')
    }
    r.start(1000);recorder=r;started=performance.now();lock(true)
  }catch(error){console.warn(error.name,error.message)
    videoStream?.getTracks().forEach(t=>t.stop())
    toast('Браузер не поддерживает эту запись')
  }
}
function suspend(){
  if(recorder?.state==='recording')recorder.stop()
  switchMode(false);silence();stop();$('fps').hidden=true;$('meter').checked=false
  $('settings').close();$('message').textContent='Камера остановлена'
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)suspend()})
window.addEventListener('pagehide',suspend)
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready)
    .then(()=>$('offline').textContent='Доступно офлайн').catch(()=>$('offline').textContent='Нужна сеть')
}

import {overlay} from './effect.js'
import {pulse,silence,soundTracks} from './sound.js'
const $=id=>document.getElementById(id)
const video=$('feed'),canvas=$('view'),c=canvas.getContext('2d',{alpha:false})
const sample=document.createElement('canvas'),sc=sample.getContext('2d',{willReadFrequently:true})
const worker=new Worker('./tracker.js')
let stream,front=false,zoom=1,epoch=0,busy=false,taps=[],points=[],nodes=[],lastSample=-1
let startTime=0,beat=0,last=-1,frames=0,measure=0,raf,inset=0,camFrames=0,lastCam=-1,session=0
let recorder,started,url,toastTimer
function toast(msg){
  $('toast').textContent=msg;clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').textContent='',2100)
}
function reset(){
  epoch++;points=[];nodes=[];taps=[];lastSample=-1
}
function resize(){
  if(recorder){
    if((canvas.width>canvas.height)!==(innerWidth>innerHeight)&&recorder.state==='recording')recorder.stop()
    return
  }
  const scale=Math.min(1600/Math.max(innerWidth,innerHeight),720/Math.min(innerWidth,innerHeight))
  const w=Math.round(innerWidth*scale/2)*2,h=Math.round(innerHeight*scale/2)*2
  canvas.width=w;canvas.height=h
  sample.width=Math.round(w*320/Math.max(w,h));sample.height=Math.round(h*320/Math.max(w,h))
  inset=parseFloat(getComputedStyle($('launch')).paddingTop)*720/Math.min(innerHeight,innerWidth)
  reset()
}
window.addEventListener('resize',resize)
worker.onmessage=({data})=>{
  busy=false
  if(data.epoch!==epoch)return
  const was=points.some(p=>p.locked)
  points=data.points
  if(data.missed)toast("Выбери более контрастную деталь")
  else if(was&&!points.some(p=>p.locked))toast('Поиск')
  for(const n of nodes)n.dead=true
  for(const p of points){
    let n=nodes.find(a=>a.id===p.id)
    if(!n){n={...p,x:.5,y:.46};nodes.push(n)}
    Object.assign(n,{tx:p.x,ty:p.y,dead:false,locked:p.locked})
  }
  nodes=nodes.filter(n=>!n.dead)
}
worker.onerror=()=>toast('Ошибка отслеживания. Перезагрузи страницу.')
function draw(ms){
  raf=requestAnimationFrame(draw)
  if(video.readyState<2||!video.videoWidth)return
  const t=Math.max(0,ms-startTime)/1000,W=canvas.width,H=canvas.height
  const scale=Math.max(W/video.videoWidth,H/video.videoHeight)*zoom
  const w=video.videoWidth*scale,h=video.videoHeight*scale
  function camera(context,ratioX,ratioY){
    context.setTransform(front?-ratioX:ratioX,0,0,ratioY,front?W*ratioX:0,0)
    context.drawImage(video,(W-w)/2,(H-h)/2,w,h)
    context.resetTransform()
  }
  camera(c,1,1)
  if(!busy&&ms-lastSample>=41){
    const w=sample.width,h=sample.height
    camera(sc,w/W,h/H)
    const buffer=sc.getImageData(0,0,w,h).data.buffer
    worker.postMessage({buffer,w,h,epoch,taps},[buffer])
    busy=true;taps=[];lastSample=ms
  }
  if(pulse(t)){beat++;last=t}
  for(const p of nodes){p.x+=(p.tx-p.x)*.54;p.y+=(p.ty-p.y)*.54}
  overlay(c,W,H,nodes,t,beat,last,(Math.sin(t*.7-Math.PI/2)+1)/2,inset)
  if(t<.2){c.fillStyle='rgba(0,0,0,'+(1-t*5)+')';c.fillRect(0,0,W,H)}
  if(recorder)$('timer').textContent=new Date(Math.max(0,ms-started)).toISOString().slice(14,19)
  frames++
  const current=video.getVideoPlaybackQuality?.().totalVideoFrames
  if(current!==lastCam){camFrames++;lastCam=current}
  if(ms-measure>=1000){
    $('fps').textContent=Math.round(1000*frames/(ms-measure))+' FPS'+(current?' · CAM '+Math.round(1000*camFrames/(ms-measure)):'')
    measure=ms;frames=camFrames=0
  }
}
function stop(){
  session++;cancelAnimationFrame(raf)
  stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null
  $('controls').hidden=true;$('launch').hidden=false
}
async function openCamera(){
  stop();const current=session
  $('message').textContent='Разреши доступ к камере'
  $('start').disabled=true
  try{
    const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{
      facingMode:{ideal:front?'user':'environment'},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:60}
    }})
    if(current!==session){s.getTracks().forEach(t=>t.stop());return}
    stream=s;video.srcObject=s
    await video.play()
    if(current!==session)return
    const lens=s.getVideoTracks()[0]
    if(lens.getSettings().facingMode)front=lens.getSettings().facingMode==='user'
    lens.onended=()=>{if(current===session)suspend()}
    zoom=1;resize();startTime=measure=performance.now();beat=0;last=-1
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
$('prefs').onclick=()=>$('settings').showModal()
$('meter').onchange=e=>$('fps').hidden=!e.target.checked
const fingers=new Map()
let origin,base,distance
function span(){
  const [a,b]=fingers.values();return Math.hypot(a.x-b.x,a.y-b.y)
}
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId,e)
  origin=fingers.size===1?e:null
  if(fingers.size===2){base=zoom;distance=Math.max(1,span())}
}
canvas.onpointermove=e=>{
  if(!fingers.has(e.pointerId))return
  fingers.set(e.pointerId,e)
  if(fingers.size===2){
    zoom=Math.max(1,Math.min(5,base*span()/distance))
    toast(zoom.toFixed(1)+'×')
  }
}
canvas.onpointercancel=e=>{fingers.delete(e.pointerId);origin=null}
canvas.onpointerup=e=>{
  fingers.delete(e.pointerId)
  if(!origin)return
  if(origin.y-e.y>65&&!recorder)$('prefs').click()
  else if(Math.hypot(e.x-origin.x,e.y-origin.y)<18){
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
  $('clip').pause();$('clip').removeAttribute('src');$('still').removeAttribute('src')
  URL.revokeObjectURL(url)
}
$('photo').onclick=()=>canvas.toBlob(b=>preview(b,'jpg'),'image/jpeg',.95)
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
    videoStream=canvas.captureStream(30)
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
  silence();stop();$('fps').hidden=true;$('meter').checked=false
  $('settings').close();$('message').textContent='Камера остановлена'
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)suspend()})
window.addEventListener('pagehide',suspend)
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready)
    .then(()=>$('offline').textContent='Доступно офлайн').catch(()=>$('offline').textContent='Нужна сеть')
}

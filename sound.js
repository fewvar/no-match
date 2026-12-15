const $=id=>document.getElementById(id)
const audio=$('audio')
let ctx,dest,source,mic,analyser,data,mode='silent',peaks=[],floor=.01,last=-1,previous=0,version=0
export const soundTracks=()=>mode==='silent'?[]:dest.stream.getAudioTracks()
function reset(){
  mic?.getTracks().forEach(t=>t.stop());mic=null;analyser=null
  audio.pause()
  if(audio.src){URL.revokeObjectURL(audio.src);audio.removeAttribute('src');audio.load()}
  mode='silent';peaks=[];previous=0;last=-1;floor=.01
  $('player').hidden=true
}
function show(next,message){
  mode=next
  for(const name of ['silent','mic','track'])$(name).classList.toggle('selected',mode===name)
  $('info').textContent=message
}
function init(){
  if(!ctx){
    ctx=new AudioContext()
    dest=ctx.createMediaStreamDestination()
    source=ctx.createMediaElementSource(audio)
    source.connect(ctx.destination);source.connect(dest)
  }
  return ctx.resume()
}
export function silence(){
  version++;reset();show('silent','Без ритма. Видео записывается без звука.')
}
$('silent').onclick=silence
$('mic').onclick=async()=>{
  silence();const v=version
  try{
    await init()
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false}})
    if(v!==version){stream.getTracks().forEach(t=>t.stop());return}
    mic=stream
    const input=ctx.createMediaStreamSource(mic)
    analyser=ctx.createAnalyser();analyser.fftSize=1024
    data=new Float32Array(analyser.fftSize)
    input.connect(analyser);input.connect(dest)
    show('mic','Микрофон включён. Звук попадёт в видео.')
  }catch{if(v===version){silence();$('info').textContent='Нет доступа к микрофону.'}}
}
$('track').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return
  e.target.value='';silence();const v=version
  try{
    const ready=init()
    audio.src=URL.createObjectURL(file)
    $('title').textContent=file.name;$('player').hidden=false
    show('track','Анализирую трек…')
    await ready
    const buffer=await new OfflineAudioContext(1,1,16000).decodeAudioData(await file.arrayBuffer())
    if(v!==version)return
    const left=buffer.getChannelData(0),right=buffer.getChannelData(buffer.numberOfChannels-1)
    const levels=[],hits=[]
    let prev=0
    for(let i=0;i+160<=left.length;i+=160){
      let sum=0,sq=0
      for(let j=i;j<i+160;j++){
        const a=(left[j]+right[j])*.5,d=a-prev;prev=a;sum+=d;sq+=d*d
      }
      levels.push(Math.sqrt(Math.max(0,sq/160-(sum/160)**2)))
    }
    let avg=0
    for(let i=0;i<levels.length;i++){
      const n=levels[i]
      if(n>Math.max(.006,avg*1.35)&&n===Math.max(...levels.slice(Math.max(0,i-6),i+7))&&i/100-(hits.at(-1)??-1)>.065)hits.push(i/100)
      avg+=(n-avg)*.04
    }
    peaks=hits
    show('track','Акцентов: '+hits.length+'. Нажми ▶ для воспроизведения.')
  }catch{if(v===version){silence();$('info').textContent='Не удалось прочитать файл. Попробуй MP3 или WAV.'}}
}
export function pulse(t){
  if(mode==='track'&&!audio.paused){
    const now=audio.currentTime
    if(now<previous||now-previous>.2)previous=now-.04
    const hit=peaks.some(x=>x>=previous&&x<now)
    previous=now;return hit
  }
  if(mode!=='mic')return false
  analyser.getFloatTimeDomainData(data)
  let power=0
  for(let i=1;i<data.length;i++)power+=(data[i]-data[i-1])**2
  const n=Math.sqrt(power/data.length)
  const hit=n>Math.max(.0015,floor*1.6)&&n>previous*1.13&&t-last>.07
  previous=n;floor+=(n-floor)*.09
  if(hit)last=t
  return hit
}
silence()

self.exports={}
importScripts('./vision/tasks.js')
const base=new URL('./vision/',self.location.href).href
async function start(){
  const detector=await self.exports.HandLandmarker.createFromOptions({
    wasmLoaderPath:base+'vision_wasm_internal.js',
    wasmBinaryPath:base+'vision_wasm_internal.wasm'
  },{
    baseOptions:{modelAssetPath:base+'hand.task'},
    runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.58,minHandPresenceConfidence:.55,minTrackingConfidence:.55
  })
  self.onmessage=({data:{image,time,epoch,space,buffer}})=>{
    try{
      const result=detector.detectForVideo(image,time)
      // Recycle a single transferable array per worker. Prism needs only XY.
      const packed=buffer||new Float32Array(2*21*6)
      const count=result.landmarks.length
      let k=0
      for(let i=0;i<count;i++)for(let j=0;j<21;j++){
        const p=result.landmarks[i][j]
        packed[k++]=p.x;packed[k++]=p.y
        if(space){
          const q=result.worldLandmarks[i][j]
          packed[k++]=p.z;packed[k++]=q.x;packed[k++]=q.y;packed[k++]=q.z
        }
      }
      postMessage({packed,count,sides:result.handedness.map(h=>h[0]?.categoryName),epoch},[packed.buffer])
    }catch(error){postMessage({error:String(error)})}
    finally{image.close()}
  }
  postMessage({ready:true})
}
start().catch(error=>postMessage({error:String(error)}))

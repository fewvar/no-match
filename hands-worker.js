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
  self.onmessage=({data:{image,time,epoch}})=>{
    try{
      const result=detector.detectForVideo(image,time)
      postMessage({hands:result.landmarks,world:result.worldLandmarks,sides:result.handedness.map(h=>h[0]?.categoryName),epoch})
    }catch(error){postMessage({error:String(error)})}
    finally{image.close()}
  }
  postMessage({ready:true})
}
start().catch(error=>postMessage({error:String(error)}))

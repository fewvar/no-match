const key='no-match-v10'
const files=['./','index.html','manifest.webmanifest','style.css','app.js','sound.js','effect.js','tracker.js','prism.js','space.js','stars.js','gpu.js','faces.js','tracking.js','hands-worker.js','mono.woff2','bold.woff2','icon180.png','icon192.png','icon512.png']
const assets=['vision/hand.task','vision/tasks.js','vision/vision_wasm_internal.js','vision/vision_wasm_internal.wasm']
self.oninstall=e=>e.waitUntil(caches.open(key).then(c=>c.addAll([...files,...assets].map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith('no-match-v')&&name!==key)await caches.delete(name)
  await self.clients.claim()
})())
self.onfetch=e=>{
  if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))
    e.respondWith(caches.open(key).then(async c=>await c.match(e.request,{ignoreSearch:true})||fetch(e.request)))
}

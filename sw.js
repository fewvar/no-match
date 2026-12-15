const key='no-match-v2'
const files=['./','index.html','manifest.webmanifest','style.css','app.js','sound.js','effect.js','tracker.js','mono.woff2','bold.woff2','icon180.png','icon192.png','icon512.png']
self.oninstall=e=>e.waitUntil(caches.open(key).then(c=>c.addAll(files.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith('no-match-v')&&name!==key)await caches.delete(name)
  await self.clients.claim()
})())
self.onfetch=e=>{
  if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))
    e.respondWith(caches.open(key).then(async c=>await c.match(e.request,{ignoreSearch:true})||fetch(e.request)))
}

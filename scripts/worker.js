// The build prepends the version and exact asset list. No API or Auth responses are cached.
self.addEventListener('install', event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(assets)))
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith('material-') && key!==cacheName) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch',event=>{
  const req=event.request
  const url=new URL(req.url)
  if(req.method!=='GET'||url.origin!==location.origin) return
  const path=req.mode==='navigate'&&url.pathname==='/'?'/index.html':url.pathname
  if(!assets.includes(path)) return
  event.respondWith(caches.open(cacheName).then(async cache=>await cache.match(path)||fetch(req)))
})

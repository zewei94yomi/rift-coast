// Activated only by the player choosing to save the offline edition.
// Network first keeps the public site up to date without downloading every asset again.
const root=self.registration.scope
const prefix='rift-coast:'+root
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET'||!req.url.startsWith(root)||req.cache==='no-store'||req.integrity)return
  event.respondWith(fetch(req).catch(async error=>{
    const catalog=await caches.match(root+'offline-pack.json',{cacheName:prefix})
    if(!catalog)throw error
    const url=new URL(req.url)
    url.search=''
    if(url.href===root)url.pathname+='index.html'
    const offline=await caches.match(url.href,{cacheName:prefix+await catalog.text()})
    if(!offline)throw error
    return offline
  }))
})

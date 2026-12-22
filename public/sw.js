// Production export injects a revision and the complete list of local files.
const cacheName = 'dormdrobe-__REVISION__'
const files = /* SHELL */ []
self.addEventListener('install', event => {
  if (files.length) event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(files.map(url => new Request(url, {cache:'reload'})))))
})
self.addEventListener('message', event => {
  if (event.data === 'activate') event.waitUntil(self.skipWaiting())
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('dormdrobe-') && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  const key = url.pathname === '/index.html' ? '/' : url.pathname
  if (!files.includes(key)) return
  event.respondWith(caches.open(cacheName).then(async cache =>
    await cache.match(key) || fetch(event.request)))
})
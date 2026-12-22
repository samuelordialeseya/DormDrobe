// Production export injects a revision and the complete list of local files.
const cacheName = 'dormdrobe-__REVISION__'
const files = /* SHELL */ []
self.addEventListener('install', event => {
  if (files.length) event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(files.map(url => new Request(url, {cache:'reload'})))))
})
self.addEventListener('message', event => {
  if (event.data === 'activate') event.waitUntil(self.skipWaiting())
  if (event.data === 'claim') event.waitUntil(self.clients.claim())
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
  if (!files.length || event.request.method !== 'GET' || url.origin !== self.location.origin) return
  // /index.html and /support/ are the same pages as / and /support
  const key = url.pathname.replace(/(\/index\.html|\/)$/, '') || '/'
  if (files.includes(key)) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      await cache.match(key) || fetch(event.request)))
  } else if (event.request.mode === 'navigate') {
    // Offline, open the app instead of the browser's error page.
    event.respondWith(fetch(event.request).catch(async () =>
      await (await caches.open(cacheName)).match('/') || Response.error()))
  }
})

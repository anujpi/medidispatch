/* The service worker: the app's own files, so it opens with no network and can say "call 108". Built into dist/sw.js
   by vite.config.ts, which fills in FILES and VERSION. Nothing else is stored: every /api request (personal data, and
   calls for help, which must never be queued and sent later) goes to the network as if this worker did not exist. */
const FILES = __FILES__
const CACHE = 'medidispatch-__VERSION__'

self.addEventListener('install', (event) => {
  // 'reload': past the browser's own cache, so the page and the files it names are from the same build
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })))))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k.startsWith('medidispatch-') && k !== CACHE).map((k) => caches.delete(k)))))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  const cached = (key) => caches.open(CACHE).then((c) => c.match(key, { ignoreVary: true }))
  if (request.mode === 'navigate') {
    // network first; with no network, the app shell (every address is the same page)
    event.respondWith(fetch(request).catch(() => cached('/')))
  } else if (FILES.includes(url.pathname)) {
    event.respondWith(cached(url.pathname).then((hit) => hit ?? fetch(request)))
  }
})

/**
 * Dubito! giocabile senza rete. La pagina si chiede sempre prima alla rete, così gli aggiornamenti
 * arrivano subito; i file con l'hash nel nome non cambiano mai e si leggono dalla memoria.
 */
const CACHE = 'dubito-2';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add('./')).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('dubito-') && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

const isOurs = (url) => url.origin === self.location.origin && url.href.startsWith(self.registration.scope)
  && !/\/(api|socket\.io|healthz?)(\/|$)/.test(url.pathname);

// La pagina manda l'elenco dei file che ha usato: basta una visita per giocare offline.
self.addEventListener('message', (event) => {
  const files = event.data?.keep;
  if (!Array.isArray(files)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const wanted = new Set(files.filter((f) => isOurs(new URL(f))));
    for (const req of await cache.keys()) if (req.url.includes('/assets/') && !wanted.has(req.url)) await cache.delete(req);
    for (const url of wanted) if (!(await cache.match(url))) await cache.add(url).catch(() => {});
  })());
});

async function fromNetwork(request, key = request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const saved = await cache.match(key);
    if (saved) return saved;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !isOurs(url) || url.pathname.endsWith('/sw.js')) return;
  if (request.mode === 'navigate') event.respondWith(fromNetwork(request, './'));
  else if (url.pathname.includes('/assets/')) event.respondWith(caches.match(request).then((saved) => saved || fromNetwork(request)));
  else event.respondWith(fromNetwork(request));
});

// v2: network-first for the HTML shell, so updates show up immediately instead of
// being stuck behind a stale cached copy. Only truly static assets (icons, manifest)
// are cache-first, since those rarely change and are safe to serve instantly.
// v3: MagicTerreta rename — new name clears the old cached icons/manifest on activate.
// v4: Terreta TCG rename.
// v5: fonts and set/mana symbols come from ./vendor/ (no Google Fonts, no CDN) and work offline.
// v6: on a slow or flaky connection the app no longer waits for the network: after 2.5 s it opens the
//     saved copy (and keeps downloading the new one for next time).
// v9: the app opens with the saved copy at once, whatever the connection; the new one is downloaded behind and,
//     if it's different, the page offers to update (fonts and symbols aren't downloaded again each time).
const CACHE = 'terreta-shell-v9', APP = './index.html';
const STATIC_ASSETS = ['./manifest.json', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './vendor/LICENSES.txt',
  './vendor/fonts.css',
  './vendor/fraunces-latin-ext.woff2',
  './vendor/fraunces-latin.woff2',
  './vendor/ibm-plex-mono-400-latin-ext.woff2',
  './vendor/ibm-plex-mono-400-latin.woff2',
  './vendor/ibm-plex-mono-500-latin-ext.woff2',
  './vendor/ibm-plex-mono-500-latin.woff2',
  './vendor/ibm-plex-mono-600-latin-ext.woff2',
  './vendor/ibm-plex-mono-600-latin.woff2',
  './vendor/keyrune.min.css',
  './vendor/keyrune.woff2',
  './vendor/mana.min.css',
  './vendor/mana.woff2',
  './vendor/public-sans-latin-ext.woff2',
  './vendor/public-sans-latin.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(STATIC_ASSETS.concat(new Request(APP, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // Scryfall API and card images: always network
  if (url.pathname.indexOf('/huellas/') >= 0) return; // scanner fingerprints: the app keeps its own copy
  if (url.pathname.indexOf('/finanzas/') >= 0) return; // market data: the app keeps its own copy

  const scope = new URL('./', location.href).pathname;
  if (e.request.method === 'GET' && (url.pathname === scope || url.pathname === scope + 'index.html')) {
    const old = caches.open(CACHE).then((c) => c.match(APP));
    const net = freshApp();
    e.waitUntil(Promise.all([old, net]).then(([a, b]) => tellIfNew(a, b, e.resultingClientId || e.clientId)).catch(() => {}));
    e.respondWith(old.then((c) => (c ? c.clone() : net.then((n) => (n ? n.clone() : fetch(e.request))))));
    return;
  }
  if (e.request.mode === 'navigate') { // the other pages (privacy): from the web, or the saved one
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request)));
    return;
  }
  if (url.pathname.indexOf('/vendor/') >= 0) { // these only change with CACHE
    e.respondWith(caches.match(e.request).then((c) => c || fetch(e.request)));
    return;
  }

  // Static assets: cache-first, refreshed in the background for next time.
  e.respondWith(
    caches.match(e.request).then((cached) => {
      const fetchPromise = fetch(e.request)
        .then((resp) => {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
          return resp;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});

// The app as it is on the web now, saved for the next time (only if it arrived whole). null if it can't be had.
async function freshApp() {
  try {
    const r = await fetch(APP, { cache: 'no-cache' });
    if (!r.ok || r.redirected && new URL(r.url).origin !== location.origin) return null;
    const html = await r.clone().text();
    if (html.indexOf('Terreta TCG') < 0 || !/<\/html>\s*$/.test(html)) return null;
    await (await caches.open(CACHE)).put(APP, r.clone());
    return r;
  } catch (err) { return null; }
}
async function tellIfNew(old, now, id) {
  if (!old || !now || (await old.clone().text()) === (await now.clone().text())) return;
  for (let i = 0; i < 20; i++) { // the page may still be opening
    const c = id ? await self.clients.get(id) : null;
    if (c) { c.postMessage({ type: 'version-nueva' }); return; }
    await new Promise((r) => setTimeout(r, 300));
  }
}

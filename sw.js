/* FitCo. Food and Weight Tracker service worker.
   - The version comes from version.js (bump it on every deploy). Because the browser byte-checks
     imported scripts, a new version.js installs a new worker automatically.
   - The app shell (index.html, config.js, version.js) is NETWORK-FIRST with a short timeout, so an
     installed app cannot get stuck on an old version through restarts; the cache is only the
     offline fallback.
   - Google APIs, sign-in and Open Food Facts are never cached. */
importScripts('./version.js');
const VERSION = self.APP_VERSION;
const SHELL = 'ct-shell-' + VERSION;
const RUNTIME = 'ct-runtime-' + VERSION;
const SHELL_FILES = [
  './', './index.html', './config.js', './version.js', './auth.js', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await Promise.all(SHELL_FILES.map(async (u) => {
      try { await cache.add(new Request(u, { cache: 'reload' })); } catch (e) { /* tolerate a missing icon */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'version') event.source && event.source.postMessage({ type: 'version', version: VERSION });
  if (event.data === 'skipWaiting') self.skipWaiting();
});

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await Promise.race([fetch(req, { cache: 'no-store' }), timeout(4000)]);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true }) || await cache.match('./index.html');
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(req);
  const net = fetch(req).then((res) => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || net;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never touch Google APIs, sign-in, Drive, or Open Food Facts.
  if (/googleapis\.com$|accounts\.google\.com$|openfoodfacts\.org$|googleusercontent\.com$|workers\.dev$/.test(url.hostname) &&
      !/fonts\.googleapis\.com$/.test(url.hostname)) return;

  if (url.origin === self.location.origin) {
    if (url.searchParams.has('probe')) return; // connectivity probe: network only
    if (req.mode === 'navigate' || /\/(index\.html|config\.js|version\.js|auth\.js|manifest\.webmanifest)?$/.test(url.pathname)) {
      event.respondWith(networkFirst(req));
      return;
    }
    if (/\.(png|svg|ico)$/.test(url.pathname)) { event.respondWith(cacheFirst(req, SHELL)); return; }
    event.respondWith(networkFirst(req));
    return;
  }

  // Fonts and the barcode library: cache so they work offline after first use.
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname) || /cdn\.jsdelivr\.net$/.test(url.hostname)) {
    event.respondWith(staleWhileRevalidate(req));
  }
});

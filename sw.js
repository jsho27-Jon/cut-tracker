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
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './logo.png', './cards.js', './ptr.js', './qa.js', './qa-tests.js', './flags.js', './extras.js'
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
    // Only this app's own old caches (ct-…). Both FitCo apps live on the same site; before 1.5.0 this
    // line also wiped the workout app's offline copy (and its own push settings cache).
    await Promise.all(keys.filter((k) => k.startsWith('ct-') && k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k)));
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

/* Reminders (live push). The push Worker sends an empty push at the set time; this worker asks it what
   the reminder is and shows it. The Worker's address is saved by the page in the "fitco-push-cfg" cache. */
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let msg = { title: 'The Fit Company', body: 'Time for your check-in.', url: './', tag: 'fitco' };
    try {
      const c = await caches.open('fitco-push-cfg'); const r = await c.match('push-cfg'); const cfg = r && await r.json();
      const sub = await self.registration.pushManager.getSubscription();
      if (cfg && cfg.url && sub) { const x = await fetch(cfg.url + '/next?endpoint=' + encodeURIComponent(sub.endpoint), { cache: 'no-store' }); if (x.ok) msg = Object.assign(msg, await x.json()); }
    } catch (e) { /* show the generic reminder */ }
    await self.registration.showNotification(msg.title, { body: msg.body, icon: 'icon-192.png', badge: 'icon-192.png', tag: msg.tag, renotify: true, data: { url: msg.url } });
  })());
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) if (w.url.startsWith(self.registration.scope)) { await w.focus(); try { await w.navigate(url); } catch (e) {} return; }
    await self.clients.openWindow(url);
  })());
});

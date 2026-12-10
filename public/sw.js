/*
 * Billfold service worker: after the first visit the app works offline.
 * Pages are network-first (so updates arrive), falling back to the cached
 * copy; built assets and fonts are cache-first. Only GET requests to this
 * origin are handled. Invoice data never passes through here; it lives in
 * IndexedDB.
 */
const VERSION = 'billfold-v4';
const PAGES = ['/', '/invoices', '/invoice-template', '/estimate-template', '/freelance-invoice'];

// Precache each page plus every script, stylesheet, font, and icon it links
// to, so nothing needs listing here (fonts come from the config). The PDF
// worker and its fonts are fetched once the page is idle (see prewarmPdf).
async function precache() {
  const cache = await caches.open(VERSION);
  const assets = new Set();
  await Promise.all(
    PAGES.map(async (page) => {
      const res = await fetch(page);
      if (!res.ok) return;
      const html = await res.clone().text();
      await cache.put(page, res);
      for (const m of html.matchAll(/(?:href|src)="(\/[^"]+\.(?:js|css|woff2|svg|ico|png|webmanifest))"/g)) assets.add(m[1]);
    })
  );
  await Promise.all([...assets].map((url) => cache.add(url).catch(() => undefined)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(url.pathname)) || (await caches.match('/')) || Response.error())
    );
    return;
  }

  if (/^\/(assets|fonts)\//.test(url.pathname) || /\.(svg|png|ico|webmanifest)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          })
      )
    );
  }
});

const CACHE_NAME = 'siliconpulse-v11';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './data/feeds.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

const NETWORK_FIRST_DATA_PATHS = [
  '/data/live-opportunities.json',
  '/data/feeds.json'
];

function isNetworkFirstData(url) {
  return (
    url.origin === self.location.origin &&
    NETWORK_FIRST_DATA_PATHS.some((suffix) => url.pathname.endsWith(suffix))
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // External GitHub API: strict network-first (do not overwrite SW cache with PAT responses)
  if (url.hostname === 'api.github.com') {
    event.respondWith(
      fetch(req).catch(() => caches.match(req))
    );
    return;
  }

  // Dynamic & curated data JSON: strict network-first, updating cache on 200 and ignoring query strings offline
  if (isNetworkFirstData(url)) {
    const cacheKey = url.origin + url.pathname;
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy));
          }
          return res;
        })
        .catch(() => caches.match(cacheKey))
    );
    return;
  }

  // Static app shell assets (styles.css, app.js, icons/*, index.html, manifest.json): stale-while-revalidate
  if (url.origin === self.location.origin) {
    const networkFetch = fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          return caches.open(CACHE_NAME).then((cache) => cache.put(req, copy).then(() => res));
        }
        return res;
      })
      .catch(() => null);

    event.waitUntil(networkFetch);
    event.respondWith(
      caches.match(req).then((cached) => cached || networkFetch.then((res) => res || Response.error()))
    );
  }
});

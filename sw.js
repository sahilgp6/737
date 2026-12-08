// 737 Technical Question Bank — offline service worker
// Network-first for the app page (so you always get the latest build when
// online), falling back to the cached copy whenever the network is
// unavailable. Everything the app needs (HTML/CSS/JS/data) lives in one
// file, so caching that one file is enough for full offline use.

const CACHE_VERSION = 'v36';
const CACHE_NAME = 'b737-qbank-' + CACHE_VERSION;

// Cache the page itself under both its real URL and the scope root, so a
// reload works whether it was opened as ".../index.html" or just ".../".
const APP_URL = self.registration.scope; // e.g. https://user.github.io/repo/
const PRECACHE_URLS = [
  APP_URL,
  APP_URL + 'index.html',
  APP_URL + 'manifest.json',
  APP_URL + 'icon-192.png',
  APP_URL + 'icon-512.png',
  APP_URL + 'apple-touch-icon.png',
  APP_URL + 'flight-deck/index.html',
  APP_URL + 'flight-deck/app.js',
  APP_URL + 'flight-deck/app.css',
  APP_URL + 'flight-deck/assets/fonts/atkinson-hyperlegible-next-latin-400-normal.woff2',
  APP_URL + 'flight-deck/assets/fonts/atkinson-hyperlegible-next-latin-500-normal.woff2',
  APP_URL + 'flight-deck/assets/fonts/atkinson-hyperlegible-next-latin-600-normal.woff2',
  APP_URL + 'flight-deck/assets/fonts/atkinson-hyperlegible-next-latin-700-normal.woff2',
  APP_URL + 'flight-deck/assets/fonts/atkinson-hyperlegible-next-latin-800-normal.woff2',
  APP_URL + 'flight-deck/assets/fonts/b612-latin-400-normal.woff2',
  APP_URL + 'flight-deck/assets/fonts/b612-latin-700-normal.woff2',
  APP_URL + 'flight-deck/assets/fonts/b612-mono-latin-400-normal.woff2',
  APP_URL + 'flight-deck/assets/fonts/b612-mono-latin-700-normal.woff2',
  APP_URL + 'flight-deck/assets/fonts/fonts.css',
  APP_URL + 'flight-deck/manifest.json',
  APP_URL + 'flight-deck/data/course.json',
  APP_URL + 'flight-deck/vendor/gsap.min.js',
  APP_URL + 'flight-deck/vendor/Draggable.min.js',
  APP_URL + 'flight-deck/vendor/Flip.min.js',
  APP_URL + 'flight-deck/vendor/DrawSVGPlugin.min.js',
  APP_URL + 'flight-deck/vendor/dexie.mjs',
  APP_URL + 'flight-deck/vendor/ts-fsrs.mjs',
  APP_URL + 'flight-deck/data/search.json',
  APP_URL + 'flight-deck/data/refs.json',
  APP_URL + 'flight-deck/data/lessons.json',
  APP_URL + 'flight-deck/data/panels.json',
  APP_URL + 'flight-deck/data/stories.json',
  APP_URL + 'flight-deck/data/qb.json',
  APP_URL + 'flight-deck/data/facts.json',
  APP_URL + 'flight-deck/data/panel_tasks.json',
  APP_URL + 'flight-deck/data/phase.json',
  APP_URL + 'flight-deck/panel3d.js',
  APP_URL + 'flight-deck/sound.js',
  APP_URL + 'flight-deck/systems.js',
  APP_URL + 'flight-deck/vendor/three/three.module.min.js',
  APP_URL + 'flight-deck/vendor/three/RoomEnvironment.js',
  APP_URL + 'flight-deck/assets/panels/panels.json',
  APP_URL + 'flight-deck/assets/panels/fire_max-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/probe_max-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/fire_max-fire1.png',
  APP_URL + 'flight-deck/assets/panels/fire_max-fireapu.png',
  APP_URL + 'flight-deck/assets/panels/fire_max-fire2.png',
  APP_URL + 'flight-deck/assets/panels/bleed_max-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/fuel_max-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/fuel_max-xfeed.png',
  APP_URL + 'flight-deck/assets/panels/press_max-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/press_max-mode.png',
  APP_URL + 'flight-deck/assets/panels/start_max-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/start_max-start1.png',
  APP_URL + 'flight-deck/assets/panels/start_max-start2.png',
  APP_URL + 'flight-deck/assets/panels/bleed-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/fire-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/fuel-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/fuel-xfeed.png',
  APP_URL + 'flight-deck/assets/panels/press-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/press-mode.png',
  APP_URL + 'flight-deck/assets/panels/start-bg.jpg',
  APP_URL + 'flight-deck/assets/panels/start-start1.png',
  APP_URL + 'flight-deck/assets/panels/start-start2.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        PRECACHE_URLS.map((url) =>
          fetch(url, { cache: 'no-cache' })
            .then((res) => (res.ok ? cache.put(url, res) : null))
            .catch(() => null)
        )
      )
    )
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

  // Only handle same-origin requests (this app has no external assets, but
  // stay safe if it's ever extended).
  if (new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        // Stash a fresh copy for next time we're offline.
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          // Navigating (e.g. reloading the page) while offline and this
          // exact URL was never cached: fall back to the cached app shell.
          if (req.mode === 'navigate') {
            return caches.match(APP_URL + 'index.html').then(
              (fallback) => fallback || caches.match(APP_URL)
            );
          }
          return undefined;
        })
      )
  );
});

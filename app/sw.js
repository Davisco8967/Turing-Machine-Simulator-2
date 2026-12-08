/* Offline support: every file of the app is cached at install time. Pages
   and files are served from the cache and refreshed in the background, so a
   new version is used from the next visit. */
var VERSION = 'tms2-v6';
var FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'vendor/qrcode.js',
  'js/lang-en.js',
  'js/i18n.js',
  'js/engine.js',
  'js/util.js',
  'js/examples.js',
  'js/exercises.js',
  'js/guide.js',
  'js/editor.js',
  'js/tape.js',
  'js/layout.js',
  'js/diagram.js',
  'js/table.js',
  'js/trace.js',
  'js/share.js',
  'js/app.js',
  'fonts/geist.woff2',
  'fonts/geist-mono.woff2',
  'fonts/martian-mono.woff2',
  'fonts/unbounded.woff2',
  'icons/favicon.svg',
  'icons/favicon-32.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(VERSION).then(function (cache) { return cache.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) { return; }
  var key = req.mode === 'navigate' ? './' : req;
  event.respondWith(caches.open(VERSION).then(function (cache) {
    return cache.match(key, { ignoreSearch: req.mode === 'navigate' }).then(function (hit) {
      var fresh = fetch(req).then(function (res) {
        if (res && res.ok) { cache.put(key, res.clone()); }
        return res;
      });
      if (hit) {
        event.waitUntil(fresh.catch(function () {}));
        return hit;
      }
      return fresh;
    });
  }));
});

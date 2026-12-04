/* sw.js — Toute l'application en cache au premier chargement, puis plus aucun appel réseau.
   VERSION est calculée par scripts/version.js (avant chaque commit et à chaque déploiement) : ne pas l'écrire à la main. */
var VERSION = 'frugal-ai-6155c23824';
var FICHIERS = ['./', 'index.html', 'style.css', 'theme.js', 'app.js', 'voix.js', 'voix-worker.js', 'classifier.js', 'search.js', 'knowledge.json', 'model.json', 'synonymes.json', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];

// Reconnaissance vocale hors ligne (voix/, environ 63 Mo) : jamais à l'installation. Gardée dans un cache à part
// au premier appui sur 🎤, puis servie sans réseau ; ce cache survit aux mises à jour de l'application.
var CACHE_VOIX = 'frugal-ai-voix-1';

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FICHIERS); }).then(function () {
    return self.skipWaiting();
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (cles) {
    return Promise.all(cles.filter(function (c) { return c !== VERSION && c !== CACHE_VOIX; }).map(function (c) { return caches.delete(c); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  // /api/etat et /api/ask (mode IA locale, requêtes POST), comme les autres sites : réseau seulement, jamais de cache.
  // La CSP (connect-src 'self', netlify.toml) autorise ces appels, car ils restent sur la même origine.
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.indexOf('/api/') !== -1) return;
  if (url.pathname.indexOf('/voix/') !== -1) {
    e.respondWith(caches.open(CACHE_VOIX).then(function (c) {
      return c.match(e.request).then(function (rep) {
        return rep || fetch(e.request).then(function (r) {
          if (r.ok) c.put(e.request, r.clone());
          return r;
        });
      });
    }));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (rep) {
    return rep || fetch(e.request).catch(function () {
      return e.request.mode === 'navigate' ? caches.match('index.html') : Response.error();
    });
  }));
});

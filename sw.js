/* sw.js — Toute l'application en cache au premier chargement, puis plus aucun appel réseau.
   VERSION est calculée par scripts/version.js (avant chaque commit et à chaque déploiement) : ne pas l'écrire à la main. */
var VERSION = 'frugal-ai-8c08cced3f';
var FICHIERS = ['./', 'index.html', 'style.css', 'app.js', 'classifier.js', 'search.js', 'knowledge.json', 'model.json', 'synonymes.json', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FICHIERS); }).then(function () {
    return self.skipWaiting();
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (cles) {
    return Promise.all(cles.filter(function (c) { return c !== VERSION; }).map(function (c) { return caches.delete(c); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  // /api/etat et /api/ask (mode IA locale, requêtes POST), comme les autres sites : réseau seulement, jamais de cache.
  // La CSP (connect-src 'self', netlify.toml) autorise ces appels, car ils restent sur la même origine.
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.indexOf('/api/') !== -1) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (rep) {
    return rep || fetch(e.request).catch(function () {
      return e.request.mode === 'navigate' ? caches.match('index.html') : Response.error();
    });
  }));
});

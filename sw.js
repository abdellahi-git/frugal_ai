/* sw.js — Toute l'application en cache au premier chargement, puis plus aucun appel réseau.
   Changer VERSION à chaque modification d'un fichier pour que les appareils reçoivent la mise à jour. */
var VERSION = 'frugal-ai-v1';
var FICHIERS = ['./', 'index.html', 'style.css', 'app.js', 'search.js', 'knowledge.json', 'manifest.json', 'icon.svg'];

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
  // /api (phase 4) et les autres sites passent par le réseau, jamais par le cache.
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.indexOf('/api/') !== -1) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (rep) {
    return rep || fetch(e.request).catch(function () {
      return e.request.mode === 'navigate' ? caches.match('index.html') : Response.error();
    });
  }));
});

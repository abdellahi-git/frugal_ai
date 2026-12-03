// server.js — Serveur Node sans dépendance. Lancer : node server.js  (puis http://localhost:8080)
// Phase 4 : ajoutera POST /api/ask. Aucun journal des questions, jamais.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const RACINE = __dirname;
const PORT = Number(process.env.PORT) || 8080;
const PUBLICS = new Set(['index.html', 'style.css', 'app.js', 'classifier.js', 'search.js', 'knowledge.json', 'model.json', 'synonymes.json',
  'sw.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png']);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png'
};

// Même politique de sécurité qu'en ligne : lue dans netlify.toml pour n'en tenir qu'une.
const CSP = (fs.readFileSync(path.join(RACINE, 'netlify.toml'), 'utf8')
  .match(/Content-Security-Policy = "([^"]+)"/) || [])[1];

const serveur = http.createServer((req, res) => {
  let nom;
  try {
    nom = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '') || 'index.html';
  } catch (e) {
    res.writeHead(400).end('Requête invalide');
    return;
  }
  // Liste blanche : seuls les fichiers de l'application sont servis (pas de .env, pas de .git).
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  if (!PUBLICS.has(nom)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Introuvable'); return; }
  fs.readFile(path.join(RACINE, nom), (err, contenu) => {
    if (err) { res.writeHead(500).end('Erreur de lecture'); return; }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(nom)],
      'Cache-Control': 'no-cache', // le service worker gère le hors-ligne
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...(CSP ? { 'Content-Security-Policy': CSP } : {})
    });
    res.end(req.method === 'HEAD' ? undefined : contenu);
  });
});

serveur.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Le port ${PORT} est déjà pris : essayez PORT=8081 node server.js` : e.message);
  process.exit(1);
});
serveur.listen(PORT, () => console.log(`Assistant Frugal AI : http://localhost:${PORT}`));

// server.js — Serveur Node sans dépendance. Lancer : node server.js  (puis http://localhost:8080)
// Modes facultatifs, essayés dans cet ordre par l'application :
//   1. en ligne : Gemini (clé GEMINI_API_KEY dans .env, jamais envoyée au navigateur) ;
//   2. IA générative locale : Ollama sur cette machine ;
//   3. sinon, le classifieur + BM25 du navigateur.
// POST /api/ask et GET /api/etat. Aucun journal des questions, jamais : ni dans la console, ni dans un fichier.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const RACINE = __dirname;

// .env lu au démarrage, sans dépendance. Les variables déjà définies gardent leur valeur.
// FICHIER_ENV=aucun : ne rien lire (tous les tests le font, pour ne jamais utiliser la vraie clé).
(function lireEnv() {
  const nom = process.env.FICHIER_ENV || '.env';
  if (nom === 'aucun') return;
  let texte;
  try { texte = fs.readFileSync(path.resolve(RACINE, nom), 'utf8'); } catch (e) { return; }
  for (const ligne of texte.split(/\r?\n/)) {
    const m = ligne.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || ligne.trim().startsWith('#') || m[1] in process.env) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
})();

const IA = require('./ia-commune.cjs');
const PORT = Number(process.env.PORT) || 8080;
const PUBLICS = new Set(['index.html', 'style.css', 'theme.js', 'app.js', 'voix.js', 'voix-worker.js', 'classifier.js', 'search.js', 'knowledge.json', 'model.json', 'synonymes.json',
  'sw.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png']);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png',
  '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream'
};
// Reconnaissance vocale hors ligne : fichiers de voix/ (scripts/telecharger-voix.mjs), servis seulement s'ils existent.
const VOIX = path.join(RACINE, 'voix');
function fichierVoix(nom) {
  if (!nom.startsWith('voix/')) return null;
  const chemin = path.resolve(RACINE, nom);
  return chemin.startsWith(VOIX + path.sep) && TYPES[path.extname(chemin)] && fs.existsSync(chemin) && fs.statSync(chemin).isFile() ? chemin : null;
}

// Même politique de sécurité qu'en ligne : lue dans netlify.toml pour n'en tenir qu'une.
const CSP = (fs.readFileSync(path.join(RACINE, 'netlify.toml'), 'utf8')
  .match(/Content-Security-Policy = "([^"]+)"/) || [])[1];
const ENTETES = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  ...(CSP ? { 'Content-Security-Policy': CSP } : {})
};

/* ---------- Gemini (en ligne) ---------- */

const GEMINI = IA.configGemini(process.env);
const VERIF_GEMINI = Number(process.env.GEMINI_VERIF) || 60000; // joignabilité revérifiée toutes les 60 s au plus
const limiteGemini = IA.limiteur(GEMINI.limite, 60000);
if (GEMINI.adresseRefusee) console.warn('GEMINI_URL doit être https://generativelanguage.googleapis.com (ou une adresse locale pour les tests) : mode en ligne désactivé.');
let etatGemini = { ok: false, verifie: 0, enCours: null };
async function geminiJoignable(delai) {
  if (Date.now() - etatGemini.verifie < VERIF_GEMINI) return etatGemini.ok;
  if (!etatGemini.enCours) {
    etatGemini.enCours = IA.testerGemini(GEMINI, delai).then(ok => { etatGemini = { ok, verifie: Date.now(), enCours: null }; return ok; });
  }
  return etatGemini.enCours;
}

/* ---------- Ollama (IA générative locale) ---------- */

// Ollama n'est joint que sur cette machine : toute autre adresse est refusée.
const OLLAMA = (() => {
  const defaut = 'http://127.0.0.1:11434';
  try {
    const u = new URL(process.env.OLLAMA_URL || defaut);
    if (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) return u.origin;
  } catch (e) { /* adresse invalide */ }
  console.warn(`OLLAMA_URL doit être une adresse locale (127.0.0.1) : ${defaut} est utilisée.`);
  return defaut;
})();
const MODELE = process.env.OLLAMA_MODEL || 'qwen2.5:1.5b';
const DELAI = Number(process.env.OLLAMA_DELAI) || 15000; // ms ; le 1er appel charge le modèle

async function ollama(chemin, corps, delai) {
  const rep = await fetch(OLLAMA + chemin, {
    method: corps ? 'POST' : 'GET',
    headers: corps ? { 'Content-Type': 'application/json' } : undefined,
    body: corps ? JSON.stringify(corps) : undefined,
    signal: AbortSignal.timeout(delai)
  });
  if (!rep.ok) throw new Error('Ollama : HTTP ' + rep.status);
  return rep.json();
}

// Ollama est-il lancé, avec le modèle ? Résultat gardé 5 s.
let etat = { ollama: false, modele: MODELE, verifie: 0 };
async function etatOllama() {
  if (Date.now() - etat.verifie < 5000) return etat;
  let ok = false;
  try {
    const { models = [] } = await ollama('/api/tags', null, 1500);
    ok = models.some(m => m.name === MODELE || m.model === MODELE || m.name === MODELE + ':latest');
  } catch (e) { /* Ollama arrêté ou absent */ }
  etat = { ollama: ok, modele: MODELE, verifie: Date.now() };
  return etat;
}

// { question, langue, passages: ["k02", …] } → { statut: 'ok', texte, id, source } | { statut: 'inconnu' }
async function demanderOllama(demande) {
  const p = IA.preparer(demande);
  if (!p) return { statut: 'inconnu' };
  const debut = Date.now();
  const r = await ollama('/api/chat', {
    model: MODELE, stream: false, keep_alive: '10m',
    options: { temperature: 0.2, num_predict: 200 },
    messages: [{ role: 'system', content: p.systeme }, { role: 'user', content: p.utilisateur }]
  }, DELAI);
  const duree = Date.now() - debut;
  return { ...IA.analyser(r.message && r.message.content, p.fiches), moteur: 'ollama', modele: MODELE, duree, memoire: await memoireOllama() };
}

// Mémoire occupée par le modèle chargé (GET /api/ps d'Ollama, champ size, en octets) ; null si inconnue.
async function memoireOllama() {
  try {
    const { models = [] } = await ollama('/api/ps', null, 1000);
    const m = models.find(x => x.name === MODELE || x.model === MODELE || x.name === MODELE + ':latest');
    return m && Number(m.size) > 0 ? Number(m.size) : null;
  } catch (e) { return null; }
}

/* ---------- API ---------- */

// Corps JSON de 8 Ko au plus, validé par IA.lireDemande.
function lireCorps(req) {
  return new Promise((ok, ko) => {
    let taille = 0; const morceaux = [];
    req.on('data', m => { taille += m.length; if (taille > 8192) { ko(new Error('trop grand')); req.destroy(); } else morceaux.push(m); });
    req.on('end', () => {
      try { ok(IA.lireDemande(JSON.parse(Buffer.concat(morceaux).toString('utf8')))); } catch (e) { ko(e); }
    });
    req.on('error', ko);
  });
}

function json(res, code, objet) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...ENTETES });
  res.end(JSON.stringify(objet));
}

async function api(req, res, nom) {
  if (nom === 'api/etat' && req.method === 'GET') {
    const [{ ollama: dispo, modele }, gemini] = await Promise.all([etatOllama(), geminiJoignable()]);
    return json(res, 200, { ollama: dispo, modele, gemini, modeleGemini: GEMINI.cle ? GEMINI.modele : null });
  }
  if (nom === 'api/ask' && req.method === 'POST') {
    let demande;
    try { demande = await lireCorps(req); } catch (e) { return json(res, 400, { statut: 'erreur', erreur: 'requête invalide' }); }
    if (demande.moteur === 'gemini') {
      if (!GEMINI.cle) return json(res, 503, { statut: 'erreur', erreur: 'mode en ligne indisponible' });
      if (!IA.preparer(demande)) return json(res, 200, { statut: 'inconnu' }); // intentions : rien ne part
      if (!limiteGemini()) return json(res, 429, { statut: 'erreur', erreur: 'trop de questions, réessayez dans une minute' });
    }
    try {
      return json(res, 200, demande.moteur === 'gemini' ? await IA.demanderGemini(GEMINI, demande) : await demanderOllama(demande));
    } catch (e) {
      // Ni la question, ni la réponse, ni le message de Google : seulement le type d'erreur.
      if (demande.moteur === 'gemini') { etatGemini.verifie = 0; console.warn(`Gemini : ${e.code ? 'HTTP ' + e.code : e.name}`); } else etat.verifie = 0;
      const { code, corps } = IA.erreurPublique(e);
      return json(res, code, corps);
    }
  }
  return json(res, 404, { statut: 'erreur', erreur: 'introuvable' });
}

/* ---------- Fichiers de l'application ---------- */

const serveur = http.createServer((req, res) => {
  let nom;
  try {
    nom = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '') || 'index.html';
  } catch (e) {
    res.writeHead(400).end('Requête invalide');
    return;
  }
  if (nom.startsWith('api/')) { api(req, res, nom).catch(() => json(res, 500, { statut: 'erreur' })); return; }
  // Liste blanche : seuls les fichiers de l'application sont servis (pas de .env, pas de .git, pas de ia-commune.cjs).
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  const voix = fichierVoix(nom);
  if (voix) {
    // Gros fichiers (jusqu'à 30 Mo) : envoyés en flux, avec leur taille pour la barre de progression.
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(voix)], 'Content-Length': fs.statSync(voix).size, 'Cache-Control': 'no-cache', ...ENTETES });
    if (req.method === 'HEAD') res.end(); else fs.createReadStream(voix).pipe(res);
    return;
  }
  if (!PUBLICS.has(nom)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Introuvable'); return; }
  fs.readFile(path.join(RACINE, nom), (err, contenu) => {
    if (err) { res.writeHead(500).end('Erreur de lecture'); return; }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(nom)],
      'Cache-Control': 'no-cache', // le service worker gère le hors-ligne
      ...ENTETES
    });
    res.end(req.method === 'HEAD' ? undefined : contenu);
  });
});

// Préchauffage : charge le modèle Ollama en mémoire dès le démarrage (messages vides = chargement seul).
async function prechauffer() {
  if (!(await etatOllama()).ollama) {
    console.log(`Ollama absent (ou modèle ${MODELE} non installé).`);
    return;
  }
  const debut = Date.now();
  try {
    await ollama('/api/chat', { model: MODELE, messages: [], keep_alive: '10m' }, 60000);
    console.log(`Ollama : ${MODELE} chargé en mémoire en ${((Date.now() - debut) / 1000).toFixed(1)} s.`);
  } catch (e) {
    console.log(`Ollama : préchauffage de ${MODELE} impossible (${e.name}).`);
  }
}

// Petit test de Gemini au démarrage (sans question). La clé n'est jamais affichée.
async function testerGeminiAuDemarrage() {
  if (!GEMINI.cle) { console.log('Gemini : pas de clé GEMINI_API_KEY (mode en ligne désactivé).'); return; }
  console.log(`Gemini : ${GEMINI.modele} ${(await geminiJoignable(10000)) ? 'joignable' : 'injoignable pour l’instant'}.`);
}

serveur.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Le port ${PORT} est déjà pris : essayez PORT=8081 node server.js` : e.message);
  process.exit(1);
});
serveur.listen(PORT, () => {
  console.log(`Assistant Frugal AI : http://localhost:${PORT}`);
  testerGeminiAuDemarrage().then(prechauffer);
});

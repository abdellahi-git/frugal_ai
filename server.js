// server.js — Serveur Node sans dépendance. Lancer : node server.js  (puis http://localhost:8080)
// Mode IA générative locale (facultatif) : POST /api/ask et GET /api/etat, avec Ollama sur cette machine.
// Aucun journal des questions, jamais : ni dans la console, ni dans un fichier.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const RACINE = __dirname;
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

/* ---------- Ollama ---------- */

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
const LANGUES = { fr: 'français', en: 'anglais', ar: 'arabe' };
const JE_NE_SAIS_PAS = 'JE_NE_SAIS_PAS';
// Le petit modèle oublie souvent le format : on le lui rappelle après la question…
const RAPPEL = l => `(Réponds en ${LANGUES[l]}, en 3 phrases maximum, puis [id]. Sinon : ${JE_NE_SAIS_PAS})`;
// … et ses refus libres (« Je ne sais pas. ») valent JE_NE_SAIS_PAS.
const REFUS = /je[\s_]+ne[\s_]+sais[\s_]+pas|i\s+(?:do\s*n[o']t|don’t)\s+know|لا\s+أعرف|لا\s+اعرف|لا\s+أدري/i;

// Les passages sont relus ici par leur id : le navigateur n'envoie aucun texte au modèle, sauf la question.
const FICHES = new Map(JSON.parse(fs.readFileSync(path.join(RACINE, 'knowledge.json'), 'utf8'))
  .filter(f => f.id && f.source && !f.intention).map(f => [f.id, f]));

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

function invite(langue) {
  return `Tu es l'assistant Frugal AI. Réponds en ${LANGUES[langue]}, en 3 phrases maximum, UNIQUEMENT à partir des passages fournis. ` +
    `Termine par [id] du passage utilisé. Si la réponse n'est pas dans les passages, réponds exactement : ${JE_NE_SAIS_PAS}.`;
}

// { question, langue, passages: ["k02", …] } → { statut: 'ok', texte, id, source } | { statut: 'inconnu' }
async function demander({ question, langue, passages }) {
  const fiches = passages.map(id => FICHES.get(id)).filter(Boolean);
  if (!fiches.length) return { statut: 'inconnu' };
  const contexte = fiches.map(f => `[${f.id}] ${f[langue] || f.fr}`).join('\n\n');
  const debut = Date.now();
  const r = await ollama('/api/chat', {
    model: MODELE, stream: false, keep_alive: '10m',
    options: { temperature: 0.2, num_predict: 200 },
    messages: [
      { role: 'system', content: invite(langue) },
      { role: 'user', content: `Passages :\n${contexte}\n\nQuestion : ${question}\n\n${RAPPEL(langue)}` }
    ]
  }, DELAI);
  const brut = String(r.message?.content || '').trim();
  if (!brut || brut.toUpperCase().includes(JE_NE_SAIS_PAS) || REFUS.test(brut)) return { statut: 'inconnu', duree: Date.now() - debut };
  // La fiche citée doit être l'un des passages fournis ; sinon la réponse n'est pas vérifiable.
  const citee = [...brut.matchAll(/\[\s*(k\d+)\s*\]/gi)].map(m => m[1].toLowerCase()).find(id => fiches.some(f => f.id === id));
  if (!citee) return { statut: 'inconnu', duree: Date.now() - debut };
  const texte = brut.replace(/\s*\[\s*[a-z_]*\d*\s*\]/gi, '').replace(/\s+([.!?؟])/g, '$1').trim();
  if (!texte) return { statut: 'inconnu', duree: Date.now() - debut };
  return { statut: 'ok', texte, id: citee, source: FICHES.get(citee).source, modele: MODELE, duree: Date.now() - debut };
}

// Corps JSON de 8 Ko au plus, validé : question de 1 à 300 caractères, langue fr/en/ar, 1 à 3 ids de fiches.
function lireCorps(req) {
  return new Promise((ok, ko) => {
    let taille = 0; const morceaux = [];
    req.on('data', m => { taille += m.length; if (taille > 8192) { ko(new Error('trop grand')); req.destroy(); } else morceaux.push(m); });
    req.on('end', () => {
      try {
        const c = JSON.parse(Buffer.concat(morceaux).toString('utf8'));
        const question = typeof c.question === 'string' ? c.question.trim() : '';
        const passages = Array.isArray(c.passages) ? c.passages.filter(p => typeof p === 'string').slice(0, 3) : [];
        if (!question || question.length > 300 || !LANGUES[c.langue] || !passages.length) throw new Error('invalide');
        ok({ question, langue: c.langue, passages });
      } catch (e) { ko(e); }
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
    const { ollama: dispo, modele } = await etatOllama();
    return json(res, 200, { ollama: dispo, modele });
  }
  if (nom === 'api/ask' && req.method === 'POST') {
    let corps;
    try { corps = await lireCorps(req); } catch (e) { return json(res, 400, { statut: 'erreur', erreur: 'requête invalide' }); }
    try {
      return json(res, 200, await demander(corps));
    } catch (e) {
      // Ni la question ni la réponse ne sont écrites : seulement le type d'erreur.
      etat.verifie = 0;
      const delai = e.name === 'TimeoutError' || e.name === 'AbortError';
      return json(res, delai ? 504 : 502, { statut: 'erreur', erreur: delai ? 'délai dépassé' : 'Ollama indisponible' });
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
  // Liste blanche : seuls les fichiers de l'application sont servis (pas de .env, pas de .git).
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

// Préchauffage : charge le modèle en mémoire dès le démarrage (messages vides = chargement seul).
async function prechauffer() {
  if (!(await etatOllama()).ollama) {
    console.log(`Ollama absent (ou modèle ${MODELE} non installé) : l'assistant répond avec le classifieur + BM25.`);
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

serveur.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Le port ${PORT} est déjà pris : essayez PORT=8081 node server.js` : e.message);
  process.exit(1);
});
serveur.listen(PORT, () => {
  console.log(`Assistant Frugal AI : http://localhost:${PORT}`);
  prechauffer();
});

// ia-commune.cjs — Rédaction des réponses par un modèle (Gemini en ligne, Ollama en local), partagée par
// server.js et les Netlify Functions (netlify/functions/). Jamais servi au navigateur.
// Mêmes règles pour tous les modèles : 3 fiches au plus, relues ici par leur id ; réponse dans la langue demandée,
// 3 phrases au plus, citer [id] ; sinon JE_NE_SAIS_PAS. Toute réponse non vérifiable vaut « inconnu ».
// Aucune question n'est écrite dans un journal. La clé Gemini ne part que dans l'en-tête x-goog-api-key, vers Google.
'use strict';

const FICHES = new Map(require('./knowledge.json')
  .filter(f => f.id && f.source && !f.intention).map(f => [f.id, f]));
const LANGUES = { fr: 'français', en: 'anglais', ar: 'arabe' };
const MOTEURS = ['ollama', 'gemini'];
const JE_NE_SAIS_PAS = 'JE_NE_SAIS_PAS';
// Les petits modèles oublient souvent le format : on le rappelle après la question…
const RAPPEL = l => `(Réponds en ${LANGUES[l]}, en 3 phrases maximum, puis [id]. Sinon : ${JE_NE_SAIS_PAS})`;
// … et leurs refus libres (« Je ne sais pas. ») valent JE_NE_SAIS_PAS.
const REFUS = /je[\s_]+ne[\s_]+sais[\s_]+pas|i\s+(?:do\s*n[o']t|don’t)\s+know|لا\s+أعرف|لا\s+اعرف|لا\s+أدري/i;

function invite(langue) {
  return `Tu es l'assistant Frugal AI. Réponds en ${LANGUES[langue]}, en 3 phrases maximum, UNIQUEMENT à partir des passages fournis. ` +
    `Termine par [id] du passage utilisé. Si la réponse n'est pas dans les passages, réponds exactement : ${JE_NE_SAIS_PAS}.`;
}

// Corps reçu du navigateur → { question, langue, passages, moteur }. Lève une erreur si invalide.
// question de 1 à 300 caractères, langue fr/en/ar, 1 à 3 ids, moteur ollama (par défaut) ou gemini.
function lireDemande(c) {
  const question = c && typeof c.question === 'string' ? c.question.trim() : '';
  const passages = Array.isArray(c && c.passages) ? c.passages.filter(p => typeof p === 'string').slice(0, 3) : [];
  const moteur = c && c.moteur !== undefined ? c.moteur : 'ollama';
  if (!question || question.length > 300 || !LANGUES[c.langue] || !passages.length || !MOTEURS.includes(moteur)) throw new Error('invalide');
  return { question, langue: c.langue, passages, moteur };
}

// Prompt commun : null si aucune fiche connue (intentions, ids inventés) → rien n'est envoyé au modèle.
function preparer({ question, langue, passages }) {
  const fiches = passages.map(id => FICHES.get(id)).filter(Boolean);
  if (!fiches.length) return null;
  const contexte = fiches.map(f => `[${f.id}] ${f[langue] || f.fr}`).join('\n\n');
  return { fiches, systeme: invite(langue), utilisateur: `Passages :\n${contexte}\n\nQuestion : ${question}\n\n${RAPPEL(langue)}` };
}

// Contrôles de la réponse brute du modèle.
function analyser(brut, fiches) {
  brut = String(brut || '').trim();
  if (!brut || brut.toUpperCase().includes(JE_NE_SAIS_PAS) || REFUS.test(brut)) return { statut: 'inconnu' };
  // La fiche citée doit être l'un des passages fournis ; sinon la réponse n'est pas vérifiable.
  const citee = [...brut.matchAll(/\[\s*(k\d+)\s*\]/gi)].map(m => m[1].toLowerCase()).find(id => fiches.some(f => f.id === id));
  if (!citee) return { statut: 'inconnu' };
  const texte = brut.replace(/\s*\[\s*[a-z_]*\d*\s*\]/gi, '').replace(/\s+([.!?؟])/g, '$1').trim();
  if (!texte) return { statut: 'inconnu' };
  return { statut: 'ok', texte, id: citee, source: FICHES.get(citee).source };
}

/* ---------- Gemini (en ligne) ---------- */

const GEMINI_MODELE = 'gemini-3.5-flash-lite'; // le « flash » le plus récent et le plus léger (liste du 4 décembre 2026)
const GOOGLE = 'https://generativelanguage.googleapis.com';

// La clé ne part que vers Google, ou vers un faux Gemini sur cette machine (tests). Toute autre adresse est refusée.
function adresseGemini(url) {
  if (!url) return GOOGLE;
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && u.hostname === 'generativelanguage.googleapis.com') return u.origin;
    if (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) return u.origin;
  } catch (e) { /* adresse invalide */ }
  return null;
}

// Réglages lus dans l'environnement (process.env, ou les variables d'environnement de Netlify).
function configGemini(env) {
  const modele = /^[a-z0-9][a-z0-9.\-]*$/.test(env.GEMINI_MODEL || '') ? env.GEMINI_MODEL : GEMINI_MODELE;
  const base = adresseGemini(env.GEMINI_URL);
  return {
    cle: base ? (env.GEMINI_API_KEY || '').trim() : '', // adresse refusée : pas de clé, donc pas d'appel
    adresseRefusee: !base,
    modele,
    base: base || GOOGLE,
    delai: Number(env.GEMINI_DELAI) || 10000,
    limite: Number(env.GEMINI_LIMITE) || 20
  };
}

// Appel HTTP. En cas d'erreur, seul le code HTTP est gardé : jamais le message brut de Google.
async function appelerGemini(cfg, chemin, corps, delai) {
  const rep = await fetch(cfg.base + chemin, {
    method: corps ? 'POST' : 'GET',
    headers: { 'x-goog-api-key': cfg.cle, ...(corps ? { 'Content-Type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
    signal: AbortSignal.timeout(delai)
  });
  if (!rep.ok) { await rep.body?.cancel(); throw Object.assign(new Error('Gemini : HTTP ' + rep.status), { code: rep.status }); }
  return rep.json();
}

// { question, langue, passages } → { statut: 'ok', texte, id, source, moteur, modele, duree } | { statut: 'inconnu' }
async function demanderGemini(cfg, demande) {
  const p = preparer(demande);
  if (!p) return { statut: 'inconnu' };
  const debut = Date.now();
  const r = await appelerGemini(cfg, `/v1beta/models/${cfg.modele}:generateContent`, {
    systemInstruction: { parts: [{ text: p.systeme }] },
    contents: [{ role: 'user', parts: [{ text: p.utilisateur }] }],
    // 400 jetons : les modèles Gemini récents comptent leur réflexion dans cette limite ; la réponse reste à 3 phrases.
    generationConfig: { temperature: 0.2, maxOutputTokens: 400 }
  }, cfg.delai);
  const brut = ((r.candidates && r.candidates[0] && r.candidates[0].content && r.candidates[0].content.parts) || [])
    .filter(x => !x.thought).map(x => x.text || '').join('');
  const res = analyser(brut, p.fiches);
  return { ...res, moteur: 'gemini', modele: cfg.modele, duree: Date.now() - debut };
}

// Gemini est-il joignable avec cette clé ? (petite requête de lecture, sans question)
// La toute première connexion à Google peut prendre plusieurs secondes (DNS + TLS) : 10 s au démarrage, 5 s ensuite.
async function testerGemini(cfg, delai = 5000) {
  if (!cfg.cle) return false;
  try { await appelerGemini(cfg, `/v1beta/models/${cfg.modele}`, null, delai); return true; } catch (e) { return false; }
}

// Limite simple : `max` appels par fenêtre glissante de `fenetre` ms.
function limiteur(max, fenetre = 60000) {
  let instants = [];
  return () => {
    const t = Date.now();
    instants = instants.filter(x => t - x < fenetre);
    if (instants.length >= max) return false;
    instants.push(t);
    return true;
  };
}

// Erreur → réponse pour le navigateur : un code et un mot, jamais le détail.
function erreurPublique(e) {
  const delai = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
  return delai ? { code: 504, corps: { statut: 'erreur', erreur: 'délai dépassé' } } : { code: 502, corps: { statut: 'erreur', erreur: 'modèle indisponible' } };
}

module.exports = {
  FICHES, LANGUES, JE_NE_SAIS_PAS, RAPPEL, REFUS, invite, lireDemande, preparer, analyser,
  GEMINI_MODELE, adresseGemini, configGemini, demanderGemini, testerGemini, limiteur, erreurPublique
};

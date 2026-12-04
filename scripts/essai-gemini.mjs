// Test UNIQUE avec la vraie clé (lue par server.js dans .env, jamais affichée) : 3 questions, FR, EN, AR.
// Lancer : node scripts/essai-gemini.mjs   (3 requêtes de votre quota) ; ou : node scripts/essai-gemini.mjs en "What is frugal AI?" (1 requête)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const RACINE = path.resolve(import.meta.dirname, '..');
const lire = f => JSON.parse(fs.readFileSync(path.join(RACINE, f), 'utf8'));
const IA = require('../search.js');
IA.charger(lire('knowledge.json'), lire('synonymes.json'), lire('model.json'));

const PORT = 8792;
const QUESTIONS = process.argv[2] ? [[process.argv[2], process.argv[3]]] : [['fr', 'Est-ce que l’assistant marche sans Internet ?'], ['en', 'Are my questions stored somewhere?'], ['ar', 'ما هو الذكاء الاصطناعي المقتصد؟']];
const serveur = spawn(process.execPath, ['server.js'], { cwd: RACINE, env: { ...process.env, PORT, OLLAMA_URL: 'http://127.0.0.1:9' } });
let sortie = '';
serveur.stdout.on('data', d => { sortie += d; });
serveur.stderr.on('data', d => { sortie += d; });
try {
  for (let i = 0; i < 100 && !/Gemini : /.test(sortie); i++) await new Promise(r => setTimeout(r, 200));
  console.log('Serveur :', (sortie.match(/Gemini : .*/) || ['?'])[0]);
  const t0 = Date.now();
  const etat = await (await fetch(`http://localhost:${PORT}/api/etat`)).json();
  console.log(`/api/etat (${Date.now() - t0} ms) :`, JSON.stringify(etat));
  for (const [langue, question] of QUESTIONS) {
    const local = IA.repondre(question, langue);
    const passages = IA.passages(question, local);
    const debut = Date.now();
    const rep = await fetch(`http://localhost:${PORT}/api/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, langue, passages, moteur: 'gemini' }) });
    const r = await rep.json();
    console.log(`\n[${langue}] ${question}\n  fiches envoyées : ${passages.join(', ')} · réponse locale : ${local.id || local.mode}`);
    console.log(`  HTTP ${rep.status} · ${r.statut}${r.id ? ' · fiche citée ' + r.id : ''} · Gemini ${r.duree ?? '—'} ms · aller-retour ${Date.now() - debut} ms`);
    if (r.texte) console.log('  « ' + r.texte + ' »\n  Source : ' + r.source);
  }
} finally {
  serveur.kill();
}

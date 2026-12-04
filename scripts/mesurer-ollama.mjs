// Compare les deux modes sur 10 questions de tests/eval.json (FR/EN/AR) avec le VRAI Ollama de cette machine :
// classifieur + BM25 (dans Node) contre IA générative locale (server.js → Ollama).
// Lancer : node scripts/mesurer-ollama.mjs        (Ollama lancé, modèle installé : ollama pull qwen2.5:1.5b)
// Option : --froid  décharge d'abord le modèle pour mesurer aussi une 1re réponse sans préchauffage.
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const RACINE = path.resolve(import.meta.dirname, '..');
const IA = require('../search.js');
IA.charger(require('../knowledge.json'), require('../synonymes.json'), require('../model.json'));
const EVAL = require('../tests/eval.json');
const MODELE = process.env.OLLAMA_MODEL || 'qwen2.5:1.5b', PORT = 8097;

// 4 FR, 3 EN, 3 AR : les premières questions de chaque langue sur 10 fiches différentes.
const QUESTIONS = [];
for (const [l, n] of [['fr', 4], ['en', 3], ['ar', 3]]) {
  const vues = new Set(QUESTIONS.map(q => q.id));
  for (const q of EVAL.questions.filter(x => x.langue === l)) {
    if (QUESTIONS.filter(x => x.langue === l).length >= n) break;
    if (!vues.has(q.id)) { QUESTIONS.push(q); vues.add(q.id); }
  }
}

const ollama = (chemin, corps) => fetch('http://127.0.0.1:11434' + chemin, corps ? { method: 'POST', body: JSON.stringify(corps) } : {}).then(r => r.json());
function memoireOllama() {
  try {
    const ps = execFileSync('ollama', ['ps'], { encoding: 'utf8' }).split('\n').find(l => l.startsWith(MODELE));
    return ps ? ps.trim().split(/\s{2,}/)[2] : '—';
  } catch (e) { return '—'; }
}

if (process.argv.includes('--froid')) await ollama('/api/generate', { model: MODELE, keep_alive: 0 });

const serveur = spawn(process.execPath, ['server.js'], { cwd: RACINE, env: { ...process.env, FICHIER_ENV: 'aucun', GEMINI_API_KEY: 'aucune', GEMINI_URL: 'http://127.0.0.1:9', PORT } });
let journal = '';
serveur.stdout.on('data', d => { journal += d; });
const attendre = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 600 && !/Ollama[ :]/.test(journal); i++) await attendre(100); // préchauffage terminé
console.log(journal.trim().split('\n').map(l => '> ' + l).join('\n'));

const lignes = [], tempsLocal = [], tempsIA = [];
let bonnesLocal = 0, bonnesIA = 0, repondues = 0;
for (const q of QUESTIONS) {
  let t = performance.now();
  const r = IA.repondre(q.q, q.langue);
  const tl = performance.now() - t;
  tempsLocal.push(tl);
  if (r.id === q.id) bonnesLocal++;
  const ids = IA.passages(q.q, r);
  let g = { statut: 'sans passage' }, ti = 0;
  if (ids.length) {
    t = performance.now();
    try {
      const rep = await fetch(`http://localhost:${PORT}/api/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q.q, langue: r.langue, passages: ids }) });
      g = await rep.json();
    } catch (e) { g = { statut: 'erreur' }; }
    ti = performance.now() - t;
    tempsIA.push(ti);
  }
  if (g.statut === 'ok') { repondues++; if (g.id === q.id) bonnesIA++; }
  const court = s => String(s).replace(/\s+/g, ' ').replace(/\|/g, '/').slice(0, 140);
  lignes.push(`| ${q.langue} | ${court(q.q)} | ${q.id} | ${r.id || r.mode} · ${court(r.texte)} | ${tl.toFixed(2)} ms | ` +
    (g.statut === 'ok' ? `${g.id} · ${court(g.texte)}` : `*${g.statut}* → réponse locale`) + ` | ${ti ? Math.round(ti) + ' ms' : '—'} |`);
  process.stdout.write('.');
}
const memoire = memoireOllama();

let froid = null;
if (process.argv.includes('--froid')) {
  await ollama('/api/generate', { model: MODELE, keep_alive: 0 });
  await attendre(1000);
  const q = QUESTIONS[0], r = IA.repondre(q.q, q.langue), t = performance.now();
  const g = await (await fetch(`http://localhost:${PORT}/api/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: q.q, langue: r.langue, passages: IA.passages(q.q, r) }) })).json();
  froid = `${Math.round(performance.now() - t)} ms (${g.statut})`;
}
serveur.kill();

const moy = a => a.reduce((s, x) => s + x, 0) / Math.max(a.length, 1);
const med = a => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)] || 0; };
console.log('\n\n| Langue | Question | Fiche attendue | Classifieur + BM25 | Temps | IA locale (Ollama) | Temps |');
console.log('| --- | --- | --- | --- | --- | --- | --- |');
console.log(lignes.join('\n'));
console.log(`\nClassifieur + BM25 : bonne fiche ${bonnesLocal}/${QUESTIONS.length}, moyenne ${moy(tempsLocal).toFixed(2)} ms, 1re réponse ${tempsLocal[0].toFixed(2)} ms`);
console.log(`IA locale : réponse rédigée ${repondues}/${tempsIA.length} (bonne fiche citée ${bonnesIA}), moyenne ${Math.round(moy(tempsIA))} ms, ` +
  `médiane ${Math.round(med(tempsIA))} ms, max ${Math.round(Math.max(...tempsIA))} ms, 1re réponse (après préchauffage) ${Math.round(tempsIA[0])} ms`);
if (froid) console.log(`IA locale, 1re réponse sans préchauffage (modèle déchargé) : ${froid}`);
console.log(`Mémoire du modèle (ollama ps) : ${memoire}`);

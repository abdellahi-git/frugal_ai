// Évaluation de la compréhension sur tests/eval.json.
// Lancer : node tests/eval.mjs            tableau des scores
//          node tests/eval.mjs --details  liste aussi les questions ratées
// Top-1 : repondre() donne la bonne fiche (au-dessus du seuil). Top-3 : la bonne fiche est
// parmi les 3 premières de chercher(), seuil ignoré. Hors sujet : repondre() doit dire « incertain ».
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const RACINE = path.resolve(import.meta.dirname, '..');
const lire = f => JSON.parse(fs.readFileSync(path.join(RACINE, f), 'utf8'));
const IA = require('../search.js');
IA.charger(lire('knowledge.json'), fs.existsSync(path.join(RACINE, 'synonymes.json')) ? lire('synonymes.json') : undefined);
const { questions, hors_sujet: horsSujet } = lire('tests/eval.json');
const details = process.argv.includes('--details');

// Un premier passage à blanc, pour mesurer le temps sans la compilation à la volée de V8.
questions.forEach(c => IA.repondre(c.q, c.langue));

const stats = {}, rates = [], temps = [];
for (const c of questions) {
  const s = stats[c.langue] ||= { n: 0, top1: 0, top3: 0 };
  const debut = performance.now();
  const r = IA.repondre(c.q, c.langue);
  temps.push(performance.now() - debut);
  const top3 = IA.chercher(c.q, c.langue, 3).map(x => x.fiche.id);
  s.n++;
  if (r.mode !== 'incertain' && r.id === c.id) s.top1++;
  else rates.push(`  ${c.langue}  « ${c.q} » attendu ${c.id}, obtenu ${r.mode === 'incertain' ? 'incertain' : r.id} (score ${r.score}) · top-3 : ${top3.join(', ') || '—'}`);
  if (top3.includes(c.id)) s.top3++;
}
const horsOk = horsSujet.filter(c => {
  const r = IA.repondre(c.q, c.langue);
  if (r.mode !== 'incertain') rates.push(`  ${c.langue}  hors sujet « ${c.q} » → ${r.id} (score ${r.score})`);
  return r.mode === 'incertain';
}).length;

// Interface dans une autre langue que la question : il faut la bonne fiche, dans la langue de la question.
const fiches = Object.fromEntries(lire('knowledge.json').map(f => [f.id, f]));
const AUTRE = { fr: 'ar', en: 'fr', ar: 'en' };
const croisees = questions.filter(c => {
  const r = IA.repondre(c.q, AUTRE[c.langue]);
  return r.mode !== 'incertain' && r.id === c.id && r.texte === fiches[c.id][c.langue];
}).length;

const pc = (a, b) => `${Math.round(100 * a / b)} %`.padStart(6);
const total = Object.values(stats).reduce((t, s) => ({ n: t.n + s.n, top1: t.top1 + s.top1, top3: t.top3 + s.top3 }), { n: 0, top1: 0, top3: 0 });
console.log('| Langue | Top-1 | Top-3 |\n| --- | --- | --- |');
for (const [l, s] of Object.entries(stats)) console.log(`| ${l} (${s.n}) | ${pc(s.top1, s.n)} | ${pc(s.top3, s.n)} |`);
console.log(`| Total (${total.n}) | ${pc(total.top1, total.n)} | ${pc(total.top3, total.n)} |`);
console.log(`\nInterface dans une autre langue → bonne fiche, dans la langue de la question : ${pc(croisees, questions.length).trim()}`);
console.log(`Hors sujet → « incertain » : ${horsOk}/${horsSujet.length}`);
temps.sort((a, b) => a - b);
console.log(`Temps de repondre() : médiane ${temps[temps.length >> 1].toFixed(2)} ms, max ${temps[temps.length - 1].toFixed(2)} ms`);
if (details && rates.length) console.log('\nRatés :\n' + rates.join('\n'));

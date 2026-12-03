// Évaluation de la compréhension sur tests/eval.json.
// Lancer : node tests/eval.mjs            tableau des scores
//          node tests/eval.mjs --details  liste aussi les questions ratées
// Top-1 : repondre() donne la bonne fiche. Top-3 : la bonne fiche est dans la réponse ou les
// 3 premières classes du classifieur. Conversation : la bonne intention (salutation, merci…).
// Hors sujet : repondre() ne doit donner aucune fiche (« incertain » ou réponse « hors sujet »).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const RACINE = path.resolve(import.meta.dirname, '..');
const lire = f => JSON.parse(fs.readFileSync(path.join(RACINE, f), 'utf8'));
const IA = require('../search.js');
const C = require('../classifier.js');
IA.charger(lire('knowledge.json'), lire('synonymes.json'), lire('model.json'));
const { questions, conversation, hors_sujet: horsSujet, inconnu = [] } = lire('tests/eval.json');
// vie_privee dit la même chose que la fiche k07, avec sa source : l'une vaut l'autre.
const EQUIV = { k07: ['k07', 'vie_privee'], vie_privee: ['vie_privee', 'k07'] };
const bon = (r, id) => (EQUIV[id] || [id]).includes(r.id) && r.mode !== 'incertain';
const details = process.argv.includes('--details');

// Un premier passage à blanc, pour mesurer le temps sans la compilation à la volée de V8.
questions.forEach(c => IA.repondre(c.q, c.langue));

const stats = {}, rates = [], temps = [];
for (const c of questions) {
  const s = stats[c.langue] ||= { n: 0, top1: 0, top3: 0 };
  const debut = performance.now();
  const r = IA.repondre(c.q, c.langue);
  temps.push(performance.now() - debut);
  const top3 = C.predire(c.q, 3).map(x => x.classe);
  if (r.id) top3.unshift(r.id);
  s.n++;
  if ((r.mode === 'hors-ligne' && r.id === c.id) || (EQUIV[c.id] && bon(r, c.id))) s.top1++;
  else rates.push([r.mode === 'incertain' ? 0 : 1, r.score, `  ${c.langue}  « ${c.q} » attendu ${c.id}, obtenu ${r.mode === 'incertain' ? 'incertain' : r.id} (score ${r.score}) · classifieur : ${top3.join(', ')}`]);
  if (top3.includes(c.id)) s.top3++;
}
const horsOk = horsSujet.filter(c => {
  const r = IA.repondre(c.q, c.langue);
  const ok = r.mode === 'incertain' || r.mode === 'hors-sujet';
  if (!ok) rates.push([1, r.score, `  ${c.langue}  hors sujet « ${c.q} » → ${r.id} (score ${r.score})`]);
  return ok;
}).length;
const ATTENDU = { identite: 'k01' };
const convOk = conversation.filter(c => {
  const r = IA.repondre(c.q, c.langue);
  const ok = [c.intention, ...(c.aussi || [])].some(i => bon(r, ATTENDU[i] || i));
  if (!ok) rates.push([r.mode === 'incertain' ? 0 : 1, r.score, `  ${c.langue}  conversation « ${c.q} » attendu ${c.intention}, obtenu ${r.id || r.mode} (score ${r.score})`]);
  return ok;
}).length;

// Phrases sans rapport : aucune fiche, et jamais une salutation.
const inconnuOk = inconnu.filter(c => {
  const r = IA.repondre(c.q, c.langue);
  const ok = r.mode === 'incertain' || r.mode === 'hors-sujet';
  if (!ok) rates.push([1, r.score, `  ${c.langue}  inconnu « ${c.q} » → ${r.id} (score ${r.score})`]);
  return ok;
}).length;
// Règle absolue : une insulte ne reçoit jamais une salutation (ni « comment vas-tu », ni une fiche « qui suis-je »).
const insultes = conversation.filter(c => c.intention === 'insulte');
const insulteSalut = insultes.filter(c => ['salutation', 'comment_vas_tu'].includes(IA.repondre(c.q, c.langue).id));
const insulteFiche = insultes.filter(c => IA.repondre(c.q, c.langue).mode === 'hors-ligne');

// Interface dans une autre langue que la question : il faut la bonne fiche, dans la langue de la question.
const fiches = Object.fromEntries(lire('knowledge.json').map(f => [f.id, f]));
const silences = questions.filter(c => IA.repondre(c.q, c.langue).mode === 'incertain').length;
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
console.log(`Conversation (salutations, merci, au revoir, aide) : ${convOk}/${conversation.length}`);
console.log(`Hors sujet → aucune fiche : ${horsOk}/${horsSujet.length}`);
console.log(`Phrases sans rapport (inconnu) → « pas sûr » ou hors sujet : ${inconnuOk}/${inconnu.length}`);
console.log(`Insultes : ${insultes.length - insulteSalut.length - insulteFiche.length}/${insultes.length} sans salutation ni fiche ; salutation : ${insulteSalut.length}` +
  (insulteSalut.length ? ' (' + insulteSalut.map(c => c.q).join(', ') + ')' : '') + ` ; fiche : ${insulteFiche.length}`);
console.log(`Questions sans réponse (« pas sûr ») : ${silences}/${questions.length} ; mauvaise fiche donnée avec assurance : ${questions.length - total.top1 - silences}`);
temps.sort((a, b) => a - b);
console.log(`Temps de repondre() : médiane ${temps[temps.length >> 1].toFixed(2)} ms, max ${temps[temps.length - 1].toFixed(2)} ms`);
// Pires erreurs : une mauvaise fiche donnée avec assurance d'abord, puis les « pas sûr ».
rates.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
if (rates.length) console.log(`\n${details ? 'Ratés' : '10 pires erreurs'} :\n` + rates.slice(0, details ? rates.length : 10).map(x => x[2]).join('\n'));

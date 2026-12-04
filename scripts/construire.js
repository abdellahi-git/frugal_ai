// scripts/construire.js — Prépare dist/ pour le déploiement : met VERSION à jour, puis copie
// seulement les fichiers servis (liste FICHIERS de sw.js, plus sw.js). Rien d'autre n'est publié.
// Usage : node scripts/construire.js   (Netlify le lance tout seul, voir netlify.toml)
'use strict';
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const RACINE = path.resolve(__dirname, '..');
const DIST = path.join(RACINE, 'dist');

execFileSync(process.execPath, [path.join(__dirname, 'version.js')], { stdio: 'inherit' });

const sw = fs.readFileSync(path.join(RACINE, 'sw.js'), 'utf8');
const fichiers = sw.match(/var FICHIERS = \[([^\]]*)\]/)[1].split(',')
  .map(s => s.trim().replace(/^'|'$/g, ''))
  .filter(f => f !== './')
  .concat('sw.js');

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST);
let total = 0;
for (const f of fichiers) {
  fs.copyFileSync(path.join(RACINE, f), path.join(DIST, f));
  total += fs.statSync(path.join(DIST, f)).size;
}
console.log(`dist/ : ${fichiers.length} fichiers, ${(total / 1024).toFixed(1)} Ko`);

// Reconnaissance vocale hors ligne : voix/ (téléchargé par scripts/telecharger-voix.mjs), copié s'il existe.
// Jamais mis en cache à l'installation : le navigateur ne le télécharge qu'au premier appui sur 🎤.
const VOIX = path.join(RACINE, 'voix');
if (fs.existsSync(VOIX)) {
  fs.cpSync(VOIX, path.join(DIST, 'voix'), { recursive: true });
  let taille = 0;
  const compter = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const p = path.join(d, e.name); if (e.isDirectory()) compter(p); else taille += fs.statSync(p).size; });
  compter(VOIX);
  console.log(`dist/voix/ : ${(taille / 1048576).toFixed(1)} Mo, téléchargés seulement au premier appui sur 🎤`);
} else {
  console.log('voix/ absent : 🎤 marchera en ligne seulement (lancer node scripts/telecharger-voix.mjs)');
}

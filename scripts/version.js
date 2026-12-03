// scripts/version.js — Calcule VERSION dans sw.js à partir du contenu des fichiers servis.
// Usage : node scripts/version.js            met sw.js à jour si un fichier a changé
//         node scripts/version.js --verifier  code de sortie 1 si VERSION n'est pas à jour
// Lancé automatiquement avant chaque commit (.githooks/pre-commit) et à chaque déploiement Netlify.
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const RACINE = path.resolve(__dirname, '..');
const SW = path.join(RACINE, 'sw.js');
const sw = fs.readFileSync(SW, 'utf8');

// La liste des fichiers vient de sw.js lui-même : une seule liste à tenir à jour.
const liste = sw.match(/var FICHIERS = \[([^\]]*)\]/);
if (!liste) { console.error('FICHIERS introuvable dans sw.js'); process.exit(2); }
const fichiers = liste[1].split(',').map(s => s.trim().replace(/^'|'$/g, ''))
  .map(f => (f === './' ? 'index.html' : f))
  .filter((f, i, tous) => tous.indexOf(f) === i);

const empreinte = crypto.createHash('sha256');
// sw.js compte aussi (sans sa ligne VERSION) : changer sa logique publie une nouvelle version.
empreinte.update(sw.replace(/var VERSION = '[^']*';/, '').replace(/\r\n/g, '\n'));
for (const f of fichiers) {
  const chemin = path.join(RACINE, f);
  if (!fs.existsSync(chemin)) { console.error(`Fichier listé dans sw.js mais absent : ${f}`); process.exit(2); }
  const contenu = fs.readFileSync(chemin);
  // Fins de ligne ramenées à \n : même empreinte sous Windows et sur le serveur Linux.
  empreinte.update(f + '\0');
  empreinte.update(/\.(png|ico|jpg|webp)$/.test(f) ? contenu : Buffer.from(contenu.toString('utf8').replace(/\r\n/g, '\n')));
}
const version = 'frugal-ai-' + empreinte.digest('hex').slice(0, 10);
const actuelle = (sw.match(/var VERSION = '([^']*)';/) || [])[1];

if (actuelle === version) {
  console.log(`VERSION à jour : ${version}`);
} else if (process.argv.includes('--verifier')) {
  console.error(`VERSION périmée : ${actuelle} au lieu de ${version}. Lancez : node scripts/version.js`);
  process.exit(1);
} else {
  fs.writeFileSync(SW, sw.replace(/var VERSION = '[^']*';/, `var VERSION = '${version}';`));
  console.log(`VERSION : ${actuelle} → ${version}`);
}

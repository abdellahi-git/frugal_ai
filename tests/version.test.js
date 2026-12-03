// Tests de scripts/version.js sur une copie temporaire du projet. Lancer : node --test
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const RACINE = path.resolve(__dirname, '..');

function copie() {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'frugal-version-'));
  fs.mkdirSync(path.join(dossier, 'scripts'));
  fs.copyFileSync(path.join(RACINE, 'scripts', 'version.js'), path.join(dossier, 'scripts', 'version.js'));
  const sw = fs.readFileSync(path.join(RACINE, 'sw.js'), 'utf8');
  fs.writeFileSync(path.join(dossier, 'sw.js'), sw);
  const liste = sw.match(/var FICHIERS = \[([^\]]*)\]/)[1].split(',').map(s => s.trim().replace(/'/g, ''));
  for (const f of liste) if (f !== './') fs.copyFileSync(path.join(RACINE, f), path.join(dossier, f));
  return dossier;
}
const lancer = (dossier, ...args) => spawnSync(process.execPath, [path.join(dossier, 'scripts', 'version.js'), ...args], { encoding: 'utf8' });
const version = dossier => fs.readFileSync(path.join(dossier, 'sw.js'), 'utf8').match(/var VERSION = '([^']*)'/)[1];

test('VERSION suit le contenu des fichiers servis', () => {
  const d = copie();
  try {
    lancer(d);
    const v1 = version(d);
    assert.match(v1, /^frugal-ai-[0-9a-f]{10}$/);
    assert.strictEqual(lancer(d, '--verifier').status, 0, 'à jour juste après calcul');
    lancer(d);
    assert.strictEqual(version(d), v1, 'relancer sans changement ne change rien');

    fs.appendFileSync(path.join(d, 'knowledge.json'), ' ');
    assert.strictEqual(lancer(d, '--verifier').status, 1, '--verifier signale une version périmée');
    lancer(d);
    assert.notStrictEqual(version(d), v1, 'un fichier modifié donne une nouvelle version');

    const v2 = version(d);
    const css = path.join(d, 'style.css');
    fs.writeFileSync(css, fs.readFileSync(css, 'utf8').replace(/\r?\n/g, '\r\n'));
    lancer(d);
    assert.strictEqual(version(d), v2, 'les fins de ligne Windows ne changent pas la version');
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test('erreur claire si un fichier listé manque', () => {
  const d = copie();
  try {
    fs.rmSync(path.join(d, 'icon.svg'));
    const r = lancer(d);
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /absent : icon\.svg/);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

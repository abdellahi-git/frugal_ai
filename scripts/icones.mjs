// scripts/icones.mjs — Génère icon-192.png et icon-512.png à partir de icon.svg,
// avec le moteur de rendu d'Edge ou Chrome (fond transparent). À relancer si icon.svg change.
// Usage : node scripts/icones.mjs     (variable NAVIGATEUR = chemin du navigateur si besoin)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const RACINE = path.resolve(import.meta.dirname, '..');
const NAV = process.env.NAVIGATEUR || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(p => fs.existsSync(p));
if (!NAV) { console.error('Aucun navigateur trouvé : définissez NAVIGATEUR'); process.exit(1); }

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'frugal-icones-'));
const svg = fs.readFileSync(path.join(RACINE, 'icon.svg'), 'utf8');
try {
  for (const taille of [192, 512]) {
    const page = path.join(temp, `icone-${taille}.html`);
    fs.writeFileSync(page, `<!doctype html><style>html,body{margin:0;background:transparent;overflow:hidden}
      svg{display:block;width:${taille}px;height:${taille}px}</style>${svg}`);
    const sortie = path.join(RACINE, `icon-${taille}.png`);
    const r = spawnSync(NAV, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(temp, 'profil')}`,
      '--default-background-color=00000000', `--window-size=${taille},${taille}`, `--screenshot=${sortie}`,
      'file:///' + page.replace(/\\/g, '/')], { encoding: 'utf8', timeout: 30000 });
    if (!fs.existsSync(sortie)) { console.error(`Échec pour ${taille} px :`, r.stderr); process.exit(1); }
    console.log(`icon-${taille}.png : ${fs.statSync(sortie).size} octets`);
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

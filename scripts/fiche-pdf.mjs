// scripts/fiche-pdf.mjs — FICHE-TECHNIQUE.md → FICHE-TECHNIQUE.pdf (A4), avec Edge ou Chrome sans interface.
// Sans dépendance : petite conversion Markdown (titres, paragraphes, listes, tableaux, code, gras, liens).
// Lancer : node scripts/fiche-pdf.mjs   (affiche le nombre de pages ; échoue au-delà de 2)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const RACINE = path.resolve(import.meta.dirname, '..');
const SOURCE = path.join(RACINE, 'FICHE-TECHNIQUE.md'), PDF = path.join(RACINE, 'FICHE-TECHNIQUE.pdf');
const NAV = process.env.NAVIGATEUR || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium', '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(f => fs.existsSync(f));
if (!NAV) { console.error('Navigateur introuvable : définir NAVIGATEUR=/chemin/vers/chrome'); process.exit(1); }

const echapper = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const enLigne = t => echapper(t)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
const cellules = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());

function html(md) {
  const lignes = md.replace(/\r/g, '').split('\n'), sortie = [];
  for (let i = 0; i < lignes.length;) {
    const l = lignes[i];
    if (l.startsWith('```')) {
      const bloc = []; i++;
      while (i < lignes.length && !lignes[i].startsWith('```')) bloc.push(lignes[i++]);
      i++; sortie.push(`<pre>${echapper(bloc.join('\n'))}</pre>`);
    } else if (/^#{1,3} /.test(l)) {
      const n = l.match(/^#+/)[0].length; sortie.push(`<h${n}>${enLigne(l.slice(n + 1))}</h${n}>`); i++;
    } else if (l.startsWith('|')) {
      const tete = cellules(l); i += 2; const corps = [];
      while (i < lignes.length && lignes[i].startsWith('|')) corps.push(cellules(lignes[i++]));
      sortie.push('<table><thead><tr>' + tete.map(c => `<th>${enLigne(c)}</th>`).join('') + '</tr></thead><tbody>' +
        corps.map(r => '<tr>' + r.map(c => `<td>${enLigne(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
    } else if (/^\s*- /.test(l)) {
      // Liste, avec un niveau d'imbrication (2 espaces).
      let h = '<ul>', ouverte = false;
      while (i < lignes.length && /^\s*- /.test(lignes[i])) {
        const sous = /^\s{2,}- /.test(lignes[i]), texte = enLigne(lignes[i].replace(/^\s*- /, ''));
        if (sous && !ouverte) { h = h.replace(/<\/li>$/, '') + '<ul>'; ouverte = true; }
        if (!sous && ouverte) { h += '</ul></li>'; ouverte = false; }
        h += `<li>${texte}</li>`; i++;
      }
      sortie.push(h + (ouverte ? '</ul></li>' : '') + '</ul>');
    } else if (l.trim()) {
      const para = [];
      while (i < lignes.length && lignes[i].trim() && !/^(#|\||```|\s*- )/.test(lignes[i])) para.push(lignes[i++]);
      sortie.push(`<p>${enLigne(para.join(' '))}</p>`);
    } else i++;
  }
  return sortie.join('\n');
}

const STYLE = `@page { size: A4; margin: 11mm 13mm; }
body { font: 8.6pt/1.32 "Segoe UI", system-ui, sans-serif; color: #0D0D0D; margin: 0; }
h1 { font-size: 14pt; margin: 0 0 3pt; } h2 { font-size: 10.5pt; margin: 7pt 0 2pt; color: #0D6B52; border-bottom: 1px solid #E5E5E5; }
p { margin: 2pt 0; } ul { margin: 2pt 0; padding-left: 14pt; } li { margin: 0.5pt 0; } li ul { margin: 0; }
pre { font: 7.6pt/1.25 Consolas, monospace; background: #F4F4F4; padding: 4pt 6pt; margin: 3pt 0; white-space: pre; }
code { font: 7.8pt Consolas, monospace; background: #F4F4F4; padding: 0 2pt; }
table { border-collapse: collapse; width: 100%; margin: 3pt 0; } th, td { border: 1px solid #D7D7D7; padding: 1.5pt 4pt; text-align: left; vertical-align: top; }
th { background: #F4F4F4; } a { color: #0D6B52; }`;

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fiche-'));
const page = path.join(temp, 'fiche.html');
fs.writeFileSync(page, `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Fiche technique — Assistant Frugal AI</title><style>${STYLE}</style><body>${html(fs.readFileSync(SOURCE, 'utf8'))}</body></html>`);
const r = spawnSync(NAV, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${path.join(temp, 'profil')}`,
  '--no-pdf-header-footer', `--print-to-pdf=${PDF}`, 'file:///' + page.replace(/\\/g, '/')], { stdio: 'ignore', timeout: 60000 });
try { fs.rmSync(temp, { recursive: true, force: true }); } catch (e) { /* fichiers encore verrouillés */ }
if (!fs.existsSync(PDF)) { console.error('PDF non créé (code ' + r.status + ')'); process.exit(1); }
const pages = (fs.readFileSync(PDF, 'latin1').match(/\/Type\s*\/Page(?!s)/g) || []).length;
console.log(`FICHE-TECHNIQUE.pdf : ${pages} page(s), ${(fs.statSync(PDF).size / 1024).toFixed(0)} Ko`);
process.exit(pages >= 1 && pages <= 2 ? 0 : 1);

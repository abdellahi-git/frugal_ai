// Test du bouton 🎤 Parler avec un faux micro : Edge (ou Chrome) lit un fichier WAV à la place du micro.
// Lancer : node tests/micro.mjs   (il faut d'abord : node scripts/telecharger-voix.mjs)
// 1) en ligne, français, Whisper forcé (?voix=local) : téléchargement, transcription, question envoyée ;
// 2) même profil, serveur arrêté et réseau coupé, arabe : Whisper choisi tout seul, chargé depuis le cache.
// Affiche les mesures : taille téléchargée, temps de transcription, mémoire des processus du navigateur de test.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ICI = import.meta.dirname, RACINE = path.resolve(ICI, '..');
const PORT = 8766, DEBUG = 9334;
const NAV = process.env.NAVIGATEUR || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium'
].find(p => fs.existsSync(p));
if (!NAV) { console.error('Aucun navigateur trouvé : définissez NAVIGATEUR'); process.exit(1); }
if (!fs.existsSync(path.join(RACINE, 'voix', 'transformers.min.js'))) { console.error('Lancer d’abord : node scripts/telecharger-voix.mjs'); process.exit(1); }

const attendre = ms => new Promise(r => setTimeout(r, ms));
let echecs = 0;
function verifier(ok, message) { console.log((ok ? '  ✓ ' : '  ✗ ') + message); if (!ok) echecs++; }
const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'frugal-micro-'));
fs.mkdirSync(path.join(ICI, 'captures'), { recursive: true });

// Mémoire des processus du navigateur de test seulement (repérés par leur profil), en Mo.
function memoire() {
  if (process.platform !== 'win32') return null;
  try {
    const sortie = execFileSync('powershell', ['-NoProfile', '-Command',
      `$ids = (Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${path.basename(profil)}*' }).ProcessId; ` +
      `[math]::Round(((Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum) / 1MB)`], { encoding: 'utf8' });
    return Number(sortie.trim());
  } catch (e) { return null; }
}

async function session(wav, url, { horsLigne }) {
  const nav = spawn(NAV, ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profil}`, '--no-first-run',
    '--window-size=412,900', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${path.join(ICI, 'audio', wav)}%noloop`, 'about:blank'], { stdio: 'ignore' });
  navigateurs.push(nav);
  etape('connexion au navigateur');
  let ws, id = 0, ouvert = null;
  const enAttente = new Map(), infos = [];
  for (let i = 0; i < 50 && !ws; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json()).find(p => p.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        // Écouteurs posés tout de suite : sinon, la connexion peut s'ouvrir avant et l'attente ne finit jamais.
        ouvert = new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
        break;
      }
    } catch (e) { /* démarrage */ }
    await attendre(200);
  }
  if (!ws) throw new Error('le navigateur ne répond pas sur le port de débogage');
  await ouvert;
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && enAttente.has(m.id)) { enAttente.get(m.id)(m); enAttente.delete(m.id); }
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'info' || m.params.type === 'warning')) infos.push(m.params.args.map(a => a.value).join(' '));
  };
  const cdp = (method, params = {}) => new Promise((ok, ko) => {
    const n = ++id; enAttente.set(n, m => (m.error ? ko(new Error(method + ': ' + m.error.message)) : ok(m.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const js = async expression => {
    const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || expression);
    return r.result.value;
  };
  const jusqua = async (expression, ms) => { for (let t = 0; t < ms; t += 100) { if (await js(expression)) return true; await attendre(100); } return false; };
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
  if (horsLigne) await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  etape('chargement de la page');
  await cdp('Page.navigate', { url });
  await jusqua(`!!document.getElementById('parler') && !document.getElementById('parler').disabled`, 10000);
  await jusqua(`!!navigator.serviceWorker.controller`, 10000);
  return { nav, ws, js, jusqua, cdp, infos };
}

// Appuie sur 🎤 (au clavier : Ctrl+Espace) et suit ce qui se passe jusqu'à la question envoyée.
async function parler(s, { clavier }) {
  const vus = { etats: new Set(), champ: '', progression: false };
  const avant = await s.js(`document.querySelectorAll('.message-vous').length`);
  if (clavier) {
    await s.js(`document.getElementById('question').focus()`);
    const p = { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, modifiers: 2 };
    await s.cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...p }); await s.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...p });
  } else {
    await s.js(`document.getElementById('parler').click()`);
  }
  const debut = Date.now();
  etape('écoute (micro)');
  while (Date.now() - debut < 240000) {
    const e = await s.js(`({ etat: document.getElementById('voix-etat').textContent, champ: document.getElementById('question').value,
      progression: !document.getElementById('voix-telechargement').hidden && !document.getElementById('voix-progression').hidden,
      telechargement: document.getElementById('voix-telechargement').hidden ? '' : document.getElementById('voix-telechargement-texte').textContent, presse: document.getElementById('parler').getAttribute('aria-pressed'),
      envoye: document.querySelectorAll('.message-vous').length })`);
    if (e.etat) vus.etats.add(e.etat);
    if (e.telechargement) vus.etats.add(e.telechargement.replace(/[\d,.]+ \/ /, 'x / '));
    etape(e.progression ? 'téléchargement de Whisper (' + e.etat + ')' : /^(Je transcris|أكتب)/.test(e.etat) ? 'transcription' :
      e.champ ? 'attente de la question envoyée' : 'écoute (micro) : ' + e.etat);
    if (e.champ) vus.champ = e.champ;
    if (e.progression) vus.progression = true;
    if (e.presse === 'true') vus.presse = true;
    if (e.envoye > avant) break;
    // Message d'échec affiché : inutile d'attendre davantage.
    if (/échoué|فشل|rien entendu|لم أسمع|Pas de reconnaissance|غير متاح|refusé|مرفوض/.test(e.etat) && e.presse !== 'true') { vus.echec = e.etat; break; }
    await attendre(100);
  }
  await s.jusqua(`document.querySelectorAll('.message-assistant').length >= document.querySelectorAll('.message-vous').length`, 5000);
  const r = await s.js(`({ question: [...document.querySelectorAll('.message-vous p')].pop()?.textContent || '',
    reponse: [...document.querySelectorAll('.message-assistant')].pop()?.querySelector('.texte').textContent || '' })`);
  if (vus.echec) console.log('    échec : ' + (s.infos.filter(i => i.includes('échec')).pop() || vus.echec));
  return { ...vus, ...r, duree: Date.now() - debut };
}

// Garde-fou : au-delà de 7 min 30, on dit où le test bloque, on ferme le navigateur et on sort en échec.
const navigateurs = [];
let etapeEnCours = 'démarrage';
function etape(nom) { etapeEnCours = nom; }
const gardeFou = setTimeout(() => {
  console.error(`\n✗ Bloqué depuis plus de 7 min 30, à l'étape : ${etapeEnCours}`);
  navigateurs.forEach(n => n.kill()); serveur.kill();
  try { fs.rmSync(profil, { recursive: true, force: true }); } catch (e) { /* verrouillé */ }
  process.exit(2);
}, 450000);

const mesures = {};
let serveur = spawn(process.execPath, ['server.js'], { cwd: RACINE, env: { ...process.env, FICHIER_ENV: 'aucun', GEMINI_API_KEY: 'aucune', GEMINI_URL: 'http://127.0.0.1:9', PORT, OLLAMA_URL: 'http://127.0.0.1:9' } });
await attendre(800);
let s;
try {
  console.log('1. En ligne, français, Whisper forcé (?voix=local), au clic');
  s = await session('question-fr.wav', `http://localhost:${PORT}/?lang=fr&voix=local`, { horsLigne: false });
  verifier(await s.js(`!document.getElementById('parler').textContent.trim() && document.getElementById('parler').getAttribute('aria-label').startsWith('Parler')`),
    'bouton 🎤 (icône seule), avec aria-label « Parler… »');
  const avantVoix = await s.js(`performance.getEntriesByType('resource').filter(r => r.name.includes('/voix/')).length`);
  verifier(avantVoix === 0, 'Whisper n’est pas chargé au démarrage (aucune requête vers voix/)');
  mesures.memoireAvant = memoire();
  let r = await parler(s, { clavier: false });
  console.log('    états vus :', [...vus(r)].join(' | '));
  console.log(`    champ : « ${r.champ} » → question envoyée : « ${r.question} »`);
  console.log(`    réponse : ${r.reponse.slice(0, 90)}…`);
  verifier(r.presse, 'pendant l’écoute : aria-pressed="true"');
  verifier([...r.etats].some(e => e.startsWith("J'écoute")), 'indicateur « J’écoute… »');
  verifier(r.progression && [...r.etats].some(e => /téléchargement x \/ [\d,]+ Mo/.test(e)), 'progression du téléchargement affichée, avec la taille en Mo');
  verifier([...r.etats].some(e => /prête \([\d,]+ Mo\)/.test(e)), 'taille réelle affichée une fois prête');
  verifier([...r.etats].some(e => e.startsWith('Je transcris')), '« Je transcris… » pendant la transcription');
  verifier(/internet/i.test(r.champ) && r.question === r.champ, 'le texte reconnu arrive dans le champ, puis la question part');
  verifier(/^est-ce/i.test(r.champ), 'le début de la phrase n’est pas perdu (« Est-ce que… »)');
  verifier(/^Oui/.test(r.reponse), 'l’assistant répond à la question dictée');
  mesures.memoireApres = memoire();
  mesures.fr = s.infos.filter(i => i.includes('voix :'));
  mesures.texteFr = r.champ;
  verifier(await s.js(`caches.keys().then(k => k.includes('frugal-ai-voix-1'))`), 'fichiers de Whisper gardés dans le cache « frugal-ai-voix-1 »');
  await s.cdp('Page.captureScreenshot', { format: 'png' }).then(c => fs.writeFileSync(path.join(ICI, 'captures', '7-parler.png'), Buffer.from(c.data, 'base64')));
  s.ws.close(); s.nav.kill(); await attendre(1500);

  console.log('2. Serveur arrêté, réseau coupé, arabe, au clavier (Ctrl+Espace)');
  serveur.kill(); await attendre(300);
  s = await session('question-ar.wav', `http://localhost:${PORT}/?lang=ar`, { horsLigne: true });
  verifier(await s.js(`!navigator.onLine && FrugalVoix.moteur() === 'whisper'`), 'hors ligne : moteur Whisper choisi tout seul');
  verifier(await s.js(`document.getElementById('parler').getAttribute('aria-label').startsWith('تكلم')`), 'bouton 🎤 avec aria-label « تكلم… »');
  r = await parler(s, { clavier: true });
  console.log('    états vus :', [...vus(r)].join(' | '));
  console.log(`    champ : « ${r.champ} » → question envoyée : « ${r.question} »`);
  console.log(`    réponse : ${r.reponse.slice(0, 90)}…`);
  verifier(/[\u0600-\u06ff]/.test(r.champ) && r.question === r.champ, 'texte arabe reconnu dans le champ, puis la question part');
  verifier(![...r.etats].some(e => e.includes('téléchargement')) && s.infos.some(i => i.includes('Whisper chargé')), 'Whisper chargé depuis le cache, sans réseau (pas de « téléchargement »)');
  mesures.ar = s.infos.filter(i => i.includes('voix :'));
  mesures.texteAr = r.champ;
  await s.cdp('Page.captureScreenshot', { format: 'png' }).then(c => fs.writeFileSync(path.join(ICI, 'captures', '8-parler-ar.png'), Buffer.from(c.data, 'base64')));
} catch (e) {
  console.error('Erreur :', e.message); echecs++;
} finally {
  try { s?.ws.close(); s?.nav.kill(); } catch (e) { /* fermé */ }
  serveur.kill();
  await attendre(800);
  try { fs.rmSync(profil, { recursive: true, force: true }); } catch (e) { /* verrouillé */ }
}
function vus(r) { return r.etats; }

console.log('\nMesures :');
for (const l of [...(mesures.fr || []), ...(mesures.ar || [])]) console.log('  ' + l.replace('[Frugal AI] ', ''));
if (mesures.memoireAvant != null) console.log(`  mémoire du navigateur de test : ${mesures.memoireAvant} Mo avant 🎤, ${mesures.memoireApres} Mo après la transcription (+${mesures.memoireApres - mesures.memoireAvant} Mo)`);
clearTimeout(gardeFou);
console.log(echecs ? `\n${echecs} échec(s)` : '\nTout est vert.');
process.exit(echecs ? 1 : 0);

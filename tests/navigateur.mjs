// Test de bout en bout dans un vrai navigateur (Edge ou Chrome, sans dépendance).
// Lancer : node tests/navigateur.mjs        Variable NAVIGATEUR = chemin du navigateur si besoin.
// 1) en ligne : chargement, question FR, arabe RTL, clavier ; 2) serveur arrêté : la page recharge
// depuis le cache et l'assistant répond toujours. Captures dans tests/captures/.
// Ollama est remplacé par un faux (port 11499) : arrêté pendant la partie 1, puis lancé pour la partie 1 b (IA locale).
// Gemini est remplacé par un faux (port 11497), avec une fausse clé : arrêté pendant 1 et 1 b, lancé pour 1 c (en ligne).
// Le serveur ne lit jamais le vrai .env (FICHIER_ENV=aucun).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ICI = import.meta.dirname, RACINE = path.resolve(ICI, '..');
const PORT = 8765, DEBUG = 9333, URL_APP = `http://localhost:${PORT}/?lang=fr`;
const CAPTURES = path.join(ICI, 'captures');
const NAV = process.env.NAVIGATEUR || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(p => fs.existsSync(p));
if (!NAV) { console.error('Aucun navigateur trouvé : définissez NAVIGATEUR'); process.exit(1); }

const attendre = ms => new Promise(r => setTimeout(r, ms));
let echecs = 0;
function verifier(ok, message) { console.log((ok ? '  ✓ ' : '  ✗ ') + message); if (!ok) echecs++; }

fs.mkdirSync(CAPTURES, { recursive: true });
const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'frugal-'));
const PORT_OLLAMA = 11499;
const PORT_GEMINI = 11497, CLE = 'CLE-FACTICE-NAVIGATEUR-0123456789-NE-PAS-DIVULGUER';
let serveur = spawn(process.execPath, ['server.js'], { cwd: RACINE, env: { ...process.env, FICHIER_ENV: 'aucun', PORT, OLLAMA_URL: `http://127.0.0.1:${PORT_OLLAMA}`,
  GEMINI_API_KEY: CLE, GEMINI_URL: `http://127.0.0.1:${PORT_GEMINI}`, GEMINI_VERIF: 1000, GEMINI_DELAI: 1500 } });
// Faux Gemini : compte les questions reçues ; `code` ≠ 200 simule une erreur de Google, `lenteur` un délai.
const gem = { reponse: 'En ligne, oui : même sans réseau. [k02]', code: 200, lenteur: 0, questions: 0, cles: new Set() };
const fauxGemini = http.createServer((req, res) => {
  let corps = '';
  req.on('data', m => { corps += m; });
  req.on('end', () => {
    gem.cles.add(req.headers['x-goog-api-key']);
    if (req.method === 'GET') return res.end('{}');
    gem.questions++;
    setTimeout(() => {
      if (gem.code !== 200) { res.statusCode = gem.code; return res.end(JSON.stringify({ error: { message: 'Message brut ' + CLE } })); }
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: gem.reponse }] } }] }));
    }, gem.lenteur);
  });
});
// Faux Ollama : répond `fausse` après `lenteur` ms et compte les questions reçues.
const faux = { reponse: 'Oui, même sans réseau. [k02]', lenteur: 600, questions: 0 };
const fauxOllama = http.createServer((req, res) => {
  let corps = '';
  req.on('data', m => { corps += m; });
  req.on('end', () => {
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'qwen2.5:1.5b' }] }));
    if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [{ name: 'qwen2.5:1.5b', size: 1288490188 }] }));
    if (!JSON.parse(corps).messages.length) return res.end('{}');
    faux.questions++;
    setTimeout(() => res.end(JSON.stringify({ message: { content: faux.reponse } })), faux.lenteur);
  });
});
const nav = spawn(NAV, ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profil}`,
  '--no-first-run', '--window-size=412,900', 'about:blank'], { stdio: 'ignore' });

// Petit client du protocole DevTools
let ws, id = 0;
const enAttente = new Map(), ecouteurs = [];
async function connecter() {
  for (let i = 0; i < 50; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json();
      const page = pages.find(p => p.type === 'page');
      if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
    } catch (e) { /* le navigateur démarre */ }
    await attendre(200);
  }
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && enAttente.has(m.id)) { enAttente.get(m.id)(m); enAttente.delete(m.id); }
    if (m.method) ecouteurs.forEach(f => f(m));
  };
}
function cdp(method, params = {}) {
  return new Promise((ok, ko) => {
    const n = ++id;
    enAttente.set(n, m => (m.error ? ko(new Error(method + ': ' + m.error.message)) : ok(m.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
}
async function js(expression) {
  const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || expression);
  return r.result.value;
}
async function jusqua(expression, ms = 8000) {
  for (let t = 0; t < ms; t += 100) { if (await js(expression)) return true; await attendre(100); }
  return false;
}
async function capture(nom) {
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(CAPTURES, nom), Buffer.from(data, 'base64'));
}
async function demander(question) {
  return js(`(() => {
    const champ = document.getElementById('question');
    champ.value = ${JSON.stringify(question)};
    document.getElementById('formulaire').requestSubmit();
    const m = [...document.querySelectorAll('.message-assistant')].pop();
    return { texte: m.querySelector('.texte').textContent, badge: m.querySelector('.mode').textContent,
      source: m.querySelector('.source')?.textContent || null, duree: m.querySelector('.duree').textContent,
      memoire: m.querySelector('.memoire')?.textContent || null, titre: m.querySelector('.meta').title };
  })()`);
}
// Saisie réelle : focus sur le champ, texte tapé par le clavier du navigateur, puis Entrée.
async function taper(question) {
  await js(`(() => { const c = document.getElementById('question'); c.focus(); c.select(); })()`);
  await cdp('Input.insertText', { text: question });
  const avant = await js(`document.querySelectorAll('.message-assistant').length`);
  await touche('Enter');
  await jusqua(`document.querySelectorAll('.message-assistant').length > ${avant}`);
  return js(`(() => {
    const m = [...document.querySelectorAll('.message-assistant')].pop();
    return { texte: m.querySelector('.texte').textContent, badge: m.querySelector('.mode').textContent,
      source: m.querySelector('.source')?.textContent || null, duree: m.querySelector('.duree').textContent,
      memoire: m.querySelector('.memoire')?.textContent || null, titre: m.querySelector('.meta').title };
  })()`);
}
// Envoie une question et attend la réponse (l'IA locale répond de façon asynchrone).
async function demanderEtAttendre(question) {
  const avant = await js(`document.querySelectorAll('.message-assistant').length`);
  await js(`(() => { document.getElementById('question').value = ${JSON.stringify(question)};
    document.getElementById('formulaire').requestSubmit(); })()`);
  const attente = await js(`!!document.querySelector('.message-attente')`);
  await jusqua(`document.querySelectorAll('.message-assistant').length > ${avant}`, 20000);
  const r = await js(`(() => {
    const m = [...document.querySelectorAll('.message-assistant')].pop();
    return { texte: m.querySelector('.texte').textContent, badge: m.querySelector('.mode').textContent,
      source: m.querySelector('.source')?.textContent || null, duree: m.querySelector('.duree').textContent,
      memoire: m.querySelector('.memoire')?.textContent || null, titre: m.querySelector('.meta').title };
  })()`);
  return { ...r, attente };
}
async function touche(key, shift = false) {
  const CODES = { Tab: 9, Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40 };
  const p = { key, code: key, windowsVirtualKeyCode: CODES[key], modifiers: shift ? 8 : 0 };
  if (key === 'Enter') p.text = String.fromCharCode(13);
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...p });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...p });
}

const requetes = [], violations = [], consoleInfos = [], urls = new Map();
let csp = null;
try {
  await connecter();
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable'); await cdp('Log.enable');
  ecouteurs.push(m => {
    if (m.method === 'Network.responseReceived') requetes.push({ url: m.params.response.url, sw: m.params.response.fromServiceWorker });
    if (m.method === 'Network.requestWillBeSent') urls.set(m.params.requestId, m.params.request.url);
    if (m.method === 'Network.loadingFailed') requetes.push({ url: urls.get(m.params.requestId) || '(échec)', sw: false });
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'info') consoleInfos.push(m.params.args.map(a => a.value).join(' '));
    if (m.method === 'Log.entryAdded' && /Content Security Policy/i.test(m.params.entry.text)) violations.push(m.params.entry.text);
    if (m.method === 'Network.responseReceived' && m.params.type === 'Document') csp = Object.entries(m.params.response.headers).find(([k]) => k.toLowerCase() === 'content-security-policy')?.[1] || csp;
  });

  console.log('1. En ligne');
  await cdp('Page.navigate', { url: URL_APP });
  verifier(await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`), 'fiches chargées, champ actif');
  verifier(await jusqua(`document.querySelector('.statut').title.includes('Disponible hors ligne')`),
    'service worker prêt : « Disponible hors ligne » (au survol de l’état)');
  // En-tête épuré : le nom, l'état de connexion et ⚙️, rien d'autre.
  const entete = await js(`(() => { const h = document.querySelector('.entete');
    const visibles = [...h.querySelectorAll('button, a, input, select')].filter(e => e.getClientRects().length).map(e => e.id);
    return { visibles: visibles.join(), theme: !!document.getElementById('theme'), langues: !!h.querySelector('button[data-lang]'),
      statut: !!h.querySelector('.statut #reseau'), nom: h.querySelector('h1').textContent }; })()`);
  verifier(entete.visibles === 'reglages' && !entete.theme && !entete.langues && entete.statut && entete.nom === 'Assistant Frugal AI',
    'en-tête : nom, état de connexion et ⚙️ seulement (plus de FR / EN / AR ni de bouton thème)');
  // État : faux Gemini pas encore lancé → « En ligne · Gemini indisponible » (orange) ; événements offline / online.
  verifier(await jusqua(`document.getElementById('reseau').textContent === 'En ligne · Gemini indisponible' && document.querySelector('.statut').classList.contains('statut-coupe')`),
    'état « En ligne · Gemini indisponible » (point orange)');
  await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  verifier(await jusqua(`document.getElementById('reseau').textContent === 'Hors ligne' && !document.querySelector('.statut').classList.contains('statut-coupe')`),
    'événement offline → « Hors ligne » (gris)');
  await cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  verifier(await jusqua(`document.getElementById('reseau').textContent === 'En ligne · Gemini indisponible'`), 'événement online → « En ligne · Gemini indisponible »');
  const { installabilityErrors: erreursPWA } = await cdp('Page.getInstallabilityErrors');
  verifier(erreursPWA.length === 0, 'installable selon le navigateur' + (erreursPWA.length ? ' : ' + JSON.stringify(erreursPWA) : ''));
  const icones = await js(`Promise.all(['icon-192.png', 'icon-512.png'].map(f => new Promise(ok => {
    const i = new Image(); i.onload = () => ok(i.naturalWidth); i.onerror = () => ok(0); i.src = f; })))`);
  verifier(icones.join() === '192,512', 'icônes PNG 192 et 512 px chargées');
  let r = await demander('Est-ce que ça marche sans Internet ?');
  verifier(r.badge === 'Local' && /^Oui/.test(r.texte) && r.source?.includes('MDN'), `réponse FR sourcée, point « Local » (${r.duree})`);
  console.log('    sous la réponse :', r.duree, '·', r.memoire, '| survol :', r.titre.replace(/\n/g, ' / '));
  verifier(/^\d+,\d Mo de mémoire$/.test(r.memoire || ''), `mémoire JavaScript de la page (performance.memory) : « ${r.memoire} »`);
  verifier(r.titre.split('\n').join('|') === `Moteur : classifieur + BM25, sur l’appareil|Temps : ${r.duree}|Mémoire : ${r.memoire} (mémoire JavaScript de la page)|Données envoyées : aucune`,
    'survol : moteur, temps, mémoire, données envoyées (aucune)');
  // Sans performance.memory (Firefox, Safari) : rien n'est affiché.
  await js(`Object.defineProperty(performance, 'memory', { value: undefined, configurable: true })`);
  r = await demander('Est-ce que ça marche sans Internet ?');
  await js(`delete performance.memory`);
  verifier(r.memoire === null && r.titre.includes('Mémoire : —'), 'sans performance.memory (Firefox, Safari) : pas de ligne mémoire');
  r = await demander('Quelle est la capitale du Japon ?');
  verifier(r.badge === 'Hors sujet' && r.texte.startsWith('Je ne peux répondre') && !r.source, 'hors sujet → réponse polie, sans source');
  r = await demander('xyz');
  const proposees = await js(`[...document.querySelectorAll('.message-assistant')].pop().querySelectorAll('.suggestions button').length`);
  verifier(r.badge === 'Pas sûr' && r.texte.startsWith('Je ne suis pas sûr') && !r.source && proposees === 3,
    `question inconnue → « Je ne suis pas sûr » + ${proposees} questions proposées`);
  await capture('1-fr.png');

  await js(`document.querySelector('[data-lang=ar]').click()`);
  verifier(await js(`document.documentElement.dir === 'rtl' && document.documentElement.lang === 'ar'`), 'arabe : dir="rtl", lang="ar"');
  r = await demander('هل تُحفظ أسئلتي؟');
  verifier(/[\u0600-\u06ff]/.test(r.texte) && r.source?.includes('RGPD'), 'réponse en arabe, avec source');
  await capture('2-ar.png');
  await js(`document.querySelector('[data-lang=fr]').click()`);

  // Clavier : Tab depuis le haut de page, puis Entrée sur une suggestion
  await cdp('Page.reload');
  await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`);
  const ordre = [];
  for (let i = 0; i < 10 && ordre[ordre.length - 1] !== 'question'; i++) {
    await touche('Tab');
    ordre.push(await js(`(e => e.id || e.dataset.lang || e.className || e.textContent.slice(0, 20))(document.activeElement)`));
  }
  verifier(ordre.slice(0, 2).join() === 'saut,reglages' && ordre[ordre.length - 1] === 'question', 'ordre clavier : ' + ordre.join(' → '));
  // Champ : le focus est montré par le bord de la barre de saisie (vert) ; boutons : contour vert.
  verifier(await js(`document.activeElement.id === 'question' && ['rgb(13, 138, 107)', 'rgb(16, 163, 127)'].includes(getComputedStyle(document.getElementById('formulaire')).borderTopColor)`),
    'focus visible sur le champ : bord vert de la barre de saisie (#0D8A6B en clair, #10A37F en sombre)');
  await touche('Tab');
  verifier(await js(`document.activeElement.id === 'parler' && getComputedStyle(document.activeElement).outlineStyle !== 'none'`), 'focus visible sur le bouton 🎤 (contour)');
  await js(`document.querySelector('#suggestions button').focus()`);
  const avant = await js(`document.querySelectorAll('.message-assistant').length`);
  await touche('Enter');
  verifier(await jusqua(`document.querySelectorAll('.message-assistant').length === ${avant + 1}`), 'Entrée sur une suggestion → réponse');
  verifier(await js(`!!document.querySelector('.ecouter[aria-label="Lire la réponse à voix haute"][title="Lire"] svg')`), 'bouton 🔊 (icône) avec aria-label « Lire la réponse à voix haute » et title');

  // Boutons à icône seule : aria-label et title dans les 3 langues, 40 px au moins, Envoyer inactif si le champ est vide.
  const libelles = {};
  for (const l of ['fr', 'en', 'ar']) {
    await js(`document.querySelector('[data-lang=${l}]').click()`);
    libelles[l] = await js(`['parler', 'envoyer'].map(id => document.getElementById(id).getAttribute('aria-label') + ' | ' + document.getElementById(id).title).join(' ; ')`);
  }
  await js(`document.querySelector('[data-lang=fr]').click()`);
  verifier(libelles.fr === 'Parler : dicter votre question (Ctrl+Espace) | Parler (Ctrl+Espace) ; Envoyer | Envoyer' &&
    libelles.en.startsWith('Speak: dictate') && libelles.en.endsWith('Send | Send') &&
    libelles.ar.startsWith('تكلم: أمل سؤالك') && libelles.ar.endsWith('إرسال | إرسال'), 'aria-label et title des icônes 🎤 / Envoyer en FR, EN, AR');
  verifier(await js(`['parler', 'envoyer'].every(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.width >= 40 && r.height >= 40 && !document.getElementById(id).textContent.trim(); })`),
    'boutons 🎤 et Envoyer : icône seule, 40 × 40 px au moins');
  const envoyerEtat = await js(`(() => { const c = document.getElementById('question'), b = document.getElementById('envoyer');
    c.value = ''; c.dispatchEvent(new Event('input')); const vide = b.disabled;
    c.value = 'test'; c.dispatchEvent(new Event('input')); const plein = b.disabled;
    c.value = ''; c.dispatchEvent(new Event('input')); return vide + '/' + plein; })()`);
  verifier(envoyerEtat === 'true/false', 'Envoyer désactivé quand le champ est vide, actif dès qu’il y a du texte');

  // Lecture vocale : on espionne speechSynthesis.speak (le navigateur headless n'a pas de haut-parleur)
  const lecture = await js(`(() => {
    const lu = [];
    speechSynthesis.speak = u => lu.push({ texte: u.text, langue: u.lang });
    const b = [...document.querySelectorAll('.ecouter')].pop();
    b.click(); const pendant = b.getAttribute('aria-pressed') + '/' + b.title;
    b.click(); const apres = b.getAttribute('aria-pressed') + '/' + b.title;
    return { lu, pendant, apres, voix: speechSynthesis.getVoices().filter(v => v.localService).map(v => v.lang) };
  })()`);
  verifier(lecture.lu.length === 1 && lecture.lu[0].langue === 'fr-FR' && lecture.lu[0].texte.length > 20,
    '« 🔊 Lire » lit la réponse en fr-FR');
  verifier(lecture.pendant === 'true/Arrêter la lecture' && lecture.apres === 'false/Lire', 'deuxième appui : arrêt');
  console.log('    voix locales (hors ligne) :', lecture.voix.join(', ') || 'aucune');

  // Réglages ⚙️ : bouton à icône seule ; menu Langue / Thème / IA en ligne, utilisable au clavier.
  const FONDS = { clair: 'rgb(255, 255, 255)', sombre: 'rgb(33, 33, 33)' };
  const etatTheme = () => js(`({ theme: document.documentElement.dataset.theme || '', fond: getComputedStyle(document.body).backgroundColor,
    garde: localStorage.getItem('frugal-ai-theme'), coche: document.querySelector('input[name=theme]:checked')?.value })`);
  const etatMenu = () => js(`(() => { const b = document.getElementById('reglages'), p = document.getElementById('panneau-reglages'), a = document.activeElement;
    return { ouvert: b.getAttribute('aria-expanded'), visible: !p.hidden && p.getBoundingClientRect().height > 0,
      focus: a.id || a.name + ':' + a.value, contour: getComputedStyle(a).outlineStyle }; })()`);
  verifier(await js(`(() => { const b = document.getElementById('reglages'), r = b.getBoundingClientRect();
    return r.width >= 40 && r.height >= 40 && !b.textContent.trim() && b.querySelectorAll('svg').length === 1 && b.getAttribute('aria-controls') === 'panneau-reglages'; })()`),
    'bouton ⚙️ : icône seule, 40 × 40 px au moins, aria-controls');
  const libellesReglages = {};
  for (const l of ['fr', 'en', 'ar']) {
    await js(`document.querySelector('[data-lang=${l}]').click()`);
    libellesReglages[l] = await js(`(b => b.getAttribute('aria-label') + '|' + b.title + '|' +
      [...document.querySelectorAll('#panneau-reglages legend, #panneau-reglages [data-t]')].map(e => e.textContent).join('/'))(document.getElementById('reglages'))`);
  }
  await js(`document.querySelector('[data-lang=fr]').click()`);
  console.log('    réglages :', Object.values(libellesReglages).join(' ; '));
  verifier(libellesReglages.fr.startsWith('Réglages|Réglages|Langue/') && libellesReglages.fr.includes('Clair/Sombre/Auto') &&
    libellesReglages.en.startsWith('Settings|Settings|Language/') && libellesReglages.en.includes('Light/Dark/Auto') &&
    libellesReglages.ar.startsWith('الإعدادات|الإعدادات|اللغة/'), 'aria-label et title de ⚙️, et libellés du menu, en FR, EN, AR');
  // Clavier : Tab jusqu'à ⚙️, Entrée ouvre, Tab passe de groupe en groupe, flèches changent le thème, Échap ferme.
  await js(`document.querySelector('.saut').focus()`);
  await touche('Tab');
  let m = await etatMenu();
  verifier(m.focus === 'reglages' && m.contour !== 'none' && m.ouvert === 'false' && !m.visible, 'clavier : Tab jusqu’à ⚙️ (focus visible), menu fermé, aria-expanded="false"');
  await touche('Enter');
  m = await etatMenu();
  verifier(m.ouvert === 'true' && m.visible && m.focus === 'langue:fr' && m.contour !== 'none', `Entrée → menu ouvert, aria-expanded="true", focus visible sur « Français » (${m.focus})`);
  await touche('Tab');
  const focusTheme = (await etatMenu()).focus;
  await touche('ArrowUp');
  let t = await etatTheme();
  verifier(focusTheme === 'theme:auto' && t.theme === 'sombre' && t.fond === FONDS.sombre && t.garde === 'sombre' && t.coche === 'sombre',
    `Tab → Thème (« Auto » coché), flèche → « Sombre » : fond ${t.fond}, choix gardé`);
  await touche('ArrowDown');
  t = await etatTheme();
  const appareil = await js(`matchMedia('(prefers-color-scheme: dark)').matches ? 'sombre' : 'clair'`);
  verifier(t.coche === 'auto' && t.garde === null && t.theme === '' && t.fond === FONDS[appareil], `« Auto » : préférence effacée, thème de l’appareil (${appareil})`);
  await touche('Tab');
  m = await etatMenu();
  verifier(m.focus === 'en-ligne' && m.contour !== 'none', 'Tab → interrupteur « Utiliser l’IA en ligne » (focus visible)');
  await touche('Escape');
  m = await etatMenu();
  verifier(m.ouvert === 'false' && !m.visible && m.focus === 'reglages', 'Échap → menu fermé, focus rendu à ⚙️');
  await js(`document.getElementById('reglages').click()`);
  const ouvertClic = (await etatMenu()).visible;
  await js(`document.body.click()`);
  m = await etatMenu();
  verifier(ouvertClic && !m.visible && m.ouvert === 'false', 'clic sur ⚙️ → ouvert ; clic ailleurs → fermé');
  await js(`document.querySelector('input[name=theme][value=clair]').click()`);
  t = await etatTheme();
  verifier(t.theme === 'clair' && t.fond === FONDS.clair && t.garde === 'clair', 'clic sur « Clair » : fond #FFFFFF, choix gardé');
  await js(`document.querySelector('input[name=theme][value=sombre]').click()`);
  // Choix gardé après rechargement, appliqué avant le premier affichage (avant même que <body> existe).
  const { identifier: espion } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `new MutationObserver((m, o) => {
    if (document.body) { window.__themeAvantBody = document.documentElement.dataset.theme || ''; o.disconnect(); } }).observe(document, { childList: true, subtree: true });` });
  await cdp('Page.reload');
  await attendre(300);
  await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`);
  const recharge = await js(`({ avantBody: window.__themeAvantBody, garde: localStorage.getItem('frugal-ai-theme'), coche: document.querySelector('input[name=theme]:checked')?.value,
    fond: getComputedStyle(document.body).backgroundColor, tete: !!document.querySelector('head > script[src="theme.js"]:not([defer]):not([async])') })`);
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: espion });
  verifier(recharge.garde === 'sombre' && recharge.avantBody === 'sombre' && recharge.coche === 'sombre' && recharge.fond === FONDS.sombre && recharge.tete,
    'après rechargement : « Sombre » gardé et coché, appliqué avant <body> par theme.js dans <head> sans defer');
  // Sombre forcé : micro, Envoyer et bulles lisibles (AA).
  await js(`(() => { const c = document.getElementById('question'); c.value = 'test'; c.dispatchEvent(new Event('input')); })()`);
  await demander('Bonjour');
  const contrastes = await js(`(() => {
    const rgb = c => c.match(/[\\d.]+/g).slice(0, 3).map(Number);
    const L = c => { const v = rgb(c).map(x => x / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const ratio = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const cs = id => getComputedStyle(typeof id === 'string' ? document.getElementById(id) : id);
    const c = document.getElementById('question'); c.value = 'test'; c.dispatchEvent(new Event('input'));
    const barre = cs('formulaire').backgroundColor, bulle = document.querySelector('.message-vous');
    const r = { micro: ratio(cs('parler').color, barre), envoyer: ratio(cs('envoyer').color, cs('envoyer').backgroundColor),
      bulle: ratio(cs(bulle).color, cs(bulle).backgroundColor), reponse: ratio(cs(document.querySelector('.message-assistant .texte')).color, cs(document.body).backgroundColor) };
    c.value = ''; c.dispatchEvent(new Event('input'));
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * 100) / 100]));
  })()`);
  verifier(await js(`document.documentElement.dataset.theme === 'sombre'`) && Object.values(contrastes).every(v => v >= 4.5),
    'thème sombre : contrastes AA ' + JSON.stringify(contrastes));
  await js(`localStorage.removeItem('frugal-ai-theme'); delete document.documentElement.dataset.theme;`);

  // Langue automatique : celle du navigateur au premier lancement, puis celle des questions ; le choix manuel reste prioritaire.
  const { identifier: langueNav } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source:
    `Object.defineProperty(Navigator.prototype, 'language', { get: () => 'en-US', configurable: true });` });
  await js(`localStorage.removeItem('frugal-ai-langue')`);
  await cdp('Page.navigate', { url: URL_APP.replace('?lang=fr', '') });
  await attendre(300);
  await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`);
  const etatLangue = () => js(`({ lang: document.documentElement.lang, dir: document.documentElement.dir, reglages: document.getElementById('reglages').getAttribute('aria-label'),
    garde: localStorage.getItem('frugal-ai-langue'), coche: document.querySelector('input[name=langue]:checked')?.value })`);
  let lg = await etatLangue();
  verifier(lg.lang === 'en' && lg.reglages === 'Settings' && lg.coche === 'en' && lg.garde === null, 'premier lancement : langue du navigateur (en-US → anglais), rien de gardé');
  await taper('Est-ce que ça marche sans Internet ?');
  lg = await etatLangue();
  verifier(lg.lang === 'fr' && lg.reglages === 'Réglages' && lg.coche === 'fr' && lg.garde === null, 'question en français → interface en français (non gardé)');
  await taper('هل تُحفظ أسئلتي؟');
  lg = await etatLangue();
  verifier(lg.lang === 'ar' && lg.dir === 'rtl' && lg.reglages === 'الإعدادات', 'question en arabe → interface en arabe (rtl)');
  await taper('xyz');
  verifier((await etatLangue()).lang === 'ar', 'mot isolé ambigu (« xyz ») : la langue ne change pas');
  await js(`document.querySelector('[data-lang=en]').click()`);
  await taper('Est-ce que ça marche sans Internet ?');
  lg = await etatLangue();
  verifier(lg.lang === 'en' && lg.garde === 'en', 'choix manuel « English » gardé : une question en français ne change plus l’interface');
  await cdp('Page.reload');
  await attendre(300);
  await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`);
  verifier((await etatLangue()).lang === 'en', 'choix manuel gardé après rechargement');
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: langueNav });
  await js(`localStorage.removeItem('frugal-ai-langue')`);
  await cdp('Page.navigate', { url: URL_APP });
  await attendre(300);
  await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`);

  // Finitions : nouvelles couleurs partout, captures dans docs/ et README.
  const ancien = /#0B6B3A/i;
  verifier(!ancien.test(fs.readFileSync(path.join(RACINE, 'manifest.json'), 'utf8')) && !ancien.test(fs.readFileSync(path.join(RACINE, 'icon.svg'), 'utf8')),
    'manifest.json et icon.svg sans l’ancien vert #0B6B3A');
  const CAPTURES_DOC = ['bureau-fr-clair.png', 'bureau-ar-sombre.png', 'mobile-fr-clair.png', 'mobile-ar-clair.png'];
  const readme = fs.readFileSync(path.join(RACINE, 'README.md'), 'utf8');
  verifier(CAPTURES_DOC.every(f => fs.existsSync(path.join(RACINE, 'docs', 'captures', f)) && readme.includes('docs/captures/' + f)),
    'les 4 captures de docs/captures/ existent et sont dans le README');

  // Voix simulées : FR locale (écrite fr_FR comme sur Android) + FR distante, EN distante seulement, aucune AR.
  const { identifier } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    const fausses = [{ name: 'FR distante', lang: 'fr-FR', localService: false },
      { name: 'FR locale', lang: 'fr_FR', localService: true }, { name: 'EN distante', lang: 'en-US', localService: false }];
    speechSynthesis.getVoices = () => fausses;
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    speechSynthesis.speak = u => { window.__lu = { voix: u.voice && u.voice.name, langue: u.lang }; };` });
  await cdp('Page.reload');
  await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`);
  const visible = async (question, l) => {
    await js(`document.querySelector('[data-lang=${l}]').click()`);
    await demander(question);
    return js(`!document.querySelectorAll('.ecouter')[document.querySelectorAll('.ecouter').length - 1].hidden`);
  };
  verifier(await visible('sans internet', 'fr'), 'voix locale FR → bouton « 🔊 Lire » visible');
  await js(`[...document.querySelectorAll('.ecouter')].pop().click()`);
  verifier((await js(`JSON.stringify(window.__lu)`)) === JSON.stringify({ voix: 'FR locale', langue: 'fr-FR' }),
    'la voix locale est choisie avant la voix distante');
  verifier(!(await visible('without internet', 'en')), 'EN sans voix locale → bouton caché');
  verifier(!(await visible('بدون إنترنت', 'ar')), 'AR sans aucune voix → bouton caché');
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  await js(`document.querySelector('[data-lang=fr]').click()`);

  console.log('1 b. IA locale (faux Ollama lancé)');
  verifier(!(await js(`document.querySelector('.statut').title.includes('IA locale')`)), 'Ollama arrêté : pas de « IA locale prête » (réponses BM25 ci-dessus)');
  await new Promise(ok => fauxOllama.listen(PORT_OLLAMA, '127.0.0.1', ok));
  await attendre(5200); // server.js garde l'état d'Ollama 5 s
  await cdp('Page.reload');
  await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`);
  verifier(await jusqua(`document.querySelector('.statut').title.includes('IA locale prête')`), '« IA locale prête » au survol de l’état');
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  verifier(r.attente, "indicateur « L'IA réfléchit… » pendant l'attente");
  verifier(r.badge === 'IA locale' && r.texte === 'Oui, même sans réseau.' && r.source?.includes('MDN'), `badge « IA locale » + source de la fiche citée (${r.duree})`);
  verifier(r.memoire === '1,2 Go (modèle Ollama)' && r.titre.includes('Moteur : Ollama, sur cet ordinateur') && /Données envoyées : \d+ octets/.test(r.titre),
    `mémoire du modèle (via /api/ps d'Ollama) : « ${r.memoire} » ; survol : moteur Ollama, octets envoyés`);
  await capture('5-ia-locale.png');
  const recues = faux.questions;
  r = await demanderEtAttendre('bonjour');
  verifier(r.badge === 'Local' && r.texte.startsWith('Bonjour') && faux.questions === recues, 'salutation : réponse du classifieur, Ollama non appelé');
  r = await demanderEtAttendre('Quelle est la capitale du Japon ?');
  verifier(r.badge === 'Hors sujet' && faux.questions === recues, 'hors sujet : Ollama non appelé');
  faux.reponse = 'JE_NE_SAIS_PAS';
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  verifier(r.badge === 'Local' && /^Oui/.test(r.texte) && r.source?.includes('MDN'), 'JE_NE_SAIS_PAS → réponse classifieur + BM25');
  faux.reponse = 'Trop lent. [k02]'; faux.lenteur = 16000;
  r = await demanderEtAttendre('Mes questions sont-elles enregistrées ?');
  verifier(r.badge === 'Local' && r.source, `délai dépassé (15 s) → réponse classifieur + BM25 (${r.duree})`);
  faux.lenteur = 600; faux.reponse = 'Oui. [k02]';
  fauxOllama.close(); fauxOllama.closeAllConnections();
  await attendre(5200);
  r = await demanderEtAttendre('Ça fonctionne en mode avion ?');
  verifier(r.badge === 'Local' && /^Oui/.test(r.texte), 'Ollama arrêté en cours de route → réponse BM25, sans erreur visible');
  verifier(await js(`(() => { const c = document.getElementById('question'); c.value = 'test'; c.dispatchEvent(new Event('input'));
    const ok = !document.querySelector('.message-attente') && !document.getElementById('envoyer').disabled;
    c.value = ''; c.dispatchEvent(new Event('input')); return ok; })()`), "plus d'indicateur, bouton Envoyer de nouveau actif");

  console.log('1 c. En ligne (faux Gemini lancé, faux Ollama relancé)');
  await new Promise(ok => fauxOllama.listen(PORT_OLLAMA, '127.0.0.1', ok));
  await new Promise(ok => fauxGemini.listen(PORT_GEMINI, '127.0.0.1', ok));
  await attendre(5200); // état d'Ollama gardé 5 s par le serveur
  const recharger = async () => { await cdp('Page.reload'); await attendre(300); await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`); };
  await recharger();
  verifier(await jusqua(`document.getElementById('reseau').textContent === 'En ligne · Gemini prêt' && document.querySelector('.statut').classList.contains('statut-pret')`),
    'état « En ligne · Gemini prêt » (point vert)');
  let gq = gem.questions, oq = faux.questions;
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  const point = await js(`getComputedStyle([...document.querySelectorAll('.message-assistant')].pop().querySelector('.mode'), '::before').backgroundColor`);
  verifier(r.badge === 'En ligne' && r.texte === 'En ligne, oui : même sans réseau.' && r.source?.includes('MDN') && gem.questions === gq + 1 && faux.questions === oq,
    `réponse en ligne : point « En ligne » + source de la fiche, Ollama non appelé (${r.duree})`);
  verifier(point === 'rgb(16, 163, 127)', 'point « En ligne » à la couleur d’accent #10A37F');
  verifier(r.memoire === "0 Mo sur l'appareil (calcul chez Google)" && r.titre.includes('Moteur : Gemini (Google), en ligne') && /Données envoyées : \d+ octets/.test(r.titre),
    `mémoire en ligne : « ${r.memoire} » ; survol : moteur Gemini, octets envoyés`);
  await capture('9-en-ligne.png');
  gq = gem.questions; oq = faux.questions;
  consoleInfos.length = 0;
  for (const q of ['bonjour', 'merci', "t'es nul", 'tu me connais ?', 'comment vas-tu ?', 'quel temps fait-il ?']) await demanderEtAttendre(q);
  await attendre(50);
  const nonEnvoyees = consoleInfos.filter(x => /: pas envoyée à Gemini ni à Ollama → réponse locale/.test(x)).length;
  verifier(nonEnvoyees === 6, `console : « intention : pas envoyée à Gemini… » pour chacune (${nonEnvoyees}/6)`);
  verifier(gem.questions === gq && faux.questions === oq, 'salutation, merci, insulte, vie privée, comment vas-tu, hors sujet : jamais envoyés à Gemini ni à Ollama');
  gem.reponse = 'JE_NE_SAIS_PAS';
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  verifier(r.badge === 'IA locale' && r.texte === 'Oui. [k02]'.replace(' [k02]', ''), 'Gemini : JE_NE_SAIS_PAS → Ollama répond');
  const journalMoteurs = consoleInfos.filter(x => x.includes('moteurs (fiches')).pop() || '';
  console.log('    console :', journalMoteurs);
  verifier(/gemini → pas de réponse sûre \(\d+ ms\) · ollama → k02 \(\d+ ms\)/.test(journalMoteurs), 'console : moteurs essayés et résultat de chacun');
  gem.reponse = 'En ligne, oui : même sans réseau. [k02]'; gem.code = 500;
  await recharger();
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  verifier(r.badge === 'IA locale' && !/erreur|error|Google/i.test(r.texte), 'Gemini en erreur → Ollama, sans message d’erreur');
  gem.code = 200; gem.lenteur = 2500;
  fauxOllama.close(); fauxOllama.closeAllConnections();
  await attendre(5200);
  await recharger();
  gq = gem.questions;
  r = await demanderEtAttendre('Mes questions sont-elles enregistrées ?');
  verifier(gem.questions === gq + 1 && r.badge === 'Local' && r.source, `Gemini trop lent (délai de 1,5 s pour le test) et Ollama arrêté → classifieur + BM25 (${r.duree})`);
  gem.lenteur = 0;
  // Interrupteur « Utiliser l'IA en ligne » (menu ⚙️) : refus gardé dans localStorage.
  await recharger();
  verifier(await js(`(() => { const i = document.getElementById('en-ligne'); return i.checked && i.getAttribute('role') === 'switch' && !!document.querySelector('label[for="en-ligne"]').textContent; })()`),
    'interrupteur « Utiliser l’IA en ligne » activé par défaut (role="switch", avec label)');
  await js(`document.getElementById('reglages').click()`);
  verifier(await js(`(() => { const i = document.getElementById('en-ligne'); return i.getClientRects().length > 0 && !!i.closest('#panneau-reglages'); })()`), 'interrupteur visible dans le menu ⚙️');
  await js(`document.getElementById('en-ligne').click()`);
  verifier(await js(`document.getElementById('reseau').textContent === 'En ligne · IA en ligne désactivée'`), 'état « En ligne · IA en ligne désactivée »');
  await js(`document.body.click()`);
  gq = gem.questions;
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  verifier(gem.questions === gq && r.badge === 'Local' && !(await js(`document.getElementById('reseau').textContent.includes('Gemini prêt')`)),
    'interrupteur désactivé : rien n’est envoyé à Gemini, réponse locale');
  await recharger();
  verifier(await js(`!document.getElementById('en-ligne').checked && localStorage.getItem('frugal-ai-en-ligne') === 'non'`), 'refus gardé après rechargement (frugal-ai-en-ligne = non)');
  await js(`document.getElementById('en-ligne').click()`);
  verifier(await js(`document.getElementById('en-ligne').checked && localStorage.getItem('frugal-ai-en-ligne') === null`), 'réactivé d’un clic');
  const fuite = await js(`(async () => [document.documentElement.outerHTML, JSON.stringify(localStorage), await (await fetch('api/etat')).text(),
    ...(await Promise.all(['app.js', 'sw.js', 'index.html'].map(f => fetch(f).then(r => r.text()))))].some(t => t.includes(${JSON.stringify(CLE)})))()`);
  verifier(!fuite && [...gem.cles].every(c => c === CLE), 'clé jamais dans la page, le stockage, /api/etat ni les fichiers servis ; envoyée seulement au faux Gemini');
  fauxGemini.close(); fauxGemini.closeAllConnections();

  verifier(/default-src 'self'/.test(csp || ''), 'en-tête Content-Security-Policy envoyé');
  verifier(violations.length === 0, 'aucune violation de CSP' + (violations.length ? ' : ' + violations[0] : ''));

  console.log('2. Serveur arrêté (équivalent du mode avion)');
  serveur.kill(); await attendre(300);
  requetes.length = 0;
  await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await cdp('Page.reload');
  verifier(await jusqua(`document.readyState === 'complete' && !document.getElementById('question').disabled`), 'la page recharge depuis le cache');
  verifier(await jusqua(`document.getElementById('reseau').textContent === 'Hors ligne'`), 'état « Hors ligne » (navigator.onLine faux)');
  r = await demander('asistant hors lign');
  verifier(/^Oui/.test(r.texte), `réponse hors ligne malgré les fautes (${r.duree})`);
  // Salutations tapées dans le vrai champ, hors ligne, interface en français.
  const SALUT = { fr: 'Bonjour !', en: 'Hello!', ar: 'مرحبا!' };
  for (const q of ['hello', 'helo', 'bonjour', 'bjr', 'السلام عليكم', 'لسلام عليكم', 'سلام', 'مرحبا']) {
    consoleInfos.length = 0;
    r = await taper(q);
    await attendre(50);
    console.log(`    « ${q} » → [${r.badge}] ${r.texte.slice(0, 60)}… (${r.duree})`);
    console.log(`      console : ${consoleInfos.join(' | ') || '(rien)'}`);
    verifier(Object.values(SALUT).some(d => r.texte.startsWith(d)) && !r.source, `« ${q} » → salutation`);
  }
  for (const [q, debut, badge] of [['merci', 'Avec plaisir', 'Local'], ['quel temps fait-il ?', 'Je ne peux répondre', 'Hors sujet']]) {
    r = await taper(q);
    verifier(r.texte.startsWith(debut) && r.badge === badge && !r.source, `« ${q} » → « ${debut}… »`);
  }
  // Intentions ajoutées : insultes, vie privée, comment vas-tu, et « oui » juste après « هل لديك سؤال آخر؟ ».
  console.log('    — 6 phrases demandées, tapées dans le vrai champ, hors ligne :');
  const montrer = (q, r) => console.log(`    « ${q} » → [${r.badge}] ${r.texte}${r.source ? ' — ' + r.source : ''}`);
  for (const q of ['تبا لك', "t'es nul", 'you are stupid']) {
    r = await taper(q); montrer(q, r);
    verifier(/agacé|frustrated|منزعجا/.test(r.texte) && !/Bonjour|Hello|مرحبا/.test(r.texte), `« ${q} » → réponse calme, pas une salutation`);
  }
  r = await taper('شكرا'); montrer('شكرا', r);
  verifier(r.texte.endsWith('هل لديك سؤال آخر؟'), 'merci en arabe → « هل لديك سؤال آخر؟ »');
  r = await taper('oui'); montrer('oui', r);
  const exemples = await js(`[...[...document.querySelectorAll('.message-assistant')].pop().querySelectorAll('.suggestions button')].map(b => b.textContent)`);
  const titreEx = await js(`[...document.querySelectorAll('.message-assistant')].pop().querySelector('.proposer')?.textContent`);
  console.log(`      ${titreEx} ${exemples.join(' · ')}`);
  verifier(r.texte === 'Je vous écoute. Posez votre question.' && exemples.length === 3 && titreEx === 'Par exemple :', '« oui » → « Je vous écoute » + 3 suggestions');
  r = await taper('انت تعرفني'); montrer('انت تعرفني', r);
  verifier(r.texte.startsWith('لا أعرف هويتك') && r.source?.includes('RGPD'), '« انت تعرفني » → vie privée, avec source');
  r = await taper('how are you'); montrer('how are you', r);
  verifier(r.texte.startsWith("I'm doing well"), '« how are you » → comment vas-tu');
  await capture('6-intentions.png');
  await capture('4-conversation.png');
  // Seule exception : /api/etat (jamais en cache) échoue en silence, et l'assistant reste en classifieur + BM25.
  const reseau = requetes.filter(x => !x.sw && !x.url.endsWith('/api/etat'));
  verifier(reseau.length === 0, `aucune requête hors cache sauf /api/etat (${requetes.filter(x => x.sw).length} fichiers servis par le service worker)` +
    (reseau.length ? ' : ' + reseau.map(x => x.url).join(', ') : ''));
  await capture('3-hors-ligne.png');
} catch (e) {
  console.error('Erreur :', e.message); echecs++;
} finally {
  try { ws?.close(); } catch (e) { /* déjà fermé */ }
  nav.kill(); serveur.kill(); fauxOllama.close(); fauxGemini.close();
  await attendre(500);
  try { fs.rmSync(profil, { recursive: true, force: true }); } catch (e) { /* fichiers encore verrouillés */ }
}
console.log(echecs ? `\n${echecs} échec(s)` : '\nTout est vert. Captures dans tests/captures/');
process.exit(echecs ? 1 : 0);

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
      source: m.querySelector('.source')?.textContent || null, duree: m.querySelector('.duree').textContent };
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
      source: m.querySelector('.source')?.textContent || null, duree: m.querySelector('.duree').textContent };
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
      source: m.querySelector('.source')?.textContent || null, duree: m.querySelector('.duree').textContent };
  })()`);
  return { ...r, attente };
}
async function touche(key, shift = false) {
  const p = { key, code: key, windowsVirtualKeyCode: key === 'Tab' ? 9 : 13, modifiers: shift ? 8 : 0 };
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
  verifier(await jusqua(`document.getElementById('reseau').textContent.includes('Disponible hors ligne')`),
    'service worker prêt : « Disponible hors ligne »');
  const { installabilityErrors: erreursPWA } = await cdp('Page.getInstallabilityErrors');
  verifier(erreursPWA.length === 0, 'installable selon le navigateur' + (erreursPWA.length ? ' : ' + JSON.stringify(erreursPWA) : ''));
  const icones = await js(`Promise.all(['icon-192.png', 'icon-512.png'].map(f => new Promise(ok => {
    const i = new Image(); i.onload = () => ok(i.naturalWidth); i.onerror = () => ok(0); i.src = f; })))`);
  verifier(icones.join() === '192,512', 'icônes PNG 192 et 512 px chargées');
  let r = await demander('Est-ce que ça marche sans Internet ?');
  verifier(r.badge === 'Hors ligne' && /^Oui/.test(r.texte) && r.source?.includes('MDN'), `réponse FR sourcée (${r.duree})`);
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
  for (let i = 0; i < 10; i++) {
    await touche('Tab');
    ordre.push(await js(`(e => e.id || e.dataset.lang || e.className || e.textContent.slice(0, 20))(document.activeElement)`));
  }
  verifier(ordre[0] === 'saut' && ordre.slice(1, 5).join() === 'fr,en,ar,theme' && ordre.includes('question'), 'ordre clavier : ' + ordre.join(' → '));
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

  // Thème clair / sombre (theme.js + bouton dans l'en-tête)
  const FONDS = { clair: 'rgb(255, 255, 255)', sombre: 'rgb(33, 33, 33)' };
  const etatTheme = () => js(`(() => { const b = document.getElementById('theme');
    return { theme: document.documentElement.dataset.theme || '', fond: getComputedStyle(document.body).backgroundColor,
      label: b.getAttribute('aria-label'), titre: b.title, presse: b.getAttribute('aria-pressed') }; })()`);
  verifier(await js(`(() => { const b = document.getElementById('theme'), r = b && b.getBoundingClientRect();
    return !!b && r.width >= 40 && r.height >= 40 && !b.textContent.trim() && b.querySelectorAll('svg').length === 1; })()`),
    'bouton thème : icône seule, 40 × 40 px au moins');
  let t0 = await etatTheme();
  const initial = t0.fond === FONDS.sombre ? 'sombre' : 'clair', autre = initial === 'sombre' ? 'clair' : 'sombre';
  await js(`document.getElementById('theme').click()`);
  let t1 = await etatTheme();
  verifier(t1.theme === autre && t1.fond === FONDS[autre], `clic : data-theme="${autre}", fond ${t0.fond} → ${t1.fond}`);
  const libelleAttendu = { fr: ['Passer en thème sombre', 'Passer en thème clair'], en: ['Switch to dark theme', 'Switch to light theme'],
    ar: ['التبديل إلى الوضع الداكن', 'التبديل إلى الوضع الفاتح'] };
  const libellesTheme = [];
  for (const l of ['fr', 'en', 'ar']) {
    await js(`document.querySelector('[data-lang=${l}]').click()`);
    for (let k = 0; k < 2; k++) {
      const e = await etatTheme(), sombre = e.theme === 'sombre';
      libellesTheme.push(e.label === libelleAttendu[l][sombre ? 1 : 0] && e.titre === e.label && e.presse === String(sombre));
      await js(`document.getElementById('theme').click()`);
    }
  }
  await js(`document.querySelector('[data-lang=fr]').click()`);
  verifier(libellesTheme.length === 6 && libellesTheme.every(Boolean), 'aria-label, title et aria-pressed du bouton thème corrects en FR, EN, AR, dans les deux thèmes');
  // Choix gardé après rechargement, appliqué avant le premier affichage (avant même que <body> existe).
  // Les 6 clics ci-dessus ramènent au thème « autre ».
  const { identifier: espion } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `new MutationObserver((m, o) => {
    if (document.body) { window.__themeAvantBody = document.documentElement.dataset.theme || ''; o.disconnect(); } }).observe(document, { childList: true, subtree: true });` });
  await cdp('Page.reload');
  await attendre(300);
  await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`);
  const recharge = await js(`({ avantBody: window.__themeAvantBody, garde: localStorage.getItem('frugal-ai-theme'),
    fond: getComputedStyle(document.body).backgroundColor, tete: !!document.querySelector('head > script[src="theme.js"]:not([defer]):not([async])') })`);
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: espion });
  verifier(recharge.garde === autre && recharge.avantBody === autre && recharge.fond === FONDS[autre] && recharge.tete,
    `après rechargement : thème « ${autre} » gardé (frugal-ai-theme), appliqué avant <body> par theme.js dans <head> sans defer`);
  // Clavier : Tab depuis le bouton AR, puis Entrée.
  await js(`document.querySelector('[data-lang=ar]').focus()`);
  await touche('Tab');
  const focusTheme = await js(`document.activeElement.id === 'theme' && getComputedStyle(document.activeElement).outlineStyle !== 'none'`);
  await touche('Enter');
  t1 = await etatTheme();
  verifier(focusTheme && t1.theme === initial && t1.fond === FONDS[initial], 'clavier : Tab jusqu’au bouton thème (focus visible), Entrée → thème changé');
  // Sombre forcé : micro, Envoyer et bulles lisibles (AA).
  if (t1.theme !== 'sombre') await js(`document.getElementById('theme').click()`);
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
  verifier(!(await js(`document.getElementById('reseau').textContent.includes('IA locale')`)), 'Ollama arrêté : pas de « IA locale prête » (réponses BM25 ci-dessus)');
  await new Promise(ok => fauxOllama.listen(PORT_OLLAMA, '127.0.0.1', ok));
  await attendre(5200); // server.js garde l'état d'Ollama 5 s
  await cdp('Page.reload');
  await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`);
  verifier(await jusqua(`document.getElementById('reseau').textContent.includes('IA locale prête')`), 'statut « IA locale prête »');
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  verifier(r.attente, "indicateur « L'IA réfléchit… » pendant l'attente");
  verifier(r.badge === 'IA locale' && r.texte === 'Oui, même sans réseau.' && r.source?.includes('MDN'), `badge « IA locale » + source de la fiche citée (${r.duree})`);
  await capture('5-ia-locale.png');
  const recues = faux.questions;
  r = await demanderEtAttendre('bonjour');
  verifier(r.badge === 'Hors ligne' && r.texte.startsWith('Bonjour') && faux.questions === recues, 'salutation : réponse du classifieur, Ollama non appelé');
  r = await demanderEtAttendre('Quelle est la capitale du Japon ?');
  verifier(r.badge === 'Hors sujet' && faux.questions === recues, 'hors sujet : Ollama non appelé');
  faux.reponse = 'JE_NE_SAIS_PAS';
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  verifier(r.badge === 'Hors ligne' && /^Oui/.test(r.texte) && r.source?.includes('MDN'), 'JE_NE_SAIS_PAS → réponse classifieur + BM25');
  faux.reponse = 'Trop lent. [k02]'; faux.lenteur = 16000;
  r = await demanderEtAttendre('Mes questions sont-elles enregistrées ?');
  verifier(r.badge === 'Hors ligne' && r.source, `délai dépassé (15 s) → réponse classifieur + BM25 (${r.duree})`);
  faux.lenteur = 600; faux.reponse = 'Oui. [k02]';
  fauxOllama.close(); fauxOllama.closeAllConnections();
  await attendre(5200);
  r = await demanderEtAttendre('Ça fonctionne en mode avion ?');
  verifier(r.badge === 'Hors ligne' && /^Oui/.test(r.texte), 'Ollama arrêté en cours de route → réponse BM25, sans erreur visible');
  verifier(await js(`(() => { const c = document.getElementById('question'); c.value = 'test'; c.dispatchEvent(new Event('input'));
    const ok = !document.querySelector('.message-attente') && !document.getElementById('envoyer').disabled;
    c.value = ''; c.dispatchEvent(new Event('input')); return ok; })()`), "plus d'indicateur, bouton Envoyer de nouveau actif");

  console.log('1 c. En ligne (faux Gemini lancé, faux Ollama relancé)');
  await new Promise(ok => fauxOllama.listen(PORT_OLLAMA, '127.0.0.1', ok));
  await new Promise(ok => fauxGemini.listen(PORT_GEMINI, '127.0.0.1', ok));
  await attendre(5200); // état d'Ollama gardé 5 s par le serveur
  const recharger = async () => { await cdp('Page.reload'); await attendre(300); await jusqua(`!!document.getElementById('question') && !document.getElementById('question').disabled`); };
  await recharger();
  verifier(await jusqua(`document.getElementById('reseau').textContent.includes('IA en ligne prête')`), 'statut « IA en ligne prête »');
  let gq = gem.questions, oq = faux.questions;
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  const point = await js(`getComputedStyle([...document.querySelectorAll('.message-assistant')].pop().querySelector('.mode'), '::before').backgroundColor`);
  verifier(r.badge === 'En ligne' && r.texte === 'En ligne, oui : même sans réseau.' && r.source?.includes('MDN') && gem.questions === gq + 1 && faux.questions === oq,
    `réponse en ligne : point « En ligne » + source de la fiche, Ollama non appelé (${r.duree})`);
  verifier(point === 'rgb(16, 163, 127)', 'point « En ligne » à la couleur d’accent #10A37F');
  await capture('9-en-ligne.png');
  gq = gem.questions; oq = faux.questions;
  for (const q of ['bonjour', 'merci', "t'es nul", 'tu me connais ?', 'comment vas-tu ?', 'quel temps fait-il ?']) await demanderEtAttendre(q);
  verifier(gem.questions === gq && faux.questions === oq, 'salutation, merci, insulte, vie privée, comment vas-tu, hors sujet : jamais envoyés à Gemini ni à Ollama');
  gem.reponse = 'JE_NE_SAIS_PAS';
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  verifier(r.badge === 'IA locale' && r.texte === 'Oui. [k02]'.replace(' [k02]', ''), 'Gemini : JE_NE_SAIS_PAS → Ollama répond');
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
  verifier(gem.questions === gq + 1 && r.badge === 'Hors ligne' && r.source, `Gemini trop lent (délai de 1,5 s pour le test) et Ollama arrêté → classifieur + BM25 (${r.duree})`);
  gem.lenteur = 0;
  // Interrupteur « Utiliser l'IA en ligne » (dans l'aide) : refus gardé dans localStorage.
  await recharger();
  verifier(await js(`(() => { const i = document.getElementById('en-ligne'); return i.checked && i.getAttribute('role') === 'switch' && !!document.querySelector('label[for="en-ligne"]').textContent; })()`),
    'interrupteur « Utiliser l’IA en ligne » activé par défaut (role="switch", avec label)');
  await js(`(() => { document.querySelector('.aide-voix').open = true; document.getElementById('en-ligne').click(); })()`);
  gq = gem.questions;
  r = await demanderEtAttendre('Est-ce que ça marche sans Internet ?');
  verifier(gem.questions === gq && r.badge === 'Hors ligne' && !(await js(`document.getElementById('reseau').textContent.includes('IA en ligne')`)),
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
  verifier(await jusqua(`document.getElementById('reseau').textContent.includes('coupé')`), 'statut « Réseau : coupé »');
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
  for (const [q, debut, badge] of [['merci', 'Avec plaisir', 'Hors ligne'], ['quel temps fait-il ?', 'Je ne peux répondre', 'Hors sujet']]) {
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

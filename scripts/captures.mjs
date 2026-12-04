// Captures de l'interface : bureau (1280 px) et mobile (360 px), FR et AR, thème clair et sombre.
// Lancer : node scripts/captures.mjs [préfixe]   → tests/captures/<préfixe>-<bureau|mobile>-<fr|ar>-<clair|sombre>.png
// Chaque capture montre une conversation : une réponse sourcée, puis une question inconnue (« pas sûr » + suggestions).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ICI = import.meta.dirname, RACINE = path.resolve(ICI, '..');
const PORT = 8766, DEBUG = 9335, PREFIXE = process.argv[2] || 'design';
const CAPTURES = path.join(RACINE, 'tests', 'captures');
const NAV = process.env.NAVIGATEUR || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(p => fs.existsSync(p));
if (!NAV) { console.error('Aucun navigateur trouvé : définissez NAVIGATEUR'); process.exit(1); }
const attendre = ms => new Promise(r => setTimeout(r, ms));

fs.mkdirSync(CAPTURES, { recursive: true });
const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'frugal-design-'));
// OLLAMA_URL vers un port fermé : le mode IA locale reste éteint, comme sur un téléphone.
const serveur = spawn(process.execPath, ['server.js'], { cwd: RACINE, env: { ...process.env, FICHIER_ENV: 'aucun', GEMINI_API_KEY: 'aucune', GEMINI_URL: 'http://127.0.0.1:9', PORT, OLLAMA_URL: 'http://127.0.0.1:11498' } });
const nav = spawn(NAV, ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profil}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const fin = code => { nav.kill(); serveur.kill(); setTimeout(() => { try { fs.rmSync(profil, { recursive: true, force: true }); } catch (e) { /* verrouillé */ } process.exit(code); }, 800); };
setTimeout(() => { console.error('✗ délai dépassé (3 min)'); fin(2); }, 180000);

let ws, id = 0;
const enAttente = new Map();
for (let i = 0; i < 50 && !ws; i++) {
  try {
    const page = (await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json()).find(p => p.type === 'page');
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  } catch (e) { /* le navigateur démarre */ }
  if (!ws) await attendre(200);
}
if (!ws) { console.error('le navigateur ne répond pas'); fin(1); }
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && enAttente.has(m.id)) { enAttente.get(m.id)(m); enAttente.delete(m.id); } };
if (ws.readyState !== WebSocket.OPEN) await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
const cdp = (method, params = {}) => new Promise((ok, ko) => {
  const n = ++id; enAttente.set(n, m => (m.error ? ko(new Error(method + ': ' + m.error.message)) : ok(m.result)));
  ws.send(JSON.stringify({ id: n, method, params }));
});
const js = async expression => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
const jusqua = async (expression, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await js(expression)) return true; await attendre(100); } return false; };

const QUESTIONS = { fr: ['Est-ce que ça marche sans Internet ?', 'xyz'], ar: ['هل تُحفظ أسئلتي؟', 'ققق ققق'] };
const ECRANS = { bureau: { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, mobile: { width: 360, height: 740, deviceScaleFactor: 2, mobile: true } };

await cdp('Page.enable');
for (const [ecran, taille] of Object.entries(ECRANS)) {
  await cdp('Emulation.setDeviceMetricsOverride', taille);
  for (const theme of ['clair', 'sombre']) {
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme === 'clair' ? 'light' : 'dark' }] });
    for (const langue of ['fr', 'ar']) {
      await cdp('Page.navigate', { url: `http://localhost:${PORT}/?lang=${langue}` });
      await attendre(300);
      await jusqua(`!document.getElementById('question').disabled`);
      for (const q of QUESTIONS[langue]) {
        const avant = await js(`document.querySelectorAll('.message-assistant').length`);
        await js(`(() => { const c = document.getElementById('question'); c.value = ${JSON.stringify(q)}; document.getElementById('formulaire').requestSubmit(); })()`);
        await jusqua(`document.querySelectorAll('.message-assistant').length > ${avant}`);
      }
      // Le champ montre un début de question, pour voir la barre de saisie remplie.
      await js(`(() => { const c = document.getElementById('question'); c.value = ${JSON.stringify(langue === 'fr' ? 'Comment installer' : 'كيف أثبت')}; c.dispatchEvent(new Event('input')); c.blur(); window.scrollTo(0, document.body.scrollHeight); })()`);
      await attendre(300);
      const debord = await js(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
      if (debord > 0) { console.error(`  ✗ ${ecran} ${langue} ${theme} : la page déborde de ${debord} px à l'horizontale`); process.exitCode = 1; }
      const nom = `${PREFIXE}-${ecran}-${langue}-${theme}.png`;
      const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(CAPTURES, nom), Buffer.from(data, 'base64'));
      console.log('  ' + nom);
      if (ecran === 'bureau' && theme === 'clair' && langue === 'fr') { // menu ⚙️ ouvert
        await js(`document.getElementById('reglages').click()`);
        await attendre(200);
        const { data: d2 } = await cdp('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(CAPTURES, `${PREFIXE}-bureau-fr-reglages.png`), Buffer.from(d2, 'base64'));
        console.log(`  ${PREFIXE}-bureau-fr-reglages.png`);
      }
    }
  }
}
ws.close();
fin(process.exitCode || 0);

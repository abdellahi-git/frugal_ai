// Tests de /api/etat et /api/ask avec un faux Ollama et un faux Gemini locaux (aucun modèle, aucune vraie clé). Lancer : node --test
// Le serveur est toujours lancé avec FICHIER_ENV=aucun : il ne lit jamais le vrai .env.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

const RACINE = path.resolve(__dirname, '..');
let reponseFausse = 'Oui, ça marche sans Internet. [k02]', lenteur = 0, recu = null;

// Faux Ollama : /api/tags liste le modèle, /api/ps sa mémoire, /api/chat renvoie reponseFausse.
const faux = http.createServer((req, res) => {
  let corps = '';
  req.on('data', m => { corps += m; });
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'qwen2.5:1.5b' }] }));
    if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [{ name: 'qwen2.5:1.5b', model: 'qwen2.5:1.5b', size: 1288490188 }] }));
    const c = JSON.parse(corps || '{}');
    if (!c.messages.length) return res.end('{}'); // préchauffage
    recu = c;
    setTimeout(() => res.end(JSON.stringify({ message: { content: reponseFausse } })), lenteur);
  });
});

function demarrer(env) {
  return new Promise((ok, ko) => {
    const base = { ...process.env, FICHIER_ENV: 'aucun' };
    delete base.GEMINI_API_KEY; delete base.GEMINI_URL; delete base.GEMINI_MODEL;
    const p = spawn(process.execPath, ['server.js'], { cwd: RACINE, env: { ...base, ...env } });
    let sortie = '';
    p.stdout.on('data', d => { sortie += d; if (sortie.includes('http://localhost')) ok({ p, sortie: () => sortie }); });
    p.stderr.on('data', d => { sortie += d; });
    p.on('exit', () => ko(new Error(sortie)));
  });
}
const poser = (port, corps) => fetch(`http://localhost:${port}/api/ask`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps)
});
const QUESTION = { question: 'Ça marche sans Internet ?', langue: 'fr', passages: ['k02', 'k50', 'k19'] };

test('mode IA générative locale (faux Ollama)', async (t) => {
  await new Promise(ok => faux.listen(0, '127.0.0.1', ok));
  const srv = await demarrer({ PORT: 8771, OLLAMA_URL: `http://127.0.0.1:${faux.address().port}`, OLLAMA_DELAI: 800 });
  t.after(() => { srv.p.kill(); faux.close(); });

  await t.test('/api/etat : Ollama disponible', async () => {
    const r = await (await fetch('http://localhost:8771/api/etat')).json();
    assert.deepStrictEqual(r, { ollama: true, modele: 'qwen2.5:1.5b', gemini: false, modeleGemini: null });
  });

  await t.test('/api/ask : réponse, fiche citée, source relue côté serveur', async () => {
    const rep = await poser(8771, QUESTION);
    assert.strictEqual(rep.headers.get('cache-control'), 'no-store');
    const r = await rep.json();
    assert.strictEqual(r.statut, 'ok');
    assert.strictEqual(r.texte, 'Oui, ça marche sans Internet.');
    assert.strictEqual(r.id, 'k02');
    assert.match(r.source, /MDN/);
    assert.strictEqual(r.moteur, 'ollama');
    assert.strictEqual(r.memoire, 1288490188, 'mémoire du modèle lue dans /api/ps');
    assert.strictEqual(recu.options.temperature, 0.2);
    assert.strictEqual(recu.options.num_predict, 200);
    assert.strictEqual(recu.keep_alive, '10m');
    assert.strictEqual(recu.stream, false);
    assert.match(recu.messages[0].content, /Réponds en français, en 3 phrases maximum/);
    assert.match(recu.messages[1].content, /\[k02\] Oui, l'assistant fonctionne sans Internet/);
  });

  await t.test('passages inconnus ou intentions : jamais envoyés au modèle', async () => {
    recu = null;
    const r = await (await poser(8771, { ...QUESTION, passages: ['salutation', 'zzz'] })).json();
    assert.strictEqual(r.statut, 'inconnu');
    assert.strictEqual(recu, null);
  });

  for (const [texte, cas] of [['JE_NE_SAIS_PAS', 'JE_NE_SAIS_PAS'], ['Je ne sais pas.', 'refus libre'],
    ["I don't know.", 'refus anglais'], ['Tokyo est la capitale.', 'aucune fiche citée'],
    ['Tokyo. [k99]', 'fiche citée absente des passages']]) {
    await t.test(`${cas} → inconnu (l'appli garde la réponse BM25)`, async () => {
      reponseFausse = texte;
      assert.strictEqual((await (await poser(8771, QUESTION)).json()).statut, 'inconnu');
    });
  }

  await t.test('délai dépassé → 504', async () => {
    reponseFausse = 'Trop tard. [k02]'; lenteur = 1500;
    const rep = await poser(8771, QUESTION);
    assert.strictEqual(rep.status, 504);
    lenteur = 0;
  });

  await t.test('requêtes invalides → 400', async () => {
    for (const corps of [{}, { ...QUESTION, langue: 'de' }, { ...QUESTION, question: 'x'.repeat(301) }, { ...QUESTION, passages: [] }]) {
      assert.strictEqual((await poser(8771, corps)).status, 400);
    }
  });

  await t.test('aucune question écrite dans la console du serveur', () => {
    assert.ok(!srv.sortie().includes('Internet ?'));
    assert.match(srv.sortie(), /chargé en mémoire/);
  });
});

test('Ollama arrêté : /api/etat le dit, /api/ask échoue proprement', async (t) => {
  const srv = await demarrer({ PORT: 8772, OLLAMA_URL: 'http://127.0.0.1:9' });
  t.after(() => srv.p.kill());
  assert.deepStrictEqual(await (await fetch('http://localhost:8772/api/etat')).json(), { ollama: false, modele: 'qwen2.5:1.5b', gemini: false, modeleGemini: null });
  assert.strictEqual((await poser(8772, QUESTION)).status, 502);
  assert.match(srv.sortie(), /Ollama absent/);
});

test('OLLAMA_URL distante refusée : Ollama reste joint en local', async (t) => {
  const srv = await demarrer({ PORT: 8773, OLLAMA_URL: 'http://exemple.org:11434' });
  t.after(() => srv.p.kill());
  assert.match(srv.sortie(), /doit être une adresse locale/);
});

/* ---------- Mode en ligne : faux Gemini (jamais la vraie clé) ---------- */

const CLE = 'CLE-FACTICE-0123456789-abcdefghij-NE-PAS-DIVULGUER';
const gem = { reponse: 'Oui, même sans réseau. [k02]', code: 200, lenteur: 0, recu: null, chemin: '', cles: new Set(), appels: 0 };
const fauxGemini = http.createServer((req, res) => {
  let corps = '';
  req.on('data', m => { corps += m; });
  req.on('end', () => {
    gem.cles.add(req.headers['x-goog-api-key']);
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET') return res.end(JSON.stringify({ name: 'models/gemini-3.5-flash-lite' }));
    gem.appels++; gem.recu = JSON.parse(corps); gem.chemin = req.url;
    setTimeout(() => {
      // Une vraie erreur de Google contient un message détaillé : il ne doit jamais arriver au navigateur.
      if (gem.code !== 200) { res.statusCode = gem.code; return res.end(JSON.stringify({ error: { message: 'Message brut de Google : API key ' + CLE + ' not valid' } })); }
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: gem.reponse }] } }] }));
    }, gem.lenteur);
  });
});
const ENV_GEMINI = () => ({ GEMINI_API_KEY: CLE, GEMINI_URL: `http://127.0.0.1:${fauxGemini.address().port}`, GEMINI_DELAI: 800, OLLAMA_URL: 'http://127.0.0.1:9' });

test('mode en ligne (faux Gemini)', async (t) => {
  await new Promise(ok => fauxGemini.listen(0, '127.0.0.1', ok));
  const srv = await demarrer({ PORT: 8774, ...ENV_GEMINI() });
  t.after(() => { srv.p.kill(); });
  const brut = [];
  const poserG = async corps => { const rep = await poser(8774, { ...QUESTION, moteur: 'gemini', ...corps }); const texte = await rep.text(); brut.push(texte); return { status: rep.status, r: JSON.parse(texte) }; };

  await t.test('/api/etat : Gemini joignable (testé au démarrage), modèle par défaut', async () => {
    const texte = await (await fetch('http://localhost:8774/api/etat')).text();
    brut.push(texte);
    assert.deepStrictEqual(JSON.parse(texte), { ollama: false, modele: 'qwen2.5:1.5b', gemini: true, modeleGemini: 'gemini-3.5-flash-lite' });
    assert.match(srv.sortie(), /Gemini : gemini-3\.5-flash-lite joignable/);
  });

  await t.test('réponse en ligne : fiche citée, source relue côté serveur, même prompt qu’Ollama', async () => {
    const { status, r } = await poserG({});
    assert.strictEqual(status, 200);
    assert.deepStrictEqual([r.statut, r.texte, r.id, r.moteur], ['ok', 'Oui, même sans réseau.', 'k02', 'gemini']);
    assert.match(r.source, /MDN/);
    assert.match(gem.chemin, /^\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/);
    assert.strictEqual(gem.recu.generationConfig.temperature, 0.2);
    assert.match(gem.recu.systemInstruction.parts[0].text, /Réponds en français, en 3 phrases maximum, UNIQUEMENT à partir des passages fournis/);
    assert.match(gem.recu.contents[0].parts[0].text, /\[k02\] Oui, l'assistant fonctionne sans Internet/);
    assert.match(gem.recu.contents[0].parts[0].text, /Question : Ça marche sans Internet \?/);
    assert.deepStrictEqual([...gem.cles], [CLE]); // la clé ne part que dans l'en-tête x-goog-api-key
  });

  await t.test('intentions ou ids inventés : jamais envoyés à Gemini', async () => {
    const avant = gem.appels;
    const { r } = await poserG({ passages: ['salutation', 'insulte', 'vie_privee', 'zzz'] });
    assert.strictEqual(r.statut, 'inconnu');
    assert.strictEqual(gem.appels, avant);
  });

  for (const [texte, cas] of [['JE_NE_SAIS_PAS', 'JE_NE_SAIS_PAS'], ['Tokyo. [k99]', 'fiche citée absente des passages']]) {
    await t.test(`${cas} → inconnu`, async () => {
      gem.reponse = texte;
      assert.strictEqual((await poserG({})).r.statut, 'inconnu');
      gem.reponse = 'Oui, même sans réseau. [k02]';
    });
  }

  await t.test('erreur de Google → 502, sans le message brut ni la clé', async () => {
    gem.code = 400;
    const { status, r } = await poserG({});
    gem.code = 200;
    assert.strictEqual(status, 502);
    assert.deepStrictEqual(r, { statut: 'erreur', erreur: 'modèle indisponible' });
  });

  await t.test('délai dépassé → 504', async () => {
    gem.lenteur = 1500;
    const { status } = await poserG({});
    gem.lenteur = 0;
    assert.strictEqual(status, 504);
  });

  await t.test('la clé n’apparaît dans aucune réponse ni aucun fichier servi ; ni .env ni ia-commune.cjs ne sont servis', async () => {
    for (const nom of ['', 'index.html', 'app.js', 'theme.js', 'search.js', 'classifier.js', 'voix.js', 'voix-worker.js', 'sw.js', 'knowledge.json', 'model.json', 'manifest.json']) {
      const rep = await fetch('http://localhost:8774/' + nom);
      assert.strictEqual(rep.status, 200, nom);
      brut.push(await rep.text());
    }
    for (const nom of ['.env', 'ia-commune.cjs', 'server.js', 'netlify/functions/ask.mjs', '..%2F.env']) {
      assert.strictEqual((await fetch('http://localhost:8774/' + nom)).status, 404, nom);
    }
    assert.ok(brut.length > 15 && brut.every(b => !b.includes(CLE) && !b.includes('Message brut')));
  });

  await t.test('console du serveur : ni la clé, ni la question, ni le message de Google', () => {
    const sortie = srv.sortie();
    assert.ok(!sortie.includes(CLE) && !sortie.includes('Internet ?') && !sortie.includes('Message brut'));
    assert.match(sortie, /Gemini : HTTP 400/);
  });
});

test('limite : 20 questions par minute vers Gemini (ici 2 pour le test)', async (t) => {
  if (!fauxGemini.listening) await new Promise(ok => fauxGemini.listen(0, '127.0.0.1', ok));
  const srv = await demarrer({ PORT: 8775, ...ENV_GEMINI(), GEMINI_LIMITE: 2 });
  t.after(() => { srv.p.kill(); fauxGemini.close(); });
  const codes = [];
  for (let i = 0; i < 3; i++) codes.push((await poser(8775, { ...QUESTION, moteur: 'gemini' })).status);
  assert.deepStrictEqual(codes, [200, 200, 429]);
  // La limite ne touche pas Ollama (local) : il échoue ici seulement parce qu'il est arrêté.
  assert.strictEqual((await poser(8775, QUESTION)).status, 502);
});

test('clé envoyée seulement à Google (ou à un faux Gemini local)', () => {
  const IA = require('../ia-commune.cjs');
  assert.strictEqual(IA.configGemini({ GEMINI_API_KEY: CLE }).base, 'https://generativelanguage.googleapis.com');
  for (const url of ['https://exemple.org', 'http://generativelanguage.googleapis.com', 'https://generativelanguage.googleapis.com.exemple.org']) {
    const cfg = IA.configGemini({ GEMINI_API_KEY: CLE, GEMINI_URL: url });
    assert.strictEqual(cfg.cle, '', url);
    assert.ok(cfg.adresseRefusee, url);
  }
  assert.strictEqual(IA.configGemini({ GEMINI_MODEL: '../../autre' }).modele, 'gemini-3.5-flash-lite');
  assert.strictEqual(IA.configGemini({}).delai, 10000, 'délai Gemini par défaut : 10 s');
  assert.strictEqual(IA.configGemini({ GEMINI_MODEL: 'gemini-2.5-flash' }).modele, 'gemini-2.5-flash');
});

test('Netlify Functions : mêmes règles que server.js (faux Gemini)', async (t) => {
  const faux2 = http.createServer((req, res) => {
    let corps = '';
    req.on('data', m => { corps += m; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.method === 'GET') return res.end('{}');
      if (gem.code !== 200) { res.statusCode = gem.code; return res.end(JSON.stringify({ error: { message: 'Message brut ' + CLE } })); }
      gem.appels++;
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: gem.reponse }] } }] }));
    });
  });
  await new Promise(ok => faux2.listen(0, '127.0.0.1', ok));
  const sauve = { ...process.env };
  Object.assign(process.env, { GEMINI_API_KEY: CLE, GEMINI_URL: `http://127.0.0.1:${faux2.address().port}`, GEMINI_DELAI: '800' });
  t.after(() => { faux2.close(); for (const k of ['GEMINI_API_KEY', 'GEMINI_URL', 'GEMINI_DELAI']) { if (k in sauve) process.env[k] = sauve[k]; else delete process.env[k]; } });
  const ask = (await import('../netlify/functions/ask.mjs')).default;
  const etat = (await import('../netlify/functions/etat.mjs')).default;
  const appel = corps => ask(new Request('https://exemple.netlify.app/api/ask', { method: 'POST', body: JSON.stringify(corps) }));

  const e = await (await etat()).json();
  assert.deepStrictEqual(e, { ollama: false, modele: null, gemini: true, modeleGemini: 'gemini-3.5-flash-lite' });
  let rep = await appel({ ...QUESTION, moteur: 'gemini' });
  let texte = await rep.text();
  assert.strictEqual(rep.status, 200);
  assert.strictEqual(JSON.parse(texte).id, 'k02');
  assert.strictEqual(rep.headers.get('cache-control'), 'no-store');
  const avant = gem.appels;
  assert.strictEqual((await (await appel({ ...QUESTION, moteur: 'gemini', passages: ['salutation'] })).json()).statut, 'inconnu');
  assert.strictEqual((await (await appel(QUESTION)).json()).statut, 'inconnu'); // pas d'Ollama sur Netlify
  assert.strictEqual(gem.appels, avant);
  gem.code = 500;
  rep = await appel({ ...QUESTION, moteur: 'gemini' });
  gem.code = 200;
  texte = await rep.text();
  assert.strictEqual(rep.status, 502);
  assert.ok(!texte.includes(CLE) && !texte.includes('Message brut'));
  assert.strictEqual((await appel({ question: '' })).status, 400);
  assert.strictEqual((await ask(new Request('https://exemple.netlify.app/api/ask'))).status, 405);
});

// Tests de /api/etat et /api/ask avec un faux Ollama local (aucun modèle nécessaire). Lancer : node --test
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

const RACINE = path.resolve(__dirname, '..');
let reponseFausse = 'Oui, ça marche sans Internet. [k02]', lenteur = 0, recu = null;

// Faux Ollama : /api/tags liste le modèle, /api/chat renvoie reponseFausse.
const faux = http.createServer((req, res) => {
  let corps = '';
  req.on('data', m => { corps += m; });
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'qwen2.5:1.5b' }] }));
    const c = JSON.parse(corps || '{}');
    if (!c.messages.length) return res.end('{}'); // préchauffage
    recu = c;
    setTimeout(() => res.end(JSON.stringify({ message: { content: reponseFausse } })), lenteur);
  });
});

function demarrer(env) {
  return new Promise((ok, ko) => {
    const p = spawn(process.execPath, ['server.js'], { cwd: RACINE, env: { ...process.env, ...env } });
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
    assert.deepStrictEqual(r, { ollama: true, modele: 'qwen2.5:1.5b' });
  });

  await t.test('/api/ask : réponse, fiche citée, source relue côté serveur', async () => {
    const rep = await poser(8771, QUESTION);
    assert.strictEqual(rep.headers.get('cache-control'), 'no-store');
    const r = await rep.json();
    assert.strictEqual(r.statut, 'ok');
    assert.strictEqual(r.texte, 'Oui, ça marche sans Internet.');
    assert.strictEqual(r.id, 'k02');
    assert.match(r.source, /MDN/);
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
  assert.deepStrictEqual(await (await fetch('http://localhost:8772/api/etat')).json(), { ollama: false, modele: 'qwen2.5:1.5b' });
  assert.strictEqual((await poser(8772, QUESTION)).status, 502);
  assert.match(srv.sortie(), /Ollama absent/);
});

test('OLLAMA_URL distante refusée : Ollama reste joint en local', async (t) => {
  const srv = await demarrer({ PORT: 8773, OLLAMA_URL: 'http://exemple.org:11434' });
  t.after(() => srv.p.kill());
  assert.match(srv.sortie(), /doit être une adresse locale/);
});

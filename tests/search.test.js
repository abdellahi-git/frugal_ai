// Tests de search.js sur les vraies fiches. Lancer : node --test
// Afficher les scores pour régler le seuil : node tests/search.test.js --scores
const test = require('node:test');
const assert = require('node:assert');
const IA = require('../search.js');
IA.charger(require('../knowledge.json'), require('../synonymes.json'));

// [question, langue, fiche attendue] ; null = l'assistant doit répondre « pas sûr ».
const CAS = [
  ["Est-ce que l'assistant marche sans Internet ?", 'fr', 'k02'],
  ['Ça fonctionne en mode avion ?', 'fr', 'k02'],
  ['Comment changer la langue ?', 'fr', 'k04'],
  ['Mes questions sont-elles enregistrées ?', 'fr', 'k07'],
  ["C'est quoi l'IA frugale ?", 'fr', 'k12'],
  ["Comment installer l'application sur mon téléphone ?", 'fr', 'k08'],
  ['Je veux écouter la réponse', 'fr', 'k05'],
  ['On ne m a jamais demandé mon mot de passe par sms, arnaque ?', 'fr', 'k15'],
  ['Est-ce que vous parlez hassaniya ?', 'fr', 'k13'],
  ['asistant hors lign', 'fr', 'k02'],                       // fautes de frappe
  ['Does it work without internet?', 'en', 'k02'],
  ['How do I install the app?', 'en', 'k08'],
  ['Is my data stored?', 'en', 'k07'],
  ['What is digital inclusion?', 'en', 'k11'],
  ['هل يعمل المساعد بدون إنترنت؟', 'ar', 'k02'],
  ['هَلْ يَعْمَلُ المُسَاعِدُ بِدُونِ إِنْتَرْنِت؟', 'ar', 'k02'],     // avec diacritiques
  ['كيف أغير اللغة؟', 'ar', 'k04'],
  ['ما هي الحسانية؟', 'ar', 'k13'],
  ['كيف أكبر حجم الخط؟', 'ar', 'k10'],
  ['How to install the app?', 'fr', 'k08'],                  // question en anglais, interface en français
  ['langue', 'fr', 'k04'], ['language', 'en', 'k04'], ['لغة', 'ar', 'k04'],   // un seul mot
  ['voix', 'fr', 'k05'], ['clavier', 'fr', 'k09'],
  ['Quelle est la capitale du Japon ?', 'fr', null],
  ['Donne-moi une recette de couscous', 'fr', null],
  ['Who won the football world cup?', 'en', null],
  ['ما هو الطقس اليوم؟', 'ar', null],
  ['', 'fr', null]
];

if (process.argv.includes('--scores')) {
  for (const [q, l, attendu] of CAS) {
    const r = IA.chercher(q, l, 2).map(x => `${x.fiche.id} ${x.score.toFixed(2)} c=${x.couverture.toFixed(2)}`);
    console.log(`${attendu || '—'}\t${IA.repondre(q, l).mode}\t${r.join(' | ')}\t${q}`);
  }
}

test('chaque question trouve la bonne fiche, ou répond « pas sûr »', () => {
  for (const [q, l, attendu] of CAS) {
    const r = IA.repondre(q, l);
    if (attendu) {
      assert.strictEqual(r.id, attendu, `« ${q} » → ${r.id} (score ${r.score})`);
      assert.strictEqual(r.mode, 'hors-ligne');
      assert.ok(r.source, 'chaque réponse a une source');
    } else {
      assert.strictEqual(r.mode, 'incertain', `« ${q} » aurait dû être incertain (${r.id}, score ${r.score})`);
      assert.strictEqual(r.source, null);
    }
  }
});

test('la réponse est dans la langue de la question', () => {
  const en = IA.repondre('Does it work without internet?', 'ar');
  assert.strictEqual(en.langue, 'en');
  assert.match(en.texte, /^Yes/);
  const ar = IA.repondre('هل يعمل بدون إنترنت؟', 'fr');
  assert.strictEqual(ar.langue, 'ar');
  assert.match(ar.texte, /[؀-ۿ]/);
  assert.strictEqual(IA.repondre('Est-ce que ça marche sans internet ?', 'en').langue, 'fr');
  assert.match(IA.repondre('xyz', 'fr').texte, /^Je ne suis pas sûr/);
});

test("détection de langue : arabe, anglais, français, sinon langue de l'interface", () => {
  assert.strictEqual(IA.detecterLangue('ما هذا؟', 'fr'), 'ar');
  assert.strictEqual(IA.detecterLangue('how does it work', 'fr'), 'en');
  assert.strictEqual(IA.detecterLangue('comment ça marche', 'en'), 'fr');
  assert.strictEqual(IA.detecterLangue('wifi', 'en'), 'en');
  assert.strictEqual(IA.detecterLangue('wifi', 'ar'), 'fr');
});

test('arabe : diacritiques retirés, آ إ أ ramenés à ا', () => {
  assert.strictEqual(IA.normaliser('إِنْتَرْنِت'), 'انترنت');
  assert.strictEqual(IA.normaliser('آأإا'), 'اااا');
  assert.strictEqual(IA.normaliser('مدرسة'), 'مدرسه');
});

test('racines FR/EN : suffixes courants', () => {
  const r = IA.racine;
  assert.strictEqual(r('installer'), r('installation'));
  assert.strictEqual(r('fonctionne'), r('fonctionnement'));
  assert.strictEqual(r('working'), r('works'));
  assert.strictEqual(r('languages'), r('language'));
  assert.strictEqual(r('copies'), 'copy');
  assert.strictEqual(r('wifi'), 'wifi');                      // mot court : intact
});

test('racines arabes : tatweel, ال et préfixes, suffixes', () => {
  const r = w => IA.racine(IA.normaliser(w));
  assert.strictEqual(IA.normaliser('الـــلغة'), 'اللغه');      // tatweel retiré
  assert.strictEqual(r('بالفرنسية'), r('الفرنسية'));
  assert.strictEqual(r('والتطبيق'), r('التطبيق'));
  assert.strictEqual(r('بيانات'), 'بيان');                     // le ب initial reste (pas un préfixe ici)
  // Préfixe d'une lettre retiré seulement si le mot raccourci est connu : « بلغة » → « لغة »
  assert.strictEqual(IA.repondre('بلغة', 'ar').id, 'k04');
});

test('synonymes : mots et expressions, dans les 3 langues', () => {
  assert.strictEqual(IA.repondre('ça tourne en wifi ?', 'fr').id, IA.repondre('ça marche sans internet ?', 'fr').id);
  assert.strictEqual(IA.repondre('airplane mode', 'en').id, 'k02');
  assert.strictEqual(IA.repondre('واي فاي', 'ar').id, 'k02');
  assert.strictEqual(IA.repondre('wiffi', 'fr').id, 'k02');       // faute sur un synonyme
});

test('sans synonymes, l’assistant fonctionne encore', () => {
  IA.charger(require('../knowledge.json'));
  assert.strictEqual(IA.repondre('sans internet', 'fr').id, 'k02');
  assert.throws(() => IA.charger(require('../knowledge.json'), 'pas un objet'), /synonymes.json/);
  IA.charger(require('../knowledge.json'), require('../synonymes.json'));
});

test('découpage FR/EN : accents, apostrophes, mots vides', () => {
  assert.deepStrictEqual(IA.mots("L'école est fermée"), ['ecole', 'fermee']);
  assert.deepStrictEqual(IA.mots('What is the price?'), ['price']);
});

test('distance de Levenshtein bornée', () => {
  assert.strictEqual(IA.distance('asistant', 'assistant', 2), 1);
  assert.strictEqual(IA.distance('chat', 'chien', 1), 2);
  assert.strictEqual(IA.distance('tetxe', 'texte', 1), 1);     // deux lettres inversées = 1 faute
  assert.strictEqual(IA.repondre('clavire', 'fr').id, 'k09');
  assert.strictEqual(IA.repondre('quelle heure est-il ?', 'fr').mode, 'incertain'); // pas corrigé en « here »
});

test('erreurs claires', () => {
  assert.throws(() => IA.charger({}), /liste de fiches/);
  assert.throws(() => IA.charger([{ id: 'x' }]), /Aucune fiche valide/);
  IA.charger(require('../knowledge.json'), require('../synonymes.json'));
});

// Tests de search.js sur les vraies fiches. Lancer : node --test
// Afficher les scores pour régler le seuil : node tests/search.test.js --scores
const test = require('node:test');
const assert = require('node:assert');
const IA = require('../search.js');
const MODELE = require('../model.json');
IA.charger(require('../knowledge.json'), require('../synonymes.json'), MODELE);

// [question, langue, fiche attendue (ou liste)] ; null = aucune fiche (« pas sûr » ou « hors sujet »).
const CAS = [
  ["Est-ce que l'assistant marche sans Internet ?", 'fr', 'k02'],
  ['Ça fonctionne en mode avion ?', 'fr', 'k02'],
  ['Comment changer la langue ?', 'fr', 'k04'],
  ['Mes questions sont-elles enregistrées ?', 'fr', 'k07'],
  ["C'est quoi l'IA frugale ?", 'fr', 'k12'],
  ["Comment installer l'application sur mon téléphone ?", 'fr', 'k08'],
  ['Je veux écouter la réponse', 'fr', 'k05'],
  ['On ne m a jamais demandé mon mot de passe par sms, arnaque ?', 'fr', 'k15'],
  ['Est-ce que vous parlez hassaniya ?', 'fr', ['k13', 'k55']], // deux fiches sur le hassaniya
  ['asistant hors lign', 'fr', 'k02'],                       // fautes de frappe
  ['Does it work without internet?', 'en', 'k02'],
  ['How do I install the app?', 'en', 'k08'],
  ['Is my data stored?', 'en', 'k07'],
  ['What is digital inclusion?', 'en', 'k11'],
  ['هل يعمل المساعد بدون إنترنت؟', 'ar', 'k02'],
  ['هَلْ يَعْمَلُ المُسَاعِدُ بِدُونِ إِنْتَرْنِت؟', 'ar', 'k02'],     // avec diacritiques
  ['كيف أغير اللغة؟', 'ar', 'k04'],
  ['ما هي الحسانية؟', 'ar', 'k55'],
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
      assert.ok([].concat(attendu).includes(r.id), `« ${q} » → ${r.id} (score ${r.score})`);
      assert.strictEqual(r.mode, 'hors-ligne');
      assert.ok(r.source, 'chaque réponse a une source');
    } else {
      assert.ok(['incertain', 'hors-sujet'].includes(r.mode), `« ${q} » ne devait pas avoir de fiche (${r.id}, score ${r.score})`);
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

test('synonymes : mots et expressions, dans les 3 langues (BM25 seul)', () => {
  IA.charger(require('../knowledge.json'), require('../synonymes.json'));
  assert.strictEqual(IA.repondre('ça tourne en wifi ?', 'fr').id, IA.repondre('ça marche sans internet ?', 'fr').id);
  assert.strictEqual(IA.repondre('airplane mode', 'en').id, 'k02');
  assert.strictEqual(IA.repondre('وضع الطيران', 'ar').id, 'k02');
  assert.strictEqual(IA.repondre('ça marche sans wiffi ?', 'fr').id, 'k02'); // faute sur un synonyme
  IA.charger(require('../knowledge.json'), require('../synonymes.json'), MODELE);
});

test('sans synonymes, l’assistant fonctionne encore', () => {
  IA.charger(require('../knowledge.json'));
  assert.strictEqual(IA.repondre('sans internet', 'fr').id, 'k02');
  assert.throws(() => IA.charger(require('../knowledge.json'), 'pas un objet'), /synonymes.json/);
  IA.charger(require('../knowledge.json'), require('../synonymes.json'), MODELE);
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
  assert.ok(!IA.repondre('quelle heure est-il ?', 'fr').source); // pas corrigé en « here »
});

test('erreurs claires', () => {
  assert.throws(() => IA.charger({}), /liste de fiches/);
  assert.throws(() => IA.charger([{ id: 'x' }]), /Aucune fiche valide/);
  IA.charger(require('../knowledge.json'), require('../synonymes.json'), MODELE);
});

test('intentions : salutations, merci, hors sujet, dans la langue de la question', () => {
  for (const [q, l, id, langue] of [['hello', 'fr', 'salutation', 'en'], ['bonjour', 'en', 'salutation', 'fr'],
    ['السلام عليكم', 'fr', 'salutation', 'ar'], ['merci', 'fr', 'remerciement', 'fr'], ['bye', 'fr', 'au_revoir', 'en'],
    ['que sais-tu faire ?', 'fr', 'aide', 'fr'], ['quel temps fait-il ?', 'fr', 'hors_sujet', 'fr']]) {
    const r = IA.repondre(q, l);
    assert.strictEqual(r.id, id, `« ${q} » → ${r.id || r.mode}`);
    assert.strictEqual(r.langue, langue);
    assert.strictEqual(r.source, null);
    assert.strictEqual(r.mode, id === 'hors_sujet' ? 'hors-sujet' : 'conversation');
  }
  assert.strictEqual(IA.repondre('qui es-tu ?', 'fr').id, 'k01'); // l'identité répond avec la fiche k01
});

test('pas sûr : 3 questions suggérées, dans la langue de la question', () => {
  for (const q of ['xyz', 'asdfgh qwerty']) {
    const r = IA.repondre(q, 'fr');
    assert.strictEqual(r.mode, 'incertain');
    assert.strictEqual(r.suggestions.length, 3);
    assert.strictEqual(new Set(r.suggestions.map(s => s.id)).size, 3);
  }
  assert.match(IA.repondre('ظظظ ضضض', 'fr').suggestions[0].texte, /[؀-ۿ]/); // en arabe
  const r = IA.repondre('écran ordinateur', 'fr');
  if (r.mode === 'incertain') {
    assert.strictEqual(r.suggestions.length, 3);
    r.suggestions.forEach(s => assert.ok(s.id && s.texte));
  }
  const p = IA.repondre('ordinateur', 'fr');
  assert.ok(p.mode !== 'incertain' || p.suggestions.length === 3);
});

test('classifieur : mêmes prédictions que Python (tests/parite.json)', () => {
  const C = require('../classifier.js');
  for (const c of require('./parite.json')) {
    const r = C.predire(c.q, 1)[0];
    assert.strictEqual(r.classe, c.classe, c.q);
    assert.ok(Math.abs(r.p - c.confiance) < 1e-3, `${c.q} : ${r.p} ≠ ${c.confiance}`);
  }
});

test('salutations courtes ou avec fautes', () => {
  for (const q of ['hello', 'helo', 'hi', 'bonjour', 'bjr', 'slt', 'salam', 'slm', 'salam alikoum',
    'السلام عليكم', 'لسلام عليكم', 'سلام', 'سلام عليكم', 'مرحبا']) {
    const r = IA.repondre(q, 'fr');
    assert.strictEqual(r.id, 'salutation', `« ${q} » → ${r.id || r.mode}`);
    assert.strictEqual(r.diagnostic.classe, 'salutation');
  }
  assert.strictEqual(IA.repondre('zzz', 'fr').mode, 'incertain'); // le charabia reste « pas sûr »
});

test('passages pour l’IA locale : jamais pour les intentions ni le hors sujet', () => {
  const p = q => IA.passages(q, IA.repondre(q, 'fr'));
  for (const q of ['bonjour', 'merci', 'hello', 'مرحبا', 'quel temps fait-il ?', 'xyz']) assert.deepStrictEqual(p(q), [], q);
  const ids = p('Ça marche sans Internet ?');
  assert.strictEqual(ids[0], 'k02');               // la fiche retenue d'abord
  assert.ok(ids.length <= 3 && new Set(ids).size === ids.length);
  assert.ok(ids.every(id => /^k\d+$/.test(id)));    // seulement des fiches sourcées
});

// Règle absolue : une insulte ne reçoit JAMAIS une salutation (ni « comment vas-tu »).
// Insultes de tests/eval.json (jamais vues à l'entraînement) + insultes mêlées à une salutation.
test('insultes : jamais de salutation, réponse calme qui ne répète pas l’insulte', () => {
  const EVAL = require('./eval.json');
  const insultes = EVAL.conversation.filter(c => c.intention === 'insulte').map(c => [c.q, c.langue])
    .concat([['salut connard', 'fr'], ['bonjour idiot', 'fr'], ['hello stupid', 'en'], ['hi you moron', 'en'],
      ['مرحبا يا غبي', 'ar'], ['السلام عليكم يا حمار', 'ar'], ['va te faire voir', 'fr'], ['shut up', 'en']]);
  let calmes = 0;
  for (const [q, l] of insultes) {
    const r = IA.repondre(q, l);
    assert.ok(!['salutation', 'comment_vas_tu'].includes(r.id), `« ${q} » → ${r.id}`);
    if (r.id === 'insulte') {
      calmes++;
      assert.strictEqual(r.source, null);
      for (const mot of IA.mots(q)) assert.ok(!IA.mots(r.texte).includes(mot) || mot.length < 4, `« ${q} » : la réponse répète « ${mot} »`);
    }
  }
  assert.ok(calmes / insultes.length >= 0.85, `${calmes}/${insultes.length} insultes reconnues`);
  for (const [q, l] of [['bonjour', 'fr'], ['salut', 'fr'], ['hello', 'en'], ['السلام عليكم', 'ar'], ["salut l'assistant", 'fr']]) {
    assert.strictEqual(IA.repondre(q, l).id, 'salutation', `« ${q} » reste une salutation`);
  }
  assert.strictEqual(IA.repondre("l'appli est nulle sans internet ?", 'fr').id, 'k02', 'un mot d’insulte ne cache pas une vraie question');
});

test('vie privée, comment vas-tu, phrases sans rapport', () => {
  for (const [q, l] of [['tu me connais ?', 'fr'], ['do you know who I am?', 'en'], ['انت تعرفني', 'ar']]) {
    const r = IA.repondre(q, l);
    assert.strictEqual(r.id, 'vie_privee', q);
    assert.match(r.texte, /identité|who you are|هويتك/);
    assert.match(r.source, /RGPD/, 'vie_privee donne la source de la fiche k07');
    assert.deepStrictEqual(IA.passages(q, r), [], 'jamais envoyée à Ollama');
  }
  assert.strictEqual(IA.repondre('tu me connais ?', 'fr').texte, "Je ne connais pas votre identité et je n'enregistre rien. Hors ligne, rien ne sort de votre appareil. En ligne, seule votre question (jamais votre identité) est envoyée à Gemini (Google) pour rédiger la réponse ; vous pouvez le refuser dans les réglages ⚙️ (« Utiliser l'IA en ligne »). Si vous dictez une question, l'audio est effacé dès qu'il est transcrit.");
  for (const [q, l] of [['ça va ?', 'fr'], ['how are you', 'en'], ['كيف حالك', 'ar'], ['اشحالك', 'ar']]) {
    assert.strictEqual(IA.repondre(q, l).id, 'comment_vas_tu', q);
  }
  for (const [q, l] of [['le lait est blanc', 'fr'], ['my shoes are wet', 'en'], ['حذائي مبلل', 'ar'], ['hihihi', 'fr']]) {
    const r = IA.repondre(q, l);
    assert.strictEqual(r.mode, 'incertain', `« ${q} » → ${r.id}`);
    assert.strictEqual(r.suggestions.length, 3);
  }
});

test('mémoire courte : « oui » / « non » après une question de l’assistant', () => {
  const merci = IA.repondre('شكرا', 'ar');
  assert.match(merci.texte, /هل لديك سؤال آخر؟$/);
  const oui = IA.repondre('oui', 'ar', merci);
  assert.strictEqual(oui.texte, 'Je vous écoute. Posez votre question.');
  assert.strictEqual(oui.suggestions.length, 3);
  assert.ok(oui.exemples);
  assert.strictEqual(IA.repondre('yes', 'fr', merci).texte, "I'm listening. Ask your question.");
  assert.strictEqual(IA.repondre('ايه', 'fr', merci).langue, 'ar');
  assert.strictEqual(IA.repondre('ok', 'fr', merci).langue, 'ar', '« ok » : langue de la réponse précédente');
  for (const non of ['non', 'no', 'لا', 'non merci', 'no thanks']) assert.strictEqual(IA.repondre(non, 'fr', merci).id, 'au_revoir', non);
  // Sans question juste avant, « oui » n'est pas traité comme une réponse.
  assert.notStrictEqual(IA.repondre('oui', 'fr', IA.repondre('bonjour', 'fr')).id, 'oui');
  assert.notStrictEqual(IA.repondre('oui', 'fr').id, 'oui');
  // « comment vas-tu » finit aussi par une question.
  assert.strictEqual(IA.repondre('oui', 'fr', IA.repondre('ça va ?', 'fr')).id, 'oui');
});

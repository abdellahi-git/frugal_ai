/* search.js — Compréhension locale en français, anglais et arabe : classifieur (classifier.js)
   puis recherche BM25. Aucune dépendance, aucun appel réseau. Navigateur et Node (tests). */
(function (global) {
  'use strict';

  var Classifieur = (typeof module === 'object' && module.exports) ? require('./classifier.js') : global.FrugalClassifieur;

  // Seuils de réponse, fixés avec tests/eval.mjs (60 questions + 6 hors sujet). En dessous : « pas sûr ».
  var SEUIL = 1.5, COUVERTURE = 0.5;          // cas normal : la moitié des mots de la question trouvés
  var SEUIL_FORT = 3.5, COUVERTURE_MIN = 0.3; // peu de mots trouvés, mais très spécifiques à la fiche
  // Avec le classifieur : une intention (salutation, hors sujet…) est retenue si sa probabilité
  // atteint SEUIL_INTENTION ; sinon score fusionné log(p) + BETA × BM25, ramené à une probabilité,
  // et réponse si elle atteint SEUIL_FUSION. Valeurs fixées avec tests/eval.mjs.
  var SEUIL_INTENTION = 0.3, BETA = 0.5, SEUIL_FUSION = 0.4;
  // « Hors sujet » coupe court à la recherche : on l'exige un peu plus sûr (sinon « font is too small » s'y perd).
  var SEUIL_HORS_SUJET = 0.4;
  // Si le modèle connaît moins de 35 % des n-grammes de la question (« xyz »), on n'écoute que BM25.
  // … sauf si le classifieur est déjà très sûr (« مرحبا », « bjr » : mots courts, peu de n-grammes gardés).
  var COUVERTURE_CLASSIFIEUR = 0.35, CONFIANCE_SANS_COUVERTURE = 0.75;
  var K1 = 1.2, B = 0.75;  // paramètres classiques de BM25
  var LANGUES = ['fr', 'en', 'ar'];
  var ARABE = /[\u0600-\u06ff]/;

  var VIDES = {
    fr: "le la les l un une des de du d et ou est sont c ce cet cette ces que qu qui quoi quel quelle quels quelles comment pourquoi pour par sur dans avec à a au aux en y ne n pas je j tu il elle on nous vous ils elles me m te t se s mon ma mes ton ta tes son sa ses moi toi être ai as avez peut peux puis faire fait si ça",
    en: 'the a an of to in on for with is are am be can could i you it its this that what how why do does did my your me we they and or not at by from as which who will would',
    ar: 'في من على إلى عن ما ماذا هل كيف لماذا متى أين هذا هذه ذلك تلك أن إن هو هي أنا أنت نحن هم لا أو ثم مع كل أي التي الذي يمكن'
  };
  var INCERTAIN = {
    fr: "Je ne suis pas sûr. Reformulez votre question avec d'autres mots.",
    en: "I'm not sure. Try asking your question with other words.",
    ar: 'لست متأكدا. أعد صياغة سؤالك بكلمات أخرى.'
  };
  // Arabe : groupes de préfixes sûrs, retirés toujours ; préfixes d'une lettre (و ف ب ل ك), retirés
  // seulement si le mot raccourci existe dans l'index (voir resoudre) : « بيانات » ne doit pas perdre son ب.
  var PREFIXES_AR = ['وال', 'بال', 'كال', 'فال', 'لل', 'ال'];
  var LETTRES_AR = 'وفبلك';
  var SUFFIXES_AR = ['تها', 'تهم', 'ها', 'هم', 'كم', 'نا', 'ان', 'ات', 'ون', 'ين', 'يه', 'تك', 'ه', 'ي', 'ك'];
  // Français et anglais : suffixes retirés, du plus long au plus court (un seul par mot).
  var SUFFIXES = ('issements issement ations ation ements ement ments ment itions ition tions tion ances ance ' +
    'ences ence ables able ibles ible ites ite iques ique ateurs ateur atrices atrice euses euse eurs eur ' +
    'ings ing ness edly ed ers er ees ee ez es e s x').split(' ');

  // Minuscules ; sans accents latins, diacritiques arabes ni tatweel ; آ إ أ ٱ → ا, ى → ي, ة → ه.
  function normaliser(texte) {
    return String(texte).toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, '')
      .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064a').replace(/\u0629/g, '\u0647');
  }

  var vides = {};
  LANGUES.forEach(function (l) { vides[l] = new Set(normaliser(VIDES[l]).split(' ')); });

  // Racine légère. Arabe : préfixe ال (et وال، بال…), و, puis un suffixe. FR/EN : un suffixe.
  function racine(mot) {
    var i, s;
    if (ARABE.test(mot)) {
      for (i = 0; i < PREFIXES_AR.length; i++) {
        if (mot.indexOf(PREFIXES_AR[i]) === 0 && mot.length - PREFIXES_AR[i].length >= 2) {
          mot = mot.slice(PREFIXES_AR[i].length); break;
        }
      }
      if (mot.length >= 4 && mot[0] === 'و') mot = mot.slice(1);
      for (i = 0; i < SUFFIXES_AR.length; i++) {
        s = SUFFIXES_AR[i];
        if (mot.length - s.length >= 2 && mot.slice(-s.length) === s) { mot = mot.slice(0, -s.length); break; }
      }
      return mot;
    }
    if (mot.length <= 3) return mot;
    if (mot.length > 4 && mot.slice(-3) === 'ies') return mot.slice(0, -3) + 'y';
    for (i = 0; i < SUFFIXES.length; i++) {
      s = SUFFIXES[i];
      if (mot.length - s.length >= 3 && mot.slice(-s.length) === s) return mot.slice(0, -s.length);
    }
    return mot;
  }

  // Découpe un texte en mots normalisés, sans les mots vides de toutes les langues.
  function mots(texte) {
    return normaliser(texte).split(/[^\p{L}\p{N}]+/u).filter(function (m) {
      return m.length > 1 && !vides.fr.has(m) && !vides.en.has(m) && !vides.ar.has(m);
    });
  }

  // Distance d'édition (Levenshtein + inversion de deux lettres voisines), arrêtée dès qu'elle dépasse max.
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var avantAvant = null, avant = [], i, j;
    for (j = 0; j <= b.length; j++) avant[j] = j;
    for (i = 1; i <= a.length; i++) {
      var ligne = [i], mini = i;
      for (j = 1; j <= b.length; j++) {
        var d = Math.min(avant[j] + 1, ligne[j - 1] + 1, avant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, avantAvant[j - 2] + 1);
        ligne[j] = d;
        if (d < mini) mini = d;
      }
      if (mini > max) return max + 1;
      avantAvant = avant;
      avant = ligne;
    }
    return avant[b.length];
  }

  // Synonymes (synonymes.json) : chaque expression d'un groupe devient le même terme « ≈… »,
  // dans les fiches comme dans la question. Un mot présent dans deux groupes garde le premier.
  var synonymes = { phrases: new Map(), mots: new Map(), longueur: 1 };

  function chargerSynonymes(donnees) {
    synonymes = { phrases: new Map(), mots: new Map(), longueur: 1 };
    if (donnees === undefined || donnees === null) return;
    if (typeof donnees !== 'object') throw new Error('synonymes.json doit contenir un objet { fr, en, ar }');
    Object.keys(donnees).forEach(function (l) {
      (Array.isArray(donnees[l]) ? donnees[l] : []).forEach(function (groupe) {
        if (!Array.isArray(groupe)) return;
        var commun = null;
        groupe.forEach(function (expression) {
          var liste = mots(expression);
          if (!liste.length) return;
          var cle = liste.map(racine).join(' ');
          if (commun === null) commun = '≈' + cle; // « ≈ » ne peut pas venir d'un texte découpé
          if (!synonymes.phrases.has(cle)) synonymes.phrases.set(cle, commun);
          if (liste.length === 1 && !synonymes.mots.has(liste[0])) synonymes.mots.set(liste[0], synonymes.phrases.get(cle));
          synonymes.longueur = Math.max(synonymes.longueur, liste.length);
        });
      });
    });
  }

  // Mots normalisés → termes { mot, terme, syn } : racines, expressions synonymes remplacées (la plus longue d'abord).
  function termes(liste) {
    var racines = liste.map(racine), sortie = [], i = 0;
    while (i < liste.length) {
      var L = Math.min(synonymes.longueur, liste.length - i), commun = null;
      for (; L >= 1; L--) {
        commun = synonymes.phrases.get(racines.slice(i, i + L).join(' '));
        if (commun) break;
      }
      if (commun) { sortie.push({ mot: liste.slice(i, i + L).join(' '), terme: commun, syn: true }); i += L; }
      else { sortie.push({ mot: liste[i], terme: racines[i], syn: false }); i++; }
    }
    return sortie;
  }

  function versSynonyme(r) { return synonymes.phrases.get(r) || r; }

  // Index BM25 d'une langue : chaque fiche = son texte + ses questions variantes dans la langue + ses mots-clés.
  function creerIndex(fiches, langue) {
    var df = new Map(), surfaces = new Map(), total = 0;
    var docs = fiches.map(function (f) {
      var variantes = (f.questions && f.questions[langue]) || [];
      var tf = new Map(), liste = termes(mots([f[langue] || f.fr].concat(variantes, f.mots || []).join(' ')));
      liste.forEach(function (t) {
        if (!t.syn) surfaces.set(t.mot, t.terme);
        tf.set(t.terme, (tf.get(t.terme) || 0) + 1);
      });
      tf.forEach(function (_, t) { df.set(t, (df.get(t) || 0) + 1); });
      total += liste.length;
      return { fiche: f, tf: tf, taille: liste.length };
    });
    // Les synonymes d'un seul mot servent aussi à corriger les fautes (« wiffi » → « wifi »).
    synonymes.mots.forEach(function (commun, mot) { if (df.has(commun)) surfaces.set(mot, commun); });
    return { docs: docs, df: df, surfaces: surfaces, moyenne: total / Math.max(docs.length, 1) };
  }

  // Ramène un terme de la question à un terme connu de l'index : tel quel, puis sans préfixe
  // arabe d'une lettre, puis le mot le plus proche (1 faute, 2 si le mot est long) si corriger est vrai.
  function resoudre(index, t, corriger) {
    if (index.df.has(t.terme)) return t.terme;
    if (t.syn) return null;
    var mot = t.mot;
    // « ل » seul en début de mot pour « ال » (لسلام → السلام), si le mot ainsi corrigé est connu.
    // Pas en règle générale : « لغة » deviendrait « الغة » et « لماذا » « الماذا ».
    if (ARABE.test(mot) && mot.length > 2 && mot[0] === 'ل' && mot[1] !== 'ل') {
      var avecAl = versSynonyme(racine('ا' + mot));
      if (index.df.has(avecAl)) return avecAl;
    }
    if (ARABE.test(mot) && mot.length > 3 && LETTRES_AR.indexOf(mot[0]) >= 0) {
      var sansPrefixe = versSynonyme(racine(mot.slice(1)));
      if (index.df.has(sansPrefixe)) return sansPrefixe;
    }
    if (!corriger || mot.length < 4) return null;
    var max = mot.length >= 8 ? 2 : 1, meilleur = null, meilleure = max + 1;
    index.surfaces.forEach(function (terme, surface) {
      var d = distance(mot, surface, max);
      if (d < meilleure) { meilleure = d; meilleur = terme; }
    });
    return meilleur;
  }

  var index = null, parId = new Map(), avecClassifieur = false;

  // fiches : knowledge.json (fiches sourcées + réponses des intentions) ; modele : model.json (facultatif).
  function charger(fiches, dicoSynonymes, modele) {
    if (!Array.isArray(fiches)) throw new Error('knowledge.json doit contenir une liste de fiches');
    var valides = fiches.filter(function (f) { return f && f.id && f.fr && f.source; });
    if (!valides.length) throw new Error('Aucune fiche valide dans knowledge.json');
    parId = new Map();
    fiches.forEach(function (f) { if (f && f.id && f.fr) parId.set(f.id, f); });
    avecClassifieur = !!(modele && Classifieur);
    if (avecClassifieur) Classifieur.charger(modele);
    chargerSynonymes(dicoSynonymes);
    index = {};
    LANGUES.forEach(function (l) { index[l] = creerIndex(valides, l); });
    return valides.length;
  }

  // Langue de la question : écriture arabe → ar ; sinon on compte les mots courants anglais et français.
  // À égalité (ex. « wifi ? »), on garde la langue de l'interface si c'est l'anglais, sinon le français.
  var MARQUEURS = {
    en: new Set('the is are am do does did can could how what why who where when my your you it this that with without will i me to of hello hi hey thanks thank bye goodbye please'.split(' ')),
    fr: new Set(normaliser('le la les est sont je tu il que quoi comment pourquoi qui où quand mon ma mes ton ta tes avec sans pas ça un une des du de vous nous bonjour salut bonsoir coucou merci revoir stp svp').split(' '))
  };
  function detecterLangue(question, defaut) {
    if (ARABE.test(question)) return 'ar';
    var en = 0, fr = 0;
    normaliser(question).split(/[^\p{L}\p{N}]+/u).forEach(function (m) {
      if (MARQUEURS.en.has(m)) en++;
      if (MARQUEURS.fr.has(m)) fr++;
    });
    if (en !== fr) return en > fr ? 'en' : 'fr';
    return defaut === 'en' ? 'en' : 'fr';
  }

  // Scores BM25 de toutes les fiches dans l'index d'une langue.
  // Les fautes ne sont corrigées que dans la langue de la question (« heure » ne doit pas devenir « here »).
  function scorer(question, langue, corriger) {
    var idx = index[langue], N = idx.docs.length;
    var vus = new Set(), bruts = termes(mots(question)).filter(function (t) {
      return !vus.has(t.terme) && vus.add(t.terme);
    });
    var cherches = Array.from(new Set(bruts.map(function (t) { return resoudre(idx, t, corriger); }).filter(Boolean)));
    return idx.docs.map(function (d) {
      var score = 0, trouves = 0;
      cherches.forEach(function (t) {
        var tf = d.tf.get(t);
        if (!tf) return;
        var nt = idx.df.get(t);
        var idf = Math.log(1 + (N - nt + 0.5) / (nt + 0.5));
        score += idf * tf * (K1 + 1) / (tf + K1 * (1 - B + B * d.taille / idx.moyenne));
        trouves++;
      });
      return { fiche: d.fiche, score: score, couverture: bruts.length ? trouves / bruts.length : 0 };
    });
  }

  // Les n meilleures fiches, cherchées dans les 3 langues : pour chaque fiche, le meilleur des 3 scores.
  function chercher(question, langue, n) {
    if (!index) throw new Error('Base de connaissances non chargée');
    var l = LANGUES.indexOf(langue) < 0 ? detecterLangue(question, 'fr') : langue;
    var meilleurs = scorer(question, LANGUES[0], LANGUES[0] === l);
    LANGUES.slice(1).forEach(function (autre) {
      scorer(question, autre, autre === l).forEach(function (r, i) { if (r.score > meilleurs[i].score) meilleurs[i] = r; });
    });
    return meilleurs.filter(function (r) { return r.score > 0; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, n || 3);
  }

  function suffisant(r) {
    return !!r && ((r.score >= SEUIL && r.couverture >= COUVERTURE) ||
      (r.score >= SEUIL_FORT && r.couverture >= COUVERTURE_MIN));
  }

  // Réponse à partir d'une classe : fiche sourcée, ou intention (salutation, aide… et hors sujet).
  function depuisClasse(id, l, score) {
    var f = parId.get(id);
    if (!f) return null;
    if (f.intention) {
      return { texte: f[l] || f.fr, source: null, mode: id === 'hors_sujet' ? 'hors-sujet' : 'conversation',
        score: score, id: id, langue: l };
    }
    return { texte: f[l] || f.fr, source: f.source, mode: 'hors-ligne', score: score, id: f.id, langue: l };
  }

  // Sans classifieur (model.json absent) : BM25 seul, avec ses seuils.
  function parBM25(question, l) {
    var bm = chercher(question, l, 3);
    if (suffisant(bm[0])) return { r: depuisClasse(bm[0].fiche.id, l, Math.round(bm[0].score * 100) / 100), proches: [] };
    return { r: null, proches: bm.map(function (x) { return x.fiche.id; }), score: bm[0] ? bm[0].score : 0 };
  }

  // Classifieur + BM25 : probabilités du classifieur, renforcées par les scores BM25 des fiches.
  function parFusion(question, l, classes) {
    var top = classes[0];
    var arrondi = function (x) { return Math.round(x * 100) / 100; };
    if (!parId.get(top.classe).source && top.p >= (top.classe === 'hors_sujet' ? SEUIL_HORS_SUJET : SEUIL_INTENTION)) return { r: depuisClasse(top.classe, l, arrondi(top.p)) };
    var bm = {}, liste = chercher(question, l, Infinity);
    liste.forEach(function (x) { bm[x.fiche.id] = x.score; });
    var s = classes.map(function (c) { return { classe: c.classe, v: Math.log(c.p) + BETA * (bm[c.classe] || 0) }; });
    var max = Math.max.apply(null, s.map(function (x) { return x.v; })), total = 0;
    s.forEach(function (x) { x.v = Math.exp(x.v - max); total += x.v; });
    s.sort(function (a, b) { return b.v - a.v; });
    var conf = s[0].v / total;
    // Réponse si la fusion est assez sûre, ou si BM25 est sûr de lui et désigne la même fiche.
    if (conf >= SEUIL_FUSION || (suffisant(liste[0]) && liste[0].fiche.id === s[0].classe)) {
      return { r: depuisClasse(s[0].classe, l, arrondi(conf)) };
    }
    return { r: null, proches: s.map(function (x) { return x.classe; }), score: arrondi(conf) };
  }

  // Point d'entrée unique de l'assistant (voir PLAN.md, section 2).
  // langue = langue de l'interface ; la réponse est donnée dans la langue de la question.
  // Sans réponse assez sûre : « Je ne suis pas sûr » + 3 questions suggérées (les fiches les plus proches).
  function repondre(question, langue) {
    var l = detecterLangue(question, langue);
    var vide = !mots(question).length && !String(question).trim();
    // 1. Classifieur d'abord ; 2. BM25 (seul, ou fusionné avec le classifieur).
    var classes = !vide && avecClassifieur ? Classifieur.predire(question, Infinity) : null;
    var fusion = classes && (classes.couverture >= COUVERTURE_CLASSIFIEUR || classes[0].p >= CONFIANCE_SANS_COUVERTURE);
    var d = vide ? { r: null, proches: [], score: 0 } : fusion ? parFusion(question, l, classes) : parBM25(question, l);
    var bm = vide ? null : chercher(question, l, 1)[0];
    // Diagnostic (affiché dans la console par app.js ; la question elle-même n'y figure pas).
    var diagnostic = {
      chemin: vide ? 'vide' : fusion ? 'classifieur + BM25' : 'BM25 seul',
      classe: classes ? classes[0].classe : null,
      confiance: classes ? Math.round(classes[0].p * 1000) / 1000 : null,
      couverture: classes ? Math.round(classes.couverture * 100) / 100 : null,
      bm25: bm ? { id: bm.fiche.id, score: Math.round(bm.score * 100) / 100 } : null
    };
    if (d.r) { d.r.diagnostic = diagnostic; return d.r; }
    // Fiches proches : celles de la fusion ou de BM25, sinon celles du classifieur, sinon les premières.
    var proches = [];
    d.proches.concat((classes || []).map(function (c) { return c.classe; }), Array.from(parId.keys())).forEach(function (id) {
      var f = parId.get(id);
      if (f && f.source && proches.length < 3 && proches.indexOf(f) < 0) proches.push(f);
    });
    return { texte: INCERTAIN[l], source: null, mode: 'incertain', score: Math.round(d.score * 100) / 100, langue: l,
      diagnostic: diagnostic,
      suggestions: proches.map(function (f) {
        return { id: f.id, texte: (f.questions && f.questions[l] && f.questions[l][0]) || f[l] };
      }) };
  }

  // Mode IA générative locale : ids des 3 fiches à confier au modèle pour une réponse r de repondre().
  // Fiche retenue (ou fiches proches si « pas sûr »), puis meilleures fiches BM25. Intentions et hors sujet : aucune.
  // « Pas sûr » sans aucun mot trouvé par BM25 (« xyz ») : aucune non plus, le modèle n'y gagnerait rien.
  function passages(question, r, n) {
    if (!r || (r.mode !== 'hors-ligne' && r.mode !== 'incertain')) return [];
    var bm = chercher(question, r.langue, 3).map(function (x) { return x.fiche.id; });
    if (r.mode === 'incertain' && !bm.length) return [];
    var ids = [];
    [r.id].concat((r.suggestions || []).map(function (s) { return s.id; }), bm).forEach(function (id) {
      var f = parId.get(id);
      if (f && f.source && ids.length < (n || 3) && ids.indexOf(id) < 0) ids.push(id);
    });
    return ids;
  }

  var api = { charger: charger, chercher: chercher, repondre: repondre, passages: passages, detecterLangue: detecterLangue,
    normaliser: normaliser, mots: mots, racine: racine, distance: distance, SEUIL: SEUIL };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.FrugalAI = api;
})(typeof self !== 'undefined' ? self : this);

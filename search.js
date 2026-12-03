/* search.js — Recherche locale BM25 en français, anglais et arabe.
   Aucune dépendance, aucun appel réseau. Fonctionne dans le navigateur et dans Node (tests). */
(function (global) {
  'use strict';

  // Seuils de réponse, fixés avec tests/eval.mjs (60 questions + 6 hors sujet). En dessous : « pas sûr ».
  var SEUIL = 1.5, COUVERTURE = 0.5;          // cas normal : la moitié des mots de la question trouvés
  var SEUIL_FORT = 3.5, COUVERTURE_MIN = 0.3; // peu de mots trouvés, mais très spécifiques à la fiche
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

  var index = null;

  function charger(fiches, dicoSynonymes) {
    if (!Array.isArray(fiches)) throw new Error('knowledge.json doit contenir une liste de fiches');
    var valides = fiches.filter(function (f) { return f && f.id && f.fr && f.source; });
    if (!valides.length) throw new Error('Aucune fiche valide dans knowledge.json');
    chargerSynonymes(dicoSynonymes);
    index = {};
    LANGUES.forEach(function (l) { index[l] = creerIndex(valides, l); });
    return valides.length;
  }

  // Langue de la question : écriture arabe → ar ; sinon on compte les mots courants anglais et français.
  // À égalité (ex. « wifi ? »), on garde la langue de l'interface si c'est l'anglais, sinon le français.
  var MARQUEURS = {
    en: new Set('the is are am do does did can could how what why who where when my your you it this that with without will i me to of'.split(' ')),
    fr: new Set(normaliser('le la les est sont je tu il que quoi comment pourquoi qui où quand mon ma mes ton ta tes avec sans pas ça un une des du de vous nous').split(' '))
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

  // Point d'entrée unique de l'assistant (voir PLAN.md, section 2).
  // langue = langue de l'interface ; la réponse est donnée dans la langue de la question.
  function repondre(question, langue) {
    var l = detecterLangue(question, langue);
    var meilleur = chercher(question, l, 1)[0];
    var score = meilleur ? Math.round(meilleur.score * 100) / 100 : 0;
    if (!suffisant(meilleur)) return { texte: INCERTAIN[l], source: null, mode: 'incertain', score: score, langue: l };
    var f = meilleur.fiche;
    return { texte: f[l] || f.fr, source: f.source, mode: 'hors-ligne', score: score, id: f.id, langue: l };
  }

  var api = { charger: charger, chercher: chercher, repondre: repondre, detecterLangue: detecterLangue,
    normaliser: normaliser, mots: mots, racine: racine, distance: distance, SEUIL: SEUIL };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.FrugalAI = api;
})(typeof self !== 'undefined' ? self : this);

/* app.js — Interface de l'assistant : langue FR/EN/AR, fil de conversation, lecture vocale.
   Aucune question n'est enregistrée : elles ne vivent que dans la page ouverte. */
(function () {
  'use strict';

  var TEXTES = {
    fr: {
      titre: 'Assistant Frugal AI', aller: 'Aller à la question', choixLangue: 'Choisir la langue',
      badge: 'Hors ligne', badgeTitre: 'Les réponses sont calculées sur votre appareil, sans Internet.',
      intro: 'Posez une question. La réponse est calculée sur votre appareil, même sans Internet.',
      conversation: 'Conversation', suggestionsLabel: 'Questions proposées',
      label: 'Votre question', exemple: 'Ex. : Ça marche sans Internet ?', envoyer: 'Envoyer',
      pied: "Réponses calculées sur votre appareil. Aucune question n'est enregistrée.",
      vous: 'Vous', assistant: 'Assistant', source: 'Source :', duree: 'Réponse en {ms} ms',
      modes: { 'hors-ligne': 'Hors ligne', 'conversation': 'Hors ligne', 'hors-sujet': 'Hors sujet', 'incertain': 'Pas sûr' },
      proposer: 'Vous vouliez peut-être demander :',
      ecouter: 'Écouter', arreter: 'Arrêter', ecouterLabel: 'Écouter la réponse',
      reseauOui: 'Réseau : connecté', reseauNon: "Réseau : coupé — l'assistant répond quand même",
      pret: 'Disponible hors ligne', chargement: 'Chargement des fiches…',
      erreur: 'Impossible de charger les fiches. Rechargez la page une fois connecté.',
      questions: ['Ça marche sans Internet ?', 'Mes questions sont-elles enregistrées ?', "C'est quoi l'IA frugale ?"]
    },
    en: {
      titre: 'Frugal AI Assistant', aller: 'Skip to the question', choixLangue: 'Choose the language',
      badge: 'Offline', badgeTitre: 'Answers are computed on your device, without Internet.',
      intro: 'Ask a question. The answer is computed on your device, even without Internet.',
      conversation: 'Conversation', suggestionsLabel: 'Suggested questions',
      label: 'Your question', exemple: 'E.g. Does it work without Internet?', envoyer: 'Send',
      pied: 'Answers computed on your device. No question is stored.',
      vous: 'You', assistant: 'Assistant', source: 'Source:', duree: 'Answered in {ms} ms',
      modes: { 'hors-ligne': 'Offline', 'conversation': 'Offline', 'hors-sujet': 'Off topic', 'incertain': 'Not sure' },
      proposer: 'Did you mean:',
      ecouter: 'Listen', arreter: 'Stop', ecouterLabel: 'Listen to the answer',
      reseauOui: 'Network: connected', reseauNon: 'Network: off — the assistant still answers',
      pret: 'Available offline', chargement: 'Loading cards…',
      erreur: 'Could not load the cards. Reload the page once connected.',
      questions: ['Does it work without Internet?', 'Is my data stored?', 'How do I install the app?']
    },
    ar: {
      titre: 'مساعد الذكاء الاصطناعي المقتصد', aller: 'انتقل إلى السؤال', choixLangue: 'اختر اللغة',
      badge: 'بدون إنترنت', badgeTitre: 'تُحسب الإجابات على جهازك، بدون إنترنت.',
      intro: 'اطرح سؤالا. تُحسب الإجابة على جهازك، حتى بدون إنترنت.',
      conversation: 'المحادثة', suggestionsLabel: 'أسئلة مقترحة',
      label: 'سؤالك', exemple: 'مثال: هل يعمل بدون إنترنت؟', envoyer: 'إرسال',
      pied: 'تُحسب الإجابات على جهازك. لا يُحفظ أي سؤال.',
      vous: 'أنت', assistant: 'المساعد', source: 'المصدر:', duree: 'الإجابة في {ms} ميلي ثانية',
      modes: { 'hors-ligne': 'بدون إنترنت', 'conversation': 'بدون إنترنت', 'hors-sujet': 'خارج الموضوع', 'incertain': 'غير متأكد' },
      proposer: 'ربما تقصد:',
      ecouter: 'استمع', arreter: 'إيقاف', ecouterLabel: 'استمع إلى الإجابة',
      reseauOui: 'الشبكة: متصلة', reseauNon: 'الشبكة: مقطوعة — المساعد يجيب رغم ذلك',
      pret: 'متاح بدون إنترنت', chargement: 'جار تحميل البطاقات…',
      erreur: 'تعذر تحميل البطاقات. أعد تحميل الصفحة عند الاتصال.',
      questions: ['هل يعمل المساعد بدون إنترنت؟', 'هل تُحفظ أسئلتي؟', 'كيف أغير اللغة؟']
    }
  };
  var VOIX = { fr: 'fr-FR', en: 'en-US', ar: 'ar-SA' };
  var CLE_LANGUE = 'frugal-ai-langue'; // seule donnée gardée : le choix de langue

  var racine = document.documentElement;
  var fil = document.getElementById('fil');
  var champ = document.getElementById('question');
  var bouton = document.getElementById('envoyer');
  var reseau = document.getElementById('reseau');
  var langue = langueDeDepart();
  var pret = false, horsLignePret = false, etatChargement = 'chargement';
  var synthese = 'speechSynthesis' in window ? window.speechSynthesis : null;
  var lectureEnCours = null;

  function T() { return TEXTES[langue]; }

  function langueDeDepart() {
    var demandee = new URLSearchParams(location.search).get('lang');
    if (TEXTES[demandee]) return demandee;
    try { var gardee = localStorage.getItem(CLE_LANGUE); if (TEXTES[gardee]) return gardee; } catch (e) { /* stockage bloqué */ }
    var nav = (navigator.language || 'fr').slice(0, 2);
    return TEXTES[nav] ? nav : 'fr';
  }

  function element(balise, classe, texte) {
    var el = document.createElement(balise);
    if (classe) el.className = classe;
    if (texte) el.textContent = texte; // textContent : jamais d'HTML injecté
    return el;
  }

  function appliquerLangue(l) {
    langue = l;
    racine.lang = l;
    racine.dir = l === 'ar' ? 'rtl' : 'ltr';
    document.title = T().titre;
    document.querySelectorAll('[data-t]').forEach(function (el) { el.textContent = T()[el.dataset.t]; });
    document.querySelectorAll('[data-ta]').forEach(function (el) { el.setAttribute('aria-label', T()[el.dataset.ta]); });
    document.querySelectorAll('[data-tt]').forEach(function (el) { el.title = T()[el.dataset.tt]; });
    document.querySelectorAll('[data-tp]').forEach(function (el) { el.placeholder = T()[el.dataset.tp]; });
    document.querySelectorAll('[data-lang]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.lang === l));
    });
    afficherSuggestions();
    afficherReseau();
    try { localStorage.setItem(CLE_LANGUE, l); } catch (e) { /* stockage bloqué : sans gravité */ }
  }

  function afficherSuggestions() {
    var zone = document.getElementById('suggestions');
    zone.textContent = '';
    T().questions.forEach(function (q) {
      var b = element('button', '', q);
      b.type = 'button';
      b.disabled = !pret;
      b.addEventListener('click', function () { envoyer(q); });
      zone.appendChild(b);
    });
  }

  function afficherReseau() {
    var morceaux = [navigator.onLine ? T().reseauOui : T().reseauNon];
    if (etatChargement !== 'pret') morceaux.push(T()[etatChargement]);
    else if (horsLignePret) morceaux.push(T().pret);
    reseau.textContent = morceaux.join(' · ');
  }

  // Sépare « Titre — https://… » pour faire de l'URL un lien.
  function ligneSource(source) {
    var p = element('p', 'source', T().source + ' ');
    var url = source.match(/https?:\/\/\S+/);
    if (!url) { p.appendChild(document.createTextNode(source)); return p; }
    var titre = source.slice(0, url.index).replace(/[\s,—-]+$/, '');
    var a = element('a', '', titre || url[0]);
    a.href = url[0];
    a.target = '_blank';
    a.rel = 'noopener';
    p.appendChild(a);
    return p;
  }

  function messageVous(question) {
    var li = element('li', 'message message-vous');
    li.appendChild(element('span', 'visuel-cache', T().vous + ' : '));
    li.appendChild(element('p', '', question)).dir = 'auto'; // sens selon l'écriture tapée
    fil.appendChild(li);
  }

  var compteur = 0;
  function messageAssistant(r, duree) {
    var li = element('li', 'message message-assistant' + (r.mode === 'incertain' ? ' message-incertain' : ''));
    li.lang = langue;
    li.dir = langue === 'ar' ? 'rtl' : 'ltr'; // garde son sens si l'on change de langue ensuite
    li.appendChild(element('span', 'visuel-cache', T().assistant + ' : '));
    // La réponse est dans la langue de la question, qui peut différer de l'interface.
    var lr = r.langue || langue, texte = element('p', 'texte', r.texte);
    texte.lang = lr;
    texte.dir = lr === 'ar' ? 'rtl' : 'ltr';
    li.appendChild(texte);
    var meta = element('div', 'meta');
    meta.appendChild(element('span', 'badge badge-' + r.mode, T().modes[r.mode]));
    meta.appendChild(element('span', '', T().duree.replace('{ms}', duree.toFixed(1))));
    if (synthese) meta.appendChild(boutonEcouter(r.texte, lr));
    if (r.source) meta.appendChild(ligneSource(r.source));
    li.appendChild(meta);
    // Pas sûr : 3 questions proches à essayer, dans la langue de la question.
    if (r.suggestions && r.suggestions.length) {
      var titre = element('p', 'proposer', TEXTES[lr].proposer);
      titre.id = 'proposer-' + (++compteur);
      li.appendChild(titre);
      var zone = element('div', 'suggestions');
      zone.setAttribute('role', 'group');
      zone.setAttribute('aria-labelledby', titre.id);
      zone.lang = lr;
      zone.dir = lr === 'ar' ? 'rtl' : 'ltr';
      r.suggestions.forEach(function (s) {
        var b = element('button', '', s.texte);
        b.type = 'button';
        b.addEventListener('click', function () { envoyer(s.texte); });
        zone.appendChild(b);
      });
      li.appendChild(zone);
    }
    fil.appendChild(li);
    li.scrollIntoView({ block: 'nearest' });
  }

  function envoyer(question) {
    question = String(question || '').trim();
    if (!question || !pret) return;
    messageVous(question);
    var debut = performance.now(), r;
    try {
      r = window.FrugalAI.repondre(question, langue);
    } catch (e) {
      r = { texte: T().erreur, source: null, mode: 'incertain', score: 0 };
    }
    var duree = performance.now() - debut, dg = r.diagnostic;
    // Diagnostic dans la console du navigateur, sans le texte de la question (rien n'est enregistré).
    if (dg) {
      console.info('[Frugal AI] ' + dg.chemin + ' · classifieur : ' + (dg.classe || '—') + ' (confiance ' + dg.confiance +
        ', n-grammes connus ' + dg.couverture + ') · BM25 : ' + (dg.bm25 ? dg.bm25.id + ' ' + dg.bm25.score : '—') +
        ' → ' + r.mode + (r.id ? ' ' + r.id : '') + ' en ' + duree.toFixed(1) + ' ms');
    }
    messageAssistant(r, duree);
    champ.value = '';
    champ.focus();
  }

  /* Lecture vocale : seulement avec une voix locale de l'appareil (fonctionne hors ligne).
     Sans voix locale pour la langue, le bouton Écouter est caché. */
  function voixLocale(l) {
    return synthese.getVoices().filter(function (v) {
      var code = String(v.lang).toLowerCase().replace('_', '-'); // Android écrit parfois fr_FR
      return v.localService && (code === l || code.indexOf(l + '-') === 0);
    })[0] || null;
  }

  // Les voix arrivent parfois après la page : on revoit tous les boutons quand la liste change.
  function majBoutonsEcouter() {
    document.querySelectorAll('.ecouter').forEach(function (b) {
      b.hidden = !voixLocale(b.dataset.langue);
      if (b.hidden && lectureEnCours === b) { synthese.cancel(); finLecture(); }
    });
  }

  function finLecture() {
    if (!lectureEnCours) return;
    lectureEnCours.setAttribute('aria-pressed', 'false');
    lectureEnCours.textContent = TEXTES[lectureEnCours.dataset.langue].ecouter;
    lectureEnCours = null;
  }

  function boutonEcouter(texte, l) {
    var b = element('button', 'ecouter', T().ecouter);
    b.type = 'button';
    b.dataset.langue = l;
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', T().ecouterLabel);
    b.hidden = !voixLocale(l);
    b.addEventListener('click', function () {
      var memeBouton = lectureEnCours === b;
      synthese.cancel();
      finLecture();
      var v = voixLocale(l);
      if (memeBouton || !v) return; // deuxième appui : arrêter ; voix disparue : ne rien lire
      var u = new SpeechSynthesisUtterance(texte);
      u.lang = VOIX[l];
      u.voice = v;
      u.onend = u.onerror = function () { if (lectureEnCours === b) finLecture(); };
      lectureEnCours = b;
      b.setAttribute('aria-pressed', 'true');
      b.textContent = TEXTES[l].arreter;
      synthese.speak(u);
    });
    return b;
  }

  /* Démarrage */
  document.querySelectorAll('[data-lang]').forEach(function (b) {
    b.addEventListener('click', function () { appliquerLangue(b.dataset.lang); });
  });
  document.getElementById('formulaire').addEventListener('submit', function (e) {
    e.preventDefault();
    envoyer(champ.value);
  });
  window.addEventListener('online', afficherReseau);
  window.addEventListener('offline', afficherReseau);
  if (synthese) {
    synthese.addEventListener('voiceschanged', majBoutonsEcouter);
    synthese.getVoices(); // déclenche le chargement des voix
  }

  appliquerLangue(langue);

  function lireJSON(fichier) {
    return fetch(fichier).then(function (rep) {
      if (!rep.ok) throw new Error(fichier + ' : HTTP ' + rep.status);
      return rep.json();
    });
  }

  // Les fiches sont indispensables ; sans synonymes ni modèle, l'assistant marche quand même (moins bien).
  var facultatif = function () { return undefined; };
  Promise.all([lireJSON('knowledge.json'), lireJSON('synonymes.json').catch(facultatif), lireJSON('model.json').catch(facultatif)])
    .then(function (donnees) {
      window.FrugalAI.charger(donnees[0], donnees[1], donnees[2]);
      pret = true;
      etatChargement = 'pret';
      champ.disabled = bouton.disabled = false;
      afficherSuggestions();
      afficherReseau();
    })
    .catch(function () {
      etatChargement = 'erreur';
      afficherReseau();
    });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(function () {
      return navigator.serviceWorker.ready;
    }).then(function () {
      horsLignePret = true;
      afficherReseau();
    }).catch(function () { /* sans service worker, l'assistant marche tant que la page est ouverte */ });
  }
})();

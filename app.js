/* app.js — Interface de l'assistant : langue FR/EN/AR, fil de conversation, lecture vocale.
   Aucune question n'est enregistrée : elles ne vivent que dans la page ouverte. */
(function () {
  'use strict';

  var TEXTES = {
    fr: {
      titre: 'Assistant Frugal AI', aller: 'Aller à la question', choixLangue: 'Choisir la langue',
      versSombre: 'Passer en thème sombre', versClair: 'Passer en thème clair',
      badgeTitre: 'Les réponses sont calculées sur votre appareil, sans Internet.',
      intro: 'Posez une question. La réponse est calculée sur votre appareil, même sans Internet.',
      conversation: 'Conversation', suggestionsLabel: 'Questions proposées',
      label: 'Votre question', exemple: 'Ex. : Ça marche sans Internet ?', envoyer: 'Envoyer',
      pied: "Réponses calculées sur votre appareil. Aucune question n'est enregistrée.",
      vous: 'Vous', assistant: 'Assistant', source: 'Source :', duree: 'Réponse en {ms} ms',
      modes: { 'hors-ligne': 'Hors ligne', 'conversation': 'Hors ligne', 'hors-sujet': 'Hors sujet', 'incertain': 'Pas sûr', 'ia-locale': 'IA locale', 'en-ligne': 'En ligne' },
      reflechit: "L'IA réfléchit…", iaPrete: 'IA locale prête', enLignePret: 'IA en ligne prête',
      enLigneLabel: "Utiliser l'IA en ligne (Gemini)",
      aideEnLigne1: "En ligne, votre question (jamais votre identité) et 3 fiches de l'assistant sont envoyées à Gemini (Google) pour rédiger la réponse. La source affichée est celle de la fiche.",
      aideEnLigne2: "Hors ligne, ou si vous désactivez l'IA en ligne ci-dessous, rien ne sort de votre appareil : la réponse est calculée sur place.",
      proposer: 'Vous vouliez peut-être demander :', exemples: 'Par exemple :',
      ecouter: 'Lire', arreter: 'Arrêter la lecture', ecouterLabel: 'Lire la réponse à voix haute',
      parlerLabel: 'Parler : dicter votre question (Ctrl+Espace)', parlerTitre: 'Parler (Ctrl+Espace)',
      aideVoix: 'Aide : voix, IA en ligne et vie privée',
      aideVoix1: '🔊 Lire : la réponse est lue par une voix installée sur votre appareil, sans Internet.',
      aideVoix2: "🎤 Parler (ou Ctrl+Espace) : dites votre question. L'écoute s'arrête après 2 secondes de silence, ou quand vous appuyez de nouveau. Le texte s'affiche dans le champ, puis la question part.",
      aideVoix3: "En ligne, la reconnaissance vocale du navigateur est utilisée : elle peut envoyer l'audio au service de reconnaissance de ce navigateur (par exemple Google pour Chrome).",
      aideVoix4: "Hors ligne, la reconnaissance se fait sur votre appareil avec Whisper tiny, téléchargé une seule fois au premier appui sur 🎤 (environ 63 Mo).",
      aideVoix5: "L'audio n'est jamais enregistré : il reste en mémoire le temps d'être transcrit, puis il est effacé.",
      reseauOui: 'Réseau : connecté', reseauNon: "Réseau : coupé — l'assistant répond quand même",
      pret: 'Disponible hors ligne', chargement: 'Chargement des fiches…',
      erreur: 'Impossible de charger les fiches. Rechargez la page une fois connecté.',
      questions: ['Ça marche sans Internet ?', 'Mes questions sont-elles enregistrées ?', "C'est quoi l'IA frugale ?"]
    },
    en: {
      titre: 'Frugal AI Assistant', aller: 'Skip to the question', choixLangue: 'Choose the language',
      versSombre: 'Switch to dark theme', versClair: 'Switch to light theme',
      badgeTitre: 'Answers are computed on your device, without Internet.',
      intro: 'Ask a question. The answer is computed on your device, even without Internet.',
      conversation: 'Conversation', suggestionsLabel: 'Suggested questions',
      label: 'Your question', exemple: 'E.g. Does it work without Internet?', envoyer: 'Send',
      pied: 'Answers computed on your device. No question is stored.',
      vous: 'You', assistant: 'Assistant', source: 'Source:', duree: 'Answered in {ms} ms',
      modes: { 'hors-ligne': 'Offline', 'conversation': 'Offline', 'hors-sujet': 'Off topic', 'incertain': 'Not sure', 'ia-locale': 'Local AI', 'en-ligne': 'Online' },
      reflechit: 'The AI is thinking…', iaPrete: 'Local AI ready', enLignePret: 'Online AI ready',
      enLigneLabel: 'Use the online AI (Gemini)',
      aideEnLigne1: "Online, your question (never your identity) and 3 of the assistant's cards are sent to Gemini (Google) to write the answer. The source shown is the card's source.",
      aideEnLigne2: 'Offline, or if you turn off the online AI below, nothing leaves your device: the answer is computed on it.',
      proposer: 'Did you mean:', exemples: 'For example:',
      ecouter: 'Read aloud', arreter: 'Stop reading', ecouterLabel: 'Read aloud the answer',
      parlerLabel: 'Speak: dictate your question (Ctrl+Space)', parlerTitre: 'Speak (Ctrl+Space)',
      aideVoix: 'Help: voice, online AI and privacy',
      aideVoix1: '🔊 Read aloud: the answer is read by a voice installed on your device, without Internet.',
      aideVoix2: '🎤 Speak (or Ctrl+Space): say your question. Listening stops after 2 seconds of silence, or when you press again. The text appears in the field, then the question is sent.',
      aideVoix3: "Online, the browser's speech recognition is used: it may send the audio to that browser's recognition service (for example Google for Chrome).",
      aideVoix4: 'Offline, recognition runs on your device with Whisper tiny, downloaded once the first time you press 🎤 (about 63 MB).',
      aideVoix5: 'The audio is never recorded: it stays in memory while it is transcribed, then it is erased.',
      reseauOui: 'Network: connected', reseauNon: 'Network: off — the assistant still answers',
      pret: 'Available offline', chargement: 'Loading cards…',
      erreur: 'Could not load the cards. Reload the page once connected.',
      questions: ['Does it work without Internet?', 'Is my data stored?', 'How do I install the app?']
    },
    ar: {
      titre: 'مساعد الذكاء الاصطناعي المقتصد', aller: 'انتقل إلى السؤال', choixLangue: 'اختر اللغة',
      versSombre: 'التبديل إلى الوضع الداكن', versClair: 'التبديل إلى الوضع الفاتح',
      badgeTitre: 'تُحسب الإجابات على جهازك، بدون إنترنت.',
      intro: 'اطرح سؤالا. تُحسب الإجابة على جهازك، حتى بدون إنترنت.',
      conversation: 'المحادثة', suggestionsLabel: 'أسئلة مقترحة',
      label: 'سؤالك', exemple: 'مثال: هل يعمل بدون إنترنت؟', envoyer: 'إرسال',
      pied: 'تُحسب الإجابات على جهازك. لا يُحفظ أي سؤال.',
      vous: 'أنت', assistant: 'المساعد', source: 'المصدر:', duree: 'الإجابة في {ms} ميلي ثانية',
      modes: { 'hors-ligne': 'بدون إنترنت', 'conversation': 'بدون إنترنت', 'hors-sujet': 'خارج الموضوع', 'incertain': 'غير متأكد', 'ia-locale': 'ذكاء اصطناعي محلي', 'en-ligne': 'عبر الإنترنت' },
      reflechit: 'الذكاء الاصطناعي يفكر…', iaPrete: 'الذكاء الاصطناعي المحلي جاهز', enLignePret: 'الذكاء الاصطناعي عبر الإنترنت جاهز',
      enLigneLabel: 'استخدام الذكاء الاصطناعي عبر الإنترنت (Gemini)',
      aideEnLigne1: 'عبر الإنترنت، يُرسل سؤالك (وليس هويتك أبدا) و3 بطاقات من المساعد إلى Gemini (Google) لصياغة الإجابة. المصدر المعروض هو مصدر البطاقة.',
      aideEnLigne2: 'بدون إنترنت، أو إذا عطلت الذكاء الاصطناعي عبر الإنترنت أدناه، لا يخرج أي شيء من جهازك: تُحسب الإجابة عليه.',
      proposer: 'ربما تقصد:', exemples: 'مثلا:',
      ecouter: 'اقرأ', arreter: 'إيقاف القراءة', ecouterLabel: 'اقرأ الإجابة بصوت عال',
      parlerLabel: 'تكلم: أمل سؤالك (Ctrl+Space)', parlerTitre: 'تكلم (Ctrl+Space)',
      aideVoix: 'مساعدة: الصوت والذكاء الاصطناعي عبر الإنترنت والخصوصية',
      aideVoix1: '🔊 اقرأ: تُقرأ الإجابة بصوت مثبت على جهازك، بدون إنترنت.',
      aideVoix2: '🎤 تكلم (أو Ctrl+Space): قل سؤالك. يتوقف الاستماع بعد ثانيتين من الصمت، أو عند الضغط مرة أخرى. يظهر النص في الخانة ثم يُرسل السؤال.',
      aideVoix3: 'عبر الإنترنت، يُستخدم التعرف على الصوت في المتصفح: قد يرسل الصوت إلى خدمة التعرف التابعة لهذا المتصفح (مثل Google في Chrome).',
      aideVoix4: 'بدون إنترنت، يتم التعرف على جهازك بنموذج Whisper tiny، الذي يُنزّل مرة واحدة عند أول ضغط على 🎤 (حوالي 63 ميغابايت).',
      aideVoix5: 'لا يُحفظ الصوت أبدا: يبقى في الذاكرة حتى يُكتب نصه، ثم يُمحى.',
      reseauOui: 'الشبكة: متصلة', reseauNon: 'الشبكة: مقطوعة — المساعد يجيب رغم ذلك',
      pret: 'متاح بدون إنترنت', chargement: 'جار تحميل البطاقات…',
      erreur: 'تعذر تحميل البطاقات. أعد تحميل الصفحة عند الاتصال.',
      questions: ['هل يعمل المساعد بدون إنترنت؟', 'هل تُحفظ أسئلتي؟', 'كيف أغير اللغة؟']
    }
  };
  var VOIX = { fr: 'fr-FR', en: 'en-US', ar: 'ar-SA' };
  // Icônes SVG (constantes du code, jamais de texte venu de l'utilisateur).
  var ICONES = {
    avatar: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M6.3 6.3l2.1 2.1M15.6 15.6l2.1 2.1M6.3 17.7l2.1-2.1M15.6 8.4l2.1-2.1"/><circle cx="12" cy="12" r="2.2"/>',
    lire: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
    arreter: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
    lune: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
    soleil: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
  };
  function icone(nom) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.innerHTML = ICONES[nom];
    return svg;
  }
  function avatar() {
    var a = element('span', 'avatar');
    a.setAttribute('aria-hidden', 'true');
    a.appendChild(icone('avatar'));
    return a;
  }
  var CLE_LANGUE = 'frugal-ai-langue'; // données gardées : la langue, le thème (theme.js) et le choix « IA en ligne »
  var CLE_EN_LIGNE = 'frugal-ai-en-ligne'; // « non » si l'utilisateur refuse l'IA en ligne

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
    majTheme();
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
    if (ia.gemini && enLigneAutorise() && navigator.onLine) morceaux.push(T().enLignePret);
    if (ia.dispo) morceaux.push(T().iaPrete);
    reseau.textContent = morceaux.join(' · ');
    var statut = reseau.parentNode;
    statut.classList.toggle('statut-erreur', etatChargement === 'erreur');
    statut.classList.toggle('statut-coupe', etatChargement !== 'erreur' && !navigator.onLine);
    statut.classList.toggle('statut-pret', etatChargement === 'pret' && navigator.onLine);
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
    li.appendChild(avatar());
    var corps = li.appendChild(element('div', 'corps'));
    corps.appendChild(element('span', 'visuel-cache', T().assistant + ' : '));
    // La réponse est dans la langue de la question, qui peut différer de l'interface.
    var lr = r.langue || langue, texte = element('p', 'texte', r.texte);
    texte.lang = lr;
    texte.dir = lr === 'ar' ? 'rtl' : 'ltr';
    corps.appendChild(texte);
    var meta = element('div', 'meta');
    if (synthese) meta.appendChild(boutonEcouter(r.texte, lr));
    if (r.source) meta.appendChild(ligneSource(r.source));
    meta.appendChild(element('span', 'duree', T().duree.replace('{ms}', duree < 100 ? duree.toFixed(1) : Math.round(duree))));
    meta.appendChild(element('span', 'mode mode-' + r.mode, T().modes[r.mode]));
    corps.appendChild(meta);
    // Pas sûr : 3 questions proches à essayer, dans la langue de la question.
    if (r.suggestions && r.suggestions.length) {
      var titre = element('p', 'proposer', TEXTES[lr][r.exemples ? 'exemples' : 'proposer']);
      titre.id = 'proposer-' + (++compteur);
      titre.lang = lr;
      titre.dir = lr === 'ar' ? 'rtl' : 'ltr';
      corps.appendChild(titre);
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
      corps.appendChild(zone);
    }
    fil.appendChild(li);
    li.scrollIntoView({ block: 'nearest' });
    derniere = r; // mémoire courte pour « oui » / « non », seulement tant que la page est ouverte
  }
  var derniere = null;

  /* Rédaction par un modèle (facultative), essayée dans cet ordre :
     1. en ligne : Gemini, par le serveur (server.js ou Netlify Function) qui garde la clé ; seulement si Internet est là
        et si l'utilisateur ne l'a pas refusé (interrupteur « Utiliser l'IA en ligne ») ;
     2. Ollama sur cette machine (server.js seulement) ; navigator.onLine n'est pas consulté : localhost répond Wi-Fi coupé ;
     3. sinon, ou en cas d'échec, de délai ou de JE_NE_SAIS_PAS : la réponse du classifieur + BM25, sans message d'erreur.
     Sans /api/etat (simple serveur de fichiers), tout marche comme avant. */
  var DELAIS = { gemini: 7000, ollama: 16000 }; // ms ; le serveur coupe lui-même à 6 s et 15 s
  var MODES = { gemini: 'en-ligne', ollama: 'ia-locale' };
  var ia = { dispo: false, gemini: false, verifie: 0, enCours: false };
  function verifierIA(force) {
    if (ia.enCours || (!force && Date.now() - ia.verifie < 30000)) return;
    ia.enCours = true;
    fetch('api/etat', { cache: 'no-store' })
      .then(function (rep) { return rep.ok ? rep.json() : {}; })
      .then(function (e) { ia.dispo = !!e && e.ollama === true; ia.gemini = !!e && e.gemini === true; },
        function () { ia.dispo = ia.gemini = false; })
      .then(function () { ia.enCours = false; ia.verifie = Date.now(); afficherReseau(); });
  }

  var refusEnLigne = (function () { try { return localStorage.getItem(CLE_EN_LIGNE) === 'non'; } catch (e) { return false; } })();
  function enLigneAutorise() { return !refusEnLigne; }

  function demanderIA(question, langueQ, ids, moteur) {
    var ctrl = new AbortController(), minuteur = setTimeout(function () { ctrl.abort(); }, DELAIS[moteur]);
    return fetch('api/ask', {
      method: 'POST', cache: 'no-store', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: question, langue: langueQ, passages: ids, moteur: moteur })
    }).then(function (rep) {
      clearTimeout(minuteur);
      if (!rep.ok) throw new Error('HTTP ' + rep.status);
      return rep.json();
    }, function (e) { clearTimeout(minuteur); throw e; });
  }

  function messageAttente() {
    var li = element('li', 'message message-attente');
    li.setAttribute('aria-busy', 'true');
    li.appendChild(avatar());
    li.appendChild(element('div', 'corps')).appendChild(element('p', '', T().reflechit));
    fil.appendChild(li);
    li.scrollIntoView({ block: 'nearest' });
    return li;
  }

  // Diagnostic dans la console du navigateur, sans le texte de la question (rien n'est enregistré).
  function journal(r, duree) {
    var dg = r.diagnostic;
    if (!dg) return;
    console.info('[Frugal AI] ' + dg.chemin + ' · classifieur : ' + (dg.classe || '—') + ' (confiance ' + dg.confiance +
      ', n-grammes connus ' + dg.couverture + ') · BM25 : ' + (dg.bm25 ? dg.bm25.id + ' ' + dg.bm25.score : '—') +
      ' → ' + r.mode + (r.id ? ' ' + r.id : '') + ' en ' + duree.toFixed(1) + ' ms');
  }

  var occupe = false;
  // La barre de saisie grandit avec le texte (12 rem au plus), et Envoyer s'active quand il y a du texte.
  function majChamp() {
    bouton.disabled = !pret || occupe || !champ.value.trim();
    if (!CSS.supports || !CSS.supports('field-sizing', 'content')) {
      champ.style.height = 'auto';
      champ.style.height = champ.scrollHeight + 'px';
    }
  }
  function envoyer(question) {
    question = String(question || '').trim();
    if (!question || !pret || occupe) return;
    messageVous(question);
    var debut = performance.now(), r;
    try {
      r = window.FrugalAI.repondre(question, langue, derniere);
    } catch (e) {
      r = { texte: T().erreur, source: null, mode: 'incertain', score: 0 };
    }
    journal(r, performance.now() - debut);
    champ.value = '';
    majChamp();
    champ.focus();
    // Intentions (salutation, merci, insulte, vie privée, oui/non…) et hors sujet : jamais envoyées à un modèle
    // (passages() ne rend que des fiches, et rien pour ces réponses).
    var moteurs = [];
    if (ia.gemini && enLigneAutorise() && navigator.onLine) moteurs.push('gemini');
    if (ia.dispo) moteurs.push('ollama');
    var ids = moteurs.length && r.diagnostic ? window.FrugalAI.passages(question, r) : [];
    if (!ids.length) {
      messageAssistant(r, performance.now() - debut);
      verifierIA(false);
      return;
    }
    occupe = true;
    majChamp();
    var attente = messageAttente();
    // Essaie chaque moteur dans l'ordre ; le premier qui donne une réponse vérifiée gagne.
    function essayer(i) {
      if (i >= moteurs.length) return Promise.resolve(r);
      var m = moteurs[i];
      return demanderIA(question, r.langue, ids, m).then(function (g) {
        if (g.statut !== 'ok') { console.info('[Frugal AI] ' + m + ' : pas de réponse sûre → suivant'); return essayer(i + 1); }
        console.info('[Frugal AI] ' + m + ' (' + ids.join(', ') + ') → ' + g.id + ' en ' + g.duree + ' ms');
        return { texte: g.texte, source: g.source, mode: MODES[m], id: g.id, langue: r.langue };
      }, function (e) {
        // Indisponible ou délai dépassé : moteur suivant ; l'état sera revérifié plus tard.
        console.info('[Frugal AI] ' + m + ' indisponible (' + (e.name === 'AbortError' ? 'délai' : e.message) + ') → suivant');
        if (m === 'ollama') ia.dispo = false;
        if (m === 'gemini' && !/HTTP 429/.test(e.message)) ia.gemini = false;
        ia.verifie = Date.now();
        afficherReseau();
        return essayer(i + 1);
      });
    }
    essayer(0).then(function (rep) {
      fil.removeChild(attente);
      occupe = false;
      majChamp();
      messageAssistant(rep, performance.now() - debut);
    });
  }

  /* Lecture vocale : seulement avec une voix locale de l'appareil (fonctionne hors ligne).
     Sans voix locale pour la langue, le bouton « 🔊 Lire » est caché. */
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
    lectureEnCours.title = TEXTES[lectureEnCours.dataset.langue].ecouter;
    lectureEnCours.replaceChildren(icone('lire'));
    lectureEnCours = null;
  }

  function boutonEcouter(texte, l) {
    var b = element('button', 'icone ecouter');
    b.type = 'button';
    b.title = T().ecouter;
    b.appendChild(icone('lire'));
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
      b.title = TEXTES[l].arreter;
      b.replaceChildren(icone('arreter'));
      synthese.speak(u);
    });
    return b;
  }

  /* Thème clair / sombre (theme.js) : soleil en sombre, lune en clair ; le libellé dit ce que fait le clic. */
  var boutonTheme = document.getElementById('theme');
  function majTheme() {
    if (!boutonTheme || !window.FrugalTheme) return;
    var sombre = window.FrugalTheme.actuel() === 'sombre';
    var libelle = sombre ? T().versClair : T().versSombre;
    boutonTheme.setAttribute('aria-pressed', String(sombre));
    boutonTheme.setAttribute('aria-label', libelle);
    boutonTheme.title = libelle;
    var svg = icone(sombre ? 'soleil' : 'lune');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    boutonTheme.replaceChildren(svg);
  }
  if (boutonTheme && window.FrugalTheme) {
    boutonTheme.addEventListener('click', function () { window.FrugalTheme.basculer(); majTheme(); });
    window.FrugalTheme.quandAppareilChange(majTheme);
  } else if (boutonTheme) {
    boutonTheme.hidden = true;
  }

  /* Interrupteur « Utiliser l'IA en ligne » (aide) : activé par défaut ; le refus est gardé dans localStorage. */
  var interrupteur = document.getElementById('en-ligne');
  if (interrupteur) {
    interrupteur.checked = enLigneAutorise();
    interrupteur.addEventListener('change', function () {
      refusEnLigne = !interrupteur.checked;
      try {
        if (interrupteur.checked) localStorage.removeItem(CLE_EN_LIGNE); else localStorage.setItem(CLE_EN_LIGNE, 'non');
      } catch (e) { /* stockage bloqué : le choix vaut jusqu'à la fermeture de la page */ }
      afficherReseau();
    });
  }

  /* Démarrage */
  document.querySelectorAll('[data-lang]').forEach(function (b) {
    b.addEventListener('click', function () { appliquerLangue(b.dataset.lang); });
  });
  document.getElementById('formulaire').addEventListener('submit', function (e) {
    e.preventDefault();
    envoyer(champ.value);
  });
  champ.addEventListener('input', majChamp);
  champ.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); envoyer(champ.value); }
  });
  window.addEventListener('online', function () { afficherReseau(); verifierIA(true); });
  window.addEventListener('offline', afficherReseau);
  if (synthese) {
    synthese.addEventListener('voiceschanged', majBoutonsEcouter);
    synthese.getVoices(); // déclenche le chargement des voix
  }

  appliquerLangue(langue);

  // 🎤 Parler (voix.js) : le texte reconnu s'affiche dans le champ, puis la question part toute seule.
  function brancherVoix() {
    var micro = document.getElementById('parler');
    if (!micro || !window.FrugalVoix) return;
    micro.disabled = false;
    window.FrugalVoix.brancher({
      bouton: micro, champ: champ,
      etat: document.getElementById('voix-etat'),
      telechargement: document.getElementById('voix-telechargement'),
      telechargementTexte: document.getElementById('voix-telechargement-texte'),
      progression: document.getElementById('voix-progression'),
      langue: function () { return langue; },
      quandTexte: function (texte) {
        champ.value = texte;
        majChamp();
        setTimeout(function () { envoyer(texte); }, 600); // le temps de voir le texte reconnu
      },
      // Mesures dans la console, sans le texte dicté.
      mesure: function (m) {
        console.info('[Frugal AI] voix : ' + (m.type === 'chargement' ? 'Whisper chargé en ' + m.duree + ' ms (' + (m.taille / 1048576).toFixed(1) + ' Mo)'
          : 'transcription de ' + m.secondes + ' s d\'audio en ' + m.duree + ' ms'));
      }
    });
  }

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
      champ.disabled = false;
      majChamp();
      brancherVoix();
      afficherSuggestions();
      afficherReseau();
      verifierIA(true);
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

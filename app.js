/* app.js — Interface de l'assistant : langue FR/EN/AR, fil de conversation, lecture vocale.
   Aucune question n'est enregistrée : elles ne vivent que dans la page ouverte. */
(function () {
  'use strict';

  var TEXTES = {
    fr: {
      titre: 'Assistant Frugal AI', aller: 'Aller à la question',
      reglages: 'Réglages', langueLegende: 'Langue', themeLegende: 'Thème', themeClair: 'Clair', themeSombre: 'Sombre', themeAuto: 'Auto',
      intro: 'Posez une question. La réponse est calculée sur votre appareil, même sans Internet.',
      conversation: 'Conversation', suggestionsLabel: 'Questions proposées',
      label: 'Votre question', exemple: 'Ex. : Ça marche sans Internet ?', envoyer: 'Envoyer',
      pied: "Réponses calculées sur votre appareil. Aucune question n'est enregistrée.",
      vous: 'Vous', assistant: 'Assistant', source: 'Source :', duree: 'Réponse en {ms} ms',
      modes: { 'hors-ligne': 'Local', 'conversation': 'Local', 'hors-sujet': 'Hors sujet', 'incertain': 'Pas sûr', 'ia-locale': 'IA locale', 'en-ligne': 'En ligne' },
      reflechit: "L'IA réfléchit…", iaPrete: 'IA locale prête',
      enLigneLabel: "Utiliser l'IA en ligne (Gemini)",
      aideEnLigne1: "En ligne, votre question (jamais votre identité) et 3 fiches de l'assistant sont envoyées à Gemini (Google) pour rédiger la réponse. La source affichée est celle de la fiche.",
      aideEnLigne2: "Hors ligne, ou si vous désactivez l'IA en ligne dans les réglages (⚙️), rien ne sort de votre appareil : la réponse est calculée sur place.",
      proposer: 'Vous vouliez peut-être demander :', exemples: 'Par exemple :',
      ecouter: 'Lire', arreter: 'Arrêter la lecture', ecouterLabel: 'Lire la réponse à voix haute',
      parlerLabel: 'Parler : dicter votre question (Ctrl+Espace)', parlerTitre: 'Parler (Ctrl+Espace)',
      aideVoix: 'Aide : voix, IA en ligne et vie privée',
      aideVoix1: '🔊 Lire : la réponse est lue par une voix installée sur votre appareil, sans Internet.',
      aideVoix2: "🎤 Parler (ou Ctrl+Espace) : dites votre question. L'écoute s'arrête après 2 secondes de silence, ou quand vous appuyez de nouveau. Le texte s'affiche dans le champ, puis la question part.",
      aideVoix3: "En ligne, la reconnaissance vocale du navigateur est utilisée : elle peut envoyer l'audio au service de reconnaissance de ce navigateur (par exemple Google pour Chrome).",
      aideVoix4: "Hors ligne, la reconnaissance se fait sur votre appareil avec Whisper tiny, téléchargé une seule fois au premier appui sur 🎤 (environ 63 Mo).",
      aideVoix5: "L'audio n'est jamais enregistré : il reste en mémoire le temps d'être transcrit, puis il est effacé.",
      enLigneGemini: 'En ligne · Gemini prêt', enLigneSansGemini: 'En ligne · Gemini indisponible', enLigneRefus: 'En ligne · IA en ligne désactivée',
      enLigneSeul: 'En ligne', horsLigne: 'Hors ligne',
      memLocal: '{v} de mémoire', memEnLigne: "0 Mo sur l'appareil (calcul chez Google)", memOllama: '{v} (modèle Ollama)',
      unites: ['Mo', 'Go', 'octets'], tMoteur: 'Moteur', tTemps: 'Temps', tMemoire: 'Mémoire', tEnvoye: 'Données envoyées', tRien: 'aucune',
      tMemJs: 'mémoire JavaScript de la page', tMemOllama: 'mémoire du modèle, mesurée par Ollama', tMemGemini: 'aucune sur l’appareil',
      nomsMoteurs: { local: 'classifieur + BM25, sur l’appareil', gemini: 'Gemini (Google), en ligne', ollama: 'Ollama, sur cet ordinateur' },
      pret: 'Disponible hors ligne', chargement: 'Chargement des fiches…',
      erreur: 'Impossible de charger les fiches. Rechargez la page une fois connecté.',
      questions: ['Ça marche sans Internet ?', 'Mes questions sont-elles enregistrées ?', "C'est quoi l'IA frugale ?"]
    },
    en: {
      titre: 'Frugal AI Assistant', aller: 'Skip to the question',
      reglages: 'Settings', langueLegende: 'Language', themeLegende: 'Theme', themeClair: 'Light', themeSombre: 'Dark', themeAuto: 'Auto',
      intro: 'Ask a question. The answer is computed on your device, even without Internet.',
      conversation: 'Conversation', suggestionsLabel: 'Suggested questions',
      label: 'Your question', exemple: 'E.g. Does it work without Internet?', envoyer: 'Send',
      pied: 'Answers computed on your device. No question is stored.',
      vous: 'You', assistant: 'Assistant', source: 'Source:', duree: 'Answered in {ms} ms',
      modes: { 'hors-ligne': 'Local', 'conversation': 'Local', 'hors-sujet': 'Off topic', 'incertain': 'Not sure', 'ia-locale': 'Local AI', 'en-ligne': 'Online' },
      reflechit: 'The AI is thinking…', iaPrete: 'Local AI ready',
      enLigneLabel: 'Use the online AI (Gemini)',
      aideEnLigne1: "Online, your question (never your identity) and 3 of the assistant's cards are sent to Gemini (Google) to write the answer. The source shown is the card's source.",
      aideEnLigne2: 'Offline, or if you turn off the online AI in the settings (⚙️), nothing leaves your device: the answer is computed on it.',
      proposer: 'Did you mean:', exemples: 'For example:',
      ecouter: 'Read aloud', arreter: 'Stop reading', ecouterLabel: 'Read aloud the answer',
      parlerLabel: 'Speak: dictate your question (Ctrl+Space)', parlerTitre: 'Speak (Ctrl+Space)',
      aideVoix: 'Help: voice, online AI and privacy',
      aideVoix1: '🔊 Read aloud: the answer is read by a voice installed on your device, without Internet.',
      aideVoix2: '🎤 Speak (or Ctrl+Space): say your question. Listening stops after 2 seconds of silence, or when you press again. The text appears in the field, then the question is sent.',
      aideVoix3: "Online, the browser's speech recognition is used: it may send the audio to that browser's recognition service (for example Google for Chrome).",
      aideVoix4: 'Offline, recognition runs on your device with Whisper tiny, downloaded once the first time you press 🎤 (about 63 MB).',
      aideVoix5: 'The audio is never recorded: it stays in memory while it is transcribed, then it is erased.',
      enLigneGemini: 'Online · Gemini ready', enLigneSansGemini: 'Online · Gemini unavailable', enLigneRefus: 'Online · online AI turned off',
      enLigneSeul: 'Online', horsLigne: 'Offline',
      memLocal: '{v} of memory', memEnLigne: '0 MB on the device (computed by Google)', memOllama: '{v} (Ollama model)',
      unites: ['MB', 'GB', 'bytes'], tMoteur: 'Engine', tTemps: 'Time', tMemoire: 'Memory', tEnvoye: 'Data sent', tRien: 'none',
      tMemJs: 'JavaScript memory of the page', tMemOllama: 'model memory, measured by Ollama', tMemGemini: 'none on the device',
      nomsMoteurs: { local: 'classifier + BM25, on the device', gemini: 'Gemini (Google), online', ollama: 'Ollama, on this computer' },
      pret: 'Available offline', chargement: 'Loading cards…',
      erreur: 'Could not load the cards. Reload the page once connected.',
      questions: ['Does it work without Internet?', 'Is my data stored?', 'How do I install the app?']
    },
    ar: {
      titre: 'مساعد الذكاء الاصطناعي المقتصد', aller: 'انتقل إلى السؤال',
      reglages: 'الإعدادات', langueLegende: 'اللغة', themeLegende: 'المظهر', themeClair: 'فاتح', themeSombre: 'داكن', themeAuto: 'تلقائي',
      intro: 'اطرح سؤالا. تُحسب الإجابة على جهازك، حتى بدون إنترنت.',
      conversation: 'المحادثة', suggestionsLabel: 'أسئلة مقترحة',
      label: 'سؤالك', exemple: 'مثال: هل يعمل بدون إنترنت؟', envoyer: 'إرسال',
      pied: 'تُحسب الإجابات على جهازك. لا يُحفظ أي سؤال.',
      vous: 'أنت', assistant: 'المساعد', source: 'المصدر:', duree: 'الإجابة في {ms} ميلي ثانية',
      modes: { 'hors-ligne': 'محلي', 'conversation': 'محلي', 'hors-sujet': 'خارج الموضوع', 'incertain': 'غير متأكد', 'ia-locale': 'ذكاء اصطناعي محلي', 'en-ligne': 'عبر الإنترنت' },
      reflechit: 'الذكاء الاصطناعي يفكر…', iaPrete: 'الذكاء الاصطناعي المحلي جاهز',
      enLigneLabel: 'استخدام الذكاء الاصطناعي عبر الإنترنت (Gemini)',
      aideEnLigne1: 'عبر الإنترنت، يُرسل سؤالك (وليس هويتك أبدا) و3 بطاقات من المساعد إلى Gemini (Google) لصياغة الإجابة. المصدر المعروض هو مصدر البطاقة.',
      aideEnLigne2: 'بدون إنترنت، أو إذا عطلت الذكاء الاصطناعي عبر الإنترنت في الإعدادات (⚙️)، لا يخرج أي شيء من جهازك: تُحسب الإجابة عليه.',
      proposer: 'ربما تقصد:', exemples: 'مثلا:',
      ecouter: 'اقرأ', arreter: 'إيقاف القراءة', ecouterLabel: 'اقرأ الإجابة بصوت عال',
      parlerLabel: 'تكلم: أمل سؤالك (Ctrl+Space)', parlerTitre: 'تكلم (Ctrl+Space)',
      aideVoix: 'مساعدة: الصوت والذكاء الاصطناعي عبر الإنترنت والخصوصية',
      aideVoix1: '🔊 اقرأ: تُقرأ الإجابة بصوت مثبت على جهازك، بدون إنترنت.',
      aideVoix2: '🎤 تكلم (أو Ctrl+Space): قل سؤالك. يتوقف الاستماع بعد ثانيتين من الصمت، أو عند الضغط مرة أخرى. يظهر النص في الخانة ثم يُرسل السؤال.',
      aideVoix3: 'عبر الإنترنت، يُستخدم التعرف على الصوت في المتصفح: قد يرسل الصوت إلى خدمة التعرف التابعة لهذا المتصفح (مثل Google في Chrome).',
      aideVoix4: 'بدون إنترنت، يتم التعرف على جهازك بنموذج Whisper tiny، الذي يُنزّل مرة واحدة عند أول ضغط على 🎤 (حوالي 63 ميغابايت).',
      aideVoix5: 'لا يُحفظ الصوت أبدا: يبقى في الذاكرة حتى يُكتب نصه، ثم يُمحى.',
      enLigneGemini: 'متصل · Gemini جاهز', enLigneSansGemini: 'متصل · Gemini غير متاح', enLigneRefus: 'متصل · الذكاء الاصطناعي عبر الإنترنت معطل',
      enLigneSeul: 'متصل', horsLigne: 'غير متصل',
      memLocal: '{v} من الذاكرة', memEnLigne: '0 ميغابايت على الجهاز (الحساب لدى Google)', memOllama: '{v} (نموذج Ollama)',
      unites: ['ميغابايت', 'غيغابايت', 'بايت'], tMoteur: 'المحرك', tTemps: 'الوقت', tMemoire: 'الذاكرة', tEnvoye: 'البيانات المرسلة', tRien: 'لا شيء',
      tMemJs: 'ذاكرة JavaScript للصفحة', tMemOllama: 'ذاكرة النموذج كما يقيسها Ollama', tMemGemini: 'لا شيء على الجهاز',
      nomsMoteurs: { local: 'مصنف + BM25 على الجهاز', gemini: 'Gemini (Google) عبر الإنترنت', ollama: 'Ollama على هذا الحاسوب' },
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
    arreter: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>'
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
  var CLE_LANGUE = 'frugal-ai-langue'; // données gardées : la langue choisie à la main, le thème (theme.js) et le choix « IA en ligne »
  var CLE_EN_LIGNE = 'frugal-ai-en-ligne'; // « non » si l'utilisateur refuse l'IA en ligne

  var racine = document.documentElement;
  var fil = document.getElementById('fil');
  var champ = document.getElementById('question');
  var bouton = document.getElementById('envoyer');
  var reseau = document.getElementById('reseau');
  var choixManuel = false; // langue choisie dans ⚙️ (ou ?lang=) : l'interface ne suit plus la langue des questions
  var langue = langueDeDepart();
  var pret = false, horsLignePret = false, etatChargement = 'chargement';
  var synthese = 'speechSynthesis' in window ? window.speechSynthesis : null;
  var lectureEnCours = null;

  function T() { return TEXTES[langue]; }

  // 1. ?lang= (démo, tests) ; 2. choix manuel gardé ; 3. langue du navigateur ; 4. français.
  function langueDeDepart() {
    var demandee = new URLSearchParams(location.search).get('lang');
    if (TEXTES[demandee]) { choixManuel = true; return demandee; }
    try { var gardee = localStorage.getItem(CLE_LANGUE); if (TEXTES[gardee]) { choixManuel = true; return gardee; } } catch (e) { /* stockage bloqué */ }
    var nav = (navigator.language || 'fr').slice(0, 2);
    return TEXTES[nav] ? nav : 'fr';
  }

  // Sans choix manuel, l'interface passe dans la langue de la question (si elle est assez nette).
  function suivreLangue(question, r) {
    var lq = r && r.langue;
    if (choixManuel || !TEXTES[lq] || lq === langue) return;
    var nette = /[\u0600-\u06FF]/.test(question) || question.split(/\s+/).length >= 2 || r.mode === 'conversation';
    if (!nette) return;
    console.info('[Frugal AI] langue de l’interface : ' + langue + ' → ' + lq + ' (langue de la question)');
    appliquerLangue(lq, false);
  }

  function element(balise, classe, texte) {
    var el = document.createElement(balise);
    if (classe) el.className = classe;
    if (texte) el.textContent = texte; // textContent : jamais d'HTML injecté
    return el;
  }

  function appliquerLangue(l, manuel) {
    langue = l;
    racine.lang = l;
    racine.dir = l === 'ar' ? 'rtl' : 'ltr';
    document.title = T().titre;
    document.querySelectorAll('[data-t]').forEach(function (el) { el.textContent = T()[el.dataset.t]; });
    document.querySelectorAll('[data-ta]').forEach(function (el) { el.setAttribute('aria-label', T()[el.dataset.ta]); });
    document.querySelectorAll('[data-tt]').forEach(function (el) { el.title = T()[el.dataset.tt]; });
    document.querySelectorAll('[data-tp]').forEach(function (el) { el.placeholder = T()[el.dataset.tp]; });
    document.querySelectorAll('[data-lang]').forEach(function (b) { b.checked = b.dataset.lang === l; });
    afficherSuggestions();
    afficherReseau();
    majTheme();
    if (manuel) {
      choixManuel = true;
      try { localStorage.setItem(CLE_LANGUE, l); } catch (e) { /* stockage bloqué : sans gravité */ }
    }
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

  // État en haut : « En ligne · Gemini prêt » (vert), « En ligne · Gemini indisponible » (orange),
  // « Hors ligne » (gris) seulement si navigator.onLine est faux. Détails (hors ligne prêt, Ollama) au survol.
  function afficherReseau() {
    var texte, classe = '';
    if (etatChargement !== 'pret') { texte = T()[etatChargement]; if (etatChargement === 'erreur') classe = 'statut-erreur'; }
    else if (!navigator.onLine) texte = T().horsLigne;
    else if (!enLigneAutorise()) texte = T().enLigneRefus;
    else if (!ia.verifie) texte = T().enLigneSeul;
    else if (ia.gemini) { texte = T().enLigneGemini; classe = 'statut-pret'; }
    else { texte = T().enLigneSansGemini; classe = 'statut-coupe'; }
    reseau.textContent = texte;
    var statut = reseau.parentNode, details = [];
    if (horsLignePret) details.push(T().pret);
    if (ia.dispo) details.push(T().iaPrete);
    statut.title = details.join(' · ');
    statut.classList.remove('statut-pret', 'statut-coupe', 'statut-erreur');
    if (classe) statut.classList.add(classe);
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

  // Nombres et tailles dans la langue de l'interface (virgule décimale en français).
  function nombre(x, decimales) { var t = x.toFixed(decimales); return langue === 'fr' ? t.replace('.', ',') : t; }
  function taille(octets) {
    var u = T().unites, mo = octets / 1048576;
    return mo >= 1024 ? nombre(mo / 1024, 1) + ' ' + u[1] : nombre(mo, 1) + ' ' + u[0];
  }
  // Mémoire selon le moteur ; null si la mesure n'existe pas (performance.memory : navigateurs Chromium seulement).
  function memoire(info) {
    if (info.moteur === 'gemini') return { texte: T().memEnLigne, detail: T().tMemGemini };
    if (info.moteur === 'ollama') return info.memoire ? { texte: T().memOllama.replace('{v}', taille(info.memoire)), detail: T().tMemOllama } : null;
    var pm = performance.memory;
    return pm && pm.usedJSHeapSize ? { texte: T().memLocal.replace('{v}', taille(pm.usedJSHeapSize)), detail: T().tMemJs } : null;
  }

  var compteur = 0;
  function messageAssistant(r, duree, info) {
    info = info || { moteur: 'local', envoye: 0 };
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
    var temps = T().duree.replace('{ms}', duree < 100 ? nombre(duree, 1) : String(Math.round(duree)));
    meta.appendChild(element('span', 'duree', temps));
    var mem = memoire(info);
    if (mem) meta.appendChild(element('span', 'memoire', mem.texte));
    meta.appendChild(element('span', 'mode mode-' + r.mode, T().modes[r.mode]));
    // Au survol : moteur, temps, mémoire, données envoyées.
    meta.title = [T().tMoteur + ' : ' + T().nomsMoteurs[info.moteur], T().tTemps + ' : ' + temps,
      T().tMemoire + ' : ' + (mem ? mem.texte + ' (' + mem.detail + ')' : '—'),
      T().tEnvoye + ' : ' + (info.envoye ? info.envoye + ' ' + T().unites[2] : T().tRien)].join('\n');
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
    afficherReseau();
  }
  var derniere = null;

  /* Rédaction par un modèle (facultative), essayée dans cet ordre :
     1. en ligne : Gemini, par le serveur (server.js ou Netlify Function) qui garde la clé ; seulement si Internet est là
        et si l'utilisateur ne l'a pas refusé (interrupteur « Utiliser l'IA en ligne ») ;
     2. Ollama sur cette machine (server.js seulement) ; navigator.onLine n'est pas consulté : localhost répond Wi-Fi coupé ;
     3. sinon, ou en cas d'échec, de délai ou de JE_NE_SAIS_PAS : la réponse du classifieur + BM25, sans message d'erreur.
     Sans /api/etat (simple serveur de fichiers), tout marche comme avant. */
  var DELAIS = { gemini: 11000, ollama: 16000 }; // ms ; le serveur coupe lui-même à 10 s et 15 s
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

  // `envoi.octets` reçoit la taille de ce qui part du navigateur (affichée au survol de la réponse).
  function demanderIA(question, langueQ, ids, moteur, envoi) {
    var ctrl = new AbortController(), minuteur = setTimeout(function () { ctrl.abort(); }, DELAIS[moteur]);
    var corps = JSON.stringify({ question: question, langue: langueQ, passages: ids, moteur: moteur });
    envoi.octets += new Blob([corps]).size;
    return fetch('api/ask', {
      method: 'POST', cache: 'no-store', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: corps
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
    suivreLangue(question, r);
    // Intentions (salutation, merci, insulte, vie privée, oui/non…) et hors sujet : jamais envoyées à un modèle
    // (passages() ne rend que des fiches, et rien pour ces réponses).
    var moteurs = [], essais = [];
    if (!navigator.onLine) essais.push('gemini : pas essayé (hors ligne)');
    else if (!enLigneAutorise()) essais.push('gemini : pas essayé (désactivé dans les réglages)');
    else if (!ia.gemini) essais.push('gemini : pas essayé (indisponible)');
    else moteurs.push('gemini');
    if (ia.dispo) moteurs.push('ollama');
    var ids = moteurs.length && r.diagnostic ? window.FrugalAI.passages(question, r) : [];
    if (!ids.length) {
      if (!r.diagnostic || r.mode === 'conversation' || r.mode === 'hors-sujet' || (moteurs.length && r.diagnostic)) {
        console.info('[Frugal AI] ' + (r.mode === 'hors-sujet' ? 'hors sujet' : 'intention') + ' : pas envoyée à Gemini' + (ia.dispo ? ' ni à Ollama' : '') + ' → réponse locale');
      } else {
        console.info('[Frugal AI] moteurs : ' + essais.concat(['ollama : ' + (ia.dispo ? 'pas essayé' : 'absent'), 'local → réponse affichée']).join(' · '));
      }
      messageAssistant(r, performance.now() - debut, { moteur: 'local', envoye: 0 });
      verifierIA(false);
      return;
    }
    if (!ia.dispo) essais.push('ollama : absent');
    occupe = true;
    majChamp();
    var attente = messageAttente(), envoi = { octets: 0 };
    // Essaie chaque moteur dans l'ordre ; le premier qui donne une réponse vérifiée gagne.
    function essayer(i) {
      if (i >= moteurs.length) { essais.push('local → réponse affichée'); return Promise.resolve({ r: r, info: { moteur: 'local' } }); }
      var m = moteurs[i], t0 = performance.now();
      return demanderIA(question, r.langue, ids, m, envoi).then(function (g) {
        var ms = Math.round(performance.now() - t0);
        if (g.statut !== 'ok') { essais.push(m + ' → pas de réponse sûre (' + ms + ' ms)'); return essayer(i + 1); }
        essais.push(m + ' → ' + g.id + ' (' + ms + ' ms)');
        return { r: { texte: g.texte, source: g.source, mode: MODES[m], id: g.id, langue: r.langue }, info: { moteur: m, memoire: g.memoire } };
      }, function (e) {
        // Indisponible ou délai dépassé : moteur suivant ; l'état sera revérifié plus tard.
        essais.push(m + ' → ' + (e.name === 'AbortError' ? 'délai dépassé' : 'indisponible (' + e.message + ')'));
        if (m === 'ollama') ia.dispo = false;
        if (m === 'gemini' && !/HTTP 429/.test(e.message)) ia.gemini = false;
        ia.verifie = Date.now();
        return essayer(i + 1);
      });
    }
    essayer(0).then(function (fin) {
      console.info('[Frugal AI] moteurs (fiches ' + ids.join(', ') + ') : ' + essais.join(' · '));
      fil.removeChild(attente);
      occupe = false;
      majChamp();
      fin.info.envoye = envoi.octets;
      messageAssistant(fin.r, performance.now() - debut, fin.info);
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

  /* Réglages (⚙️) : langue, thème (Clair / Sombre / Auto), IA en ligne. Échap ferme et rend le focus au bouton. */
  var boutonReglages = document.getElementById('reglages');
  var panneau = document.getElementById('panneau-reglages');
  function ouvrirReglages(ouvrir, rendreFocus) {
    panneau.hidden = !ouvrir;
    boutonReglages.setAttribute('aria-expanded', String(ouvrir));
    if (ouvrir) (panneau.querySelector('input:checked') || panneau.querySelector('input')).focus();
    else if (rendreFocus) boutonReglages.focus();
  }
  boutonReglages.addEventListener('click', function () { ouvrirReglages(panneau.hidden, false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !panneau.hidden) { e.preventDefault(); ouvrirReglages(false, true); }
  });
  document.addEventListener('click', function (e) {
    if (!panneau.hidden && !boutonReglages.parentNode.contains(e.target)) ouvrirReglages(false, false);
  });
  boutonReglages.parentNode.addEventListener('focusout', function (e) {
    if (!panneau.hidden && e.relatedTarget && !boutonReglages.parentNode.contains(e.relatedTarget)) ouvrirReglages(false, false);
  });

  // Thème (theme.js) : coche le choix gardé (« Auto » si aucun).
  function majTheme() {
    if (!window.FrugalTheme) return;
    var pref = window.FrugalTheme.preference();
    document.querySelectorAll('input[name="theme"]').forEach(function (b) { b.checked = b.value === pref; });
  }
  document.querySelectorAll('input[name="theme"]').forEach(function (b) {
    b.addEventListener('change', function () { if (b.checked && window.FrugalTheme) { window.FrugalTheme.choisir(b.value); majTheme(); } });
  });
  if (window.FrugalTheme) window.FrugalTheme.quandAppareilChange(majTheme);

  /* Interrupteur « Utiliser l'IA en ligne » (réglages) : activé par défaut ; le refus est gardé dans localStorage. */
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
    b.addEventListener('change', function () { if (b.checked) appliquerLangue(b.dataset.lang, true); });
  });
  document.getElementById('formulaire').addEventListener('submit', function (e) {
    e.preventDefault();
    envoyer(champ.value);
  });
  champ.addEventListener('input', majChamp);
  champ.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); envoyer(champ.value); }
  });
  window.addEventListener('online', function () { afficherReseau(); verifierIA(true); });  // et offline ci-dessous
  window.addEventListener('offline', afficherReseau);
  if (synthese) {
    synthese.addEventListener('voiceschanged', majBoutonsEcouter);
    synthese.getVoices(); // déclenche le chargement des voix
  }

  appliquerLangue(langue, false);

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

/* voix.js — Bouton 🎤 Parler : la question est dictée, s'affiche dans le champ, puis part toute seule.
   Deux moteurs, choisis à chaque appui :
   - en ligne : la reconnaissance du navigateur (Web Speech API), qui peut envoyer l'audio au service de ce navigateur ;
   - hors ligne, ou si le navigateur n'en a pas : Whisper tiny sur l'appareil (voix-worker.js), téléchargé
     au premier appui sur 🎤 (jamais au démarrage), puis gardé par le service worker.
   L'audio n'est jamais enregistré : il ne vit qu'en mémoire, et il est effacé dès qu'il est transcrit. */
(function () {
  'use strict';

  var TEXTES = {
    fr: {
      ecoute: "J'écoute… Parlez, puis appuyez de nouveau sur 🎤 ou attendez 2 secondes.",
      ecouteEnLigne: "J'écoute… (reconnaissance du navigateur, en ligne)",
      transcris: 'Je transcris…',
      telecharge: 'Reconnaissance vocale hors ligne : téléchargement {charge} / {total} Mo (une seule fois)',
      charge: 'Reconnaissance vocale hors ligne : chargement {charge} / {total} Mo',
      prete: 'Reconnaissance vocale hors ligne prête ({total} Mo), disponible sans Internet.',
      bascule: "La reconnaissance en ligne ne répond pas : j'utilise la reconnaissance hors ligne. Parlez à nouveau.",
      refus: 'Micro refusé. Autorisez le micro dans les réglages du navigateur, puis appuyez de nouveau sur 🎤.',
      pasDeMicro: 'Aucun micro trouvé. Branchez un micro, puis réessayez.',
      securise: 'Le micro ne marche que sur une page sécurisée (https ou localhost).',
      aucun: "Pas de reconnaissance vocale pour l'instant : la version hors ligne n'est pas encore téléchargée. Réessayez une fois connecté.",
      rien: "Je n'ai rien entendu. Réessayez, plus près du micro.",
      erreur: 'La reconnaissance vocale a échoué. Vous pouvez réessayer ou taper votre question.'
    },
    en: {
      ecoute: "I'm listening… Speak, then press 🎤 again or wait 2 seconds.",
      ecouteEnLigne: "I'm listening… (browser recognition, online)",
      transcris: 'Transcribing…',
      telecharge: 'Offline speech recognition: downloading {charge} / {total} MB (only once)',
      charge: 'Offline speech recognition: loading {charge} / {total} MB',
      prete: 'Offline speech recognition ready ({total} MB), available without Internet.',
      bascule: 'Online recognition is not responding: switching to offline recognition. Please speak again.',
      refus: 'Microphone blocked. Allow the microphone in the browser settings, then press 🎤 again.',
      pasDeMicro: 'No microphone found. Plug one in, then try again.',
      securise: 'The microphone only works on a secure page (https or localhost).',
      aucun: 'No speech recognition yet: the offline version is not downloaded. Try again once connected.',
      rien: "I didn't hear anything. Try again, closer to the microphone.",
      erreur: 'Speech recognition failed. You can try again or type your question.'
    },
    ar: {
      ecoute: 'أنا أستمع… تكلم، ثم اضغط 🎤 مرة أخرى أو انتظر ثانيتين.',
      ecouteEnLigne: 'أنا أستمع… (التعرف على الصوت في المتصفح، عبر الإنترنت)',
      transcris: 'أكتب ما قلته…',
      telecharge: 'التعرف على الصوت بدون إنترنت: تنزيل {charge} / {total} ميغابايت (مرة واحدة)',
      charge: 'التعرف على الصوت بدون إنترنت: تحميل {charge} / {total} ميغابايت',
      prete: 'التعرف على الصوت بدون إنترنت جاهز ({total} ميغابايت).',
      bascule: 'التعرف عبر الإنترنت لا يستجيب: أستخدم التعرف بدون إنترنت. تكلم مرة أخرى.',
      refus: 'الميكروفون مرفوض. اسمح بالميكروفون في إعدادات المتصفح، ثم اضغط 🎤 مرة أخرى.',
      pasDeMicro: 'لم يُعثر على ميكروفون. صِل ميكروفونا ثم أعد المحاولة.',
      securise: 'لا يعمل الميكروفون إلا في صفحة آمنة (https أو localhost).',
      aucun: 'التعرف على الصوت غير متاح حاليا: النسخة بدون إنترنت لم تُنزّل بعد. أعد المحاولة عند الاتصال.',
      rien: 'لم أسمع شيئا. أعد المحاولة بالقرب من الميكروفون.',
      erreur: 'فشل التعرف على الصوت. يمكنك إعادة المحاولة أو كتابة سؤالك.'
    }
  };
  var BCP47 = { fr: 'fr-FR', en: 'en-US', ar: 'ar-SA' };
  var SILENCE_MS = 2000, RIEN_MS = 6000, MAX_MS = 20000, SEUIL_SON = 0.015;
  var REPOS_WORKER_MS = 120000; // Whisper libéré après 2 minutes sans usage (environ 600 Mo rendus)
  var CACHE_VOIX = 'frugal-ai-voix-1', WASM = 'voix/ort-wasm-simd-threaded.jsep.wasm';
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  var o = null;               // options données par app.js
  var etat = 'repos';         // repos | ecoute | transcription
  var arret = null;           // fonction qui arrête l'écoute en cours
  var worker = null, whisperPret = false, enAttente = null, minuteurRepos = null;
  var dejaEnCache = false;    // Whisper déjà gardé par le service worker : « chargement », pas « téléchargement »
  var navigateurEnPanne = false; // Web Speech a échoué pendant cette visite : Whisper ensuite

  // Cause d'un échec, pour le diagnostic (jamais l'audio ni le texte dicté).
  function signaler(etape, err) { console.warn('[Frugal AI] voix : échec (' + etape + ') : ' + (err && (err.name ? err.name + ' ' : '') + (err.message || err) || '?')); }

  function T() { return TEXTES[o.langue()] || TEXTES.fr; }
  function mo(octets) { var t = (octets / 1048576).toFixed(1); return o.langue() === 'fr' ? t.replace('.', ',') : t; }
  function remplir(cle, valeurs) {
    var texte = T()[cle] || cle;
    Object.keys(valeurs || {}).forEach(function (k) { texte = texte.replace('{' + k + '}', valeurs[k]); });
    return texte;
  }

  // Ligne d'état : écoute, transcription, erreurs.
  function message(cle, valeurs) { o.etat.textContent = remplir(cle, valeurs); o.etat.hidden = false; }
  function effacerMessage() { o.etat.textContent = ''; o.etat.hidden = true; }

  // Ligne de téléchargement, à part : visible même pendant l'écoute, avec la taille réelle.
  function telechargement(cle, valeurs, barre) {
    o.telechargement.hidden = false;
    o.telechargementTexte.textContent = remplir(cle, valeurs);
    o.progression.hidden = !barre;
    if (barre) { o.progression.max = barre.total; o.progression.value = barre.charge; }
  }

  function majBouton() {
    o.bouton.setAttribute('aria-pressed', String(etat === 'ecoute'));
    o.bouton.classList.toggle('en-ecoute', etat === 'ecoute');
    o.bouton.disabled = etat === 'transcription';
    o.etat.classList.toggle('voix-active', etat !== 'repos');
  }
  function passer(nouvel) { etat = nouvel; majBouton(); }

  /* ---------- Whisper (hors ligne), dans voix-worker.js ---------- */

  function arreterWorker() {
    if (worker) worker.terminate();
    worker = null; whisperPret = false; enAttente = null;
  }
  function reporterRepos() {
    clearTimeout(minuteurRepos);
    minuteurRepos = setTimeout(function () { if (etat === 'repos') arreterWorker(); }, REPOS_WORKER_MS);
  }

  function demarrerWorker() {
    if (worker) return worker;
    worker = new Worker('voix-worker.js', { type: 'module' });
    worker.onmessage = function (e) {
      var m = e.data;
      if (m.type === 'progression') {
        telechargement(dejaEnCache || !navigator.onLine ? 'charge' : 'telecharge', { charge: mo(m.charge), total: mo(m.total) }, m);
      }
      if (m.type === 'pret') {
        whisperPret = true;
        dejaEnCache = true;
        telechargement('prete', { total: mo(m.taille) }, null);
        setTimeout(function () { o.telechargement.hidden = true; }, 6000);
        if (o.mesure) o.mesure({ type: 'chargement', duree: m.duree, taille: m.taille });
        reporterRepos();
      }
      if (enAttente && (m.type === 'texte' || m.type === 'erreur')) { var f = enAttente; enAttente = null; f(m); }
      else if (m.type === 'erreur' && m.etape === 'chargement') {
        arreterWorker();
        o.telechargement.hidden = true;
        if (etat === 'repos') message('aucun');
      }
    };
    worker.onerror = function () {
      var f = enAttente;
      arreterWorker();
      o.telechargement.hidden = true;
      if (f) f({ type: 'erreur', etape: 'chargement' }); else if (etat === 'repos') message('aucun');
    };
    return worker;
  }

  function chargerWhisper() {
    clearTimeout(minuteurRepos);
    if (!whisperPret) demarrerWorker().postMessage({ type: 'charger' });
  }

  // Enregistre le micro (MediaRecorder, branché directement sur le micro : le début de la phrase n'est pas perdu)
  // jusqu'à 2 s de silence ou un nouvel appui, puis rend l'audio en 16 kHz mono, comme l'attend Whisper.
  function enregistrer(fin) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      fin({ erreur: window.isSecureContext ? 'pasDeMicro' : 'securise' });
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }).then(function (flux) {
      var enregistreur = new MediaRecorder(flux), morceaux = [];
      enregistreur.ondataavailable = function (e) { if (e.data && e.data.size) morceaux.push(e.data); };
      enregistreur.start(250);
      // Détection du silence seulement (l'AudioContext peut démarrer un peu après : sans gravité ici).
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      var source = ctx.createMediaStreamSource(flux), analyse = ctx.createAnalyser();
      analyse.fftSize = 2048;
      source.connect(analyse);
      var echantillons = new Float32Array(analyse.fftSize), debut = Date.now(), dernierSon = debut, parle = false, fini = false;
      var veille = setInterval(function () {
        analyse.getFloatTimeDomainData(echantillons);
        var somme = 0;
        for (var i = 0; i < echantillons.length; i++) somme += echantillons[i] * echantillons[i];
        var maintenant = Date.now();
        if (Math.sqrt(somme / echantillons.length) > SEUIL_SON) { parle = true; dernierSon = maintenant; }
        if ((parle && maintenant - dernierSon > SILENCE_MS) || (!parle && maintenant - debut > RIEN_MS) || maintenant - debut > MAX_MS) terminer();
      }, 100);
      function terminer() {
        if (fini) return;
        fini = true;
        arret = null;
        clearInterval(veille);
        enregistreur.onstop = function () {
          flux.getTracks().forEach(function (p) { p.stop(); }); // le micro s'éteint tout de suite
          source.disconnect();
          ctx.close();
          var blob = new Blob(morceaux, { type: enregistreur.mimeType });
          morceaux = null;
          if (!parle) { fin({ erreur: 'rien' }); return; }
          blob.arrayBuffer().then(function (brut) {
            // Décodage directement en 16 kHz : decodeAudioData rééchantillonne au taux du contexte.
            var hors = new OfflineAudioContext(1, 16000, 16000);
            return hors.decodeAudioData(brut).then(function (tampon) {
              // brut est déjà détaché par decodeAudioData : la page n'y a plus accès.
              var audio = tampon.getChannelData(0).slice();
              if (tampon.numberOfChannels > 1) {
                var autre = tampon.getChannelData(1);
                for (var i = 0; i < audio.length; i++) audio[i] = (audio[i] + autre[i]) / 2;
              }
              fin({ audio: audio });
            });
          }).catch(function (err) { signaler('décodage', err); fin({ erreur: 'erreur' }); });
        };
        enregistreur.stop();
      }
      arret = terminer;
    }, function (err) {
      fin({ erreur: err && (err.name === 'NotAllowedError' || err.name === 'SecurityError') ? 'refus' : 'pasDeMicro' });
    });
  }

  function parWhisper() {
    chargerWhisper();
    passer('ecoute');
    message('ecoute');
    enregistrer(function (r) {
      if (r.erreur) { passer('repos'); message(r.erreur); reporterRepos(); return; }
      passer('transcription');
      message('transcris');
      var audio = r.audio, langue = o.langue(), secondes = Math.round(audio.length / 1600) / 10;
      enAttente = function (m) {
        passer('repos');
        reporterRepos();
        if (m.type === 'erreur') { signaler(m.etape, m.message); message(m.etape === 'chargement' ? 'aucun' : 'erreur'); return; }
        if (o.mesure) o.mesure({ type: 'transcription', duree: m.duree, secondes: secondes });
        if (!m.texte) { message('rien'); return; }
        effacerMessage();
        o.quandTexte(m.texte);
      };
      // L'audio passe au worker (transfert, pas de copie) : la page n'en garde rien.
      demarrerWorker().postMessage({ type: 'transcrire', audio: audio, langue: langue }, [audio.buffer]);
    });
  }

  /* ---------- Reconnaissance du navigateur (en ligne) ---------- */

  function parNavigateur() {
    var rec = new SR(), final = '', bascule = false;
    rec.lang = BCP47[o.langue()] || 'fr-FR';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = function (e) {
      var provisoire = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript; else provisoire += e.results[i][0].transcript;
      }
      o.champ.value = (final + provisoire).trim(); // le texte s'affiche pendant que l'on parle
    };
    rec.onerror = function (e) {
      if (e.error === 'not-allowed') { passer('repos'); message('refus'); return; }
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      if (e.error === 'audio-capture') { passer('repos'); message('pasDeMicro'); return; }
      // network, service-not-allowed, language-not-supported… : on passe à Whisper.
      navigateurEnPanne = bascule = true;
    };
    rec.onend = function () {
      arret = null;
      passer('repos');
      if (bascule) { message('bascule'); return; }
      final = final.trim();
      if (!final) { message('rien'); return; }
      effacerMessage();
      o.quandTexte(final);
    };
    arret = function () { rec.stop(); };
    passer('ecoute');
    message('ecouteEnLigne');
    chargerWhisper(); // premier appui : Whisper se télécharge en arrière-plan, pour le hors-ligne
    try { rec.start(); } catch (e) { arret = null; navigateurEnPanne = true; passer('repos'); parWhisper(); }
  }

  function moteur() {
    var force = new URLSearchParams(location.search).get('voix'); // ?voix=local : toujours Whisper (démo, tests)
    return force !== 'local' && SR && navigator.onLine && !navigateurEnPanne ? 'navigateur' : 'whisper';
  }

  function basculer() {
    if (etat === 'transcription') return;
    if (etat === 'ecoute') { if (arret) arret(); return; } // nouvel appui : arrêt
    if (moteur() === 'navigateur') parNavigateur(); else parWhisper();
  }

  window.FrugalVoix = {
    // options : bouton, etat (ligne d'état), telechargement (+ telechargementTexte, progression), champ, langue(),
    // quandTexte(texte), mesure(m) facultatif
    brancher: function (options) {
      o = options;
      o.bouton.addEventListener('click', basculer);
      document.addEventListener('keydown', function (e) {
        if (e.ctrlKey && (e.code === 'Space' || e.key === ' ') && !o.bouton.disabled) { e.preventDefault(); basculer(); }
      });
      if (window.caches) {
        caches.open(CACHE_VOIX).then(function (c) { return c.match(new URL(WASM, location.href).href); })
          .then(function (r) { dejaEnCache = !!r; }, function () { /* cache indisponible */ });
      }
      majBouton();
    },
    moteur: moteur
  };
})();

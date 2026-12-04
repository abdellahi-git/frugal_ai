/* voix-worker.js — Reconnaissance vocale hors ligne : Whisper tiny quantifié (Transformers.js + ONNX Runtime WebAssembly).
   Tourne dans un Web Worker, pour que la page reste fluide. Chargé seulement au premier appui sur 🎤,
   et arrêté par voix.js après 2 minutes sans usage (la mémoire est rendue).
   Tous les fichiers viennent du site lui-même (dossier voix/, voir scripts/telecharger-voix.mjs) ;
   le service worker les garde pour le hors-ligne.
   L'audio reçu n'est jamais enregistré : il est effacé dès que le texte est renvoyé. */
import { pipeline, env } from './voix/transformers.min.js';

var base = new URL('./voix/', self.location.href).href;
var WASM = 'ort-wasm-simd-threaded.jsep.wasm';
env.allowRemoteModels = false;         // jamais Hugging Face : tout vient de voix/modeles/
env.allowLocalModels = true;
env.localModelPath = base + 'modeles/';
env.useBrowserCache = false;           // le service worker garde déjà les fichiers (pas de double stockage)
env.backends.onnx.wasm.wasmPaths = base;
env.backends.onnx.wasm.numThreads = 1; // pas d'isolation cross-origin : un seul fil

var LANGUES = { fr: 'french', en: 'english', ar: 'arabic' };
var transcrire = null, octets = {};

function progression() {
  var charge = 0, total = 0;
  Object.keys(octets).forEach(function (f) { charge += octets[f].charge; total += octets[f].total; });
  self.postMessage({ type: 'progression', charge: charge, total: total });
}

// Moteur WebAssembly (21 Mo) : lu ici avec sa progression, puis donné à ONNX Runtime (pas de second téléchargement).
function lireWasm() {
  return fetch(base + WASM).then(function (rep) {
    if (!rep.ok) throw new Error(WASM + ' : HTTP ' + rep.status);
    var total = Number(rep.headers.get('Content-Length')) || 21596019, lecteur = rep.body.getReader(), morceaux = [], charge = 0;
    octets[WASM] = { charge: 0, total: total };
    function lire() {
      return lecteur.read().then(function (r) {
        if (r.done) return;
        morceaux.push(r.value);
        charge += r.value.length;
        octets[WASM].charge = charge;
        progression();
        return lire();
      });
    }
    return lire().then(function () {
      var binaire = new Uint8Array(charge), pos = 0;
      morceaux.forEach(function (m) { binaire.set(m, pos); pos += m.length; });
      env.backends.onnx.wasm.wasmBinary = binaire.buffer;
    });
  });
}

function charger() {
  if (transcrire) return transcrire;
  transcrire = lireWasm().then(function () {
    return pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
      device: 'wasm',
      dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
      progress_callback: function (p) {
        if (p.status !== 'progress' || !p.total) return;
        octets[p.file] = { charge: p.loaded, total: p.total };
        progression();
      }
    });
  });
  transcrire.catch(function () { transcrire = null; octets = {}; }); // hors ligne sans cache : on réessaiera plus tard
  return transcrire;
}

function taille() {
  var t = Object.keys(octets).reduce(function (s, f) { return s + octets[f].total; }, 0);
  // + Transformers.js lui-même (importé avant ce code).
  performance.getEntriesByType('resource').forEach(function (r) { if (/transformers\.min\.js$/.test(r.name)) t += r.encodedBodySize || r.decodedBodySize || 0; });
  return t;
}

self.onmessage = function (e) {
  var m = e.data;
  if (m.type === 'charger') {
    var debut = performance.now();
    charger().then(function () {
      self.postMessage({ type: 'pret', duree: Math.round(performance.now() - debut), taille: taille() });
    }, function (err) {
      self.postMessage({ type: 'erreur', etape: 'chargement', message: String(err && err.message || err) });
    });
  }
  if (m.type === 'transcrire') {
    var audio = m.audio, t0 = 0;
    charger().then(function (asr) {
      t0 = performance.now(); // temps de transcription seul, sans le chargement du modèle
      return asr(audio, { language: LANGUES[m.langue] || 'french', task: 'transcribe', chunk_length_s: 30 });
    }).then(function (r) {
      audio.fill(0); audio = null; // l'audio est effacé dès qu'il est transcrit
      self.postMessage({ type: 'texte', texte: String(r.text || '').trim(), duree: Math.round(performance.now() - t0) });
    }, function (err) {
      if (audio) audio.fill(0);
      audio = null;
      self.postMessage({ type: 'erreur', etape: 'transcription', message: String(err && err.message || err) });
    });
  }
};

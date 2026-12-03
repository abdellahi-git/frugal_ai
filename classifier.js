/* classifier.js — Classifieur d'intention entraîné par training/entrainer.py (model.json).
   TF-IDF sur n-grammes de caractères (2 à 5) + régression logistique. Aucune dépendance.
   Le calcul est le même que la classe Modele de entrainer.py (vérifié par tests/parite.json). */
(function (global) {
  'use strict';

  var modele = null;

  // Même normalisation que search.js, puis tout ce qui n'est ni lettre ni chiffre devient un espace.
  function texte(t) {
    return String(t).toLowerCase().normalize('NFD')
      .replace(/[̀-ͯؐ-ًؚ-ٰٟۖ-ۭـ]/g, '')
      .replace(/[آأإٱ]/g, 'ا')
      .replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  // N-grammes de chaque mot entouré d'espaces, comptés.
  function ngrammes(t, min, max) {
    var compte = new Map();
    t.split(' ').forEach(function (mot) {
      if (!mot) return;
      var m = Array.from(' ' + mot + ' ');  // Array.from : un caractère = une lettre, comme en Python
      for (var n = min; n <= max; n++) {
        for (var i = 0; i + n <= m.length; i++) {
          var g = m.slice(i, i + n).join('');
          compte.set(g, (compte.get(g) || 0) + 1);
        }
      }
    });
    return compte;
  }

  // model.json → index des n-grammes, idf et poids décodés (un caractère ASCII par valeur).
  function charger(m) {
    if (!m || m.version !== 2) throw new Error('model.json : version 2 attendue');
    var alphabet = [], code = {}, c;
    for (c = m.alphabet[0]; c <= m.alphabet[1]; c++) if (c !== m.alphabet[2]) alphabet.push(String.fromCharCode(c));
    alphabet.forEach(function (ch, i) { code[ch] = i; });
    var milieu = alphabet.length >> 1, index = new Map();
    m.termes.split('|').forEach(function (t, j) { index.set(t, j); });
    var idf = Array.from(m.idf, function (ch) { return 1 + code[ch] * m.pas_idf; });
    var poids = m.poids.split(' ').map(function (p) {
      var ligne = [];
      for (var i = 0; i < p.length; i += 2) ligne.push(code[p[i]], (code[p[i + 1]] - milieu) * m.pas_poids);
      return ligne;
    });
    modele = { classes: m.classes, biais: m.biais, index: index, idf: idf, poids: poids,
      min: m.ngrammes[0], max: m.ngrammes[1] };
    return modele.classes.length;
  }

  // Probabilités de chaque classe, triées : [{ classe, p }, …], plus .couverture (voir plus bas).
  function predire(question, n) {
    if (!modele) throw new Error('model.json non chargé');
    var x = [], norme = 0, connus = 0, tous = 0;
    ngrammes(texte(question), modele.min, modele.max).forEach(function (tf, g) {
      var j = modele.index.get(g);
      tous += tf;
      if (j === undefined) return;
      connus += tf;
      var v = (1 + Math.log(tf)) * modele.idf[j];
      x.push([j, v]);
      norme += v * v;
    });
    norme = Math.sqrt(norme) || 1;
    var s = modele.biais.slice();
    x.forEach(function (e) {
      var ligne = modele.poids[e[0]];
      for (var i = 0; i < ligne.length; i += 2) s[ligne[i]] += ligne[i + 1] * e[1] / norme;
    });
    var max = Math.max.apply(null, s), total = 0;
    s = s.map(function (v) { v = Math.exp(v - max); total += v; return v; });
    var sortie = s.map(function (v, c) { return { classe: modele.classes[c], p: v / total }; })
      .sort(function (a, b) { return b.p - a.p; })
      .slice(0, n || 3);
    // Part des n-grammes de la question que le modèle connaît : faible = question inconnue (« xyz »).
    sortie.couverture = tous ? connus / tous : 0;
    return sortie;
  }

  var api = { charger: charger, predire: predire, texte: texte };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.FrugalClassifieur = api;
})(typeof self !== 'undefined' ? self : this);

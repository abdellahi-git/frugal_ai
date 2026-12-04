/* theme.js — Thème clair / sombre. Chargé dans <head> SANS defer (la CSP interdit les scripts inline) :
   le thème choisi est appliqué avant le premier affichage, donc sans flash.
   Par défaut, le thème suit l'appareil (prefers-color-scheme). Après un clic sur le bouton, le choix est gardé
   dans localStorage (clé frugal-ai-theme) et passe avant celui de l'appareil. Seule cette préférence est gardée. */
(function () {
  'use strict';
  var CLE = 'frugal-ai-theme', COULEURS = { clair: '#FFFFFF', sombre: '#212121' };
  var racine = document.documentElement;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function garde() { try { var t = localStorage.getItem(CLE); return COULEURS[t] ? t : null; } catch (e) { return null; } }
  function actuel() { return racine.dataset.theme || (media && media.matches ? 'sombre' : 'clair'); }
  function majMeta() {
    var couleur = COULEURS[actuel()];
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
      if (racine.dataset.theme) m.content = couleur; // thème forcé : la barre du navigateur suit
      else m.content = m.media.indexOf('dark') >= 0 ? COULEURS.sombre : COULEURS.clair;
    });
  }
  function appliquer(t) {
    if (COULEURS[t]) racine.dataset.theme = t; else delete racine.dataset.theme;
    majMeta();
  }

  appliquer(garde());
  // Les balises meta qui suivent ce script ne sont pas encore lues : on les met à jour dès qu'elles existent.
  document.addEventListener('DOMContentLoaded', majMeta);

  window.FrugalTheme = {
    actuel: actuel,
    // Bascule clair ↔ sombre et garde le choix.
    basculer: function () {
      var t = actuel() === 'sombre' ? 'clair' : 'sombre';
      try { localStorage.setItem(CLE, t); } catch (e) { /* stockage bloqué : le choix vaut pour cette page */ }
      appliquer(t);
      return t;
    },
    // Appelée quand le thème de l'appareil change (utile seulement sans choix gardé).
    quandAppareilChange: function (f) {
      if (!media) return;
      var g = function () { if (!racine.dataset.theme) { majMeta(); f(); } };
      if (media.addEventListener) media.addEventListener('change', g); else media.addListener(g);
    }
  };
})();

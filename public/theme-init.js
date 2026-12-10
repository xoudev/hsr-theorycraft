// Applique le thème choisi avant le premier rendu (évite un flash clair/sombre).
// Fichier servi depuis 'self' : compatible avec la CSP (aucun script inline).
// Lecture seule et validée : seules les valeurs « light » et « dark » sont appliquées.
(function () {
  try {
    var raw = window.localStorage.getItem('hsr-tc:ui:v1');
    var theme = raw ? JSON.parse(raw).theme : null;
    if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    // Stockage indisponible ou valeur corrompue : le thème suit le système.
  }
})();

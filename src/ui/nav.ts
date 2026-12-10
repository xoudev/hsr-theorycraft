/** Destinations de la navigation principale : partagées par l'en-tête, le menu mobile et la recherche. */
import type { Route } from './router';
import type { Theme } from '../store/uiPrefs';

export const NAV: readonly { route: Route; label: string; hint: string; match: readonly Route['name'][] }[] = [
  { route: { name: 'box' }, label: 'Mes personnages', hint: 'Ta box, quoi améliorer ensuite', match: ['box', 'char'] },
  { route: { name: 'drop' }, label: 'Tester une relique', hint: 'Garder ou recycler une pièce', match: ['drop'] },
  { route: { name: 'plan' }, label: 'Équipes', hint: 'Compositions et donjons à farmer', match: ['plan'] },
  { route: { name: 'data' }, label: 'Import et réglages', hint: 'Vitrine, sauvegarde, thème', match: ['data'] },
];

export const THEME_LABEL: Record<Theme, string> = { system: 'Système', light: 'Clair', dark: 'Sombre' };

/** Destinations de la navigation principale : partagées par le rail (TV), la barre du bas (téléphone) et la recherche. */
import type { Route } from './router';
import type { Theme } from '../store/uiPrefs';

export type NavIconName = 'persos' | 'relic' | 'teams' | 'settings' | 'search';

export const NAV: readonly { route: Route; label: string; short: string; hint: string; icon: NavIconName; match: readonly Route['name'][] }[] = [
  { route: { name: 'box' }, label: 'Mes personnages', short: 'Persos', hint: 'Ta box, quoi améliorer ensuite', icon: 'persos', match: ['box', 'char'] },
  { route: { name: 'drop' }, label: 'Tester une relique', short: 'Tester', hint: 'Garder ou recycler une pièce', icon: 'relic', match: ['drop'] },
  { route: { name: 'plan' }, label: 'Équipes', short: 'Équipes', hint: 'Compositions et donjons à farmer', icon: 'teams', match: ['plan'] },
  { route: { name: 'data' }, label: 'Réglages', short: 'Réglages', hint: 'Import de la vitrine, sauvegarde, thème', icon: 'settings', match: ['data'] },
];

export const THEME_LABEL: Record<Theme, string> = { system: 'Système', light: 'Clair', dark: 'Sombre' };

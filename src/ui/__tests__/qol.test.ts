import { describe, expect, it } from 'vitest';
import { matches, normalize } from '../search';
import { DEFAULT_UI_PREFS, UI_PREFS_KEY, loadUiPrefs, pushRecent } from '../../store/uiPrefs';
import { cleanGameText, relicSets } from '../../data/gameData';

const storageWith = (value: string | null) => ({ getItem: (k: string) => (k === UI_PREFS_KEY ? value : null) });

describe('recherche de la palette', () => {
  it('ignore accents et casse', () => {
    expect(normalize('Érudition Héros')).toBe('erudition heros');
    expect(matches(normalize('La Grande Herta L’Érudition Glace'), 'herta erud')).toBe(true);
    expect(matches(normalize('Castorice Souvenir'), 'herta')).toBe(false);
  });
  it('une requête vide correspond à tout', () => {
    expect(matches('x', '   ')).toBe(true);
  });
});

describe('préférences d’interface', () => {
  it('valeurs par défaut si stockage vide, corrompu ou invalide', () => {
    expect(loadUiPrefs(storageWith(null))).toEqual(DEFAULT_UI_PREFS);
    expect(loadUiPrefs(storageWith('{pas du json'))).toEqual(DEFAULT_UI_PREFS);
    expect(loadUiPrefs(storageWith(JSON.stringify({ ...DEFAULT_UI_PREFS, boxSort: 'inconnu' })))).toEqual(DEFAULT_UI_PREFS);
    expect(loadUiPrefs(undefined)).toEqual(DEFAULT_UI_PREFS);
  });
  it('refuse un perso hors box dans les récents', () => {
    expect(loadUiPrefs(storageWith(JSON.stringify({ ...DEFAULT_UI_PREFS, recentProfiles: ['9999'] })))).toEqual(DEFAULT_UI_PREFS);
  });
  it('relit des préférences valides', () => {
    const p = { ...DEFAULT_UI_PREFS, boxView: 'list' as const, recentProfiles: ['1407'], recentSets: ['124'] };
    expect(loadUiPrefs(storageWith(JSON.stringify(p)))).toEqual(p);
  });
  it('migre les préférences v2 (sans thème, avec starMapPaused) vers le thème « system »', () => {
    const legacy: Record<string, unknown> = { ...DEFAULT_UI_PREFS, boxView: 'list', starMapPaused: true };
    delete legacy.theme;
    const loaded = loadUiPrefs(storageWith(JSON.stringify(legacy)));
    expect(loaded.theme).toBe('system');
    expect(loaded.boxView).toBe('list');
    expect(loaded).not.toHaveProperty('starMapPaused');
  });
  it('donne la vitrine aux préférences enregistrées avant son ajout, refuse une valeur inconnue', () => {
    const before: Record<string, unknown> = { ...DEFAULT_UI_PREFS, theme: 'dark' };
    delete before.charLayout;
    expect(loadUiPrefs(storageWith(JSON.stringify(before)))).toEqual({ ...DEFAULT_UI_PREFS, theme: 'dark', charLayout: 'stage' });
    expect(loadUiPrefs(storageWith(JSON.stringify({ ...DEFAULT_UI_PREFS, charLayout: 'tv' })))).toEqual(DEFAULT_UI_PREFS);
    expect(loadUiPrefs(storageWith(JSON.stringify({ ...DEFAULT_UI_PREFS, charLayout: 'classic' }))).charLayout).toBe('classic');
  });
  it('refuse un thème inconnu', () => {
    expect(loadUiPrefs(storageWith(JSON.stringify({ ...DEFAULT_UI_PREFS, theme: 'neon' })))).toEqual(DEFAULT_UI_PREFS);
  });
  it('pushRecent : en tête, sans doublon, borné', () => {
    expect(pushRecent(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
    expect(pushRecent(['a', 'b'], 'c', 2)).toEqual(['c', 'a']);
  });
});

describe('texte du jeu', () => {
  it('résout les deux accords du Pionnier sans en choisir un', () => {
    expect(cleanGameText('{F#Libératrice}{M#Libérateur} d’un monde nouveau')).toBe('Libérateur/Libératrice d’un monde nouveau');
    expect(cleanGameText('Sans balise')).toBe('Sans balise');
  });
  it('aucun nom de set affiché ne garde de balise', () => {
    expect(Object.values(relicSets).filter((s) => /[{}#]/.test(s.name))).toEqual([]);
  });
});

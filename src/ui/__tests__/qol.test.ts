import { describe, expect, it } from 'vitest';
import { matches, normalize } from '../search';
import { DEFAULT_UI_PREFS, UI_PREFS_KEY, loadUiPrefs, pushRecent } from '../../store/uiPrefs';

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
  it('pushRecent : en tête, sans doublon, borné', () => {
    expect(pushRecent(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
    expect(pushRecent(['a', 'b'], 'c', 2)).toEqual(['c', 'a']);
  });
});

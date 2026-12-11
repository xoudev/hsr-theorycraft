import { describe, expect, it } from 'vitest';
import { matches, normalize } from '../search';
import { DEFAULT_UI_PREFS, UI_PREFS_KEY, loadUiPrefs, pushRecent } from '../../store/uiPrefs';
import { cleanGameText, relicSets } from '../../data/gameData';
import { equippedSets } from '../components/RelicStage';
import type { Relic } from '../../domain/types';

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
    expect(loadUiPrefs(storageWith(JSON.stringify({ ...DEFAULT_UI_PREFS, dropTarget: 'inconnu' })))).toEqual(DEFAULT_UI_PREFS);
    expect(loadUiPrefs(undefined)).toEqual(DEFAULT_UI_PREFS);
  });
  it('refuse un perso hors box dans les récents', () => {
    expect(loadUiPrefs(storageWith(JSON.stringify({ ...DEFAULT_UI_PREFS, recentProfiles: ['9999'] })))).toEqual(DEFAULT_UI_PREFS);
  });
  it('relit des préférences valides', () => {
    const p = { ...DEFAULT_UI_PREFS, recentProfiles: ['1407'], recentSets: ['124'], dropTarget: '1407' };
    expect(loadUiPrefs(storageWith(JSON.stringify(p)))).toEqual(p);
  });
  it('migre les préférences v2 (sans thème, avec starMapPaused) vers le thème « system »', () => {
    const legacy: Record<string, unknown> = { ...DEFAULT_UI_PREFS, starMapPaused: true };
    delete legacy.theme;
    const loaded = loadUiPrefs(storageWith(JSON.stringify(legacy)));
    expect(loaded.theme).toBe('system');
    expect(loaded).not.toHaveProperty('starMapPaused');
  });
  it('garde les récents et le thème des préférences v3 (filtres, tri et affichage de la box ignorés)', () => {
    const v3 = { ...DEFAULT_UI_PREFS, theme: 'light', recentProfiles: ['1407'], boxView: 'grid', boxSort: 'name', boxFilters: { q: 'her' } };
    const loaded = loadUiPrefs(storageWith(JSON.stringify(v3)));
    expect(loaded).toEqual({ ...DEFAULT_UI_PREFS, theme: 'light', recentProfiles: ['1407'] });
    expect(loaded).not.toHaveProperty('boxView');
  });
  it('ignore l’ancien choix d’affichage de la fiche (vitrine / classique) encore enregistré', () => {
    const loaded = loadUiPrefs(storageWith(JSON.stringify({ ...DEFAULT_UI_PREFS, theme: 'dark', charLayout: 'classic' })));
    expect(loaded).toEqual({ ...DEFAULT_UI_PREFS, theme: 'dark' });
    expect(loaded).not.toHaveProperty('charLayout');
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

describe('vitrine plein écran', () => {
  const r = (slot: Relic['slot'], setId: string): Relic => ({ setId, slot, level: 15, main: 'HPDelta', subs: [] });
  it('compte les sets portés, cavernes et ornements séparés, du plus porté au moins porté', () => {
    const s = equippedSets({ HEAD: r('HEAD', '101'), HAND: r('HAND', '102'), BODY: r('BODY', '102'), FOOT: r('FOOT', '102'), NECK: r('NECK', '301'), OBJECT: r('OBJECT', '301') });
    expect(s.cavern).toEqual([
      ['102', 3],
      ['101', 1],
    ]);
    expect(s.planar).toEqual([['301', 2]]);
  });
  it('ne déduit rien quand aucune pièce n’est saisie', () => {
    expect(equippedSets({})).toEqual({ cavern: [], planar: [] });
  });});

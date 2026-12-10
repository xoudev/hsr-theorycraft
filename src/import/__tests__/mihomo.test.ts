/**
 * Fixture CONSTRUITE d'après le schéma documenté de `sr_info_parsed` (l'API n'était pas joignable
 * depuis l'environnement de développement). Vérifie surtout les conversions et la robustesse.
 */
import { describe, expect, it } from 'vitest';
import { relicPieces } from '../../data/gameData';
import { createMihomoAdapter, mapSkillType } from '../mihomoAdapter';
import { mergeImport } from '../merge';
import { ImportError } from '../ImportAdapter';
import { parseAccountExport, serializeAccount } from '../nativeAdapter';
import type { AccountState } from '../../store/schemas';

const adapter = createMihomoAdapter((id) => relicPieces[id]?.slot);

const fixture = {
  player: { uid: '700638156', nickname: 'Xou_', level: 70 },
  characters: [
    {
      id: '1407',
      level: 80,
      rank: 0,
      light_cone: { id: '23040', rank: 1, level: 80 },
      relics: [
        {
          id: '61241',
          set_id: '124',
          level: 15,
          rarity: 5,
          main_affix: { type: 'HPDelta', value: 705.6 },
          sub_affix: [
            { type: 'CriticalDamageBase', value: 0.1296 },
            { type: 'CriticalChanceBase', value: 0.0648 },
            { type: 'SpeedDelta', value: 2.3 },
            { type: 'HPAddedRatio', value: 0.0432 },
          ],
        },
        { id: '51241', set_id: '124', level: 12, rarity: 4, main_affix: { type: 'HPDelta', value: 1 }, sub_affix: [] },
      ],
      attributes: [
        { field: 'hp', value: 1630, percent: false },
        { field: 'spd', value: 95, percent: false },
        { field: 'crit_rate', value: 0.05, percent: true },
      ],
      additions: [
        { field: 'hp', value: 6000, percent: false },
        { field: 'crit_rate', value: 0.6, percent: true },
      ],
      skills: [
        { id: '140701', level: 1, type: 'Normal' },
        { id: '140702', level: 9, type: 'BPSkill' },
        { id: '140703', level: 10, type: 'Ultra' },
      ],
    },
    { id: '1310', level: 80, relics: [] }, // Luciole : hors box
    { nope: true },
  ],
};

describe('adaptateur Mihomo', () => {
  it('convertit fractions -> unités d\'affichage, filtre la box et les reliques non 5★', () => {
    const r = adapter.parse(fixture, new Date('2026-12-10T00:00:00Z'));
    expect(r.characters).toHaveLength(1);
    const c = r.characters[0]!;
    expect(c.profileId).toBe('1407');
    expect(c.relics.HEAD?.subs.find((s) => s.stat === 'CriticalDamageBase')?.value).toBeCloseTo(12.96);
    expect(c.relics.HEAD?.subs.find((s) => s.stat === 'SpeedDelta')?.value).toBeCloseTo(2.3);
    expect(c.stats.hp).toBe(7630);
    expect(c.stats.critRate).toBeCloseTo(65);
    expect(c.traces).toEqual({ basic: 1, skill: 9, ultimate: 10 });
    expect(c.lightCone).toEqual({ id: '23040', superimposition: 1, level: 80 });
    expect(r.skipped.map((s) => s.id)).toContain('1310');
    expect(r.warnings.some((w) => w.includes('rareté 4'))).toBe(true);
  });
  it('rejette une réponse sans structure attendue', () => {
    expect(() => adapter.parse({ foo: 1 })).toThrow(ImportError);
    expect(() => adapter.parse('<html>')).toThrow(ImportError);
  });
  it('Pionnier masculin (8007) -> profil 8008', () => {
    const r = adapter.parse({ player: { uid: '1', nickname: 'x' }, characters: [{ id: '8007', relics: [] }] });
    expect(r.characters[0]?.profileId).toBe('8008');
  });
  it('types de compétence connus uniquement', () => {
    expect(mapSkillType('Ultra')).toBe('ultimate');
    expect(mapSkillType('MazeNormal')).toBeUndefined();
  });
});

const emptyState = (): AccountState => ({
  version: 1,
  uid: '700638156',
  characters: {},
  customBuilds: {},
  settings: { verdictThresholds: { transition: 40, solid: 65, godRoll: 85 }, crossBoxIncludeUnknownSets: true },
});

describe('fusion en cache', () => {
  it('met à jour les persos synchronisés sans toucher aux autres, et garde les choix locaux', () => {
    const state = emptyState();
    state.characters['1401'] = { profileId: '1401', relics: {}, stats: { spd: 120 }, traces: {}, source: 'manual', updatedAt: '2026-01-01T00:00:00.000Z' };
    state.characters['1407'] = {
      profileId: '1407',
      relics: {},
      stats: {},
      traces: { memoSkill: 10 },
      activeSetOption: 'poet',
      source: 'manual',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const merged = mergeImport(state, adapter.parse(fixture));
    expect(merged.characters['1401']?.stats.spd).toBe(120);
    expect(merged.characters['1407']?.source).toBe('mihomo');
    expect(merged.characters['1407']?.traces.memoSkill).toBe(10);
    expect(merged.characters['1407']?.traces.ultimate).toBe(10);
    expect(merged.characters['1407']?.activeSetOption).toBe('poet');
    expect(merged.lastSync?.profileIds).toEqual(['1407']);
  });
});

describe('export / import natif', () => {
  it('aller-retour sans perte', () => {
    const s = emptyState();
    expect(parseAccountExport(JSON.parse(serializeAccount(s)))).toEqual(s);
  });
  it('refuse un personnage hors box ou une clé malveillante', () => {
    const s = emptyState() as unknown as Record<string, unknown>;
    const evilAccount = JSON.stringify(s).replace('"characters":{}', '"characters":{"__proto__":{"polluted":true}}');
    const evil = JSON.parse(`{"app":"hsr-theorycraft","exportedAt":"2026-12-10T00:00:00.000Z","account":${evilAccount}}`);
    // Zod 4 supprime la clé __proto__ : aucun personnage importé, aucune pollution de prototype.
    const parsed = parseAccountExport(evil);
    expect(Object.keys(parsed.characters)).toEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(parsed.characters)).toBe(Object.prototype);
    const outOfBox = { app: 'hsr-theorycraft', exportedAt: '2026-12-10T00:00:00.000Z', account: { ...s, characters: { '1310': { profileId: '1310', relics: {}, stats: {}, traces: {}, source: 'manual', updatedAt: '2026-12-10T00:00:00.000Z' } } } };
    expect(() => parseAccountExport(outOfBox)).toThrow();
  });
});

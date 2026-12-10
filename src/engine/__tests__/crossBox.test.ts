import { describe, expect, it } from 'vitest';
import { ROLL_TABLE } from '../../data/gameData';
import type { Relic } from '../../domain/types';
import { resolveAll } from '../boxBuilds';
import { crossBoxScan, diagnoseDrop } from '../crossBox';

const builds = resolveAll();
const get = (id: string) => builds.find((b) => b.profileId === id)!;

describe('scan cross-box (51 profils réels)', () => {
  it('couvre toute la box', () => {
    expect(builds).toHaveLength(51);
  });

  it('Garbage pour Castorice mais À GARDER pour La Grande Herta', () => {
    const scholarBody: Relic = {
      setId: '122', // Érudit
      slot: 'BODY',
      level: 15,
      main: 'CriticalChanceBase',
      subs: [
        { stat: 'CriticalDamageBase', value: 6.48 * 4 },
        { stat: 'AttackAddedRatio', value: 4.32 * 2 },
        { stat: 'SpeedDelta', value: 2.6 * 2 },
        { stat: 'AttackDelta', value: 21.17 },
      ],
    };
    const d = diagnoseDrop(scholarBody, get('1407'), builds, ROLL_TABLE);
    expect(d.target?.score.verdict).toBe('GARBAGE');
    expect(d.decision).toBe('KEEP_FOR_OTHERS');
    expect(d.keepFor.map((c) => c.profileId)).toContain('1401');
    // Herta a un set vérifié : elle est listée avant les persos au set non vérifié.
    expect(d.keepFor[0]?.setUnverified).toBe(false);
  });

  it('pièce réellement mauvaise -> À RECYCLER', () => {
    const junk: Relic = {
      setId: '124',
      slot: 'FOOT',
      level: 15,
      main: 'DefenceAddedRatio',
      subs: [
        { stat: 'HPDelta', value: 33.87 * 3 },
        { stat: 'DefenceDelta', value: 16.94 * 3 },
        { stat: 'AttackDelta', value: 16.94 * 2 },
        { stat: 'StatusResistanceBase', value: 3.456 },
      ],
    };
    const d = diagnoseDrop(junk, get('1407'), builds, ROLL_TABLE);
    expect(d.keepFor).toHaveLength(0);
    expect(d.decision).toBe('RECYCLE');
  });

  it('persos sans données de set : listés « set non vérifié » ou exclus selon le réglage', () => {
    // Pièce DÉF/RÉS pour les persos DÉF (sets non définis pour eux).
    const defHead: Relic = {
      setId: '101',
      slot: 'HEAD',
      level: 15,
      main: 'HPDelta',
      subs: [
        { stat: 'DefenceAddedRatio', value: 5.4 * 4 },
        { stat: 'SpeedDelta', value: 2.6 * 2 },
        { stat: 'StatusResistanceBase', value: 4.32 },
        { stat: 'DefenceDelta', value: 21.17 },
      ],
    };
    const withUnknown = crossBoxScan(defHead, builds, ROLL_TABLE);
    expect(withUnknown.length).toBeGreaterThan(0);
    expect(withUnknown.every((c) => c.setUnverified)).toBe(true);
    expect(crossBoxScan(defHead, builds, ROLL_TABLE, { includeUnknownSets: false })).toHaveLength(0);
  });

  it('une bonne pièce pour la cible -> KEEP_FOR_TARGET', () => {
    const poetBody: Relic = {
      setId: '124',
      slot: 'BODY',
      level: 15,
      main: 'CriticalDamageBase',
      subs: [
        { stat: 'CriticalChanceBase', value: 3.24 * 5 },
        { stat: 'HPAddedRatio', value: 4.32 * 2 },
        { stat: 'HPDelta', value: 42.34 },
        { stat: 'StatusResistanceBase', value: 3.456 },
      ],
    };
    const d = diagnoseDrop(poetBody, get('1407'), builds, ROLL_TABLE);
    expect(d.decision).toBe('KEEP_FOR_TARGET');
  });
});

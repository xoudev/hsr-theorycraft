import { describe, expect, it } from 'vitest';
import { ROLL_TABLE, mainStatPool } from '../../data/gameData';
import type { Relic } from '../../domain/types';
import { SUBSTAT_KEYS, type SubstatKey } from '../../domain/stats';
import {
  DEFAULT_VERDICT_THRESHOLDS,
  effectiveWeights,
  inferRollCount,
  maxWeightedRolls,
  relicInputErrors,
  scoreRelic,
  targetFromBuild,
  type ScoringTarget,
} from '../relicScorer';
import { resolveAll } from '../boxBuilds';

const T = ROLL_TABLE;
const builds = resolveAll();
const build = (id: string) => {
  const b = builds.find((x) => x.profileId === id);
  if (!b) throw new Error(`build ${id} absent`);
  return b;
};
const weights = (w: Partial<Record<SubstatKey, number>>) =>
  Object.fromEntries(SUBSTAT_KEYS.map((k) => [k, w[k] ?? 0])) as Record<SubstatKey, number>;

describe('table des rolls 5★ (données du jeu)', () => {
  const expectRoll = (k: SubstatKey, low: number, mid: number, high: number) => {
    expect(T[k].low).toBeCloseTo(low, 3);
    expect(T[k].mid).toBeCloseTo(mid, 3);
    expect(T[k].high).toBeCloseTo(high, 3);
  };
  it('VIT 2.0 / 2.3 / 2.6', () => expectRoll('SpeedDelta', 2.0, 2.3, 2.6));
  it('TC 2.592 / 2.916 / 3.24', () => expectRoll('CriticalChanceBase', 2.592, 2.916, 3.24));
  it('DC 5.184 / 5.832 / 6.48', () => expectRoll('CriticalDamageBase', 5.184, 5.832, 6.48));
  it('PV% et ATQ% 3.456 / 3.888 / 4.32', () => {
    expectRoll('HPAddedRatio', 3.456, 3.888, 4.32);
    expectRoll('AttackAddedRatio', 3.456, 3.888, 4.32);
  });
  it('DÉF% 4.32 / 4.86 / 5.40 (valeur réelle du jeu, ≠ PV%/ATQ%)', () => expectRoll('DefenceAddedRatio', 4.32, 4.86, 5.4));
  it('EHR et RÉS 3.456 / 3.888 / 4.32', () => {
    expectRoll('StatusProbabilityBase', 3.456, 3.888, 4.32);
    expectRoll('StatusResistanceBase', 3.456, 3.888, 4.32);
  });
  it('Rupture 5.184 / 5.832 / 6.48', () => expectRoll('BreakDamageAddedRatioBase', 5.184, 5.832, 6.48));
});

describe('poids effectifs', () => {
  it('une stat plate vaut 40 % du poids de son équivalent %', () => {
    const eff = effectiveWeights(weights({ HPAddedRatio: 1, AttackAddedRatio: 0.5, DefenceAddedRatio: 0, HPDelta: 1 }));
    expect(eff.HPDelta).toBeCloseTo(0.4);
    expect(eff.AttackDelta).toBeCloseTo(0.2);
    expect(eff.DefenceDelta).toBe(0);
  });
  it('le poids d\'origine d\'une stat plate est ignoré (jamais surévaluée)', () => {
    expect(effectiveWeights(weights({ AttackDelta: 1 })).AttackDelta).toBe(0);
  });
  it('une stat interdite par une règle négative passe à 0', () => {
    const eff = effectiveWeights(weights({ SpeedDelta: 1 }), [{ stat: 'SpeedDelta', penaltyPerRoll: 1, message: '' }]);
    expect(eff.SpeedDelta).toBe(0);
  });
});

describe('maximum théorique', () => {
  it('= 6·w1 + w2 + w3 + w4 sur le pool privé de la main stat', () => {
    const eff = effectiveWeights(weights({ CriticalChanceBase: 1, CriticalDamageBase: 1, SpeedDelta: 0.75, AttackAddedRatio: 0.5 }));
    // Corps DC : DC exclu -> TC(1)×6 + VIT .75 + ATQ% .5 + ATQ plate .2
    expect(maxWeightedRolls('CriticalDamageBase', eff)).toBeCloseTo(6 + 0.75 + 0.5 + 0.2, 6);
    // Tête (PV plats) : TC×6 + DC + VIT + ATQ%
    expect(maxWeightedRolls('HPDelta', eff)).toBeCloseTo(6 + 1 + 0.75 + 0.5, 6);
  });
});

describe('scoreRelic', () => {
  const target: ScoringTarget = {
    weights: weights({ CriticalChanceBase: 1, CriticalDamageBase: 1, AttackAddedRatio: 1, SpeedDelta: 1 }),
    allowedMain: { BODY: ['CriticalChanceBase', 'CriticalDamageBase'] },
    cavernSets: ['122'],
    planarSets: ['314'],
    negativeRules: [],
  };

  it('pièce parfaite = 100 % / GOD ROLL', () => {
    const relic: Relic = {
      setId: '122',
      slot: 'BODY',
      level: 15,
      main: 'CriticalChanceBase',
      subs: [
        { stat: 'CriticalDamageBase', value: 6 * 6.48 },
        { stat: 'AttackAddedRatio', value: 4.32 },
        { stat: 'SpeedDelta', value: 2.6 },
        { stat: 'AttackDelta', value: T.AttackDelta.high },
      ],
    };
    const s = scoreRelic(relic, target, T);
    expect(s.weightedRolls).toBeCloseTo(s.maxWeightedRolls, 2);
    expect(s.perfection).toBeCloseTo(100, 1);
    expect(s.verdict).toBe('GOD_ROLL');
    expect(s.basis).toBe('current');
  });

  it('rolls pondérés = Σ poids × valeur / roll high', () => {
    const relic: Relic = {
      setId: '122',
      slot: 'BODY',
      level: 15,
      main: 'CriticalDamageBase',
      subs: [
        { stat: 'CriticalChanceBase', value: 2.916 * 2 }, // 2 rolls mid = 1.8 roll-équivalent
        { stat: 'HPAddedRatio', value: 4.32 }, // poids 0
        { stat: 'DefenceDelta', value: 21.17 }, // poids 0
        { stat: 'StatusResistanceBase', value: 3.456 * 3 }, // poids 0
      ],
    };
    const s = scoreRelic(relic, target, T);
    expect(s.weightedRolls).toBeCloseTo(1.8, 2);
    expect(s.verdict).toBe('GARBAGE');
  });

  it('mauvaise main stat sur Corps/Pieds/Sphère/Corde = GARBAGE immédiat, même avec des rolls parfaits', () => {
    const relic: Relic = {
      setId: '122',
      slot: 'BODY',
      level: 15,
      main: 'HPAddedRatio',
      subs: [
        { stat: 'CriticalDamageBase', value: 6 * 6.48 },
        { stat: 'CriticalChanceBase', value: 3.24 },
        { stat: 'SpeedDelta', value: 2.6 },
        { stat: 'AttackAddedRatio', value: 4.32 },
      ],
    };
    const s = scoreRelic(relic, target, T);
    expect(s.mainStatStatus).toBe('wrong');
    expect(s.perfection).toBeGreaterThan(85);
    expect(s.verdict).toBe('GARBAGE');
  });

  it('set non retenu = GARBAGE pour ce personnage', () => {
    const relic: Relic = { setId: '101', slot: 'HEAD', level: 15, main: 'HPDelta', subs: [{ stat: 'CriticalDamageBase', value: 6 * 6.48 }] };
    expect(scoreRelic(relic, target, T).setStatus).toBe('off-set');
    expect(scoreRelic(relic, target, T).verdict).toBe('GARBAGE');
  });

  it('projection d\'une pièce +0 à 3 lignes : espérance ≤ meilleur cas, 5 améliorations restantes', () => {
    const relic: Relic = {
      setId: '122',
      slot: 'HEAD',
      level: 0,
      main: 'HPDelta',
      subs: [
        { stat: 'CriticalChanceBase', value: 3.24 },
        { stat: 'CriticalDamageBase', value: 6.48 },
        { stat: 'SpeedDelta', value: 2.6 },
      ],
    };
    const s = scoreRelic(relic, target, T);
    expect(s.projection?.remainingUpgrades).toBe(5);
    expect(s.basis).toBe('projected');
    expect(s.projection!.expected).toBeLessThanOrEqual(s.projection!.best);
    // 3 lignes initiales -> 8 rolls max (3 + 5 améliorations) sur 9 possibles : plafond 8/9.
    expect(s.projection!.best).toBeCloseTo((8 / 9) * 100, 1);
    expect(s.basisPerfection).toBe(s.projection!.expected);
  });
});

describe('règles négatives (données vérifiées réelles)', () => {
  it('Castorice : sous-stat VIT -> malus explicite + alerte', () => {
    const castorice = build('1407');
    const relic: Relic = {
      setId: '124',
      slot: 'HEAD',
      level: 15,
      main: 'HPDelta',
      subs: [
        { stat: 'CriticalDamageBase', value: 6.48 * 3 },
        { stat: 'CriticalChanceBase', value: 3.24 * 2 },
        { stat: 'HPAddedRatio', value: 4.32 },
        { stat: 'SpeedDelta', value: 2.6 * 2 },
      ],
    };
    const withSpeed = scoreRelic(relic, targetFromBuild(castorice, '124'), T);
    const withoutSpeed = scoreRelic({ ...relic, subs: relic.subs.slice(0, 3) }, targetFromBuild(castorice, '124'), T);
    expect(withSpeed.negativeHits).toHaveLength(1);
    expect(withSpeed.malus).toBeCloseTo(2, 2);
    expect(withSpeed.weightedRolls).toBeCloseTo(withoutSpeed.weightedRolls - 2, 2);
    expect(withSpeed.reasons.join(' ')).toMatch(/VIT interdite/);
  });

  it('Jade : la VIT n\'est interdite que pour l\'option 4p Poète', () => {
    const jade = build('1314');
    const head = (setId: string): Relic => ({ setId, slot: 'HEAD', level: 15, main: 'HPDelta', subs: [{ stat: 'SpeedDelta', value: 2.6 }] });
    expect(scoreRelic(head('124'), targetFromBuild(jade, '124'), T).negativeHits).toHaveLength(1);
    expect(scoreRelic(head('115'), targetFromBuild(jade, '115'), T).negativeHits).toHaveLength(0);
    // Planaire commun aux deux options : dépend de l'option active.
    const sphere: Relic = { setId: '314', slot: 'NECK', level: 15, main: 'QuantumAddedRatio', subs: [{ stat: 'SpeedDelta', value: 2.6 }] };
    expect(scoreRelic(sphere, targetFromBuild(jade, '314', 'poet-slow'), T).negativeHits).toHaveLength(1);
    expect(scoreRelic(sphere, targetFromBuild(jade, '314', 'grand-duke'), T).negativeHits).toHaveLength(0);
  });
});

describe('validation de saisie', () => {
  it('inferRollCount reconnaît les combinaisons de rolls', () => {
    expect(inferRollCount('SpeedDelta', 2.0, T)).toBe(1);
    expect(inferRollCount('SpeedDelta', 4.6, T)).toBe(2);
    expect(inferRollCount('CriticalDamageBase', 6 * 6.48, T)).toBe(6);
    expect(inferRollCount('CriticalDamageBase', 50, T)).toBeNull();
  });
  it('relicInputErrors refuse les pièces impossibles', () => {
    const base: Relic = { setId: '124', slot: 'BODY', level: 15, main: 'CriticalDamageBase', subs: [] };
    expect(relicInputErrors({ ...base, subs: [{ stat: 'CriticalDamageBase', value: 6.48 }] }, T, mainStatPool)).not.toHaveLength(0);
    expect(relicInputErrors({ ...base, main: 'SpeedDelta' }, T, mainStatPool)).not.toHaveLength(0);
    expect(
      relicInputErrors({ ...base, subs: [{ stat: 'SpeedDelta', value: 2.6 }, { stat: 'SpeedDelta', value: 2.6 }] }, T, mainStatPool),
    ).not.toHaveLength(0);
    // +0 avec 9 rolls : incohérent
    expect(
      relicInputErrors({ ...base, level: 0, subs: [{ stat: 'SpeedDelta', value: 2.6 * 6 }, { stat: 'CriticalChanceBase', value: 3.24 * 3 }] }, T, mainStatPool),
    ).not.toHaveLength(0);
    expect(relicInputErrors({ ...base, subs: [{ stat: 'SpeedDelta', value: 2.6 }] }, T, mainStatPool)).toHaveLength(0);
  });
  it('seuils par défaut : 40 / 65 / 85', () => {
    expect(DEFAULT_VERDICT_THRESHOLDS).toEqual({ transition: 40, solid: 65, godRoll: 85 });
  });
});

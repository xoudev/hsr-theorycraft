/**
 * Données de DÉMO (2 personnages) pour tester l'app immédiatement.
 * Valeurs construites à partir de vraies combinaisons de rolls 5★ (chaque pièce +15 = 8 rolls),
 * volontairement imparfaites pour montrer les alertes : sous-stats VIT sur Castorice,
 * Corde ERR sur La Grande Herta (mauvaise main stat). Marquées `source: 'demo'` dans l'UI.
 */
import type { CharacterState } from '../domain/types';

export function buildDemoCharacters(now: string): CharacterState[] {
  return [
    {
      profileId: '1407', // Castorice
      level: 80,
      eidolon: 0,
      lightCone: { id: '23040', superimposition: 1, level: 80 },
      relics: {
        HEAD: {
          setId: '124',
          slot: 'HEAD',
          level: 15,
          main: 'HPDelta',
          subs: [
            { stat: 'CriticalDamageBase', value: 17.496 },
            { stat: 'CriticalChanceBase', value: 6.156 },
            { stat: 'HPAddedRatio', value: 8.208 },
            { stat: 'SpeedDelta', value: 2.3 },
          ],
        },
        HAND: {
          setId: '124',
          slot: 'HAND',
          level: 15,
          main: 'AttackDelta',
          subs: [
            { stat: 'CriticalChanceBase', value: 8.748 },
            { stat: 'CriticalDamageBase', value: 6.48 },
            { stat: 'HPAddedRatio', value: 7.776 },
            { stat: 'DefenceAddedRatio', value: 10.26 },
          ],
        },
        BODY: {
          setId: '124',
          slot: 'BODY',
          level: 15,
          main: 'CriticalDamageBase',
          subs: [
            { stat: 'CriticalChanceBase', value: 6.48 },
            { stat: 'HPAddedRatio', value: 15.984 },
            { stat: 'HPDelta', value: 38.1 },
            { stat: 'StatusResistanceBase', value: 3.456 },
          ],
        },
        FOOT: {
          setId: '124',
          slot: 'FOOT',
          level: 15,
          main: 'HPAddedRatio',
          subs: [
            { stat: 'CriticalDamageBase', value: 11.664 },
            { stat: 'CriticalChanceBase', value: 6.156 },
            { stat: 'AttackDelta', value: 38.1 },
            { stat: 'StatusProbabilityBase', value: 7.776 },
          ],
        },
        NECK: {
          setId: '319',
          slot: 'NECK',
          level: 15,
          main: 'HPAddedRatio',
          subs: [
            { stat: 'CriticalChanceBase', value: 9.72 },
            { stat: 'CriticalDamageBase', value: 12.312 },
            { stat: 'SpeedDelta', value: 2.0 },
            { stat: 'DefenceDelta', value: 33.88 },
          ],
        },
        OBJECT: {
          setId: '319',
          slot: 'OBJECT',
          level: 15,
          main: 'HPAddedRatio',
          subs: [
            { stat: 'CriticalDamageBase', value: 15.552 },
            { stat: 'CriticalChanceBase', value: 2.916 },
            { stat: 'HPDelta', value: 33.87 },
            { stat: 'DefenceAddedRatio', value: 12.96 },
          ],
        },
      },
      stats: { hp: 8350, spd: 96.1, critRate: 61.2, critDmg: 196.4 },
      traces: { memoSkill: 10, memoTalent: 10, ultimate: 10, talent: 8, skill: 9, basic: 1 },
      activeSetOption: 'poet',
      source: 'demo',
      updatedAt: now,
    },
    {
      profileId: '1401', // La Grande Herta
      level: 80,
      eidolon: 0,
      lightCone: { id: '23037', superimposition: 1, level: 80 },
      relics: {
        HEAD: {
          setId: '122',
          slot: 'HEAD',
          level: 15,
          main: 'HPDelta',
          subs: [
            { stat: 'CriticalChanceBase', value: 9.72 },
            { stat: 'CriticalDamageBase', value: 12.96 },
            { stat: 'AttackAddedRatio', value: 4.32 },
            { stat: 'SpeedDelta', value: 5.2 },
          ],
        },
        HAND: {
          setId: '122',
          slot: 'HAND',
          level: 15,
          main: 'AttackDelta',
          subs: [
            { stat: 'CriticalChanceBase', value: 5.832 },
            { stat: 'CriticalDamageBase', value: 17.496 },
            { stat: 'AttackAddedRatio', value: 3.888 },
            { stat: 'StatusResistanceBase', value: 6.912 },
          ],
        },
        BODY: {
          setId: '122',
          slot: 'BODY',
          level: 15,
          main: 'CriticalChanceBase',
          subs: [
            { stat: 'CriticalDamageBase', value: 25.92 },
            { stat: 'AttackAddedRatio', value: 8.64 },
            { stat: 'SpeedDelta', value: 2.3 },
            { stat: 'HPDelta', value: 42.34 },
          ],
        },
        FOOT: {
          setId: '122',
          slot: 'FOOT',
          level: 15,
          main: 'SpeedDelta',
          subs: [
            { stat: 'CriticalChanceBase', value: 6.48 },
            { stat: 'CriticalDamageBase', value: 11.664 },
            { stat: 'AttackAddedRatio', value: 3.456 },
            { stat: 'DefenceAddedRatio', value: 14.58 },
          ],
        },
        NECK: {
          setId: '314',
          slot: 'NECK',
          level: 15,
          main: 'IceAddedRatio',
          subs: [
            { stat: 'CriticalChanceBase', value: 2.592 },
            { stat: 'CriticalDamageBase', value: 6.48 },
            { stat: 'AttackAddedRatio', value: 8.64 },
            { stat: 'BreakDamageAddedRatioBase', value: 23.328 },
          ],
        },
        OBJECT: {
          setId: '314',
          slot: 'OBJECT',
          level: 15,
          main: 'SPRatioBase',
          subs: [
            { stat: 'CriticalChanceBase', value: 6.48 },
            { stat: 'CriticalDamageBase', value: 12.96 },
            { stat: 'AttackAddedRatio', value: 8.64 },
            { stat: 'SpeedDelta', value: 5.2 },
          ],
        },
      },
      stats: { atk: 3150, critRate: 78.5, critDmg: 168, spd: 121 },
      traces: { skill: 10, ultimate: 10, talent: 10, basic: 6 },
      source: 'demo',
      updatedAt: now,
    },
  ];
}

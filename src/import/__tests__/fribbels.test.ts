import { describe, expect, it } from 'vitest';
import { parseFribbelsScoring } from '../fribbelsScoring';

describe('parser Fribbels scoringMetadata', () => {
  it('mappe les noms Fribbels vers les clés du jeu et signale les inconnus', () => {
    const { data, warnings } = parseFribbelsScoring({
      '1407': { stats: { 'CRIT DMG': 1, 'HP%': 1, SPD: 0, Bogus: 1, 'Energy Regeneration Rate': 1 }, parts: { Body: ['CRIT DMG', 'CRIT Rate'], LinkRope: ['HP%'] } },
    });
    expect(data['1407']?.weights).toEqual({ CriticalDamageBase: 1, HPAddedRatio: 1, SpeedDelta: 0 });
    expect(data['1407']?.mainStats.BODY).toEqual(['CriticalDamageBase', 'CriticalChanceBase']);
    expect(data['1407']?.mainStats.OBJECT).toEqual(['HPAddedRatio']);
    expect(warnings).toHaveLength(1);
  });
  it('refuse les poids hors [0,1]', () => {
    expect(() => parseFribbelsScoring({ '1407': { stats: { SPD: 3 } } })).toThrow();
  });
});

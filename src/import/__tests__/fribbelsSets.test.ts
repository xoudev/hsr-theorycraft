import { describe, expect, it } from 'vitest';
import { parseFribbelsSets } from '../fribbelsSets';

const CONSTANTS = `
export const Sets = {
  PoetOfMourningCollapse: 'Poet of Mourning Collapse',
  EagleOfTwilightLine: 'Eagle of Twilight Line',
  PrisonerInDeepConfinement: 'Prisoner in Deep Confinement',
  BoneCollectionsSereneDemesne: 'Bone Collection\\'s Serene Demesne',
  RutilantArena: 'Rutilant Arena',
  Mystery: 'Set That Does Not Exist',
}
`;
const KNOWN = {
  '124': { nameEn: 'Poet of Mourning Collapse', kind: 'cavern' as const },
  '110': { nameEn: 'Eagle of Twilight Line', kind: 'cavern' as const },
  '117': { nameEn: 'Prisoner in Deep Confinement', kind: 'cavern' as const },
  '320': { nameEn: "Bone Collection's Serene Demesne", kind: 'planar' as const },
  '305': { nameEn: 'Rutilant Arena', kind: 'planar' as const },
};
const char = (id: string, relic: string, ornament: string) => `
const simulation = () => ({
  relicSets: [
${relic}
  ],
  ornamentSets: [
${ornament}
  ],
})
export const X = {
  id: '${id}',
}
`;
const path = (n: string) => `src/lib/conditionals/character/1400/${n}.ts`;

describe('sets de l’optimiseur Fribbels', () => {
  it('garde les sets propres au perso et ignore les sets génériques ajoutés par étalement', () => {
    const { data, warnings } = parseFribbelsSets(
      [{ path: path('Castorice'), content: char('1407', '    [Sets.PoetOfMourningCollapse, Sets.PoetOfMourningCollapse],\n    ...SPREAD_RELICS_4P_GENERAL_CONDITIONALS,', '    Sets.BoneCollectionsSereneDemesne,\n    ...SPREAD_ORNAMENTS_2P_GENERAL_CONDITIONALS,') }],
      CONSTANTS,
      KNOWN,
    );
    expect(data['1407']).toEqual({ file: path('Castorice'), cavern: [['124', '124']], planar: ['320'] });
    expect(warnings).toEqual([]);
  });

  it('2p + 2p, version retravaillée (b1) prioritaire, sets inconnus ou du mauvais type rejetés', () => {
    const { data, warnings } = parseFribbelsSets(
      [
        { path: path('Kafka'), content: char('1005', '    [Sets.EagleOfTwilightLine, Sets.EagleOfTwilightLine],', '    Sets.RutilantArena,') },
        {
          path: path('KafkaB1'),
          content: char('1005b1', '    [Sets.PrisonerInDeepConfinement, Sets.PoetOfMourningCollapse],\n    [Sets.Mystery, Sets.Mystery],\n    [Sets.RutilantArena, Sets.RutilantArena],', '    Sets.RutilantArena,\n    Sets.EagleOfTwilightLine,'),
        },
      ],
      CONSTANTS,
      KNOWN,
    );
    expect(data['1005']).toEqual({ file: path('KafkaB1'), cavern: [['117', '124']], planar: ['305'] });
    expect(warnings.some((w) => w.includes('Mystery'))).toBe(true);
    expect(warnings.some((w) => w.includes('RutilantArena') && w.includes('de caverne'))).toBe(true);
    expect(warnings.some((w) => w.includes('EagleOfTwilightLine') && w.includes('planaire'))).toBe(true);
  });

  it('perso sans simulation, ou seulement des sets génériques : aucune entrée (set inconnu, jamais deviné)', () => {
    const noSim = `export const Asta = {\n  id: '1009',\n}\n`;
    const onlySpread = char('1106', '    ...SPREAD_RELICS_4P_SUPPORT,', '    ...SPREAD_ORNAMENTS_2P_SUPPORT,');
    const { data } = parseFribbelsSets(
      [
        { path: path('Asta'), content: noSim },
        { path: path('Pela'), content: onlySpread },
      ],
      CONSTANTS,
      KNOWN,
    );
    expect(data).toEqual({});
  });
});

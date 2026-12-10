import { describe, expect, it } from 'vitest';
import { buildGeneratedData, type RawSources } from './transform';

const minimal = (): RawSources => {
  const sub = Object.fromEntries(
    ['HPDelta', 'AttackDelta', 'DefenceDelta', 'HPAddedRatio', 'AttackAddedRatio', 'DefenceAddedRatio', 'SpeedDelta', 'CriticalChanceBase', 'CriticalDamageBase', 'StatusProbabilityBase', 'StatusResistanceBase', 'BreakDamageAddedRatioBase'].map(
      (p, i) => [String(i + 1), { property: p, base: 1, step: 0.1, step_num: 2 }],
    ),
  );
  const slots = ['HEAD', 'HAND', 'BODY', 'FOOT', 'NECK', 'OBJECT'];
  return {
    charactersFr: { '1407': { id: '1407', name: 'Castorice', tag: 'castorice', rarity: 5, path: 'Memory', element: 'Quantum', icon: 'icon/character/1407.png' }, '9999': { id: '9999', name: 'X', tag: 'x', rarity: 5, path: 'NewPath', element: 'Quantum', icon: 'icon/character/9999.png' } },
    charactersEn: { '1407': { id: '1407', name: 'Castorice', tag: 'castorice', rarity: 5, path: 'Memory', element: 'Quantum', icon: 'icon/character/1407.png' } },
    lightConesFr: {},
    lightConesEn: {},
    relicSetsFr: { '124': { id: '124', name: 'Poétesse', desc: ['a', 'b'], icon: 'icon/relic/124.png' }, '319': { id: '319', name: 'Os', desc: ['a'], icon: 'icon/relic/319.png' } },
    relicSetsEn: {},
    relics: Object.fromEntries(
      slots.map((s, i) => [`6${i < 4 ? '124' : '319'}${i + 1}`, { id: `6${i < 4 ? '124' : '319'}${i + 1}`, set_id: i < 4 ? '124' : '319', rarity: 5, type: s, main_affix_id: `5${i + 1}`, sub_affix_id: '5' }]),
    ),
    relicMainAffixes: Object.fromEntries(slots.map((_, i) => [`5${i + 1}`, { id: `5${i + 1}`, affixes: { '1': { property: 'HPAddedRatio', base: 0.07, step: 0.02 } } }])),
    relicSubAffixes: { '5': { id: '5', affixes: sub } },
    paths: Object.fromEntries(['Warrior', 'Rogue', 'Mage', 'Shaman', 'Warlock', 'Knight', 'Priest', 'Memory', 'Elation'].map((p) => [p, { id: p, name: p }])),
    elements: Object.fromEntries(['Physical', 'Fire', 'Ice', 'Thunder', 'Wind', 'Quantum', 'Imaginary'].map((e) => [e, { id: e, name: e, color: '#FFFFFF' }])),
    properties: { SpeedDelta: { type: 'SpeedDelta', name: 'VIT' } },
    score: {},
  };
};

describe('transform sync-data', () => {
  it('produit des données valides et classe les sets planaires', () => {
    const d = buildGeneratedData(minimal(), ['1407']);
    expect(d.characters['1407']?.nameEn).toBe('Castorice');
    expect(d.relicSets['319']?.kind).toBe('planar');
    expect(d.relicSets['124']?.kind).toBe('cavern');
    expect(d.relicPieces['61243']).toEqual({ setId: '124', slot: 'BODY' });
    // Voie inconnue : entrée ignorée avec avertissement, pas d'échec global.
    expect(d.characters['9999']).toBeUndefined();
    expect(d.warnings.some((w) => w.includes('9999'))).toBe(true);
  });
  it('échoue si un personnage de la box est absent (aucune écriture partielle)', () => {
    expect(() => buildGeneratedData(minimal(), ['1407', '1401'])).toThrow(/1401/);
  });
  it('refuse un chemin d\'icône malveillant', () => {
    const raw = minimal();
    (raw.charactersFr as Record<string, { icon: string }>)['1407']!.icon = '../../etc/passwd';
    expect(() => buildGeneratedData(raw, ['1407'])).toThrow();
  });
  it('conserve les images valides et écarte silencieusement un chemin d\'image invalide', () => {
    const raw = minimal();
    const ch = (raw.charactersFr as Record<string, Record<string, unknown>>)['1407']!;
    ch.preview = 'image/character_preview/1407.png';
    ch.portrait = 'https://evil.example/portrait.png';
    const relics = raw.relics as Record<string, Record<string, unknown>>;
    relics['61241']!.icon = 'icon/relic/124_0.png';
    relics['63195']!.icon = 'https://evil.example/x.png';
    const paths = raw.paths as Record<string, Record<string, unknown>>;
    paths.Memory!.icon = 'icon/path/Memory.png';
    paths.Rogue!.icon = '../../secret.png';
    const d = buildGeneratedData(raw, ['1407']);
    expect(d.characters['1407']?.preview).toBe('image/character_preview/1407.png');
    expect(d.characters['1407']?.portrait).toBeUndefined();
    expect(d.relicSets['124']?.pieceIcons).toEqual({ HEAD: 'icon/relic/124_0.png' });
    expect(d.relicSets['319']?.pieceIcons).toBeUndefined();
    expect(d.labels.pathIcons).toEqual({ Memory: 'icon/path/Memory.png' });
  });
});

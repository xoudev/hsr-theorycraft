/**
 * Référentiel des stats HSR.
 *
 * Les clés sont les identifiants de propriétés du jeu (StarRailRes / StarRailScore / Mihomo
 * utilisent exactement les mêmes) : aucune table de correspondance « maison » à maintenir.
 * Les valeurs numériques des rolls ne sont PAS codées ici : elles viennent de
 * `relic_sub_affixes.json` (données du jeu) via `src/data/gameData.ts`.
 */

export const RELIC_SLOTS = ['HEAD', 'HAND', 'BODY', 'FOOT', 'NECK', 'OBJECT'] as const;
export type RelicSlot = (typeof RELIC_SLOTS)[number];

export const CAVERN_SLOTS: readonly RelicSlot[] = ['HEAD', 'HAND', 'BODY', 'FOOT'];
export const PLANAR_SLOTS: readonly RelicSlot[] = ['NECK', 'OBJECT'];
/** Emplacements dont la main stat est variable (donc soumise à la règle « mauvaise main = GARBAGE »). */
export const VARIABLE_MAIN_SLOTS: readonly RelicSlot[] = ['BODY', 'FOOT', 'NECK', 'OBJECT'];

export const SLOT_LABEL_FR: Record<RelicSlot, string> = {
  HEAD: 'Tête',
  HAND: 'Mains',
  BODY: 'Corps',
  FOOT: 'Pieds',
  NECK: 'Sphère',
  OBJECT: 'Corde',
};

/** Pool des sous-stats possibles sur une relique (12 stats, données du jeu). */
export const SUBSTAT_KEYS = [
  'HPDelta',
  'AttackDelta',
  'DefenceDelta',
  'HPAddedRatio',
  'AttackAddedRatio',
  'DefenceAddedRatio',
  'SpeedDelta',
  'CriticalChanceBase',
  'CriticalDamageBase',
  'StatusProbabilityBase',
  'StatusResistanceBase',
  'BreakDamageAddedRatioBase',
] as const;
export type SubstatKey = (typeof SUBSTAT_KEYS)[number];

export const ELEMENT_DMG_KEYS = [
  'PhysicalAddedRatio',
  'FireAddedRatio',
  'IceAddedRatio',
  'ThunderAddedRatio',
  'WindAddedRatio',
  'QuantumAddedRatio',
  'ImaginaryAddedRatio',
] as const;
export type ElementDmgKey = (typeof ELEMENT_DMG_KEYS)[number];

export const MAIN_ONLY_KEYS = ['HealRatioBase', 'SPRatioBase', ...ELEMENT_DMG_KEYS] as const;

export const RELIC_STAT_KEYS = [...SUBSTAT_KEYS, ...MAIN_ONLY_KEYS] as const;
export type RelicStatKey = (typeof RELIC_STAT_KEYS)[number];

export function isSubstatKey(k: string): k is SubstatKey {
  return (SUBSTAT_KEYS as readonly string[]).includes(k);
}
export function isRelicStatKey(k: string): k is RelicStatKey {
  return (RELIC_STAT_KEYS as readonly string[]).includes(k);
}

/** Stats plates -> leur équivalent en %. Utilisé pour la règle Fribbels « flat = 40 % du poids % ». */
export const FLAT_TO_PERCENT: Partial<Record<SubstatKey, SubstatKey>> = {
  HPDelta: 'HPAddedRatio',
  AttackDelta: 'AttackAddedRatio',
  DefenceDelta: 'DefenceAddedRatio',
};
export const FLAT_STAT_WEIGHT_RATIO = 0.4;

/** Stats affichées en % (valeurs internes stockées en unités d'affichage : 6.48 = 6,48 %). */
export const PERCENT_STATS: ReadonlySet<RelicStatKey> = new Set<RelicStatKey>([
  'HPAddedRatio',
  'AttackAddedRatio',
  'DefenceAddedRatio',
  'CriticalChanceBase',
  'CriticalDamageBase',
  'StatusProbabilityBase',
  'StatusResistanceBase',
  'BreakDamageAddedRatioBase',
  'HealRatioBase',
  'SPRatioBase',
  ...ELEMENT_DMG_KEYS,
]);

/** Libellés courts FR (UI dense). Les libellés longs viennent de properties.json (données du jeu). */
export const STAT_SHORT_FR: Record<RelicStatKey, string> = {
  HPDelta: 'PV',
  AttackDelta: 'ATQ',
  DefenceDelta: 'DÉF',
  HPAddedRatio: 'PV%',
  AttackAddedRatio: 'ATQ%',
  DefenceAddedRatio: 'DÉF%',
  SpeedDelta: 'VIT',
  CriticalChanceBase: 'TC',
  CriticalDamageBase: 'DC',
  StatusProbabilityBase: 'EHR',
  StatusResistanceBase: 'RÉS',
  BreakDamageAddedRatioBase: 'Rupture',
  HealRatioBase: 'Soins',
  SPRatioBase: 'ERR',
  PhysicalAddedRatio: 'DGT Phys.',
  FireAddedRatio: 'DGT Feu',
  IceAddedRatio: 'DGT Glace',
  ThunderAddedRatio: 'DGT Foudre',
  WindAddedRatio: 'DGT Vent',
  QuantumAddedRatio: 'DGT Quant.',
  ImaginaryAddedRatio: 'DGT Imag.',
};

/** Stats totales d'un personnage (hors combat) utilisées par les paliers. */
export const CHAR_STAT_KEYS = [
  'hp',
  'atk',
  'def',
  'spd',
  'critRate',
  'critDmg',
  'breakEffect',
  'effectHit',
  'effectRes',
  'energyRegen',
  'healBoost',
  'elation',
] as const;
export type CharStatKey = (typeof CHAR_STAT_KEYS)[number];

export const CHAR_STAT_META: Record<CharStatKey, { label: string; percent: boolean; substat?: SubstatKey }> = {
  hp: { label: 'PV', percent: false, substat: 'HPAddedRatio' },
  atk: { label: 'ATQ', percent: false, substat: 'AttackAddedRatio' },
  def: { label: 'DÉF', percent: false, substat: 'DefenceAddedRatio' },
  spd: { label: 'VIT', percent: false, substat: 'SpeedDelta' },
  critRate: { label: 'TC', percent: true, substat: 'CriticalChanceBase' },
  critDmg: { label: 'DC', percent: true, substat: 'CriticalDamageBase' },
  breakEffect: { label: 'Rupture', percent: true, substat: 'BreakDamageAddedRatioBase' },
  effectHit: { label: 'EHR', percent: true, substat: 'StatusProbabilityBase' },
  effectRes: { label: 'RÉS Effet', percent: true, substat: 'StatusResistanceBase' },
  energyRegen: { label: 'ERR', percent: true },
  healBoost: { label: 'Soins', percent: true },
  elation: { label: 'Allégresse', percent: true },
};

export const RELIC_MAX_LEVEL = 15;
/** 5★ : 1 amélioration de sous-stat tous les 3 niveaux -> 5 au total. */
export const RELIC_UPGRADE_STEP = 3;
export const RELIC_MAX_UPGRADES = 5;
export const MAX_SUBSTATS = 4;

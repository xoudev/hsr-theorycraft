/**
 * Parser optionnel des `scoringMetadata` de fribbels/hsr-optimizer.
 *
 * Entrée attendue (fichier JSON local, préparé par l'utilisateur) :
 *   { "<charId>": { "stats": { "CRIT DMG": 1, "SPD": 0.75, ... },
 *                   "parts": { "Body": ["CRIT DMG"], "Feet": ["SPD"], "PlanarSphere": [...], "LinkRope": [...] } } }
 * Les noms de stats sont ceux des constantes `Stats` de Fribbels. Les stats inconnues sont ignorées
 * et listées dans `warnings` (jamais devinées).
 */
import { z } from 'zod';
import { isRelicStatKey, isSubstatKey, type RelicSlot } from '../domain/stats';
import { GenFribbelsScoring, type GenFribbelsScoring as TFribbels } from '../data/generatedSchema';

export const FRIBBELS_STAT_MAP: Record<string, string> = {
  HP: 'HPDelta',
  ATK: 'AttackDelta',
  DEF: 'DefenceDelta',
  'HP%': 'HPAddedRatio',
  'ATK%': 'AttackAddedRatio',
  'DEF%': 'DefenceAddedRatio',
  SPD: 'SpeedDelta',
  'CRIT Rate': 'CriticalChanceBase',
  'CRIT DMG': 'CriticalDamageBase',
  'Effect Hit Rate': 'StatusProbabilityBase',
  'Effect RES': 'StatusResistanceBase',
  'Break Effect': 'BreakDamageAddedRatioBase',
  'Energy Regeneration Rate': 'SPRatioBase',
  'Outgoing Healing Boost': 'HealRatioBase',
  'Physical DMG Boost': 'PhysicalAddedRatio',
  'Fire DMG Boost': 'FireAddedRatio',
  'Ice DMG Boost': 'IceAddedRatio',
  'Lightning DMG Boost': 'ThunderAddedRatio',
  'Wind DMG Boost': 'WindAddedRatio',
  'Quantum DMG Boost': 'QuantumAddedRatio',
  'Imaginary DMG Boost': 'ImaginaryAddedRatio',
};

const PART_MAP: Record<string, RelicSlot> = { Body: 'BODY', Feet: 'FOOT', PlanarSphere: 'NECK', LinkRope: 'OBJECT' };

const Input = z.record(
  z.string().regex(/^\d{4}$/),
  z.looseObject({
    stats: z.record(z.string().max(60), z.number().min(0).max(1)).default({}),
    parts: z.record(z.string().max(40), z.array(z.string().max(60)).max(20)).default({}),
  }),
);

export function parseFribbelsScoring(input: unknown): { data: TFribbels; warnings: string[] } {
  const parsed = Input.safeParse(input);
  if (!parsed.success) throw new Error(`Format Fribbels invalide : ${parsed.error.issues[0]?.message ?? ''}`);
  const warnings: string[] = [];
  const out: Record<string, { weights: Record<string, number>; mainStats: Record<string, string[]> }> = {};
  for (const [id, meta] of Object.entries(parsed.data)) {
    const weights: Record<string, number> = {};
    for (const [name, w] of Object.entries(meta.stats)) {
      const key = FRIBBELS_STAT_MAP[name];
      if (!key) warnings.push(`${id} : stat inconnue « ${name} » ignorée`);
      else if (isSubstatKey(key)) weights[key] = w;
    }
    const mainStats: Record<string, string[]> = {};
    for (const [part, stats] of Object.entries(meta.parts)) {
      const slot = PART_MAP[part];
      if (!slot) continue;
      mainStats[slot] = stats.map((s) => FRIBBELS_STAT_MAP[s]).filter((k): k is string => k !== undefined && isRelicStatKey(k));
    }
    out[id] = { weights, mainStats };
  }
  return { data: GenFribbelsScoring.parse(out), warnings };
}

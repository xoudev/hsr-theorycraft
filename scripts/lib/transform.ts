/**
 * Transformation pure (sans I/O) des index bruts StarRailRes + StarRailScore
 * vers le format compact de `src/data/generated/`. Testée dans transform.test.ts.
 *
 * Politique d'erreurs :
 *  - une entrée isolée invalide (ex. nouvelle Voie inconnue) est ignorée avec un avertissement ;
 *  - une donnée STRUCTURELLE manquante (personnage de la box, table de rolls) fait échouer le script :
 *    mieux vaut ne rien écrire que d'écrire des données fausses.
 */
import { z } from 'zod';
import {
  AssetPath,
  GenCharacter,
  GenLightCone,
  GenRelicSet,
  GenRelicAffixes,
  GenLabels,
  GenScoringEntry,
  type GenRelicAffixes as TGenRelicAffixes,
} from '../../src/data/generatedSchema';
import { RELIC_SLOTS, SUBSTAT_KEYS, type RelicSlot } from '../../src/domain/stats';

// ---------- Schémas (lâches) des sources brutes : on ne lit que ce dont on a besoin ----------
const RawCharacter = z.looseObject({
  id: z.string(),
  name: z.string(),
  tag: z.string(),
  rarity: z.number(),
  path: z.string(),
  element: z.string(),
  icon: z.string(),
  preview: z.string().optional(),
  portrait: z.string().optional(),
});
const RawLightCone = z.looseObject({ id: z.string(), name: z.string(), rarity: z.number(), path: z.string(), icon: z.string(), preview: z.string().optional() });
const RawRelicSet = z.looseObject({ id: z.string(), name: z.string(), desc: z.array(z.string()), icon: z.string() });
const RawRelic = z.looseObject({
  id: z.string(),
  set_id: z.string(),
  rarity: z.number(),
  type: z.string(),
  main_affix_id: z.string(),
  sub_affix_id: z.string(),
  icon: z.string().optional(),
});
const RawAffix = z.looseObject({ property: z.string(), base: z.number(), step: z.number(), step_num: z.number().optional() });
const RawAffixGroup = z.looseObject({ id: z.string(), affixes: z.record(z.string(), RawAffix) });
const RawPath = z.looseObject({ id: z.string(), name: z.string(), icon: z.string().optional() });
const RawElement = z.looseObject({ id: z.string(), name: z.string(), color: z.string(), icon: z.string().optional() });
const RawProperty = z.looseObject({ type: z.string(), name: z.string(), icon: z.string().optional() });

/** Ne garde un chemin d'image que s'il respecte le format d'asset attendu (sinon : pas d'image, pas d'échec). */
function safeAsset(p: string | undefined): string | undefined {
  return p !== undefined && AssetPath.safeParse(p).success ? p : undefined;
}

export interface RawSources {
  charactersFr: unknown;
  charactersEn: unknown;
  lightConesFr: unknown;
  lightConesEn: unknown;
  relicSetsFr: unknown;
  relicSetsEn: unknown;
  relics: unknown;
  relicMainAffixes: unknown;
  relicSubAffixes: unknown;
  paths: unknown;
  elements: unknown;
  properties: unknown;
  score: unknown;
}

export interface GeneratedData {
  characters: Record<string, GenCharacter>;
  lightCones: Record<string, GenLightCone>;
  relicSets: Record<string, GenRelicSet>;
  relicPieces: Record<string, { setId: string; slot: RelicSlot }>;
  relicAffixes: TGenRelicAffixes;
  labels: GenLabels;
  scoring: Record<string, GenScoringEntry>;
  warnings: string[];
}

const SLOT_FROM_RAW: Record<string, RelicSlot> = {
  HEAD: 'HEAD',
  HAND: 'HAND',
  BODY: 'BODY',
  FOOT: 'FOOT',
  NECK: 'NECK',
  OBJECT: 'OBJECT',
};

function recordOf<T>(schema: z.ZodType<T>, input: unknown, label: string): Record<string, T> {
  const parsed = z.record(z.string(), z.unknown()).safeParse(input);
  if (!parsed.success) throw new Error(`${label} : objet attendu à la racine`);
  const out: Record<string, T> = Object.create(null) as Record<string, T>;
  for (const [k, v] of Object.entries(parsed.data)) {
    const r = schema.safeParse(v);
    if (r.success) out[k] = r.data;
  }
  return out;
}

/** Tri par clé pour des fichiers générés stables (diffs git lisibles). */
function sortKeys<T>(rec: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.keys(rec).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b)).map((k) => [k, rec[k] as T]));
}

export function buildGeneratedData(raw: RawSources, requiredCharacterIds: readonly string[]): GeneratedData {
  const warnings: string[] = [];

  // ---------- Personnages ----------
  const chFr = recordOf(RawCharacter, raw.charactersFr, 'characters(fr)');
  const chEn = recordOf(RawCharacter, raw.charactersEn, 'characters(en)');
  const characters: Record<string, GenCharacter> = {};
  for (const [id, c] of Object.entries(chFr)) {
    const candidate = {
      id: c.id,
      name: c.name,
      nameEn: chEn[id]?.name ?? c.name,
      tag: c.tag,
      rarity: c.rarity,
      path: c.path,
      element: c.element,
      icon: c.icon,
      preview: safeAsset(c.preview),
      portrait: safeAsset(c.portrait),
    };
    const r = GenCharacter.safeParse(candidate);
    if (r.success) characters[id] = r.data;
    else warnings.push(`Personnage ${id} ignoré : ${r.error.issues[0]?.message ?? 'invalide'}`);
  }
  const missing = requiredCharacterIds.filter((id) => !characters[id]);
  if (missing.length > 0) throw new Error(`Personnages de la box absents des données : ${missing.join(', ')}`);

  // ---------- Cônes de lumière ----------
  const lcFr = recordOf(RawLightCone, raw.lightConesFr, 'light_cones(fr)');
  const lcEn = recordOf(RawLightCone, raw.lightConesEn, 'light_cones(en)');
  const lightCones: Record<string, GenLightCone> = {};
  for (const [id, lc] of Object.entries(lcFr)) {
    const r = GenLightCone.safeParse({ id: lc.id, name: lc.name, nameEn: lcEn[id]?.name ?? lc.name, rarity: lc.rarity, path: lc.path, icon: lc.icon, preview: safeAsset(lc.preview) });
    if (r.success) lightCones[id] = r.data;
    else warnings.push(`Cône ${id} ignoré : ${r.error.issues[0]?.message ?? 'invalide'}`);
  }

  // ---------- Pièces de reliques 5★ (ID -> set + emplacement) ----------
  const relics = recordOf(RawRelic, raw.relics, 'relics');
  const relicPieces: Record<string, { setId: string; slot: RelicSlot }> = {};
  const planarSetIds = new Set<string>();
  const pieceIconsBySet = new Map<string, Partial<Record<RelicSlot, string>>>();
  const mainGroupBySlot = new Map<RelicSlot, string>();
  let subGroupId: string | undefined;
  for (const r of Object.values(relics)) {
    if (r.rarity !== 5) continue;
    const slot = SLOT_FROM_RAW[r.type];
    if (!slot) {
      warnings.push(`Relique ${r.id} : emplacement inconnu ${r.type}`);
      continue;
    }
    relicPieces[r.id] = { setId: r.set_id, slot };
    const pieceIcon = safeAsset(r.icon);
    if (pieceIcon) pieceIconsBySet.set(r.set_id, { ...pieceIconsBySet.get(r.set_id), [slot]: pieceIcon });
    if (slot === 'NECK' || slot === 'OBJECT') planarSetIds.add(r.set_id);
    // Toutes les pièces 5★ d'un emplacement partagent le même groupe d'affixes : on le vérifie.
    const known = mainGroupBySlot.get(slot);
    if (!known) mainGroupBySlot.set(slot, r.main_affix_id);
    else if (known !== r.main_affix_id) warnings.push(`Relique ${r.id} : groupe de main stat ${r.main_affix_id} ≠ ${known}`);
    if (subGroupId && subGroupId !== r.sub_affix_id) warnings.push(`Relique ${r.id} : groupe de sous-stats ${r.sub_affix_id} ≠ ${subGroupId}`);
    subGroupId ??= r.sub_affix_id;
  }

  // ---------- Sets ----------
  const setFr = recordOf(RawRelicSet, raw.relicSetsFr, 'relic_sets(fr)');
  const setEn = recordOf(RawRelicSet, raw.relicSetsEn, 'relic_sets(en)');
  const relicSets: Record<string, GenRelicSet> = {};
  for (const [id, s] of Object.entries(setFr)) {
    const r = GenRelicSet.safeParse({
      id: s.id,
      name: s.name,
      nameEn: setEn[id]?.name ?? s.name,
      kind: planarSetIds.has(id) ? 'planar' : 'cavern',
      desc: s.desc.slice(0, 2),
      icon: s.icon,
      pieceIcons: pieceIconsBySet.get(id),
    });
    if (r.success) relicSets[id] = r.data;
    else warnings.push(`Set ${id} ignoré : ${r.error.issues[0]?.message ?? 'invalide'}`);
  }

  // ---------- Affixes (valeurs exactes des rolls) ----------
  const mainGroups = recordOf(RawAffixGroup, raw.relicMainAffixes, 'relic_main_affixes');
  const subGroups = recordOf(RawAffixGroup, raw.relicSubAffixes, 'relic_sub_affixes');
  const subGroup = subGroupId ? subGroups[subGroupId] : undefined;
  if (!subGroup) throw new Error('Table des sous-stats 5★ introuvable');
  const sub: Record<string, { base: number; step: number; stepNum: number }> = {};
  for (const a of Object.values(subGroup.affixes)) {
    sub[a.property] = { base: a.base, step: a.step, stepNum: a.step_num ?? 0 };
  }
  const main: Record<string, Record<string, { base: number; step: number }>> = {};
  for (const slot of RELIC_SLOTS) {
    const gid = mainGroupBySlot.get(slot);
    const g = gid ? mainGroups[gid] : undefined;
    if (!g) throw new Error(`Table des main stats 5★ introuvable pour ${slot}`);
    main[slot] = Object.fromEntries(Object.values(g.affixes).map((a) => [a.property, { base: a.base, step: a.step }]));
  }
  const relicAffixes = GenRelicAffixes.parse({ sub, main });
  for (const k of SUBSTAT_KEYS) if (!relicAffixes.sub[k]) throw new Error(`Roll manquant pour ${k}`);

  // ---------- Libellés ----------
  const paths = recordOf(RawPath, raw.paths, 'paths');
  const elements = recordOf(RawElement, raw.elements, 'elements');
  const props = recordOf(RawProperty, raw.properties, 'properties');
  const labels = GenLabels.parse({
    paths: Object.fromEntries(Object.values(paths).map((p) => [p.id, p.name])),
    elements: Object.fromEntries(Object.values(elements).map((e) => [e.id, { name: e.name, color: e.color }])),
    properties: Object.fromEntries(Object.values(props).filter((p) => p.name.length > 0 && /^[A-Za-z]+$/.test(p.type)).map((p) => [p.type, p.name])),
    pathIcons: Object.fromEntries(Object.values(paths).flatMap((p) => (safeAsset(p.icon) ? [[p.id, p.icon]] : []))),
    elementIcons: Object.fromEntries(Object.values(elements).flatMap((e) => (safeAsset(e.icon) ? [[e.id, e.icon]] : []))),
    propertyIcons: Object.fromEntries(
      Object.values(props).flatMap((p) => (/^[A-Za-z]+$/.test(p.type) && safeAsset(p.icon) ? [[p.type, p.icon]] : [])),
    ),
  });

  // ---------- Poids communautaires StarRailScore ----------
  const scoreRaw = z.record(z.string(), z.unknown()).parse(raw.score);
  const scoring: Record<string, GenScoringEntry> = {};
  for (const [id, entry] of Object.entries(scoreRaw)) {
    if (!characters[id]) continue;
    const r = GenScoringEntry.safeParse(entry);
    if (r.success) scoring[id] = r.data;
    else warnings.push(`Poids StarRailScore ${id} ignorés : ${r.error.issues[0]?.path.join('.') ?? ''} ${r.error.issues[0]?.message ?? ''}`);
  }
  const missingScores = requiredCharacterIds.filter((id) => !scoring[id]);
  if (missingScores.length > 0) warnings.push(`Pas de poids communautaires pour : ${missingScores.join(', ')}`);

  return {
    characters: sortKeys(characters),
    lightCones: sortKeys(lightCones),
    relicSets: sortKeys(relicSets),
    relicPieces: sortKeys(relicPieces),
    relicAffixes,
    labels,
    scoring: sortKeys(scoring),
    warnings,
  };
}

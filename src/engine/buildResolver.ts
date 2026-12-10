/**
 * Fusion des 3 couches de données -> un build résolu par profil, avec l'origine de chaque champ.
 *
 * Priorité : CUSTOM (localStorage) > VÉRIFIÉ 4.7 (verified-builds.ts) > import Fribbels > StarRailScore.
 */
import { SUBSTAT_KEYS, type RelicStatKey, type SubstatKey } from '../domain/stats';
import type {
  Confidence,
  CustomBuildOverride,
  DataOrigin,
  LightConeRec,
  NegativeRule,
  SetOption,
  TeamRole,
  Threshold,
  TracePriority,
  VariableSlot,
  VerifiedBuild,
} from '../domain/types';
import type { GenFribbelsScoring, GenScoringEntry } from '../data/generatedSchema';
import { SCORE_SLOT_INDEX } from '../data/generatedSchema';

/** Seuil pour considérer une main stat StarRailScore comme « acceptable » (poids ∈ [0,1]). */
export const COMMUNITY_MAIN_STAT_MIN_WEIGHT = 0.75;

export const VARIABLE_SLOTS: readonly VariableSlot[] = ['BODY', 'FOOT', 'NECK', 'OBJECT'];

export interface ResolvedBuild {
  profileId: string;
  confidence: Confidence;
  role?: TeamRole;
  weights: Record<SubstatKey, number>;
  weightOrigin: DataOrigin;
  mainStats: Record<VariableSlot, { stats: RelicStatKey[]; origin: DataOrigin }>;
  setOptions: SetOption[];
  /** `null` = aucune donnée de set pour ce perso (le contrôle de set est alors « non vérifié »). */
  cavernSets: string[] | null;
  planarSets: string[] | null;
  setOrigin: DataOrigin;
  thresholds: Threshold[];
  thresholdOrigin: DataOrigin;
  negativeRules: NegativeRule[];
  traces: TracePriority[];
  lightCones: LightConeRec[];
  notes: string[];
  prydwenSlug: string;
  slugOrigin: 'derived' | 'custom';
}

export interface ResolverSources {
  verified: ReadonlyMap<string, VerifiedBuild>;
  community: Readonly<Record<string, GenScoringEntry>>;
  fribbels: Readonly<GenFribbelsScoring>;
  deriveSlug: (profileId: string) => string;
}

function hasCustomContent(c: CustomBuildOverride | undefined): c is CustomBuildOverride {
  if (!c) return false;
  return Boolean(
    (c.weights && Object.keys(c.weights).length > 0) ||
      (c.mainStats && Object.keys(c.mainStats).length > 0) ||
      c.cavernSets ||
      c.planarSets ||
      c.thresholds ||
      c.prydwenSlug,
  );
}

function emptyWeights(): Record<SubstatKey, number> {
  return Object.fromEntries(SUBSTAT_KEYS.map((k) => [k, 0])) as Record<SubstatKey, number>;
}

function communityMainStats(entry: GenScoringEntry | undefined, slot: VariableSlot): RelicStatKey[] {
  if (!entry) return [];
  const weights = entry.main[SCORE_SLOT_INDEX[slot]];
  return Object.entries(weights)
    .filter(([, w]) => w >= COMMUNITY_MAIN_STAT_MIN_WEIGHT)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k as RelicStatKey);
}

export function unionSets(options: readonly SetOption[], kind: 'cavern' | 'planar'): string[] {
  const out = new Set<string>();
  for (const o of options) {
    if (kind === 'planar') o.planar.forEach((s) => out.add(s));
    else o.cavern.forEach((c) => c.anyOf.forEach((s) => out.add(s)));
  }
  return [...out];
}

export function resolveBuild(profileId: string, custom: CustomBuildOverride | undefined, src: ResolverSources): ResolvedBuild {
  const verified = src.verified.get(profileId);
  const community = src.community[profileId];
  const fribbels = src.fribbels[profileId];
  const isCustom = hasCustomContent(custom);

  // ---- Poids des sous-stats ----
  let weights = emptyWeights();
  let weightOrigin: DataOrigin = 'none';
  if (community) {
    weights = { ...weights, ...community.weight };
    weightOrigin = 'starrailscore';
  }
  if (fribbels) {
    weights = { ...weights, ...fribbels.weights };
    weightOrigin = 'fribbels-import';
  }
  if (verified?.substatWeights) {
    weights = { ...weights, ...verified.substatWeights };
    weightOrigin = 'verified-4.7';
  }
  if (custom?.weights && Object.keys(custom.weights).length > 0) {
    weights = { ...weights, ...custom.weights };
    weightOrigin = 'custom';
  }

  // ---- Main stats par emplacement variable ----
  const mainStats = {} as ResolvedBuild['mainStats'];
  for (const slot of VARIABLE_SLOTS) {
    const fromCustom = custom?.mainStats?.[slot];
    const fromVerified = verified?.mainStats[slot];
    const fromFribbels = fribbels?.mainStats[slot] as RelicStatKey[] | undefined;
    if (fromCustom && fromCustom.length > 0) mainStats[slot] = { stats: fromCustom, origin: 'custom' };
    else if (fromVerified && fromVerified.length > 0) mainStats[slot] = { stats: fromVerified, origin: 'verified-4.7' };
    else if (fromFribbels && fromFribbels.length > 0) mainStats[slot] = { stats: fromFribbels, origin: 'fribbels-import' };
    else {
      const c = communityMainStats(community, slot);
      mainStats[slot] = { stats: c, origin: c.length > 0 ? 'starrailscore' : 'none' };
    }
  }

  // ---- Sets ----
  const setOptions = verified?.setOptions ?? [];
  let cavernSets: string[] | null = setOptions.length > 0 ? unionSets(setOptions, 'cavern') : null;
  let planarSets: string[] | null = setOptions.length > 0 ? unionSets(setOptions, 'planar') : null;
  let setOrigin: DataOrigin = setOptions.length > 0 ? 'verified-4.7' : 'none';
  if (custom?.cavernSets) {
    cavernSets = custom.cavernSets;
    setOrigin = 'custom';
  }
  if (custom?.planarSets) {
    planarSets = custom.planarSets;
    setOrigin = 'custom';
  }

  // ---- Paliers ----
  let thresholds = verified?.thresholds ?? [];
  let thresholdOrigin: DataOrigin = verified && verified.thresholds.length > 0 ? 'verified-4.7' : 'none';
  if (custom?.thresholds) {
    thresholds = custom.thresholds;
    thresholdOrigin = 'custom';
  }

  return {
    profileId,
    confidence: isCustom ? 'CUSTOM' : verified ? 'VERIFIED' : 'COMMUNITY',
    ...(verified ? { role: verified.role } : {}),
    weights,
    weightOrigin,
    mainStats,
    setOptions,
    cavernSets,
    planarSets,
    setOrigin,
    thresholds,
    thresholdOrigin,
    negativeRules: verified?.negativeRules ?? [],
    traces: verified?.traces ?? [],
    lightCones: verified?.lightCones ?? [],
    notes: verified?.notes ?? [],
    prydwenSlug: custom?.prydwenSlug ?? src.deriveSlug(profileId),
    slugOrigin: custom?.prydwenSlug ? 'custom' : 'derived',
  };
}

/**
 * Cohérence spec vérifiée vs poids : un palier vérifié sur une stat dont le poids communautaire
 * est faible est signalé (l'utilisateur ajuste alors les poids via l'éditeur).
 */
export function weightCoherenceWarnings(build: ResolvedBuild, statToSubstat: (s: Threshold['stat']) => SubstatKey | undefined): string[] {
  const out: string[] = [];
  for (const t of build.thresholds) {
    if (t.min === undefined) continue;
    const sub = statToSubstat(t.stat);
    if (!sub) continue;
    const w = build.weights[sub];
    if (w < 0.5 && !build.negativeRules.some((r) => r.stat === sub)) {
      out.push(`Palier ${t.stat} ≥ ${t.min} mais poids de sous-stat ${sub} = ${w} (source : ${build.weightOrigin}). Vérifie les poids.`);
    }
  }
  return out;
}

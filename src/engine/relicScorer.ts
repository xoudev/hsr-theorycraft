/**
 * Moteur de notation des reliques — méthodologie « weighted rolls » (Fribbels HSR Optimizer).
 *
 * Définitions (toutes testées dans __tests__/relicScorer.test.ts) :
 *  - Roll-équivalent d'une ligne       = valeur / valeur d'un roll HIGH de cette stat (table du jeu).
 *  - Poids effectif                     = poids du build ; stat plate = 40 % du poids de son équivalent % ;
 *                                         stat frappée d'une règle négative = 0.
 *  - Rolls pondérés                     = Σ poids_effectif × roll-équivalent  −  malus des règles négatives.
 *  - Maximum théorique (emplacement)    = 6·w1 + w2 + w3 + w4, où w1 ≥ w2 ≥ … sont les meilleurs poids
 *                                         effectifs du pool de sous-stats PRIVÉ de la main stat
 *                                         (une sous-stat identique à la main stat ne peut pas exister).
 *                                         = 4 lignes initiales + 5 améliorations toutes sur la meilleure
 *                                         stat, chaque roll au maximum.
 *  - % de perfection                    = rolls pondérés / maximum théorique × 100.
 *
 * Projection (pièce non montée +15) : améliorations restantes = 5 − ⌊niveau/3⌋.
 *  - « espérance » : chaque amélioration tombe uniformément sur une des 4 lignes et vaut un roll MID
 *    (low/mid/high équiprobables). Si la pièce n'a que 3 lignes, la 1re amélioration ajoute une
 *    4e ligne tirée uniformément dans le pool restant (approximation : le jeu pondère ce tirage).
 *  - « meilleur cas » : toutes les améliorations restantes sur la meilleure ligne, roll HIGH.
 */
import {
  FLAT_STAT_WEIGHT_RATIO,
  FLAT_TO_PERCENT,
  MAX_SUBSTATS,
  RELIC_MAX_LEVEL,
  RELIC_MAX_UPGRADES,
  RELIC_UPGRADE_STEP,
  SUBSTAT_KEYS,
  VARIABLE_MAIN_SLOTS,
  CAVERN_SLOTS,
  STAT_SHORT_FR,
  type RelicSlot,
  type RelicStatKey,
  type SubstatKey,
} from '../domain/stats';
import type { NegativeRule, Relic, SetOption } from '../domain/types';
import type { RollTable } from '../data/gameData';
import type { ResolvedBuild } from './buildResolver';

export type Verdict = 'GARBAGE' | 'TRANSITION' | 'SOLID' | 'GOD_ROLL';

export interface VerdictThresholds {
  /** % de perfection à partir duquel une pièce n'est plus « garbage ». */
  transition: number;
  /** Seuil « Solide » — aussi le seuil du scan cross-box (spec : 65 %). */
  solid: number;
  godRoll: number;
}
/** 65 % provient de la spec ; 40 % et 85 % sont des valeurs par défaut modifiables dans Réglages. */
export const DEFAULT_VERDICT_THRESHOLDS: VerdictThresholds = { transition: 40, solid: 65, godRoll: 85 };

export interface ScoringTarget {
  weights: Record<SubstatKey, number>;
  /** Main stats acceptées par emplacement variable. Liste vide = inconnue -> non bloquant. */
  allowedMain: Partial<Record<RelicSlot, readonly RelicStatKey[]>>;
  cavernSets: readonly string[] | null;
  planarSets: readonly string[] | null;
  negativeRules: readonly NegativeRule[];
}

export interface LineScore {
  stat: SubstatKey;
  value: number;
  rollEquivalent: number;
  weight: number;
  weighted: number;
  forbidden: boolean;
}

export type MainStatStatus = 'ok' | 'wrong' | 'fixed' | 'unknown';
export type SetStatus = 'ok' | 'off-set' | 'unknown';

export interface RelicScore {
  lines: LineScore[];
  weightedRolls: number;
  malus: number;
  maxWeightedRolls: number;
  perfection: number;
  projection: { expected: number; best: number; remainingUpgrades: number } | null;
  /** Perfection utilisée pour le verdict : actuelle à +15, espérance sinon. */
  basisPerfection: number;
  basis: 'current' | 'projected';
  mainStatStatus: MainStatStatus;
  setStatus: SetStatus;
  negativeHits: NegativeRule[];
  verdict: Verdict;
  reasons: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Poids effectifs : règle Fribbels des stats plates (40 %) + neutralisation des stats interdites. */
export function effectiveWeights(weights: Record<SubstatKey, number>, negativeRules: readonly NegativeRule[] = []): Record<SubstatKey, number> {
  const forbidden = new Set(negativeRules.map((r) => r.stat));
  const out = {} as Record<SubstatKey, number>;
  for (const k of SUBSTAT_KEYS) {
    const pct = FLAT_TO_PERCENT[k];
    const base = pct ? FLAT_STAT_WEIGHT_RATIO * (weights[pct] ?? 0) : (weights[k] ?? 0);
    out[k] = forbidden.has(k) ? 0 : base;
  }
  return out;
}

/** Pool de sous-stats possibles pour une pièce donnée (la main stat en est exclue). */
export function substatPool(main: RelicStatKey): SubstatKey[] {
  return SUBSTAT_KEYS.filter((k) => k !== main);
}

export function maxWeightedRolls(main: RelicStatKey, eff: Record<SubstatKey, number>): number {
  const ws = substatPool(main)
    .map((k) => eff[k])
    .sort((a, b) => b - a);
  const [w1 = 0, w2 = 0, w3 = 0, w4 = 0] = ws;
  return (1 + RELIC_MAX_UPGRADES) * w1 + w2 + w3 + w4;
}

/**
 * Décompose une valeur de sous-stat en nombre de rolls plausible.
 * Retourne le plus petit n tel que n·low ≤ v ≤ n·high (tolérance d'arrondi d'affichage), ou null.
 */
export function inferRollCount(stat: SubstatKey, value: number, table: RollTable): number | null {
  const r = table[stat];
  const tol = Math.max(r.step / 2, r.high * 0.02);
  for (let n = 1; n <= 1 + RELIC_MAX_UPGRADES; n++) {
    if (value >= n * r.low - tol && value <= n * r.high + tol) return n;
  }
  return null;
}

/** Erreurs de saisie bloquantes (pièce impossible dans le jeu). */
export function relicInputErrors(relic: Relic, table: RollTable, mainPool: (slot: RelicSlot) => readonly RelicStatKey[]): string[] {
  const errs: string[] = [];
  if (!Number.isInteger(relic.level) || relic.level < 0 || relic.level > RELIC_MAX_LEVEL) errs.push('Niveau hors bornes (0–15).');
  if (!mainPool(relic.slot).includes(relic.main)) errs.push(`Main stat ${relic.main} impossible sur cet emplacement.`);
  if (relic.subs.length > MAX_SUBSTATS) errs.push('4 sous-stats maximum.');
  const seen = new Set<string>();
  let totalRolls = 0;
  for (const s of relic.subs) {
    if (seen.has(s.stat)) errs.push(`Sous-stat ${s.stat} en double.`);
    seen.add(s.stat);
    if (s.stat === relic.main) errs.push(`Sous-stat ${s.stat} identique à la main stat (impossible).`);
    if (!Number.isFinite(s.value) || s.value <= 0) errs.push(`Valeur invalide pour ${s.stat}.`);
    else {
      const n = inferRollCount(s.stat, s.value, table);
      if (n === null) errs.push(`Valeur ${s.value} impossible pour ${s.stat} (rolls 5★).`);
      else totalRolls += n;
    }
  }
  const upgrades = Math.floor(relic.level / RELIC_UPGRADE_STEP);
  // Lignes initiales (3 ou 4) + améliorations : au-delà, la saisie est incohérente.
  if (errs.length === 0 && relic.subs.length > 0 && totalRolls > MAX_SUBSTATS + upgrades) {
    errs.push(`Total de rolls (${totalRolls}) incompatible avec le niveau +${relic.level}.`);
  }
  return errs;
}

function lineScores(relic: Relic, eff: Record<SubstatKey, number>, table: RollTable, forbidden: ReadonlySet<SubstatKey>): LineScore[] {
  return relic.subs.map((s) => {
    const rollEquivalent = s.value / table[s.stat].high;
    const weight = eff[s.stat];
    return { stat: s.stat, value: s.value, rollEquivalent, weight, weighted: weight * rollEquivalent, forbidden: forbidden.has(s.stat) };
  });
}

function projection(
  relic: Relic,
  eff: Record<SubstatKey, number>,
  table: RollTable,
  penalties: ReadonlyMap<SubstatKey, number>,
): { expectedGain: number; bestGain: number; remaining: number } {
  const remaining = Math.max(0, RELIC_MAX_UPGRADES - Math.floor(relic.level / RELIC_UPGRADE_STEP));
  if (remaining === 0) return { expectedGain: 0, bestGain: 0, remaining };
  // Contribution nette d'un roll de valeur `v` sur la stat k (malus inclus).
  const net = (k: SubstatKey, v: number) => ((eff[k] ?? 0) - (penalties.get(k) ?? 0)) * (v / table[k].high);
  const midGain = (k: SubstatKey) => net(k, table[k].mid);
  const highGain = (k: SubstatKey) => net(k, table[k].high);

  const existing = relic.subs.map((s) => s.stat);
  let expectedGain = 0;
  let bestGain = 0;
  let rollsLeft = remaining;
  const lineMeans = existing.map(midGain);
  let bestLine = existing.length > 0 ? Math.max(...existing.map(highGain)) : 0;

  if (existing.length < MAX_SUBSTATS) {
    const pool = substatPool(relic.main).filter((k) => !existing.includes(k));
    if (pool.length > 0) {
      const newLineExpected = pool.reduce((acc, k) => acc + midGain(k), 0) / pool.length;
      const newLineBest = Math.max(...pool.map(highGain));
      expectedGain += newLineExpected;
      bestGain += newLineBest;
      lineMeans.push(newLineExpected);
      bestLine = Math.max(bestLine, newLineBest);
      rollsLeft -= 1;
    }
  }
  if (rollsLeft > 0 && lineMeans.length > 0) {
    expectedGain += (rollsLeft * lineMeans.reduce((a, b) => a + b, 0)) / lineMeans.length;
    bestGain += rollsLeft * bestLine;
  }
  return { expectedGain, bestGain, remaining };
}

export function verdictFor(perfection: number, t: VerdictThresholds): Verdict {
  if (perfection >= t.godRoll) return 'GOD_ROLL';
  if (perfection >= t.solid) return 'SOLID';
  if (perfection >= t.transition) return 'TRANSITION';
  return 'GARBAGE';
}

export function scoreRelic(relic: Relic, target: ScoringTarget, table: RollTable, thresholds: VerdictThresholds = DEFAULT_VERDICT_THRESHOLDS): RelicScore {
  const reasons: string[] = [];
  const forbidden = new Set(target.negativeRules.map((r) => r.stat));
  const eff = effectiveWeights(target.weights, target.negativeRules);
  const penalties = new Map(target.negativeRules.map((r) => [r.stat, r.penaltyPerRoll] as const));

  // ---- Main stat ----
  let mainStatStatus: MainStatStatus = 'fixed';
  if ((VARIABLE_MAIN_SLOTS as readonly string[]).includes(relic.slot)) {
    const allowed = target.allowedMain[relic.slot] ?? [];
    if (allowed.length === 0) mainStatStatus = 'unknown';
    else if (allowed.includes(relic.main)) mainStatStatus = 'ok';
    else {
      mainStatStatus = 'wrong';
      reasons.push(`Stat principale ${STAT_SHORT_FR[relic.main]} : ce perso a besoin de ${allowed.map((s) => STAT_SHORT_FR[s]).join(' ou ')}.`);
    }
  }

  // ---- Set ----
  const isCavern = (CAVERN_SLOTS as readonly string[]).includes(relic.slot);
  const accepted = isCavern ? target.cavernSets : target.planarSets;
  let setStatus: SetStatus = 'unknown';
  if (accepted !== null) {
    setStatus = accepted.includes(relic.setId) ? 'ok' : 'off-set';
    if (setStatus === 'off-set') reasons.push('Ce set ne fait pas partie des sets conseillés pour ce perso.');
  }

  // ---- Rolls pondérés ----
  const lines = lineScores(relic, eff, table, forbidden);
  const negativeHits: NegativeRule[] = [];
  let malus = 0;
  for (const l of lines) {
    const rule = target.negativeRules.find((r) => r.stat === l.stat);
    if (rule) {
      negativeHits.push(rule);
      malus += rule.penaltyPerRoll * l.rollEquivalent;
      reasons.push(rule.message);
    }
  }
  const raw = lines.reduce((a, l) => a + l.weighted, 0);
  const weightedRolls = Math.max(0, raw - malus);
  const max = maxWeightedRolls(relic.main, eff);
  const perfection = max > 0 ? (weightedRolls / max) * 100 : 0;

  // ---- Projection ----
  let proj: RelicScore['projection'] = null;
  if (relic.level < RELIC_MAX_LEVEL) {
    const p = projection(relic, eff, table, penalties);
    if (p.remaining > 0 && max > 0) {
      proj = {
        expected: round2((Math.max(0, raw - malus + p.expectedGain) / max) * 100),
        best: round2((Math.max(0, raw - malus + p.bestGain) / max) * 100),
        remainingUpgrades: p.remaining,
      };
    }
  }
  const basis: RelicScore['basis'] = proj ? 'projected' : 'current';
  const basisPerfection = proj ? proj.expected : round2(perfection);

  let verdict = verdictFor(basisPerfection, thresholds);
  if (mainStatStatus === 'wrong' || setStatus === 'off-set') verdict = 'GARBAGE';

  return {
    lines,
    weightedRolls: round2(weightedRolls),
    malus: round2(malus),
    maxWeightedRolls: round2(max),
    perfection: round2(perfection),
    projection: proj,
    basisPerfection,
    basis,
    mainStatStatus,
    setStatus,
    negativeHits,
    verdict,
    reasons,
  };
}

/**
 * Règles négatives applicables : celles du build + celles de l'option de sets concernée.
 * Option retenue : l'option active si elle contient le set de la pièce, sinon la première qui le contient,
 * sinon l'option active (ou la première).
 */
export function pickSetOption(options: readonly SetOption[], setId: string, activeOptionId?: string): SetOption | undefined {
  const contains = (o: SetOption) => o.planar.includes(setId) || o.cavern.some((c) => c.anyOf.includes(setId));
  const active = options.find((o) => o.id === activeOptionId);
  if (active && contains(active)) return active;
  return options.find(contains) ?? active ?? options[0];
}

export function targetFromBuild(build: ResolvedBuild, setId: string, activeOptionId?: string): ScoringTarget {
  const option = pickSetOption(build.setOptions, setId, activeOptionId);
  const allowedMain: Partial<Record<RelicSlot, readonly RelicStatKey[]>> = {};
  for (const [slot, v] of Object.entries(build.mainStats)) allowedMain[slot as RelicSlot] = v.stats;
  return {
    weights: build.weights,
    allowedMain,
    cavernSets: build.cavernSets,
    planarSets: build.planarSets,
    negativeRules: [...build.negativeRules, ...(option?.negativeRules ?? [])],
  };
}

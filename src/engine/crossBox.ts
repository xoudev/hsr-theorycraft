/**
 * Vérification Cross-Box : avant tout verdict « À RECYCLER », la pièce est évaluée contre
 * chaque profil de la box (Set + Main Stat + Weighted Rolls).
 */
import type { Relic } from '../domain/types';
import type { RollTable } from '../data/gameData';
import type { ResolvedBuild } from './buildResolver';
import { DEFAULT_VERDICT_THRESHOLDS, scoreRelic, targetFromBuild, type RelicScore, type VerdictThresholds } from './relicScorer';

export interface CrossBoxCandidate {
  profileId: string;
  score: RelicScore;
  /** `true` si le set n'a pas pu être vérifié (aucune donnée de set pour ce perso). */
  setUnverified: boolean;
}

export interface CrossBoxOptions {
  excludeProfileId?: string;
  thresholds?: VerdictThresholds;
  /** Inclure les persos sans données de set (prudence : défaut true, pour ne pas recycler à tort). */
  includeUnknownSets?: boolean;
  activeOptions?: Readonly<Record<string, string | undefined>>;
}

export function crossBoxScan(relic: Relic, builds: readonly ResolvedBuild[], table: RollTable, opts: CrossBoxOptions = {}): CrossBoxCandidate[] {
  const thresholds = opts.thresholds ?? DEFAULT_VERDICT_THRESHOLDS;
  const includeUnknown = opts.includeUnknownSets ?? true;
  const out: CrossBoxCandidate[] = [];
  for (const b of builds) {
    if (b.profileId === opts.excludeProfileId) continue;
    const score = scoreRelic(relic, targetFromBuild(b, relic.setId, opts.activeOptions?.[b.profileId]), table, thresholds);
    if (score.mainStatStatus === 'wrong' || score.setStatus === 'off-set') continue;
    if (score.setStatus === 'unknown' && !includeUnknown) continue;
    if (score.basisPerfection < thresholds.solid) continue;
    out.push({ profileId: b.profileId, score, setUnverified: score.setStatus === 'unknown' });
  }
  // Set vérifié d'abord, puis meilleure perfection.
  return out.sort((a, b) => Number(a.setUnverified) - Number(b.setUnverified) || b.score.basisPerfection - a.score.basisPerfection);
}

export type DropDecision = 'KEEP_FOR_TARGET' | 'KEEP_FOR_OTHERS' | 'RECYCLE';

export interface DropDiagnosis {
  target: { profileId: string; score: RelicScore } | null;
  keepFor: CrossBoxCandidate[];
  decision: DropDecision;
}

/**
 * Verdict final du testeur de drop.
 *  - cible fournie et pièce non-GARBAGE pour elle -> KEEP_FOR_TARGET (les autres candidats restent listés) ;
 *  - sinon, si ≥ 1 profil de la box dépasse le seuil « Solide » -> KEEP_FOR_OTHERS (le recyclage est bloqué) ;
 *  - sinon -> RECYCLE.
 */
export function diagnoseDrop(
  relic: Relic,
  targetBuild: ResolvedBuild | undefined,
  allBuilds: readonly ResolvedBuild[],
  table: RollTable,
  opts: Omit<CrossBoxOptions, 'excludeProfileId'> = {},
): DropDiagnosis {
  const thresholds = opts.thresholds ?? DEFAULT_VERDICT_THRESHOLDS;
  const target = targetBuild
    ? { profileId: targetBuild.profileId, score: scoreRelic(relic, targetFromBuild(targetBuild, relic.setId, opts.activeOptions?.[targetBuild.profileId]), table, thresholds) }
    : null;
  const keepFor = crossBoxScan(relic, allBuilds, table, { ...opts, ...(targetBuild ? { excludeProfileId: targetBuild.profileId } : {}) });
  let decision: DropDecision;
  if (target && target.score.verdict !== 'GARBAGE') decision = 'KEEP_FOR_TARGET';
  else if (keepFor.length > 0) decision = 'KEEP_FOR_OTHERS';
  else decision = 'RECYCLE';
  return { target, keepFor, decision };
}

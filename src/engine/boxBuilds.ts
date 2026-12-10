/** Résolution des builds de toute la box à partir des données réelles (utilisé par l'UI et les tests). */
import type { CustomBuildOverride } from '../domain/types';
import { BOX, communityScoring, derivePrydwenSlug, fribbelsScoring } from '../data/gameData';
import { VERIFIED_BY_ID } from '../data/verified-builds';
import { resolveBuild, type ResolvedBuild, type ResolverSources } from './buildResolver';

export const RESOLVER_SOURCES: ResolverSources = {
  verified: VERIFIED_BY_ID,
  community: communityScoring,
  fribbels: fribbelsScoring,
  deriveSlug: derivePrydwenSlug,
};

export function resolveAll(custom: Readonly<Record<string, CustomBuildOverride | undefined>> = {}): ResolvedBuild[] {
  return BOX.map((p) => resolveBuild(p.id, custom[p.id], RESOLVER_SOURCES));
}

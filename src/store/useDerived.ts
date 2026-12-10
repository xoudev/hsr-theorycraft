/** Données dérivées (builds résolus + rapports) mémoïsées sur l'état du compte. */
import { useMemo } from 'react';
import { ROLL_TABLE, getRelicSet } from '../data/gameData';
import { resolveAll } from '../engine/boxBuilds';
import { analyzeCharacter, type GapReport } from '../engine/gapAnalysis';
import type { ResolvedBuild } from '../engine/buildResolver';
import { useAccount } from './AccountStore';

export const setName = (id: string): string => getRelicSet(id)?.name ?? `Set ${id}`;

export function useDerived(): { builds: ResolvedBuild[]; buildById: Map<string, ResolvedBuild>; reports: Map<string, GapReport> } {
  const { state } = useAccount();
  const builds = useMemo(() => resolveAll(state.customBuilds), [state.customBuilds]);
  const buildById = useMemo(() => new Map(builds.map((b) => [b.profileId, b])), [builds]);
  const reports = useMemo(
    () => new Map(builds.map((b) => [b.profileId, analyzeCharacter(b, state.characters[b.profileId], ROLL_TABLE, setName, state.settings.verdictThresholds)])),
    [builds, state.characters, state.settings.verdictThresholds],
  );
  return { builds, buildById, reports };
}

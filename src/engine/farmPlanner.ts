/**
 * Optimiseur de farm : classe les sets (caverne / planaires) par demande cumulée des persos prioritaires.
 *
 * Demande d'un emplacement = déficit (1 − perfection/100 ; emplacement vide = 1), répartie entre les
 * sets acceptés pour cet emplacement (un set alternatif « ou » partage la demande).
 *
 * Limite assumée : les sources open-source utilisées ne fournissent pas le mapping
 * Caverne -> paire de sets ; le classement est donc fait par SET, et l'UI le dit.
 */
import { RELIC_SLOTS, type RelicSlot } from '../domain/stats';
import type { CharacterState } from '../domain/types';
import type { ResolvedBuild } from './buildResolver';
import type { GapReport } from './gapAnalysis';

export interface FarmTarget {
  setId: string;
  kind: 'cavern' | 'planar';
  demand: number;
  needs: { profileId: string; slots: RelicSlot[] }[];
}

export function rankFarmTargets(
  entries: readonly { build: ResolvedBuild; state: CharacterState | undefined; report: GapReport }[],
): FarmTarget[] {
  const acc = new Map<string, FarmTarget>();
  for (const { build, state, report } of entries) {
    const option = build.setOptions.find((o) => o.id === state?.activeSetOption) ?? build.setOptions[0];
    if (!option) continue;
    for (const slot of RELIC_SLOTS) {
      const isCavern = slot === 'HEAD' || slot === 'HAND' || slot === 'BODY' || slot === 'FOOT';
      const sets = isCavern ? [...new Set(option.cavern.flatMap((c) => c.anyOf))] : option.planar;
      if (sets.length === 0) continue;
      const score = report.relicScores[slot];
      const relic = state?.relics[slot];
      const onSet = relic ? sets.includes(relic.setId) : false;
      const deficit = !score ? 1 : score.mainStatStatus === 'wrong' || !onSet ? 1 : Math.max(0, 1 - score.basisPerfection / 100);
      if (deficit <= 0.15) continue; // pièce déjà ≥ 85 % : pas de farm pour elle
      const share = deficit / sets.length;
      for (const setId of sets) {
        const t = acc.get(setId) ?? { setId, kind: isCavern ? 'cavern' : 'planar', demand: 0, needs: [] };
        t.demand += share;
        const need = t.needs.find((n) => n.profileId === build.profileId);
        if (need) need.slots.push(slot);
        else t.needs.push({ profileId: build.profileId, slots: [slot] });
        acc.set(setId, t);
      }
    }
  }
  return [...acc.values()]
    .map((t) => ({ ...t, demand: Math.round(t.demand * 100) / 100 }))
    .sort((a, b) => b.demand - a.demand);
}

/**
 * Planificateur 3 équipes Endgame.
 *  - Aucun personnage dans 2 équipes ;
 *  - sustains attribués par backtracking selon l'ordre de préférence de chaque équipe
 *    (encode le swap de la spec : Luocha passe sur La Grande Herta quand Achéron prend Aventurine) ;
 *  - cônes : allocation gloutonne par rôle (Main DPS > Sub DPS > Support > Sustain),
 *    1 exemplaire supposé par cône, conflits signalés.
 */
import type { TeamDef } from '../data/teams';
import type { LightConeRec, TeamRole } from '../domain/types';

export interface PlannerMemberInfo {
  role?: TeamRole;
  lightCones: readonly LightConeRec[];
  equippedConeId?: string;
  completion: number | null;
}

export interface TeamAssignment {
  team: TeamDef;
  members: string[];
  sustain: string | null;
}

export interface ConeAllocation {
  profileId: string;
  coneId: string | null;
  /** Le 1er choix a été pris par un coéquipier d'une autre équipe. */
  downgradedFrom?: string;
}

export interface PlanResult {
  teamIds: string[];
  feasible: boolean;
  assignments: TeamAssignment[];
  issues: string[];
  cones: ConeAllocation[];
  /** Moyenne de complétion des membres, un membre sans données comptant pour 0. */
  readiness: number | null;
  /** Nombre de membres ayant des données / total. */
  coverage: { withData: number; total: number };
}

const ROLE_ORDER: Record<TeamRole, number> = { MAIN_DPS: 0, SUB_DPS: 1, SUPPORT: 2, SUSTAIN: 3 };

function assignSustains(teams: readonly TeamDef[], taken: ReadonlySet<string>): (string | null)[] | null {
  const result: (string | null)[] = [];
  const used = new Set(taken);
  const solve = (i: number): boolean => {
    if (i === teams.length) return true;
    const t = teams[i];
    if (!t) return false;
    if (t.sustainCandidates.length === 0) {
      result[i] = null;
      return solve(i + 1);
    }
    for (const c of t.sustainCandidates) {
      if (used.has(c)) continue;
      used.add(c);
      result[i] = c;
      if (solve(i + 1)) return true;
      used.delete(c);
    }
    return false;
  };
  return solve(0) ? result : null;
}

export function allocateCones(memberIds: readonly string[], info: (id: string) => PlannerMemberInfo): ConeAllocation[] {
  const order = [...memberIds].sort((a, b) => ROLE_ORDER[info(a).role ?? 'SUPPORT'] - ROLE_ORDER[info(b).role ?? 'SUPPORT']);
  const allocated = new Set<string>();
  const out: ConeAllocation[] = [];
  for (const id of order) {
    const recs = [...info(id).lightCones].sort((a, b) => a.rank - b.rank);
    if (recs.length === 0) {
      out.push({ profileId: id, coneId: null });
      continue;
    }
    const first = recs[0]?.id;
    const pick = recs.find((r) => !allocated.has(r.id));
    if (pick) allocated.add(pick.id);
    out.push({
      profileId: id,
      coneId: pick?.id ?? null,
      ...(first && pick?.id !== first ? { downgradedFrom: first } : {}),
    });
  }
  return out;
}

export function planTeams(selected: readonly TeamDef[], info: (id: string) => PlannerMemberInfo): PlanResult {
  const issues: string[] = [];
  const core = new Map<string, string>();
  for (const t of selected) {
    for (const m of t.core) {
      const other = core.get(m);
      if (other) issues.push(`Personnage ${m} présent dans « ${other} » et « ${t.name} ».`);
      core.set(m, t.name);
    }
  }
  const sustains = issues.length === 0 ? assignSustains(selected, new Set(core.keys())) : null;
  if (issues.length === 0 && !sustains) issues.push('Aucune répartition des sustains sans doublon n\'existe pour cette combinaison.');

  const assignments: TeamAssignment[] = selected.map((t, i) => ({
    team: t,
    members: [...t.core, ...(sustains?.[i] ? [sustains[i] as string] : [])],
    sustain: sustains?.[i] ?? null,
  }));
  const feasible = issues.length === 0;
  const all = assignments.flatMap((a) => a.members);
  const cones = feasible ? allocateCones(all, info) : [];
  const comps = all.map((id) => info(id).completion);
  const withData = comps.filter((c) => c !== null).length;
  return {
    teamIds: selected.map((t) => t.id),
    feasible,
    assignments,
    issues,
    cones,
    readiness: withData > 0 ? comps.reduce<number>((a, b) => a + (b ?? 0), 0) / comps.length : null,
    coverage: { withData, total: all.length },
  };
}

export function combinations<T>(items: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const rec = (start: number, acc: T[]) => {
    if (acc.length === k) {
      out.push([...acc]);
      return;
    }
    for (let i = start; i < items.length; i++) {
      acc.push(items[i] as T);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return out;
}

/** Toutes les combinaisons de k équipes, faisables d'abord, puis par préparation décroissante. */
export function rankTeamCombos(teams: readonly TeamDef[], k: number, info: (id: string) => PlannerMemberInfo): PlanResult[] {
  return combinations(teams, k)
    .map((c) => planTeams(c, info))
    .sort((a, b) => Number(b.feasible) - Number(a.feasible) || (b.readiness ?? -1) - (a.readiness ?? -1));
}

import { describe, expect, it } from 'vitest';
import { TEAMS } from '../../data/teams';
import { VERIFIED_BY_ID } from '../../data/verified-builds';
import { allocateCones, planTeams, rankTeamCombos, type PlannerMemberInfo } from '../teamPlanner';

const info = (id: string): PlannerMemberInfo => {
  const v = VERIFIED_BY_ID.get(id);
  return { ...(v ? { role: v.role } : {}), lightCones: v?.lightCones ?? [], completion: null };
};
const team = (id: string) => TEAMS.find((t) => t.id === id)!;

describe('planificateur 3 équipes', () => {
  it('Herta + Achéron ensemble : Aventurine va sur Achéron, Luocha bascule sur Herta (swap de la spec)', () => {
    const p = planTeams([team('t1-castorice'), team('t2-herta'), team('t4-acheron')], info);
    expect(p.feasible).toBe(true);
    expect(p.assignments.find((a) => a.team.id === 't4-acheron')?.sustain).toBe('1304');
    expect(p.assignments.find((a) => a.team.id === 't2-herta')?.sustain).toBe('1203');
  });
  it('aucun personnage en double', () => {
    for (const p of rankTeamCombos(TEAMS, 3, info).filter((x) => x.feasible)) {
      const all = p.assignments.flatMap((a) => a.members);
      expect(new Set(all).size).toBe(all.length);
    }
  });
  it('Allégresse + DoT : un seul Luocha -> combinaison impossible', () => {
    const p = planTeams([team('t1-castorice'), team('t3-elation'), team('t5-dot')], info);
    expect(p.feasible).toBe(false);
  });
  it('les combinaisons faisables sont classées en premier', () => {
    const ranked = rankTeamCombos(TEAMS, 3, info);
    expect(ranked).toHaveLength(10);
    const firstInfeasible = ranked.findIndex((r) => !r.feasible);
    expect(ranked.slice(firstInfeasible).every((r) => !r.feasible)).toBe(true);
  });
  it('cônes : un exemplaire attribué une seule fois, priorité au Main DPS', () => {
    const fake = (role: PlannerMemberInfo['role'], ids: string[]): PlannerMemberInfo => ({
      ...(role ? { role } : {}),
      lightCones: ids.map((id, i) => ({ id, rank: i + 1 })),
      completion: null,
    });
    const table: Record<string, PlannerMemberInfo> = { a: fake('SUPPORT', ['X', 'Y']), b: fake('MAIN_DPS', ['X', 'Z']) };
    const out = allocateCones(['a', 'b'], (id) => table[id]!);
    expect(out.find((c) => c.profileId === 'b')?.coneId).toBe('X');
    expect(out.find((c) => c.profileId === 'a')).toEqual({ profileId: 'a', coneId: 'Y', downgradedFrom: 'X' });
  });
});

describe('préparation', () => {
  it('un membre sans données compte pour 0 (pas de 86 % trompeur sur 1 perso renseigné)', () => {
    const partial = (id: string): PlannerMemberInfo => ({ ...info(id), completion: id === '1407' ? 0.9 : null });
    const p = planTeams([team('t1-castorice'), team('t3-elation'), team('t4-acheron')], partial);
    expect(p.coverage).toEqual({ withData: 1, total: 12 });
    expect(p.readiness).toBeCloseTo(0.9 / 12);
  });
});

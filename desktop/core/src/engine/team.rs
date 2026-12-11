//! Planificateur d'équipes de fin de jeu (port de `src/engine/teamPlanner.ts`).
//!  - aucun personnage dans deux équipes ;
//!  - sustains attribués par retour arrière selon l'ordre de préférence de chaque équipe ;
//!  - cônes : attribution gloutonne par rôle (DPS principal > DPS secondaire > soutien > survie),
//!    un exemplaire supposé par cône, conflits signalés.

use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};

use serde::Serialize;

use crate::data::TeamDef;
use crate::types::{LightConeRec, TeamRole};

#[derive(Debug, Clone, Default)]
pub struct PlannerMemberInfo {
    pub role: Option<TeamRole>,
    pub light_cones: Vec<LightConeRec>,
    pub equipped_cone_id: Option<String>,
    pub completion: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TeamAssignment {
    pub team: TeamDef,
    pub members: Vec<String>,
    pub sustain: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConeAllocation {
    pub profile_id: String,
    pub cone_id: Option<String>,
    /// Le premier choix a été pris par un membre d'une autre équipe.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub downgraded_from: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Coverage {
    pub with_data: usize,
    pub total: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanResult {
    pub team_ids: Vec<String>,
    pub feasible: bool,
    pub assignments: Vec<TeamAssignment>,
    pub issues: Vec<String>,
    pub cones: Vec<ConeAllocation>,
    /// Moyenne de complétion des membres, un membre sans données comptant pour 0.
    pub readiness: Option<f64>,
    pub coverage: Coverage,
}

fn assign_sustains(teams: &[&TeamDef], taken: &HashSet<String>) -> Option<Vec<Option<String>>> {
    fn solve(i: usize, teams: &[&TeamDef], used: &mut HashSet<String>, result: &mut Vec<Option<String>>) -> bool {
        let Some(t) = teams.get(i) else { return true };
        if t.sustain_candidates.is_empty() {
            result[i] = None;
            return solve(i + 1, teams, used, result);
        }
        for c in &t.sustain_candidates {
            if used.contains(c) {
                continue;
            }
            used.insert(c.clone());
            result[i] = Some(c.clone());
            if solve(i + 1, teams, used, result) {
                return true;
            }
            used.remove(c);
        }
        false
    }
    let mut used = taken.clone();
    let mut result = vec![None; teams.len()];
    solve(0, teams, &mut used, &mut result).then_some(result)
}

fn role_order(r: Option<TeamRole>) -> u8 {
    r.unwrap_or(TeamRole::Support).order()
}

pub fn allocate_cones(member_ids: &[String], info: &dyn Fn(&str) -> PlannerMemberInfo) -> Vec<ConeAllocation> {
    let infos: HashMap<&str, PlannerMemberInfo> = member_ids.iter().map(|id| (id.as_str(), info(id))).collect();
    let mut order: Vec<&String> = member_ids.iter().collect();
    order.sort_by_key(|id| role_order(infos.get(id.as_str()).and_then(|i| i.role)));
    let mut allocated: HashSet<String> = HashSet::new();
    let mut out = Vec::new();
    for id in order {
        let mut recs = infos.get(id.as_str()).map(|i| i.light_cones.clone()).unwrap_or_default();
        recs.sort_by_key(|r| r.rank);
        let Some(first) = recs.first().map(|r| r.id.clone()) else {
            out.push(ConeAllocation { profile_id: id.clone(), cone_id: None, downgraded_from: None });
            continue;
        };
        let pick = recs.iter().find(|r| !allocated.contains(&r.id)).map(|r| r.id.clone());
        if let Some(p) = &pick {
            allocated.insert(p.clone());
        }
        let downgraded_from = (pick.as_deref() != Some(first.as_str())).then_some(first);
        out.push(ConeAllocation { profile_id: id.clone(), cone_id: pick, downgraded_from });
    }
    out
}

pub fn plan_teams(selected: &[&TeamDef], info: &dyn Fn(&str) -> PlannerMemberInfo) -> PlanResult {
    let mut issues = Vec::new();
    let mut core: HashMap<&str, &str> = HashMap::new();
    let mut core_ids: HashSet<String> = HashSet::new();
    for t in selected {
        for m in &t.core {
            if let Some(other) = core.get(m.as_str()).filter(|o| !o.is_empty()) {
                issues.push(format!("Personnage {m} présent dans « {other} » et « {} ».", t.name));
            }
            core.insert(m.as_str(), t.name.as_str());
            core_ids.insert(m.clone());
        }
    }
    let sustains = if issues.is_empty() { assign_sustains(selected, &core_ids) } else { None };
    if issues.is_empty() && sustains.is_none() {
        issues.push("Aucune répartition des sustains sans doublon n'existe pour cette combinaison.".to_owned());
    }
    let assignments: Vec<TeamAssignment> = selected
        .iter()
        .enumerate()
        .map(|(i, t)| {
            let sustain = sustains.as_ref().and_then(|s| s.get(i).cloned().flatten()).filter(|s| !s.is_empty());
            let mut members = t.core.clone();
            members.extend(sustain.clone());
            TeamAssignment { team: (*t).clone(), members, sustain }
        })
        .collect();
    let feasible = issues.is_empty();
    let all: Vec<String> = assignments.iter().flat_map(|a| a.members.iter().cloned()).collect();
    let cones = if feasible { allocate_cones(&all, info) } else { Vec::new() };
    let comps: Vec<Option<f64>> = all.iter().map(|id| info(id).completion).collect();
    let with_data = comps.iter().filter(|c| c.is_some()).count();
    let readiness = (with_data > 0).then(|| comps.iter().fold(0.0, |a, b| a + b.unwrap_or(0.0)) / comps.len() as f64);
    PlanResult {
        team_ids: selected.iter().map(|t| t.id.clone()).collect(),
        feasible,
        assignments,
        issues,
        cones,
        readiness,
        coverage: Coverage { with_data, total: all.len() },
    }
}

/// Toutes les combinaisons de `k` éléments, dans l'ordre lexicographique des indices.
pub fn combinations<T>(items: &[T], k: usize) -> Vec<Vec<&T>> {
    fn rec<'a, T>(items: &'a [T], k: usize, start: usize, acc: &mut Vec<&'a T>, out: &mut Vec<Vec<&'a T>>) {
        if acc.len() == k {
            out.push(acc.clone());
            return;
        }
        for i in start..items.len() {
            acc.push(&items[i]);
            rec(items, k, i + 1, acc, out);
            acc.pop();
        }
    }
    let mut out = Vec::new();
    rec(items, k, 0, &mut Vec::new(), &mut out);
    out
}

/// Toutes les combinaisons de `k` équipes : faisables d'abord, puis par préparation décroissante.
pub fn rank_team_combos(teams: &[TeamDef], k: usize, info: &dyn Fn(&str) -> PlannerMemberInfo) -> Vec<PlanResult> {
    let mut out: Vec<PlanResult> = combinations(teams, k).iter().map(|c| plan_teams(c, info)).collect();
    out.sort_by(|a, b| {
        b.feasible.cmp(&a.feasible).then_with(|| {
            let (ra, rb) = (a.readiness.unwrap_or(-1.0), b.readiness.unwrap_or(-1.0));
            rb.partial_cmp(&ra).unwrap_or(Ordering::Equal)
        })
    });
    out
}

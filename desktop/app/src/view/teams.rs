//! « Équipes » : port de `PlannerView.tsx`. Trois équipes jouées en même temps (contenu de fin de jeu),
//! sans doublon de perso ni de cône, puis les sets à farmer en priorité pour elles.

use std::collections::HashSet;

use hsr_core::account::AccountState;
use hsr_core::data::GameData;
use hsr_core::engine::farm::{FarmEntry, FarmKind, FarmTarget, rank_farm_targets};
use hsr_core::engine::team::{PlanResult, PlannerMemberInfo, rank_team_combos};
use hsr_core::jsnum::{js_round, js_to_fixed};
use hsr_core::stats::RelicSlot;

use super::{Derived, SEP, model, strings_vec, sync_model};
use crate::{ComboRow, FarmStop, MemberCard, TeamBlock, TeamsVM};

/// Nom court d'une équipe : « Acheron (Nihilité) » devient « Acheron ».
fn short_team(name: &str) -> &str {
    name.split(" (").next().unwrap_or(name)
}

/// Combinaisons classées (les faisables d'abord, puis de la mieux préparée à la moins préparée).
pub fn combos(g: &GameData, a: &AccountState, d: &Derived) -> Vec<PlanResult> {
    let info = |id: &str| PlannerMemberInfo {
        role: d.build(id).and_then(|b| b.role),
        light_cones: d.build(id).map(|b| b.light_cones.clone()).unwrap_or_default(),
        equipped_cone_id: a.characters.get(id).and_then(|c| c.light_cone.as_ref()).map(|lc| lc.id.clone()),
        completion: d.reports.get(id).and_then(|r| r.completion.overall),
    };
    rank_team_combos(&g.teams, 3, &info)
}

/// « 1 perso sur 12 avec des données » : en français, 0 et 1 restent au singulier.
fn coverage_line(with_data: usize, total: usize) -> String {
    format!("{with_data} perso{} sur {total} avec des données", if with_data > 1 { "s" } else { "" })
}

pub fn combo_rows(plans: &[PlanResult]) -> Vec<ComboRow> {
    plans
        .iter()
        .map(|c| ComboRow {
            label: c.assignments.iter().map(|x| short_team(&x.team.name)).collect::<Vec<_>>().join(" + ").into(),
            sub: if c.feasible {
                let ready = match c.readiness {
                    Some(r) => format!("Prête à {} %", js_round(r * 100.0)),
                    None => "Préparation inconnue".to_owned(),
                };
                format!("{ready}{SEP}{}", coverage_line(c.coverage.with_data, c.coverage.total))
            } else {
                "Impossible : un perso ou un cône est en double".to_owned()
            }
            .into(),
            feasible: c.feasible,
        })
        .collect()
}

fn slot_list(slots: &[RelicSlot]) -> String {
    slots.iter().map(|s| s.label_fr()).collect::<Vec<_>>().join(", ")
}

/// Sets à farmer : seuls les membres renseignés comptent (un perso sans données n'a pas de besoin connu).
/// Retourne les 12 premiers et le nombre de membres exclus faute de données.
pub fn farm(g: &GameData, a: &AccountState, d: &Derived, plan: Option<&PlanResult>) -> (Vec<FarmTarget>, usize) {
    let ids: Vec<String> = match plan {
        Some(p) if p.feasible => p.assignments.iter().flat_map(|x| x.members.iter().cloned()).collect(),
        _ => g.teams.iter().flat_map(|t| t.core.iter().chain(t.sustain_candidates.iter()).cloned()).collect(),
    };
    let mut seen = HashSet::new();
    let unique: Vec<String> = ids.into_iter().filter(|id| seen.insert(id.clone())).collect();
    let known: Vec<&String> = unique.iter().filter(|id| a.characters.contains_key(id.as_str())).collect();
    let entries: Vec<FarmEntry<'_>> = known
        .iter()
        .filter_map(|id| {
            let build = d.build(id)?;
            let report = d.reports.get(id.as_str())?;
            Some(FarmEntry { build, state: a.characters.get(id.as_str()), report })
        })
        .collect();
    let mut targets = rank_farm_targets(&entries);
    targets.truncate(12);
    (targets, unique.len() - known.len())
}

fn farm_intro(feasible: bool, excluded: usize) -> String {
    let mut s = format!(
        "Les sets classés selon le nombre de pièces qui manquent ou sont à remplacer chez les persos {}.",
        if feasible { "de ces 3 équipes" } else { "de toutes les équipes" }
    );
    if excluded > 0 {
        let many = excluded > 1;
        s.push_str(&format!(
            " {excluded} perso{} sans données {} pas compté{}.",
            if many { "s" } else { "" },
            if many { "ne sont" } else { "n'est" },
            if many { "s" } else { "" }
        ));
    }
    s
}

/// Remplit l'écran pour la combinaison `selected` (bornée à la liste).
pub fn fill(vm: &TeamsVM<'_>, g: &GameData, a: &AccountState, d: &Derived, plans: &[PlanResult], selected: usize) {
    sync_model(&vm.get_combos(), combo_rows(plans), |m| vm.set_combos(m));
    let selected = selected.min(plans.len().saturating_sub(1));
    vm.set_selected(selected as i32);
    let plan = plans.get(selected);
    sync_model(&vm.get_issues(), strings_vec(plan.filter(|p| !p.feasible).map(|p| p.issues.clone()).unwrap_or_default()), |m| vm.set_issues(m));
    let teams = plan
        .map(|p| {
            p.assignments
                .iter()
                .enumerate()
                .map(|(i, x)| TeamBlock {
                    name: x.team.name.as_str().into(),
                    index_label: format!("Équipe {} sur 3", i + 1).into(),
                    members: model(
                        x.members
                            .iter()
                            .map(|id| {
                                let alloc = p.cones.iter().find(|c| &c.profile_id == id);
                                let cone_id = alloc.and_then(|c| c.cone_id.as_deref());
                                let completion = d.reports.get(id).and_then(|r| r.completion.overall);
                                let note = if x.sustain.as_deref() == Some(id.as_str()) {
                                    "Survie"
                                } else if completion.is_none() {
                                    "Pas de données"
                                } else {
                                    ""
                                };
                                MemberCard {
                                    id: id.as_str().into(),
                                    name: g.profile_display_name(id).into(),
                                    pct: completion.map(|c| format!("{} %", js_round(c * 100.0))).unwrap_or_default().into(),
                                    completion: completion.unwrap_or(0.0) as f32,
                                    has_data: completion.is_some(),
                                    note: note.into(),
                                    cone_icon: cone_id.map(|c| format!("cone:{c}")).unwrap_or_default().into(),
                                    cone_name: cone_id
                                        .and_then(|c| g.light_cones.get(c).map(|lc| lc.name.clone()))
                                        .unwrap_or_else(|| "Cône conseillé inconnu".to_owned())
                                        .into(),
                                    downgraded: alloc.is_some_and(|c| c.downgraded_from.is_some()),
                                }
                            })
                            .collect(),
                    ),
                    notes: x.team.notes.join(" ").into(),
                })
                .collect()
        })
        .unwrap_or_default();
    sync_model(&vm.get_teams(), teams, |m| vm.set_teams(m));

    let (targets, excluded) = farm(g, a, d, plan);
    vm.set_farm_intro(farm_intro(plan.is_some_and(|p| p.feasible), excluded).into());
    let max = targets.first().map_or(1.0, |t| t.demand).max(f64::EPSILON);
    sync_model(
        &vm.get_farm(),
        targets
            .iter()
            .map(|f| FarmStop {
                icon: format!("set:{}", f.set_id).into(),
                name: g.set_name(&f.set_id).into(),
                kind: match f.kind {
                    FarmKind::Cavern => "Caverne",
                    FarmKind::Planar => "Planaire",
                }
                .into(),
                demand: format!("{} pièce{} à trouver", js_to_fixed(f.demand, 1), if f.demand >= 2.0 { "s" } else { "" }).into(),
                ratio: (f.demand / max).clamp(0.0, 1.0) as f32,
                needs: format!(
                    "Pour : {}",
                    f.needs.iter().map(|n| format!("{} ({})", g.profile_display_name(&n.profile_id), slot_list(&n.slots))).collect::<Vec<_>>().join(SEP)
                )
                .into(),
            })
            .collect(),
        |m| vm.set_farm(m),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_team_drops_parenthesis() {
        assert_eq!(short_team("Acheron (Nihilité)"), "Acheron");
        assert_eq!(short_team("Feu"), "Feu");
    }

    #[test]
    fn coverage_line_agrees_in_number() {
        assert_eq!(coverage_line(0, 12), "0 perso sur 12 avec des données");
        assert_eq!(coverage_line(1, 12), "1 perso sur 12 avec des données");
        assert_eq!(coverage_line(2, 12), "2 persos sur 12 avec des données");
    }

    #[test]
    fn farm_intro_plural() {
        assert!(farm_intro(true, 0).ends_with("de ces 3 équipes."));
        assert!(farm_intro(false, 1).ends_with("1 perso sans données n'est pas compté."));
        assert!(farm_intro(false, 2).contains("2 persos sans données ne sont pas comptés."));
    }
}

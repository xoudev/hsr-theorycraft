//! Planificateur de farm (port de `src/engine/farmPlanner.ts`) : classe les sets par demande cumulée.
//!
//! Demande d'un emplacement = déficit (1 − qualité/100 ; emplacement vide = 1), répartie entre les sets
//! acceptés pour cet emplacement (un set alternatif « ou » partage la demande).
//! Limite assumée : les sources ouvertes ne donnent pas la correspondance Caverne -> paire de sets ; le
//! classement est donc fait par set, et l'interface le dit.

use indexmap::IndexMap;
use serde::Serialize;

use crate::jsnum::round2;
use crate::stats::{RELIC_SLOTS, RelicSlot};
use crate::types::CharacterState;

use super::gap::GapReport;
use super::resolver::ResolvedBuild;
use super::scorer::MainStatStatus;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum FarmKind {
    Cavern,
    Planar,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FarmNeed {
    pub profile_id: String,
    pub slots: Vec<RelicSlot>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FarmTarget {
    pub set_id: String,
    pub kind: FarmKind,
    pub demand: f64,
    pub needs: Vec<FarmNeed>,
}

pub struct FarmEntry<'a> {
    pub build: &'a ResolvedBuild,
    pub state: Option<&'a CharacterState>,
    pub report: &'a GapReport,
}

/// Seuil sous lequel un déficit est ignoré : une pièce déjà à 85 % ou plus ne justifie pas de farm.
const MIN_DEFICIT: f64 = 0.15;

pub fn rank_farm_targets(entries: &[FarmEntry<'_>]) -> Vec<FarmTarget> {
    let mut acc: IndexMap<String, FarmTarget> = IndexMap::new();
    for e in entries {
        let active = e.state.and_then(|s| s.active_set_option.as_deref());
        let Some(option) = e.build.set_options.iter().find(|o| Some(o.id.as_str()) == active).or(e.build.set_options.first()) else {
            continue;
        };
        for slot in RELIC_SLOTS {
            let cavern = slot.is_cavern();
            let sets: Vec<String> = if cavern {
                let mut v: Vec<String> = Vec::new();
                for s in option.cavern.iter().flat_map(|c| c.any_of.iter()) {
                    if !v.contains(s) {
                        v.push(s.clone());
                    }
                }
                v
            } else {
                option.planar.clone()
            };
            if sets.is_empty() {
                continue;
            }
            let score = e.report.relic_scores.get(&slot);
            let relic = e.state.and_then(|s| s.relics.get(&slot));
            let on_set = relic.is_some_and(|r| sets.contains(&r.set_id));
            let deficit = match score {
                None => 1.0,
                Some(sc) if sc.main_stat_status == MainStatStatus::Wrong || !on_set => 1.0,
                Some(sc) => (1.0 - sc.basis_perfection / 100.0).max(0.0),
            };
            if deficit <= MIN_DEFICIT {
                continue;
            }
            let share = deficit / sets.len() as f64;
            for set_id in &sets {
                let t = acc.entry(set_id.clone()).or_insert_with(|| FarmTarget {
                    set_id: set_id.clone(),
                    kind: if cavern { FarmKind::Cavern } else { FarmKind::Planar },
                    demand: 0.0,
                    needs: Vec::new(),
                });
                t.demand += share;
                match t.needs.iter_mut().find(|n| n.profile_id == e.build.profile_id) {
                    Some(n) => n.slots.push(slot),
                    None => t.needs.push(FarmNeed { profile_id: e.build.profile_id.clone(), slots: vec![slot] }),
                }
            }
        }
    }
    let mut out: Vec<FarmTarget> = acc
        .into_values()
        .map(|mut t| {
            t.demand = round2(t.demand);
            t
        })
        .collect();
    out.sort_by(|a, b| b.demand.total_cmp(&a.demand));
    out
}

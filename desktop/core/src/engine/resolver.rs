//! Fusion des couches de données en un build résolu par profil, avec l'origine de chaque champ
//! (port de `src/engine/buildResolver.ts` et `boxBuilds.ts`).
//!
//! Priorité : personnalisé > vérifié 4.7 > import Fribbels > StarRailScore.
//! Sets : personnalisé > vérifié 4.7 > sets simulés par l'optimiseur Fribbels > aucun (« non vérifié »).

use std::collections::{BTreeMap, HashMap};

use serde::Serialize;

use crate::data::{GameData, GenFribbelsScoring, GenFribbelsSets, GenScoringEntry};
use crate::stats::{RelicSlot, RelicStatKey, SubstatKey, VARIABLE_SLOTS};
use crate::types::{
    CavernRequirement, Confidence, CustomBuildOverride, DataOrigin, LightConeRec, NegativeRule, SetOption, TeamRole, Threshold,
    TracePriority, VerifiedBuild,
};

/// Poids minimal pour qu'une stat principale StarRailScore soit jugée acceptable (poids entre 0 et 1).
pub const COMMUNITY_MAIN_STAT_MIN_WEIGHT: f64 = 0.75;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MainStatChoice {
    pub stats: Vec<RelicStatKey>,
    pub origin: DataOrigin,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SlugOrigin {
    Derived,
    Custom,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedBuild {
    pub profile_id: String,
    pub confidence: Confidence,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub role: Option<TeamRole>,
    pub weights: BTreeMap<SubstatKey, f64>,
    pub weight_origin: DataOrigin,
    pub main_stats: BTreeMap<RelicSlot, MainStatChoice>,
    pub set_options: Vec<SetOption>,
    /// `None` : aucune donnée de set pour ce perso (le contrôle de set est alors « non vérifié »).
    pub cavern_sets: Option<Vec<String>>,
    pub planar_sets: Option<Vec<String>>,
    pub set_origin: DataOrigin,
    pub thresholds: Vec<Threshold>,
    pub threshold_origin: DataOrigin,
    pub negative_rules: Vec<NegativeRule>,
    pub traces: Vec<TracePriority>,
    pub light_cones: Vec<LightConeRec>,
    pub notes: Vec<String>,
    pub prydwen_slug: String,
    pub slug_origin: SlugOrigin,
}

/// Sources du résolveur. `from_game` branche les données embarquées ; les tests peuvent en fournir d'autres.
pub struct ResolverSources<'a> {
    pub verified: &'a HashMap<String, VerifiedBuild>,
    pub community: &'a HashMap<String, GenScoringEntry>,
    pub fribbels: &'a HashMap<String, GenFribbelsScoring>,
    pub fribbels_sets: &'a HashMap<String, GenFribbelsSets>,
    /// Nom affiché d'un set, pour le libellé des options Fribbels (repli : l'ID).
    pub set_name: Box<dyn Fn(&str) -> String + 'a>,
    pub derive_slug: Box<dyn Fn(&str) -> String + 'a>,
}

impl<'a> ResolverSources<'a> {
    pub fn from_game(g: &'a GameData) -> Self {
        ResolverSources {
            verified: &g.verified,
            community: &g.community,
            fribbels: &g.fribbels_scoring,
            fribbels_sets: &g.fribbels_sets.characters,
            set_name: Box::new(move |id| g.relic_sets.get(id).map_or_else(|| id.to_owned(), |s| s.name.clone())),
            derive_slug: Box::new(move |id| g.derive_prydwen_slug(id)),
        }
    }
}

fn has_custom_content(c: &CustomBuildOverride) -> bool {
    c.weights.as_ref().is_some_and(|w| !w.is_empty())
        || c.main_stats.as_ref().is_some_and(|m| !m.is_empty())
        || c.cavern_sets.is_some()
        || c.planar_sets.is_some()
        || c.thresholds.is_some()
        || c.prydwen_slug.as_ref().is_some_and(|s| !s.is_empty())
}

fn empty_weights() -> BTreeMap<SubstatKey, f64> {
    SubstatKey::ALL.iter().map(|k| (*k, 0.0)).collect()
}

/// Stats principales StarRailScore retenues : poids ≥ 0,75, triées par poids décroissant (ordre du fichier
/// en cas d'égalité, comme le tri stable de JavaScript).
fn community_main_stats(entry: Option<&GenScoringEntry>, slot: RelicSlot) -> Vec<RelicStatKey> {
    let Some(weights) = entry.and_then(|e| e.main.get(slot.score_index())) else { return Vec::new() };
    let mut kept: Vec<(RelicStatKey, f64)> = weights.iter().filter(|(_, w)| **w >= COMMUNITY_MAIN_STAT_MIN_WEIGHT).map(|(k, w)| (*k, *w)).collect();
    kept.sort_by(|a, b| b.1.total_cmp(&a.1));
    kept.into_iter().map(|(k, _)| k).collect()
}

fn push_unique(out: &mut Vec<String>, s: &str) {
    if !out.iter().any(|x| x == s) {
        out.push(s.to_owned());
    }
}

/// Union des sets d'une liste d'options, dans l'ordre de première apparition.
pub fn union_sets(options: &[SetOption], cavern: bool) -> Vec<String> {
    let mut out = Vec::new();
    for o in options {
        if cavern {
            o.cavern.iter().flat_map(|c| c.any_of.iter()).for_each(|s| push_unique(&mut out, s));
        } else {
            o.planar.iter().for_each(|s| push_unique(&mut out, s));
        }
    }
    out
}

/// Une option par paire de sets de caverne simulée par Fribbels (dans son ordre), avec tous ses sets
/// planaires. [a, a] = 4 pièces ; [a, b] = 2 + 2.
pub fn fribbels_set_options(entry: Option<&GenFribbelsSets>, set_name: &dyn Fn(&str) -> String) -> Vec<SetOption> {
    let Some(entry) = entry else { return Vec::new() };
    let planar_label = entry.planar.iter().map(|s| set_name(s)).collect::<Vec<_>>().join(" ou ");
    entry
        .cavern
        .iter()
        .map(|(a, b)| {
            let same = a == b;
            SetOption {
                id: format!("fribbels-{a}-{b}"),
                label: if same {
                    format!("4p {} + 2p {planar_label}", set_name(a))
                } else {
                    format!("2p {} + 2p {} + 2p {planar_label}", set_name(a), set_name(b))
                },
                cavern: if same {
                    vec![CavernRequirement { count: 4, any_of: vec![a.clone()] }]
                } else {
                    vec![CavernRequirement { count: 2, any_of: vec![a.clone()] }, CavernRequirement { count: 2, any_of: vec![b.clone()] }]
                },
                planar: entry.planar.clone(),
                note: None,
                negative_rules: None,
            }
        })
        .collect()
}

pub fn resolve_build(profile_id: &str, custom: Option<&CustomBuildOverride>, src: &ResolverSources<'_>) -> ResolvedBuild {
    let verified = src.verified.get(profile_id);
    let community = src.community.get(profile_id);
    let fribbels = src.fribbels.get(profile_id);
    let is_custom = custom.is_some_and(has_custom_content);

    // ---- poids des sous-stats
    let mut weights = empty_weights();
    let mut weight_origin = DataOrigin::None;
    if let Some(c) = community {
        weights.extend(c.weight.iter().map(|(k, v)| (*k, *v)));
        weight_origin = DataOrigin::StarRailScore;
    }
    if let Some(f) = fribbels {
        weights.extend(f.weights.iter().map(|(k, v)| (*k, *v)));
        weight_origin = DataOrigin::FribbelsImport;
    }
    if let Some(w) = verified.and_then(|v| v.substat_weights.as_ref()) {
        weights.extend(w.iter().map(|(k, v)| (*k, *v)));
        weight_origin = DataOrigin::Verified;
    }
    if let Some(w) = custom.and_then(|c| c.weights.as_ref()).filter(|w| !w.is_empty()) {
        weights.extend(w.iter().map(|(k, v)| (*k, *v)));
        weight_origin = DataOrigin::Custom;
    }

    // ---- stats principales par emplacement variable
    let mut main_stats = BTreeMap::new();
    for slot in VARIABLE_SLOTS {
        let non_empty = |v: Option<&Vec<RelicStatKey>>| v.filter(|v| !v.is_empty()).cloned();
        let choice = if let Some(s) = non_empty(custom.and_then(|c| c.main_stats.as_ref()).and_then(|m| m.get(&slot))) {
            MainStatChoice { stats: s, origin: DataOrigin::Custom }
        } else if let Some(s) = non_empty(verified.and_then(|v| v.main_stats.get(&slot))) {
            MainStatChoice { stats: s, origin: DataOrigin::Verified }
        } else if let Some(s) = non_empty(fribbels.and_then(|f| f.main_stats.get(&slot))) {
            MainStatChoice { stats: s, origin: DataOrigin::FribbelsImport }
        } else {
            let c = community_main_stats(community, slot);
            let origin = if c.is_empty() { DataOrigin::None } else { DataOrigin::StarRailScore };
            MainStatChoice { stats: c, origin }
        };
        main_stats.insert(slot, choice);
    }

    // ---- sets
    let verified_sets = verified.map(|v| v.set_options.clone()).unwrap_or_default();
    let fribbels_entry = src.fribbels_sets.get(profile_id);
    let sets_from_fribbels = verified_sets.is_empty() && fribbels_entry.is_some();
    let set_options = if sets_from_fribbels { fribbels_set_options(fribbels_entry, &*src.set_name) } else { verified_sets };
    let has_sets = !set_options.is_empty();
    let mut cavern_sets = has_sets.then(|| union_sets(&set_options, true));
    let mut planar_sets = has_sets.then(|| union_sets(&set_options, false));
    let mut set_origin = match (has_sets, sets_from_fribbels) {
        (false, _) => DataOrigin::None,
        (true, true) => DataOrigin::FribbelsSets,
        (true, false) => DataOrigin::Verified,
    };
    if let Some(s) = custom.and_then(|c| c.cavern_sets.as_ref()) {
        cavern_sets = Some(s.clone());
        set_origin = DataOrigin::Custom;
    }
    if let Some(s) = custom.and_then(|c| c.planar_sets.as_ref()) {
        planar_sets = Some(s.clone());
        set_origin = DataOrigin::Custom;
    }

    // ---- paliers
    let mut thresholds = verified.map(|v| v.thresholds.clone()).unwrap_or_default();
    let mut threshold_origin = if verified.is_some_and(|v| !v.thresholds.is_empty()) { DataOrigin::Verified } else { DataOrigin::None };
    if let Some(t) = custom.and_then(|c| c.thresholds.as_ref()) {
        thresholds = t.clone();
        threshold_origin = DataOrigin::Custom;
    }

    let custom_slug = custom.and_then(|c| c.prydwen_slug.clone());
    let slug_origin = if custom_slug.as_ref().is_some_and(|s| !s.is_empty()) { SlugOrigin::Custom } else { SlugOrigin::Derived };

    ResolvedBuild {
        profile_id: profile_id.to_owned(),
        confidence: if is_custom {
            Confidence::Custom
        } else if verified.is_some() {
            Confidence::Verified
        } else {
            Confidence::Community
        },
        role: verified.map(|v| v.role),
        weights,
        weight_origin,
        main_stats,
        set_options,
        cavern_sets,
        planar_sets,
        set_origin,
        thresholds,
        threshold_origin,
        negative_rules: verified.map(|v| v.negative_rules.clone()).unwrap_or_default(),
        traces: verified.map(|v| v.traces.clone()).unwrap_or_default(),
        light_cones: verified.map(|v| v.light_cones.clone()).unwrap_or_default(),
        notes: verified.map(|v| v.notes.clone()).unwrap_or_default(),
        prydwen_slug: custom_slug.unwrap_or_else(|| (src.derive_slug)(profile_id)),
        slug_origin,
    }
}

/// Builds de toute la box, dans l'ordre de la box.
pub fn resolve_all(g: &GameData, custom: &BTreeMap<String, CustomBuildOverride>) -> Vec<ResolvedBuild> {
    let src = ResolverSources::from_game(g);
    g.box_profiles.iter().map(|p| resolve_build(&p.id, custom.get(&p.id), &src)).collect()
}

/// Cohérence paliers vérifiés / poids : un palier sur une stat au poids faible est signalé.
pub fn weight_coherence_warnings(build: &ResolvedBuild) -> Vec<String> {
    let mut out = Vec::new();
    for t in &build.thresholds {
        let Some(min) = t.min else { continue };
        let Some(sub) = t.stat.substat() else { continue };
        let w = build.weights.get(&sub).copied().unwrap_or(0.0);
        if w < 0.5 && !build.negative_rules.iter().any(|r| r.stat == sub) {
            out.push(format!(
                "Palier {} ≥ {} mais poids de sous-stat {} = {} (source : {}). Vérifie les poids.",
                t.stat.key(),
                crate::jsnum::js_num(min),
                sub.key(),
                crate::jsnum::js_num(w),
                build.weight_origin.key()
            ));
        }
    }
    out
}

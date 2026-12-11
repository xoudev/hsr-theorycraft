//! Vérification sur toute la box (port de `src/engine/crossBox.ts`) : avant tout verdict « à recycler »,
//! la pièce est évaluée pour chaque profil (set, stat principale, rolls pondérés).

use std::cmp::Ordering;
use std::collections::HashMap;

use serde::Serialize;

use crate::data::RollTable;
use crate::types::Relic;

use super::resolver::ResolvedBuild;
use super::scorer::{DEFAULT_VERDICT_THRESHOLDS, MainStatStatus, RelicScore, SetStatus, Verdict, VerdictThresholds, score_relic, target_from_build};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CrossBoxCandidate {
    pub profile_id: String,
    pub score: RelicScore,
    /// Vrai si le set n'a pas pu être vérifié (aucune donnée de set pour ce perso).
    pub set_unverified: bool,
}

#[derive(Debug, Clone)]
pub struct CrossBoxOptions {
    pub exclude_profile_id: Option<String>,
    pub thresholds: VerdictThresholds,
    /// Inclure les persos sans données de set (prudence : vrai par défaut, pour ne pas recycler à tort).
    pub include_unknown_sets: bool,
    pub active_options: HashMap<String, String>,
}

impl Default for CrossBoxOptions {
    fn default() -> Self {
        CrossBoxOptions { exclude_profile_id: None, thresholds: DEFAULT_VERDICT_THRESHOLDS, include_unknown_sets: true, active_options: HashMap::new() }
    }
}

pub fn cross_box_scan(relic: &Relic, builds: &[ResolvedBuild], table: &RollTable, opts: &CrossBoxOptions) -> Vec<CrossBoxCandidate> {
    let mut out = Vec::new();
    for b in builds {
        if opts.exclude_profile_id.as_deref() == Some(b.profile_id.as_str()) {
            continue;
        }
        let target = target_from_build(b, &relic.set_id, opts.active_options.get(&b.profile_id).map(String::as_str));
        let score = score_relic(relic, &target, table, &opts.thresholds);
        if score.main_stat_status == MainStatStatus::Wrong || score.set_status == SetStatus::OffSet {
            continue;
        }
        if score.set_status == SetStatus::Unknown && !opts.include_unknown_sets {
            continue;
        }
        if score.basis_perfection < opts.thresholds.solid {
            continue;
        }
        let set_unverified = score.set_status == SetStatus::Unknown;
        out.push(CrossBoxCandidate { profile_id: b.profile_id.clone(), score, set_unverified });
    }
    // Set vérifié d'abord, puis meilleure qualité.
    out.sort_by(|a, b| {
        a.set_unverified
            .cmp(&b.set_unverified)
            .then_with(|| b.score.basis_perfection.partial_cmp(&a.score.basis_perfection).unwrap_or(Ordering::Equal))
    });
    out
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DropDecision {
    KeepForTarget,
    KeepForOthers,
    Recycle,
}

impl DropDecision {
    pub fn label_fr(self) -> &'static str {
        match self {
            DropDecision::KeepForTarget => "À garder pour ce perso",
            DropDecision::KeepForOthers => "À garder pour un autre perso",
            DropDecision::Recycle => "À recycler",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TargetScore {
    pub profile_id: String,
    pub score: RelicScore,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DropDiagnosis {
    pub target: Option<TargetScore>,
    pub keep_for: Vec<CrossBoxCandidate>,
    pub decision: DropDecision,
}

/// Verdict final du testeur.
///  - cible fournie et pièce correcte pour elle : à garder pour la cible (les autres candidats restent listés) ;
///  - sinon, si un profil de la box dépasse le seuil « Bonne » : à garder pour lui (le recyclage est bloqué) ;
///  - sinon : à recycler.
pub fn diagnose_drop(relic: &Relic, target_build: Option<&ResolvedBuild>, all: &[ResolvedBuild], table: &RollTable, opts: &CrossBoxOptions) -> DropDiagnosis {
    let target = target_build.map(|tb| {
        let t = target_from_build(tb, &relic.set_id, opts.active_options.get(&tb.profile_id).map(String::as_str));
        TargetScore { profile_id: tb.profile_id.clone(), score: score_relic(relic, &t, table, &opts.thresholds) }
    });
    let scan_opts = CrossBoxOptions { exclude_profile_id: target_build.map(|t| t.profile_id.clone()), ..opts.clone() };
    let keep_for = cross_box_scan(relic, all, table, &scan_opts);
    let decision = if target.as_ref().is_some_and(|t| t.score.verdict != Verdict::Garbage) {
        DropDecision::KeepForTarget
    } else if !keep_for.is_empty() {
        DropDecision::KeepForOthers
    } else {
        DropDecision::Recycle
    };
    DropDiagnosis { target, keep_for, decision }
}

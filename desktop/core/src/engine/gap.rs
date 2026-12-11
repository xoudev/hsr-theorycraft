//! Analyse des écarts d'un personnage (port de `src/engine/gapAnalysis.ts`) : paliers avec écarts exacts,
//! traces, pièces faibles, sets incomplets, puis liste « À faire » triée
//! (alertes bloquantes > traces prioritaires > pièces faibles > paliers > farm).

use std::collections::BTreeMap;

use serde::Serialize;

use crate::data::RollTable;
use crate::jsnum::{js_num, js_to_fixed, round1};
use crate::stats::{RELIC_SLOTS, RelicSlot};
use crate::types::{CharacterState, Relic, SetOption, Threshold, ThresholdContext, TracePriority};

use super::resolver::ResolvedBuild;
use super::scorer::{MainStatStatus, RelicScore, SetStatus, Verdict, VerdictThresholds, score_relic, target_from_build};

// ------------------------------------------------------------------------------------------------ paliers

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum ThresholdStatus {
    #[serde(rename = "ok")]
    Ok,
    #[serde(rename = "fail")]
    Fail,
    #[serde(rename = "unknown")]
    Unknown,
    #[serde(rename = "in-combat")]
    InCombat,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ThresholdCheck {
    pub threshold: Threshold,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub current: Option<f64>,
    pub status: ThresholdStatus,
    /// Écart signé vers la contrainte : négatif = manque (min), positif = excès (max).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delta: Option<f64>,
    /// Progression de 0 à 1 pour la barre.
    pub progress: f64,
}

fn clamp01(n: f64) -> f64 {
    n.clamp(0.0, 1.0)
}

/// `Math.min` de JavaScript : NaN l'emporte (f64::min l'ignorerait).
fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() { f64::NAN } else { a.min(b) }
}

pub fn check_threshold(t: &Threshold, current: Option<f64>) -> ThresholdCheck {
    let mk = |status, delta, progress| ThresholdCheck { threshold: t.clone(), current, status, delta, progress };
    if t.context == ThresholdContext::Ic {
        return mk(ThresholdStatus::InCombat, None, 0.0);
    }
    let Some(cur) = current else { return mk(ThresholdStatus::Unknown, None, 0.0) };
    let mut ok = true;
    let mut delta = None;
    let mut progress = 1.0;
    if let Some(min) = t.min
        && cur < min
    {
        ok = false;
        delta = Some(round1(cur - min));
        progress = if min > 0.0 { clamp01(cur / min) } else { 0.0 };
    }
    if let Some(max) = t.max {
        let over = if t.strict_max { cur >= max } else { cur > max };
        if over {
            ok = false;
            delta = Some(round1(cur - max));
            progress = if cur > 0.0 { clamp01(max / cur) } else { 0.0 };
        }
    }
    if ok {
        delta = Some(match (t.min, t.max) {
            (Some(min), _) => round1(cur - min),
            (None, Some(max)) => round1(cur - max),
            (None, None) => 0.0,
        });
    }
    mk(if ok { ThresholdStatus::Ok } else { ThresholdStatus::Fail }, delta, progress)
}

/// Libellé compact : « VIT 148/160 (-12) », « VIT 96.2/<95 (+1.2) ».
pub fn format_threshold(c: &ThresholdCheck) -> String {
    let t = &c.threshold;
    let label = t.stat.label_fr();
    let unit = if t.stat.is_percent() { "%" } else { "" };
    let target = match (t.min, t.max) {
        (Some(min), Some(max)) => format!("{}–{}{unit}", js_num(min), js_num(max)),
        (None, Some(max)) => format!("{}{}{unit}", if t.strict_max { "<" } else { "≤" }, js_num(max)),
        (min, None) => format!("{}{unit}", min.map_or_else(|| "?".to_owned(), js_num)),
    };
    if c.status == ThresholdStatus::InCombat {
        return format!("{label} {target} (en combat)");
    }
    let Some(cur) = c.current else { return format!("{label} ?/{target}") };
    let d = match c.delta {
        Some(d) if d != 0.0 => format!(" ({}{})", if d > 0.0 { "+" } else { "" }, js_num(d)),
        _ => String::new(),
    };
    format!("{label} {}/{target}{d}", js_num(round1(cur)))
}

// ------------------------------------------------------------------------------------------------ sets

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MissingSet {
    pub count: u32,
    pub set_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SetRequirementCheck {
    pub option: SetOption,
    pub satisfied: bool,
    pub missing: Vec<MissingSet>,
}

pub fn check_set_option(option: &SetOption, relics: &BTreeMap<RelicSlot, Relic>) -> SetRequirementCheck {
    let mut pool: BTreeMap<&str, u32> = BTreeMap::new();
    for slot in [RelicSlot::Head, RelicSlot::Hand, RelicSlot::Body, RelicSlot::Foot] {
        if let Some(r) = relics.get(&slot) {
            *pool.entry(r.set_id.as_str()).or_insert(0) += 1;
        }
    }
    let mut missing = Vec::new();
    // Allocation gloutonne : chaque exigence consomme des pièces d'un set accepté (premier set le mieux
    // fourni, dans l'ordre de l'option).
    for req in &option.cavern {
        let mut best: Option<(&str, u32)> = None;
        for s in &req.any_of {
            let n = pool.get(s.as_str()).copied().unwrap_or(0);
            if best.is_none_or(|(_, b)| n > b) {
                best = Some((s.as_str(), n));
            }
        }
        match best {
            Some((s, n)) if n >= req.count => {
                pool.insert(s, n - req.count);
            }
            _ => missing.push(MissingSet { count: req.count, set_ids: req.any_of.clone() }),
        }
    }
    let sphere = relics.get(&RelicSlot::Neck).map(|r| r.set_id.as_str());
    let rope = relics.get(&RelicSlot::Object).map(|r| r.set_id.as_str());
    let planar_ok = option.planar.iter().any(|s| sphere == Some(s.as_str()) && rope == Some(s.as_str()));
    if !option.planar.is_empty() && !planar_ok {
        missing.push(MissingSet { count: 2, set_ids: option.planar.clone() });
    }
    SetRequirementCheck { option: option.clone(), satisfied: missing.is_empty(), missing }
}

// ------------------------------------------------------------------------------------------------ à faire

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum TodoKind {
    #[serde(rename = "alert")]
    Alert,
    #[serde(rename = "trace")]
    Trace,
    #[serde(rename = "weak-relic")]
    WeakRelic,
    #[serde(rename = "threshold")]
    Threshold,
    #[serde(rename = "light-cone")]
    LightCone,
    #[serde(rename = "farm")]
    Farm,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoItem {
    pub priority: u8,
    pub kind: TodoKind,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub slot: Option<RelicSlot>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub set_ids: Option<Vec<String>>,
}

impl TodoItem {
    fn new(priority: u8, kind: TodoKind, message: String) -> Self {
        TodoItem { priority, kind, message, slot: None, set_ids: None }
    }
    fn at(mut self, slot: RelicSlot) -> Self {
        self.slot = Some(slot);
        self
    }
    fn sets(mut self, ids: Vec<String>) -> Self {
        self.set_ids = Some(ids);
        self
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CharacterStatus {
    NoData,
    Alert,
    InProgress,
    Validated,
}

impl CharacterStatus {
    pub fn label_fr(self) -> &'static str {
        match self {
            CharacterStatus::NoData => "Pas de données",
            CharacterStatus::Alert => "Alerte",
            CharacterStatus::InProgress => "En cours",
            CharacterStatus::Validated => "Validé",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Completion {
    pub overall: Option<f64>,
    pub thresholds: Option<f64>,
    pub relics: Option<f64>,
    pub traces: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GapReport {
    pub thresholds: Vec<ThresholdCheck>,
    pub relic_scores: BTreeMap<RelicSlot, RelicScore>,
    pub set_check: Option<SetRequirementCheck>,
    pub todo: Vec<TodoItem>,
    pub completion: Completion,
    pub status: CharacterStatus,
    pub alerts: Vec<String>,
}

fn trace_gap(t: &TracePriority, current: Option<u32>) -> Option<u32> {
    if t.keep_low {
        return None;
    }
    let (target, cur) = (t.target?, current?);
    Some(target.saturating_sub(cur))
}

fn mean(xs: &[f64]) -> Option<f64> {
    if xs.is_empty() { None } else { Some(xs.iter().fold(0.0, |a, b| a + b) / xs.len() as f64) }
}

fn push_unique(out: &mut Vec<String>, s: &str) {
    if !out.iter().any(|x| x == s) {
        out.push(s.to_owned());
    }
}

pub fn analyze_character(
    build: &ResolvedBuild,
    state: Option<&CharacterState>,
    table: &RollTable,
    set_name: &dyn Fn(&str) -> String,
    verdict_thresholds: &VerdictThresholds,
) -> GapReport {
    let thresholds: Vec<ThresholdCheck> = build.thresholds.iter().map(|t| check_threshold(t, state.and_then(|s| s.stats.get(&t.stat).copied()))).collect();
    let mut relic_scores = BTreeMap::new();
    let mut todo = Vec::new();
    let mut alerts = Vec::new();

    let Some(state) = state else {
        return GapReport {
            thresholds,
            relic_scores,
            set_check: None,
            todo: vec![TodoItem::new(1, TodoKind::Alert, "Pas encore de données : importe ta vitrine ou saisis ses reliques.".to_owned())],
            completion: Completion { overall: None, thresholds: None, relics: None, traces: None },
            status: CharacterStatus::NoData,
            alerts,
        };
    };

    // ---- reliques
    for slot in RELIC_SLOTS {
        let Some(relic) = state.relics.get(&slot) else { continue };
        let target = target_from_build(build, &relic.set_id, state.active_set_option.as_deref());
        let score = score_relic(relic, &target, table, verdict_thresholds);
        for rule in &score.negative_hits {
            let msg = format!("{} : {}", slot.label_fr(), rule.message);
            alerts.push(msg.clone());
            todo.push(TodoItem::new(1, TodoKind::Alert, msg).at(slot));
        }
        if score.main_stat_status == MainStatStatus::Wrong {
            let msg = format!("{} : stat principale à changer ({}).", slot.label_fr(), relic.main.short_fr());
            alerts.push(msg.clone());
            todo.push(TodoItem::new(1, TodoKind::Alert, msg).at(slot));
        }
        relic_scores.insert(slot, score);
    }

    // ---- paliers bloquants
    for c in &thresholds {
        if c.status == ThresholdStatus::Fail && c.threshold.blocking {
            let note = c.threshold.note.as_deref().filter(|n| !n.is_empty()).map(|n| format!(" ({n})")).unwrap_or_default();
            let msg = format!("Stat indispensable non atteinte : {}{note}", format_threshold(c));
            alerts.push(msg.clone());
            todo.push(TodoItem::new(1, TodoKind::Alert, msg));
        }
    }

    // ---- traces prioritaires
    let top_rank = build.traces.iter().filter(|t| !t.keep_low).map(|t| t.rank).min();
    for t in &build.traces {
        let cur = state.traces.get(&t.trace).copied();
        if let (Some(gap), Some(cur), Some(target)) = (trace_gap(t, cur), cur, t.target)
            && gap > 0
        {
            let range = t.target_max.filter(|m| *m != 0).map(|m| format!("–{m}")).unwrap_or_default();
            todo.push(TodoItem::new(
                if Some(t.rank) == top_rank { 2 } else { 4 },
                TodoKind::Trace,
                format!("{} : niv. {cur} → {target}{range} (priorité {})", t.trace.label_fr(), t.rank),
            ));
        }
    }

    // ---- pièces faibles ou manquantes
    let mut weak_sets: Vec<String> = Vec::new();
    let active_option = build.set_options.iter().find(|o| state.active_set_option.as_deref() == Some(o.id.as_str())).or(build.set_options.first());
    for slot in RELIC_SLOTS {
        let needed: Vec<String> = match active_option {
            Some(o) if slot.is_cavern() => o.cavern.iter().flat_map(|c| c.any_of.iter().cloned()).collect(),
            Some(o) => o.planar.clone(),
            None => Vec::new(),
        };
        let Some(score) = relic_scores.get(&slot) else {
            todo.push(TodoItem::new(3, TodoKind::WeakRelic, format!("{} : aucune pièce saisie.", slot.label_fr())).at(slot).sets(needed.clone()));
            needed.iter().for_each(|s| push_unique(&mut weak_sets, s));
            continue;
        };
        if matches!(score.verdict, Verdict::Garbage | Verdict::Transition) {
            let what = if score.verdict == Verdict::Garbage { "pièce à remplacer" } else { "pièce provisoire" };
            todo.push(
                TodoItem::new(3, TodoKind::WeakRelic, format!("{} : {what} (qualité {} %).", slot.label_fr(), js_to_fixed(score.basis_perfection, 0)))
                    .at(slot)
                    .sets(needed.clone()),
            );
            needed.iter().for_each(|s| push_unique(&mut weak_sets, s));
        }
    }

    // ---- paliers non bloquants
    for c in &thresholds {
        if c.status == ThresholdStatus::Fail && !c.threshold.blocking {
            todo.push(TodoItem::new(4, TodoKind::Threshold, format!("Stat à améliorer : {}", format_threshold(c))));
        }
    }

    // ---- cône
    if !build.light_cones.is_empty()
        && let Some(lc) = &state.light_cone
        && !build.light_cones.iter().any(|l| l.id == lc.id)
    {
        todo.push(TodoItem::new(4, TodoKind::LightCone, "Le cône équipé ne fait pas partie des cônes conseillés.".to_owned()));
    }

    // ---- sets
    let set_check = active_option.map(|o| check_set_option(o, &state.relics));
    if let Some(sc) = set_check.as_ref().filter(|sc| !sc.satisfied) {
        for m in &sc.missing {
            let names = m.set_ids.iter().map(|s| set_name(s)).collect::<Vec<_>>().join(" / ");
            let plural = if m.count > 1 { "s" } else { "" };
            todo.push(TodoItem::new(3, TodoKind::WeakRelic, format!("Set incomplet : il manque {} pièce{plural} {names}", m.count)).sets(m.set_ids.clone()));
        }
    }

    // ---- farm
    if !weak_sets.is_empty() {
        let names = weak_sets.iter().map(|s| set_name(s)).collect::<Vec<_>>().join(", ");
        todo.push(TodoItem::new(5, TodoKind::Farm, format!("À farmer : {names}")).sets(weak_sets));
    }

    // ---- complétion
    let oc_checks: Vec<&ThresholdCheck> = thresholds.iter().filter(|c| matches!(c.status, ThresholdStatus::Ok | ThresholdStatus::Fail)).collect();
    let thr_part = mean(&oc_checks.iter().map(|c| c.progress).collect::<Vec<_>>());
    // Pièce absente, mauvaise stat principale ou hors set = 0 ; sinon qualité (ou projection) bornée à 100 %.
    let slot_value = |slot: RelicSlot| match relic_scores.get(&slot) {
        Some(sc) if sc.main_stat_status != MainStatStatus::Wrong && sc.set_status != SetStatus::OffSet => js_min(1.0, sc.basis_perfection / 100.0),
        _ => 0.0,
    };
    let relic_part = if state.relics.is_empty() { None } else { mean(&RELIC_SLOTS.map(slot_value)) };
    let trace_vals: Vec<f64> = build
        .traces
        .iter()
        .filter(|t| !t.keep_low && t.target.is_some())
        .filter_map(|t| Some(js_min(1.0, f64::from(*state.traces.get(&t.trace)?) / f64::from(t.target?))))
        .collect();
    let trace_part = mean(&trace_vals);
    let parts: Vec<f64> = [thr_part, relic_part, trace_part].into_iter().flatten().collect();
    let overall = mean(&parts);

    let has_garbage = relic_scores.values().any(|s| s.verdict == Verdict::Garbage);
    let status = if !alerts.is_empty() {
        CharacterStatus::Alert
    } else if oc_checks.iter().all(|c| c.status == ThresholdStatus::Ok) && !has_garbage && state.relics.len() == 6 {
        CharacterStatus::Validated
    } else {
        CharacterStatus::InProgress
    };

    todo.sort_by_key(|t| t.priority);
    GapReport {
        thresholds,
        relic_scores,
        set_check,
        todo,
        completion: Completion { overall, thresholds: thr_part, relics: relic_part, traces: trace_part },
        status,
        alerts,
    }
}

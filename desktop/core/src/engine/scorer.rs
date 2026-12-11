//! Notation des reliques, méthode des « rolls pondérés » de l'optimiseur Fribbels
//! (port fidèle de `src/engine/relicScorer.ts`, vérifié par les fixtures de parité).
//!
//!  - Roll-équivalent d'une ligne = valeur / valeur d'un roll HAUT de cette stat (table du jeu).
//!  - Poids effectif = poids du build ; stat plate = 40 % du poids de son équivalent % ; stat interdite = 0.
//!  - Rolls pondérés = Σ poids × roll-équivalent − malus des règles négatives.
//!  - Maximum théorique = 6·w1 + w2 + w3 + w4 (meilleurs poids du pool privé de la stat principale).
//!  - Projection d'une pièce non montée : espérance (roll MOYEN réparti sur les lignes) et meilleur cas.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::Serialize;

use crate::data::RollTable;
use crate::jsnum::round2;
use crate::stats::{FLAT_STAT_WEIGHT_RATIO, MAX_SUBSTATS, RELIC_MAX_LEVEL, RELIC_MAX_UPGRADES, RELIC_UPGRADE_STEP, RelicSlot, RelicStatKey, SubstatKey};
use crate::types::{NegativeRule, Relic, SetOption};

use super::resolver::ResolvedBuild;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Verdict {
    Garbage,
    Transition,
    Solid,
    GodRoll,
}

impl Verdict {
    /// Libellé en clair de la qualité d'une pièce.
    pub fn label_fr(self) -> &'static str {
        match self {
            Verdict::Garbage => "À recycler",
            Verdict::Transition => "Provisoire",
            Verdict::Solid => "Bonne",
            Verdict::GodRoll => "Excellente",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerdictThresholds {
    pub transition: f64,
    pub solid: f64,
    pub god_roll: f64,
}

/// 65 % vient de la spécification ; 40 % et 85 % sont des valeurs par défaut réglables.
pub const DEFAULT_VERDICT_THRESHOLDS: VerdictThresholds = VerdictThresholds { transition: 40.0, solid: 65.0, god_roll: 85.0 };

#[derive(Debug, Clone)]
pub struct ScoringTarget {
    pub weights: BTreeMap<SubstatKey, f64>,
    /// Stats principales acceptées par emplacement variable. Liste vide = inconnue, donc non bloquant.
    pub allowed_main: BTreeMap<RelicSlot, Vec<RelicStatKey>>,
    pub cavern_sets: Option<Vec<String>>,
    pub planar_sets: Option<Vec<String>>,
    pub negative_rules: Vec<NegativeRule>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LineScore {
    pub stat: SubstatKey,
    pub value: f64,
    pub roll_equivalent: f64,
    pub weight: f64,
    pub weighted: f64,
    pub forbidden: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum MainStatStatus {
    Ok,
    Wrong,
    Fixed,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum SetStatus {
    #[serde(rename = "ok")]
    Ok,
    #[serde(rename = "off-set")]
    OffSet,
    #[serde(rename = "unknown")]
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Projection {
    pub expected: f64,
    pub best: f64,
    pub remaining_upgrades: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Basis {
    Current,
    Projected,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelicScore {
    pub lines: Vec<LineScore>,
    pub weighted_rolls: f64,
    pub malus: f64,
    pub max_weighted_rolls: f64,
    pub perfection: f64,
    pub projection: Option<Projection>,
    /// Perfection retenue pour le verdict : actuelle à +15, espérance sinon.
    pub basis_perfection: f64,
    pub basis: Basis,
    pub main_stat_status: MainStatStatus,
    pub set_status: SetStatus,
    pub negative_hits: Vec<NegativeRule>,
    pub verdict: Verdict,
    pub reasons: Vec<String>,
}

fn w(weights: &BTreeMap<SubstatKey, f64>, k: SubstatKey) -> f64 {
    weights.get(&k).copied().unwrap_or(0.0)
}

/// Poids effectifs : règle des stats plates (40 %) et neutralisation des stats interdites.
pub fn effective_weights(weights: &BTreeMap<SubstatKey, f64>, negative_rules: &[NegativeRule]) -> BTreeMap<SubstatKey, f64> {
    let forbidden: HashSet<SubstatKey> = negative_rules.iter().map(|r| r.stat).collect();
    SubstatKey::ALL
        .iter()
        .map(|k| {
            let base = match k.flat_to_percent() {
                Some(pct) => FLAT_STAT_WEIGHT_RATIO * w(weights, pct),
                None => w(weights, *k),
            };
            (*k, if forbidden.contains(k) { 0.0 } else { base })
        })
        .collect()
}

/// Sous-stats possibles sur une pièce : tout le pool sauf la stat principale.
pub fn substat_pool(main: RelicStatKey) -> Vec<SubstatKey> {
    SubstatKey::ALL.iter().copied().filter(|k| k.stat() != main).collect()
}

pub fn max_weighted_rolls(main: RelicStatKey, eff: &BTreeMap<SubstatKey, f64>) -> f64 {
    let mut ws: Vec<f64> = substat_pool(main).into_iter().map(|k| w(eff, k)).collect();
    ws.sort_by(|a, b| b.total_cmp(a));
    let g = |i: usize| ws.get(i).copied().unwrap_or(0.0);
    f64::from(1 + RELIC_MAX_UPGRADES) * g(0) + g(1) + g(2) + g(3)
}

/// Plus petit nombre de rolls n tel que n·bas ≤ v ≤ n·haut (tolérance d'arrondi d'affichage).
pub fn infer_roll_count(stat: SubstatKey, value: f64, table: &RollTable) -> Option<u32> {
    let r = table.get(&stat)?;
    let tol = (r.step / 2.0).max(r.high * 0.02);
    (1..=1 + RELIC_MAX_UPGRADES).find(|n| {
        let n = f64::from(*n);
        value >= n * r.low - tol && value <= n * r.high + tol
    })
}

/// Erreurs de saisie bloquantes (pièce impossible dans le jeu).
pub fn relic_input_errors(relic: &Relic, table: &RollTable, main_pool: &dyn Fn(RelicSlot) -> Vec<RelicStatKey>) -> Vec<String> {
    let mut errs = Vec::new();
    if relic.level > RELIC_MAX_LEVEL {
        errs.push("Niveau hors bornes (0–15).".to_owned());
    }
    if !main_pool(relic.slot).contains(&relic.main) {
        errs.push(format!("Main stat {} impossible sur cet emplacement.", relic.main.key()));
    }
    if relic.subs.len() > MAX_SUBSTATS {
        errs.push("4 sous-stats maximum.".to_owned());
    }
    let mut seen = HashSet::new();
    let mut total_rolls = 0u32;
    for s in &relic.subs {
        if !seen.insert(s.stat) {
            errs.push(format!("Sous-stat {} en double.", s.stat.key()));
        }
        if s.stat.stat() == relic.main {
            errs.push(format!("Sous-stat {} identique à la main stat (impossible).", s.stat.key()));
        }
        if !s.value.is_finite() || s.value <= 0.0 {
            errs.push(format!("Valeur invalide pour {}.", s.stat.key()));
        } else {
            match infer_roll_count(s.stat, s.value, table) {
                None => errs.push(format!("Valeur {} impossible pour {} (rolls 5★).", crate::jsnum::js_num(s.value), s.stat.key())),
                Some(n) => total_rolls += n,
            }
        }
    }
    let upgrades = relic.level / RELIC_UPGRADE_STEP;
    if errs.is_empty() && !relic.subs.is_empty() && total_rolls > MAX_SUBSTATS as u32 + upgrades {
        errs.push(format!("Total de rolls ({total_rolls}) incompatible avec le niveau +{}.", relic.level));
    }
    errs
}

fn line_scores(relic: &Relic, eff: &BTreeMap<SubstatKey, f64>, table: &RollTable, forbidden: &HashSet<SubstatKey>) -> Vec<LineScore> {
    relic
        .subs
        .iter()
        .map(|s| {
            let high = table.get(&s.stat).map_or(f64::NAN, |r| r.high);
            let roll_equivalent = s.value / high;
            let weight = w(eff, s.stat);
            LineScore { stat: s.stat, value: s.value, roll_equivalent, weight, weighted: weight * roll_equivalent, forbidden: forbidden.contains(&s.stat) }
        })
        .collect()
}

struct ProjectionGain {
    expected_gain: f64,
    best_gain: f64,
    remaining: u32,
}

fn projection(relic: &Relic, eff: &BTreeMap<SubstatKey, f64>, table: &RollTable, penalties: &HashMap<SubstatKey, f64>) -> ProjectionGain {
    let remaining = RELIC_MAX_UPGRADES.saturating_sub(relic.level / RELIC_UPGRADE_STEP);
    if remaining == 0 {
        return ProjectionGain { expected_gain: 0.0, best_gain: 0.0, remaining };
    }
    // Contribution nette d'un roll de valeur v sur la stat k (malus compris).
    let net = |k: SubstatKey, v: f64| {
        let high = table.get(&k).map_or(f64::NAN, |r| r.high);
        (w(eff, k) - penalties.get(&k).copied().unwrap_or(0.0)) * (v / high)
    };
    let mid_gain = |k: SubstatKey| net(k, table.get(&k).map_or(f64::NAN, |r| r.mid));
    let high_gain = |k: SubstatKey| net(k, table.get(&k).map_or(f64::NAN, |r| r.high));

    let existing: Vec<SubstatKey> = relic.subs.iter().map(|s| s.stat).collect();
    let mut expected_gain = 0.0;
    let mut best_gain = 0.0;
    let mut rolls_left = remaining;
    let mut line_means: Vec<f64> = existing.iter().map(|k| mid_gain(*k)).collect();
    let mut best_line = if existing.is_empty() { 0.0 } else { existing.iter().map(|k| high_gain(*k)).fold(f64::NEG_INFINITY, f64::max) };

    if existing.len() < MAX_SUBSTATS {
        let pool: Vec<SubstatKey> = substat_pool(relic.main).into_iter().filter(|k| !existing.contains(k)).collect();
        if !pool.is_empty() {
            let new_line_expected = pool.iter().map(|k| mid_gain(*k)).sum::<f64>() / pool.len() as f64;
            let new_line_best = pool.iter().map(|k| high_gain(*k)).fold(f64::NEG_INFINITY, f64::max);
            expected_gain += new_line_expected;
            best_gain += new_line_best;
            line_means.push(new_line_expected);
            best_line = best_line.max(new_line_best);
            rolls_left -= 1;
        }
    }
    if rolls_left > 0 && !line_means.is_empty() {
        expected_gain += (f64::from(rolls_left) * line_means.iter().sum::<f64>()) / line_means.len() as f64;
        best_gain += f64::from(rolls_left) * best_line;
    }
    ProjectionGain { expected_gain, best_gain, remaining }
}

pub fn verdict_for(perfection: f64, t: &VerdictThresholds) -> Verdict {
    if perfection >= t.god_roll {
        Verdict::GodRoll
    } else if perfection >= t.solid {
        Verdict::Solid
    } else if perfection >= t.transition {
        Verdict::Transition
    } else {
        Verdict::Garbage
    }
}

pub fn score_relic(relic: &Relic, target: &ScoringTarget, table: &RollTable, thresholds: &VerdictThresholds) -> RelicScore {
    let mut reasons = Vec::new();
    let forbidden: HashSet<SubstatKey> = target.negative_rules.iter().map(|r| r.stat).collect();
    let eff = effective_weights(&target.weights, &target.negative_rules);
    let penalties: HashMap<SubstatKey, f64> = target.negative_rules.iter().map(|r| (r.stat, r.penalty_per_roll)).collect();

    // ---- stat principale
    let mut main_stat_status = MainStatStatus::Fixed;
    if relic.slot.has_variable_main() {
        let allowed = target.allowed_main.get(&relic.slot).map(Vec::as_slice).unwrap_or(&[]);
        if allowed.is_empty() {
            main_stat_status = MainStatStatus::Unknown;
        } else if allowed.contains(&relic.main) {
            main_stat_status = MainStatStatus::Ok;
        } else {
            main_stat_status = MainStatStatus::Wrong;
            let wanted: Vec<&str> = allowed.iter().map(|s| s.short_fr()).collect();
            reasons.push(format!("Stat principale {} : ce perso a besoin de {}.", relic.main.short_fr(), wanted.join(" ou ")));
        }
    }

    // ---- set
    let accepted = if relic.slot.is_cavern() { &target.cavern_sets } else { &target.planar_sets };
    let mut set_status = SetStatus::Unknown;
    if let Some(accepted) = accepted {
        set_status = if accepted.contains(&relic.set_id) { SetStatus::Ok } else { SetStatus::OffSet };
        if set_status == SetStatus::OffSet {
            reasons.push("Ce set ne fait pas partie des sets conseillés pour ce perso.".to_owned());
        }
    }

    // ---- rolls pondérés
    let lines = line_scores(relic, &eff, table, &forbidden);
    let mut negative_hits = Vec::new();
    let mut malus = 0.0;
    for l in &lines {
        if let Some(rule) = target.negative_rules.iter().find(|r| r.stat == l.stat) {
            negative_hits.push(rule.clone());
            malus += rule.penalty_per_roll * l.roll_equivalent;
            reasons.push(rule.message.clone());
        }
    }
    let raw: f64 = lines.iter().fold(0.0, |a, l| a + l.weighted);
    let weighted_rolls = (raw - malus).max(0.0);
    let max = max_weighted_rolls(relic.main, &eff);
    let perfection = if max > 0.0 { (weighted_rolls / max) * 100.0 } else { 0.0 };

    // ---- projection
    let mut proj = None;
    if relic.level < RELIC_MAX_LEVEL {
        let p = projection(relic, &eff, table, &penalties);
        if p.remaining > 0 && max > 0.0 {
            proj = Some(Projection {
                expected: round2(((raw - malus + p.expected_gain).max(0.0) / max) * 100.0),
                best: round2(((raw - malus + p.best_gain).max(0.0) / max) * 100.0),
                remaining_upgrades: p.remaining,
            });
        }
    }
    let basis = if proj.is_some() { Basis::Projected } else { Basis::Current };
    let basis_perfection = proj.map_or_else(|| round2(perfection), |p| p.expected);

    let mut verdict = verdict_for(basis_perfection, thresholds);
    if main_stat_status == MainStatStatus::Wrong || set_status == SetStatus::OffSet {
        verdict = Verdict::Garbage;
    }

    RelicScore {
        lines,
        weighted_rolls: round2(weighted_rolls),
        malus: round2(malus),
        max_weighted_rolls: round2(max),
        perfection: round2(perfection),
        projection: proj,
        basis_perfection,
        basis,
        main_stat_status,
        set_status,
        negative_hits,
        verdict,
        reasons,
    }
}

/// Option de sets retenue pour une pièce : l'active si elle contient le set, sinon la première qui le
/// contient, sinon l'active (ou la première).
pub fn pick_set_option<'a>(options: &'a [SetOption], set_id: &str, active: Option<&str>) -> Option<&'a SetOption> {
    let active_opt = active.and_then(|a| options.iter().find(|o| o.id == a));
    if let Some(a) = active_opt
        && a.contains(set_id)
    {
        return Some(a);
    }
    options.iter().find(|o| o.contains(set_id)).or(active_opt).or(options.first())
}

pub fn target_from_build(build: &ResolvedBuild, set_id: &str, active: Option<&str>) -> ScoringTarget {
    let option = pick_set_option(&build.set_options, set_id, active);
    let allowed_main = build.main_stats.iter().map(|(slot, v)| (*slot, v.stats.clone())).collect();
    let mut negative_rules = build.negative_rules.clone();
    if let Some(rules) = option.and_then(|o| o.negative_rules.as_ref()) {
        negative_rules.extend(rules.iter().cloned());
    }
    ScoringTarget {
        weights: build.weights.clone(),
        allowed_main,
        cavern_sets: build.cavern_sets.clone(),
        planar_sets: build.planar_sets.clone(),
        negative_rules,
    }
}

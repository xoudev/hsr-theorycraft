//! Reliques : brouillon de saisie (formulaire), verdict d'une pièce et stations du plan de ligne.
//! Port de `RelicForm.tsx`, `RelicScoreView.tsx` et `RelicStage.tsx` (mêmes règles, mêmes textes).

use std::collections::BTreeMap;

use hsr_core::data::{GameData, SetKind};
use hsr_core::engine::scorer::{Basis, MainStatStatus, RelicScore, SetStatus, Verdict, infer_roll_count, relic_input_errors};
use hsr_core::format::fmt_stat_value;
use hsr_core::jsnum::{js_round, js_to_fixed};
use hsr_core::stats::{RELIC_MAX_LEVEL, RELIC_SLOTS, RelicSlot, RelicStatKey, SubstatKey};
use hsr_core::types::{Relic, SubstatLine};

use super::{SEP, model, name_cmp, stat_icon_key, strings};
use crate::{CalcLine, Choice, RelicStation, ScoreView, SlotButton, SubLine, SubRow};

pub const SUB_ROWS: usize = 4;

/// Brouillon d'une pièce en cours de saisie (valeurs gardées telles que tapées).
#[derive(Debug, Clone, PartialEq)]
pub struct Draft {
    pub set_id: String,
    pub slot: RelicSlot,
    pub level: u32,
    pub main: RelicStatKey,
    pub subs: [(Option<SubstatKey>, String); SUB_ROWS],
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Roll {
    Low,
    Mid,
    High,
}

impl Draft {
    pub fn empty(g: &GameData, slot: RelicSlot, set_id: &str) -> Draft {
        Draft {
            set_id: set_id.to_owned(),
            slot,
            level: RELIC_MAX_LEVEL,
            main: g.main_stat_pool(slot).first().copied().unwrap_or(RelicStatKey::HPDelta),
            subs: Default::default(),
        }
    }

    pub fn from_relic(r: &Relic) -> Draft {
        let mut subs: [(Option<SubstatKey>, String); SUB_ROWS] = Default::default();
        for (row, s) in subs.iter_mut().zip(&r.subs) {
            *row = (Some(s.stat), hsr_core::jsnum::js_num(hsr_core::jsnum::round_to(s.value, 3)));
        }
        Draft { set_id: r.set_id.clone(), slot: r.slot, level: r.level, main: r.main, subs }
    }

    pub fn is_cavern(&self) -> bool {
        self.slot.is_cavern()
    }

    /// Relique et erreurs de cohérence ; `None` si incomplète.
    pub fn to_relic(&self, g: &GameData) -> (Option<Relic>, Vec<String>) {
        if self.set_id.is_empty() {
            return (None, vec!["Choisis un set.".to_owned()]);
        }
        let mut subs = Vec::new();
        for (stat, raw) in &self.subs {
            let Some(stat) = stat else { continue };
            if raw.trim().is_empty() {
                continue;
            }
            match parse_decimal(raw) {
                Some(v) if v > 0.0 => subs.push(SubstatLine { stat: *stat, value: v }),
                _ => return (None, vec![format!("Valeur invalide pour {}.", stat.stat().short_fr())]),
            }
        }
        let relic = Relic { set_id: self.set_id.clone(), slot: self.slot, level: self.level, main: self.main, subs };
        let errors = relic_input_errors(&relic, &g.roll_table, &|s| g.main_stat_pool(s)).into_iter().map(|e| readable_error(&e)).collect();
        (Some(relic), errors)
    }

    pub fn set_slot(&mut self, g: &GameData, slot: RelicSlot) {
        let pool = g.main_stat_pool(slot);
        let same_kind = slot.is_cavern() == self.is_cavern();
        if !pool.contains(&self.main) {
            self.main = pool.first().copied().unwrap_or(self.main);
        }
        if !same_kind {
            self.set_id.clear();
        }
        self.slot = slot;
    }

    pub fn set_set(&mut self, g: &GameData, set_id: &str) -> bool {
        let wanted = if self.is_cavern() { SetKind::Cavern } else { SetKind::Planar };
        if set_id.is_empty() || g.set_kind(set_id) == Some(wanted) {
            self.set_id = set_id.to_owned();
            return true;
        }
        false
    }

    pub fn set_main(&mut self, g: &GameData, key: &str) {
        let Some(m) = RelicStatKey::from_key(key) else { return };
        if !g.main_stat_pool(self.slot).contains(&m) {
            return;
        }
        self.main = m;
        // Une sous-stat ne peut pas être la stat principale : la ligne en double est vidée.
        for row in &mut self.subs {
            if row.0.is_some_and(|s| s.stat() == m) {
                *row = (None, String::new());
            }
        }
    }

    pub fn set_level(&mut self, raw: &str) {
        let digits: String = raw.chars().filter(char::is_ascii_digit).take(2).collect();
        self.level = digits.parse::<u32>().unwrap_or(0).min(RELIC_MAX_LEVEL);
    }

    pub fn set_sub_stat(&mut self, i: usize, key: &str) {
        let Some(row) = self.subs.get_mut(i) else { return };
        *row = (SubstatKey::from_key(key), String::new());
    }

    /// Valeur tapée : chiffres, point et virgule seulement, 8 caractères au plus (comme la version web).
    pub fn set_sub_value(&mut self, i: usize, raw: &str) {
        let Some(row) = self.subs.get_mut(i) else { return };
        if row.0.is_none() {
            return;
        }
        row.1 = raw.chars().filter(|c| c.is_ascii_digit() || *c == '.' || *c == ',').take(8).collect();
    }

    /// Ajoute un tirage bas, moyen ou haut à la ligne (valeurs exactes du jeu).
    pub fn add_roll(&mut self, g: &GameData, i: usize, q: Roll) {
        let Some(row) = self.subs.get_mut(i) else { return };
        let Some(stat) = row.0 else { return };
        let Some(rv) = g.roll_table.get(&stat) else { return };
        let add = match q {
            Roll::Low => rv.low,
            Roll::Mid => rv.mid,
            Roll::High => rv.high,
        };
        let cur = parse_decimal(&row.1).unwrap_or(0.0);
        row.1 = hsr_core::jsnum::js_num(hsr_core::jsnum::round_to(cur + add, 3));
    }

    pub fn clear_sub(&mut self, i: usize) {
        if let Some(row) = self.subs.get_mut(i) {
            *row = (None, String::new());
        }
    }
}

/// « 6,48 » ou « 6.48 » → 6.48 ; `None` si ce n'est pas un nombre fini.
pub fn parse_decimal(raw: &str) -> Option<f64> {
    let s = raw.trim().replace(',', ".");
    if s.is_empty() {
        return None;
    }
    s.parse::<f64>().ok().filter(|v| v.is_finite())
}

/// Les messages du moteur nomment les stats par leur clé du jeu : on les remplace par leur nom court.
pub fn readable_error(msg: &str) -> String {
    let mut keys: Vec<&RelicStatKey> = RelicStatKey::ALL.iter().collect();
    keys.sort_by_key(|k| std::cmp::Reverse(k.key().len()));
    let mut out = msg.to_owned();
    for k in keys {
        out = out.replace(k.key(), k.short_fr());
    }
    out.replace("Main stat", "Stat principale")
        .replace("main stat", "stat principale")
        .replace("rolls 5★", "tirages 5★")
        .replace("Total de rolls", "Nombre de tirages")
}

// ------------------------------------------------------------------------------------------------ formulaire

pub struct FormModel {
    pub slots: Vec<SlotButton>,
    pub sets: Vec<Choice>,
    pub set_index: i32,
    pub mains: Vec<Choice>,
    pub main_index: i32,
    pub recent_sets: Vec<Choice>,
    pub subs: Vec<SubRow>,
    pub errors: Vec<String>,
    pub relic: Option<Relic>,
}

fn sub_label(s: SubstatKey) -> String {
    s.stat().short_fr().to_owned()
}

pub fn form(g: &GameData, d: &Draft, lock_slot: bool, recent_sets: &[String]) -> FormModel {
    let wanted = if d.is_cavern() { SetKind::Cavern } else { SetKind::Planar };
    let mut sets: Vec<Choice> = g
        .relic_sets
        .values()
        .filter(|s| s.kind == wanted)
        .map(|s| Choice { value: s.id.as_str().into(), label: s.name.as_str().into(), icon: format!("set:{}", s.id).into() })
        .collect();
    sets.sort_by(|a, b| name_cmp(&a.label, &b.label));
    let set_index = sets.iter().position(|c| c.value == d.set_id.as_str()).map_or(-1, |i| i as i32);
    let pool = g.main_stat_pool(d.slot);
    let mains: Vec<Choice> = pool.iter().map(|m| Choice { value: m.key().into(), label: m.short_fr().into(), icon: stat_icon_key(*m).into() }).collect();
    let main_index = pool.iter().position(|m| *m == d.main).map_or(0, |i| i as i32);
    let recent: Vec<Choice> = recent_sets.iter().filter_map(|id| sets.iter().find(|c| c.value == id.as_str()).cloned()).take(6).collect();
    let used: Vec<SubstatKey> = d.subs.iter().filter_map(|(s, _)| *s).collect();
    let subs = d
        .subs
        .iter()
        .enumerate()
        .map(|(i, (stat, raw))| {
            let mut options = vec![Choice { value: "".into(), label: "Aucune".into(), icon: "".into() }];
            options.extend(SubstatKey::ALL.iter().filter(|k| k.stat() != d.main && (Some(**k) == *stat || !used.contains(k))).map(|k| Choice {
                value: k.key().into(),
                label: sub_label(*k).into(),
                icon: stat_icon_key(k.stat()).into(),
            }));
            let current = stat.and_then(|s| options.iter().position(|o| o.value == s.key())).unwrap_or(0) as i32;
            let v = parse_decimal(raw).unwrap_or(0.0);
            let rolls = stat.filter(|_| v > 0.0).map(|s| infer_roll_count(s, v, &g.roll_table));
            let (rolls_text, impossible) = match rolls {
                Some(None) => ("valeur impossible en jeu".to_owned(), true),
                Some(Some(n)) => (format!("{n} tirage{}", if n > 1 { "s" } else { "" }), false),
                None => (String::new(), false),
            };
            let rv = stat.and_then(|s| g.roll_table.get(&s));
            let roll = |f: fn(&hsr_core::data::RollValues) -> f64| rv.map(|r| format!("+{}", js_to_fixed(f(r), 3))).unwrap_or_default();
            SubRow {
                stat: stat.map(|s| s.key()).unwrap_or_default().into(),
                label: stat.map_or_else(|| format!("sous-stat {}", i + 1), sub_label).into(),
                icon: stat.map(|s| stat_icon_key(s.stat())).unwrap_or_default().into(),
                value: raw.as_str().into(),
                options: model(options),
                current,
                rolls: rolls_text.into(),
                impossible,
                roll_low: roll(|r| r.low).into(),
                roll_mid: roll(|r| r.mid).into(),
                roll_high: roll(|r| r.high).into(),
            }
        })
        .collect();
    let slots = RELIC_SLOTS
        .iter()
        .map(|sl| {
            let same_kind = sl.is_cavern() == d.is_cavern();
            SlotButton {
                key: sl.key().into(),
                label: sl.label_fr().into(),
                icon: if !d.set_id.is_empty() && same_kind { format!("piece:{}:{}", d.set_id, sl.key()) } else { String::new() }.into(),
                selected: *sl == d.slot,
                enabled: !lock_slot || *sl == d.slot,
            }
        })
        .collect();
    let (relic, errors) = d.to_relic(g);
    FormModel { slots, sets, set_index, mains, main_index, recent_sets: recent, subs, errors, relic }
}

// ------------------------------------------------------------------------------------------------ verdict

pub fn verdict_code(v: Verdict) -> i32 {
    match v {
        Verdict::Garbage => 0,
        Verdict::Transition => 1,
        Verdict::Solid => 2,
        Verdict::GodRoll => 3,
    }
}

pub fn verdict_help(v: Verdict) -> &'static str {
    match v {
        Verdict::Garbage => "Trop peu de stats utiles : sers-t'en comme matériau.",
        Verdict::Transition => "Utilisable en attendant mieux.",
        Verdict::Solid => "Une pièce à garder.",
        Verdict::GodRoll => "Très rare : presque toutes les améliorations sur les bonnes stats.",
    }
}

fn main_label(s: MainStatStatus) -> &'static str {
    match s {
        MainStatStatus::Ok => "conforme",
        MainStatStatus::Wrong => "à changer",
        MainStatStatus::Fixed => "fixe sur cet emplacement",
        MainStatStatus::Unknown => "pas de conseil pour ce perso",
    }
}

fn set_label(s: SetStatus) -> &'static str {
    match s {
        SetStatus::Ok => "conseillé",
        SetStatus::OffSet => "hors des sets conseillés",
        SetStatus::Unknown => "pas de set connu pour ce perso",
    }
}

pub fn score_view(s: &RelicScore) -> ScoreView {
    // Mauvaise stat principale : la raison du moteur nomme les stats attendues, plus utile que « à changer ».
    let main_reason = s.reasons.iter().find(|r| r.starts_with("Stat principale")).map(|r| readable_error(r.trim_start_matches("Stat principale ")));
    let main_text = match (s.main_stat_status, main_reason) {
        (MainStatStatus::Wrong, Some(r)) if !r.is_empty() => r,
        (st, _) => main_label(st).to_owned(),
    };
    let mut negatives: Vec<String> = Vec::new();
    for r in &s.negative_hits {
        if !negatives.contains(&r.message) {
            negatives.push(r.message.clone());
        }
    }
    let projection = s
        .projection
        .map(|p| {
            format!("{} % en moyenne, {} % au mieux ({} améliorations restantes)", js_to_fixed(p.expected, 0), js_to_fixed(p.best, 0), p.remaining_upgrades)
        })
        .unwrap_or_default();
    let mut total = format!(
        "Total {} sur {} possibles, qualité actuelle {} %",
        js_to_fixed(s.weighted_rolls, 2),
        js_to_fixed(s.max_weighted_rolls, 2),
        js_to_fixed(s.perfection, 1)
    );
    if s.malus > 0.0 {
        total.push_str(&format!(", pénalité pour stat à éviter −{}", js_to_fixed(s.malus, 2)));
    }
    total.push('.');
    ScoreView {
        verdict: verdict_code(s.verdict),
        verdict_label: s.verdict.label_fr().into(),
        help: verdict_help(s.verdict).into(),
        quality: format!("{} %", js_to_fixed(s.basis_perfection, 0)).into(),
        projected: s.basis == Basis::Projected,
        main_text: main_text.into(),
        main_bad: s.main_stat_status == MainStatStatus::Wrong,
        set_text: set_label(s.set_status).into(),
        set_off: s.set_status == SetStatus::OffSet,
        projection: projection.into(),
        negatives: strings(negatives),
        lines: model(
            s.lines
                .iter()
                .map(|l| CalcLine {
                    stat: l.stat.stat().short_fr().into(),
                    value: fmt_stat_value(l.stat.stat(), l.value).into(),
                    rolls: js_to_fixed(l.roll_equivalent, 2).into(),
                    weight: js_to_fixed(l.weight, 2).into(),
                    points: js_to_fixed(l.weighted, 2).into(),
                    forbidden: l.forbidden,
                })
                .collect(),
        ),
        total: total.into(),
    }
}

// ------------------------------------------------------------------------------------------------ stations

pub fn stations(g: &GameData, relics: &BTreeMap<RelicSlot, Relic>, scores: &BTreeMap<RelicSlot, RelicScore>) -> Vec<RelicStation> {
    RELIC_SLOTS
        .iter()
        .map(|slot| {
            let label = slot.label_fr();
            let r = relics.get(slot);
            let s = scores.get(slot);
            let Some(r) = r else {
                return RelicStation {
                    slot: slot.key().into(),
                    label: label.into(),
                    a11y: format!("{label} : aucune pièce, saisir la pièce").into(),
                    ..Default::default()
                };
            };
            let wrong_main = s.is_some_and(|s| s.main_stat_status == MainStatStatus::Wrong);
            let pct = s.map(|s| js_round(s.basis_perfection) as i32);
            let set_name = g.set_name(&r.set_id);
            let mut a11y = format!("{label} : {}", r.main.short_fr());
            if let (Some(s), Some(p)) = (s, pct) {
                a11y.push_str(&format!(", {} {p} %", s.verdict.label_fr()));
                if s.basis == Basis::Projected {
                    a11y.push_str(" (projeté au niveau 15)");
                }
            }
            a11y.push_str(&format!(", {set_name}, niveau {}", r.level));
            if wrong_main {
                a11y.push_str(", stat principale à changer");
            }
            RelicStation {
                slot: slot.key().into(),
                label: label.into(),
                has: true,
                icon: format!("piece:{}:{}", r.set_id, slot.key()).into(),
                main: r.main.short_fr().into(),
                main_icon: stat_icon_key(r.main).into(),
                verdict: s.map_or(-1, |s| verdict_code(s.verdict)),
                verdict_label: s.map(|s| s.verdict.label_fr()).unwrap_or_default().into(),
                pct: pct.map(|p| format!("{p} %")).unwrap_or_default().into(),
                perfection: s.map_or(0.0, |s| (s.basis_perfection / 100.0) as f32),
                projected: s.is_some_and(|s| s.basis == Basis::Projected),
                set_name: set_name.into(),
                level: format!("+{}", r.level).into(),
                subs: model(
                    r.subs
                        .iter()
                        .map(|x| SubLine {
                            label: x.stat.stat().short_fr().into(),
                            icon: stat_icon_key(x.stat.stat()).into(),
                            value: fmt_stat_value(x.stat.stat(), x.value).into(),
                        })
                        .collect(),
                ),
                negative: s.is_some_and(|s| !s.negative_hits.is_empty()),
                wrong_main,
                a11y: a11y.into(),
            }
        })
        .collect()
}

/// Sets réellement portés, cavernes et ornements séparés, avec le nombre de pièces (aucune déduction).
pub fn worn_text(g: &GameData, relics: &BTreeMap<RelicSlot, Relic>, cavern: bool) -> String {
    let mut counts: Vec<(String, usize)> = Vec::new();
    for (slot, r) in relics {
        if slot.is_cavern() != cavern {
            continue;
        }
        match counts.iter_mut().find(|(id, _)| *id == r.set_id) {
            Some((_, n)) => *n += 1,
            None => counts.push((r.set_id.clone(), 1)),
        }
    }
    counts.sort_by_key(|c| std::cmp::Reverse(c.1));
    if counts.is_empty() {
        return "aucun set porté".to_owned();
    }
    counts.iter().map(|(id, n)| format!("{} ({n})", g.set_name(id))).collect::<Vec<_>>().join(SEP)
}

#[cfg(test)]
mod tests {
    use super::*;
    use hsr_core::data::game;

    #[test]
    fn draft_roundtrip_and_rolls() {
        let Ok(g) = game() else { return };
        let set = g.relic_sets.values().find(|s| s.kind == SetKind::Cavern).map(|s| s.id.clone()).unwrap_or_default();
        let mut d = Draft::empty(g, RelicSlot::Head, &set);
        d.set_sub_stat(0, "CriticalChanceBase");
        d.add_roll(g, 0, Roll::High);
        d.add_roll(g, 0, Roll::High);
        let (relic, errors) = d.to_relic(g);
        assert!(relic.is_some(), "pièce complète attendue : {errors:?}");
        let Some(relic) = relic else { return };
        assert_eq!(relic.subs.len(), 1);
        // Deux tirages hauts de TC : 2 × 3,24 % = 6,48 %.
        assert!((relic.subs[0].value - 6.48).abs() < 1e-6, "{}", relic.subs[0].value);
        // Une seule sous-stat à +15 : le nombre de tirages est incompatible, signalé en clair.
        assert!(errors.iter().all(|e| !e.contains("CriticalChanceBase")), "{errors:?}");
        let back = Draft::from_relic(&relic);
        assert_eq!(back.to_relic(g).0, Some(relic));
    }

    #[test]
    fn main_stat_clears_duplicate_sub_and_slot_change_resets_set() {
        let Ok(g) = game() else { return };
        let set = g.relic_sets.values().find(|s| s.kind == SetKind::Cavern).map(|s| s.id.clone()).unwrap_or_default();
        let mut d = Draft::empty(g, RelicSlot::Body, &set);
        d.set_sub_stat(1, "CriticalDamageBase");
        d.set_sub_value(1, "12,5x");
        assert_eq!(d.subs[1].1, "12,5");
        d.set_main(g, "CriticalDamageBase");
        assert_eq!(d.subs[1].0, None);
        d.set_slot(g, RelicSlot::Neck);
        assert!(d.set_id.is_empty(), "set de caverne retiré en passant sur un ornement");
        assert!(!d.set_set(g, &set), "set de caverne refusé sur la sphère");
    }

    #[test]
    fn level_is_bounded() {
        let Ok(g) = game() else { return };
        let mut d = Draft::empty(g, RelicSlot::Head, "");
        d.set_level("99");
        assert_eq!(d.level, 15);
        d.set_level("abc");
        assert_eq!(d.level, 0);
    }
}

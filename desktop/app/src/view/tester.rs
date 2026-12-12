//! « Tester une relique » et « Consigne » (inventaire d'un scan). Port de `DropTesterView.tsx` pour le
//! testeur ; la Consigne est propre au bureau : le même diagnostic appliqué à chaque pièce scannée.

use std::collections::HashMap;

use hsr_core::account::{AccountState, InventoryRelic};
use hsr_core::data::GameData;
use hsr_core::engine::crossbox::{CrossBoxOptions, DropDecision, DropDiagnosis, diagnose_drop};
use hsr_core::engine::resolver::ResolvedBuild;
use hsr_core::format::fmt_stat_value;
use hsr_core::jsnum::{js_num, js_round, js_to_fixed};
use hsr_core::types::{Confidence, Relic};

use super::relic::{score_view, verdict_code};
use super::{SEP, fiche::nav_order, model, stat_icon_key, sync_model};
use crate::{Choice, OtherRow, StoredRelic, SubLine, TesterVM};

pub fn options(a: &AccountState) -> CrossBoxOptions {
    CrossBoxOptions {
        exclude_profile_id: None,
        thresholds: a.settings.verdict_thresholds,
        include_unknown_sets: a.settings.cross_box_include_unknown_sets,
        active_options: a.characters.values().filter_map(|c| c.active_set_option.clone().map(|o| (c.profile_id.clone(), o))).collect(),
    }
}

/// Liste « Pour qui ? » : personne en particulier, puis toute la box de A à Z.
pub fn targets(g: &GameData, builds: &[ResolvedBuild]) -> Vec<Choice> {
    let mut out = vec![Choice { value: "".into(), label: "Personne en particulier : vérifier toute la box".into(), icon: "".into() }];
    for id in nav_order(g) {
        let verified = builds.iter().any(|b| b.profile_id == id && b.confidence == Confidence::Verified);
        out.push(Choice {
            label: format!("{}{}", g.profile_display_name(&id), if verified { " (build vérifié)" } else { "" }).into(),
            icon: format!("icon:{id}").into(),
            value: id.into(),
        });
    }
    out
}

pub fn decision_code(d: DropDecision) -> i32 {
    match d {
        DropDecision::KeepForTarget => 0,
        DropDecision::KeepForOthers => 1,
        DropDecision::Recycle => 2,
    }
}

fn plural(n: usize, one: &str, many: &str) -> String {
    if n > 1 { many.to_owned() } else { one.to_owned() }
}

/// Titre, phrase et destination du verdict (mêmes textes que la version web).
pub fn decision_texts(d: DropDecision, target_name: Option<&str>, others: usize, solid: f64) -> (String, String, String) {
    let persos = |n: usize| format!("{n} {}", plural(n, "perso", "persos"));
    match d {
        DropDecision::KeepForTarget => {
            let mut body = format!("Bonne pièce pour {}.", target_name.unwrap_or("ce perso"));
            if others > 0 {
                body.push_str(&format!(" Elle servirait aussi à {others} {} {}.", plural(others, "autre", "autres"), plural(others, "perso", "persos")));
            }
            ("À garder".to_owned(), body, target_name.unwrap_or("Ce perso").to_owned())
        }
        DropDecision::KeepForOthers => {
            let body = match target_name {
                Some(t) => {
                    format!("Pas idéale pour {t}, mais utile à {others} {} {} de ta box.", plural(others, "autre", "autres"), plural(others, "perso", "persos"))
                }
                None => format!("Utile à {} de ta box.", persos(others)),
            };
            ("À garder".to_owned(), body, format!("{} de ta box", persos(others)))
        }
        DropDecision::Recycle => (
            "À recycler".to_owned(),
            format!("Aucun personnage de ta box n'en tirerait une qualité d'au moins {} %. Tu peux t'en servir comme matériau.", js_num(solid)),
            "Recyclage (matériau)".to_owned(),
        ),
    }
}

/// Remplit le verdict du testeur. `diag` vaut `None` tant que la pièce n'est pas complète.
pub fn fill_verdict(vm: &TesterVM<'_>, g: &GameData, a: &AccountState, relic: Option<&Relic>, target: &str, diag: Option<&DropDiagnosis>) {
    let t = a.settings.verdict_thresholds;
    sync_model(&vm.get_ticks(), vec![(t.transition / 100.0) as f32, (t.solid / 100.0) as f32, (t.god_roll / 100.0) as f32], |m| vm.set_ticks(m));
    let target_name = (!target.is_empty()).then(|| g.profile_display_name(target));
    vm.set_target_name(target_name.clone().unwrap_or_default().into());
    let (Some(diag), Some(relic)) = (diag, relic) else {
        vm.set_has_verdict(false);
        sync_model(&vm.get_others(), Vec::new(), |m| vm.set_others(m));
        vm.set_has_target_score(false);
        return;
    };
    let others: Vec<_> = diag.keep_for.iter().filter(|k| k.profile_id != target).collect();
    let (title, body, destination) = decision_texts(diag.decision, target_name.as_deref(), others.len(), t.solid);
    let changed = !vm.get_has_verdict() || vm.get_decision() != decision_code(diag.decision) || vm.get_title() != title.as_str();
    vm.set_has_verdict(true);
    vm.set_decision(decision_code(diag.decision));
    vm.set_title(title.into());
    vm.set_body(body.into());
    vm.set_destination(destination.into());
    vm.set_piece_icon(format!("piece:{}:{}", relic.set_id, relic.slot.key()).into());
    vm.set_piece_label(format!("{}{SEP}{}", relic.slot.label_fr(), g.set_name(&relic.set_id)).into());
    if changed {
        // Le tampon retombe à chaque nouveau verdict (une fois), pas à chaque frappe.
        vm.set_stamp(vm.get_stamp().wrapping_add(1));
    }
    match &diag.target {
        Some(ts) => {
            vm.set_has_target_score(true);
            vm.set_target_score(score_view(&ts.score));
        }
        None => vm.set_has_target_score(false),
    }
    vm.set_others_title(if target.is_empty() { "Persos qui en voudraient" } else { "Autres persos qui en voudraient" }.into());
    vm.set_others_hint(format!("Qualité d'au moins « Bonne » ({} %), set et stat principale compris.", js_num(t.solid)).into());
    sync_model(
        &vm.get_others(),
        others
            .iter()
            .map(|k| OtherRow {
                id: k.profile_id.as_str().into(),
                name: g.profile_display_name(&k.profile_id).into(),
                verdict: verdict_code(k.score.verdict),
                verdict_label: k.score.verdict.label_fr().into(),
                pct: format!("{} %", js_to_fixed(k.score.basis_perfection, 0)).into(),
                perfection: (k.score.basis_perfection / 100.0) as f32,
                note: if k.set_unverified { "set non vérifié : aucune source de build pour ce perso" } else { "" }.into(),
            })
            .collect(),
        |m| vm.set_others(m),
    );
}

// ------------------------------------------------------------------------------------------------ consigne

/// Diagnostic d'une pièce de la consigne (calculé hors du fil de l'interface).
#[derive(Debug, Clone)]
pub struct Stored {
    pub uid: String,
    pub decision: DropDecision,
    pub best: Option<(String, f64)>,
}

/// Diagnostique toute la consigne (quelques secondes au plus pour des milliers de pièces).
pub fn diagnose_inventory(g: &GameData, relics: &[InventoryRelic], builds: &[ResolvedBuild], opts: &CrossBoxOptions) -> Vec<Stored> {
    relics
        .iter()
        .map(|r| {
            let d = diagnose_drop(&r.relic, None, builds, &g.roll_table, opts);
            let best = d
                .keep_for
                .iter()
                .max_by(|a, b| a.score.basis_perfection.total_cmp(&b.score.basis_perfection))
                .map(|k| (k.profile_id.clone(), k.score.basis_perfection));
            Stored { uid: r.uid.clone(), decision: d.decision, best }
        })
        .collect()
}

pub const FILTERS: [&str; 3] = ["À recycler", "À garder", "Toutes"];

/// Pièces affichées pour un filtre : à recycler d'abord les non équipées et non verrouillées (les plus
/// sûres à recycler), à garder triées par meilleure qualité.
pub fn stored_rows(g: &GameData, inv: &[InventoryRelic], diag: &[Stored], filter: i32) -> Vec<StoredRelic> {
    let by_uid: HashMap<&str, &Stored> = diag.iter().map(|d| (d.uid.as_str(), d)).collect();
    let mut rows: Vec<(&InventoryRelic, &Stored)> = inv
        .iter()
        .filter_map(|r| by_uid.get(r.uid.as_str()).map(|d| (r, *d)))
        .filter(|(_, d)| match filter {
            0 => d.decision == DropDecision::Recycle,
            1 => d.decision != DropDecision::Recycle,
            _ => true,
        })
        .collect();
    rows.sort_by(|(ra, da), (rb, db)| {
        let pa = da.best.as_ref().map_or(0.0, |b| b.1);
        let pb = db.best.as_ref().map_or(0.0, |b| b.1);
        let risky_a = ra.equipped_by.is_some() || ra.lock;
        let risky_b = rb.equipped_by.is_some() || rb.lock;
        risky_a.cmp(&risky_b).then_with(|| if filter == 0 { pa.total_cmp(&pb) } else { pb.total_cmp(&pa) })
    });
    rows.into_iter()
        .map(|(r, d)| {
            let relic = &r.relic;
            let set_name = g.set_name(&relic.set_id);
            let equipped = r.equipped_by.as_deref().map(|id| g.profile_display_name(g.resolve_box_profile_id(id).unwrap_or(id)));
            let (best_for, best_pct) =
                d.best.as_ref().map_or((String::new(), String::new()), |(id, p)| (g.profile_display_name(id), format!("{} %", js_round(*p))));
            let label = match d.decision {
                DropDecision::Recycle => "À recycler",
                _ => "À garder",
            };
            let n = relic.subs.len();
            let mut a11y = format!(
                "{} {}, {}, {n} sous-stat{}, niveau {}, {label}",
                relic.slot.label_fr(),
                set_name,
                relic.main.short_fr(),
                if n > 1 { "s" } else { "" },
                relic.level
            );
            if !best_for.is_empty() {
                a11y.push_str(&format!(", meilleure pour {best_for} ({best_pct})"));
            }
            if let Some(e) = &equipped {
                a11y.push_str(&format!(", portée par {e}"));
            }
            StoredRelic {
                uid: r.uid.as_str().into(),
                icon: format!("piece:{}:{}", relic.set_id, relic.slot.key()).into(),
                slot_label: relic.slot.label_fr().into(),
                set_name: set_name.into(),
                main: relic.main.short_fr().into(),
                main_icon: stat_icon_key(relic.main).into(),
                level: format!("+{}", relic.level).into(),
                decision: decision_code(d.decision),
                decision_label: label.into(),
                best_for: best_for.into(),
                best_pct: best_pct.into(),
                equipped_by: equipped.unwrap_or_default().into(),
                locked: r.lock,
                subs: model(
                    relic
                        .subs
                        .iter()
                        .map(|x| SubLine {
                            label: x.stat.stat().short_fr().into(),
                            icon: stat_icon_key(x.stat.stat()).into(),
                            value: fmt_stat_value(x.stat.stat(), x.value).into(),
                        })
                        .collect(),
                ),
                a11y: a11y.into(),
            }
        })
        .collect()
}

pub fn summary(diag: &[Stored]) -> String {
    let recycle = diag.iter().filter(|d| d.decision == DropDecision::Recycle).count();
    let keep = diag.len() - recycle;
    format!("{} pièce{} 5★ : {keep} à garder, {recycle} à recycler.", diag.len(), if diag.len() > 1 { "s" } else { "" })
}

pub fn filters() -> Vec<slint::SharedString> {
    super::strings_vec(FILTERS)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decision_texts_match_web() {
        let (t, b, d) = decision_texts(DropDecision::KeepForTarget, Some("Acheron"), 2, 65.0);
        assert_eq!(t, "À garder");
        assert_eq!(b, "Bonne pièce pour Acheron. Elle servirait aussi à 2 autres persos.");
        assert_eq!(d, "Acheron");
        let (_, b, d) = decision_texts(DropDecision::KeepForOthers, None, 1, 65.0);
        assert_eq!(b, "Utile à 1 perso de ta box.");
        assert_eq!(d, "1 perso de ta box");
        let (t, b, _) = decision_texts(DropDecision::Recycle, None, 0, 65.0);
        assert_eq!(t, "À recycler");
        assert!(b.contains("au moins 65 %"));
    }
}

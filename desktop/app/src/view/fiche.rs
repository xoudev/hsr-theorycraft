//! Fiche personnage : vitrine, plan de ligne, À faire, Build conseillé, Stats et traces.
//! Port de `src/ui/views/CharacterView.tsx` (mêmes textes, mêmes règles).

use hsr_core::account::AccountState;
use hsr_core::data::{FRIBBELS_URL, GameData, PRYDWEN_BASE};
use hsr_core::engine::gap::{CharacterStatus, GapReport, ThresholdStatus, format_threshold};
use hsr_core::engine::resolver::{ResolvedBuild, weight_coherence_warnings};
use hsr_core::engine::scorer::effective_weights;
use hsr_core::jsnum::{js_num, js_round};
use hsr_core::stats::{CharStatKey, RelicSlot, VARIABLE_SLOTS};
use hsr_core::types::{CharacterSource, CharacterState, Confidence, DataOrigin, TraceKey};

use super::relic::{stations, worn_text};
use super::{
    SEP, char_stat_icon, chars, element_key, fr_date, line_color, model, name_cmp, path_key, priority_label, stat_icon_key, status_code, status_label, strings,
    strings_vec, sync_model,
};
use crate::{Choice, ConeRow, EditRow, FicheVM, Figure, MainStatRow, SetLine, StatChip, ThresholdRow, TodoRow, TraceRow, WeightRow};

pub fn origin_label(o: DataOrigin) -> &'static str {
    match o {
        DataOrigin::Verified => "Source : build vérifié 4.7",
        DataOrigin::StarRailScore => "Source : StarRailScore",
        DataOrigin::FribbelsImport => "Source : import Fribbels",
        DataOrigin::FribbelsSets => "Source : optimiseur Fribbels",
        DataOrigin::Custom => "Source : tes critères",
        DataOrigin::None => "Source : non fourni",
    }
}

fn role_label(r: hsr_core::types::TeamRole) -> &'static str {
    use hsr_core::types::TeamRole::*;
    match r {
        MainDps => "DPS principal",
        SubDps => "DPS secondaire",
        Support => "Soutien",
        Sustain => "Survie (soin, bouclier)",
    }
}

fn source_label(s: CharacterSource) -> &'static str {
    match s {
        CharacterSource::Mihomo => "Importé de la vitrine",
        CharacterSource::Manual => "Saisi à la main",
        CharacterSource::Import => "Importé d'un fichier",
        CharacterSource::Demo => "Données d'exemple (démo)",
    }
}

/// Une phrase qui résume l'état du perso, en langage courant.
pub fn status_sentence(r: &GapReport) -> String {
    let n = r.todo.len();
    let s = |k: usize| if k > 1 { "s" } else { "" };
    match r.status {
        CharacterStatus::NoData => "Pas encore de données : importe ta vitrine ou saisis ses reliques depuis la vitrine.".to_owned(),
        CharacterStatus::Alert => {
            let a = r.alerts.len();
            format!("{a} point{} à corriger en priorité, {n} action{} au total.", s(a), s(n))
        }
        CharacterStatus::Validated => "Prêt : toutes les stats à atteindre sont remplies et les 6 reliques sont correctes.".to_owned(),
        CharacterStatus::InProgress => format!("Jouable, {n} amélioration{} possible{}.", s(n), s(n)),
    }
}

/// Ordre précédent / suivant : alphabétique (comme le tri « Nom » de la box).
pub fn nav_order(g: &GameData) -> Vec<String> {
    let mut ids: Vec<(String, String)> = g.box_profiles.iter().map(|p| (p.id.clone(), g.profile_display_name(&p.id))).collect();
    ids.sort_by(|a, b| name_cmp(&a.1, &b.1));
    ids.into_iter().map(|(id, _)| id).collect()
}

pub fn neighbours(g: &GameData, id: &str) -> (String, String) {
    let order = nav_order(g);
    let n = order.len();
    let Some(i) = order.iter().position(|x| x == id) else { return (id.to_owned(), id.to_owned()) };
    let prev = order.get((i + n - 1) % n).cloned().unwrap_or_else(|| id.to_owned());
    let next = order.get((i + 1) % n).cloned().unwrap_or_else(|| id.to_owned());
    (prev, next)
}

/// Remplit la fiche. Renvoie `false` si le perso n'existe pas dans la box.
#[allow(clippy::too_many_lines)]
pub fn fill(vm: &FicheVM<'_>, g: &GameData, a: &AccountState, build: &ResolvedBuild, report: &GapReport) {
    let id = build.profile_id.as_str();
    let Some(c) = g.characters.get(id) else { return };
    let ch: Option<&CharacterState> = a.characters.get(id);
    let name = g.profile_display_name(id);
    let known = ch.is_some();
    let status = if known { report.status } else { CharacterStatus::NoData };

    vm.set_id(id.into());
    vm.set_name(name.as_str().into());
    vm.set_name_upper(name.to_uppercase().into());
    vm.set_rarity(i32::from(c.rarity));
    vm.set_element(g.element_label(c.element).into());
    vm.set_element_key(element_key(c.element).into());
    vm.set_path(g.path_label(c.path).into());
    vm.set_path_key(path_key(c.path).into());
    vm.set_role(build.role.map(role_label).unwrap_or_default().into());
    vm.set_line_color(line_color(g.element_color(c.element)));
    vm.set_status(status_code(status));
    vm.set_status_label(status_label(status).into());
    vm.set_sentence(status_sentence(report).into());
    vm.set_has_data(status != CharacterStatus::NoData);

    let relic_count = ch.map_or(0, |c| c.relics.len());
    let todo_count = (status != CharacterStatus::NoData).then_some(report.todo.len());
    let pct = report.completion.overall.map(|p| js_round(p * 100.0) as i64);
    let fig = |label: &str, value: String| Figure { label: label.into(), chars: chars(&value), value: value.into() };
    sync_model(
        &vm.get_figures(),
        vec![
            fig("AVANCEMENT", pct.map_or_else(|| "?".to_owned(), |p| format!("{p}%"))),
            fig("ACTIONS", todo_count.map_or_else(|| "?".to_owned(), |n| n.to_string())),
            fig("RELIQUES", format!("{relic_count}/6")),
        ],
        |m| vm.set_figures(m),
    );
    vm.set_todo_count(todo_count.map_or(-1, |n| n as i32));
    vm.set_todo_badge(todo_count.map(|n| n.to_string()).unwrap_or_default().into());
    vm.set_relic_count(relic_count as i32);

    let (prev, next) = neighbours(g, id);
    vm.set_prev_name(g.profile_display_name(&prev).into());
    vm.set_next_name(g.profile_display_name(&next).into());
    vm.set_prev_id(prev.into());
    vm.set_next_id(next.into());

    sync_model(&vm.get_coherence(), strings_vec(weight_coherence_warnings(build).into_iter().map(|w| super::relic::readable_error(&w))), |m| {
        vm.set_coherence(m)
    });
    let empty = std::collections::BTreeMap::new();
    let relics = ch.map_or(&empty, |c| &c.relics);
    vm.set_cavern_label(worn_text(g, relics, true).into());
    vm.set_planar_label(worn_text(g, relics, false).into());
    sync_model(&vm.get_stations(), stations(g, relics, &report.relic_scores), |m| vm.set_stations(m));
    let t = a.settings.verdict_thresholds;
    sync_model(&vm.get_ticks(), vec![(t.transition / 100.0) as f32, (t.solid / 100.0) as f32, (t.god_roll / 100.0) as f32], |m| vm.set_ticks(m));

    // ---- À faire
    let todos = if status == CharacterStatus::NoData {
        Vec::new()
    } else {
        report
            .todo
            .iter()
            .map(|t| {
                let relic = t.slot.and_then(|s| relics.get(&s));
                TodoRow {
                    priority: i32::from(t.priority),
                    label: priority_label(t.priority).into(),
                    text: t.message.as_str().into(),
                    slot: t.slot.map(RelicSlot::key).unwrap_or_default().into(),
                    slot_label: t.slot.map(RelicSlot::label_fr).unwrap_or_default().into(),
                    icon: relic.map(|r| format!("piece:{}:{}", r.set_id, r.slot.key())).unwrap_or_default().into(),
                }
            })
            .collect()
    };
    sync_model(&vm.get_todos(), todos, |m| vm.set_todos(m));
    sync_model(
        &vm.get_thresholds(),
        report
            .thresholds
            .iter()
            .map(|t| {
                let tone = match t.status {
                    ThresholdStatus::Ok => 3,
                    ThresholdStatus::Fail if t.threshold.blocking => 1,
                    ThresholdStatus::Fail => 2,
                    _ => 0,
                };
                let mut note = t.threshold.note.clone().unwrap_or_else(|| if t.threshold.blocking { "indispensable".to_owned() } else { String::new() });
                if t.status == ThresholdStatus::Unknown {
                    note.push_str(" (valeur actuelle inconnue)");
                }
                let icon = char_stat_icon(t.threshold.stat);
                ThresholdRow {
                    icon: if icon.is_empty() { String::new() } else { format!("stat:{icon}") }.into(),
                    text: format_threshold(t).into(),
                    note: note.trim().into(),
                    tone,
                    progress: t.progress as f32,
                }
            })
            .collect(),
        |m| vm.set_thresholds(m),
    );
    vm.set_threshold_origin(origin_label(build.threshold_origin).into());

    // ---- Build conseillé
    let (conf, tone) = match build.confidence {
        Confidence::Verified => ("Build vérifié 4.7", 3),
        Confidence::Community => ("Estimation communautaire", 0),
        Confidence::Custom => ("Critères personnalisés", 4),
    };
    vm.set_confidence(conf.into());
    vm.set_confidence_tone(tone);
    vm.set_source_line(ch.map(|c| format!("{}{SEP}mis à jour le {}", source_label(c.source), fr_date(&c.updated_at))).unwrap_or_default().into());
    vm.set_demo(ch.is_some_and(|c| c.source == CharacterSource::Demo));
    vm.set_prydwen_url(format!("{PRYDWEN_BASE}{}", url_component(&build.prydwen_slug)).into());
    vm.set_fribbels_url(FRIBBELS_URL.into());
    vm.set_set_origin(origin_label(build.set_origin).into());
    let active = ch.and_then(|c| c.active_set_option.as_deref()).and_then(|a| build.set_options.iter().find(|o| o.id == a)).or(build.set_options.first());
    vm.set_has_sets(!build.set_options.is_empty());
    sync_model(
        &vm.get_set_options(),
        build.set_options.iter().map(|o| Choice { value: o.id.as_str().into(), label: o.label.as_str().into(), icon: "".into() }).collect(),
        |m| vm.set_set_options(m),
    );
    vm.set_set_option_index(active.and_then(|a| build.set_options.iter().position(|o| o.id == a.id)).map_or(0, |i| i as i32));
    let mut lines: Vec<SetLine> = Vec::new();
    if let Some(o) = active {
        for cv in &o.cavern {
            lines.push(SetLine {
                icons: strings(cv.any_of.iter().take(3).map(|s| format!("piece:{s}:BODY"))),
                count: format!("{} pièces", cv.count).into(),
                names: cv.any_of.iter().map(|s| g.set_name(s)).collect::<Vec<_>>().join(" ou ").into(),
            });
        }
        if !o.planar.is_empty() {
            lines.push(SetLine {
                icons: strings(o.planar.iter().take(3).map(|s| format!("piece:{s}:NECK"))),
                count: "Sphère et corde".into(),
                names: o.planar.iter().map(|s| g.set_name(s)).collect::<Vec<_>>().join(" ou ").into(),
            });
        }
    }
    sync_model(&vm.get_set_lines(), lines, |m| vm.set_set_lines(m));
    vm.set_set_note(active.and_then(|o| o.note.clone()).unwrap_or_default().into());
    match &report.set_check {
        Some(sc) if known => {
            vm.set_set_check_ok(sc.satisfied);
            let text = if sc.satisfied {
                "Tes reliques actuelles activent bien ces bonus de set.".to_owned()
            } else {
                let parts: Vec<String> = sc
                    .missing
                    .iter()
                    .map(|m| {
                        format!(
                            "{} pièce{} {}",
                            m.count,
                            if m.count > 1 { "s" } else { "" },
                            m.set_ids.iter().map(|s| g.set_name(s)).collect::<Vec<_>>().join(" ou ")
                        )
                    })
                    .collect();
                format!("Il manque : {}.", parts.join(" ; "))
            };
            vm.set_set_check(text.into());
        }
        _ => {
            vm.set_set_check("".into());
            vm.set_set_check_ok(false);
        }
    }
    sync_model(
        &vm.get_main_rows(),
        VARIABLE_SLOTS
            .iter()
            .map(|s| {
                let choice = build.main_stats.get(s);
                MainStatRow {
                    slot: s.label_fr().into(),
                    stats: model(
                        choice
                            .map(|c| c.stats.iter().map(|m| StatChip { icon: stat_icon_key(*m).into(), label: m.short_fr().into() }).collect())
                            .unwrap_or_default(),
                    ),
                    origin: choice.map(|c| origin_label(c.origin)).unwrap_or(origin_label(DataOrigin::None)).into(),
                }
            })
            .collect(),
        |m| vm.set_main_rows(m),
    );
    let mut rules = build.negative_rules.clone();
    if let Some(r) = active.and_then(|o| o.negative_rules.as_ref()) {
        rules.extend(r.iter().cloned());
    }
    let mut weights: Vec<_> = effective_weights(&build.weights, &rules).into_iter().filter(|(_, w)| *w > 0.0).collect();
    weights.sort_by(|a, b| b.1.total_cmp(&a.1));
    sync_model(
        &vm.get_weights(),
        weights
            .iter()
            .map(|(k, w)| WeightRow {
                icon: stat_icon_key(k.stat()).into(),
                label: format!("{}{}", k.stat().short_fr(), if k.flat_to_percent().is_some() { "*" } else { "" }).into(),
                weight: *w as f32,
                value: js_num(js_round(w * 100.0) / 100.0).into(),
            })
            .collect(),
        |m| vm.set_weights(m),
    );
    vm.set_weight_origin(origin_label(build.weight_origin).into());
    sync_model(&vm.get_notes(), strings_vec(build.notes.iter().cloned()), |m| vm.set_notes(m));
    let equipped = ch.and_then(|c| c.light_cone.as_ref());
    sync_model(
        &vm.get_cones(),
        build
            .light_cones
            .iter()
            .map(|l| ConeRow {
                icon: format!("cone:{}", l.id).into(),
                name: g.light_cones.get(&l.id).map_or(l.id.as_str(), |c| c.name.as_str()).into(),
                sup: l.superimposition.map(|s| format!("S{s}")).unwrap_or_default().into(),
                note: l.note.clone().unwrap_or_default().into(),
                equipped: equipped.is_some_and(|e| e.id == l.id),
            })
            .collect(),
        |m| vm.set_cones(m),
    );
    vm.set_top_cone(build.light_cones.first().map(|l| l.id.clone()).unwrap_or_default().into());
    vm.set_equipped_other(
        equipped
            .filter(|e| !build.light_cones.iter().any(|l| l.id == e.id))
            .map(|e| format!("Équipé actuellement : {} S{}", g.light_cones.get(&e.id).map_or(e.id.as_str(), |c| c.name.as_str()), e.superimposition))
            .unwrap_or_default()
            .into(),
    );
    sync_model(
        &vm.get_traces(),
        build
            .traces
            .iter()
            .map(|t| TraceRow {
                rank: format!("{}.", t.rank).into(),
                label: t.trace.label_fr().into(),
                target: if t.keep_low {
                    "laisser au niveau 1".to_owned()
                } else {
                    t.target.map(|v| format!("niveau {v}{}", t.target_max.map(|m| format!(" à {m}")).unwrap_or_default())).unwrap_or_default()
                }
                .into(),
                current: ch.and_then(|c| c.traces.get(&t.trace)).map(|v| format!("actuel : {v}")).unwrap_or_default().into(),
            })
            .collect(),
        |m| vm.set_traces(m),
    );

    // ---- Stats et traces (saisie)
    sync_model(
        &vm.get_stat_fields(),
        CharStatKey::ALL
            .iter()
            .map(|k| {
                let icon = char_stat_icon(*k);
                EditRow {
                    key: k.key().into(),
                    label: format!("{}{}", k.label_fr(), if k.is_percent() { " (%)" } else { "" }).into(),
                    icon: if icon.is_empty() { String::new() } else { format!("stat:{icon}") }.into(),
                    value: ch.and_then(|c| c.stats.get(k)).map(|v| js_num(*v)).unwrap_or_default().into(),
                }
            })
            .collect(),
        |m| vm.set_stat_fields(m),
    );
    sync_model(
        &vm.get_trace_fields(),
        TraceKey::ALL
            .iter()
            .map(|k| EditRow {
                key: k.key().into(),
                label: k.label_fr().into(),
                icon: "".into(),
                value: ch.and_then(|c| c.traces.get(k)).map(|v| v.to_string()).unwrap_or_default().into(),
            })
            .collect(),
        |m| vm.set_trace_fields(m),
    );
    vm.set_stats_date(ch.and_then(|c| c.stats_at.as_deref()).map(|d| format!("Stats lues sur la vitrine le {}.", fr_date(d))).unwrap_or_default().into());
}

/// `encodeURIComponent` pour un slug (lettres, chiffres et tirets attendus ; le reste est encodé).
pub fn url_component(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// Stat de perso saisie : vide ou invalide = retirée ; bornée à 1 000 000 (comme la version web).
pub fn parse_stat(raw: &str) -> Option<f64> {
    let v = super::relic::parse_decimal(raw)?;
    (v >= 0.0).then_some(v.min(1_000_000.0))
}

/// Niveau de trace saisi : entier de 0 à 15 ; vide ou invalide = retiré.
pub fn parse_trace(raw: &str) -> Option<u32> {
    let v = super::relic::parse_decimal(raw)?;
    Some(v.trunc().clamp(0.0, 15.0) as u32)
}

#[cfg(test)]
mod tests {
    use super::*;
    use hsr_core::data::game;

    #[test]
    fn neighbours_wrap_around() {
        let Ok(g) = game() else { return };
        let order = nav_order(g);
        let (Some(first), Some(last)) = (order.first(), order.last()) else { return };
        let (prev, _) = neighbours(g, first);
        assert_eq!(&prev, last);
        let (_, next) = neighbours(g, last);
        assert_eq!(&next, first);
    }

    #[test]
    fn parsing_inputs() {
        assert_eq!(parse_stat("134,5"), Some(134.5));
        assert_eq!(parse_stat("-3"), None);
        assert_eq!(parse_stat(""), None);
        assert_eq!(parse_stat("1e9"), Some(1_000_000.0));
        assert_eq!(parse_trace("12.7"), Some(12));
        assert_eq!(parse_trace("40"), Some(15));
        assert_eq!(url_component("trailblazer-harmony"), "trailblazer-harmony");
        assert_eq!(url_component("a b/c"), "a%20b%2Fc");
    }
}

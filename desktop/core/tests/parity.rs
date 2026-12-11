//! Parité avec le moteur TypeScript de l'appli web (référence testée).
//!
//! `npm run export-desktop-golden` fait calculer au moteur TypeScript des résultats sur la démo et sur des
//! pièces construites, et les écrit dans `tests/golden/`. Ici, le moteur Rust refait les mêmes calculs à
//! partir des mêmes entrées : chaînes identiques, nombres égaux à 1e-9 près, clé absente = null.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

use hsr_core::data::{GameData, game};
use hsr_core::engine::crossbox::{CrossBoxOptions, diagnose_drop};
use hsr_core::engine::farm::{FarmEntry, rank_farm_targets};
use hsr_core::engine::gap::{GapReport, analyze_character};
use hsr_core::engine::resolver::{ResolvedBuild, ResolverSources, resolve_all, resolve_build};
use hsr_core::engine::scorer::{DEFAULT_VERDICT_THRESHOLDS, VerdictThresholds, relic_input_errors, score_relic, target_from_build};
use hsr_core::engine::team::{PlannerMemberInfo, rank_team_combos};
use hsr_core::types::{CharacterState, CustomBuildOverride, Relic};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;

type TestResult = Result<(), String>;

fn golden(name: &str) -> Result<Value, String> {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/golden").join(name);
    let raw = fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    serde_json::from_str(&raw).map_err(|e| format!("{name}: {e}"))
}

fn field<T: DeserializeOwned>(v: &Value, key: &str) -> Result<T, String> {
    serde_json::from_value(v.get(key).cloned().unwrap_or(Value::Null)).map_err(|e| format!("champ {key}: {e}"))
}

fn to_value<T: Serialize>(x: &T) -> Result<Value, String> {
    serde_json::to_value(x).map_err(|e| e.to_string())
}

/// Compare deux JSON : nombres à 1e-9 près (relatif au-delà de 1), clé absente équivalente à null.
fn diff(path: &str, expected: &Value, actual: &Value, out: &mut Vec<String>) {
    if out.len() >= 20 {
        return;
    }
    match (expected, actual) {
        (Value::Number(a), Value::Number(b)) => {
            let (a, b) = (a.as_f64().unwrap_or(f64::NAN), b.as_f64().unwrap_or(f64::NAN));
            if (a - b).abs() > 1e-9 * a.abs().max(1.0) {
                out.push(format!("{path}: attendu {a}, obtenu {b}"));
            }
        }
        (Value::Object(a), Value::Object(b)) => {
            let keys: std::collections::BTreeSet<&String> = a.keys().chain(b.keys()).collect();
            for k in keys {
                diff(&format!("{path}.{k}"), a.get(k).unwrap_or(&Value::Null), b.get(k).unwrap_or(&Value::Null), out);
            }
        }
        (Value::Array(a), Value::Array(b)) => {
            if a.len() != b.len() {
                out.push(format!("{path}: longueur attendue {}, obtenue {}", a.len(), b.len()));
                return;
            }
            for (i, (x, y)) in a.iter().zip(b).enumerate() {
                diff(&format!("{path}[{i}]"), x, y, out);
            }
        }
        _ if expected == actual => {}
        _ => out.push(format!("{path}: attendu {expected}, obtenu {actual}")),
    }
}

fn same(label: &str, expected: &Value, actual: &Value) -> TestResult {
    let mut out = Vec::new();
    diff(label, expected, actual, &mut out);
    if out.is_empty() { Ok(()) } else { Err(out.join("\n")) }
}

fn g() -> Result<&'static GameData, String> {
    game().map_err(ToString::to_string)
}

fn base_builds(g: &GameData) -> Vec<ResolvedBuild> {
    resolve_all(g, &BTreeMap::new())
}

fn build_of<'a>(builds: &'a [ResolvedBuild], id: &str) -> Result<&'a ResolvedBuild, String> {
    builds.iter().find(|b| b.profile_id == id).ok_or_else(|| format!("build {id} absent"))
}

#[test]
fn builds_match() -> TestResult {
    let g = g()?;
    let gold = golden("builds.json")?;
    let custom: BTreeMap<String, CustomBuildOverride> = field(&gold, "customInput")?;
    same("base", &gold["base"], &to_value(&base_builds(g))?)?;
    same("custom", &gold["custom"], &to_value(&resolve_all(g, &custom))?)?;
    let src = ResolverSources::from_game(g);
    same("single1407", &gold["single1407"], &to_value(&resolve_build("1407", custom.get("1407"), &src))?)
}

#[test]
fn scores_match() -> TestResult {
    let g = g()?;
    let gold = golden("scores.json")?;
    same("rollTable", &gold["rollTable"], &to_value(&g.roll_table)?)?;
    let relics: Vec<Relic> = field(&gold, "relics")?;
    let builds = base_builds(g);

    let mut scores = Vec::new();
    for (ri, relic) in relics.iter().enumerate() {
        for b in &builds {
            let score = score_relic(relic, &target_from_build(b, &relic.set_id, None), &g.roll_table, &DEFAULT_VERDICT_THRESHOLDS);
            scores.push(serde_json::json!({ "relic": ri, "profileId": b.profile_id, "score": to_value(&score)? }));
        }
    }
    same("scores", &gold["scores"], &Value::Array(scores))?;

    let strict: VerdictThresholds = field(&gold, "strict")?;
    let b3 = builds.get(3).ok_or("build 3 absent")?;
    let strict_scores: Vec<Value> = relics
        .iter()
        .enumerate()
        .map(|(ri, r)| {
            Ok(serde_json::json!({ "relic": ri, "score": to_value(&score_relic(r, &target_from_build(b3, &r.set_id, None), &g.roll_table, &strict))? }))
        })
        .collect::<Result<_, String>>()?;
    same("scoresStrict", &gold["scoresStrict"], &Value::Array(strict_scores))?;

    let invalid: Vec<Relic> = field(&gold, "invalid")?;
    let pool = |slot| g.main_stat_pool(slot);
    let errors: Vec<Vec<String>> = relics.iter().chain(&invalid).map(|r| relic_input_errors(r, &g.roll_table, &pool)).collect();
    same("inputErrors", &gold["inputErrors"], &to_value(&errors)?)
}

struct ReportCase {
    profile_id: String,
    state: Option<CharacterState>,
    custom: bool,
    report: GapReport,
}

fn set_name_of(g: &'static GameData) -> impl Fn(&str) -> String {
    move |id| g.set_name(id)
}

#[test]
fn reports_match() -> TestResult {
    let g = g()?;
    let gold = golden("reports.json")?;
    let demo: Vec<CharacterState> = field(&gold, "demo")?;
    let extra: Vec<CharacterState> = field(&gold, "extraStates")?;
    let strict: VerdictThresholds = field(&golden("scores.json")?, "strict")?;
    let custom: BTreeMap<String, CustomBuildOverride> = field(&golden("builds.json")?, "customInput")?;
    let base = base_builds(g);
    let customs = resolve_all(g, &custom);
    let set_name = set_name_of(g);
    let t = &g.roll_table;

    // La démo embarquée est celle du TypeScript (seule la date diffère).
    let strip_date = |v: &[CharacterState]| -> Vec<CharacterState> { v.iter().map(|c| CharacterState { updated_at: String::new(), ..c.clone() }).collect() };
    same("demo", &to_value(&strip_date(&demo))?, &to_value(&strip_date(&g.demo))?)?;

    let by_profile: BTreeMap<&str, &CharacterState> = demo.iter().map(|c| (c.profile_id.as_str(), c)).collect();
    let mut cases = Vec::new();
    for b in &base {
        cases.push(ReportCase {
            profile_id: b.profile_id.clone(),
            state: None,
            custom: false,
            report: analyze_character(b, None, t, &set_name, &DEFAULT_VERDICT_THRESHOLDS),
        });
    }
    for b in &base {
        if let Some(s) = by_profile.get(b.profile_id.as_str()) {
            let report = analyze_character(b, Some(s), t, &set_name, &DEFAULT_VERDICT_THRESHOLDS);
            cases.push(ReportCase { profile_id: b.profile_id.clone(), state: Some((*s).clone()), custom: false, report });
        }
    }
    for s in &extra {
        let report = analyze_character(build_of(&base, &s.profile_id)?, Some(s), t, &set_name, &strict);
        cases.push(ReportCase { profile_id: s.profile_id.clone(), state: Some(s.clone()), custom: false, report });
    }
    for b in customs.iter().filter(|b| custom.contains_key(&b.profile_id)) {
        let s = by_profile.get(b.profile_id.as_str()).copied();
        let report = analyze_character(b, s, t, &set_name, &DEFAULT_VERDICT_THRESHOLDS);
        cases.push(ReportCase { profile_id: b.profile_id.clone(), state: s.cloned(), custom: true, report });
    }
    let actual: Vec<Value> = cases
        .iter()
        .map(|c| {
            let mut v = serde_json::json!({ "profileId": c.profile_id, "state": to_value(&c.state)?, "report": to_value(&c.report)? });
            if c.custom {
                v["custom"] = Value::Bool(true);
            }
            Ok(v)
        })
        .collect::<Result<_, String>>()?;
    same("reports", &gold["reports"], &Value::Array(actual))
}

#[test]
fn planning_matches() -> TestResult {
    let g = g()?;
    let gold = golden("planning.json")?;
    let reports = golden("reports.json")?;
    let demo: Vec<CharacterState> = field(&reports, "demo")?;
    let extra: Vec<CharacterState> = field(&reports, "extraStates")?;
    let base = base_builds(g);
    let set_name = set_name_of(g);
    let t = &g.roll_table;

    // Object.fromEntries : la dernière valeur gagne ; clés numériques parcourues dans l'ordre croissant.
    let states: BTreeMap<String, CharacterState> = demo.iter().chain(&extra).map(|c| (c.profile_id.clone(), c.clone())).collect();
    let report_of =
        |id: &str| -> Result<GapReport, String> { Ok(analyze_character(build_of(&base, id)?, states.get(id), t, &set_name, &DEFAULT_VERDICT_THRESHOLDS)) };

    let owned: Vec<(&ResolvedBuild, &CharacterState, GapReport)> =
        states.iter().map(|(id, s)| Ok((build_of(&base, id)?, s, report_of(id)?))).collect::<Result<_, String>>()?;
    let entries: Vec<FarmEntry<'_>> = owned.iter().map(|(b, s, r)| FarmEntry { build: b, state: Some(s), report: r }).collect();
    same("farm", &gold["farm"], &to_value(&rank_farm_targets(&entries))?)?;

    let info = |id: &str| -> PlannerMemberInfo {
        let b = base.iter().find(|x| x.profile_id == id);
        PlannerMemberInfo {
            role: b.and_then(|b| b.role),
            light_cones: b.map(|b| b.light_cones.clone()).unwrap_or_default(),
            equipped_cone_id: states.get(id).and_then(|s| s.light_cone.as_ref()).map(|l| l.id.clone()),
            completion: if states.contains_key(id) { report_of(id).ok().and_then(|r| r.completion.overall) } else { None },
        }
    };
    same("combos", &gold["combos"], &to_value(&rank_team_combos(&g.teams, 3, &info))?)?;
    same("combos2", &gold["combos2"], &to_value(&rank_team_combos(&g.teams, 2, &|_| PlannerMemberInfo::default()))?)?;

    let relics: Vec<Relic> = field(&golden("scores.json")?, "relics")?;
    let targets: Vec<Option<String>> = field(&gold, "targets")?;
    let mut drops = Vec::new();
    for (ri, relic) in relics.iter().enumerate() {
        for target in &targets {
            let opts = CrossBoxOptions {
                include_unknown_sets: ri % 2 == 0,
                active_options: [("1407".to_owned(), "poet".to_owned())].into_iter().collect(),
                ..CrossBoxOptions::default()
            };
            let tb = match target {
                Some(id) => Some(build_of(&base, id)?),
                None => None,
            };
            let diag = diagnose_drop(relic, tb, &base, t, &opts);
            drops.push(serde_json::json!({ "relic": ri, "target": target, "diag": to_value(&diag)? }));
        }
    }
    same("drops", &gold["drops"], &Value::Array(drops))
}

/// Le comparateur lui-même : un écart de nombre, de chaîne ou de longueur doit être signalé.
#[test]
fn comparator_detects_differences() {
    let a = serde_json::json!({ "x": 1.0, "s": "VIT", "l": [1, 2], "n": null });
    assert!(same("ok", &a, &serde_json::json!({ "x": 1.0 + 1e-12, "s": "VIT", "l": [1, 2] })).is_ok());
    assert!(same("num", &a, &serde_json::json!({ "x": 1.001, "s": "VIT", "l": [1, 2] })).is_err());
    assert!(same("str", &a, &serde_json::json!({ "x": 1.0, "s": "VIT ", "l": [1, 2] })).is_err());
    assert!(same("len", &a, &serde_json::json!({ "x": 1.0, "s": "VIT", "l": [1] })).is_err());
    assert!(same("key", &a, &serde_json::json!({ "x": 1.0, "s": "VIT", "l": [1, 2], "extra": 0 })).is_err());
}

#[test]
fn imports_match() -> TestResult {
    use hsr_core::account::AccountState;
    use hsr_core::format::fmt_stat_value;
    use hsr_core::import::mihomo;
    use hsr_core::search::normalize;
    use hsr_core::stats::RelicStatKey;

    let g = g()?;
    let gold = golden("imports.json")?;
    let now: String = field(&gold, "now")?;
    let result = mihomo::parse(&gold["mihomoFixture"], g, &now).map_err(|e| e.to_string())?;
    same("mihomo", &gold["mihomo"], &to_value(&result)?)?;

    // Fusion : identique à l'appli web, plus `statsAt` (champ du bureau) retiré avant comparaison.
    let mut merged: AccountState = field(&gold, "before")?;
    mihomo::merge_showcase(&mut merged, &result, &now);
    for c in merged.characters.values() {
        if c.stats_at.as_deref() != Some(now.as_str()) {
            return Err(format!("statsAt manquant pour {}", c.profile_id));
        }
    }
    merged.characters.values_mut().for_each(|c| c.stats_at = None);
    same("merged", &gold["merged"], &to_value(&merged)?)?;

    let mut fmt = Vec::new();
    for s in gold["fmt"].as_array().ok_or("fmt")? {
        let stat: RelicStatKey = field(s, "stat")?;
        let value: f64 = field(s, "value")?;
        fmt.push(serde_json::json!({ "stat": stat, "value": value, "text": fmt_stat_value(stat, value) }));
    }
    same("fmt", &gold["fmt"], &Value::Array(fmt))?;

    let search: Vec<Value> = gold["search"]
        .as_array()
        .ok_or("search")?
        .iter()
        .map(|s| {
            let input = s["input"].as_str().unwrap_or_default();
            serde_json::json!({ "input": input, "normalized": normalize(input) })
        })
        .collect();
    same("search", &gold["search"], &Value::Array(search))?;

    let ids: Vec<&str> = g.box_profiles.iter().map(|b| b.id.as_str()).collect();
    same("box", &gold["box"], &to_value(&ids)?)
}

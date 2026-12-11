//! Vitrine en jeu via l'API Mihomo `sr_info_parsed` (8 personnages au plus), port de
//! `src/import/mihomoAdapter.ts` (vérifié par les tests de parité).
//!
//! Lecture lâche, sortie stricte : seuls les champs utiles sont lus, puis chaque perso repasse par les bornes
//! du compte. Les valeurs en % de l'API sont des fractions (0.0648), converties en unités d'affichage (6.48).

use std::collections::BTreeMap;

use indexmap::IndexMap;
use serde_json::{Map, Value};

use super::{ImportError, ImportResult, ImportSkip, Player, coerce_string, int_in, opt_num, req_num};
use crate::account::{is_cone_id, validate_relic};
use crate::data::GameData;
use crate::jsnum::{js_num, round_to};
use crate::stats::{CharStatKey, RelicStatKey, SubstatKey};
use crate::types::{CharacterSource, CharacterState, EquippedLightCone, Relic, SubstatLine, TraceKey};

pub const MIHOMO_HOST: &str = "api.mihomo.me";
/// Nombre maximal de persos lus dans une réponse (la vitrine en montre 8).
const MAX_CHARACTERS: usize = 20;

/// URL de la vitrine d'un UID. `None` si l'UID n'a pas 9 ou 10 chiffres : rien d'autre ne part sur le réseau.
pub fn showcase_url(uid: &str) -> Option<String> {
    crate::account::is_uid(uid).then(|| format!("https://{MIHOMO_HOST}/sr_info_parsed/{uid}?lang=fr"))
}

/// Champs `field` de l'API -> stats du perso.
fn map_field(field: &str) -> Option<CharStatKey> {
    Some(match field {
        "hp" => CharStatKey::hp,
        "atk" => CharStatKey::atk,
        "def" => CharStatKey::def,
        "spd" => CharStatKey::spd,
        "crit_rate" => CharStatKey::critRate,
        "crit_dmg" => CharStatKey::critDmg,
        "break_dmg" => CharStatKey::breakEffect,
        "effect_hit" => CharStatKey::effectHit,
        "effect_res" => CharStatKey::effectRes,
        "sp_rate" => CharStatKey::energyRegen,
        "heal_rate" => CharStatKey::healBoost,
        f if f.to_lowercase().contains("elation") => CharStatKey::elation,
        _ => return None,
    })
}

/// Types de compétence de l'API -> traces. Types inconnus ignorés (saisie manuelle possible).
pub fn map_skill_type(t: Option<&str>) -> Option<TraceKey> {
    let t = t?.to_lowercase();
    match t.as_str() {
        "normal" => Some(TraceKey::Basic),
        "bpskill" => Some(TraceKey::Skill),
        "ultra" => Some(TraceKey::Ultimate),
        "talent" => Some(TraceKey::Talent),
        _ if t.contains("servant") || t.contains("memosprite") => {
            Some(if t.contains("talent") || t.contains("passive") { TraceKey::MemoTalent } else { TraceKey::MemoSkill })
        }
        _ if t.contains("elation") => Some(TraceKey::ElationSkill),
        _ => None,
    }
}

fn to_display(stat: &str, v: f64) -> f64 {
    if RelicStatKey::from_key(stat).is_some_and(RelicStatKey::is_percent) { v * 100.0 } else { v }
}

struct Affix {
    kind: String,
    value: f64,
}

fn affix(v: &Value) -> Option<Affix> {
    let o = v.as_object()?;
    Some(Affix { kind: o.get("type")?.as_str()?.to_owned(), value: o.get("value")?.as_f64()? })
}

struct RawRelic {
    id: String,
    set_id: String,
    level: f64,
    rarity: f64,
    main: Affix,
    subs: Vec<Affix>,
}

fn raw_relic(v: &Value) -> Option<RawRelic> {
    let o = v.as_object()?;
    let subs = match o.get("sub_affix") {
        None => Vec::new(),
        Some(a) => a.as_array()?.iter().map(affix).collect::<Option<Vec<_>>>()?,
    };
    Some(RawRelic {
        id: coerce_string(o.get("id"))?,
        set_id: coerce_string(o.get("set_id"))?,
        level: req_num(o, "level").ok()?,
        rarity: req_num(o, "rarity").ok()?,
        main: affix(o.get("main_affix")?)?,
        subs,
    })
}

struct Stat {
    field: String,
    value: f64,
}

fn stat(v: &Value) -> Option<Stat> {
    let o = v.as_object()?;
    if o.get("percent").is_some_and(|p| !p.is_boolean()) {
        return None;
    }
    Some(Stat { field: o.get("field")?.as_str()?.to_owned(), value: o.get("value")?.as_f64()? })
}

struct Skill {
    level: f64,
    kind: Option<String>,
}

fn skill(v: &Value) -> Option<Skill> {
    let o = v.as_object()?;
    coerce_string(o.get("id"))?;
    let kind = match o.get("type") {
        None => None,
        Some(t) => Some(t.as_str()?.to_owned()),
    };
    Some(Skill { level: req_num(o, "level").ok()?, kind })
}

struct RawLightCone {
    id: String,
    rank: f64,
    level: Option<f64>,
}

struct RawCharacter {
    id: String,
    level: Option<f64>,
    rank: Option<f64>,
    light_cone: Option<RawLightCone>,
    relics: Vec<RawRelic>,
    attributes: Vec<Stat>,
    additions: Vec<Stat>,
    skills: Vec<Skill>,
}

/// Tableau facultatif (`z.array(x).default([])`) : absent = vide, mais un élément illisible rend tout illisible.
fn list<T>(o: &Map<String, Value>, key: &str, f: impl Fn(&Value) -> Option<T>) -> Option<Vec<T>> {
    match o.get(key) {
        None => Some(Vec::new()),
        Some(v) => v.as_array()?.iter().map(f).collect(),
    }
}

fn raw_character(v: &Value) -> Option<RawCharacter> {
    let o = v.as_object()?;
    let light_cone = match o.get("light_cone") {
        None | Some(Value::Null) => None,
        Some(lc) => {
            let lo = lc.as_object()?;
            Some(RawLightCone { id: coerce_string(lo.get("id"))?, rank: req_num(lo, "rank").ok()?, level: opt_num(lo, "level").ok()? })
        }
    };
    Some(RawCharacter {
        id: coerce_string(o.get("id"))?,
        level: opt_num(o, "level").ok()?,
        rank: opt_num(o, "rank").ok()?,
        light_cone,
        relics: list(o, "relics", raw_relic)?,
        attributes: list(o, "attributes", stat)?,
        additions: list(o, "additions", stat)?,
        skills: list(o, "skills", skill)?,
    })
}

fn truthy(v: Option<f64>) -> Option<f64> {
    v.filter(|x| *x != 0.0 && !x.is_nan())
}

/// Convertit un perso lu en état validé, ou renvoie le chemin du premier champ hors bornes (ordre du schéma).
fn to_state(ch: &RawCharacter, profile_id: &str, relics: BTreeMap<crate::stats::RelicSlot, Relic>, now: &str) -> Result<CharacterState, String> {
    let level = match truthy(ch.level) {
        Some(l) => Some(int_in(l, 1, 80).ok_or("level")?),
        None => None,
    };
    let eidolon = match ch.rank {
        Some(r) => Some(int_in(r, 0, 6).ok_or("eidolon")?),
        None => None,
    };
    let light_cone = match &ch.light_cone {
        Some(lc) => {
            if !is_cone_id(&lc.id) {
                return Err("lightCone.id".into());
            }
            let superimposition = int_in(lc.rank, 1, 5).ok_or("lightCone.superimposition")?;
            let level = match truthy(lc.level) {
                Some(l) => Some(int_in(l, 1, 80).ok_or("lightCone.level")?),
                None => None,
            };
            Some(EquippedLightCone { id: lc.id.clone(), superimposition, level })
        }
        None => None,
    };
    for (slot, r) in &relics {
        validate_relic(&format!("relics.{}", slot.key()), r, Some(*slot))?;
    }

    // Stats totales : base + bonus, arrondies à 2 décimales à chaque ajout (comme l'appli web).
    let mut totals: IndexMap<CharStatKey, f64> = IndexMap::new();
    for s in ch.attributes.iter().chain(&ch.additions) {
        let Some(key) = map_field(&s.field) else { continue };
        let v = if key.is_percent() { s.value * 100.0 } else { s.value };
        let t = totals.entry(key).or_insert(0.0);
        *t = round_to(*t + v, 2);
    }
    for (k, v) in &totals {
        if !(v.is_finite() && (0.0..=1_000_000.0).contains(v)) {
            return Err(format!("stats.{}", k.key()));
        }
    }

    // Traces : première occurrence de chaque type.
    let mut traces: IndexMap<TraceKey, f64> = IndexMap::new();
    for sk in &ch.skills {
        if let Some(key) = map_skill_type(sk.kind.as_deref()) {
            traces.entry(key).or_insert(sk.level.trunc());
        }
    }
    let mut trace_map = BTreeMap::new();
    for (k, v) in traces {
        trace_map.insert(k, int_in(v, 0, 15).ok_or_else(|| format!("traces.{}", k.key()))?);
    }

    Ok(CharacterState {
        profile_id: profile_id.to_owned(),
        level,
        eidolon,
        light_cone,
        relics,
        stats: totals.into_iter().collect(),
        traces: trace_map,
        active_set_option: None,
        source: CharacterSource::Mihomo,
        updated_at: now.to_owned(),
        stats_at: None,
    })
}

pub fn parse(input: &Value, g: &GameData, now: &str) -> Result<ImportResult, ImportError> {
    let invalid = || ImportError::new("Réponse Mihomo invalide : champs « player » / « characters » introuvables.");
    let o = input.as_object().ok_or_else(invalid)?;
    let p = o.get("player").and_then(Value::as_object).ok_or_else(invalid)?;
    let uid = coerce_string(p.get("uid")).ok_or_else(invalid)?;
    let nickname = p.get("nickname").and_then(Value::as_str).ok_or_else(invalid)?.to_owned();
    let player_level = opt_num(p, "level").map_err(|()| invalid())?;
    let characters = o.get("characters").and_then(Value::as_array).ok_or_else(invalid)?;

    let mut result = ImportResult {
        source: "mihomo".to_owned(),
        characters: Vec::new(),
        skipped: Vec::new(),
        warnings: Vec::new(),
        player: Some(Player { uid, nickname, level: truthy(player_level) }),
    };

    for raw in characters.iter().take(MAX_CHARACTERS) {
        let Some(ch) = raw_character(raw) else {
            result.skipped.push(ImportSkip { id: "?".to_owned(), reason: "Personnage illisible".to_owned() });
            continue;
        };
        let Some(profile_id) = g.resolve_box_profile_id(&ch.id).map(str::to_owned) else {
            result.skipped.push(ImportSkip { id: ch.id.clone(), reason: "Hors de la box déclarée (non importé)".to_owned() });
            continue;
        };

        let mut relics = BTreeMap::new();
        for r in &ch.relics {
            if r.rarity != 5.0 {
                result.warnings.push(format!("{} : relique {} ignorée (rareté {}).", ch.id, r.id, js_num(r.rarity)));
                continue;
            }
            let slot = g.slot_from_relic_id(&r.id);
            let main = RelicStatKey::from_key(&r.main.kind);
            let (Some(slot), Some(main)) = (slot, main) else {
                result.warnings.push(format!("{} : relique {} ignorée (emplacement ou main stat inconnus).", ch.id, r.id));
                continue;
            };
            let subs = r
                .subs
                .iter()
                .filter_map(|s| SubstatKey::from_key(&s.kind).map(|k| SubstatLine { stat: k, value: round_to(to_display(&s.kind, s.value), 4) }))
                .take(4)
                .collect();
            let level = r.level.trunc().clamp(0.0, 15.0) as u32;
            relics.insert(slot, Relic { set_id: r.set_id.clone(), slot, level, main, subs });
        }

        match to_state(&ch, &profile_id, relics, now) {
            Ok(state) => result.characters.push(state),
            Err(path) => result.skipped.push(ImportSkip { id: ch.id.clone(), reason: format!("Données hors bornes : {path}") }),
        }
    }
    Ok(result)
}

/// Fusionne une vitrine dans le compte. Seuls les persos présents sont mis à jour ; pour eux, les choix
/// locaux sont gardés (option de sets active, traces que l'API ne donne pas). `statsAt` (bureau) note la date
/// de lecture des stats totales.
pub fn merge_showcase(state: &mut crate::account::AccountState, result: &ImportResult, now: &str) {
    for incoming in &result.characters {
        let previous = state.characters.get(&incoming.profile_id);
        let mut next = incoming.clone();
        let mut traces = previous.map(|p| p.traces.clone()).unwrap_or_default();
        traces.extend(incoming.traces.iter().map(|(k, v)| (*k, *v)));
        next.traces = traces;
        if let Some(opt) = previous.and_then(|p| p.active_set_option.clone()).filter(|s| !s.is_empty()) {
            next.active_set_option = Some(opt);
        }
        next.stats_at = Some(now.to_owned());
        state.characters.insert(next.profile_id.clone(), next);
    }
    state.last_sync = Some(crate::account::LastSync {
        at: now.to_owned(),
        source: result.source.clone(),
        profile_ids: result.characters.iter().map(|c| c.profile_id.clone()).collect(),
    });
}

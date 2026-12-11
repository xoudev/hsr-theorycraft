//! Sauvegarde de l'optimiseur Fribbels (`fribbels-optimizer-save.json`).
//!
//! Format vérifié dans le code de l'optimiseur (`src/types/store.ts` HsrOptimizerSaveFormat,
//! `src/types/relic.ts`, `src/types/form.ts`, `src/lib/constants/constants.ts`) :
//!  - pièce : `id`, `part` (« Head », « Hands », « Body », « Feet », « PlanarSphere », « LinkRope »),
//!    `set` (nom anglais du set), `enhance` (niveau), `grade` (rareté), `main` { stat, value },
//!    `substats` [{ stat, value }] en unités d'affichage, `equippedBy` (ID du perso) ;
//!  - perso : `id`, `form` { characterLevel, characterEidolon, lightCone, lightConeLevel,
//!    lightConeSuperimposition }. Pas de traces dans ce format.

use std::collections::{BTreeMap, HashSet};

use serde_json::{Map, Value};

use super::inventory::{Ignored, InventoryImport, ScannedCharacter, plausible};
use super::scanner::{safe_owner, safe_uid};
use super::{ImportError, coerce_string, int_in};
use crate::account::{InventoryRelic, MAX_INVENTORY_RELICS, is_cone_id};
use crate::data::GameData;
use crate::stats::{RelicSlot, RelicStatKey};
use crate::types::{EquippedLightCone, Relic, SubstatLine};

fn slot_of(s: &str) -> Option<RelicSlot> {
    Some(match s {
        "Head" => RelicSlot::Head,
        "Hands" => RelicSlot::Hand,
        "Body" => RelicSlot::Body,
        "Feet" => RelicSlot::Foot,
        "PlanarSphere" => RelicSlot::Neck,
        "LinkRope" => RelicSlot::Object,
        _ => return None,
    })
}

/// Noms de stats de l'optimiseur (`Stats` dans constants.ts) -> clés du jeu.
fn stat_of(name: &str) -> Option<RelicStatKey> {
    use RelicStatKey::*;
    Some(match name {
        "HP" => HPDelta,
        "ATK" => AttackDelta,
        "DEF" => DefenceDelta,
        "HP%" => HPAddedRatio,
        "ATK%" => AttackAddedRatio,
        "DEF%" => DefenceAddedRatio,
        "SPD" => SpeedDelta,
        "CRIT Rate" => CriticalChanceBase,
        "CRIT DMG" => CriticalDamageBase,
        "Effect Hit Rate" => StatusProbabilityBase,
        "Effect RES" => StatusResistanceBase,
        "Break Effect" => BreakDamageAddedRatioBase,
        "Energy Regeneration Rate" => SPRatioBase,
        "Outgoing Healing Boost" => HealRatioBase,
        "Physical DMG Boost" => PhysicalAddedRatio,
        "Fire DMG Boost" => FireAddedRatio,
        "Ice DMG Boost" => IceAddedRatio,
        "Lightning DMG Boost" => ThunderAddedRatio,
        "Wind DMG Boost" => WindAddedRatio,
        "Quantum DMG Boost" => QuantumAddedRatio,
        "Imaginary DMG Boost" => ImaginaryAddedRatio,
        _ => return None,
    })
}

fn read_relic(o: &Map<String, Value>, g: &GameData) -> Result<Relic, bool> {
    let grade = o.get("grade").and_then(Value::as_f64).ok_or(false)?;
    if grade != 5.0 {
        return Err(true);
    }
    let slot = o.get("part").and_then(Value::as_str).and_then(slot_of).ok_or(false)?;
    let set_id = o.get("set").and_then(Value::as_str).and_then(|n| g.set_id_from_english_name(n)).ok_or(false)?.to_owned();
    let level = o.get("enhance").and_then(Value::as_f64).and_then(|l| int_in(l, 0, 15)).ok_or(false)?;
    let main = o.get("main").and_then(Value::as_object).and_then(|m| m.get("stat")?.as_str()).and_then(stat_of).ok_or(false)?;
    let subs = o
        .get("substats")
        .and_then(Value::as_array)
        .ok_or(false)?
        .iter()
        .map(|s| {
            let so = s.as_object()?;
            let stat = stat_of(so.get("stat")?.as_str()?)?.as_substat()?;
            Some(SubstatLine { stat, value: so.get("value")?.as_f64()? })
        })
        .collect::<Option<Vec<_>>>()
        .ok_or(false)?;
    Ok(Relic { set_id, slot, level, main, subs })
}

pub fn parse(v: &Value, g: &GameData) -> Result<InventoryImport, ImportError> {
    let o = v.as_object().ok_or_else(|| ImportError::new("Sauvegarde Fribbels illisible."))?;
    let relics_raw =
        o.get("relics").and_then(Value::as_array).ok_or_else(|| ImportError::new("Sauvegarde Fribbels illisible : liste « relics » introuvable."))?;
    let mut warnings = Vec::new();
    let mut ignored = Ignored::default();
    let mut relics: Vec<InventoryRelic> = Vec::new();
    let mut seen = HashSet::new();
    for (i, raw) in relics_raw.iter().enumerate() {
        let Some(ro) = raw.as_object() else {
            ignored.unreadable += 1;
            continue;
        };
        let relic = match read_relic(ro, g) {
            Ok(r) => r,
            Err(true) => {
                ignored.low_rarity += 1;
                continue;
            }
            Err(false) => {
                ignored.unreadable += 1;
                continue;
            }
        };
        if !plausible(&relic, g) {
            ignored.impossible += 1;
            continue;
        }
        if relics.len() >= MAX_INVENTORY_RELICS {
            ignored.over_limit += 1;
            continue;
        }
        let mut uid = safe_uid(coerce_string(ro.get("id")), i, "fribbels");
        if !seen.insert(uid.clone()) {
            uid = format!("fribbels-{i}");
            seen.insert(uid.clone());
        }
        relics.push(InventoryRelic { uid, relic, equipped_by: safe_owner(coerce_string(ro.get("equippedBy"))), lock: false, discard: false });
    }
    ignored.into_warnings(&mut warnings);
    warnings.push("Ce format ne contient pas les traces : celles déjà connues sont gardées.".to_owned());

    let mut characters = Vec::new();
    let mut done = HashSet::new();
    let mut outside = 0usize;
    for raw in o.get("characters").and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default() {
        let Some(co) = raw.as_object() else { continue };
        let Some(raw_id) = coerce_string(co.get("id")) else { continue };
        let Some(profile_id) = g.resolve_box_profile_id(&raw_id).map(str::to_owned) else {
            outside += 1;
            continue;
        };
        if !done.insert(profile_id.clone()) {
            continue;
        }
        let form = co.get("form").and_then(Value::as_object);
        let num = |k: &str| form.and_then(|f| f.get(k)).and_then(Value::as_f64);
        let light_cone = form.and_then(|f| coerce_string(f.get("lightCone"))).filter(|id| is_cone_id(id)).and_then(|id| {
            let superimposition = num("lightConeSuperimposition").and_then(|s| int_in(s, 1, 5))?;
            Some(EquippedLightCone { id, superimposition, level: num("lightConeLevel").and_then(|l| int_in(l, 1, 80)) })
        });
        let mut worn = BTreeMap::new();
        for r in relics.iter().filter(|r| r.equipped_by.as_deref().and_then(|l| g.resolve_box_profile_id(l)) == Some(profile_id.as_str())) {
            worn.entry(r.relic.slot).or_insert_with(|| r.relic.clone());
        }
        characters.push(ScannedCharacter {
            profile_id,
            level: num("characterLevel").and_then(|l| int_in(l, 1, 80)),
            eidolon: num("characterEidolon").and_then(|e| int_in(e, 0, 6)),
            light_cone,
            relics: worn,
            traces: BTreeMap::new(),
        });
    }
    if outside > 0 {
        warnings.push(format!(
            "{outside} perso{} hors de ta box non importé{} (leurs pièces restent dans la consigne).",
            if outside > 1 { "s" } else { "" },
            if outside > 1 { "s" } else { "" }
        ));
    }
    Ok(InventoryImport { source: "fribbels".to_owned(), label: "Optimiseur Fribbels".to_owned(), uid: None, characters, relics, warnings })
}

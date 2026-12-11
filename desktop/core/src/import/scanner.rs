//! Scans d'inventaire de Reliquary Archiver et de HSR-Scanner (format « v4 » de l'optimiseur Fribbels).
//!
//! Format vérifié dans le code des deux outils (`src/export/fribbels/models.rs` et `utils.rs` de
//! Reliquary Archiver, `src/services/scanner/scanner.py` et `sample_output.json` de HSR-Scanner) :
//!  - pièce : `set_id`, `name` (nom anglais du set), `slot` (« Head », « Hands », « Body », « Feet »,
//!    « Planar Sphere », « Link Rope »), `rarity`, `level`, `mainstat`, `substats` [{ key, value }],
//!    `location` (ID du perso qui la porte, vide sinon), `lock`, `discard`, `_uid` ;
//!  - valeurs en unités d'affichage (6.48 = 6,48 %), sous-stats en % suffixées par « _ » ;
//!  - perso : `id`, `level`, `eidolon`, `skills` { basic, skill, ult, talent, elation? }, `memosprite`
//!    { skill, talent }? ; cône : `id`, `level`, `superimposition`, `location`.

use std::collections::{BTreeMap, HashSet};

use serde_json::{Map, Value};

use super::inventory::{Ignored, InventoryImport, ScannedCharacter, plausible};
use super::{ImportError, coerce_string, int_in};
use crate::account::{InventoryRelic, MAX_INVENTORY_RELICS, is_cone_id, is_set_id, is_uid};
use crate::data::GameData;
use crate::stats::{RelicSlot, RelicStatKey, SubstatKey};
use crate::types::{EquippedLightCone, Relic, SubstatLine, TraceKey};

/// Seule version du format vérifiée dans le code source des outils.
const VERIFIED_VERSION: f64 = 4.0;

fn slot_of(s: &str) -> Option<RelicSlot> {
    Some(match s {
        "Head" => RelicSlot::Head,
        "Hands" => RelicSlot::Hand,
        "Body" => RelicSlot::Body,
        "Feet" => RelicSlot::Foot,
        "Planar Sphere" => RelicSlot::Neck,
        "Link Rope" => RelicSlot::Object,
        _ => return None,
    })
}

/// Stat principale : « HP » et « ATK » sont plates sur la tête et les mains, en % ailleurs.
fn main_of(name: &str, slot: RelicSlot) -> Option<RelicStatKey> {
    use RelicStatKey::*;
    let flat_slot = matches!(slot, RelicSlot::Head | RelicSlot::Hand);
    Some(match name {
        "HP" if flat_slot => HPDelta,
        "ATK" if flat_slot => AttackDelta,
        "HP" => HPAddedRatio,
        "ATK" => AttackAddedRatio,
        "DEF" => DefenceAddedRatio,
        "SPD" => SpeedDelta,
        "CRIT Rate" => CriticalChanceBase,
        "CRIT DMG" => CriticalDamageBase,
        "Effect Hit Rate" => StatusProbabilityBase,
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

fn sub_of(key: &str) -> Option<SubstatKey> {
    use SubstatKey::*;
    Some(match key {
        "HP" => HPDelta,
        "ATK" => AttackDelta,
        "DEF" => DefenceDelta,
        "HP_" => HPAddedRatio,
        "ATK_" => AttackAddedRatio,
        "DEF_" => DefenceAddedRatio,
        "SPD" => SpeedDelta,
        "CRIT Rate_" => CriticalChanceBase,
        "CRIT DMG_" => CriticalDamageBase,
        "Effect Hit Rate_" => StatusProbabilityBase,
        "Effect RES_" => StatusResistanceBase,
        "Break Effect_" => BreakDamageAddedRatioBase,
        _ => return None,
    })
}

/// Identifiant de pièce sûr à stocker ; sinon un identifiant de remplacement stable dans le fichier.
pub(crate) fn safe_uid(raw: Option<String>, index: usize, prefix: &str) -> String {
    raw.filter(|u| (1..=64).contains(&u.len()) && u.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
        .unwrap_or_else(|| format!("{prefix}-{index}"))
}

/// Emplacement d'un perso porteur : ID numérique à 4 ou 5 chiffres, sinon ignoré.
pub(crate) fn safe_owner(raw: Option<String>) -> Option<String> {
    raw.filter(|l| (4..=5).contains(&l.len()) && l.bytes().all(|b| b.is_ascii_digit()))
}

fn read_relic(o: &Map<String, Value>, g: &GameData) -> Result<Relic, bool> {
    // Err(true) = rareté trop basse, Err(false) = illisible.
    let rarity = o.get("rarity").and_then(Value::as_f64).ok_or(false)?;
    if rarity != 5.0 {
        return Err(true);
    }
    let slot = o.get("slot").and_then(Value::as_str).and_then(slot_of).ok_or(false)?;
    let set_id = coerce_string(o.get("set_id"))
        .filter(|s| is_set_id(s))
        .or_else(|| o.get("name").and_then(Value::as_str).and_then(|n| g.set_id_from_english_name(n)).map(str::to_owned))
        .ok_or(false)?;
    let level = o.get("level").and_then(Value::as_f64).and_then(|l| int_in(l, 0, 15)).ok_or(false)?;
    let main = o.get("mainstat").and_then(Value::as_str).and_then(|m| main_of(m, slot)).ok_or(false)?;
    let subs = o
        .get("substats")
        .and_then(Value::as_array)
        .ok_or(false)?
        .iter()
        .map(|s| {
            let so = s.as_object()?;
            Some(SubstatLine { stat: sub_of(so.get("key")?.as_str()?)?, value: so.get("value")?.as_f64()? })
        })
        .collect::<Option<Vec<_>>>()
        .ok_or(false)?;
    Ok(Relic { set_id, slot, level, main, subs })
}

fn read_traces(o: &Map<String, Value>) -> BTreeMap<TraceKey, u32> {
    let mut out = BTreeMap::new();
    let mut put = |key: TraceKey, v: Option<&Value>| {
        if let Some(n) = v.and_then(Value::as_f64).and_then(|n| int_in(n, 0, 15)) {
            out.insert(key, n);
        }
    };
    if let Some(s) = o.get("skills").and_then(Value::as_object) {
        put(TraceKey::Basic, s.get("basic"));
        put(TraceKey::Skill, s.get("skill"));
        put(TraceKey::Ultimate, s.get("ult"));
        put(TraceKey::Talent, s.get("talent"));
        put(TraceKey::ElationSkill, s.get("elation"));
    }
    if let Some(m) = o.get("memosprite").and_then(Value::as_object) {
        put(TraceKey::MemoSkill, m.get("skill"));
        put(TraceKey::MemoTalent, m.get("talent"));
    }
    out
}

pub fn parse(v: &Value, g: &GameData) -> Result<InventoryImport, ImportError> {
    let o = v.as_object().ok_or_else(|| ImportError::new("Scan de reliques illisible."))?;
    let source = match o.get("source").and_then(Value::as_str) {
        Some("HSR-Scanner") => ("HSR-Scanner", "HSR-Scanner"),
        _ => ("reliquary_archiver", "Reliquary Archiver"),
    };
    let relics_raw = o.get("relics").and_then(Value::as_array).ok_or_else(|| ImportError::new("Scan de reliques illisible : liste « relics » introuvable."))?;
    let mut warnings = Vec::new();
    match o.get("version").and_then(Value::as_f64) {
        Some(VERIFIED_VERSION) => {}
        Some(other) => warnings.push(format!("Format version {} : seule la version 4 a été vérifiée, import au mieux.", crate::jsnum::js_num(other))),
        None => warnings.push("Version du format absente : import au mieux.".to_owned()),
    }
    let uid = o.get("metadata").and_then(Value::as_object).and_then(|m| coerce_string(m.get("uid"))).filter(|u| is_uid(u));

    let mut ignored = Ignored::default();
    let mut relics = Vec::new();
    let mut seen_uids = HashSet::new();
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
        let mut uid = safe_uid(coerce_string(ro.get("_uid")), i, "scan");
        if !seen_uids.insert(uid.clone()) {
            uid = format!("scan-{i}");
            seen_uids.insert(uid.clone());
        }
        relics.push(InventoryRelic {
            uid,
            relic,
            equipped_by: safe_owner(coerce_string(ro.get("location"))),
            lock: ro.get("lock").and_then(Value::as_bool).unwrap_or(false),
            discard: ro.get("discard").and_then(Value::as_bool).unwrap_or(false),
        });
    }
    ignored.into_warnings(&mut warnings);

    // ---- persos de la box : niveau, éidolon, traces, cône et pièces portées
    let cones: Vec<&Map<String, Value>> =
        o.get("light_cones").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_object).collect()).unwrap_or_default();
    let mut characters = Vec::new();
    let mut outside = 0usize;
    let mut done = HashSet::new();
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
        let light_cone = cones.iter().find(|c| coerce_string(c.get("location")).as_deref() == Some(raw_id.as_str())).and_then(|c| {
            let id = coerce_string(c.get("id")).filter(|id| is_cone_id(id))?;
            let superimposition = c.get("superimposition").and_then(Value::as_f64).and_then(|s| int_in(s, 1, 5))?;
            let level = c.get("level").and_then(Value::as_f64).and_then(|l| int_in(l, 1, 80));
            Some(EquippedLightCone { id, superimposition, level })
        });
        let mut worn = BTreeMap::new();
        for r in relics.iter().filter(|r| r.equipped_by.as_deref().and_then(|l| g.resolve_box_profile_id(l)) == Some(profile_id.as_str())) {
            worn.entry(r.relic.slot).or_insert_with(|| r.relic.clone());
        }
        characters.push(ScannedCharacter {
            profile_id,
            level: co.get("level").and_then(Value::as_f64).and_then(|l| int_in(l, 1, 80)),
            eidolon: co.get("eidolon").and_then(Value::as_f64).and_then(|e| int_in(e, 0, 6)),
            light_cone,
            relics: worn,
            traces: read_traces(co),
        });
    }
    if outside > 0 {
        warnings.push(format!(
            "{outside} perso{} hors de ta box non importé{} (leurs pièces restent dans la consigne).",
            if outside > 1 { "s" } else { "" },
            if outside > 1 { "s" } else { "" }
        ));
    }

    Ok(InventoryImport { source: source.0.to_owned(), label: source.1.to_owned(), uid, characters, relics, warnings })
}

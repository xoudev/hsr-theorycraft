//! Imports d'inventaire, sauvegarde et stockage. Les fichiers d'exemple sont écrits à la main d'après les
//! formats vérifiés dans le code des outils (voir les en-têtes de `import/scanner.rs` et `import/fribbels.rs`).

use std::fs;
use std::path::PathBuf;

use hsr_core::account::{AccountState, iso_now, serialize_account, validate_account};
use hsr_core::data::game;
use hsr_core::import::inventory::merge_inventory;
use hsr_core::import::{Kind, Parsed, detect, parse_any, parse_json};
use hsr_core::stats::{RelicSlot, RelicStatKey, SubstatKey};
use hsr_core::storage::Store;
use hsr_core::types::TraceKey;
use serde_json::json;

type R = Result<(), String>;
const NOW: &str = "2026-01-02T03:04:05.000Z";

fn scan_fixture() -> serde_json::Value {
    json!({
        "source": "reliquary_archiver", "build": "v0.0.0", "version": 4,
        "metadata": { "uid": 700638156, "trailblazer": "Stelle" },
        "light_cones": [ { "id": "23040", "name": "x", "level": 80, "ascension": 6, "superimposition": 2, "location": "1407", "lock": true, "_uid": "1" } ],
        "relics": [
            { "set_id": "124", "name": "Poet of Mourning Collapse", "slot": "Head", "rarity": 5, "level": 15, "mainstat": "HP",
              "substats": [ { "key": "CRIT DMG_", "value": 12.96, "count": 2, "step": 2 }, { "key": "CRIT Rate_", "value": 6.48 }, { "key": "SPD", "value": 2.3 }, { "key": "HP_", "value": 4.32 } ],
              "location": "1407", "lock": true, "discard": false, "_uid": "1001" },
            { "set_id": "124", "name": "Poet of Mourning Collapse", "slot": "Body", "rarity": 5, "level": 12, "mainstat": "CRIT Rate",
              "substats": [ { "key": "HP_", "value": 8.64 }, { "key": "CRIT DMG_", "value": 5.184 }, { "key": "ATK", "value": 19.05 } ],
              "location": "", "lock": false, "discard": true, "_uid": "1002" },
            { "set_id": "", "name": "Poet of Mourning Collapse", "slot": "Link Rope", "rarity": 5, "level": 0, "mainstat": "HP",
              "substats": [ { "key": "SPD", "value": 2 } ], "location": "", "lock": false, "discard": false, "_uid": "1003" },
            { "set_id": "124", "slot": "Feet", "rarity": 4, "level": 0, "mainstat": "SPD", "substats": [], "location": "", "_uid": "1004" },
            { "set_id": "124", "slot": "Feet", "rarity": 5, "level": 0, "mainstat": "CRIT DMG", "substats": [], "location": "", "_uid": "1005" },
            { "set_id": "124", "slot": "Feet", "rarity": 5, "level": 3, "mainstat": "SPD", "substats": [ { "key": "SPD", "value": 2 } ], "location": "", "_uid": "1006" },
            { "set_id": "124", "slot": "Hands", "rarity": 5, "level": 0, "mainstat": "ATK", "substats": [ { "key": "Bogus_", "value": 1 } ], "location": "", "_uid": "../../etc" }
        ],
        "characters": [
            { "id": "1407", "name": "Castorice", "path": "Remembrance", "level": 80, "ascension": 6, "eidolon": 1,
              "skills": { "basic": 6, "skill": 10, "ult": 10, "talent": 10 }, "traces": {}, "memosprite": { "skill": 6, "talent": 6 }, "ability_version": 0 },
            { "id": "1310", "name": "Hors box", "level": 80, "eidolon": 0, "skills": { "basic": 1, "skill": 1, "ult": 1, "talent": 1 } }
        ]
    })
}

#[test]
fn reliquary_scan_is_read_and_merged() -> R {
    let g = game().map_err(|e| e.to_string())?;
    let v = scan_fixture();
    assert_eq!(detect(&v), Some(Kind::Scanner));
    let Parsed::Inventory(imp) = parse_any(&v.to_string(), g, NOW).map_err(|e| e.to_string())? else { return Err("pas un inventaire".into()) };

    assert_eq!(imp.uid.as_deref(), Some("700638156"));
    // 1001, 1002 et 1003 (set retrouvé par son nom anglais) gardées ; 4★, stat principale impossible,
    // sous-stat identique à la principale et clé inconnue écartées.
    let uids: Vec<&str> = imp.relics.iter().map(|r| r.uid.as_str()).collect();
    assert_eq!(uids, ["1001", "1002", "1003"]);
    assert_eq!(imp.relics[2].relic.set_id, "124");
    assert_eq!(imp.relics[0].relic.main, RelicStatKey::HPDelta);
    assert_eq!(imp.relics[2].relic.main, RelicStatKey::HPAddedRatio);
    assert_eq!(imp.relics[1].relic.subs[2].stat, SubstatKey::AttackDelta);
    assert!(imp.relics[1].discard);
    assert!(imp.warnings.iter().any(|w| w.contains("sous 5★")), "{:?}", imp.warnings);
    assert!(imp.warnings.iter().any(|w| w.contains("impossible")), "{:?}", imp.warnings);
    assert!(imp.warnings.iter().any(|w| w.contains("hors de ta box")), "{:?}", imp.warnings);

    assert_eq!(imp.characters.len(), 1);
    let c = &imp.characters[0];
    assert_eq!(c.profile_id, "1407");
    assert_eq!(c.eidolon, Some(1));
    assert_eq!(c.light_cone.as_ref().map(|l| (l.id.as_str(), l.superimposition)), Some(("23040", 2)));
    assert_eq!(c.relics.keys().copied().collect::<Vec<_>>(), [RelicSlot::Head]);
    assert_eq!(c.traces.get(&TraceKey::Ultimate), Some(&10));
    assert_eq!(c.traces.get(&TraceKey::MemoTalent), Some(&6));

    // Fusion : pièces et traces remplacées, stats totales et option de sets gardées.
    let mut acc = AccountState::empty("700638156");
    let mut before = g.demo.iter().find(|d| d.profile_id == "1407").cloned().ok_or("démo 1407")?;
    before.active_set_option = Some("poet".into());
    let stats_before = before.stats.clone();
    acc.characters.insert("1407".into(), before);
    merge_inventory(&mut acc, &imp, NOW);
    let after = &acc.characters["1407"];
    assert_eq!(after.relics.len(), 1);
    assert_eq!(after.stats, stats_before);
    assert_eq!(after.active_set_option.as_deref(), Some("poet"));
    assert_eq!(acc.inventory.as_ref().map(|i| i.relics.len()), Some(3));
    validate_account(&acc, g)
}

#[test]
fn fribbels_save_is_read() -> R {
    let g = game().map_err(|e| e.to_string())?;
    let v = json!({
        "relics": [
            { "id": "5b4c9a7e-1111-4f00-9000-000000000001", "part": "PlanarSphere", "set": "Bone Collection's Serene Demesne", "enhance": 15, "grade": 5,
              "main": { "stat": "HP%", "value": 43.2 }, "substats": [ { "stat": "CRIT Rate", "value": 5.832 }, { "stat": "SPD", "value": 4.6 } ],
              "equippedBy": "1407", "weightScore": 0, "augmentedStats": {}, "previewSubstats": [], "initialRolls": 4 },
            { "id": "x2", "part": "Hands", "set": "Unknown Set", "enhance": 0, "grade": 5, "main": { "stat": "ATK", "value": 1 }, "substats": [] }
        ],
        "characters": [ { "id": "1407", "equipped": {}, "form": { "characterLevel": 80, "characterEidolon": 0, "lightCone": "23040", "lightConeLevel": 80, "lightConeSuperimposition": 1 } } ],
        "version": "3.0.0"
    });
    assert_eq!(detect(&v), Some(Kind::Fribbels));
    let Parsed::Inventory(imp) = parse_any(&v.to_string(), g, NOW).map_err(|e| e.to_string())? else { return Err("pas un inventaire".into()) };
    assert_eq!(imp.relics.len(), 1);
    assert_eq!(imp.relics[0].relic.set_id, "319");
    assert_eq!(imp.relics[0].relic.slot, RelicSlot::Neck);
    assert_eq!(imp.characters[0].relics.get(&RelicSlot::Neck).map(|r| r.level), Some(15));
    assert!(imp.characters[0].traces.is_empty());
    assert!(imp.warnings.iter().any(|w| w.contains("illisible")));
    Ok(())
}

#[test]
fn backup_round_trip_and_rejections() -> R {
    let g = game().map_err(|e| e.to_string())?;
    let mut acc = AccountState::empty("700638156");
    hsr_core::account::load_demo(&mut acc, g, NOW);
    let text = serialize_account(&acc, NOW).map_err(|e| e.to_string())?;
    let Parsed::Backup(back) = parse_any(&text, g, NOW).map_err(|e| e.to_string())? else { return Err("pas une sauvegarde".into()) };
    assert_eq!(*back, acc);

    // Valeur hors bornes : refusée avec le chemin du champ, sans détail technique.
    let mut bad: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    bad["account"]["characters"]["1407"]["level"] = json!(99);
    let err = parse_any(&bad.to_string(), g, NOW).err().ok_or("accepté à tort")?;
    assert!(err.to_string().contains("characters.1407.level"), "{err}");
    bad["account"]["characters"]["1407"]["level"] = json!("80");
    let err = parse_any(&bad.to_string(), g, NOW).err().ok_or("accepté à tort")?;
    assert!(err.to_string().contains("level"), "{err}");

    assert!(parse_json("{").is_err());
    assert!(parse_any("{\"hello\":1}", g, NOW).is_err());
    Ok(())
}

fn temp_dir(tag: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("hsr-core-test-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    d
}

#[test]
fn storage_is_atomic_and_never_loses_a_corrupt_file() -> R {
    let g = game().map_err(|e| e.to_string())?;
    let dir = temp_dir("store");
    let store = Store::open(&dir).map_err(|e| e.to_string())?;

    // Premier lancement : compte vide, sans message.
    let first = store.load_account(g, "20260102-030405");
    assert!(first.notice.is_none() && first.account.characters.is_empty());

    let mut acc = first.account;
    hsr_core::account::load_demo(&mut acc, g, &iso_now());
    store.save_account(&acc, g).map_err(|e| e.to_string())?;
    store.save_account(&acc, g).map_err(|e| e.to_string())?;
    assert_eq!(store.load_account(g, "x").account, acc);

    // Un compte invalide n'est jamais écrit.
    let mut bad = acc.clone();
    bad.uid = "abc".into();
    assert!(store.save_account(&bad, g).is_err());

    // Fichier abîmé : mis de côté, copie précédente rechargée, utilisateur prévenu.
    fs::write(dir.join("account.json"), "{ abîmé").map_err(|e| e.to_string())?;
    let out = store.load_account(g, "20260102-030405");
    assert_eq!(out.account, acc);
    assert!(out.notice.as_deref().is_some_and(|n| n.contains("précédente")));
    assert!(dir.join("account.illisible-20260102-030405.json").exists());

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(dir.join("account.json")).map_err(|e| e.to_string())?.permissions().mode();
        assert_eq!(mode & 0o077, 0, "le compte ne doit être lisible que par son propriétaire");
    }
    let _ = fs::remove_dir_all(&dir);
    Ok(())
}

#[test]
fn showcase_url_only_for_valid_uids() {
    use hsr_core::import::mihomo::showcase_url;
    assert_eq!(showcase_url("700638156").as_deref(), Some("https://api.mihomo.me/sr_info_parsed/700638156?lang=fr"));
    assert!(showcase_url("70063815").is_none());
    assert!(showcase_url("700638156/../x").is_none());
    assert!(showcase_url("７００６３８１５６").is_none());
}

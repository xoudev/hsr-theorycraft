//! État du compte, au même format JSON que l'appli web (une sauvegarde se relit dans les deux sens), plus
//! deux champs propres au bureau, ignorés par l'appli web : `inventory` (toutes les reliques d'un scan) et
//! `statsAt` sur chaque perso.
//!
//! Rien n'entre dans l'état sans passer par `validate_account` : mêmes bornes que les schémas Zod
//! (`src/store/schemas.ts`), plus quelques cohérences en plus (clé = ID du perso, emplacement = clé).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;

use crate::data::GameData;
use crate::engine::scorer::{DEFAULT_VERDICT_THRESHOLDS, VerdictThresholds};
use crate::stats::RelicSlot;
use crate::types::{CharacterSource, CharacterState, CustomBuildOverride, Relic, Threshold};

pub const ACCOUNT_VERSION: u32 = 1;
pub const EXPORT_APP_ID: &str = "hsr-theorycraft";
/// Limite de sécurité de l'appli (pas une limite du jeu) : au-delà, le fichier est refusé.
pub const MAX_INVENTORY_RELICS: usize = 10_000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub verdict_thresholds: VerdictThresholds,
    pub cross_box_include_unknown_sets: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { verdict_thresholds: DEFAULT_VERDICT_THRESHOLDS, cross_box_include_unknown_sets: true }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LastSync {
    pub at: String,
    pub source: String,
    pub profile_ids: Vec<String>,
}

/// Relique d'un scan d'inventaire (équipée ou non).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InventoryRelic {
    /// Identifiant de la pièce dans le fichier source (permet de retrouver la pièce entre deux scans).
    pub uid: String,
    #[serde(flatten)]
    pub relic: Relic,
    /// ID du perso qui la porte (tel que donné par le fichier, box ou non).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub equipped_by: Option<String>,
    #[serde(default)]
    pub lock: bool,
    #[serde(default)]
    pub discard: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Inventory {
    pub imported_at: String,
    pub source: String,
    pub relics: Vec<InventoryRelic>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountState {
    pub version: u32,
    pub uid: String,
    pub characters: BTreeMap<String, CharacterState>,
    pub custom_builds: BTreeMap<String, CustomBuildOverride>,
    pub settings: Settings,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_sync: Option<LastSync>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub inventory: Option<Inventory>,
}

impl AccountState {
    pub fn empty(uid: &str) -> Self {
        AccountState {
            version: ACCOUNT_VERSION,
            uid: uid.to_owned(),
            characters: BTreeMap::new(),
            custom_builds: BTreeMap::new(),
            settings: Settings::default(),
            last_sync: None,
            inventory: None,
        }
    }
}

// ------------------------------------------------------------------------------------------------ dates

/// Date au format de `Date#toISOString` (UTC, millisecondes, « Z »).
pub fn format_iso(t: OffsetDateTime) -> String {
    let t = t.to_offset(time::UtcOffset::UTC);
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        t.year(),
        u8::from(t.month()),
        t.day(),
        t.hour(),
        t.minute(),
        t.second(),
        t.millisecond()
    )
}

pub fn iso_now() -> String {
    format_iso(OffsetDateTime::now_utc())
}

/// Équivalent de `z.iso.datetime()` : RFC 3339 en UTC, suffixe « Z » obligatoire.
pub fn is_iso_datetime(s: &str) -> bool {
    s.len() <= 40 && s.ends_with('Z') && OffsetDateTime::parse(s, &Rfc3339).is_ok()
}

// ------------------------------------------------------------------------------------------------ validation

/// Chemin du premier champ refusé, au format des messages Zod (« characters.1407.relics.HEAD.level »).
pub type Invalid = String;

fn digits(s: &str, n: usize) -> bool {
    s.len() == n && s.bytes().all(|b| b.is_ascii_digit())
}

pub fn is_set_id(s: &str) -> bool {
    digits(s, 3)
}

pub fn is_cone_id(s: &str) -> bool {
    digits(s, 5)
}

pub fn is_profile_key(s: &str) -> bool {
    digits(s, 4)
}

pub fn is_uid(s: &str) -> bool {
    (9..=10).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit())
}

pub fn is_slug(s: &str) -> bool {
    (1..=80).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn fail(path: impl Into<String>) -> Result<(), Invalid> {
    Err(path.into())
}

fn in_range(v: f64, min: f64, max: f64) -> bool {
    v.is_finite() && v >= min && v <= max
}

/// Relique : set à 3 chiffres, emplacement cohérent, niveau 0 à 15, 4 sous-stats au plus, valeurs dans (0, 10 000].
pub fn validate_relic(path: &str, r: &Relic, slot: Option<RelicSlot>) -> Result<(), Invalid> {
    if !is_set_id(&r.set_id) {
        return fail(format!("{path}.setId"));
    }
    if slot.is_some_and(|s| s != r.slot) {
        return fail(format!("{path}.slot"));
    }
    if r.level > 15 {
        return fail(format!("{path}.level"));
    }
    if r.subs.len() > 4 {
        return fail(format!("{path}.subs"));
    }
    for (i, s) in r.subs.iter().enumerate() {
        if !(s.value.is_finite() && s.value > 0.0 && s.value <= 10_000.0) {
            return fail(format!("{path}.subs.{i}.value"));
        }
    }
    Ok(())
}

pub fn validate_character(path: &str, c: &CharacterState, g: &GameData) -> Result<(), Invalid> {
    if !g.is_box_profile(&c.profile_id) {
        return fail(format!("{path}profileId"));
    }
    if c.level.is_some_and(|l| !(1..=80).contains(&l)) {
        return fail(format!("{path}level"));
    }
    if c.eidolon.is_some_and(|e| e > 6) {
        return fail(format!("{path}eidolon"));
    }
    if let Some(lc) = &c.light_cone {
        if !is_cone_id(&lc.id) {
            return fail(format!("{path}lightCone.id"));
        }
        if !(1..=5).contains(&lc.superimposition) {
            return fail(format!("{path}lightCone.superimposition"));
        }
        if lc.level.is_some_and(|l| !(1..=80).contains(&l)) {
            return fail(format!("{path}lightCone.level"));
        }
    }
    for (slot, r) in &c.relics {
        validate_relic(&format!("{path}relics.{}", slot.key()), r, Some(*slot))?;
    }
    for (k, v) in &c.stats {
        if !in_range(*v, 0.0, 1_000_000.0) {
            return fail(format!("{path}stats.{}", k.key()));
        }
    }
    for (k, v) in &c.traces {
        if *v > 15 {
            return fail(format!("{path}traces.{}", k.key()));
        }
    }
    if c.active_set_option.as_ref().is_some_and(|s| s.chars().count() > 40) {
        return fail(format!("{path}activeSetOption"));
    }
    if !is_iso_datetime(&c.updated_at) {
        return fail(format!("{path}updatedAt"));
    }
    if c.stats_at.as_ref().is_some_and(|s| !is_iso_datetime(s)) {
        return fail(format!("{path}statsAt"));
    }
    Ok(())
}

fn validate_threshold(path: &str, t: &Threshold) -> Result<(), Invalid> {
    for (name, v) in [("min", t.min), ("max", t.max), ("ideal", t.ideal)] {
        if v.is_some_and(|v| !in_range(v, 0.0, 1_000_000.0)) {
            return fail(format!("{path}.{name}"));
        }
    }
    if t.note.as_ref().is_some_and(|n| n.chars().count() > 200) {
        return fail(format!("{path}.note"));
    }
    Ok(())
}

pub fn validate_custom_build(path: &str, c: &CustomBuildOverride) -> Result<(), Invalid> {
    if let Some(w) = &c.weights {
        for (k, v) in w {
            if !in_range(*v, 0.0, 1.0) {
                return fail(format!("{path}.weights.{}", k.key()));
            }
        }
    }
    if let Some(m) = &c.main_stats {
        for (slot, v) in m {
            if !slot.has_variable_main() || v.len() > 12 {
                return fail(format!("{path}.mainStats.{}", slot.key()));
            }
        }
    }
    for (name, sets) in [("cavernSets", &c.cavern_sets), ("planarSets", &c.planar_sets)] {
        if let Some(s) = sets
            && (s.len() > 40 || !s.iter().all(|x| is_set_id(x)))
        {
            return fail(format!("{path}.{name}"));
        }
    }
    if let Some(t) = &c.thresholds {
        if t.len() > 20 {
            return fail(format!("{path}.thresholds"));
        }
        for (i, th) in t.iter().enumerate() {
            validate_threshold(&format!("{path}.thresholds.{i}"), th)?;
        }
    }
    if c.prydwen_slug.as_ref().is_some_and(|s| !is_slug(s)) {
        return fail(format!("{path}.prydwenSlug"));
    }
    if !is_iso_datetime(&c.updated_at) {
        return fail(format!("{path}.updatedAt"));
    }
    Ok(())
}

pub fn validate_settings(s: &Settings) -> Result<(), Invalid> {
    let t = &s.verdict_thresholds;
    let ok = [t.transition, t.solid, t.god_roll].iter().all(|v| in_range(*v, 0.0, 100.0)) && t.transition <= t.solid && t.solid <= t.god_roll;
    if ok { Ok(()) } else { fail("settings.verdictThresholds") }
}

fn validate_inventory(inv: &Inventory, g: &GameData) -> Result<(), Invalid> {
    if !is_iso_datetime(&inv.imported_at) {
        return fail("inventory.importedAt");
    }
    if inv.source.chars().count() > 40 {
        return fail("inventory.source");
    }
    if inv.relics.len() > MAX_INVENTORY_RELICS {
        return fail("inventory.relics");
    }
    for (i, r) in inv.relics.iter().enumerate() {
        let path = format!("inventory.relics.{i}");
        let uid_ok = (1..=64).contains(&r.uid.len()) && r.uid.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
        if !uid_ok {
            return fail(format!("{path}.uid"));
        }
        validate_relic(&path, &r.relic, None)?;
        if !g.main_stat_pool(r.relic.slot).contains(&r.relic.main) {
            return fail(format!("{path}.main"));
        }
        if r.equipped_by.as_ref().is_some_and(|e| !(4..=5).contains(&e.len()) || !e.bytes().all(|b| b.is_ascii_digit())) {
            return fail(format!("{path}.equippedBy"));
        }
    }
    Ok(())
}

pub fn validate_account(a: &AccountState, g: &GameData) -> Result<(), Invalid> {
    if a.version != ACCOUNT_VERSION {
        return fail("version");
    }
    if !is_uid(&a.uid) {
        return fail("uid");
    }
    for (k, c) in &a.characters {
        if !is_profile_key(k) || *k != c.profile_id {
            return fail(format!("characters.{k}"));
        }
        validate_character(&format!("characters.{k}."), c, g)?;
    }
    for (k, c) in &a.custom_builds {
        if !is_profile_key(k) {
            return fail(format!("customBuilds.{k}"));
        }
        validate_custom_build(&format!("customBuilds.{k}"), c)?;
    }
    validate_settings(&a.settings)?;
    if let Some(s) = &a.last_sync {
        if !is_iso_datetime(&s.at) {
            return fail("lastSync.at");
        }
        if s.source.chars().count() > 40 {
            return fail("lastSync.source");
        }
        if s.profile_ids.len() > 60 || !s.profile_ids.iter().all(|p| is_profile_key(p)) {
            return fail("lastSync.profileIds");
        }
    }
    if let Some(inv) = &a.inventory {
        validate_inventory(inv, g)?;
    }
    Ok(())
}

// ------------------------------------------------------------------------------------------------ opérations

/// Ajoute les persos de démonstration sans jamais écraser un perso déjà renseigné. Renvoie le nombre ajouté.
pub fn load_demo(state: &mut AccountState, g: &GameData, now: &str) -> usize {
    let mut added = 0;
    for c in &g.demo {
        if !state.characters.contains_key(&c.profile_id) {
            let mut c = c.clone();
            c.updated_at = now.to_owned();
            state.characters.insert(c.profile_id.clone(), c);
            added += 1;
        }
    }
    added
}

/// Pose ou retire une pièce. Un perso absent est créé vide (saisie manuelle).
pub fn set_relic(state: &mut AccountState, profile_id: &str, slot: RelicSlot, relic: Option<Relic>, now: &str) {
    let c = state.characters.entry(profile_id.to_owned()).or_insert_with(|| CharacterState::blank(profile_id, now));
    match relic {
        Some(r) => {
            c.relics.insert(slot, r);
        }
        None => {
            c.relics.remove(&slot);
        }
    }
    if c.source != CharacterSource::Mihomo {
        c.source = CharacterSource::Manual;
    }
    c.updated_at = now.to_owned();
}

/// Modifie un perso existant (ou le crée vide) puis met sa date à jour.
pub fn patch_character(state: &mut AccountState, profile_id: &str, now: &str, f: impl FnOnce(&mut CharacterState)) {
    let c = state.characters.entry(profile_id.to_owned()).or_insert_with(|| CharacterState::blank(profile_id, now));
    f(c);
    c.updated_at = now.to_owned();
}

pub fn set_custom_build(state: &mut AccountState, profile_id: &str, value: Option<CustomBuildOverride>) {
    match value {
        Some(v) => {
            state.custom_builds.insert(profile_id.to_owned(), v);
        }
        None => {
            state.custom_builds.remove(profile_id);
        }
    }
}

// ------------------------------------------------------------------------------------------------ export

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExportEnvelopeOut<'a> {
    app: &'a str,
    exported_at: &'a str,
    account: &'a AccountState,
}

/// Sauvegarde complète au format partagé avec l'appli web.
pub fn serialize_account(state: &AccountState, now: &str) -> Result<String, serde_json::Error> {
    serde_json::to_string_pretty(&ExportEnvelopeOut { app: EXPORT_APP_ID, exported_at: now, account: state })
}

/// Nom de fichier proposé : `hsr-theorycraft-<uid>-<date>.json`.
pub fn export_file_name(state: &AccountState, now: &str) -> String {
    format!("hsr-theorycraft-{}-{}.json", state.uid, now.get(..10).unwrap_or("export"))
}

//! Données du jeu embarquées dans l'exécutable (port de `src/data/gameData.ts` et `generatedSchema.ts`).
//!
//! Les JSON de `src/data/generated/` (produits par `npm run sync-data`) et `data/static.json` (exporté des
//! modules TypeScript) sont inclus à la compilation : l'appli marche hors ligne. Chaque fichier est validé au
//! chargement avec les mêmes règles que le schéma Zod (identifiants, chemins d'images, bornes) : une donnée
//! corrompue est refusée avec un message clair au lieu de produire un calcul faux.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::OnceLock;

use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use unicode_normalization::UnicodeNormalization;

use crate::stats::{RELIC_SLOTS, RelicSlot, RelicStatKey, SubstatKey};
use crate::types::{CharacterState, VerifiedBuild};

macro_rules! generated {
    ($file:literal) => {
        include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/data/generated/", $file))
    };
}

const CHARACTERS_JSON: &str = generated!("characters.json");
const LIGHT_CONES_JSON: &str = generated!("light_cones.json");
const RELIC_SETS_JSON: &str = generated!("relic_sets.json");
const RELIC_PIECES_JSON: &str = generated!("relic_pieces.json");
const RELIC_AFFIXES_JSON: &str = generated!("relic_affixes.json");
const LABELS_JSON: &str = generated!("labels.json");
const SCORING_JSON: &str = generated!("scoring.json");
const FRIBBELS_SCORING_JSON: &str = generated!("fribbels-scoring.json");
const FRIBBELS_SETS_JSON: &str = generated!("fribbels-sets.json");
const META_JSON: &str = generated!("meta.json");
const STATIC_JSON: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/data/static.json"));

#[derive(Debug, thiserror::Error)]
#[error("Données du jeu invalides ({file}) : {detail}. Relance « npm run sync-data » puis recompile.")]
pub struct GameDataError {
    pub file: &'static str,
    pub detail: String,
}

fn err(file: &'static str, detail: impl Into<String>) -> GameDataError {
    GameDataError { file, detail: detail.into() }
}

// ------------------------------------------------------------------------------------------------ formats

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum PathId {
    Warrior,
    Rogue,
    Mage,
    Shaman,
    Warlock,
    Knight,
    Priest,
    Memory,
    Elation,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum ElementId {
    Physical,
    Fire,
    Ice,
    Thunder,
    Wind,
    Quantum,
    Imaginary,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenCharacter {
    pub id: String,
    pub name: String,
    pub name_en: String,
    pub tag: String,
    pub rarity: u8,
    pub path: PathId,
    pub element: ElementId,
    pub icon: String,
    #[serde(default)]
    pub preview: Option<String>,
    #[serde(default)]
    pub portrait: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenLightCone {
    pub id: String,
    pub name: String,
    pub name_en: String,
    pub rarity: u8,
    pub path: PathId,
    pub icon: String,
    #[serde(default)]
    pub preview: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SetKind {
    Cavern,
    Planar,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenRelicSet {
    pub id: String,
    pub name: String,
    pub name_en: String,
    pub kind: SetKind,
    pub desc: Vec<String>,
    pub icon: String,
    #[serde(default)]
    pub piece_icons: Option<BTreeMap<RelicSlot, String>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenRelicPiece {
    pub set_id: String,
    pub slot: RelicSlot,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AffixRoll {
    pub base: f64,
    pub step: f64,
    pub step_num: u32,
}

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct MainAffix {
    pub base: f64,
    pub step: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GenRelicAffixes {
    pub sub: BTreeMap<SubstatKey, AffixRoll>,
    /// Ordre du fichier conservé : c'est l'ordre des listes de stats principales dans l'interface.
    pub main: BTreeMap<RelicSlot, IndexMap<String, MainAffix>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ElementLabel {
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenLabels {
    pub paths: HashMap<PathId, String>,
    pub elements: HashMap<ElementId, ElementLabel>,
    pub properties: HashMap<String, String>,
    #[serde(default)]
    pub path_icons: Option<HashMap<PathId, String>>,
    #[serde(default)]
    pub element_icons: Option<HashMap<ElementId, String>>,
    #[serde(default)]
    pub property_icons: Option<HashMap<String, String>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GenScoringEntry {
    /// Clés « 1 » à « 6 » ; l'ordre des stats est celui du fichier (départage des égalités).
    pub main: IndexMap<String, IndexMap<RelicStatKey, f64>>,
    pub weight: BTreeMap<SubstatKey, f64>,
    pub max: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenFribbelsScoring {
    pub weights: BTreeMap<SubstatKey, f64>,
    pub main_stats: BTreeMap<RelicSlot, Vec<RelicStatKey>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GenFribbelsSets {
    pub file: String,
    pub cavern: Vec<(String, String)>,
    pub planar: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FribbelsSource {
    pub repository: String,
    pub commit: String,
    pub imported_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GenFribbelsSetsFile {
    pub source: Option<FribbelsSource>,
    pub characters: HashMap<String, GenFribbelsSets>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GenSourceMeta {
    pub url: String,
    pub sha256: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenMeta {
    pub schema_version: u32,
    pub generated_at: String,
    pub language: String,
    pub icons_local: bool,
    pub icon_base_url: String,
    pub sources: Vec<GenSourceMeta>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoxProfile {
    pub id: String,
    pub aliases: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub display_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamDef {
    pub id: String,
    pub name: String,
    pub core: Vec<String>,
    pub sustain_candidates: Vec<String>,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AccountInfo {
    pub nickname: String,
    pub uid: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StaticFile {
    schema_version: u32,
    account: AccountInfo,
    #[serde(rename = "box")]
    box_profiles: Vec<BoxProfile>,
    teams: Vec<TeamDef>,
    verified_builds: Vec<VerifiedBuild>,
    demo: Vec<CharacterState>,
}

/// Valeurs d'un roll de sous-stat 5★ en unités d'affichage.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RollValues {
    pub low: f64,
    pub mid: f64,
    pub high: f64,
    pub base: f64,
    pub step: f64,
    pub step_num: u32,
}

pub type RollTable = BTreeMap<SubstatKey, RollValues>;

// ------------------------------------------------------------------------------------------------ validation

fn is_numeric_id(s: &str, max_len: usize) -> bool {
    !s.is_empty() && s.len() <= max_len && s.bytes().all(|b| b.is_ascii_digit())
}

/// Chemin d'image StarRailRes : `(icon|image)/[a-z_]+/[A-Za-z0-9_]+.png` (pas de traversée, pas d'URL).
pub fn is_asset_path(s: &str) -> bool {
    let mut parts = s.split('/');
    let (Some(root), Some(dir), Some(file), None) = (parts.next(), parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    let Some(stem) = file.strip_suffix(".png") else { return false };
    (root == "icon" || root == "image")
        && !dir.is_empty()
        && dir.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')
        && !stem.is_empty()
        && stem.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
}

fn is_hex_color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

fn is_alpha_key(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_alphabetic())
}

fn check(cond: bool, file: &'static str, detail: impl FnOnce() -> String) -> Result<(), GameDataError> {
    if cond { Ok(()) } else { Err(err(file, detail())) }
}

fn check_chars(len: usize, min: usize, max: usize) -> bool {
    (min..=max).contains(&len)
}

fn parse<T: for<'de> Deserialize<'de>>(file: &'static str, raw: &str) -> Result<T, GameDataError> {
    serde_json::from_str(raw).map_err(|e| err(file, e.to_string()))
}

/// Noms avec les deux accords du Pionnier « {F#…}{M#…} » : on montre les deux formes, sans choisir.
pub fn clean_game_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(start) = rest.find("{F#") {
        let after = &rest[start + 3..];
        let parsed = after.find('}').and_then(|fe| {
            let f = &after[..fe];
            let tail = &after[fe + 1..];
            let m_body = tail.strip_prefix("{M#")?;
            let me = m_body.find('}')?;
            Some((f, &m_body[..me], &m_body[me + 1..]))
        });
        match parsed {
            Some((f, m, tail)) if !f.contains('}') && !m.contains('}') => {
                out.push_str(&rest[..start]);
                if f == m {
                    out.push_str(f);
                } else {
                    out.push_str(m);
                    out.push('/');
                    out.push_str(f);
                }
                rest = tail;
            }
            _ => {
                out.push_str(&rest[..start + 3]);
                rest = &rest[start + 3..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// Minuscules sans accents (NFD puis retrait des diacritiques U+0300 à U+036F).
pub fn strip_accents(s: &str) -> String {
    s.nfd().filter(|c| !('\u{300}'..='\u{36f}').contains(c)).collect()
}

// ------------------------------------------------------------------------------------------------ GameData

pub struct GameData {
    pub characters: IndexMap<String, GenCharacter>,
    pub light_cones: IndexMap<String, GenLightCone>,
    pub relic_sets: IndexMap<String, GenRelicSet>,
    pub relic_pieces: HashMap<String, GenRelicPiece>,
    pub affixes: GenRelicAffixes,
    pub labels: GenLabels,
    pub community: HashMap<String, GenScoringEntry>,
    pub fribbels_scoring: HashMap<String, GenFribbelsScoring>,
    pub fribbels_sets: GenFribbelsSetsFile,
    pub meta: GenMeta,
    pub roll_table: RollTable,
    pub account: AccountInfo,
    pub box_profiles: Vec<BoxProfile>,
    pub teams: Vec<TeamDef>,
    pub verified: HashMap<String, VerifiedBuild>,
    pub verified_order: Vec<String>,
    pub demo: Vec<CharacterState>,
    alias_index: HashMap<String, String>,
}

pub const PORTRAIT_BASE_URL: &str = "https://cdn.jsdelivr.net/gh/Mar-7th/StarRailRes@master/";
pub const PRYDWEN_BASE: &str = "https://www.prydwen.gg/star-rail/characters/";
pub const FRIBBELS_URL: &str = "https://fribbels.github.io/hsr-optimizer";

impl GameData {
    pub fn load() -> Result<GameData, GameDataError> {
        // ---- personnages
        let characters: IndexMap<String, GenCharacter> = parse("characters.json", CHARACTERS_JSON)?;
        for (k, c) in &characters {
            check(is_numeric_id(k, 6) && *k == c.id, "characters.json", || format!("{k} : ID invalide"))?;
            check(check_chars(c.name.chars().count(), 1, 80) && check_chars(c.name_en.chars().count(), 1, 80), "characters.json", || format!("{k} : nom"))?;
            check(c.tag.chars().count() <= 40 && (c.rarity == 4 || c.rarity == 5), "characters.json", || format!("{k} : tag ou rareté"))?;
            let assets_ok = is_asset_path(&c.icon) && c.preview.as_deref().is_none_or(is_asset_path) && c.portrait.as_deref().is_none_or(is_asset_path);
            check(assets_ok, "characters.json", || format!("{k} : chemin d'image invalide"))?;
        }
        // ---- cônes
        let light_cones: IndexMap<String, GenLightCone> = parse("light_cones.json", LIGHT_CONES_JSON)?;
        for (k, c) in &light_cones {
            check(is_numeric_id(k, 6) && *k == c.id && (3..=5).contains(&c.rarity), "light_cones.json", || format!("{k} : ID ou rareté"))?;
            check(check_chars(c.name.chars().count(), 1, 120) && check_chars(c.name_en.chars().count(), 1, 120), "light_cones.json", || format!("{k} : nom"))?;
            check(is_asset_path(&c.icon) && c.preview.as_deref().is_none_or(is_asset_path), "light_cones.json", || format!("{k} : chemin d'image invalide"))?;
        }
        // ---- sets
        let mut relic_sets: IndexMap<String, GenRelicSet> = parse("relic_sets.json", RELIC_SETS_JSON)?;
        for (k, s) in relic_sets.iter_mut() {
            check(is_numeric_id(k, 6) && *k == s.id, "relic_sets.json", || format!("{k} : ID"))?;
            check(check_chars(s.name.chars().count(), 1, 120) && check_chars(s.name_en.chars().count(), 1, 120), "relic_sets.json", || format!("{k} : nom"))?;
            check(s.desc.len() <= 2 && s.desc.iter().all(|d| d.chars().count() <= 1000), "relic_sets.json", || format!("{k} : description"))?;
            let icons_ok = is_asset_path(&s.icon) && s.piece_icons.as_ref().is_none_or(|m| m.values().all(|p| is_asset_path(p)));
            check(icons_ok, "relic_sets.json", || format!("{k} : chemin d'image invalide"))?;
            s.name = clean_game_text(&s.name);
        }
        let relic_pieces: HashMap<String, GenRelicPiece> = parse("relic_pieces.json", RELIC_PIECES_JSON)?;
        for (k, p) in &relic_pieces {
            check(is_numeric_id(k, 6) && is_numeric_id(&p.set_id, 6), "relic_pieces.json", || format!("{k} : ID"))?;
        }
        // ---- affixes (exhaustifs, comme z.record sur une énumération)
        let affixes: GenRelicAffixes = parse("relic_affixes.json", RELIC_AFFIXES_JSON)?;
        check(affixes.sub.len() == SubstatKey::ALL.len(), "relic_affixes.json", || "sous-stats incomplètes".into())?;
        for (k, a) in &affixes.sub {
            check(a.base > 0.0 && a.step >= 0.0 && a.base.is_finite() && a.step.is_finite(), "relic_affixes.json", || format!("sub.{}", k.key()))?;
        }
        check(affixes.main.len() == RELIC_SLOTS.len(), "relic_affixes.json", || "emplacements incomplets".into())?;
        for (slot, m) in &affixes.main {
            for (stat, a) in m {
                check(is_alpha_key(stat) && a.base > 0.0 && a.step >= 0.0, "relic_affixes.json", || format!("main.{}.{stat}", slot.key()))?;
            }
        }
        // ---- libellés
        let labels: GenLabels = parse("labels.json", LABELS_JSON)?;
        check(labels.paths.len() == 9 && labels.elements.len() == 7, "labels.json", || "Voies ou éléments incomplets".into())?;
        check(labels.elements.values().all(|e| is_hex_color(&e.color)), "labels.json", || "couleur d'élément".into())?;
        check(labels.properties.iter().all(|(k, v)| is_alpha_key(k) && v.chars().count() <= 80), "labels.json", || "propriétés".into())?;
        let icons_ok = labels.path_icons.as_ref().is_none_or(|m| m.values().all(|p| is_asset_path(p)))
            && labels.element_icons.as_ref().is_none_or(|m| m.values().all(|p| is_asset_path(p)))
            && labels.property_icons.as_ref().is_none_or(|m| m.iter().all(|(k, p)| is_alpha_key(k) && is_asset_path(p)));
        check(icons_ok, "labels.json", || "chemin d'image invalide".into())?;
        // ---- poids
        let community: HashMap<String, GenScoringEntry> = parse("scoring.json", SCORING_JSON)?;
        let weight_ok = |w: f64| (0.0..=1.0).contains(&w);
        for (k, e) in &community {
            check(
                is_numeric_id(k, 6) && e.weight.len() == SubstatKey::ALL.len() && e.weight.values().all(|w| weight_ok(*w)) && e.max >= 0.0,
                "scoring.json",
                || format!("{k} : poids"),
            )?;
            check(e.main.len() == 6, "scoring.json", || format!("{k} : main incomplet"))?;
            for (slot, m) in &e.main {
                let slot_ok = ["1", "2", "3", "4", "5", "6"].contains(&slot.as_str());
                check(slot_ok && m.values().all(|w| weight_ok(*w)), "scoring.json", || format!("{k} : main.{slot}"))?;
            }
        }
        let fribbels_scoring: HashMap<String, GenFribbelsScoring> = parse("fribbels-scoring.json", FRIBBELS_SCORING_JSON)?;
        for (k, e) in &fribbels_scoring {
            let ok = is_numeric_id(k, 6) && e.weights.values().all(|w| weight_ok(*w)) && e.main_stats.values().all(|v| v.len() <= 12);
            check(ok, "fribbels-scoring.json", || k.clone())?;
        }
        let fribbels_sets: GenFribbelsSetsFile = parse("fribbels-sets.json", FRIBBELS_SETS_JSON)?;
        let set_id3 = |s: &str| s.len() == 3 && s.bytes().all(|b| b.is_ascii_digit());
        for (k, e) in &fribbels_sets.characters {
            let ok = is_numeric_id(k, 6)
                && (1..=12).contains(&e.cavern.len())
                && (1..=12).contains(&e.planar.len())
                && e.cavern.iter().all(|(a, b)| set_id3(a) && set_id3(b))
                && e.planar.iter().all(|s| set_id3(s))
                && e.file.starts_with("src/lib/conditionals/character/")
                && !e.file.contains("..");
            check(ok, "fribbels-sets.json", || k.clone())?;
        }
        if let Some(src) = &fribbels_sets.source {
            let ok =
                src.repository == "https://github.com/fribbels/hsr-optimizer" && src.commit.len() == 40 && src.commit.bytes().all(|b| b.is_ascii_hexdigit());
            check(ok, "fribbels-sets.json", || "source".into())?;
        }
        let meta: GenMeta = parse("meta.json", META_JSON)?;
        check(meta.schema_version == 1 && meta.language == "fr", "meta.json", || "version ou langue".into())?;
        check(meta.icon_base_url.starts_with("https://") || meta.icon_base_url.starts_with('/'), "meta.json", || "iconBaseUrl".into())?;

        // ---- données statiques (exportées du TypeScript)
        let stat: StaticFile = parse("static.json", STATIC_JSON)?;
        check(stat.schema_version == 1, "static.json", || "version".into())?;
        let mut alias_index = HashMap::new();
        for b in &stat.box_profiles {
            check(characters.contains_key(&b.id), "static.json", || format!("box : {} inconnu", b.id))?;
            alias_index.insert(b.id.clone(), b.id.clone());
            for a in &b.aliases {
                alias_index.insert(a.clone(), b.id.clone());
            }
        }
        let verified_order: Vec<String> = stat.verified_builds.iter().map(|v| v.profile_id.clone()).collect();
        let verified: HashMap<String, VerifiedBuild> = stat.verified_builds.into_iter().map(|v| (v.profile_id.clone(), v)).collect();

        let roll_table = build_roll_table(&affixes);
        Ok(GameData {
            characters,
            light_cones,
            relic_sets,
            relic_pieces,
            affixes,
            labels,
            community,
            fribbels_scoring,
            fribbels_sets,
            meta,
            roll_table,
            account: stat.account,
            box_profiles: stat.box_profiles,
            teams: stat.teams,
            verified,
            verified_order,
            demo: stat.demo,
            alias_index,
        })
    }

    // -------------------------------------------------------------------------------------------- lookups

    /// Normalise un ID venant d'un import (8007 -> 8008). `None` si hors box.
    pub fn resolve_box_profile_id(&self, raw: &str) -> Option<&str> {
        self.alias_index.get(raw).map(String::as_str)
    }

    pub fn is_box_profile(&self, id: &str) -> bool {
        self.box_profiles.iter().any(|b| b.id == id)
    }

    pub fn box_profile(&self, id: &str) -> Option<&BoxProfile> {
        self.box_profiles.iter().find(|b| b.id == id)
    }

    /// Nombre de personnages distincts (le Pionnier compte pour un).
    pub fn count_box_characters(&self) -> usize {
        let mut groups = HashSet::new();
        self.box_profiles.iter().filter(|b| b.group.as_ref().is_none_or(|g| groups.insert(g.clone()))).count()
    }

    pub fn profile_display_name(&self, id: &str) -> String {
        let Some(p) = self.box_profile(id) else {
            return self.characters.get(id).map(|c| c.name.clone()).unwrap_or_else(|| id.to_owned());
        };
        if let Some(d) = &p.display_name {
            return d.clone();
        }
        let Some(c) = self.characters.get(id) else { return id.to_owned() };
        if c.name.contains("{NICKNAME}") {
            let path = match c.path {
                PathId::Memory => "Souvenir".to_owned(),
                PathId::Shaman => "Harmonie".to_owned(),
                PathId::Elation => "Allégresse".to_owned(),
                other => format!("{other:?}"),
            };
            return format!("Pionnier ({path})");
        }
        c.name.clone()
    }

    /// Nom d'un set (« Set 123 » s'il est inconnu).
    pub fn set_name(&self, id: &str) -> String {
        self.relic_sets.get(id).map(|s| s.name.clone()).unwrap_or_else(|| format!("Set {id}"))
    }

    pub fn set_kind(&self, id: &str) -> Option<SetKind> {
        self.relic_sets.get(id).map(|s| s.kind)
    }

    pub fn stat_label(&self, stat: &str) -> String {
        self.labels.properties.get(stat).cloned().unwrap_or_else(|| stat.to_owned())
    }

    pub fn element_color(&self, el: ElementId) -> &str {
        self.labels.elements.get(&el).map(|e| e.color.as_str()).unwrap_or("#9AA2B5")
    }

    pub fn path_label(&self, p: PathId) -> &str {
        self.labels.paths.get(&p).map(String::as_str).unwrap_or("")
    }

    pub fn element_label(&self, e: ElementId) -> &str {
        self.labels.elements.get(&e).map(|l| l.name.as_str()).unwrap_or("")
    }

    /// Stats principales possibles à cet emplacement, dans l'ordre des données du jeu.
    pub fn main_stat_pool(&self, slot: RelicSlot) -> Vec<RelicStatKey> {
        self.affixes.main.get(&slot).map(|m| m.keys().filter_map(|k| RelicStatKey::from_key(k)).collect()).unwrap_or_default()
    }

    /// Valeur de la stat principale d'une 5★ au niveau donné (unités d'affichage).
    pub fn main_stat_value(&self, slot: RelicSlot, stat: RelicStatKey, level: u32) -> Option<f64> {
        let a = self.affixes.main.get(&slot)?.get(stat.key())?;
        Some(to_display(stat, a.base + a.step * f64::from(level)))
    }

    /// Emplacement d'une pièce d'après son ID (table du jeu, repli : dernier chiffre 1 à 6).
    pub fn slot_from_relic_id(&self, id: &str) -> Option<RelicSlot> {
        if let Some(p) = self.relic_pieces.get(id) {
            return Some(p.slot);
        }
        let last = id.chars().last()?.to_digit(10)?;
        RELIC_SLOTS.get(usize::try_from(last).ok()?.checked_sub(1)?).copied()
    }

    /// Set d'après son nom anglais (formats des scanners et de Fribbels).
    pub fn set_id_from_english_name(&self, name: &str) -> Option<&str> {
        let wanted = normalize_set_name(name);
        self.relic_sets.values().find(|s| normalize_set_name(&s.name_en) == wanted).map(|s| s.id.as_str())
    }

    /// Slug Prydwen dérivé du nom anglais.
    pub fn derive_prydwen_slug(&self, profile_id: &str) -> String {
        let Some(c) = self.characters.get(profile_id) else { return String::new() };
        if c.name_en.contains("{NICKNAME}") {
            let path = match c.path {
                PathId::Memory => "remembrance".to_owned(),
                PathId::Shaman => "harmony".to_owned(),
                PathId::Elation => "elation".to_owned(),
                other => format!("{other:?}").to_lowercase(),
            };
            return format!("trailblazer-{path}");
        }
        let lower = strip_accents(&c.name_en).to_lowercase();
        let mut out = String::new();
        let mut dash = false;
        for ch in lower.chars() {
            if ch.is_ascii_lowercase() || ch.is_ascii_digit() {
                if dash && !out.is_empty() {
                    out.push('-');
                }
                dash = false;
                out.push(ch);
            } else {
                dash = true;
            }
        }
        out
    }

    /// URL d'une image StarRailRes (le chemin a été validé au chargement).
    pub fn icon_url(&self, asset_path: &str) -> String {
        format!("{}{}", self.meta.icon_base_url, asset_path)
    }
}

fn normalize_set_name(s: &str) -> String {
    strip_accents(s).to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect()
}

pub fn to_display(stat: RelicStatKey, raw: f64) -> f64 {
    if stat.is_percent() { raw * 100.0 } else { raw }
}

pub fn build_roll_table(affixes: &GenRelicAffixes) -> RollTable {
    let mut out = BTreeMap::new();
    for k in SubstatKey::ALL {
        if let Some(a) = affixes.sub.get(k) {
            let base = to_display(k.stat(), a.base);
            let step = to_display(k.stat(), a.step);
            let n = f64::from(a.step_num);
            out.insert(*k, RollValues { base, step, step_num: a.step_num, low: base, mid: base + step * (n / 2.0), high: base + step * n });
        }
    }
    out
}

static GAME: OnceLock<Result<GameData, GameDataError>> = OnceLock::new();

/// Données du jeu chargées une fois pour toute la durée du programme.
pub fn game() -> Result<&'static GameData, &'static GameDataError> {
    GAME.get_or_init(GameData::load).as_ref()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_data_is_valid() {
        let g = game();
        assert!(g.is_ok(), "{:?}", g.err().map(ToString::to_string));
    }

    #[test]
    fn asset_paths_are_strict() {
        assert!(is_asset_path("icon/character/1001.png"));
        assert!(is_asset_path("image/character_portrait/1001.png"));
        assert!(!is_asset_path("icon/../secret.png"));
        assert!(!is_asset_path("https://evil.example/x.png"));
        assert!(!is_asset_path("icon/character/1001.png/x"));
        assert!(!is_asset_path("icon/Character/1001.png"));
    }

    #[test]
    fn clean_game_text_keeps_both_forms() {
        assert_eq!(clean_game_text("Le {F#Libératrice}{M#Libérateur} arrive"), "Le Libérateur/Libératrice arrive");
        assert_eq!(clean_game_text("{F#Même}{M#Même}"), "Même");
        assert_eq!(clean_game_text("sans balise"), "sans balise");
        assert_eq!(clean_game_text("{F#cassé"), "{F#cassé");
    }
}

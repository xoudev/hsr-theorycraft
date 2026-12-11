//! Types du domaine (port de `src/domain/types.ts`), sérialisés au même format JSON que l'appli web :
//! une sauvegarde exportée par l'une se relit dans l'autre.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::stats::{CharStatKey, RelicSlot, RelicStatKey, SubstatKey};

/// Badge de confiance affiché sur chaque fiche.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum Confidence {
    Verified,
    Community,
    Custom,
}

/// Origine de chaque morceau d'une recommandation (affichée dans l'interface).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum DataOrigin {
    #[serde(rename = "verified-4.7")]
    Verified,
    #[serde(rename = "starrailscore")]
    StarRailScore,
    #[serde(rename = "fribbels-import")]
    FribbelsImport,
    #[serde(rename = "fribbels-sets")]
    FribbelsSets,
    #[serde(rename = "custom")]
    Custom,
    #[serde(rename = "none")]
    None,
}

impl DataOrigin {
    pub fn key(self) -> &'static str {
        match self {
            DataOrigin::Verified => "verified-4.7",
            DataOrigin::StarRailScore => "starrailscore",
            DataOrigin::FribbelsImport => "fribbels-import",
            DataOrigin::FribbelsSets => "fribbels-sets",
            DataOrigin::Custom => "custom",
            DataOrigin::None => "none",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TraceKey {
    Basic,
    EnhancedBasic,
    Skill,
    Ultimate,
    Talent,
    MemoSkill,
    MemoTalent,
    ElationSkill,
}

impl TraceKey {
    pub const ALL: [TraceKey; 8] = [
        TraceKey::Basic,
        TraceKey::EnhancedBasic,
        TraceKey::Skill,
        TraceKey::Ultimate,
        TraceKey::Talent,
        TraceKey::MemoSkill,
        TraceKey::MemoTalent,
        TraceKey::ElationSkill,
    ];
    /// Clé JSON (« basic », « memoSkill »…).
    pub fn key(self) -> &'static str {
        match self {
            TraceKey::Basic => "basic",
            TraceKey::EnhancedBasic => "enhancedBasic",
            TraceKey::Skill => "skill",
            TraceKey::Ultimate => "ultimate",
            TraceKey::Talent => "talent",
            TraceKey::MemoSkill => "memoSkill",
            TraceKey::MemoTalent => "memoTalent",
            TraceKey::ElationSkill => "elationSkill",
        }
    }
    pub fn label_fr(self) -> &'static str {
        match self {
            TraceKey::Basic => "ATQ normale",
            TraceKey::EnhancedBasic => "ATQ normale renforcée",
            TraceKey::Skill => "Compétence",
            TraceKey::Ultimate => "Ultime",
            TraceKey::Talent => "Talent",
            TraceKey::MemoSkill => "Compétence de mnémesprit",
            TraceKey::MemoTalent => "Talent de mnémesprit",
            TraceKey::ElationSkill => "Compétence d'Allégresse",
        }
    }
}

fn is_false(b: &bool) -> bool {
    !*b
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TracePriority {
    pub trace: TraceKey,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_max: Option<u32>,
    pub rank: u32,
    #[serde(default, skip_serializing_if = "is_false")]
    pub keep_low: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ThresholdContext {
    /// Hors combat : vérifiable depuis la vitrine.
    Oc,
    /// En combat : non vérifiable automatiquement.
    Ic,
}

/// Contrainte sur une stat totale du personnage.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Threshold {
    pub stat: CharStatKey,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub strict_max: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ideal: Option<f64>,
    pub context: ThresholdContext,
    #[serde(default, skip_serializing_if = "is_false")]
    pub blocking: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

/// Sous-stat qui ne doit pas être présente (malus et alerte).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NegativeRule {
    pub stat: SubstatKey,
    pub penalty_per_roll: f64,
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CavernRequirement {
    /// 2 ou 4 pièces.
    pub count: u32,
    pub any_of: Vec<String>,
}

/// Une option de sets : 4p caverne (ou 2p + 2p) + un set planaire parmi une liste.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetOption {
    pub id: String,
    pub label: String,
    pub cavern: Vec<CavernRequirement>,
    pub planar: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub negative_rules: Option<Vec<NegativeRule>>,
}

impl SetOption {
    pub fn contains(&self, set_id: &str) -> bool {
        self.planar.iter().any(|s| s == set_id) || self.cavern.iter().any(|c| c.any_of.iter().any(|s| s == set_id))
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LightConeRec {
    pub id: String,
    pub rank: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub superimposition: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TeamRole {
    MainDps,
    SubDps,
    Support,
    Sustain,
}

impl TeamRole {
    /// Ordre d'attribution des cônes (le DPS principal choisit en premier).
    pub fn order(self) -> u8 {
        match self {
            TeamRole::MainDps => 0,
            TeamRole::SubDps => 1,
            TeamRole::Support => 2,
            TeamRole::Sustain => 3,
        }
    }
    pub fn label_fr(self) -> &'static str {
        match self {
            TeamRole::MainDps => "DPS principal",
            TeamRole::SubDps => "DPS secondaire",
            TeamRole::Support => "Soutien",
            TeamRole::Sustain => "Survie",
        }
    }
}

/// Build vérifié (couche 2), transcrit de la spécification du propriétaire du compte.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifiedBuild {
    pub profile_id: String,
    pub role: TeamRole,
    pub set_options: Vec<SetOption>,
    pub main_stats: BTreeMap<RelicSlot, Vec<RelicStatKey>>,
    pub thresholds: Vec<Threshold>,
    pub negative_rules: Vec<NegativeRule>,
    pub traces: Vec<TracePriority>,
    pub light_cones: Vec<LightConeRec>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub substat_weights: Option<BTreeMap<SubstatKey, f64>>,
    pub notes: Vec<String>,
}

/// Critères personnalisés (priorité absolue).
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomBuildOverride {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weights: Option<BTreeMap<SubstatKey, f64>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub main_stats: Option<BTreeMap<RelicSlot, Vec<RelicStatKey>>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cavern_sets: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub planar_sets: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thresholds: Option<Vec<Threshold>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prydwen_slug: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct SubstatLine {
    pub stat: SubstatKey,
    /// Unités d'affichage (6.48 = 6,48 % ; 2.6 = 2,6 VIT ; 42.34 = 42,34 PV).
    pub value: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Relic {
    pub set_id: String,
    pub slot: RelicSlot,
    pub level: u32,
    pub main: RelicStatKey,
    pub subs: Vec<SubstatLine>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EquippedLightCone {
    pub id: String,
    pub superimposition: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub level: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CharacterSource {
    Mihomo,
    Manual,
    Demo,
    Import,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterState {
    pub profile_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub level: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub eidolon: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub light_cone: Option<EquippedLightCone>,
    pub relics: BTreeMap<RelicSlot, Relic>,
    /// Stats totales hors combat, unités d'affichage.
    pub stats: BTreeMap<CharStatKey, f64>,
    pub traces: BTreeMap<TraceKey, u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_set_option: Option<String>,
    pub source: CharacterSource,
    pub updated_at: String,
    /// Bureau : date de lecture des stats totales (vitrine). Absente quand les stats viennent d'ailleurs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stats_at: Option<String>,
}

impl CharacterState {
    pub fn blank(profile_id: &str, now: &str) -> Self {
        CharacterState {
            profile_id: profile_id.to_owned(),
            level: None,
            eidolon: None,
            light_cone: None,
            relics: BTreeMap::new(),
            stats: BTreeMap::new(),
            traces: BTreeMap::new(),
            active_set_option: None,
            source: CharacterSource::Manual,
            updated_at: now.to_owned(),
            stats_at: None,
        }
    }
}

//! Résultat commun des imports d'inventaire (scanners de reliques, sauvegarde Fribbels) et sa fusion.
//!
//! Ces fichiers donnent toutes les reliques et ce que chaque perso porte, mais pas ses stats totales :
//! les stats déjà connues (vitrine) sont gardées telles quelles, jamais recalculées ni inventées.

use std::collections::BTreeMap;

use crate::account::{AccountState, Inventory, InventoryRelic, LastSync};
use crate::data::GameData;
use crate::stats::{RelicSlot, SubstatKey};
use crate::types::{CharacterSource, CharacterState, EquippedLightCone, Relic, TraceKey};

#[derive(Debug, Clone, PartialEq)]
pub struct ScannedCharacter {
    pub profile_id: String,
    pub level: Option<u32>,
    pub eidolon: Option<u32>,
    pub light_cone: Option<EquippedLightCone>,
    pub relics: BTreeMap<RelicSlot, Relic>,
    pub traces: BTreeMap<TraceKey, u32>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct InventoryImport {
    /// « reliquary_archiver », « HSR-Scanner » ou « fribbels ».
    pub source: String,
    /// Nom lisible de l'outil.
    pub label: String,
    /// UID du compte scanné, s'il est indiqué.
    pub uid: Option<String>,
    pub characters: Vec<ScannedCharacter>,
    pub relics: Vec<InventoryRelic>,
    pub warnings: Vec<String>,
}

/// Compteurs des pièces écartées, regroupés en avertissements lisibles (un scan peut en contenir des milliers).
#[derive(Default)]
pub(crate) struct Ignored {
    pub low_rarity: usize,
    pub unreadable: usize,
    pub impossible: usize,
    pub over_limit: usize,
}

impl Ignored {
    pub fn into_warnings(self, out: &mut Vec<String>) {
        let plural = |n: usize| if n > 1 { "s" } else { "" };
        if self.low_rarity > 0 {
            out.push(format!("{} pièce{} sous 5★ ignorée{} (l'appli note les 5★).", self.low_rarity, plural(self.low_rarity), plural(self.low_rarity)));
        }
        if self.unreadable > 0 {
            out.push(format!(
                "{} pièce{} illisible{} ignorée{} (champ manquant ou inconnu).",
                self.unreadable,
                plural(self.unreadable),
                plural(self.unreadable),
                plural(self.unreadable)
            ));
        }
        if self.impossible > 0 {
            out.push(format!(
                "{} pièce{} impossible{} dans le jeu ignorée{} (stat principale ou sous-stats incohérentes).",
                self.impossible,
                plural(self.impossible),
                plural(self.impossible),
                plural(self.impossible)
            ));
        }
        if self.over_limit > 0 {
            out.push(format!("{} pièce{} au-delà de la limite de l'appli ignorée{}.", self.over_limit, plural(self.over_limit), plural(self.over_limit)));
        }
    }
}

/// Vérifie qu'une pièce lue est possible : stat principale autorisée à cet emplacement, sous-stats
/// distinctes et différentes de la principale, bornes du compte.
pub(crate) fn plausible(r: &Relic, g: &GameData) -> bool {
    if crate::account::validate_relic("", r, None).is_err() || !g.main_stat_pool(r.slot).contains(&r.main) {
        return false;
    }
    let mut seen: Vec<SubstatKey> = Vec::with_capacity(4);
    for s in &r.subs {
        if seen.contains(&s.stat) || s.stat.stat() == r.main {
            return false;
        }
        seen.push(s.stat);
    }
    true
}

/// Fusionne un inventaire : l'équipement des persos scannés est remplacé par celui du fichier (un
/// emplacement vide dans le fichier devient vide), les traces lues complètent les anciennes, et les stats
/// totales, l'option de sets et les persos absents du fichier ne bougent pas.
pub fn merge_inventory(state: &mut AccountState, imp: &InventoryImport, now: &str) {
    for sc in &imp.characters {
        let c = state.characters.entry(sc.profile_id.clone()).or_insert_with(|| CharacterState::blank(&sc.profile_id, now));
        c.relics = sc.relics.clone();
        if sc.level.is_some() {
            c.level = sc.level;
        }
        if sc.eidolon.is_some() {
            c.eidolon = sc.eidolon;
        }
        c.light_cone = sc.light_cone.clone();
        c.traces.extend(sc.traces.iter().map(|(k, v)| (*k, *v)));
        c.source = CharacterSource::Import;
        c.updated_at = now.to_owned();
    }
    state.inventory = Some(Inventory { imported_at: now.to_owned(), source: imp.source.clone(), relics: imp.relics.clone() });
    state.last_sync =
        Some(LastSync { at: now.to_owned(), source: imp.source.clone(), profile_ids: imp.characters.iter().map(|c| c.profile_id.clone()).take(60).collect() });
}

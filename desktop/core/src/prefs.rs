//! Préférences d'interface, rangées à part du compte (comme `src/store/uiPrefs.tsx`) : persos récents,
//! derniers sets saisis, cible du testeur, thème, plus trois réglages propres au bureau (mouvement, manette,
//! téléchargement des images).
//! Lecture tolérante : une entrée invalide est retirée, jamais l'ensemble perdu.

use serde::{Deserialize, Serialize};

use crate::data::GameData;

pub const MAX_RECENT: usize = 8;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Motion {
    /// Suit le réglage du système.
    #[default]
    System,
    /// Animations réduites (fondus courts, aucun déplacement).
    Reduced,
    Full,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UiPrefs {
    pub version: u32,
    pub recent_profiles: Vec<String>,
    pub recent_sets: Vec<String>,
    pub drop_target: String,
    pub theme: Theme,
    pub motion: Motion,
    pub gamepad: bool,
    /// Télécharger les images manquantes (jsDelivr). Faux : seules les images déjà en cache s'affichent.
    pub net_images: bool,
}

impl Default for UiPrefs {
    fn default() -> Self {
        UiPrefs {
            version: 1,
            recent_profiles: Vec::new(),
            recent_sets: Vec::new(),
            drop_target: String::new(),
            theme: Theme::System,
            motion: Motion::System,
            gamepad: true,
            net_images: true,
        }
    }
}

impl UiPrefs {
    /// Retire ce qui ne passe pas les règles (perso hors box, set mal formé, listes trop longues).
    pub fn sanitize(mut self, g: &GameData) -> Self {
        self.version = 1;
        self.recent_profiles.retain(|p| g.is_box_profile(p));
        dedup_keep_first(&mut self.recent_profiles);
        self.recent_profiles.truncate(MAX_RECENT);
        self.recent_sets.retain(|s| (1..=6).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit()));
        dedup_keep_first(&mut self.recent_sets);
        self.recent_sets.truncate(MAX_RECENT);
        if !self.drop_target.is_empty() && !g.is_box_profile(&self.drop_target) {
            self.drop_target.clear();
        }
        self
    }
}

fn dedup_keep_first(v: &mut Vec<String>) {
    let mut seen = std::collections::HashSet::new();
    v.retain(|x| seen.insert(x.clone()));
}

/// Ajoute en tête d'une liste « récents », sans doublon, bornée.
pub fn push_recent(list: &mut Vec<String>, item: &str) {
    list.retain(|x| x != item);
    list.insert(0, item.to_owned());
    list.truncate(MAX_RECENT);
}

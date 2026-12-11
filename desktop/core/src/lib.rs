//! Cœur de HSR Theorycraft pour le bureau : domaine, données du jeu embarquées, moteur de calcul, imports
//! et stockage. Aucune dépendance graphique ni réseau : l'interface (crate `hsr-app`) s'appuie dessus.

pub mod account;
pub mod data;
pub mod engine;
pub mod format;
pub mod import;
pub mod jsnum;
pub mod prefs;
pub mod search;
pub mod stats;
pub mod storage;
pub mod types;

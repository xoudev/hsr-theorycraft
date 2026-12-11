//! Imports de fichiers et de réponses réseau. Toute entrée est une donnée NON FIABLE : elle est lue avec un
//! schéma lâche (seuls les champs utiles), puis le résultat repasse par les validations du compte.
//!
//! Formats reconnus (détection automatique, voir `detect`) :
//!  - sauvegarde de l'appli (`{ app: "hsr-theorycraft", exportedAt, account }`), commune avec l'appli web ;
//!  - vitrine en jeu, réponse de l'API Mihomo `sr_info_parsed` ;
//!  - scanners de reliques : Reliquary Archiver et HSR-Scanner (format « v4 » de l'optimiseur Fribbels) ;
//!  - sauvegarde de l'optimiseur Fribbels (`fribbels-optimizer-save.json`).

pub mod backup;
pub mod fribbels;
pub mod inventory;
pub mod mihomo;
pub mod scanner;

use serde::Serialize;
use serde_json::Value;

use crate::account::AccountState;
use crate::data::GameData;

/// Plus gros fichier accepté (un scan complet d'inventaire pèse quelques Mo).
pub const MAX_IMPORT_BYTES: usize = 32 * 1024 * 1024;
/// Plus grosse réponse acceptée de l'API Mihomo.
pub const MAX_MIHOMO_BYTES: usize = 5 * 1024 * 1024;

/// Erreur d'import montrée telle quelle à l'utilisateur (jamais de détail technique ni de trace).
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("{0}")]
pub struct ImportError(pub String);

impl ImportError {
    pub fn new(msg: impl Into<String>) -> Self {
        ImportError(msg.into())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ImportSkip {
    pub id: String,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Player {
    pub uid: String,
    pub nickname: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub level: Option<f64>,
}

/// Résultat d'un import de vitrine (format identique à l'appli web).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ImportResult {
    pub source: String,
    pub characters: Vec<crate::types::CharacterState>,
    pub skipped: Vec<ImportSkip>,
    /// Avertissements non bloquants (par exemple une relique non 5★ ignorée).
    pub warnings: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub player: Option<Player>,
}

/// Contenu reconnu d'un fichier.
#[derive(Debug, Clone)]
pub enum Parsed {
    Backup(Box<AccountState>),
    Showcase(ImportResult),
    Inventory(inventory::InventoryImport),
}

/// Lit un texte JSON en bornant sa taille.
pub fn parse_json(text: &str) -> Result<Value, ImportError> {
    if text.len() > MAX_IMPORT_BYTES {
        return Err(ImportError::new("Fichier trop volumineux (32 Mo max)."));
    }
    serde_json::from_str(text).map_err(|_| ImportError::new("Ce fichier n'est pas lisible (JSON invalide)."))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Backup,
    Mihomo,
    Scanner,
    Fribbels,
}

/// Reconnaît le format d'après sa structure (jamais d'après le nom du fichier).
pub fn detect(v: &Value) -> Option<Kind> {
    let o = v.as_object()?;
    if o.get("app").and_then(Value::as_str) == Some(crate::account::EXPORT_APP_ID) {
        return Some(Kind::Backup);
    }
    if o.get("player").is_some_and(Value::is_object) && o.get("characters").is_some_and(Value::is_array) {
        return Some(Kind::Mihomo);
    }
    let source = o.get("source").and_then(Value::as_str);
    if matches!(source, Some("reliquary_archiver" | "HSR-Scanner")) {
        return Some(Kind::Scanner);
    }
    let relics = o.get("relics").and_then(Value::as_array)?;
    let first = relics.first().and_then(Value::as_object);
    if first.is_some_and(|r| r.contains_key("mainstat") && r.contains_key("substats")) {
        return Some(Kind::Scanner);
    }
    let fribbels_relic = first.is_some_and(|r| r.contains_key("part") && r.contains_key("enhance"));
    let fribbels_chars =
        o.get("characters").and_then(Value::as_array).is_some_and(|c| c.first().and_then(Value::as_object).is_some_and(|c| c.contains_key("form")));
    if fribbels_relic || (relics.is_empty() && fribbels_chars) {
        return Some(Kind::Fribbels);
    }
    None
}

/// Lit n'importe quel fichier reconnu.
pub fn parse_any(text: &str, g: &GameData, now: &str) -> Result<Parsed, ImportError> {
    let v = parse_json(text)?;
    match detect(&v) {
        Some(Kind::Backup) => backup::parse_account_export(&v, g).map(|a| Parsed::Backup(Box::new(a))),
        Some(Kind::Mihomo) => mihomo::parse(&v, g, now).map(Parsed::Showcase),
        Some(Kind::Scanner) => scanner::parse(&v, g).map(Parsed::Inventory),
        Some(Kind::Fribbels) => fribbels::parse(&v, g).map(Parsed::Inventory),
        None => Err(ImportError::new(
            "Fichier non reconnu : ce n'est ni une sauvegarde de l'appli, ni une vitrine Mihomo, ni un scan de reliques \
             (Reliquary Archiver, HSR-Scanner), ni une sauvegarde de l'optimiseur Fribbels.",
        )),
    }
}

// ------------------------------------------------------------------------------------------------ lecture lâche

/// `z.coerce.string()` : texte, nombre ou booléen convertis ; champ absent refusé.
pub(crate) fn coerce_string(v: Option<&Value>) -> Option<String> {
    match v? {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(crate::jsnum::js_num(n.as_f64()?)),
        Value::Bool(b) => Some(b.to_string()),
        Value::Null => Some("null".to_owned()),
        _ => None,
    }
}

/// Champ numérique facultatif : absent = `Ok(None)`, présent mais pas un nombre = `Err`.
pub(crate) fn opt_num(o: &serde_json::Map<String, Value>, key: &str) -> Result<Option<f64>, ()> {
    match o.get(key) {
        None => Ok(None),
        Some(v) => v.as_f64().map(Some).ok_or(()),
    }
}

pub(crate) fn req_num(o: &serde_json::Map<String, Value>, key: &str) -> Result<f64, ()> {
    o.get(key).and_then(Value::as_f64).ok_or(())
}

/// Entier positif borné (niveaux, éidolons…) ; les décimales sont refusées.
pub(crate) fn int_in(v: f64, min: u32, max: u32) -> Option<u32> {
    (v.fract() == 0.0 && v >= f64::from(min) && v <= f64::from(max)).then_some(v as u32)
}

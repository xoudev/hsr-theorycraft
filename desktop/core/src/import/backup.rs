//! Sauvegarde complète du compte (format commun avec l'appli web, versionné).

use serde::Deserialize;
use serde_json::Value;

use super::ImportError;
use crate::account::{AccountState, EXPORT_APP_ID, is_iso_datetime, validate_account};
use crate::data::GameData;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Envelope {
    app: String,
    exported_at: String,
    account: AccountState,
}

fn invalid(path: &str, what: &str) -> ImportError {
    let path = if path.is_empty() || path == "." { "racine" } else { path };
    ImportError::new(format!("Fichier d'export invalide ({path} : {what})."))
}

/// Lit et valide une sauvegarde. Le message d'erreur nomme le premier champ refusé, sans détail technique.
pub fn parse_account_export(v: &Value, g: &GameData) -> Result<AccountState, ImportError> {
    parse_and_validate(v, g)
}

fn parse_and_validate(v: &Value, g: &GameData) -> Result<AccountState, ImportError> {
    let env: Envelope = serde_path_to_error::deserialize(v).map_err(|e| invalid(&e.path().to_string(), "valeur inattendue"))?;
    if env.app != EXPORT_APP_ID {
        return Err(invalid("app", "ce n'est pas une sauvegarde de l'appli"));
    }
    if !is_iso_datetime(&env.exported_at) {
        return Err(invalid("exportedAt", "date invalide"));
    }
    validate_account(&env.account, g).map_err(|path| invalid(&path, "hors bornes"))?;
    Ok(env.account)
}

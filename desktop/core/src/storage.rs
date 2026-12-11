//! Stockage sur disque dans le dossier de données de l'utilisateur (choisi par l'appli).
//!
//!  - Écriture atomique : fichier temporaire écrit et synchronisé, puis renommé par-dessus l'ancien
//!    (remplacement atomique sous Linux comme sous Windows). La version précédente est gardée en `.bak`.
//!  - Lecture validée : un fichier illisible n'est jamais effacé. Il est mis de côté sous un nom daté, la
//!    copie précédente est rechargée si elle est valide, et l'utilisateur est prévenu.
//!  - Fichiers créés en lecture/écriture pour le seul utilisateur sous Linux (0600).

use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};

use crate::account::{AccountState, validate_account};
use crate::data::GameData;
use crate::prefs::UiPrefs;

const ACCOUNT_FILE: &str = "account.json";
const PREFS_FILE: &str = "ui-prefs.json";
/// Taille maximale relue (compte avec un inventaire complet : quelques Mo).
const MAX_FILE_BYTES: u64 = 32 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum StorageError {
    #[error("Impossible d'écrire dans le dossier de données ({0}).")]
    Io(String),
    #[error("Données refusées avant écriture ({0}) : rien n'a été modifié sur le disque.")]
    Invalid(String),
}

fn io_err(e: &io::Error) -> StorageError {
    // Seul le type d'erreur est montré (pas de chemin complet ni de détail système).
    StorageError::Io(format!("{:?}", e.kind()))
}

pub struct LoadOutcome {
    pub account: AccountState,
    /// Message à montrer une fois (fichier illisible mis de côté, copie précédente rechargée…).
    pub notice: Option<String>,
}

pub struct Store {
    dir: PathBuf,
}

impl Store {
    pub fn open(dir: impl Into<PathBuf>) -> Result<Store, StorageError> {
        let dir = dir.into();
        fs::create_dir_all(&dir).map_err(|e| io_err(&e))?;
        Ok(Store { dir })
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    fn path(&self, name: &str) -> PathBuf {
        self.dir.join(name)
    }

    fn read_bounded(path: &Path) -> io::Result<Option<String>> {
        let file = match File::open(path) {
            Ok(f) => f,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e),
        };
        if file.metadata()?.len() > MAX_FILE_BYTES {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "too large"));
        }
        let mut s = String::new();
        file.take(MAX_FILE_BYTES + 1).read_to_string(&mut s)?;
        Ok(Some(s))
    }

    fn parse_account(text: &str, g: &GameData) -> Option<AccountState> {
        let a: AccountState = serde_json::from_str(text).ok()?;
        validate_account(&a, g).ok()?;
        Some(a)
    }

    /// Charge le compte ; en cas de problème, ne perd rien et repart d'une base saine.
    pub fn load_account(&self, g: &GameData, now_compact: &str) -> LoadOutcome {
        let main = self.path(ACCOUNT_FILE);
        let backup = self.path(&format!("{ACCOUNT_FILE}.bak"));
        let empty = || AccountState::empty(&g.account.uid);
        let main_text = match Self::read_bounded(&main) {
            Ok(None) => return LoadOutcome { account: empty(), notice: None },
            Ok(Some(t)) => Some(t),
            Err(_) => None,
        };
        if let Some(a) = main_text.as_deref().and_then(|t| Self::parse_account(t, g)) {
            return LoadOutcome { account: a, notice: None };
        }
        // Fichier illisible ou invalide : on le garde de côté, sans jamais l'effacer.
        let aside = self.path(&format!("account.illisible-{now_compact}.json"));
        let kept = fs::rename(&main, &aside).is_ok();
        let kept_msg = if kept {
            format!("une copie est gardée sous « {} »", aside.file_name().and_then(|n| n.to_str()).unwrap_or("account.illisible.json"))
        } else {
            "le fichier n'a pas pu être déplacé et reste en place".to_owned()
        };
        if let Ok(Some(t)) = Self::read_bounded(&backup)
            && let Some(a) = Self::parse_account(&t, g)
        {
            // La copie rechargée redevient le compte courant, pour que le prochain lancement la retrouve.
            let _ = self.write_atomic(ACCOUNT_FILE, t.as_bytes());
            return LoadOutcome {
                account: a, notice: Some(format!("Ton compte était illisible ({kept_msg}). La sauvegarde précédente a été rechargée."))
            };
        }
        LoadOutcome { account: empty(), notice: Some(format!("Ton compte était illisible ({kept_msg}). L'appli repart d'un compte vide.")) }
    }

    /// Valide puis écrit le compte de façon atomique (la version précédente devient `.bak`).
    pub fn save_account(&self, a: &AccountState, g: &GameData) -> Result<(), StorageError> {
        validate_account(a, g).map_err(StorageError::Invalid)?;
        let json = serde_json::to_vec_pretty(a).map_err(|e| StorageError::Invalid(e.to_string()))?;
        let main = self.path(ACCOUNT_FILE);
        if main.exists() {
            // Copie de secours de la version précédente ; un échec ici n'empêche pas d'enregistrer.
            let _ = fs::copy(&main, self.path(&format!("{ACCOUNT_FILE}.bak")));
        }
        self.write_atomic(ACCOUNT_FILE, &json)
    }

    pub fn load_prefs(&self, g: &GameData) -> UiPrefs {
        Self::read_bounded(&self.path(PREFS_FILE))
            .ok()
            .flatten()
            .and_then(|t| serde_json::from_str::<UiPrefs>(&t).ok())
            .map(|p| p.sanitize(g))
            .unwrap_or_default()
    }

    pub fn save_prefs(&self, p: &UiPrefs) -> Result<(), StorageError> {
        let json = serde_json::to_vec_pretty(p).map_err(|e| StorageError::Invalid(e.to_string()))?;
        self.write_atomic(PREFS_FILE, &json)
    }

    /// Écrit un fichier entier hors du dossier de données (export choisi par l'utilisateur).
    pub fn write_export(path: &Path, bytes: &[u8]) -> Result<(), StorageError> {
        let dir = path.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
        let name = path.file_name().ok_or_else(|| StorageError::Io("nom de fichier manquant".to_owned()))?;
        let tmp = dir.join(format!(".{}.tmp", name.to_string_lossy()));
        write_file(&tmp, bytes).map_err(|e| io_err(&e))?;
        fs::rename(&tmp, path).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            io_err(&e)
        })
    }

    fn write_atomic(&self, name: &str, bytes: &[u8]) -> Result<(), StorageError> {
        let tmp = self.path(&format!("{name}.tmp"));
        write_file(&tmp, bytes).map_err(|e| io_err(&e))?;
        fs::rename(&tmp, self.path(name)).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            io_err(&e)
        })
    }
}

fn write_file(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut opts = OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut f = opts.open(path)?;
    f.write_all(bytes)?;
    f.sync_all()
}

/// Horodatage pour un nom de fichier : « 20260102-030405 ».
pub fn compact_stamp(iso: &str) -> String {
    iso.chars().filter(char::is_ascii_digit).take(14).enumerate().fold(String::new(), |mut s, (i, c)| {
        if i == 8 {
            s.push('-');
        }
        s.push(c);
        s
    })
}

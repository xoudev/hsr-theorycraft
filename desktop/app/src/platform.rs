//! Intégration au système : liens externes, dossier de données, boîtes de dialogue de fichiers.
//!
//! - Liens : seuls des liens https vers une liste d'hôtes connus (sources des données, outils cités) sont
//!   ouverts, par le navigateur du système. Le lien est passé comme un argument unique au programme
//!   d'ouverture, jamais à un interpréteur de commandes (pas d'injection possible).
//! - Fichiers : la lecture est bornée (taille) et se fait hors du fil de l'interface.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use hsr_core::import::MAX_IMPORT_BYTES;

/// Hôtes que l'appli peut ouvrir dans le navigateur.
const LINK_HOSTS: [&str; 6] = ["www.prydwen.gg", "fribbels.github.io", "github.com", "raw.githubusercontent.com", "cdn.jsdelivr.net", "api.mihomo.me"];

pub fn is_openable_link(url: &str) -> bool {
    crate::net::https_host(url).is_some_and(|h| LINK_HOSTS.contains(&h)) && !url.chars().any(|c| c.is_control() || c.is_whitespace())
}

/// Ouvre un lien autorisé dans le navigateur. Message d'erreur lisible en cas d'échec.
pub fn open_link(url: &str) -> Result<(), String> {
    if !is_openable_link(url) {
        return Err("Lien refusé : l'appli n'ouvre que les sites des sources citées.".to_owned());
    }
    launch(url.as_ref())
}

/// Ouvre un dossier dans le gestionnaire de fichiers.
pub fn open_folder(dir: &Path) -> Result<(), String> {
    if !dir.is_dir() {
        return Err("Dossier introuvable.".to_owned());
    }
    launch(dir.as_os_str())
}

fn launch(target: &std::ffi::OsStr) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let mut cmd = Command::new("explorer.exe");
    #[cfg(target_os = "macos")]
    let mut cmd = Command::new("open");
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let mut cmd = Command::new("xdg-open");
    cmd.arg(target).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    match cmd.spawn() {
        // Le processus fils est laissé à lui-même ; on récupère son statut dans un fil pour ne pas
        // laisser de processus zombie sous Linux.
        Ok(mut child) => {
            let _ = std::thread::Builder::new().name("open".into()).spawn(move || child.wait());
            Ok(())
        }
        Err(_) => Err("Impossible d'ouvrir le navigateur ou le gestionnaire de fichiers.".to_owned()),
    }
}

/// Lit un fichier texte d'import, borné à `MAX_IMPORT_BYTES`. Messages lisibles, sans chemin complet.
pub fn read_import_file(path: &Path) -> Result<String, String> {
    let meta = std::fs::metadata(path).map_err(|_| "Fichier illisible.".to_owned())?;
    if !meta.is_file() {
        return Err("Ce n'est pas un fichier.".to_owned());
    }
    let limit = u64::try_from(MAX_IMPORT_BYTES).unwrap_or(u64::MAX);
    if meta.len() > limit {
        return Err(format!("Fichier trop gros ({} Mo au plus).", MAX_IMPORT_BYTES / (1024 * 1024)));
    }
    let f = std::fs::File::open(path).map_err(|_| "Fichier illisible.".to_owned())?;
    let mut buf = Vec::new();
    // Relecture bornée : le fichier peut grossir entre la mesure et la lecture.
    f.take(limit + 1).read_to_end(&mut buf).map_err(|_| "Fichier illisible.".to_owned())?;
    if buf.len() as u64 > limit {
        return Err(format!("Fichier trop gros ({} Mo au plus).", MAX_IMPORT_BYTES / (1024 * 1024)));
    }
    String::from_utf8(buf).map_err(|_| "Ce fichier n'est pas du texte JSON (UTF-8).".to_owned())
}

/// Boîte « Ouvrir » (JSON). Bloquante : à appeler hors du fil de l'interface.
pub fn pick_json_file() -> Option<PathBuf> {
    rfd::FileDialog::new().set_title("Importer un fichier").add_filter("Fichiers JSON", &["json"]).add_filter("Tous les fichiers", &["*"]).pick_file()
}

/// Boîte « Enregistrer sous ». Bloquante : à appeler hors du fil de l'interface.
pub fn pick_save_path(default_name: &str) -> Option<PathBuf> {
    rfd::FileDialog::new().set_title("Exporter une sauvegarde").set_file_name(default_name).add_filter("Fichiers JSON", &["json"]).save_file()
}

/// Réglage « animations » du système, quand il est lisible sans code natif :
/// GNOME (`gsettings`, arguments fixes, aucun interpréteur). Ailleurs (Windows, KDE…), `false` :
/// le réglage « Mouvement » de l'appli reste là pour réduire les animations à la main.
pub fn system_reduced_motion() -> bool {
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let out =
            Command::new("gsettings").args(["get", "org.gnome.desktop.interface", "enable-animations"]).stdin(Stdio::null()).stderr(Stdio::null()).output();
        if let Ok(o) = out {
            return o.status.success() && String::from_utf8_lossy(&o.stdout).trim() == "false";
        }
    }
    false
}

/// Nom de fichier seul (pour les messages : jamais le chemin complet).
pub fn file_label(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "fichier".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links() {
        assert!(is_openable_link("https://www.prydwen.gg/star-rail/characters/acheron"));
        assert!(is_openable_link("https://fribbels.github.io/hsr-optimizer"));
        assert!(!is_openable_link("https://evil.example/"));
        assert!(!is_openable_link("file:///etc/passwd"));
        assert!(!is_openable_link("https://www.prydwen.gg/a b"));
        assert!(!is_openable_link("https://www.prydwen.gg@evil.example/"));
    }

    #[test]
    fn read_bounds() {
        let dir = std::env::temp_dir().join(format!("hsr-tc-test-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let p = dir.join("a.json");
        let _ = std::fs::write(&p, b"{\"a\":1}");
        assert_eq!(read_import_file(&p).as_deref(), Ok("{\"a\":1}"));
        let _ = std::fs::write(&p, [0xff, 0xfe]);
        assert!(read_import_file(&p).is_err());
        assert!(read_import_file(&dir).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}

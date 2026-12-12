//! HSR Theorycraft pour le bureau : interface Slint au-dessus de `hsr-core`.
//! Le binaire (src/main.rs) ne fait que lancer [`run`] ; les tests d'interface créent la fenêtre via [`build`].

/// Code généré par le compilateur Slint (à partir de `ui/`). Les lints du projet visent notre code :
/// le code généré, lui, utilise `unwrap` sur des invariants internes à Slint.
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::all, clippy::pedantic)]
mod generated {
    slint::include_modules!();
}
pub use generated::*;

mod app;
mod gamepad;
mod images;
mod net;
mod platform;
mod view;

pub use app::{Paths, resolve_paths};

/// Crée la fenêtre et branche le contrôleur (sans lancer la boucle d'événements).
pub fn build(paths: Paths) -> Result<AppWindow, String> {
    app::build(paths)
}

/// Nom de l'appli pour le bureau Linux : nom du binaire, du fichier .desktop et de l'icône installés.
pub const APP_ID: &str = "hsr-theorycraft";

/// Lance l'appli jusqu'à la fermeture de la fenêtre. L'erreur rendue est un message lisible.
pub fn run() -> Result<(), String> {
    use slint::ComponentHandle;
    let paths = resolve_paths()?;
    let window = build(paths)?;
    // Identifiant de l'appli pour le bureau Linux (Wayland, X11) : le même nom que le fichier .desktop
    // installé par le paquet (packaging/hsr-theorycraft.desktop). Sans lui, le bureau ne relie pas la
    // fenêtre à son icône ni à son entrée de menu. Sans effet sous Windows. Un échec n'empêche pas l'appli
    // de marcher : il est seulement signalé.
    if let Err(e) = slint::set_xdg_app_id(APP_ID) {
        eprintln!("hsr-theorycraft : identifiant d'appli non appliqué ({e}).");
    }
    window.run().map_err(|e| format!("L'affichage s'est arrêté ({e})."))
}

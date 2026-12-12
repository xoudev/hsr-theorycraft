//! Test d'interface de l'accueil, sans écran (moteur de test de Slint).
//!
//! Régression vue sur un vrai bureau (Fedora, fenêtre 2000×1250) : la surface cliquable des billets
//! n'avait pas de taille, donc 0×0. Les billets restaient invisibles sous les titres « À corriger »,
//! « Pas encore importés »… et leurs encoches rondes se dessinaient sur ces titres. Ce test ouvre
//! l'accueil hors écran, charge la démo intégrée (aucun réseau), descend la page et vérifie que chaque
//! billet occupe une vraie surface.
//!
//! Un seul `#[test]` dans ce fichier : le moteur de test ne s'installe qu'une fois par processus.

use std::path::{Path, PathBuf};

use i_slint_backend_testing::{AccessibleRole, ElementHandle, ElementQuery};
use slint::ComponentHandle;

/// Dossier temporaire propre à ce test, supprimé même si une assertion échoue.
struct TempDir(PathBuf);

impl TempDir {
    fn new(tag: &str) -> std::io::Result<Self> {
        let p = std::env::temp_dir().join(format!("hsr-tc-{tag}-{}", std::process::id()));
        // Reste d'une exécution interrompue : on repart d'un dossier vide.
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p)?;
        Ok(Self(p))
    }

    fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn home_tickets_have_a_real_size() {
    i_slint_backend_testing::init_integration_test_with_mock_time();

    let tmp = TempDir::new("home-tickets").expect("dossier temporaire");
    let data = tmp.path().join("data");
    let cache = tmp.path().join("cache");
    std::fs::create_dir_all(&data).expect("dossier de données");
    // Pas de réseau ni de manette pendant le test : images de repli (nom du perso) et aucun fil d'écoute.
    std::fs::write(
        data.join("ui-prefs.json"),
        r#"{"version":1,"recentProfiles":[],"recentSets":[],"dropTarget":"","theme":"dark","motion":"reduced","gamepad":false,"netImages":false}"#,
    )
    .expect("préférences de test");

    let app = hsr_app::build(hsr_app::Paths { data, cache }).expect("fenêtre de l'appli");
    // La taille de fenêtre du rapport de bug ; les billets se rangent sur plusieurs colonnes.
    app.window().set_size(slint::LogicalSize::new(2000.0, 1250.0));
    app.show().expect("affichage de la fenêtre de test");

    // Compte vide : l'accueil propose la démo. Elle remplit « À corriger » et laisse les autres persos dans
    // « Pas encore importés », donc des billets sur plusieurs rangées.
    let demo = ElementQuery::from_root(&app)
        .match_descendants()
        .match_accessible_role(AccessibleRole::Button)
        .match_accessible_label("Essayer avec la démo")
        .find_first()
        .expect("bouton « Essayer avec la démo » sur l'accueil vide");
    demo.invoke_accessible_default_action();

    // Les billets sont sous le quai (qui occupe tout l'écran) : on descend la page à la molette, comme un
    // utilisateur. Le moteur de test ne parcourt que ce qui est à l'écran, donc on relève les billets à
    // chaque arrêt. Avant le correctif, aucun billet n'était trouvé (surface 0×0, jamais « visible »).
    let mut seen = std::collections::BTreeSet::new();
    let mut columns = std::collections::BTreeSet::new();
    for _ in 0..8 {
        app.window().dispatch_event(slint::platform::WindowEvent::PointerScrolled {
            position: slint::LogicalPosition::new(1000.0, 700.0),
            delta_x: 0.0,
            delta_y: -600.0,
        });
        i_slint_backend_testing::mock_elapsed_time(std::time::Duration::from_millis(800));
        for t in tickets(&app) {
            let size = t.size();
            let label = t.accessible_label().unwrap_or_default();
            assert!(size.width >= 100.0 && size.height >= 150.0, "billet « {label} » trop petit : {}×{}", size.width, size.height);
            columns.insert(t.absolute_position().x.round().to_bits());
            seen.insert(label.to_string());
        }
    }
    assert!(seen.len() >= 10, "billets attendus sous les titres de l'accueil, trouvé {} : {seen:?}", seen.len());
    assert!(columns.len() > 1, "les billets devraient occuper plusieurs colonnes à 2000 px de large");

    app.hide().expect("fermeture de la fenêtre de test");
}

/// Billets visibles : boutons simples (pas les lignes à cocher du tableau des départs) nommés « Perso, état… ».
fn tickets(app: &hsr_app::AppWindow) -> Vec<ElementHandle> {
    ElementQuery::from_root(app)
        .match_descendants()
        .match_accessible_role(AccessibleRole::Button)
        .match_predicate(|e| {
            e.accessible_checkable() == Some(false) && e.accessible_label().is_some_and(|l| l.ends_with(", Pas encore importé") || l.contains(", À corriger"))
        })
        .find_all()
}

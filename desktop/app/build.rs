//! Compile l'interface Slint (ui/main.slint) en code Rust.
//! Style « fluent » figé : les rares widgets standard utilisés (défilement) ont le même aspect sous Linux et Windows.
//! Les infos de débogage (noms d'éléments) ne sont ajoutées qu'aux builds de test et de dev : les tests
//! d'interface retrouvent les éléments par leur libellé accessible.

fn main() {
    let debug = std::env::var("PROFILE").map(|p| p != "release").unwrap_or(true);
    let cfg = slint_build::CompilerConfiguration::new().with_style("fluent".into()).with_debug_info(debug);
    if let Err(e) = slint_build::compile_with_config("ui/main.slint", cfg) {
        // Erreur de compilation de l'interface : message lisible dans la sortie de cargo, build en échec.
        println!("cargo::error=interface Slint invalide : {e}");
        std::process::exit(1);
    }
}

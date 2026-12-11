//! Point d'entrée : lance l'appli. Sous Windows, la version de distribution n'ouvre pas de console ;
//! une erreur de démarrage est donc montrée dans une boîte de dialogue (et écrite sur la sortie d'erreur).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Err(message) = hsr_app::run() {
        eprintln!("hsr-theorycraft : {message}");
        rfd::MessageDialog::new()
            .set_level(rfd::MessageLevel::Error)
            .set_title("HSR Theorycraft")
            .set_description(format!("L'appli n'a pas pu démarrer.\n\n{message}"))
            .set_buttons(rfd::MessageButtons::Ok)
            .show();
        std::process::exit(1);
    }
}

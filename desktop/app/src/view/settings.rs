//! « Réglages » : port de `DataView.tsx`, plus l'aperçu d'un fichier avant import (le bureau lit des fichiers
//! entiers : sauvegarde de l'appli, vitrine Mihomo, scan de reliques, sauvegarde Fribbels).

use hsr_core::account::AccountState;
use hsr_core::data::GameData;
use hsr_core::engine::resolver::ResolvedBuild;
use hsr_core::engine::scorer::VerdictThresholds;
use hsr_core::import::Parsed;
use hsr_core::jsnum::js_num;

use super::{SEP, fr_date, strings_vec, sync_model};
use crate::{SettingsVM, SourceRow};

/// Texte de l'aperçu (titre, lignes, avertissements, libellé du bouton de confirmation).
#[derive(Debug, Clone, PartialEq)]
pub struct Preview {
    pub title: String,
    pub lines: Vec<String>,
    pub warnings: Vec<String>,
    pub action: String,
}

fn persos(n: usize) -> String {
    format!("{n} perso{}", if n > 1 { "s" } else { "" })
}

/// Au plus 20 avertissements affichés (un scan peut en produire des centaines) ; le reste est résumé.
fn cap_warnings(w: &[String]) -> Vec<String> {
    const MAX: usize = 20;
    let mut out: Vec<String> = w.iter().take(MAX).cloned().collect();
    if w.len() > MAX {
        out.push(format!("… et {} autre(s) avertissement(s).", w.len() - MAX));
    }
    out
}

pub fn preview(g: &GameData, current: &AccountState, file_label: &str, parsed: &Parsed) -> Preview {
    match parsed {
        Parsed::Backup(a) => Preview {
            title: format!("Sauvegarde de l'appli : {file_label}"),
            lines: vec![
                format!("{} avec des données (compte actuel : {}).", persos(a.characters.len()), persos(current.characters.len())),
                match a.custom_builds.len() {
                    0 => "Aucun critère personnalisé.".to_owned(),
                    1 => "Critères personnalisés pour 1 perso.".to_owned(),
                    n => format!("Critères personnalisés pour {n} persos."),
                },
                match &a.inventory {
                    Some(inv) => format!("Consigne : {} pièce(s) du {}.", inv.relics.len(), fr_date(&inv.imported_at)),
                    None => "Pas de consigne.".to_owned(),
                },
                "Le compte actuel sera remplacé. Tu pourras annuler juste après.".to_owned(),
            ],
            warnings: Vec::new(),
            action: "Remplacer mon compte".to_owned(),
        },
        Parsed::Showcase(r) => {
            let names: Vec<String> = r.characters.iter().map(|c| g.profile_display_name(&c.profile_id)).collect();
            let mut lines = vec![format!(
                "{} à mettre à jour{} : {}.",
                persos(r.characters.len()),
                r.player.as_ref().map(|p| format!(" depuis la vitrine de {}", p.nickname)).unwrap_or_default(),
                names.join(", ")
            )];
            lines.push("Les autres personnages ne bougent pas.".to_owned());
            let mut warnings: Vec<String> = r.skipped.iter().map(|s| format!("{} ignoré : {}", s.id, s.reason)).collect();
            warnings.extend(r.warnings.iter().cloned());
            Preview {
                title: format!("Vitrine Mihomo : {file_label}"), lines, warnings: cap_warnings(&warnings), action: "Mettre à jour ces persos".to_owned()
            }
        }
        Parsed::Inventory(imp) => {
            let five = imp.relics.len();
            let equipped = imp.relics.iter().filter(|r| r.equipped_by.is_some()).count();
            let mut lines = vec![
                format!("{five} relique(s) 5★, dont {equipped} portée(s)."),
                format!("{} de ta box avec leurs reliques portées.", persos(imp.characters.len())),
            ];
            if let Some(uid) = &imp.uid
                && !current.uid.is_empty()
                && uid != &current.uid
            {
                lines.push(format!("Attention : ce scan vient du compte {uid}, pas du tien ({}).", current.uid));
            }
            lines.push("Les reliques portées remplacent celles des persos concernés ; la consigne est remplacée par ce scan.".to_owned());
            Preview { title: format!("{} : {file_label}", imp.label), lines, warnings: cap_warnings(&imp.warnings), action: "Importer ce scan".to_owned() }
        }
    }
}

pub fn show_preview(vm: &SettingsVM<'_>, p: Option<&Preview>) {
    match p {
        Some(p) => {
            vm.set_has_preview(true);
            vm.set_preview_title(p.title.as_str().into());
            sync_model(&vm.get_preview_lines(), strings_vec(p.lines.iter().map(String::as_str)), |m| vm.set_preview_lines(m));
            sync_model(&vm.get_preview_warnings(), strings_vec(p.warnings.iter().map(String::as_str)), |m| vm.set_preview_warnings(m));
            vm.set_preview_action(p.action.as_str().into());
        }
        None => {
            vm.set_has_preview(false);
            sync_model(&vm.get_preview_lines(), strings_vec(Vec::<&str>::new()), |m| vm.set_preview_lines(m));
            sync_model(&vm.get_preview_warnings(), strings_vec(Vec::<&str>::new()), |m| vm.set_preview_warnings(m));
        }
    }
}

/// Lit un seuil saisi (virgule ou point, 0 à 100).
pub fn parse_pct(raw: &str) -> Option<f64> {
    let t = raw.trim().replace(',', ".");
    if t.is_empty() || t.len() > 6 || !t.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        return None;
    }
    t.parse::<f64>().ok().filter(|v| v.is_finite() && (0.0..=100.0).contains(v))
}

/// Mêmes règles que le schéma de la version web : chaque seuil entre 0 et 100, dans l'ordre.
pub fn parse_thresholds(t: &str, s: &str, gr: &str) -> Result<VerdictThresholds, String> {
    let (Some(transition), Some(solid), Some(god_roll)) = (parse_pct(t), parse_pct(s), parse_pct(gr)) else {
        return Err("Chaque seuil est un pourcentage entre 0 et 100.".to_owned());
    };
    if !(transition <= solid && solid <= god_roll) {
        return Err("Les seuils doivent aller en croissant : Provisoire, puis Bonne, puis Excellente.".to_owned());
    }
    Ok(VerdictThresholds { transition, solid, god_roll })
}

/// Persos dont aucune source (critères, build vérifié, optimiseur Fribbels) ne donne les sets.
pub fn unknown_set_names(g: &GameData, builds: &[ResolvedBuild]) -> Vec<String> {
    builds.iter().filter(|b| b.cavern_sets.is_none() && g.is_box_profile(&b.profile_id)).map(|b| g.profile_display_name(&b.profile_id)).collect()
}

pub fn include_unknown_hint(names: &[String]) -> String {
    let base = "Plus prudent : évite de recycler une pièce qui pourrait leur servir. Ils sont signalés comme « set non vérifié ».";
    if names.is_empty() { format!("{base} Aujourd'hui, tous tes persos ont des sets connus.") } else { format!("{base} Aujourd'hui : {}.", names.join(", ")) }
}

pub fn sources(g: &GameData) -> Vec<SourceRow> {
    let mut out = vec![SourceRow {
        label: "Données du jeu".into(),
        detail: format!(
            "Générées le {} depuis StarRailRes (stats, sets, images) et StarRailScore (importance des sous-stats). Images servies par jsDelivr, puis gardées en cache sur cet ordinateur.",
            fr_date(&g.meta.generated_at)
        )
        .into(),
        url: "".into(),
    }];
    let fribbels = match &g.fribbels_sets.source {
        Some(s) => SourceRow {
            label: "Sets conseillés".into(),
            detail: format!(
                "Les builds vérifiés d'abord, sinon les sets que l'optimiseur de Fribbels simule pour le perso (les sets génériques qu'il ajoute à toutes ses simulations pour comparer sont exclus). Import du {}, version {}.",
                fr_date(&s.imported_at),
                s.commit.chars().take(7).collect::<String>()
            )
            .into(),
            url: format!("{}/tree/{}", s.repository, s.commit).into(),
        },
        None => SourceRow {
            label: "Sets conseillés".into(),
            detail: "Les builds vérifiés d'abord, sinon les sets que l'optimiseur de Fribbels simule pour le perso. Aucun import pour l'instant.".into(),
            url: "".into(),
        },
    };
    out.push(fribbels);
    out
}

/// Fichiers téléchargés pour générer les données, avec le début de leur empreinte (repliés dans l'écran).
pub fn source_files(g: &GameData) -> Vec<String> {
    g.meta
        .sources
        .iter()
        .map(|s| format!("{}{SEP}sha256 {}…", s.url.replace("https://raw.githubusercontent.com/", ""), s.sha256.chars().take(12).collect::<String>()))
        .collect()
}

pub fn thresholds_text(t: &VerdictThresholds) -> (String, String, String) {
    (js_num(t.transition), js_num(t.solid), js_num(t.god_roll))
}

pub fn fill_static(vm: &SettingsVM<'_>, g: &GameData, data_dir: &str) {
    sync_model(&vm.get_sources(), sources(g), |m| vm.set_sources(m));
    sync_model(&vm.get_source_files(), strings_vec(source_files(g)), |m| vm.set_source_files(m));
    vm.set_data_dir(data_dir.into());
    vm.set_generated(fr_date(&g.meta.generated_at).into());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn thresholds_rules() {
        let t = parse_thresholds("40", "65", "85").map_err(|e| e.to_string());
        assert_eq!(t.map(|t| (t.transition, t.solid, t.god_roll)), Ok((40.0, 65.0, 85.0)));
        assert!(parse_thresholds("70", "65", "85").is_err());
        assert!(parse_thresholds("40", "65", "101").is_err());
        assert!(parse_thresholds("40", "6,5e1", "85").is_err());
        assert_eq!(parse_pct("62,5"), Some(62.5));
        assert_eq!(parse_pct("-1"), None);
    }

    #[test]
    fn warnings_are_capped() {
        let w: Vec<String> = (0..25).map(|i| i.to_string()).collect();
        let c = cap_warnings(&w);
        assert_eq!(c.len(), 21);
        assert!(c[20].contains("5 autre(s)"));
    }
}

//! Modèles de vue : transforment l'état du compte et les résultats du moteur (`hsr-core`) en structures
//! prêtes à afficher (textes en français, déjà formatés). Fonctions pures : testées sans fenêtre.
//! Les textes reprennent ceux de l'appli web v7 (mêmes libellés, mêmes règles).

pub mod criteria;
pub mod fiche;
pub mod home;
pub mod relic;
pub mod settings;
pub mod teams;
pub mod tester;

use std::collections::HashMap;

use hsr_core::account::AccountState;
use hsr_core::data::{ElementId, GameData, PathId};
use hsr_core::engine::gap::{CharacterStatus, GapReport, analyze_character};
use hsr_core::engine::resolver::{ResolvedBuild, resolve_all};
use hsr_core::jsnum::js_round;
use hsr_core::search::normalize;
use hsr_core::stats::{CharStatKey, RelicStatKey};
use slint::{Model, ModelRc, SharedString, VecModel};

use crate::CharRow;

/// Séparateur des listes en ligne : U+2219, le dessin du point médian avec une vraie chasse. Overpass dessine
/// le point médian U+00B7 avec une chasse nulle (« Tête ·Perdition », constaté en v7 et à nouveau ici).
pub const SEP: &str = " \u{2219} ";

pub fn model<T: Clone + 'static>(v: Vec<T>) -> ModelRc<T> {
    ModelRc::new(VecModel::from(v))
}

pub fn strings<I: IntoIterator<Item = S>, S: Into<SharedString>>(it: I) -> ModelRc<SharedString> {
    model(strings_vec(it))
}

pub fn strings_vec<I: IntoIterator<Item = S>, S: Into<SharedString>>(it: I) -> Vec<SharedString> {
    it.into_iter().map(Into::into).collect()
}

/// Met à jour un modèle déjà affiché ligne par ligne au lieu de le remplacer : les lignes identiques ne
/// bougent pas, les autres changent sur place, et seules les lignes en trop ou en moins sont retirées ou
/// ajoutées. Slint garde alors les éléments répétés existants, donc le champ en cours de saisie et le focus
/// (remplacer le modèle recrée toutes les lignes : une valeur ne pouvait pas dépasser un caractère).
/// `set` n'est appelé qu'au premier affichage, quand le modèle courant n'est pas encore un `VecModel`.
pub fn sync_model<T: Clone + PartialEq + 'static>(current: &ModelRc<T>, rows: Vec<T>, set: impl FnOnce(ModelRc<T>)) {
    let Some(vm) = current.as_any().downcast_ref::<VecModel<T>>() else {
        set(model(rows));
        return;
    };
    let old = vm.row_count();
    for (i, r) in rows.iter().enumerate() {
        if i >= old {
            vm.push(r.clone());
        } else if vm.row_data(i).as_ref() != Some(r) {
            vm.set_row_data(i, r.clone());
        }
    }
    while vm.row_count() > rows.len() {
        vm.remove(vm.row_count() - 1);
    }
}

/// Sous-liste d'une ligne (les modèles se comparent par adresse) : réutilise le modèle déjà affiché, mis à
/// jour sur place, pour que la ligne reste égale et que Slint garde les éléments imbriqués et leur focus.
pub fn sync_nested<T: Clone + PartialEq + 'static>(shown: Option<ModelRc<T>>, rows: Vec<T>) -> ModelRc<T> {
    match shown {
        Some(m) if m.as_any().downcast_ref::<VecModel<T>>().is_some() => {
            sync_model(&m, rows, |_| {});
            m
        }
        _ => model(rows),
    }
}

/// Builds et rapports de toute la box, recalculés après chaque modification (quelques millisecondes).
pub struct Derived {
    pub builds: Vec<ResolvedBuild>,
    by_id: HashMap<String, usize>,
    pub reports: HashMap<String, GapReport>,
}

impl Derived {
    pub fn compute(g: &GameData, a: &AccountState) -> Derived {
        let builds = resolve_all(g, &a.custom_builds);
        let by_id = builds.iter().enumerate().map(|(i, b)| (b.profile_id.clone(), i)).collect();
        let set_name = |s: &str| g.set_name(s);
        let reports = builds
            .iter()
            .map(|b| (b.profile_id.clone(), analyze_character(b, a.characters.get(&b.profile_id), &g.roll_table, &set_name, &a.settings.verdict_thresholds)))
            .collect();
        Derived { builds, by_id, reports }
    }

    pub fn build(&self, id: &str) -> Option<&ResolvedBuild> {
        self.by_id.get(id).and_then(|i| self.builds.get(*i))
    }
}

/// Un perso tel que l'accueil le voit (statut « pas de données » si rien n'est saisi).
#[derive(Clone)]
pub struct Entry<'a> {
    pub id: String,
    pub name: String,
    pub status: CharacterStatus,
    pub report: Option<&'a GapReport>,
    pub completion: Option<f64>,
}

pub fn entries<'a>(g: &GameData, a: &AccountState, d: &'a Derived) -> Vec<Entry<'a>> {
    g.box_profiles
        .iter()
        .map(|p| {
            let known = a.characters.contains_key(&p.id);
            let r = d.reports.get(&p.id).filter(|_| known);
            Entry {
                id: p.id.clone(),
                name: g.profile_display_name(&p.id),
                status: r.map_or(CharacterStatus::NoData, |r| r.status),
                report: r,
                completion: r.and_then(|r| r.completion.overall),
            }
        })
        .collect()
}

pub fn pct_of(e: &Entry<'_>) -> Option<i32> {
    if e.status == CharacterStatus::NoData {
        return None;
    }
    e.completion.map(|c| js_round(c * 100.0) as i32)
}

/// Statut pour l'interface : 0 pas de données, 1 à corriger, 2 à améliorer, 3 prêt.
pub fn status_code(s: CharacterStatus) -> i32 {
    match s {
        CharacterStatus::NoData => 0,
        CharacterStatus::Alert => 1,
        CharacterStatus::InProgress => 2,
        CharacterStatus::Validated => 3,
    }
}

pub fn status_label(s: CharacterStatus) -> &'static str {
    match s {
        CharacterStatus::NoData => "Pas encore importé",
        CharacterStatus::Alert => "À corriger",
        CharacterStatus::InProgress => "À améliorer",
        CharacterStatus::Validated => "Prêt",
    }
}

/// Urgence d'une action (P1 à P5 du moteur) en mots.
pub fn priority_label(p: u8) -> &'static str {
    match p {
        1 => "Urgent",
        2 => "Important",
        3 => "Conseillé",
        4 => "Bonus",
        _ => "Plus tard",
    }
}

/// Clé d'image de l'icône d'élément (voir images.rs : préfixe `elem:`).
pub fn element_key(e: ElementId) -> String {
    format!("elem:{e:?}")
}

/// Clé d'image de l'icône de voie (préfixe `path:`).
pub fn path_key(p: PathId) -> String {
    format!("path:{p:?}")
}

/// Cases d'un afficheur à palettes : un caractère par case.
pub fn chars(s: &str) -> ModelRc<SharedString> {
    strings(s.chars().map(|c| c.to_string()))
}

/// Comparaison de noms à la française (sans accents ni casse), pour les tris.
pub fn name_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    normalize(a).cmp(&normalize(b)).then_with(|| a.cmp(b))
}

pub fn char_row(g: &GameData, e: &Entry<'_>) -> CharRow {
    let c = g.characters.get(&e.id);
    let pct = pct_of(e);
    let todo = e.report.and_then(|r| r.todo.first());
    let actions = if e.status == CharacterStatus::NoData { 0 } else { e.report.map_or(0, |r| r.todo.len()) };
    let mut a11y = vec![e.name.clone(), status_label(e.status).to_owned()];
    if let Some(p) = pct {
        a11y.push(format!("avancement {p} %"));
    }
    CharRow {
        id: e.id.as_str().into(),
        name: e.name.as_str().into(),
        name_upper: e.name.to_uppercase().into(),
        status: status_code(e.status),
        status_label: status_label(e.status).into(),
        pct: pct.unwrap_or(-1),
        pct_text: pct.map(|p| format!("{p} %")).unwrap_or_default().into(),
        pct_chars: chars(&pct.map_or_else(|| "--".to_owned(), |p| format!("{p}%"))),
        rarity: c.map_or(0, |c| i32::from(c.rarity)),
        element: c.map(|c| g.element_label(c.element).to_owned()).unwrap_or_default().into(),
        element_key: c.map(|c| element_key(c.element)).unwrap_or_default().into(),
        path: c.map(|c| g.path_label(c.path).to_owned()).unwrap_or_default().into(),
        path_key: c.map(|c| path_key(c.path)).unwrap_or_default().into(),
        actions: i32::try_from(actions).unwrap_or(i32::MAX),
        todo_label: todo.map(|t| priority_label(t.priority)).unwrap_or_default().into(),
        todo_priority: todo.map_or(0, |t| i32::from(t.priority)),
        todo_text: todo.map(|t| t.message.clone()).unwrap_or_default().into(),
        a11y: a11y.join(", ").into(),
    }
}

/// Icône de stat du jeu pour une stat de perso (pas d'icône officielle pour l'Allégresse).
pub fn char_stat_icon(k: CharStatKey) -> &'static str {
    use CharStatKey::*;
    match k {
        hp => "HPDelta",
        atk => "AttackDelta",
        def => "DefenceDelta",
        spd => "SpeedDelta",
        critRate => "CriticalChanceBase",
        critDmg => "CriticalDamageBase",
        breakEffect => "BreakDamageAddedRatioBase",
        effectHit => "StatusProbabilityBase",
        effectRes => "StatusResistanceBase",
        energyRegen => "SPRatioBase",
        healBoost => "HealRatioBase",
        elation => "",
    }
}

pub fn stat_icon_key(k: RelicStatKey) -> String {
    format!("stat:{}", k.key())
}

/// Texte d'une date ISO pour l'interface : « 12/03/2026 ».
pub fn fr_date(iso: &str) -> String {
    match (iso.get(0..4), iso.get(5..7), iso.get(8..10)) {
        (Some(y), Some(m), Some(d)) => format!("{d}/{m}/{y}"),
        _ => iso.to_owned(),
    }
}

// ------------------------------------------------------------------------------------------------ couleur

/// Couleur de ligne d'un élément, lisible sur la vitrine de nuit (#100d0c) : la couleur du jeu est
/// éclaircie par pas de 5 % vers le blanc jusqu'à 3:1 au moins (repère graphique, WCAG 1.4.11).
/// Même règle que `src/ui/color.ts`.
pub fn line_color(hex: &str) -> slint::Color {
    const STAGE: (u8, u8, u8) = (0x10, 0x0d, 0x0c);
    const FALLBACK: (u8, u8, u8) = (0x9a, 0xa2, 0xb5);
    // Couleur invalide : on part du gris neutre (comme la version web), puis même règle.
    let base = parse_hex(hex.trim()).unwrap_or(FALLBACK);
    for step in 0..=20 {
        let t = f64::from(step) * 0.05;
        let mix = |c: u8| -> u8 { (f64::from(c) + (255.0 - f64::from(c)) * t).round().clamp(0.0, 255.0) as u8 };
        let c = (mix(base.0), mix(base.1), mix(base.2));
        if contrast(c, STAGE) >= 3.0 {
            return rgb(c);
        }
    }
    rgb((255, 255, 255))
}

fn rgb(c: (u8, u8, u8)) -> slint::Color {
    slint::Color::from_rgb_u8(c.0, c.1, c.2)
}

fn parse_hex(s: &str) -> Option<(u8, u8, u8)> {
    let h = s.strip_prefix('#')?;
    if h.len() != 6 {
        return None;
    }
    let p = |i: usize| u8::from_str_radix(h.get(i..i + 2)?, 16).ok();
    Some((p(0)?, p(2)?, p(4)?))
}

fn luminance(c: (u8, u8, u8)) -> f64 {
    let ch = |v: u8| {
        let s = f64::from(v) / 255.0;
        if s <= 0.040_45 { s / 12.92 } else { ((s + 0.055) / 1.055).powf(2.4) }
    };
    0.2126 * ch(c.0) + 0.7152 * ch(c.1) + 0.0722 * ch(c.2)
}

pub fn contrast(a: (u8, u8, u8), b: (u8, u8, u8)) -> f64 {
    let (la, lb) = (luminance(a), luminance(b));
    let (hi, lo) = if la > lb { (la, lb) } else { (lb, la) };
    (hi + 0.05) / (lo + 0.05)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn line_color_reaches_three_to_one() {
        for hex in ["#8a7cf0", "#d0423a", "#3a5fd0", "#000000", "#ffffff"] {
            let c = line_color(hex);
            let ratio = contrast((c.red(), c.green(), c.blue()), (0x10, 0x0d, 0x0c));
            assert!(ratio >= 3.0, "{hex} -> {ratio}");
        }
        let c = line_color("pas une couleur");
        assert_eq!((c.red(), c.green(), c.blue()), (0x9a, 0xa2, 0xb5));
    }

    #[test]
    fn dates() {
        assert_eq!(fr_date("2026-03-12T10:00:00.000Z"), "12/03/2026");
    }
}

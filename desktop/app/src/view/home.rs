//! Accueil « Mes personnages » : le quai (prochain départ), le tableau des départs, puis la box en billets
//! par statut. Mêmes règles de tri et de choix que `src/ui/views/BoxView.tsx`.

use hsr_core::account::AccountState;
use hsr_core::data::GameData;
use hsr_core::engine::gap::CharacterStatus;
use hsr_core::prefs::UiPrefs;

use super::{Derived, Entry, char_row, entries, model, name_cmp};
use crate::{CharRow, Shelf};

/// Ordre des groupes : du plus urgent au moins urgent.
const ROW_ORDER: [CharacterStatus; 4] = [CharacterStatus::Alert, CharacterStatus::InProgress, CharacterStatus::Validated, CharacterStatus::NoData];

fn row_title(s: CharacterStatus) -> &'static str {
    match s {
        CharacterStatus::Alert => "À corriger",
        CharacterStatus::InProgress => "À améliorer",
        CharacterStatus::Validated => "Prêts",
        CharacterStatus::NoData => "Pas encore importés",
    }
}

pub struct HomeModel {
    pub filled: usize,
    pub box_count: usize,
    pub spot: Option<CharRow>,
    pub pinned: bool,
    pub board: Vec<CharRow>,
    pub recent: Vec<CharRow>,
    pub shelves: Vec<Shelf>,
    pub all_good: bool,
}

fn team_count(g: &GameData, id: &str) -> usize {
    g.teams.iter().filter(|t| t.core.iter().any(|c| c == id) || t.sustain_candidates.iter().any(|c| c == id)).count()
}

/// Groupes par statut ; dans chaque groupe, l'action la plus urgente d'abord, puis le moins avancé, puis
/// le perso présent dans le plus d'équipes, puis le nom.
pub fn shelves<'a>(g: &GameData, all: &[Entry<'a>]) -> Vec<(CharacterStatus, Vec<Entry<'a>>)> {
    ROW_ORDER
        .iter()
        .map(|status| {
            let mut items: Vec<Entry<'a>> = all.iter().filter(|e| e.status == *status).cloned().collect();
            items.sort_by(|a, b| {
                let pa = a.report.and_then(|r| r.todo.first()).map_or(9, |t| t.priority);
                let pb = b.report.and_then(|r| r.todo.first()).map_or(9, |t| t.priority);
                pa.cmp(&pb)
                    .then_with(|| a.completion.unwrap_or(2.0).total_cmp(&b.completion.unwrap_or(2.0)))
                    .then_with(|| team_count(g, &b.id).cmp(&team_count(g, &a.id)))
                    .then_with(|| name_cmp(&a.name, &b.name))
            });
            (*status, items)
        })
        .filter(|(_, items)| !items.is_empty())
        .collect()
}

pub fn build(g: &GameData, a: &AccountState, d: &Derived, prefs: &UiPrefs, picked: Option<&str>) -> HomeModel {
    let all = entries(g, a, d);
    let find = |id: &str| all.iter().find(|e| e.id == id);
    let groups = shelves(g, &all);
    let recent: Vec<&Entry<'_>> = prefs.recent_profiles.iter().filter_map(|id| find(id)).collect();
    let featured = groups.iter().find(|(s, _)| *s != CharacterStatus::NoData && *s != CharacterStatus::Validated).and_then(|(_, items)| items.first());
    let spot = picked.and_then(find).or(featured).or_else(|| recent.first().copied()).or_else(|| groups.first().and_then(|(_, items)| items.first()));

    // Tableau des départs : le prochain départ, les récents, puis les deux premiers de chaque groupe (8 au plus).
    let mut ids: Vec<&str> = Vec::new();
    let candidates = featured
        .map(|e| e.id.as_str())
        .into_iter()
        .chain(recent.iter().map(|e| e.id.as_str()))
        .chain(groups.iter().flat_map(|(_, items)| items.iter().take(2).map(|e| e.id.as_str())));
    for id in candidates {
        if !ids.contains(&id) {
            ids.push(id);
        }
    }
    ids.truncate(8);

    let filled = a.characters.len();
    HomeModel {
        filled,
        box_count: g.count_box_characters(),
        spot: spot.map(|e| char_row(g, e)),
        pinned: picked.is_none(),
        board: ids.iter().filter_map(|id| find(id)).map(|e| char_row(g, e)).collect(),
        recent: recent.iter().map(|e| char_row(g, e)).collect(),
        shelves: groups
            .iter()
            .map(|(status, items)| Shelf {
                status: super::status_code(*status),
                title: row_title(*status).into(),
                count_text: format!("{} perso{}", items.len(), if items.len() > 1 { "s" } else { "" }).into(),
                items: model(items.iter().map(|e| char_row(g, e)).collect()),
            })
            .collect(),
        all_good: filled > 0 && featured.is_none(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use hsr_core::account::load_demo;
    use hsr_core::data::game;

    #[test]
    fn empty_account_has_no_spot_board() {
        let Ok(g) = game() else { return };
        let a = AccountState::empty(&g.account.uid);
        let d = Derived::compute(g, &a);
        let m = build(g, &a, &d, &UiPrefs::default(), None);
        assert_eq!(m.filled, 0);
        assert!(m.recent.is_empty());
        assert_eq!(m.shelves.len(), 1, "seul le groupe « Pas encore importés »");
    }

    #[test]
    fn demo_puts_an_actionable_character_on_the_platform() {
        let Ok(g) = game() else { return };
        let mut a = AccountState::empty(&g.account.uid);
        let n = load_demo(&mut a, g, "2026-01-01T00:00:00.000Z");
        assert!(n > 0);
        let d = Derived::compute(g, &a);
        let m = build(g, &a, &d, &UiPrefs::default(), None);
        let spot = m.spot.as_ref().map(|s| s.status);
        assert!(matches!(spot, Some(1..=3)), "un perso renseigné est à quai : {spot:?}");
        assert!(m.board.len() >= 2 && m.board.len() <= 8);
        // Choisir une ligne la met à quai.
        let spot_id = m.spot.as_ref().map(|s| s.id.to_string());
        let other = m.board.iter().map(|r| r.id.to_string()).find(|id| Some(id) != spot_id.as_ref());
        if let Some(other) = other {
            let m2 = build(g, &a, &d, &UiPrefs::default(), Some(&other));
            assert_eq!(m2.spot.as_ref().map(|s| s.id.to_string()), Some(other));
            assert!(!m2.pinned);
        }
    }
}

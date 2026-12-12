//! « Modifier les critères » d'un perso : port de `BuildEditor.tsx`. Le brouillon vit côté Rust ; chaque
//! modification renvoie tout l'état à l'interface. L'enregistrement passe par la même validation que la
//! lecture d'un fichier (`validate_custom_build`), jamais une surcharge invalide n'est écrite.

use std::collections::BTreeMap;

use hsr_core::account::validate_custom_build;
use hsr_core::data::{GameData, SetKind};
use hsr_core::engine::resolver::ResolvedBuild;
use hsr_core::jsnum::js_num;
use hsr_core::stats::{CharStatKey, RelicSlot, RelicStatKey, SubstatKey, VARIABLE_SLOTS};
use hsr_core::types::{CustomBuildOverride, Threshold, ThresholdContext};
use slint::Model;

use super::relic::parse_decimal;
use super::{model, name_cmp, stat_icon_key, sync_model, sync_nested};
use crate::{Choice, CriteriaVM, MainEdit, SetToggle, StatToggle, ThresholdEdit, WeightEdit};

/// Paliers d'importance (identiques à la version web).
pub const STEPS: [f64; 5] = [0.0, 0.25, 0.5, 0.75, 1.0];

fn snap(w: f64) -> usize {
    STEPS.iter().enumerate().fold((0, f64::INFINITY), |(bi, bd), (i, s)| if (s - w).abs() < bd { (i, (s - w).abs()) } else { (bi, bd) }).0
}

/// Sous-stats réglables : les valeurs fixes suivent leur version en % (40 %), comme sur le web.
fn editable() -> impl Iterator<Item = SubstatKey> {
    SubstatKey::ALL.iter().copied().filter(|k| k.flat_to_percent().is_none())
}

#[derive(Debug, Clone)]
pub struct CriteriaDraft {
    pub profile_id: String,
    pub weights: BTreeMap<SubstatKey, f64>,
    pub mains: BTreeMap<RelicSlot, Vec<RelicStatKey>>,
    pub cavern: Vec<String>,
    pub planar: Vec<String>,
    /// Seuil et texte saisi (le texte reste tel quel tant qu'il n'est pas valide).
    pub thresholds: Vec<(Threshold, String)>,
    /// Adresse Prydwen personnalisée existante (conservée telle quelle).
    pub slug: Option<String>,
    pub error: String,
}

fn bound_value(t: &Threshold) -> Option<f64> {
    t.min.or(t.max)
}

impl CriteriaDraft {
    pub fn from_build(b: &ResolvedBuild, existing: Option<&CustomBuildOverride>) -> CriteriaDraft {
        CriteriaDraft {
            profile_id: b.profile_id.clone(),
            weights: b.weights.clone(),
            mains: VARIABLE_SLOTS.iter().map(|s| (*s, b.main_stats.get(s).map(|m| m.stats.clone()).unwrap_or_default())).collect(),
            cavern: b.cavern_sets.clone().unwrap_or_default(),
            planar: b.planar_sets.clone().unwrap_or_default(),
            thresholds: b.thresholds.iter().map(|t| (t.clone(), bound_value(t).map(js_num).unwrap_or_default())).collect(),
            slug: existing.and_then(|e| e.prydwen_slug.clone()),
            error: String::new(),
        }
    }

    pub fn set_weight(&mut self, key: &str, step: i32) {
        let (Some(k), Some(v)) = (SubstatKey::from_key(key), usize::try_from(step).ok().and_then(|i| STEPS.get(i))) else { return };
        if k.flat_to_percent().is_none() {
            self.weights.insert(k, *v);
        }
    }

    pub fn toggle_main(&mut self, g: &GameData, slot: &str, key: &str) {
        let (Some(slot), Some(stat)) = (RelicSlot::from_key(slot), RelicStatKey::from_key(key)) else { return };
        if !VARIABLE_SLOTS.contains(&slot) || !g.main_stat_pool(slot).contains(&stat) {
            return;
        }
        let list = self.mains.entry(slot).or_default();
        if let Some(i) = list.iter().position(|s| *s == stat) {
            list.remove(i);
        } else {
            list.push(stat);
        }
    }

    pub fn toggle_set(&mut self, g: &GameData, id: &str) {
        let list = match g.set_kind(id) {
            Some(SetKind::Cavern) => &mut self.cavern,
            Some(SetKind::Planar) => &mut self.planar,
            None => return,
        };
        if let Some(i) = list.iter().position(|s| s == id) {
            list.remove(i);
        } else {
            list.push(id.to_owned());
        }
    }

    pub fn set_threshold(&mut self, i: usize, raw: &str) {
        let Some((t, text)) = self.thresholds.get_mut(i) else { return };
        *text = raw.chars().filter(|c| c.is_ascii_digit() || *c == ',' || *c == '.').take(9).collect();
        let v = parse_decimal(text).filter(|v| (0.0..=1_000_000.0).contains(v));
        if t.max.is_some() && t.min.is_none() {
            t.max = v;
        } else {
            t.min = v;
        }
    }

    pub fn remove_threshold(&mut self, i: usize) {
        if i < self.thresholds.len() {
            self.thresholds.remove(i);
        }
    }

    pub fn add_threshold(&mut self, stat: &str) {
        let Some(stat) = CharStatKey::from_key(stat) else { return };
        if self.thresholds.len() >= 20 {
            return;
        }
        let t = Threshold { stat, min: Some(0.0), max: None, strict_max: false, ideal: None, context: ThresholdContext::Oc, blocking: false, note: None };
        self.thresholds.push((t, "0".to_owned()));
    }

    /// Surcharge à enregistrer, ou le message d'erreur à afficher.
    pub fn to_override(&self, now: &str) -> Result<CustomBuildOverride, String> {
        if let Some((t, _)) = self.thresholds.iter().find(|(t, _)| bound_value(t).is_none()) {
            return Err(format!("La valeur à atteindre pour « {} » n'est pas un nombre valide.", t.stat.label_fr()));
        }
        let o = CustomBuildOverride {
            weights: Some(editable().map(|k| (k, self.weights.get(&k).copied().unwrap_or(0.0))).collect()),
            main_stats: Some(self.mains.clone()),
            cavern_sets: (!self.cavern.is_empty()).then(|| self.cavern.clone()),
            planar_sets: (!self.planar.is_empty()).then(|| self.planar.clone()),
            thresholds: Some(self.thresholds.iter().map(|(t, _)| t.clone()).collect()),
            prydwen_slug: self.slug.clone(),
            updated_at: now.to_owned(),
        };
        validate_custom_build("critères", &o).map_err(|p| format!("Un critère n'est pas valide ({p})."))?;
        Ok(o)
    }
}

fn threshold_label(t: &Threshold) -> String {
    let bound = if t.max.is_some() && t.min.is_none() { "au plus" } else { "au moins" };
    let ctx = match t.context {
        ThresholdContext::Oc => "hors combat",
        ThresholdContext::Ic => "en combat",
    };
    format!("{} {bound} ({ctx})", t.stat.label_fr())
}

pub fn fill(vm: &CriteriaVM<'_>, g: &GameData, d: &CriteriaDraft, has_custom: bool) {
    sync_model(
        &vm.get_weights(),
        editable()
            .map(|k| WeightEdit {
                key: k.key().into(),
                label: k.stat().short_fr().into(),
                icon: stat_icon_key(k.stat()).into(),
                step: snap(d.weights.get(&k).copied().unwrap_or(0.0)) as i32,
            })
            .collect(),
        |m| vm.set_weights(m),
    );
    // Les boutons de stats principales sont dans une sous-liste : on la met à jour dans le modèle déjà
    // affiché (`sync_nested`), sinon chaque clic recréerait les boutons et le focus clavier serait perdu.
    let shown = vm.get_mains();
    sync_model(
        &shown,
        VARIABLE_SLOTS
            .iter()
            .enumerate()
            .map(|(i, slot)| {
                let on = d.mains.get(slot).cloned().unwrap_or_default();
                let options: Vec<StatToggle> =
                    g.main_stat_pool(*slot).into_iter().map(|m| StatToggle { key: m.key().into(), label: m.short_fr().into(), on: on.contains(&m) }).collect();
                MainEdit {
                    slot: slot.key().into(),
                    label: slot.label_fr().into(),
                    options: sync_nested(shown.row_data(i).filter(|old| old.slot.as_str() == slot.key()).map(|old| old.options), options),
                }
            })
            .collect(),
        |m| vm.set_mains(m),
    );
    let sets = |kind: SetKind, on: &[String]| {
        let mut v: Vec<SetToggle> = g
            .relic_sets
            .values()
            .filter(|s| s.kind == kind)
            .map(|s| SetToggle { id: s.id.as_str().into(), label: s.name.as_str().into(), icon: format!("set:{}", s.id).into(), on: on.contains(&s.id) })
            .collect();
        v.sort_by(|a, b| name_cmp(&a.label, &b.label));
        model(v)
    };
    vm.set_cavern(sets(SetKind::Cavern, &d.cavern));
    vm.set_planar(sets(SetKind::Planar, &d.planar));
    sync_model(
        &vm.get_thresholds(),
        d.thresholds.iter().map(|(t, raw)| ThresholdEdit { stat: t.stat.key().into(), label: threshold_label(t).into(), value: raw.as_str().into() }).collect(),
        |m| vm.set_thresholds(m),
    );
    sync_model(
        &vm.get_threshold_stats(),
        CharStatKey::ALL.iter().map(|k| Choice { value: k.key().into(), label: k.label_fr().into(), icon: "".into() }).collect(),
        |m| vm.set_threshold_stats(m),
    );
    vm.set_error(d.error.as_str().into());
    vm.set_has_custom(has_custom);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snap_picks_nearest_step() {
        assert_eq!(snap(0.0), 0);
        assert_eq!(snap(0.3), 1);
        assert_eq!(snap(0.9), 4);
        assert_eq!(snap(1.0), 4);
    }
}

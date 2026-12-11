//! Référentiel des stats HSR (port de `src/domain/stats.ts`).
//!
//! Les clés sont les identifiants de propriétés du jeu (StarRailRes, StarRailScore et Mihomo utilisent les
//! mêmes) : la (dé)sérialisation serde n'accepte que ces chaînes exactes, ce qui valide les entrées.
//! Les valeurs des rolls ne sont pas codées ici : elles viennent des données du jeu (`data.rs`).

use serde::{Deserialize, Serialize};

/// Emplacement d'une relique, dans l'ordre du jeu.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum RelicSlot {
    Head,
    Hand,
    Body,
    Foot,
    Neck,
    Object,
}

pub const RELIC_SLOTS: [RelicSlot; 6] = [
    RelicSlot::Head,
    RelicSlot::Hand,
    RelicSlot::Body,
    RelicSlot::Foot,
    RelicSlot::Neck,
    RelicSlot::Object,
];

impl RelicSlot {
    /// Clé du jeu (« HEAD », « NECK »…).
    pub fn key(self) -> &'static str {
        match self {
            RelicSlot::Head => "HEAD",
            RelicSlot::Hand => "HAND",
            RelicSlot::Body => "BODY",
            RelicSlot::Foot => "FOOT",
            RelicSlot::Neck => "NECK",
            RelicSlot::Object => "OBJECT",
        }
    }
    pub fn from_key(k: &str) -> Option<Self> {
        RELIC_SLOTS.into_iter().find(|s| s.key() == k)
    }
    /// Libellé affiché.
    pub fn label_fr(self) -> &'static str {
        match self {
            RelicSlot::Head => "Tête",
            RelicSlot::Hand => "Mains",
            RelicSlot::Body => "Corps",
            RelicSlot::Foot => "Pieds",
            RelicSlot::Neck => "Sphère",
            RelicSlot::Object => "Corde",
        }
    }
    pub fn is_cavern(self) -> bool {
        matches!(self, RelicSlot::Head | RelicSlot::Hand | RelicSlot::Body | RelicSlot::Foot)
    }
    /// Emplacements dont la stat principale est variable (règle « mauvaise main stat = à recycler »).
    pub fn has_variable_main(self) -> bool {
        !matches!(self, RelicSlot::Head | RelicSlot::Hand)
    }
    /// Index StarRailScore (« 1 » à « 6 »).
    pub fn score_index(self) -> &'static str {
        match self {
            RelicSlot::Head => "1",
            RelicSlot::Hand => "2",
            RelicSlot::Body => "3",
            RelicSlot::Foot => "4",
            RelicSlot::Neck => "5",
            RelicSlot::Object => "6",
        }
    }
}

/// Emplacements à stat principale variable (même ordre que `VARIABLE_SLOTS` côté TypeScript).
pub const VARIABLE_SLOTS: [RelicSlot; 4] = [RelicSlot::Body, RelicSlot::Foot, RelicSlot::Neck, RelicSlot::Object];

macro_rules! stat_enum {
    ($(#[$meta:meta])* $name:ident { $($variant:ident),+ $(,)? }) => {
        $(#[$meta])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
        pub enum $name { $($variant),+ }
        impl $name {
            pub const ALL: &'static [$name] = &[$($name::$variant),+];
            /// Clé du jeu, identique au nom de la variante.
            pub fn key(self) -> &'static str {
                match self { $($name::$variant => stringify!($variant)),+ }
            }
            pub fn from_key(k: &str) -> Option<Self> {
                match k { $(stringify!($variant) => Some($name::$variant),)+ _ => None }
            }
        }
    };
}

stat_enum!(
    /// Les 12 sous-stats possibles sur une relique (données du jeu), dans l'ordre du jeu.
    SubstatKey {
        HPDelta,
        AttackDelta,
        DefenceDelta,
        HPAddedRatio,
        AttackAddedRatio,
        DefenceAddedRatio,
        SpeedDelta,
        CriticalChanceBase,
        CriticalDamageBase,
        StatusProbabilityBase,
        StatusResistanceBase,
        BreakDamageAddedRatioBase,
    }
);

stat_enum!(
    /// Toute stat possible sur une relique : les 12 sous-stats puis les stats uniquement principales.
    RelicStatKey {
        HPDelta,
        AttackDelta,
        DefenceDelta,
        HPAddedRatio,
        AttackAddedRatio,
        DefenceAddedRatio,
        SpeedDelta,
        CriticalChanceBase,
        CriticalDamageBase,
        StatusProbabilityBase,
        StatusResistanceBase,
        BreakDamageAddedRatioBase,
        HealRatioBase,
        SPRatioBase,
        PhysicalAddedRatio,
        FireAddedRatio,
        IceAddedRatio,
        ThunderAddedRatio,
        WindAddedRatio,
        QuantumAddedRatio,
        ImaginaryAddedRatio,
    }
);

impl From<SubstatKey> for RelicStatKey {
    fn from(k: SubstatKey) -> Self {
        // Les deux énumérations partagent les clés du jeu : la conversion passe par la clé.
        RelicStatKey::from_key(k.key()).unwrap_or(RelicStatKey::HPDelta)
    }
}

impl RelicStatKey {
    pub fn as_substat(self) -> Option<SubstatKey> {
        SubstatKey::from_key(self.key())
    }
    /// Stat affichée en % (valeurs internes en unités d'affichage : 6.48 = 6,48 %).
    pub fn is_percent(self) -> bool {
        !matches!(self, RelicStatKey::HPDelta | RelicStatKey::AttackDelta | RelicStatKey::DefenceDelta | RelicStatKey::SpeedDelta)
    }
    /// Libellé court (interface dense).
    pub fn short_fr(self) -> &'static str {
        use RelicStatKey::*;
        match self {
            HPDelta => "PV",
            AttackDelta => "ATQ",
            DefenceDelta => "DÉF",
            HPAddedRatio => "PV%",
            AttackAddedRatio => "ATQ%",
            DefenceAddedRatio => "DÉF%",
            SpeedDelta => "VIT",
            CriticalChanceBase => "TC",
            CriticalDamageBase => "DC",
            StatusProbabilityBase => "EHR",
            StatusResistanceBase => "RÉS",
            BreakDamageAddedRatioBase => "Rupture",
            HealRatioBase => "Soins",
            SPRatioBase => "ERR",
            PhysicalAddedRatio => "DGT Phys.",
            FireAddedRatio => "DGT Feu",
            IceAddedRatio => "DGT Glace",
            ThunderAddedRatio => "DGT Foudre",
            WindAddedRatio => "DGT Vent",
            QuantumAddedRatio => "DGT Quant.",
            ImaginaryAddedRatio => "DGT Imag.",
        }
    }
}

impl SubstatKey {
    pub fn stat(self) -> RelicStatKey {
        self.into()
    }
    pub fn is_percent(self) -> bool {
        self.stat().is_percent()
    }
    /// Stat plate -> son équivalent en % (règle Fribbels « plate = 40 % du poids % »).
    pub fn flat_to_percent(self) -> Option<SubstatKey> {
        match self {
            SubstatKey::HPDelta => Some(SubstatKey::HPAddedRatio),
            SubstatKey::AttackDelta => Some(SubstatKey::AttackAddedRatio),
            SubstatKey::DefenceDelta => Some(SubstatKey::DefenceAddedRatio),
            _ => None,
        }
    }
}

pub const FLAT_STAT_WEIGHT_RATIO: f64 = 0.4;

stat_enum!(
    /// Stats totales d'un personnage hors combat (paliers).
    #[allow(non_camel_case_types)]
    CharStatKey {
        hp,
        atk,
        def,
        spd,
        critRate,
        critDmg,
        breakEffect,
        effectHit,
        effectRes,
        energyRegen,
        healBoost,
        elation,
    }
);

impl CharStatKey {
    pub fn label_fr(self) -> &'static str {
        use CharStatKey::*;
        match self {
            hp => "PV",
            atk => "ATQ",
            def => "DÉF",
            spd => "VIT",
            critRate => "TC",
            critDmg => "DC",
            breakEffect => "Rupture",
            effectHit => "EHR",
            effectRes => "RÉS Effet",
            energyRegen => "ERR",
            healBoost => "Soins",
            elation => "Allégresse",
        }
    }
    pub fn is_percent(self) -> bool {
        !matches!(self, CharStatKey::hp | CharStatKey::atk | CharStatKey::def | CharStatKey::spd)
    }
    /// Sous-stat correspondante (cohérence palier / poids).
    pub fn substat(self) -> Option<SubstatKey> {
        use CharStatKey::*;
        match self {
            hp => Some(SubstatKey::HPAddedRatio),
            atk => Some(SubstatKey::AttackAddedRatio),
            def => Some(SubstatKey::DefenceAddedRatio),
            spd => Some(SubstatKey::SpeedDelta),
            critRate => Some(SubstatKey::CriticalChanceBase),
            critDmg => Some(SubstatKey::CriticalDamageBase),
            breakEffect => Some(SubstatKey::BreakDamageAddedRatioBase),
            effectHit => Some(SubstatKey::StatusProbabilityBase),
            effectRes => Some(SubstatKey::StatusResistanceBase),
            energyRegen | healBoost | elation => None,
        }
    }
}

pub const RELIC_MAX_LEVEL: u32 = 15;
/// 5★ : une amélioration de sous-stat tous les 3 niveaux, 5 au total.
pub const RELIC_UPGRADE_STEP: u32 = 3;
pub const RELIC_MAX_UPGRADES: u32 = 5;
pub const MAX_SUBSTATS: usize = 4;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn substats_are_a_prefix_of_relic_stats() {
        for (i, s) in SubstatKey::ALL.iter().enumerate() {
            assert_eq!(RelicStatKey::ALL[i].key(), s.key());
            assert_eq!(s.stat().as_substat(), Some(*s));
        }
        assert_eq!(RelicStatKey::ALL.len(), 21);
    }

    #[test]
    fn serde_uses_game_keys() {
        assert_eq!(serde_json::to_string(&RelicSlot::Object).ok().as_deref(), Some("\"OBJECT\""));
        assert_eq!(serde_json::from_str::<SubstatKey>("\"SpeedDelta\"").ok(), Some(SubstatKey::SpeedDelta));
        assert!(serde_json::from_str::<SubstatKey>("\"HealRatioBase\"").is_err());
        assert_eq!(serde_json::from_str::<CharStatKey>("\"critRate\"").ok(), Some(CharStatKey::critRate));
    }
}

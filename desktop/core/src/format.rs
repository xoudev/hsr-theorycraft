//! Écriture des valeurs affichées, identique à l'appli web (`src/ui/format.ts`).

use crate::jsnum::js_to_fixed;
use crate::stats::RelicStatKey;

/// « 6.5% » pour une stat en %, « 2.6 » pour la VIT, « 705 » pour une stat plate.
pub fn fmt_stat_value(stat: RelicStatKey, value: f64) -> String {
    if stat.is_percent() {
        format!("{}%", js_to_fixed(value, 1))
    } else if stat == RelicStatKey::SpeedDelta {
        js_to_fixed(value, 1)
    } else {
        js_to_fixed(value, 0)
    }
}

/// « 72.4% ».
pub fn fmt_pct(n: f64) -> String {
    format!("{}%", js_to_fixed(n, 1))
}

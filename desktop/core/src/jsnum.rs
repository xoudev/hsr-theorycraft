//! Arrondis et écritures de nombres identiques à JavaScript.
//!
//! Le moteur TypeScript reste la référence : pour que l'appli de bureau affiche exactement les mêmes
//! verdicts et les mêmes textes, les arrondis reproduisent `Math.round`, `Number#toFixed` et `String(n)`.
//! Différences avec Rust qu'on corrige ici :
//!  - `f64::round` arrondit les demis loin de zéro (-0,5 -> -1) alors que `Math.round(-0.5)` vaut -0 ;
//!  - `format!("{:.1}")` arrondit les demis exacts au pair (0,25 -> « 0.2 ») alors que `toFixed` prend le
//!    plus grand (0,25 -> « 0.3 ») ;
//!  - `-0` s'écrit « -0 » en Rust et « 0 » en JavaScript.

/// `Math.round` : entier le plus proche, les demis vers +∞.
pub fn js_round(x: f64) -> f64 {
    if !x.is_finite() {
        return x;
    }
    let f = x.floor();
    if x - f >= 0.5 { f + 1.0 } else { f }
}

/// `Math.round(n * 100) / 100`.
pub fn round2(x: f64) -> f64 {
    js_round(x * 100.0) / 100.0
}

/// `Math.round(n * 10) / 10`.
pub fn round1(x: f64) -> f64 {
    js_round(x * 10.0) / 10.0
}

/// `Math.round(n * 10 ** d) / 10 ** d`.
pub fn round_to(x: f64, digits: i32) -> f64 {
    let p = 10f64.powi(digits);
    js_round(x * p) / p
}

/// `String(n)` pour les nombres de l'appli (pas d'écriture exponentielle dans nos plages de valeurs).
pub fn js_num(x: f64) -> String {
    if x == 0.0 {
        return "0".to_owned();
    }
    if x.is_nan() {
        return "NaN".to_owned();
    }
    if x.is_infinite() {
        return if x > 0.0 { "Infinity".to_owned() } else { "-Infinity".to_owned() };
    }
    // Rust écrit la plus courte représentation qui relit le même nombre, comme JavaScript.
    format!("{x}")
}

/// `Number#toFixed(digits)` : arrondi au plus proche sur la valeur binaire exacte, un demi exact vers
/// la plus grande valeur absolue (« pick the larger n », appliqué à |x| puis signe remis).
pub fn js_to_fixed(x: f64, digits: usize) -> String {
    if !x.is_finite() {
        return js_num(x);
    }
    let negative = x < 0.0;
    // Écriture décimale exacte de |x| (au-delà de 40 chiffres, la différence ne peut plus créer de demi).
    let exact = format!("{:.*}", digits + 40, x.abs());
    let (int_part, frac_part) = exact.split_once('.').unwrap_or((exact.as_str(), ""));
    let mut digits_vec: Vec<u8> = int_part.bytes().chain(frac_part.bytes().take(digits)).map(|b| b - b'0').collect();
    let rest = &frac_part[digits.min(frac_part.len())..];
    let round_up = match rest.as_bytes().first() {
        Some(b) if *b > b'5' => true,
        Some(b'5') => true, // demi exact ou au-dessus : vers le haut
        _ => false,
    };
    if round_up {
        let mut i = digits_vec.len();
        loop {
            if i == 0 {
                digits_vec.insert(0, 1);
                break;
            }
            i -= 1;
            if digits_vec[i] == 9 {
                digits_vec[i] = 0;
            } else {
                digits_vec[i] += 1;
                break;
            }
        }
    }
    let int_len = digits_vec.len() - digits;
    let mut out = String::with_capacity(digits_vec.len() + 2);
    // Comme JavaScript : le signe vient de x, même si l'arrondi donne zéro ((-0.04).toFixed(1) = « -0.0 »).
    if negative {
        out.push('-');
    }
    for d in &digits_vec[..int_len] {
        out.push(char::from(b'0' + d));
    }
    if digits > 0 {
        out.push('.');
        for d in &digits_vec[int_len..] {
            out.push(char::from(b'0' + d));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn math_round_matches_js() {
        assert_eq!(js_round(-120.5), -120.0);
        assert_eq!(js_round(120.5), 121.0);
        assert_eq!(js_round(0.499_999_999_999_999_94), 0.0);
        assert_eq!(js_round(-0.4), 0.0);
        assert_eq!(round1(-12.05), -12.0);
    }

    #[test]
    fn to_fixed_matches_js() {
        assert_eq!(js_to_fixed(0.25, 1), "0.3");
        assert_eq!(js_to_fixed(2.5, 0), "3");
        assert_eq!(js_to_fixed(12.5, 0), "13");
        assert_eq!(js_to_fixed(1.005, 2), "1.00");
        assert_eq!(js_to_fixed(99.96, 1), "100.0");
        assert_eq!(js_to_fixed(9.5, 0), "10");
        assert_eq!(js_to_fixed(-1.25, 1), "-1.3");
        assert_eq!(js_to_fixed(-0.04, 1), "-0.0");
        assert_eq!(js_to_fixed(-0.0, 1), "0.0");
        assert_eq!(js_to_fixed(62.0, 0), "62");
        assert_eq!(js_to_fixed(6.48, 1), "6.5");
    }

    #[test]
    fn num_string_matches_js() {
        assert_eq!(js_num(160.0), "160");
        assert_eq!(js_num(-0.0), "0");
        assert_eq!(js_num(12.3), "12.3");
        assert_eq!(js_num(-1.2), "-1.2");
    }
}

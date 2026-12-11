//! Recherche tolérante (port de `src/ui/search.ts`) : minuscules sans accents, tous les mots doivent apparaître.

use crate::data::strip_accents;

pub fn normalize(s: &str) -> String {
    strip_accents(s).to_lowercase()
}

/// `haystack` doit déjà être normalisé.
pub fn matches(haystack: &str, query: &str) -> bool {
    normalize(query).split_whitespace().all(|t| haystack.contains(t))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accents_and_case_are_ignored() {
        let h = normalize("Pionnier (Allégresse)");
        assert!(matches(&h, "ALLEGRESSE pion"));
        assert!(!matches(&h, "harmonie"));
        assert!(matches(&h, "   "));
    }
}

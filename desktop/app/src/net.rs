//! Réseau. Deux usages seulement, deux hôtes seulement :
//!  - la vitrine publique d'un compte (API Mihomo, `api.mihomo.me`), à la demande de l'utilisateur ;
//!  - les images du jeu (dépôt StarRailRes servi par `cdn.jsdelivr.net`), mises en cache sur le disque.
//!
//! Règles : HTTPS seulement, certificats vérifiés par le magasin du système (rustls + platform-verifier),
//! aucune redirection suivie, délai total et taille de réponse bornés, liste blanche d'hôtes vérifiée avant
//! chaque requête. Aucun secret : ces deux services sont publics et ne demandent pas de clé.
//! Le proxy éventuel est lu dans l'environnement (HTTPS_PROXY), comme le fait ureq par défaut.

use std::sync::OnceLock;
use std::time::Duration;

use ureq::Agent;
use ureq::tls::{RootCerts, TlsConfig};

/// Hôtes joignables (comparaison exacte, après analyse de l'URL).
const ALLOWED_HOSTS: [&str; 2] = ["api.mihomo.me", "cdn.jsdelivr.net"];

/// Erreur réseau montrée à l'utilisateur : un message court, sans détail technique.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NetError(pub String);

impl std::fmt::Display for NetError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

fn agent() -> &'static Agent {
    static AGENT: OnceLock<Agent> = OnceLock::new();
    AGENT.get_or_init(|| {
        let config = Agent::config_builder()
            .https_only(true)
            .max_redirects(0)
            .timeout_global(Some(Duration::from_secs(25)))
            .timeout_connect(Some(Duration::from_secs(10)))
            .http_status_as_error(false)
            .user_agent(concat!("hsr-theorycraft-desktop/", env!("CARGO_PKG_VERSION")))
            .tls_config(TlsConfig::builder().root_certs(RootCerts::PlatformVerifier).build())
            .build();
        config.into()
    })
}

/// Hôte d'une URL `https://hôte/...` (sans port, sans identifiants). `None` si l'URL n'a pas cette forme.
pub fn https_host(url: &str) -> Option<&str> {
    let rest = url.strip_prefix("https://")?;
    let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let host = &rest[..end];
    // Refus des formes qui pourraient tromper la comparaison (identifiants, port, IPv6 littérale).
    if host.is_empty() || host.contains(['@', ':', '[', ']', '\\']) {
        return None;
    }
    Some(host)
}

/// Vrai si l'URL vise un hôte de la liste blanche.
pub fn is_allowed(url: &str) -> bool {
    https_host(url).is_some_and(|h| ALLOWED_HOSTS.contains(&h))
}

/// Télécharge une ressource entière, bornée à `max_bytes`.
pub fn fetch(url: &str, max_bytes: u64) -> Result<Vec<u8>, NetError> {
    if !is_allowed(url) {
        return Err(NetError("Adresse refusée : l'appli ne contacte que les services prévus.".to_owned()));
    }
    let mut resp = agent().get(url).call().map_err(|e| NetError(describe(&e)))?;
    let status = resp.status().as_u16();
    match status {
        200 => {}
        404 => return Err(NetError("Introuvable (404).".to_owned())),
        429 => return Err(NetError("Le service limite les requêtes : réessaie dans une minute.".to_owned())),
        s if s >= 500 => return Err(NetError(format!("Le service ne répond pas correctement ({s}). Réessaie plus tard."))),
        s => return Err(NetError(format!("Réponse inattendue du service ({s})."))),
    }
    resp.body_mut().with_config().limit(max_bytes).read_to_vec().map_err(|e| NetError(describe(&e)))
}

/// Message lisible pour une erreur ureq (le détail technique n'est jamais montré).
fn describe(e: &ureq::Error) -> String {
    match e {
        ureq::Error::Timeout(_) => "Le service met trop de temps à répondre. Vérifie ta connexion et réessaie.".to_owned(),
        ureq::Error::BodyExceedsLimit(_) => "Réponse trop volumineuse : refusée par sécurité.".to_owned(),
        ureq::Error::HostNotFound => "Service introuvable : es-tu connecté à Internet ?".to_owned(),
        ureq::Error::ConnectionFailed => "Connexion impossible : es-tu connecté à Internet ?".to_owned(),
        ureq::Error::Tls(_) | ureq::Error::Rustls(_) => "Connexion sécurisée refusée (certificat non valide).".to_owned(),
        ureq::Error::Io(_) => "La connexion a été coupée. Réessaie.".to_owned(),
        _ => "Erreur réseau. Réessaie.".to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allowlist() {
        assert!(is_allowed("https://api.mihomo.me/sr_info_parsed/700638156?lang=fr"));
        assert!(is_allowed("https://cdn.jsdelivr.net/gh/Mar-7th/StarRailRes@master/icon/character/1005.png"));
        assert!(!is_allowed("http://cdn.jsdelivr.net/x.png"));
        assert!(!is_allowed("https://cdn.jsdelivr.net.evil.example/x.png"));
        assert!(!is_allowed("https://user@cdn.jsdelivr.net/x.png"));
        assert!(!is_allowed("https://cdn.jsdelivr.net:444/x.png"));
        assert!(!is_allowed("https://example.com/?u=https://cdn.jsdelivr.net/"));
        assert_eq!(https_host("https://api.mihomo.me"), Some("api.mihomo.me"));
    }
}

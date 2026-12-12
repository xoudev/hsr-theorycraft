//! Images du jeu (dépôt StarRailRes) : chargées en arrière-plan, gardées en cache sur le disque.
//!
//! L'interface demande une image par sa clé (`Images.get("art:1005", gen)`). Si elle est prête, elle est
//! rendue tout de suite ; sinon une tâche part sur un des fils de chargement (disque, puis réseau si
//! l'utilisateur l'autorise), et l'interface montre un repli en attendant. Quand des images arrivent,
//! `Images.gen` augmente (regroupé toutes les 60 ms) et les liaisons qui la lisent se réévaluent.
//!
//! Sécurité : le chemin d'une image vient des données embarquées (validé au chargement par
//! `is_asset_path` : pas de « .. », pas d'URL), l'URL est construite à partir de l'hôte prévu, le contenu
//! doit commencer par la signature PNG et se décoder avec des limites (dimensions, mémoire) avant d'être
//! écrit en cache ou affiché.

use std::cell::RefCell;
use std::collections::HashMap;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use hsr_core::data::{GameData, game, is_asset_path};
use hsr_core::stats::RelicSlot;
use slint::{ComponentHandle, Image, Rgba8Pixel, SharedPixelBuffer};

use crate::AppWindow;

/// Taille maximale d'un fichier image téléchargé.
const MAX_IMAGE_BYTES: u64 = 8 * 1024 * 1024;
const PNG_SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
const WORKERS: usize = 4;

enum Slot {
    Pending,
    Ready(Image),
    Failed,
}

struct Job {
    key: String,
    asset: String,
    max_dim: u32,
}

thread_local! {
    static LOADED: RefCell<HashMap<String, Slot>> = RefCell::new(HashMap::new());
    static APP: RefCell<Option<slint::Weak<AppWindow>>> = const { RefCell::new(None) };
    static BUMP: RefCell<Option<slint::Timer>> = const { RefCell::new(None) };
    static QUEUE: RefCell<Option<Sender<Job>>> = const { RefCell::new(None) };
}

/// Autorisation de télécharger (réglage « Images depuis Internet »). Lue par les fils de chargement.
static NET_ALLOWED: AtomicBool = AtomicBool::new(true);

/// Démarre le service : fils de chargement et rappel `Images.get`.
pub fn install(app: &AppWindow, cache_dir: PathBuf, net_allowed: bool) {
    NET_ALLOWED.store(net_allowed, Ordering::Relaxed);
    let (tx, rx) = channel::<Job>();
    let rx = Arc::new(Mutex::new(rx));
    for i in 0..WORKERS {
        let rx = Arc::clone(&rx);
        let dir = cache_dir.clone();
        // Un fil qui ne démarre pas réduit seulement le parallélisme ; s'il n'en démarre aucun, les images
        // restent sur leur repli (texte), l'appli reste utilisable.
        let _ = std::thread::Builder::new().name(format!("images-{i}")).spawn(move || worker(&rx, &dir));
    }
    QUEUE.with(|q| *q.borrow_mut() = Some(tx));
    APP.with(|a| *a.borrow_mut() = Some(app.as_weak()));
    app.global::<crate::Images>().on_get(|key, _gen| get(key.as_str()));
}

pub fn set_net_allowed(allowed: bool) {
    NET_ALLOWED.store(allowed, Ordering::Relaxed);
    if allowed {
        // Les images qui avaient échoué faute de réseau peuvent maintenant être retentées.
        LOADED.with(|l| l.borrow_mut().retain(|_, s| !matches!(s, Slot::Failed)));
        bump_soon();
    }
}

/// Vide le cache disque et la mémoire ; les images visibles se rechargent.
pub fn clear_cache(cache_dir: &Path) -> std::io::Result<()> {
    let dir = cache_dir.join("assets");
    let res = if dir.exists() { std::fs::remove_dir_all(&dir) } else { Ok(()) };
    LOADED.with(|l| l.borrow_mut().clear());
    bump_soon();
    res
}

/// Image prête pour cette clé, sinon une image vide (et la tâche de chargement est lancée une fois).
fn get(key: &str) -> Image {
    let state = LOADED.with(|l| match l.borrow().get(key) {
        Some(Slot::Ready(img)) => Some(Some(img.clone())),
        Some(Slot::Pending | Slot::Failed) => Some(None),
        None => None,
    });
    if let Some(found) = state {
        return found.unwrap_or_default();
    }
    let Some((asset, max_dim)) = game().ok().and_then(|g| resolve(g, key)) else {
        LOADED.with(|l| l.borrow_mut().insert(key.to_owned(), Slot::Failed));
        return Image::default();
    };
    LOADED.with(|l| l.borrow_mut().insert(key.to_owned(), Slot::Pending));
    let sent = QUEUE.with(|q| q.borrow().as_ref().is_some_and(|tx| tx.send(Job { key: key.to_owned(), asset, max_dim }).is_ok()));
    if !sent {
        LOADED.with(|l| l.borrow_mut().insert(key.to_owned(), Slot::Failed));
    }
    Image::default()
}

/// Chemin StarRailRes et taille maximale (plus grand côté, en pixels) pour une clé.
pub fn resolve(g: &GameData, key: &str) -> Option<(String, u32)> {
    let (kind, rest) = key.split_once(':')?;
    let (asset, max_dim): (Option<&str>, u32) = match kind {
        "art" => (g.characters.get(rest).and_then(|c| c.preview.as_deref()), 640),
        "portrait" => (g.characters.get(rest).and_then(|c| c.portrait.as_deref()), 1400),
        "icon" => (g.characters.get(rest).map(|c| c.icon.as_str()), 192),
        "set" => (g.relic_sets.get(rest).map(|s| s.icon.as_str()), 160),
        "piece" => {
            let (set, slot) = rest.split_once(':')?;
            let slot = RelicSlot::from_key(slot)?;
            let s = g.relic_sets.get(set)?;
            (s.piece_icons.as_ref().and_then(|p| p.get(&slot)).map(String::as_str).or(Some(s.icon.as_str())), 160)
        }
        "cone" => (g.light_cones.get(rest).map(|c| c.icon.as_str()), 192),
        "cone-art" => (g.light_cones.get(rest).and_then(|c| c.preview.as_deref()), 640),
        "elem" => (g.labels.element_icons.as_ref().and_then(|m| m.iter().find(|(k, _)| format!("{k:?}") == rest).map(|(_, v)| v.as_str())), 96),
        "path" => (g.labels.path_icons.as_ref().and_then(|m| m.iter().find(|(k, _)| format!("{k:?}") == rest).map(|(_, v)| v.as_str())), 96),
        "stat" => (g.labels.property_icons.as_ref().and_then(|m| m.get(rest)).map(String::as_str), 96),
        _ => (None, 0),
    };
    let asset = asset?;
    is_asset_path(asset).then(|| (asset.to_owned(), max_dim))
}

fn worker(rx: &Mutex<Receiver<Job>>, cache_dir: &Path) {
    loop {
        // Un verrou empoisonné (fil voisin qui a paniqué) n'arrête pas les autres : on reprend la file.
        let job = match rx.lock() {
            Ok(guard) => guard.recv(),
            Err(poisoned) => poisoned.into_inner().recv(),
        };
        let Ok(job) = job else { return };
        let result = load(&job, cache_dir);
        let key = job.key;
        let _ = slint::invoke_from_event_loop(move || deliver(key, result));
    }
}

fn load(job: &Job, cache_dir: &Path) -> Option<SharedPixelBuffer<Rgba8Pixel>> {
    let file = cache_dir.join("assets").join(&job.asset);
    let bytes = match std::fs::read(&file) {
        Ok(b) if b.starts_with(&PNG_SIGNATURE) => b,
        _ => {
            if !NET_ALLOWED.load(Ordering::Relaxed) {
                return None;
            }
            let g = game().ok()?;
            let b = crate::net::fetch(&g.icon_url(&job.asset), MAX_IMAGE_BYTES).ok()?;
            if !b.starts_with(&PNG_SIGNATURE) {
                return None;
            }
            // Décodage d'essai avant d'écrire : un fichier corrompu n'entre pas dans le cache.
            let decoded = decode(&b, job.max_dim)?;
            write_cache(&file, &b);
            return Some(decoded);
        }
    };
    decode(&bytes, job.max_dim)
}

fn decode(bytes: &[u8], max_dim: u32) -> Option<SharedPixelBuffer<Rgba8Pixel>> {
    let mut reader = image::ImageReader::with_format(Cursor::new(bytes), image::ImageFormat::Png);
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(4096);
    limits.max_image_height = Some(4096);
    limits.max_alloc = Some(96 * 1024 * 1024);
    reader.limits(limits);
    let mut img = reader.decode().ok()?;
    if img.width() > max_dim || img.height() > max_dim {
        img = img.resize(max_dim, max_dim, image::imageops::FilterType::CatmullRom);
    }
    let rgba = img.to_rgba8();
    Some(SharedPixelBuffer::clone_from_slice(rgba.as_raw(), rgba.width(), rgba.height()))
}

fn write_cache(file: &Path, bytes: &[u8]) {
    let Some(dir) = file.parent() else { return };
    if std::fs::create_dir_all(dir).is_err() {
        return;
    }
    let tmp = file.with_extension("png.tmp");
    // Échec d'écriture du cache : l'image reste affichée, elle sera simplement retéléchargée plus tard.
    if std::fs::write(&tmp, bytes).is_ok() && std::fs::rename(&tmp, file).is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
}

fn deliver(key: String, result: Option<SharedPixelBuffer<Rgba8Pixel>>) {
    let slot = match result {
        Some(buf) => Slot::Ready(Image::from_rgba8(buf)),
        None => Slot::Failed,
    };
    let ready = matches!(slot, Slot::Ready(_));
    LOADED.with(|l| l.borrow_mut().insert(key, slot));
    if ready {
        bump_soon();
    }
}

/// Fait savoir à l'interface que de nouvelles images sont prêtes (une fois par lot de 60 ms).
fn bump_soon() {
    BUMP.with(|b| {
        let mut b = b.borrow_mut();
        if b.as_ref().is_some_and(slint::Timer::running) {
            return;
        }
        let timer = slint::Timer::default();
        timer.start(slint::TimerMode::SingleShot, Duration::from_millis(60), || {
            APP.with(|a| {
                if let Some(app) = a.borrow().as_ref().and_then(slint::Weak::upgrade) {
                    let images = app.global::<crate::Images>();
                    images.set_gen(images.get_gen().wrapping_add(1));
                }
            });
        });
        *b = Some(timer);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_resolve_to_valid_assets() {
        let Ok(g) = game() else { return };
        let id = g.box_profiles.first().map(|b| b.id.clone()).unwrap_or_default();
        assert!(resolve(g, &format!("icon:{id}")).is_some());
        assert!(resolve(g, "elem:Fire").is_some());
        assert!(resolve(g, "path:Warrior").is_some());
        assert!(resolve(g, "stat:CriticalChanceBase").is_some());
        assert!(resolve(g, "piece:101:HEAD").is_some());
        assert!(resolve(g, "art:../../etc/passwd").is_none());
        assert!(resolve(g, "nope:1").is_none());
    }

    /// Les clés que les vues envoient à l'interface (icônes d'élément et de voie de chaque perso de la box)
    /// doivent toutes mener à une image : une clé mal formée ne s'affiche jamais, sans aucune erreur.
    #[test]
    fn view_keys_for_every_box_profile_resolve() {
        let Ok(g) = game() else { return };
        for b in &g.box_profiles {
            let Some(c) = g.characters.get(&b.id) else { continue };
            let elem = crate::view::element_key(c.element);
            let path = crate::view::path_key(c.path);
            assert!(resolve(g, &elem).is_some(), "{elem}");
            assert!(resolve(g, &path).is_some(), "{path}");
        }
    }

    #[test]
    fn decode_rejects_garbage() {
        assert!(decode(b"\x89PNG\r\n\x1a\nnot a png", 64).is_none());
    }
}

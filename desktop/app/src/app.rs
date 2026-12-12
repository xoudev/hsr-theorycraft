//! Contrôleur : garde l'état (compte, préférences, brouillons), branche chaque rappel de l'interface et
//! renvoie à l'interface des modèles déjà prêts (voir `view`). Tout tourne sur le fil de l'interface, sauf
//! le réseau, la lecture de fichiers et le diagnostic de la consigne (fils dédiés, résultat renvoyé par
//! `upgrade_in_event_loop`).
//!
//! Sécurité :
//! - toute donnée qui vient de l'interface (identifiants, textes saisis) est revalidée ici avant usage ;
//! - le compte est validé (`validate_account`) avant chaque écriture disque ; un compte refusé n'écrase rien ;
//! - les messages montrés à l'utilisateur sont en français et ne contiennent ni chemin complet ni détail système.

use std::cell::RefCell;
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use hsr_core::account::{AccountState, export_file_name, iso_now, load_demo, patch_character, serialize_account, set_custom_build, set_relic};
use hsr_core::data::{GameData, game};
use hsr_core::engine::crossbox::diagnose_drop;
use hsr_core::engine::scorer::{DEFAULT_VERDICT_THRESHOLDS, score_relic, target_from_build};
use hsr_core::engine::team::PlanResult;
use hsr_core::import::{MAX_MIHOMO_BYTES, Parsed, inventory::merge_inventory, mihomo, parse_any, parse_json};
use hsr_core::prefs::{Motion as MotionPref, Theme as ThemePref, UiPrefs, push_recent};
use hsr_core::search::{matches, normalize};
use hsr_core::stats::{CharStatKey, RelicSlot};
use hsr_core::storage::{Store, compact_stamp};
use hsr_core::types::{CharacterSource, TraceKey};
use slint::{ComponentHandle, Model, ModelRc, SharedString};

use crate::view::criteria::CriteriaDraft;
use crate::view::relic::{Draft, Roll, form, score_view};
use crate::view::tester::Stored;
use crate::view::{self, Derived, strings_vec, sync_model};
use crate::{
    AppWindow, Choice, ConsigneVM, CriteriaVM, FicheVM, FormVM, Helpers, HomeVM, Motion, Nav, PaletteItem, Route, SettingsVM, Shell, TeamsVM, TesterVM, Theme,
};

/// Tons des messages (voir `Toast` dans shell.slint).
const TONE_INFO: i32 = 0;
const TONE_OK: i32 = 1;
const TONE_ERR: i32 = 2;

/// Rubriques de la barre de ligne, dans l'ordre des stations (manette LB / RB).
const STATIONS: [Route; 5] = [Route::Home, Route::Tester, Route::Teams, Route::Consigne, Route::Settings];

/// Dossiers de l'appli : données (compte, préférences) et cache (images).
#[derive(Debug, Clone)]
pub struct Paths {
    pub data: PathBuf,
    pub cache: PathBuf,
}

/// `HSR_TC_DATA_DIR` (chemin absolu) remplace les dossiers du système ; utile pour une installation portable
/// et pour les tests. Sinon : dossiers standards de l'utilisateur (XDG sous Linux, AppData sous Windows).
pub fn resolve_paths() -> Result<Paths, String> {
    if let Some(v) = std::env::var_os("HSR_TC_DATA_DIR") {
        let p = PathBuf::from(v);
        if !p.is_absolute() {
            return Err("La variable HSR_TC_DATA_DIR doit contenir un chemin absolu.".to_owned());
        }
        return Ok(Paths { cache: p.join("cache"), data: p });
    }
    let dirs = directories::ProjectDirs::from("", "", "hsr-theorycraft").ok_or_else(|| "Dossier personnel introuvable.".to_owned())?;
    Ok(Paths { data: dirs.data_dir().to_path_buf(), cache: dirs.cache_dir().to_path_buf() })
}

struct Ctx {
    g: &'static GameData,
    store: Option<Store>,
    paths: Paths,
    account: AccountState,
    prefs: UiPrefs,
    derived: Derived,
    /// Compte d'avant la dernière action annulable.
    undo: Option<AccountState>,
    history: Vec<(Route, String)>,
    /// Perso choisi sur l'accueil (sinon : le premier à corriger).
    picked: Option<String>,
    fiche_draft: Option<Draft>,
    criteria: Option<CriteriaDraft>,
    tester: Draft,
    tester_target: String,
    /// Pièce de la consigne en cours de test (pour le rappel « pièce de la consigne »).
    tester_uid: Option<String>,
    pending: Option<Parsed>,
    plans: Option<Vec<PlanResult>>,
    combo: usize,
    stored: Option<Vec<Stored>>,
    stored_gen: u64,
    filter: i32,
    toast_seq: i32,
    toast_timer: slint::Timer,
    pad_enabled: Arc<AtomicBool>,
    importing: bool,
}

type Shared = Rc<RefCell<Ctx>>;

thread_local! {
    /// Contexte du fil de l'interface, pour les résultats renvoyés par les fils de travail.
    static CTX: RefCell<Option<std::rc::Weak<RefCell<Ctx>>>> = const { RefCell::new(None) };
}

/// Renvoie un résultat calculé sur un fil de travail vers le fil de l'interface.
fn send_back<T: Send + 'static>(w: slint::Weak<AppWindow>, value: T, done: impl FnOnce(&AppWindow, &Shared, T) + Send + 'static) {
    // Échec seulement si la boucle d'événements est déjà fermée (fenêtre fermée) : rien à afficher.
    let _ = slint::invoke_from_event_loop(move || {
        let ctx = CTX.with(|c| c.borrow().as_ref().and_then(std::rc::Weak::upgrade));
        if let (Some(app), Some(ctx)) = (w.upgrade(), ctx) {
            done(&app, &ctx, value);
        }
    });
}

/// Lance un travail sur un fil dédié ; `false` si le système refuse le fil.
fn spawn(name: &str, job: impl FnOnce() + Send + 'static) -> bool {
    std::thread::Builder::new().name(name.to_owned()).spawn(job).is_ok()
}

impl Ctx {
    /// À appeler après toute modification du compte : recalcule ce qui en dépend.
    fn account_changed(&mut self) {
        self.derived = Derived::compute(self.g, &self.account);
        self.plans = None;
        self.stored = None;
        self.stored_gen = self.stored_gen.wrapping_add(1);
    }

    fn save_account(&self) -> Result<(), String> {
        match &self.store {
            Some(s) => s.save_account(&self.account, self.g).map_err(|e| e.to_string()),
            None => Ok(()),
        }
    }

    fn save_prefs(&self) -> Result<(), String> {
        match &self.store {
            Some(s) => s.save_prefs(&self.prefs).map_err(|e| e.to_string()),
            None => Ok(()),
        }
    }
}

// ------------------------------------------------------------------------------------------------ démarrage

/// Crée la fenêtre et branche tout. `paths` vaut `None` quand le dossier de données est inaccessible :
/// l'appli marche alors en mémoire seulement (un message le dit).
pub fn build(paths: Paths) -> Result<AppWindow, String> {
    let g = game().map_err(|e| format!("Données du jeu illisibles ({}).", e.file))?;
    let app = AppWindow::new().map_err(|e| format!("Impossible d'ouvrir la fenêtre ({e})."))?;
    let now = iso_now();
    let (store, notice) = match Store::open(&paths.data) {
        Ok(s) => (Some(s), None),
        Err(e) => (None, Some(format!("{e} Tes modifications ne seront pas gardées après fermeture."))),
    };
    let (account, load_notice) = match &store {
        Some(s) => {
            let out = s.load_account(g, &compact_stamp(&now));
            (out.account, out.notice)
        }
        None => (AccountState::empty(&g.account.uid), None),
    };
    let prefs = store.as_ref().map(|s| s.load_prefs(g)).unwrap_or_default();
    let tester_target = prefs.drop_target.clone();
    let derived = Derived::compute(g, &account);
    let pad_enabled = Arc::new(AtomicBool::new(prefs.gamepad));
    let ctx: Shared = Rc::new(RefCell::new(Ctx {
        g,
        store,
        paths: paths.clone(),
        account,
        prefs,
        derived,
        undo: None,
        history: Vec::new(),
        picked: None,
        fiche_draft: None,
        criteria: None,
        tester: Draft::empty(g, RelicSlot::Head, ""),
        tester_target,
        tester_uid: None,
        pending: None,
        plans: None,
        combo: 0,
        stored: None,
        stored_gen: 0,
        filter: 0,
        toast_seq: 0,
        toast_timer: slint::Timer::default(),
        pad_enabled: Arc::clone(&pad_enabled),
        importing: false,
    }));
    CTX.with(|c| *c.borrow_mut() = Some(Rc::downgrade(&ctx)));

    crate::images::install(&app, paths.cache.clone(), ctx.borrow().prefs.net_images);
    apply_appearance(&app, &ctx.borrow().prefs);
    wire_helpers(&app);
    wire_nav(&app, &ctx);
    wire_shell(&app, &ctx);
    wire_home(&app, &ctx);
    wire_fiche(&app, &ctx);
    wire_form(&app, &ctx);
    wire_tester(&app, &ctx);
    wire_teams(&app, &ctx);
    wire_consigne(&app, &ctx);
    wire_settings(&app, &ctx);
    wire_criteria(&app, &ctx);
    wire_drop(&app, &ctx);

    {
        let c = ctx.borrow();
        view::settings::fill_static(&app.global::<SettingsVM>(), g, &paths.data.display().to_string());
        app.global::<SettingsVM>().set_uid(if c.account.uid.is_empty() { g.account.uid.as_str() } else { c.account.uid.as_str() }.into());
    }
    refresh_shell(&app, &ctx);
    refresh_route(&app, &ctx);
    crate::gamepad::start(app.as_weak(), pad_enabled);
    if let Some(n) = notice.or(load_notice) {
        toast(&app, &ctx, n, TONE_ERR, false);
    }
    Ok(app)
}

fn apply_appearance(app: &AppWindow, p: &UiPrefs) {
    app.global::<Theme>().set_choice(theme_code(p.theme));
    let reduced = match p.motion {
        MotionPref::Reduced => true,
        MotionPref::Full => false,
        MotionPref::System => crate::platform::system_reduced_motion(),
    };
    app.global::<Motion>().set_reduced(reduced);
}

fn theme_code(t: ThemePref) -> i32 {
    match t {
        ThemePref::System => 0,
        ThemePref::Light => 1,
        ThemePref::Dark => 2,
    }
}

fn motion_code(m: MotionPref) -> i32 {
    match m {
        MotionPref::System => 0,
        MotionPref::Reduced => 1,
        MotionPref::Full => 2,
    }
}

// ------------------------------------------------------------------------------------------------ outils

/// Branche un rappel sans argument : la fenêtre (si elle existe encore) et le contexte sont passés.
macro_rules! cb {
    ($app:expr, $ctx:expr, |$a:ident, $c:ident $(, $arg:ident : $t:ty)*| $body:block) => {{
        let w = $app.as_weak();
        let ctx = Rc::clone($ctx);
        move |$($arg: $t),*| {
            if let Some($a) = w.upgrade() {
                let $c = &ctx;
                $body
            }
        }
    }};
}

fn toast(app: &AppWindow, ctx: &Shared, text: String, tone: i32, undo: bool) {
    let shell = app.global::<Shell>();
    let id = {
        let mut c = ctx.borrow_mut();
        c.toast_seq = c.toast_seq.wrapping_add(1);
        if !undo {
            c.undo = None;
        }
        c.toast_seq
    };
    shell.set_toast_text(text.into());
    shell.set_toast_tone(tone);
    shell.set_toast_undo(undo);
    shell.set_toast_id(id);
    shell.set_toast_visible(true);
    // Durée de lecture : plus longue quand « Annuler » est proposé.
    let delay = Duration::from_millis(if undo { 8000 } else { 5000 });
    let w = app.as_weak();
    let c = ctx.borrow();
    c.toast_timer.start(slint::TimerMode::SingleShot, delay, move || {
        if let Some(app) = w.upgrade() {
            let s = app.global::<Shell>();
            if s.get_toast_id() == id {
                s.set_toast_visible(false);
            }
        }
    });
}

/// Modifie le compte, recalcule, enregistre, rafraîchit, puis affiche le message (avec « Annuler » si demandé).
fn change(app: &AppWindow, ctx: &Shared, message: Option<String>, undoable: bool, f: impl FnOnce(&mut AccountState, &str)) {
    let saved = {
        let mut c = ctx.borrow_mut();
        let before = c.account.clone();
        let now = iso_now();
        f(&mut c.account, &now);
        if c.account == before {
            return;
        }
        c.account_changed();
        let saved = c.save_account();
        if saved.is_err() {
            // Refusé avant écriture : on revient à l'état d'avant pour ne pas afficher un compte non enregistré.
            c.account = before;
            c.account_changed();
        } else if undoable {
            c.undo = Some(before);
        }
        saved
    };
    refresh_shell(app, ctx);
    refresh_route(app, ctx);
    match saved {
        Err(e) => toast(app, ctx, e, TONE_ERR, false),
        Ok(()) => {
            if let Some(m) = message {
                toast(app, ctx, m, if undoable { TONE_OK } else { TONE_INFO }, undoable);
            }
        }
    }
}

fn save_prefs(app: &AppWindow, ctx: &Shared) {
    let res = ctx.borrow().save_prefs();
    if let Err(e) = res {
        toast(app, ctx, e, TONE_ERR, false);
    }
}

fn plural(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n > 1 { many } else { one })
}

// ------------------------------------------------------------------------------------------------ rafraîchissement

fn refresh_shell(app: &AppWindow, ctx: &Shared) {
    let c = ctx.borrow();
    let shell = app.global::<Shell>();
    let name = c.g.account.nickname.clone();
    shell.set_initial(name.chars().next().map(|ch| ch.to_uppercase().collect::<String>()).unwrap_or_default().into());
    shell.set_account_name(name.into());
    shell.set_uid(c.account.uid.as_str().into());
    shell.set_has_inventory(c.account.inventory.as_ref().is_some_and(|i| !i.relics.is_empty()));
}

fn refresh_route(app: &AppWindow, ctx: &Shared) {
    match app.global::<Nav>().get_route() {
        Route::Home => refresh_home(app, ctx),
        Route::Fiche => refresh_fiche(app, ctx),
        Route::Tester => refresh_tester(app, ctx),
        Route::Teams => refresh_teams(app, ctx),
        Route::Consigne => refresh_consigne(app, ctx),
        Route::Settings => refresh_settings(app, ctx),
    }
}

fn refresh_home(app: &AppWindow, ctx: &Shared) {
    let c = ctx.borrow();
    let m = view::home::build(c.g, &c.account, &c.derived, &c.prefs, c.picked.as_deref());
    let vm = app.global::<HomeVM>();
    vm.set_filled(m.filled as i32);
    vm.set_box_count(m.box_count as i32);
    vm.set_has_spot(m.spot.is_some());
    if let Some(s) = m.spot {
        vm.set_spot(s);
    }
    vm.set_pinned(m.pinned);
    sync_model(&vm.get_board(), m.board, |m| vm.set_board(m));
    sync_model(&vm.get_recent(), m.recent, |m| vm.set_recent(m));
    sync_model(&vm.get_shelves(), m.shelves, |m| vm.set_shelves(m));
    vm.set_all_good(m.all_good);
}

fn refresh_fiche(app: &AppWindow, ctx: &Shared) {
    let id = app.global::<Nav>().get_profile().to_string();
    let c = ctx.borrow();
    let (Some(build), Some(report)) = (c.derived.build(&id), c.derived.reports.get(&id)) else {
        return;
    };
    view::fiche::fill(&app.global::<FicheVM>(), c.g, &c.account, build, report);
    drop(c);
    refresh_form(app, ctx);
    let c = ctx.borrow();
    if let Some(d) = &c.criteria {
        view::criteria::fill(&app.global::<CriteriaVM>(), c.g, d, c.account.custom_builds.contains_key(&id));
    }
}

/// Le formulaire de saisie sert au tiroir de la fiche quand il est ouvert, sinon au testeur.
fn fiche_form_active(app: &AppWindow, c: &Ctx) -> bool {
    app.global::<Nav>().get_route() == Route::Fiche && c.fiche_draft.is_some()
}

fn refresh_form(app: &AppWindow, ctx: &Shared) {
    let c = ctx.borrow();
    let on_fiche = fiche_form_active(app, &c);
    let Some(d) = (if on_fiche { c.fiche_draft.as_ref() } else { Some(&c.tester) }) else { return };
    let m = form(c.g, d, on_fiche, &c.prefs.recent_sets);
    let vm = app.global::<FormVM>();
    vm.set_lock_slot(on_fiche);
    vm.set_slot(d.slot.key().into());
    vm.set_cavern(d.is_cavern());
    vm.set_set_id(d.set_id.as_str().into());
    vm.set_set_icon(if d.set_id.is_empty() { String::new() } else { format!("set:{}", d.set_id) }.into());
    vm.set_level(d.level.to_string().into());
    sync_model(&vm.get_slots(), m.slots, |m| vm.set_slots(m));
    sync_model(&vm.get_sets(), m.sets, |m| vm.set_sets(m));
    vm.set_set_index(m.set_index);
    sync_model(&vm.get_mains(), m.mains, |m| vm.set_mains(m));
    vm.set_main_index(m.main_index);
    sync_model(&vm.get_recent_sets(), m.recent_sets, |m| vm.set_recent_sets(m));
    sync_model(&vm.get_subs(), m.subs, |m| vm.set_subs(m));
    // Pas d'erreur affichée tant que rien n'est saisi (formulaire neuf).
    let touched = !d.set_id.is_empty() || d.subs.iter().any(|(s, v)| s.is_some() || !v.is_empty());
    sync_model(&vm.get_errors(), strings_vec(if touched { m.errors.clone() } else { Vec::new() }), |m| vm.set_errors(m));
    let complete = m.relic.as_ref().is_some_and(|r| !r.subs.is_empty());
    vm.set_complete(complete);
    // Score pour le perso de la fiche (le testeur a son propre verdict, voir refresh_tester).
    let score = if on_fiche {
        let id = app.global::<Nav>().get_profile().to_string();
        m.relic.as_ref().filter(|_| complete).and_then(|r| {
            let b = c.derived.build(&id)?;
            let active = c.account.characters.get(&id).and_then(|s| s.active_set_option.as_deref());
            let t = target_from_build(b, &r.set_id, active);
            Some(score_relic(r, &t, &c.g.roll_table, &c.account.settings.verdict_thresholds))
        })
    } else {
        None
    };
    vm.set_has_score(score.is_some());
    if let Some(s) = score {
        vm.set_score(score_view(&s));
    }
    if !on_fiche {
        let relic = m.relic.filter(|_| complete);
        let tvm = app.global::<TesterVM>();
        let target_build = (!c.tester_target.is_empty()).then(|| c.derived.build(&c.tester_target)).flatten();
        let opts = view::tester::options(&c.account);
        let diag = relic.as_ref().map(|r| diagnose_drop(r, target_build, &c.derived.builds, &c.g.roll_table, &opts));
        view::tester::fill_verdict(&tvm, c.g, &c.account, relic.as_ref(), &c.tester_target, diag.as_ref());
    }
}

fn refresh_tester(app: &AppWindow, ctx: &Shared) {
    {
        let c = ctx.borrow();
        let vm = app.global::<TesterVM>();
        let targets = view::tester::targets(c.g, &c.derived.builds);
        let idx = targets.iter().position(|t| t.value.as_str() == c.tester_target).unwrap_or(0);
        sync_model(&vm.get_targets(), targets, |m| vm.set_targets(m));
        vm.set_target_index(idx as i32);
        vm.set_target(c.tester_target.as_str().into());
        sync_model(
            &vm.get_recent(),
            c.prefs
                .recent_profiles
                .iter()
                .filter(|id| c.g.is_box_profile(id))
                .map(|id| Choice { value: id.as_str().into(), label: c.g.profile_display_name(id).into(), icon: format!("icon:{id}").into() })
                .collect(),
            |m| vm.set_recent(m),
        );
        vm.set_from_inventory(if c.tester_uid.is_some() { "Pièce de la consigne (scan importé)." } else { "" }.into());
    }
    refresh_form(app, ctx);
}

fn refresh_teams(app: &AppWindow, ctx: &Shared) {
    let mut c = ctx.borrow_mut();
    if c.plans.is_none() {
        c.plans = Some(view::teams::combos(c.g, &c.account, &c.derived));
    }
    let c = &*c;
    let plans = c.plans.as_deref().unwrap_or_default();
    view::teams::fill(&app.global::<TeamsVM>(), c.g, &c.account, &c.derived, plans, c.combo);
}

fn refresh_consigne(app: &AppWindow, ctx: &Shared) {
    let vm = app.global::<ConsigneVM>();
    let c = ctx.borrow();
    // Mise à jour sur place : le bouton de filtre qui vient d'être choisi garde le focus.
    sync_model(&vm.get_filters(), view::tester::filters(), |m| vm.set_filters(m));
    vm.set_filter(c.filter);
    let Some(inv) = c.account.inventory.as_ref().filter(|i| !i.relics.is_empty()) else {
        vm.set_has_inventory(false);
        vm.set_busy(false);
        sync_model(&vm.get_items(), Vec::new(), |m| vm.set_items(m));
        vm.set_summary("".into());
        vm.set_source_line("".into());
        vm.set_empty_text(
            "Aucun scan importé. Dans Réglages, importe un scan de reliques (Reliquary Archiver, HSR-Scanner) ou une sauvegarde de l'optimiseur Fribbels : chaque pièce sera classée « à garder » ou « à recycler ».".into(),
        );
        return;
    };
    vm.set_has_inventory(true);
    vm.set_source_line(format!("Scan {} du {} : {}.", inv.source, view::fr_date(&inv.imported_at), plural(inv.relics.len(), "pièce", "pièces")).into());
    match &c.stored {
        Some(stored) => {
            vm.set_busy(false);
            vm.set_summary(view::tester::summary(stored).into());
            let rows = view::tester::stored_rows(c.g, &inv.relics, stored, c.filter);
            vm.set_empty_text(
                match c.filter {
                    0 => "Aucune pièce à recycler : chacune sert à au moins un perso de ta box.",
                    1 => "Aucune pièce à garder pour l'instant.",
                    _ => "Aucune pièce.",
                }
                .into(),
            );
            sync_model(&vm.get_items(), rows, |m| vm.set_items(m));
        }
        None => {
            // Diagnostic de chaque pièce sur un fil à part (quelques secondes pour des milliers de pièces).
            vm.set_busy(true);
            sync_model(&vm.get_items(), Vec::new(), |m| vm.set_items(m));
            vm.set_summary(format!("Analyse de {} en cours…", plural(inv.relics.len(), "pièce", "pièces")).into());
            let g = c.g;
            let relics = inv.relics.clone();
            let builds = c.derived.builds.clone();
            let opts = view::tester::options(&c.account);
            let gen_id = c.stored_gen;
            let w = app.as_weak();
            drop(c);
            let started = spawn("consigne", move || {
                let res = view::tester::diagnose_inventory(g, &relics, &builds, &opts);
                send_back(w, res, move |app, ctx, res| {
                    // Résultat périmé (le compte a changé pendant le calcul) : un nouveau calcul suivra.
                    let fresh = {
                        let mut c = ctx.borrow_mut();
                        let fresh = c.stored_gen == gen_id;
                        if fresh {
                            c.stored = Some(res);
                        }
                        fresh
                    };
                    if fresh && app.global::<Nav>().get_route() == Route::Consigne {
                        refresh_consigne(app, ctx);
                    }
                });
            });
            if !started {
                vm.set_busy(false);
                vm.set_summary("Analyse impossible (fil de calcul refusé par le système).".into());
            }
        }
    }
}

fn refresh_settings(app: &AppWindow, ctx: &Shared) {
    let c = ctx.borrow();
    let vm = app.global::<SettingsVM>();
    vm.set_busy(c.importing);
    vm.set_last_sync(
        c.account
            .last_sync
            .as_ref()
            .map(|s| format!("Dernier import le {} ({}).", view::fr_date(&s.at), plural(s.profile_ids.len(), "perso", "persos")))
            .unwrap_or_default()
            .into(),
    );
    vm.set_backup_summary(
        format!(
            "{} avec des données, {} avec des critères modifiés.",
            plural(c.account.characters.len(), "personnage", "personnages"),
            c.account.custom_builds.len()
        )
        .into(),
    );
    vm.set_theme(theme_code(c.prefs.theme));
    vm.set_motion(motion_code(c.prefs.motion));
    vm.set_gamepad(c.prefs.gamepad);
    vm.set_net_images(c.prefs.net_images);
    let (t, s, gr) = view::settings::thresholds_text(&c.account.settings.verdict_thresholds);
    vm.set_thr_transition(t.into());
    vm.set_thr_solid(s.into());
    vm.set_thr_god(gr.into());
    vm.set_include_unknown(c.account.settings.cross_box_include_unknown_sets);
    let names = view::settings::unknown_set_names(c.g, &c.derived.builds);
    vm.set_include_unknown_hint(view::settings::include_unknown_hint(&names).into());
}

// ------------------------------------------------------------------------------------------------ navigation

fn go(app: &AppWindow, ctx: &Shared, route: Route, profile: &str, push: bool) {
    let nav = app.global::<Nav>();
    let (cur_route, cur_profile) = (nav.get_route(), nav.get_profile().to_string());
    if cur_route == route && cur_profile == profile {
        return;
    }
    {
        let mut c = ctx.borrow_mut();
        if push {
            c.history.push((cur_route, cur_profile));
            if c.history.len() > 40 {
                c.history.remove(0);
            }
        }
        c.fiche_draft = None;
        c.criteria = None;
        if route == Route::Fiche {
            push_recent(&mut c.prefs.recent_profiles, profile);
        }
    }
    let fiche = app.global::<FicheVM>();
    fiche.set_drawer_relic(false);
    fiche.set_drawer_criteria(false);
    app.global::<Shell>().set_palette_open(false);
    nav.set_profile(profile.into());
    nav.set_route(route);
    nav.set_visit(nav.get_visit().wrapping_add(1));
    if route == Route::Fiche {
        save_prefs(app, ctx);
    }
    refresh_route(app, ctx);
}

fn open_char(app: &AppWindow, ctx: &Shared, id: &str) {
    let ok = ctx.borrow().g.is_box_profile(id);
    if ok {
        go(app, ctx, Route::Fiche, id, true);
    }
}

fn wire_nav(app: &AppWindow, ctx: &Shared) {
    let nav = app.global::<Nav>();
    nav.on_go(cb!(app, ctx, |a, c, r: Route| {
        go(&a, c, r, "", true);
    }));
    nav.on_open_char(cb!(app, ctx, |a, c, id: SharedString| {
        open_char(&a, c, &id);
    }));
    nav.on_test_for(cb!(app, ctx, |a, c, id: SharedString| {
        let ok = ctx_ok(c, |c| c.g.is_box_profile(&id));
        if ok {
            {
                let mut cm = c.borrow_mut();
                cm.tester_target = id.to_string();
                cm.prefs.drop_target = id.to_string();
            }
            save_prefs(&a, c);
            go(&a, c, Route::Tester, "", true);
        }
    }));
    nav.on_back(cb!(app, ctx, |a, c| {
        let prev = c.borrow_mut().history.pop();
        match prev {
            Some((r, p)) => go(&a, c, r, &p, false),
            None => go(&a, c, Route::Home, "", false),
        }
    }));
    nav.on_open_url(cb!(app, ctx, |a, c, url: SharedString| {
        if let Err(e) = crate::platform::open_link(&url) {
            toast(&a, c, e, TONE_ERR, false);
        }
    }));
    nav.on_step_station(cb!(app, ctx, |a, c, next: bool| {
        let here = match a.global::<Nav>().get_route() {
            Route::Fiche => Route::Home,
            r => r,
        };
        let i = STATIONS.iter().position(|r| *r == here).unwrap_or(0);
        let j = if next { (i + 1) % STATIONS.len() } else { (i + STATIONS.len() - 1) % STATIONS.len() };
        go(&a, c, STATIONS[j], "", true);
    }));
}

fn ctx_ok(ctx: &Shared, f: impl FnOnce(&Ctx) -> bool) -> bool {
    f(&ctx.borrow())
}

// ------------------------------------------------------------------------------------------------ coquille

fn wire_helpers(app: &AppWindow) {
    app.global::<Helpers>().on_first_match(|list: ModelRc<Choice>, prefix: SharedString, from: i32| {
        let p = normalize(&prefix);
        if p.is_empty() {
            return -1;
        }
        let n = list.row_count();
        let start = usize::try_from(from + 1).unwrap_or(0);
        (0..n).map(|k| (start + k) % n.max(1)).find(|i| list.row_data(*i).is_some_and(|c| normalize(&c.label).starts_with(&p))).map_or(-1, |i| i as i32)
    });
}

fn route_items() -> Vec<(Route, &'static str, &'static str)> {
    vec![
        (Route::Home, "home", "Accueil"),
        (Route::Tester, "tester", "Tester une relique"),
        (Route::Teams, "teams", "Équipes"),
        (Route::Consigne, "consigne", "Consigne"),
        (Route::Settings, "settings", "Réglages"),
    ]
}

const ACTIONS: [(&str, &str, &str); 4] = [
    ("import-file", "Importer un fichier", "Sauvegarde, vitrine, scan de reliques ou sauvegarde Fribbels"),
    ("import-showcase", "Importer ma vitrine", "Les 8 persos exposés sur ton profil en jeu"),
    ("export", "Enregistrer une sauvegarde", "Fichier JSON de tout ton compte"),
    ("demo", "Charger la démo", "Ajoute deux persos d'exemple sans toucher aux tiens"),
];

fn palette_results(c: &Ctx, query: &str) -> Vec<PaletteItem> {
    let q = query.trim();
    let mut out = Vec::new();
    let ids: Vec<String> = if q.is_empty() { c.prefs.recent_profiles.clone() } else { view::fiche::nav_order(c.g) };
    for id in ids.iter().filter(|id| c.g.is_box_profile(id)) {
        let name = c.g.profile_display_name(id);
        if q.is_empty() || matches(&normalize(&name), q) {
            let hint = c.derived.reports.get(id).map(|r| view::status_label(r.status)).unwrap_or("Pas encore importé");
            out.push(PaletteItem { kind: "char".into(), id: id.as_str().into(), label: name.into(), hint: hint.into(), icon: format!("icon:{id}").into() });
        }
    }
    for (_, key, label) in route_items() {
        if q.is_empty() || matches(&normalize(label), q) {
            out.push(PaletteItem { kind: "route".into(), id: key.into(), label: label.into(), hint: "Rubrique".into(), icon: "".into() });
        }
    }
    for (key, label, hint) in ACTIONS {
        if !q.is_empty() && (matches(&normalize(label), q) || matches(&normalize(hint), q)) {
            out.push(PaletteItem { kind: "action".into(), id: key.into(), label: label.into(), hint: hint.into(), icon: "".into() });
        }
    }
    out.truncate(14);
    out
}

fn wire_shell(app: &AppWindow, ctx: &Shared) {
    let shell = app.global::<Shell>();
    shell.on_undo(cb!(app, ctx, |a, c| {
        let restored = {
            let mut cm = c.borrow_mut();
            match cm.undo.take() {
                Some(prev) => {
                    cm.account = prev;
                    cm.account_changed();
                    Some(cm.save_account())
                }
                None => None,
            }
        };
        match restored {
            Some(Ok(())) => {
                refresh_shell(&a, c);
                refresh_route(&a, c);
                toast(&a, c, "Action annulée.".to_owned(), TONE_INFO, false);
            }
            Some(Err(e)) => toast(&a, c, e, TONE_ERR, false),
            None => a.global::<Shell>().set_toast_visible(false),
        }
    }));
    shell.on_dismiss_toast(cb!(app, ctx, |a, c| {
        let _ = c;
        a.global::<Shell>().set_toast_visible(false);
    }));
    shell.on_palette_search(cb!(app, ctx, |a, c, q: SharedString| {
        let items = palette_results(&c.borrow(), &q);
        let s = a.global::<Shell>();
        sync_model(&s.get_palette_results(), items, |m| s.set_palette_results(m));
        s.set_palette_hi(0);
    }));
    shell.on_palette_run(cb!(app, ctx, |a, c, item: PaletteItem| {
        a.global::<Shell>().set_palette_open(false);
        match item.kind.as_str() {
            "char" => open_char(&a, c, &item.id),
            "route" => {
                if let Some((r, _, _)) = route_items().into_iter().find(|(_, k, _)| *k == item.id.as_str()) {
                    go(&a, c, r, "", true);
                }
            }
            "action" => match item.id.as_str() {
                "import-file" => pick_file(&a, c),
                "import-showcase" => {
                    a.global::<SettingsVM>().set_section(0);
                    go(&a, c, Route::Settings, "", true);
                }
                "export" => export_backup(&a, c),
                "demo" => load_demo_action(&a, c),
                _ => {}
            },
            _ => {}
        }
    }));
    shell.on_move_focus(cb!(app, ctx, |a, c, forward: bool| {
        let _ = c;
        // Différé : la touche en cours de traitement doit d'abord finir.
        let w = a.as_weak();
        slint::Timer::single_shot(Duration::ZERO, move || {
            if let Some(app) = w.upgrade() {
                crate::gamepad::press(&app, if forward { slint::platform::Key::Tab } else { slint::platform::Key::Backtab });
            }
        });
    }));
}

// ------------------------------------------------------------------------------------------------ accueil

fn load_demo_action(app: &AppWindow, ctx: &Shared) {
    let names: Vec<String> = {
        let c = ctx.borrow();
        c.g.demo.iter().filter(|d| !c.account.characters.contains_key(&d.profile_id)).map(|d| c.g.profile_display_name(&d.profile_id)).collect()
    };
    if names.is_empty() {
        toast(app, ctx, "La démo est déjà là : tes persos n'ont pas été modifiés.".to_owned(), TONE_INFO, false);
        return;
    }
    let g = ctx.borrow().g;
    change(app, ctx, Some(format!("Démo ajoutée ({}), sans toucher à tes persos.", names.join(" et "))), true, |a, now| {
        load_demo(a, g, now);
    });
}

fn wire_home(app: &AppWindow, ctx: &Shared) {
    let vm = app.global::<HomeVM>();
    vm.on_pick(cb!(app, ctx, |a, c, id: SharedString| {
        let ok = ctx_ok(c, |c| c.g.is_box_profile(&id));
        if ok {
            c.borrow_mut().picked = Some(id.to_string());
            refresh_home(&a, c);
        }
    }));
    vm.on_load_demo(cb!(app, ctx, |a, c| {
        load_demo_action(&a, c);
    }));
}

// ------------------------------------------------------------------------------------------------ fiche

fn fiche_id(app: &AppWindow, ctx: &Shared) -> Option<String> {
    let id = app.global::<Nav>().get_profile().to_string();
    (app.global::<Nav>().get_route() == Route::Fiche && ctx.borrow().g.is_box_profile(&id)).then_some(id)
}

fn close_drawers(app: &AppWindow, ctx: &Shared) {
    {
        let mut c = ctx.borrow_mut();
        c.fiche_draft = None;
        c.criteria = None;
    }
    let f = app.global::<FicheVM>();
    f.set_drawer_relic(false);
    f.set_drawer_criteria(false);
}

fn wire_fiche(app: &AppWindow, ctx: &Shared) {
    let vm = app.global::<FicheVM>();
    vm.on_set_option(cb!(app, ctx, |a, c, opt: SharedString| {
        let Some(id) = fiche_id(&a, c) else { return };
        let valid = ctx_ok(c, |cx| cx.derived.build(&id).is_some_and(|b| b.set_options.iter().any(|o| o.id == opt.as_str())));
        if valid {
            change(&a, c, None, false, |acc, now| patch_character(acc, &id, now, |ch| ch.active_set_option = Some(opt.to_string())));
        }
    }));
    vm.on_edit_stat(cb!(app, ctx, |a, c, key: SharedString, raw: SharedString| {
        let (Some(id), Some(k)) = (fiche_id(&a, c), CharStatKey::from_key(&key)) else { return };
        let value = if raw.trim().is_empty() { None } else { view::fiche::parse_stat(&raw) };
        if !raw.trim().is_empty() && value.is_none() {
            toast(&a, c, format!("Valeur refusée pour {} : un nombre positif est attendu.", k.label_fr()), TONE_ERR, false);
            refresh_fiche(&a, c);
            return;
        }
        // Le champ est validé à chaque sortie (Tab) : sans changement, on ne touche à rien (sinon la date de
        // lecture de la vitrine et la source du perso seraient effacées pour un simple passage au clavier).
        let current = c.borrow().account.characters.get(&id).and_then(|ch| ch.stats.get(&k).copied());
        if current == value {
            return;
        }
        change(&a, c, None, false, |acc, now| {
            patch_character(acc, &id, now, |ch| {
                match value {
                    Some(v) => ch.stats.insert(k, v),
                    None => ch.stats.remove(&k),
                };
                // Saisie à la main : ce ne sont plus les stats lues sur la vitrine.
                ch.stats_at = None;
                if ch.source == CharacterSource::Demo {
                    ch.source = CharacterSource::Manual;
                }
            })
        });
    }));
    vm.on_edit_trace(cb!(app, ctx, |a, c, key: SharedString, raw: SharedString| {
        let (Some(id), Some(k)) = (fiche_id(&a, c), TraceKey::ALL.iter().copied().find(|t| t.key() == key.as_str())) else { return };
        let value = if raw.trim().is_empty() { None } else { view::fiche::parse_trace(&raw) };
        if !raw.trim().is_empty() && value.is_none() {
            toast(&a, c, "Niveau de trace refusé : un nombre entre 0 et 15 est attendu.".to_owned(), TONE_ERR, false);
            refresh_fiche(&a, c);
            return;
        }
        let current = c.borrow().account.characters.get(&id).and_then(|ch| ch.traces.get(&k).copied());
        if current == value {
            return;
        }
        change(&a, c, None, false, |acc, now| {
            patch_character(acc, &id, now, |ch| {
                match value {
                    Some(v) => ch.traces.insert(k, v),
                    None => ch.traces.remove(&k),
                };
            })
        });
    }));
    vm.on_open_slot(cb!(app, ctx, |a, c, slot: SharedString| {
        let (Some(id), Some(slot)) = (fiche_id(&a, c), RelicSlot::from_key(&slot)) else { return };
        let (title, has) = {
            let mut cm = c.borrow_mut();
            let existing = cm.account.characters.get(&id).and_then(|ch| ch.relics.get(&slot)).cloned();
            let draft = match &existing {
                Some(r) => Draft::from_relic(r),
                None => {
                    // Set proposé : le premier set conseillé pour ce type de pièce, sinon rien.
                    let sets = cm.derived.build(&id).and_then(|b| if slot.is_cavern() { b.cavern_sets.clone() } else { b.planar_sets.clone() });
                    Draft::empty(cm.g, slot, sets.as_ref().and_then(|s| s.first()).map_or("", String::as_str))
                }
            };
            cm.fiche_draft = Some(draft);
            cm.criteria = None;
            (format!("{} : {}", slot.label_fr(), if existing.is_some() { "modifier la pièce" } else { "saisir la pièce" }), existing.is_some())
        };
        let f = a.global::<FicheVM>();
        f.set_drawer_title(title.into());
        f.set_drawer_has_relic(has);
        f.set_drawer_criteria(false);
        f.set_drawer_relic(true);
        refresh_form(&a, c);
    }));
    vm.on_save_relic(cb!(app, ctx, |a, c| {
        let Some(id) = fiche_id(&a, c) else { return };
        let (relic, errors) = {
            let cm = c.borrow();
            match &cm.fiche_draft {
                Some(d) => d.to_relic(cm.g),
                None => return,
            }
        };
        let Some(relic) = relic.filter(|r| !r.subs.is_empty() && errors.is_empty()) else {
            let msg = errors.first().cloned().unwrap_or_else(|| "Pièce incomplète : choisis un set et au moins une sous-stat.".to_owned());
            toast(&a, c, msg, TONE_ERR, false);
            return;
        };
        {
            let mut cm = c.borrow_mut();
            push_recent(&mut cm.prefs.recent_sets, &relic.set_id);
        }
        save_prefs(&a, c);
        close_drawers(&a, c);
        let slot = relic.slot;
        change(&a, c, Some(format!("{} enregistrée.", slot.label_fr())), true, |acc, now| set_relic(acc, &id, slot, Some(relic), now));
    }));
    vm.on_remove_relic(cb!(app, ctx, |a, c| {
        let Some(id) = fiche_id(&a, c) else { return };
        let Some(slot) = c.borrow().fiche_draft.as_ref().map(|d| d.slot) else { return };
        close_drawers(&a, c);
        change(&a, c, Some(format!("{} retirée.", slot.label_fr())), true, |acc, now| set_relic(acc, &id, slot, None, now));
    }));
    vm.on_close_drawer(cb!(app, ctx, |a, c| {
        close_drawers(&a, c);
    }));
    vm.on_open_criteria(cb!(app, ctx, |a, c| {
        let Some(id) = fiche_id(&a, c) else { return };
        {
            let mut cm = c.borrow_mut();
            let Some(b) = cm.derived.build(&id) else { return };
            let d = CriteriaDraft::from_build(b, cm.account.custom_builds.get(&id));
            cm.criteria = Some(d);
            cm.fiche_draft = None;
        }
        let f = a.global::<FicheVM>();
        f.set_drawer_relic(false);
        f.set_drawer_title("Modifier les critères".into());
        f.set_drawer_criteria(true);
        refresh_criteria(&a, c);
    }));
}

// ------------------------------------------------------------------------------------------------ saisie (fiche et testeur)

fn edit_draft(app: &AppWindow, ctx: &Shared, f: impl FnOnce(&mut Draft, &'static GameData)) {
    {
        let mut c = ctx.borrow_mut();
        let g = c.g;
        let on_fiche = fiche_form_active(app, &c);
        let d = if on_fiche { c.fiche_draft.as_mut() } else { Some(&mut c.tester) };
        if let Some(d) = d {
            f(d, g);
        }
        if !on_fiche {
            c.tester_uid = None;
        }
    }
    refresh_form(app, ctx);
}

fn wire_form(app: &AppWindow, ctx: &Shared) {
    let vm = app.global::<FormVM>();
    vm.on_set_slot(cb!(app, ctx, |a, c, s: SharedString| {
        if let Some(slot) = RelicSlot::from_key(&s) {
            edit_draft(&a, c, |d, g| d.set_slot(g, slot));
        }
    }));
    vm.on_set_set(cb!(app, ctx, |a, c, s: SharedString| {
        edit_draft(&a, c, |d, g| {
            d.set_set(g, &s);
        });
    }));
    vm.on_set_main(cb!(app, ctx, |a, c, s: SharedString| {
        edit_draft(&a, c, |d, g| d.set_main(g, &s));
    }));
    vm.on_set_level(cb!(app, ctx, |a, c, s: SharedString| {
        edit_draft(&a, c, |d, _| d.set_level(&s));
    }));
    vm.on_set_sub_stat(cb!(app, ctx, |a, c, i: i32, s: SharedString| {
        if let Ok(i) = usize::try_from(i) {
            edit_draft(&a, c, |d, _| d.set_sub_stat(i, &s));
        }
    }));
    vm.on_set_sub_value(cb!(app, ctx, |a, c, i: i32, s: SharedString| {
        if let Ok(i) = usize::try_from(i) {
            edit_draft(&a, c, |d, _| d.set_sub_value(i, &s));
        }
    }));
    vm.on_add_roll(cb!(app, ctx, |a, c, i: i32, q: SharedString| {
        let roll = match q.as_str() {
            "low" => Roll::Low,
            "mid" => Roll::Mid,
            "high" => Roll::High,
            _ => return,
        };
        if let Ok(i) = usize::try_from(i) {
            edit_draft(&a, c, |d, g| d.add_roll(g, i, roll));
        }
    }));
    vm.on_clear_sub(cb!(app, ctx, |a, c, i: i32| {
        if let Ok(i) = usize::try_from(i) {
            edit_draft(&a, c, |d, _| d.clear_sub(i));
        }
    }));
}

// ------------------------------------------------------------------------------------------------ testeur

fn wire_tester(app: &AppWindow, ctx: &Shared) {
    let vm = app.global::<TesterVM>();
    vm.on_pick_target(cb!(app, ctx, |a, c, id: SharedString| {
        let ok = id.is_empty() || ctx_ok(c, |cx| cx.g.is_box_profile(&id));
        if !ok {
            return;
        }
        {
            let mut cm = c.borrow_mut();
            cm.tester_target = id.to_string();
            cm.prefs.drop_target = id.to_string();
        }
        save_prefs(&a, c);
        refresh_tester(&a, c);
    }));
    vm.on_next_piece(cb!(app, ctx, |a, c| {
        {
            let mut cm = c.borrow_mut();
            let g = cm.g;
            let (slot, set, main, level) = (cm.tester.slot, cm.tester.set_id.clone(), cm.tester.main, cm.tester.level);
            let mut d = Draft::empty(g, slot, &set);
            d.main = main;
            d.level = level;
            cm.tester = d;
            cm.tester_uid = None;
        }
        refresh_tester(&a, c);
    }));
    vm.on_clear_all(cb!(app, ctx, |a, c| {
        {
            let mut cm = c.borrow_mut();
            cm.tester = Draft::empty(cm.g, RelicSlot::Head, "");
            cm.tester_uid = None;
        }
        refresh_tester(&a, c);
    }));
}

// ------------------------------------------------------------------------------------------------ équipes et consigne

fn wire_teams(app: &AppWindow, ctx: &Shared) {
    app.global::<TeamsVM>().on_select(cb!(app, ctx, |a, c, i: i32| {
        if let Ok(i) = usize::try_from(i) {
            c.borrow_mut().combo = i;
            refresh_teams(&a, c);
        }
    }));
}

fn wire_consigne(app: &AppWindow, ctx: &Shared) {
    let vm = app.global::<ConsigneVM>();
    vm.on_set_filter(cb!(app, ctx, |a, c, i: i32| {
        if (0..view::tester::FILTERS.len() as i32).contains(&i) {
            c.borrow_mut().filter = i;
            refresh_consigne(&a, c);
        }
    }));
    vm.on_test_relic(cb!(app, ctx, |a, c, uid: SharedString| {
        let found = {
            let mut cm = c.borrow_mut();
            let r = cm.account.inventory.as_ref().and_then(|inv| inv.relics.iter().find(|r| r.uid == uid.as_str())).map(|r| r.relic.clone());
            if let Some(r) = &r {
                cm.tester = Draft::from_relic(r);
                cm.tester_uid = Some(uid.to_string());
            }
            r.is_some()
        };
        if found {
            go(&a, c, Route::Tester, "", true);
            // `go` a pu ne rien rafraîchir si l'on était déjà sur le testeur.
            refresh_tester(&a, c);
        }
    }));
}

// ------------------------------------------------------------------------------------------------ réglages et imports

fn set_status(app: &AppWindow, text: &str, tone: i32) {
    let vm = app.global::<SettingsVM>();
    vm.set_status_text(text.into());
    vm.set_status_tone(tone);
}

fn set_importing(app: &AppWindow, ctx: &Shared, on: bool, text: &str) {
    ctx.borrow_mut().importing = on;
    app.global::<SettingsVM>().set_busy(on);
    app.global::<Shell>().set_busy_text(text.into());
}

/// Lit et analyse un fichier hors du fil de l'interface, puis montre l'aperçu (rien n'est importé avant
/// la confirmation).
/// Une boîte de dialogue qui répond « aucun fichier » plus vite que ça n'a pas été montrée : personne ne
/// ferme une fenêtre en moins de 0,4 s. C'est le cas sans portail XDG (bureau minimal) : `rfd` ne le
/// signale pas autrement, et l'action échouerait en silence.
const DIALOG_MIN: Duration = Duration::from_millis(400);
const NO_PICKER: &str = "Aucune fenêtre de choix de fichier n'a pu s'ouvrir sur ce système. Dépose plutôt le fichier sur la fenêtre de l'appli.";
const NO_SAVER: &str = "Aucune fenêtre d'enregistrement n'a pu s'ouvrir sur ce système : la sauvegarde n'a pas été écrite.";

fn load_file(app: &AppWindow, ctx: &Shared, path: Option<PathBuf>, pick: bool) {
    if ctx.borrow().importing {
        return;
    }
    set_importing(app, ctx, true, if pick { "Choix du fichier…" } else { "Lecture du fichier…" });
    let g = ctx.borrow().g;
    let w = app.as_weak();
    let started = spawn("import", move || {
        let asked = Instant::now();
        let path = path.or_else(crate::platform::pick_json_file);
        let no_dialog = pick && path.is_none() && asked.elapsed() < DIALOG_MIN;
        let out = path.map(|p| {
            let label = crate::platform::file_label(&p);
            let parsed = crate::platform::read_import_file(&p).and_then(|text| parse_any(&text, g, &iso_now()).map_err(|e| e.to_string()));
            (parsed, label)
        });
        send_back(w, out, move |app, ctx, out| {
            set_importing(app, ctx, false, "");
            match out {
                None if no_dialog => {
                    show_settings_import(app, ctx);
                    set_status(app, NO_PICKER, TONE_ERR);
                }
                // Boîte de dialogue fermée sans choisir de fichier.
                None => {}
                Some((Err(e), label)) => {
                    show_settings_import(app, ctx);
                    set_status(app, &format!("{label} : {e}"), TONE_ERR);
                }
                Some((Ok(parsed), label)) => {
                    let p = {
                        let c = ctx.borrow();
                        view::settings::preview(c.g, &c.account, &label, &parsed)
                    };
                    ctx.borrow_mut().pending = Some(parsed);
                    show_settings_import(app, ctx);
                    set_status(app, "", TONE_INFO);
                    view::settings::show_preview(&app.global::<SettingsVM>(), Some(&p));
                }
            }
        });
    });
    if !started {
        set_importing(app, ctx, false, "");
        set_status(app, "Lecture impossible (fil refusé par le système).", TONE_ERR);
    }
}

fn show_settings_import(app: &AppWindow, ctx: &Shared) {
    app.global::<SettingsVM>().set_section(0);
    if app.global::<Nav>().get_route() != Route::Settings {
        go(app, ctx, Route::Settings, "", true);
    }
}

fn pick_file(app: &AppWindow, ctx: &Shared) {
    load_file(app, ctx, None, true);
}

fn export_backup(app: &AppWindow, ctx: &Shared) {
    let (json, name, count) = {
        let c = ctx.borrow();
        let now = iso_now();
        match serialize_account(&c.account, &now) {
            Ok(j) => (j, export_file_name(&c.account, &now), c.account.characters.len()),
            Err(_) => {
                drop(c);
                toast(app, ctx, "Sauvegarde impossible : le compte n'a pas pu être converti.".to_owned(), TONE_ERR, false);
                return;
            }
        }
    };
    let w = app.as_weak();
    let started = spawn("export", move || {
        let asked = Instant::now();
        let target = crate::platform::pick_save_path(&name);
        let no_dialog = target.is_none() && asked.elapsed() < DIALOG_MIN;
        let out = target.map(|p| Store::write_export(&p, json.as_bytes()).map(|()| crate::platform::file_label(&p)).map_err(|e| e.to_string()));
        send_back(w, out, move |app, ctx, out| match out {
            None if no_dialog => toast(app, ctx, NO_SAVER.to_owned(), TONE_ERR, false),
            None => {}
            Some(Ok(label)) => toast(app, ctx, format!("Sauvegarde enregistrée : {label} ({}).", plural(count, "perso", "persos")), TONE_OK, false),
            Some(Err(e)) => toast(app, ctx, e, TONE_ERR, false),
        });
    });
    if !started {
        toast(app, ctx, "Sauvegarde impossible (fil refusé par le système).".to_owned(), TONE_ERR, false);
    }
}

fn import_showcase(app: &AppWindow, ctx: &Shared, uid: &str) {
    let uid = uid.trim().to_owned();
    let Some(url) = mihomo::showcase_url(&uid) else {
        set_status(app, "UID invalide (9 ou 10 chiffres).", TONE_ERR);
        return;
    };
    if ctx.borrow().importing {
        return;
    }
    set_importing(app, ctx, true, "Import de la vitrine…");
    set_status(app, "Import en cours…", TONE_INFO);
    let g = ctx.borrow().g;
    let w = app.as_weak();
    let started = spawn("vitrine", move || {
        let max = u64::try_from(MAX_MIHOMO_BYTES).unwrap_or(u64::MAX);
        let res = crate::net::fetch(&url, max)
            .map_err(|e| e.0)
            .and_then(|bytes| String::from_utf8(bytes).map_err(|_| "Réponse illisible du service de vitrine.".to_owned()))
            .and_then(|text| parse_json(&text).map_err(|e| e.to_string()))
            .and_then(|v| mihomo::parse(&v, g, &iso_now()).map_err(|e| e.to_string()));
        send_back(w, res, |app, ctx, res| {
            set_importing(app, ctx, false, "");
            match res {
                Err(e) => set_status(app, &e, TONE_ERR),
                Ok(r) => {
                    let n = r.characters.len();
                    let who = r.player.as_ref().map(|p| format!(" depuis la vitrine de {}", p.nickname)).unwrap_or_default();
                    set_status(
                        app,
                        &format!("{} mis à jour{who}. Les autres personnages n'ont pas été modifiés.", plural(n, "personnage", "personnages")),
                        TONE_OK,
                    );
                    change(app, ctx, Some(format!("Vitrine importée : {} mis à jour.", plural(n, "perso", "persos"))), true, |acc, now| {
                        mihomo::merge_showcase(acc, &r, now)
                    });
                }
            }
        });
    });
    if !started {
        set_importing(app, ctx, false, "");
        set_status(app, "Import impossible (fil refusé par le système).", TONE_ERR);
    }
}

fn confirm_import(app: &AppWindow, ctx: &Shared) {
    let Some(parsed) = ctx.borrow_mut().pending.take() else { return };
    view::settings::show_preview(&app.global::<SettingsVM>(), None);
    match parsed {
        Parsed::Backup(a) => {
            let a = *a;
            change(app, ctx, Some("Compte remplacé par le fichier importé.".to_owned()), true, move |acc, _| *acc = a);
            set_status(app, "Compte importé.", TONE_OK);
        }
        Parsed::Showcase(r) => {
            let n = r.characters.len();
            change(app, ctx, Some(format!("Vitrine importée : {} mis à jour.", plural(n, "perso", "persos"))), true, |acc, now| {
                mihomo::merge_showcase(acc, &r, now)
            });
            set_status(app, "Vitrine importée.", TONE_OK);
        }
        Parsed::Inventory(imp) => {
            let n = imp.relics.len();
            change(app, ctx, Some(format!("Scan importé : {} dans la consigne.", plural(n, "pièce", "pièces"))), true, |acc, now| {
                merge_inventory(acc, &imp, now)
            });
            set_status(app, "Scan importé. Ouvre la Consigne pour voir quoi garder et quoi recycler.", TONE_OK);
        }
    }
}

fn wire_settings(app: &AppWindow, ctx: &Shared) {
    let vm = app.global::<SettingsVM>();
    vm.on_import_showcase(cb!(app, ctx, |a, c, uid: SharedString| {
        import_showcase(&a, c, &uid);
    }));
    vm.on_open_mihomo(cb!(app, ctx, |a, _c, uid: SharedString| {
        // Même contrôle que l'import : seule l'adresse construite à partir d'un UID valide est ouverte.
        match mihomo::showcase_url(uid.trim()) {
            Some(url) => {
                if let Err(e) = crate::platform::open_link(&url) {
                    set_status(&a, &e, TONE_ERR);
                }
            }
            None => set_status(&a, "UID invalide (9 ou 10 chiffres).", TONE_ERR),
        }
    }));
    vm.on_pick_file(cb!(app, ctx, |a, c| {
        pick_file(&a, c);
    }));
    vm.on_confirm_import(cb!(app, ctx, |a, c| {
        confirm_import(&a, c);
    }));
    vm.on_cancel_import(cb!(app, ctx, |a, c| {
        c.borrow_mut().pending = None;
        view::settings::show_preview(&a.global::<SettingsVM>(), None);
        set_status(&a, "Import annulé : rien n'a été modifié.", TONE_INFO);
    }));
    vm.on_export_backup(cb!(app, ctx, |a, c| {
        export_backup(&a, c);
    }));
    vm.on_clear_all(cb!(app, ctx, |a, c| {
        a.global::<SettingsVM>().set_confirm_clear(false);
        let uid = c.borrow().account.uid.clone();
        change(&a, c, Some("Données effacées.".to_owned()), true, move |acc, _| *acc = AccountState::empty(&uid));
    }));
    vm.on_set_theme(cb!(app, ctx, |a, c, i: i32| {
        let t = match i {
            1 => ThemePref::Light,
            2 => ThemePref::Dark,
            _ => ThemePref::System,
        };
        c.borrow_mut().prefs.theme = t;
        apply_appearance(&a, &c.borrow().prefs);
        a.global::<SettingsVM>().set_theme(theme_code(t));
        save_prefs(&a, c);
    }));
    vm.on_set_motion(cb!(app, ctx, |a, c, i: i32| {
        let m = match i {
            1 => MotionPref::Reduced,
            2 => MotionPref::Full,
            _ => MotionPref::System,
        };
        c.borrow_mut().prefs.motion = m;
        apply_appearance(&a, &c.borrow().prefs);
        a.global::<SettingsVM>().set_motion(motion_code(m));
        save_prefs(&a, c);
    }));
    vm.on_set_gamepad(cb!(app, ctx, |a, c, on: bool| {
        {
            let mut cm = c.borrow_mut();
            cm.prefs.gamepad = on;
            cm.pad_enabled.store(on, Ordering::Relaxed);
        }
        a.global::<SettingsVM>().set_gamepad(on);
        save_prefs(&a, c);
    }));
    vm.on_set_net_images(cb!(app, ctx, |a, c, on: bool| {
        c.borrow_mut().prefs.net_images = on;
        crate::images::set_net_allowed(on);
        a.global::<SettingsVM>().set_net_images(on);
        save_prefs(&a, c);
    }));
    vm.on_save_thresholds(cb!(app, ctx, |a, c, t: SharedString, s: SharedString, gr: SharedString| {
        match view::settings::parse_thresholds(&t, &s, &gr) {
            Ok(th) => {
                a.global::<SettingsVM>().set_thr_error("".into());
                change(&a, c, Some("Seuils enregistrés.".to_owned()), true, move |acc, _| acc.settings.verdict_thresholds = th);
            }
            Err(e) => a.global::<SettingsVM>().set_thr_error(e.into()),
        }
    }));
    vm.on_reset_thresholds(cb!(app, ctx, |a, c| {
        a.global::<SettingsVM>().set_thr_error("".into());
        change(&a, c, Some("Seuils remis à leurs valeurs par défaut.".to_owned()), true, |acc, _| {
            acc.settings.verdict_thresholds = DEFAULT_VERDICT_THRESHOLDS
        });
    }));
    vm.on_set_include_unknown(cb!(app, ctx, |a, c, on: bool| {
        change(&a, c, None, false, move |acc, _| acc.settings.cross_box_include_unknown_sets = on);
    }));
    vm.on_open_data_dir(cb!(app, ctx, |a, c| {
        let dir = c.borrow().paths.data.clone();
        if let Err(e) = crate::platform::open_folder(&dir) {
            toast(&a, c, e, TONE_ERR, false);
        }
    }));
    vm.on_clear_image_cache(cb!(app, ctx, |a, c| {
        let dir = c.borrow().paths.cache.clone();
        match crate::images::clear_cache(&dir) {
            Ok(()) => toast(&a, c, "Cache des images vidé : elles seront téléchargées de nouveau.".to_owned(), TONE_OK, false),
            Err(_) => toast(&a, c, "Le cache des images n'a pas pu être vidé entièrement.".to_owned(), TONE_ERR, false),
        }
    }));
}

// ------------------------------------------------------------------------------------------------ critères

fn refresh_criteria(app: &AppWindow, ctx: &Shared) {
    let c = ctx.borrow();
    let Some(d) = &c.criteria else { return };
    view::criteria::fill(&app.global::<CriteriaVM>(), c.g, d, c.account.custom_builds.contains_key(&d.profile_id));
}

fn edit_criteria(app: &AppWindow, ctx: &Shared, f: impl FnOnce(&mut CriteriaDraft, &'static GameData)) {
    {
        let mut c = ctx.borrow_mut();
        let g = c.g;
        if let Some(d) = c.criteria.as_mut() {
            d.error.clear();
            f(d, g);
        }
    }
    refresh_criteria(app, ctx);
}

fn wire_criteria(app: &AppWindow, ctx: &Shared) {
    let vm = app.global::<CriteriaVM>();
    vm.on_set_weight(cb!(app, ctx, |a, c, k: SharedString, step: i32| {
        edit_criteria(&a, c, |d, _| d.set_weight(&k, step));
    }));
    vm.on_toggle_main(cb!(app, ctx, |a, c, slot: SharedString, k: SharedString| {
        edit_criteria(&a, c, |d, g| d.toggle_main(g, &slot, &k));
    }));
    vm.on_toggle_set(cb!(app, ctx, |a, c, id: SharedString| {
        edit_criteria(&a, c, |d, g| d.toggle_set(g, &id));
    }));
    vm.on_set_threshold(cb!(app, ctx, |a, c, i: i32, v: SharedString| {
        if let Ok(i) = usize::try_from(i) {
            edit_criteria(&a, c, |d, _| d.set_threshold(i, &v));
        }
    }));
    vm.on_remove_threshold(cb!(app, ctx, |a, c, i: i32| {
        if let Ok(i) = usize::try_from(i) {
            edit_criteria(&a, c, |d, _| d.remove_threshold(i));
        }
    }));
    vm.on_add_threshold(cb!(app, ctx, |a, c, k: SharedString| {
        edit_criteria(&a, c, |d, _| d.add_threshold(&k));
    }));
    vm.on_save(cb!(app, ctx, |a, c| {
        let res = {
            let cm = c.borrow();
            cm.criteria.as_ref().map(|d| (d.profile_id.clone(), d.to_override(&iso_now())))
        };
        match res {
            None => {}
            Some((_, Err(e))) => {
                if let Some(d) = c.borrow_mut().criteria.as_mut() {
                    d.error = e;
                }
                refresh_criteria(&a, c);
            }
            Some((id, Ok(o))) => {
                close_drawers(&a, c);
                change(&a, c, Some("Critères enregistrés pour ce personnage.".to_owned()), true, move |acc, _| set_custom_build(acc, &id, Some(o)));
            }
        }
    }));
    vm.on_reset(cb!(app, ctx, |a, c| {
        let Some(id) = c.borrow().criteria.as_ref().map(|d| d.profile_id.clone()) else { return };
        close_drawers(&a, c);
        change(&a, c, Some("Retour au build conseillé.".to_owned()), true, move |acc, _| set_custom_build(acc, &id, None));
    }));
}

// ------------------------------------------------------------------------------------------------ glisser-déposer

/// Un fichier déposé sur la fenêtre est lu comme « Importer un fichier » (aperçu, puis confirmation).
fn wire_drop(app: &AppWindow, ctx: &Shared) {
    use slint::winit_030::winit::event::WindowEvent as WE;
    use slint::winit_030::{EventResult, WinitWindowAccessor};
    let w = app.as_weak();
    let c = Rc::downgrade(ctx);
    app.window().on_winit_window_event(move |_, ev| {
        let (Some(app), Some(ctx)) = (w.upgrade(), c.upgrade()) else { return EventResult::Propagate };
        match ev {
            WE::HoveredFile(_) => app.global::<Shell>().set_drop_hover(true),
            WE::HoveredFileCancelled => app.global::<Shell>().set_drop_hover(false),
            WE::DroppedFile(path) => {
                app.global::<Shell>().set_drop_hover(false);
                load_file(&app, &ctx, Some(path.clone()), false);
            }
            _ => return EventResult::Propagate,
        }
        EventResult::PreventDefault
    });
}

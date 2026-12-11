//! Manette : traduite en touches clavier, pour que tout ce qui se fait au clavier se fasse à la manette.
//!
//!  - croix et stick gauche : flèches (le focus avance ou recule ; les listes ouvertes les utilisent) ;
//!  - A : Entrée (activer) ; B : Échap (fermer, revenir) ; Y : recherche ;
//!  - LB / RB : rubrique précédente / suivante ; LT / RT : perso précédent / suivant sur la fiche.
//!
//! La lecture se fait dans un fil à part (gilrs) ; chaque action est envoyée au fil de l'interface.
//! Désactivable dans les Réglages : les évènements sont alors ignorés.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use gilrs::{Axis, Button, EventType, Gilrs};
use slint::ComponentHandle;
use slint::platform::{Key, WindowEvent};

use crate::AppWindow;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PadAction {
    Up,
    Down,
    Left,
    Right,
    Activate,
    Back,
    Search,
    PrevStation,
    NextStation,
    PrevPage,
    NextPage,
}

/// Bouton → action (manettes au placement Xbox ; gilrs nomme les boutons par position).
pub fn map_button(b: Button) -> Option<PadAction> {
    Some(match b {
        Button::DPadUp => PadAction::Up,
        Button::DPadDown => PadAction::Down,
        Button::DPadLeft => PadAction::Left,
        Button::DPadRight => PadAction::Right,
        Button::South | Button::Start => PadAction::Activate,
        Button::East => PadAction::Back,
        Button::North | Button::Select => PadAction::Search,
        Button::LeftTrigger => PadAction::PrevStation,
        Button::RightTrigger => PadAction::NextStation,
        Button::LeftTrigger2 => PadAction::PrevPage,
        Button::RightTrigger2 => PadAction::NextPage,
        _ => return None,
    })
}

/// Stick : une direction franche (seuil 0,6) déclenche une action, puis se répète tant qu'elle est tenue.
struct Stick {
    x: f32,
    y: f32,
    held: Option<PadAction>,
    next_at: Instant,
}

const STICK_ON: f32 = 0.6;
const FIRST_REPEAT: Duration = Duration::from_millis(380);
const REPEAT: Duration = Duration::from_millis(150);

impl Stick {
    fn direction(&self) -> Option<PadAction> {
        if self.x.abs() < STICK_ON && self.y.abs() < STICK_ON {
            return None;
        }
        Some(if self.x.abs() > self.y.abs() {
            if self.x > 0.0 { PadAction::Right } else { PadAction::Left }
        } else if self.y > 0.0 {
            // gilrs : Y positif vers le haut.
            PadAction::Up
        } else {
            PadAction::Down
        })
    }

    /// Action à émettre maintenant (nouvelle direction, ou répétition échue).
    fn tick(&mut self, now: Instant) -> Option<PadAction> {
        let dir = self.direction();
        if dir != self.held {
            self.held = dir;
            self.next_at = now + FIRST_REPEAT;
            return dir;
        }
        if dir.is_some() && now >= self.next_at {
            self.next_at = now + REPEAT;
            return dir;
        }
        None
    }
}

/// Démarre la lecture des manettes. `enabled` suit le réglage ; `status` reçoit un texte d'état lisible.
pub fn start(app: slint::Weak<AppWindow>, enabled: Arc<AtomicBool>) {
    let spawned = std::thread::Builder::new().name("manette".into()).spawn(move || {
        let mut gilrs = match Gilrs::new() {
            Ok(g) => g,
            Err(_) => {
                report(&app, "Manettes indisponibles sur ce système.".to_owned());
                return;
            }
        };
        report(&app, describe_pads(&gilrs));
        let mut stick = Stick { x: 0.0, y: 0.0, held: None, next_at: Instant::now() };
        loop {
            let ev = gilrs.next_event_blocking(Some(Duration::from_millis(40)));
            let on = enabled.load(Ordering::Relaxed);
            if let Some(ev) = ev {
                match ev.event {
                    EventType::ButtonPressed(b, _) | EventType::ButtonRepeated(b, _) if on => {
                        if let Some(a) = map_button(b) {
                            send(&app, a);
                        }
                    }
                    EventType::AxisChanged(Axis::LeftStickX, v, _) => stick.x = v,
                    EventType::AxisChanged(Axis::LeftStickY, v, _) => stick.y = v,
                    EventType::Connected | EventType::Disconnected => report(&app, describe_pads(&gilrs)),
                    _ => {}
                }
            }
            if let Some(a) = stick.tick(Instant::now())
                && on
            {
                send(&app, a);
            }
        }
    });
    if spawned.is_err() {
        // Pas de fil : la manette ne marchera pas, l'appli reste utilisable au clavier et à la souris.
    }
}

fn describe_pads(g: &Gilrs) -> String {
    let names: Vec<String> = g.gamepads().filter(|(_, p)| p.is_connected()).map(|(_, p)| p.name().to_owned()).collect();
    match names.as_slice() {
        [] => "Aucune manette branchée.".to_owned(),
        [one] => format!("Manette branchée : {one}."),
        many => format!("{} manettes branchées.", many.len()),
    }
}

fn report(app: &slint::Weak<AppWindow>, text: String) {
    let _ = app.upgrade_in_event_loop(move |app| app.global::<crate::SettingsVM>().set_gamepad_status(text.into()));
}

fn send(app: &slint::Weak<AppWindow>, action: PadAction) {
    let _ = app.upgrade_in_event_loop(move |app| apply(&app, action));
}

/// Applique une action sur le fil de l'interface (aussi utilisée par les tests).
pub fn apply(app: &AppWindow, action: PadAction) {
    app.global::<crate::Ui>().set_keyboard(true);
    let key = match action {
        PadAction::Up => Key::UpArrow,
        PadAction::Down => Key::DownArrow,
        PadAction::Left => Key::LeftArrow,
        PadAction::Right => Key::RightArrow,
        PadAction::Activate => Key::Return,
        PadAction::Back => Key::Escape,
        PadAction::PrevPage => Key::PageUp,
        PadAction::NextPage => Key::PageDown,
        PadAction::Search => {
            let shell = app.global::<crate::Shell>();
            shell.set_palette_open(!shell.get_palette_open());
            return;
        }
        PadAction::PrevStation | PadAction::NextStation => {
            app.global::<crate::Nav>().invoke_step_station(action == PadAction::NextStation);
            return;
        }
    };
    press(app, key);
}

/// Envoie une touche (appui puis relâchement) à la fenêtre.
pub fn press(app: &AppWindow, key: Key) {
    let text: slint::SharedString = key.into();
    app.window().dispatch_event(WindowEvent::KeyPressed { text: text.clone() });
    app.window().dispatch_event(WindowEvent::KeyReleased { text });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn buttons() {
        assert_eq!(map_button(Button::South), Some(PadAction::Activate));
        assert_eq!(map_button(Button::East), Some(PadAction::Back));
        assert_eq!(map_button(Button::RightTrigger), Some(PadAction::NextStation));
        assert_eq!(map_button(Button::Mode), None);
    }

    #[test]
    fn stick_repeats_after_delay() {
        let t0 = Instant::now();
        let mut s = Stick { x: 0.0, y: 0.0, held: None, next_at: t0 };
        assert_eq!(s.tick(t0), None);
        s.y = -0.9;
        assert_eq!(s.tick(t0), Some(PadAction::Down));
        assert_eq!(s.tick(t0 + Duration::from_millis(100)), None);
        assert_eq!(s.tick(t0 + FIRST_REPEAT), Some(PadAction::Down));
        s.y = 0.1;
        assert_eq!(s.tick(t0 + FIRST_REPEAT + REPEAT), None);
    }
}

/**
 * Lecture de la manette (Gamepad API, disposition « standard » : Xbox, PlayStation, Switch Pro via le
 * navigateur). Le navigateur n'émet pas d'événements par bouton : on interroge l'état à intervalle fixe (16 ms) et
 * on en déduit des actions, avec répétition quand une direction reste enfoncée (comme une télécommande).
 *
 * `readActions` est pure (état précédent + état courant + horloge -> actions) pour être testée sans manette.
 * Aucune donnée de la manette n'est conservée ni envoyée : seuls les boutons sont lus, en local.
 */
import type { Direction } from './spatialNav';

export type TvAction = Direction | 'select' | 'back' | 'menuPrev' | 'menuNext' | 'itemPrev' | 'itemNext' | 'search' | 'menu';

/** Indices des boutons de la disposition standard (W3C Gamepad, « standard gamepad »). */
const BUTTON_ACTIONS: readonly (readonly [number, TvAction])[] = [
  [0, 'select'], // A / Croix
  [1, 'back'], // B / Rond
  [3, 'search'], // Y / Triangle
  [4, 'menuPrev'], // LB / L1
  [5, 'menuNext'], // RB / R1
  [6, 'itemPrev'], // LT / L2
  [7, 'itemNext'], // RT / R2
  [9, 'menu'], // Start / Options
];
const DPAD: readonly (readonly [number, Direction])[] = [
  [12, 'up'],
  [13, 'down'],
  [14, 'left'],
  [15, 'right'],
];

export const STICK_DEADZONE = 0.5;
export const REPEAT_DELAY_MS = 380;
export const REPEAT_INTERVAL_MS = 120;

/** Ce qu'on retient d'une manette entre deux images. */
export interface PadMemory {
  buttons: readonly boolean[];
  /** Direction tenue (croix ou stick gauche), depuis quand, et prochaine répétition. */
  held: Direction | null;
  nextRepeatAt: number;
}
export const EMPTY_MEMORY: PadMemory = { buttons: [], held: null, nextRepeatAt: 0 };

/** Instantané minimal d'une manette (sous-ensemble de l'objet Gamepad du navigateur). */
export interface PadSnapshot {
  buttons: readonly { pressed: boolean; value?: number }[];
  axes: readonly number[];
}

const isPressed = (b: { pressed: boolean; value?: number } | undefined) => Boolean(b && (b.pressed || (b.value ?? 0) > 0.5));

function heldDirection(pad: PadSnapshot): Direction | null {
  for (const [i, dir] of DPAD) if (isPressed(pad.buttons[i])) return dir;
  const x = pad.axes[0] ?? 0;
  const y = pad.axes[1] ?? 0;
  if (Math.max(Math.abs(x), Math.abs(y)) < STICK_DEADZONE) return null;
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}

/** Actions déclenchées entre deux lectures, et la mémoire à garder pour la suivante. */
export function readActions(prev: PadMemory, pad: PadSnapshot, now: number): { actions: TvAction[]; memory: PadMemory } {
  const actions: TvAction[] = [];
  const buttons = pad.buttons.map(isPressed);
  // Boutons : une action au moment de l'appui (front montant), jamais en continu.
  for (const [i, action] of BUTTON_ACTIONS) if (buttons[i] && !prev.buttons[i]) actions.push(action);

  const dir = heldDirection(pad);
  let held = prev.held;
  let nextRepeatAt = prev.nextRepeatAt;
  if (dir === null) {
    held = null;
  } else if (dir !== prev.held) {
    actions.push(dir);
    held = dir;
    nextRepeatAt = now + REPEAT_DELAY_MS;
  } else if (now >= nextRepeatAt) {
    actions.push(dir);
    nextRepeatAt = now + REPEAT_INTERVAL_MS;
  }
  return { actions, memory: { buttons, held, nextRepeatAt } };
}

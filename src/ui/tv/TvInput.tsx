/**
 * Entrées « TV » de l'app : clavier (flèches, Entrée, Échap, Page préc./suiv.) et manette, ramenés aux
 * mêmes actions, pour qu'on puisse tout piloter sans souris, comme une interface de télé.
 *
 *  - Flèches / croix : focus spatial (voir spatialNav.ts). Dans un champ de saisie, les flèches gardent
 *    leur rôle normal au clavier ; à la manette, elles servent toujours à se déplacer.
 *  - Entrée / A : valider. Échap / B : retour (fermer le tiroir ouvert, revenir d'un cran, sinon menu).
 *  - LB / RB : rubrique précédente / suivante. LT / RT ou Page préc. / Page suiv. : élément précédent /
 *    suivant de la page (le perso sur une fiche, la section dans les réglages).
 *  - Y : recherche. Start : focus sur le rail de navigation (rubrique courante).
 *
 * Les pages déclarent leurs actions contextuelles avec `useTvBinding` (retour, élément précédent / suivant).
 * La modalité d'entrée courante est posée sur <html data-input> : le contour de focus s'affiche au clavier
 * et à la manette, pas après un clic.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isTypingTarget, useReducedMotion } from '../hooks';
import { EMPTY_MEMORY, readActions, type PadMemory, type TvAction } from './gamepad';
import { ARROW_TO_DIR, moveFocus, type Direction } from './spatialNav';

export type BindableAction = 'back' | 'itemPrev' | 'itemNext';
export interface TvBinding {
  label: string;
  run: () => void;
}

interface TvContextValue {
  gamepad: boolean;
  bindings: Partial<Record<BindableAction, TvBinding>>;
  register: (action: BindableAction, binding: TvBinding) => () => void;
}
const TvContext = createContext<TvContextValue | null>(null);

export function useTv(): TvContextValue {
  const ctx = useContext(TvContext);
  if (!ctx) throw new Error('useTv doit être utilisé dans <TvInputProvider>.');
  return ctx;
}

/** Déclare une action contextuelle tant que le composant est affiché (la dernière déclarée l'emporte). */
export function useTvBinding(action: BindableAction, binding: TvBinding | null): void {
  const { register } = useTv();
  const label = binding?.label;
  const run = binding?.run;
  const runRef = useRef(run);
  // Mise à jour après rendu (pas pendant) : l'action enregistrée appelle toujours la dernière fonction.
  useLayoutEffect(() => {
    runRef.current = run;
  });
  useEffect(() => {
    if (label === undefined) return;
    return register(action, { label, run: () => runRef.current?.() });
  }, [action, label, register]);
}

type Modality = 'pointer' | 'keyboard' | 'gamepad';
const setModality = (m: Modality) => {
  if (document.documentElement.dataset.input !== m) document.documentElement.dataset.input = m;
};

/** Événements clavier fabriqués pour la manette : la couche clavier globale les ignore. */
const synthetic = new WeakSet<Event>();
function dispatchKey(target: Element, key: string): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  synthetic.add(ev);
  target.dispatchEvent(ev);
  return ev;
}

/** Les flèches du clavier gardent leur rôle natif dans ces champs (curseur, valeur, liste). */
function keepsNativeArrows(t: EventTarget | null, key: string): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t instanceof HTMLInputElement) {
    if (['radio', 'range', 'number'].includes(t.type)) return true;
    if (['checkbox', 'button', 'submit', 'reset', 'file', 'color'].includes(t.type)) return false;
    // Champ texte d'une ligne : gauche / droite déplacent le curseur, haut / bas quittent le champ.
    return key === 'ArrowLeft' || key === 'ArrowRight';
  }
  return isTypingTarget(t);
}

/** Valide l'élément focalisé comme le ferait Entrée / Espace. */
function activate(el: HTMLElement): void {
  if (el instanceof HTMLSelectElement) {
    try {
      el.showPicker();
    } catch {
      // Navigateur sans showPicker sur <select> : le focus suffit, les flèches changent la valeur.
    }
    return;
  }
  if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset', 'file'].includes(el.type))) return;
  el.click();
}

export function TvInputProvider({
  children,
  onSearch,
  onMenuStep,
  onMenu,
  onBackFallback,
}: {
  children: ReactNode;
  onSearch: () => void;
  onMenuStep: (delta: -1 | 1) => void;
  onMenu: () => void;
  onBackFallback: () => void;
}) {
  const [gamepad, setGamepad] = useState(false);
  const [bindings, setBindings] = useState<Partial<Record<BindableAction, TvBinding>>>({});
  const stacks = useRef<Record<BindableAction, { id: number; binding: TvBinding }[]>>({ back: [], itemPrev: [], itemNext: [] });
  const nextId = useRef(0);
  const reduced = useReducedMotion();

  const publish = useCallback(() => {
    const out: Partial<Record<BindableAction, TvBinding>> = {};
    for (const a of Object.keys(stacks.current) as BindableAction[]) {
      const top = stacks.current[a].at(-1);
      if (top) out[a] = top.binding;
    }
    setBindings(out);
  }, []);
  const register = useCallback(
    (action: BindableAction, binding: TvBinding) => {
      const id = nextId.current++;
      stacks.current[action].push({ id, binding });
      publish();
      return () => {
        stacks.current[action] = stacks.current[action].filter((e) => e.id !== id);
        publish();
      };
    },
    [publish],
  );

  // Les gestionnaires lisent toujours la dernière version des props et des liaisons.
  const latest = useRef({ bindings, onSearch, onMenuStep, onMenu, onBackFallback, reduced });
  useLayoutEffect(() => {
    latest.current = { bindings, onSearch, onMenuStep, onMenu, onBackFallback, reduced };
  });

  const back = useCallback(() => {
    const b = latest.current.bindings.back;
    if (b) b.run();
    else latest.current.onBackFallback();
  }, []);

  const runAction = useCallback(
    (action: TvAction) => {
      setModality('gamepad');
      const active = (document.activeElement as HTMLElement | null) ?? document.body;
      const L = latest.current;
      switch (action) {
        case 'up':
        case 'down':
        case 'left':
        case 'right': {
          const key = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[action];
          // Un composant qui gère ses flèches (liste de la recherche) passe en premier.
          if (!dispatchKey(active, key).defaultPrevented) moveFocus(action as Direction, { smooth: !L.reduced });
          break;
        }
        case 'select':
          if (!dispatchKey(active, 'Enter').defaultPrevented && active !== document.body) activate(active);
          break;
        case 'back':
          if (!dispatchKey(active, 'Escape').defaultPrevented) back();
          break;
        case 'menuPrev':
          L.onMenuStep(-1);
          break;
        case 'menuNext':
          L.onMenuStep(1);
          break;
        case 'itemPrev':
          L.bindings.itemPrev?.run();
          break;
        case 'itemNext':
          L.bindings.itemNext?.run();
          break;
        case 'search':
          L.onSearch();
          break;
        case 'menu':
          L.onMenu();
          break;
      }
    },
    [back],
  );

  // ---- Clavier : flèches = focus spatial, Échap = retour, Page préc. / suiv. = élément voisin.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (synthetic.has(e)) return;
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) setModality('keyboard');
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const dir = ARROW_TO_DIR[e.key];
      if (dir) {
        if (e.shiftKey || keepsNativeArrows(e.target, e.key)) return;
        e.preventDefault();
        moveFocus(dir, { smooth: !latest.current.reduced });
        return;
      }
      if (e.key === 'Escape') {
        back();
        return;
      }
      if (e.key === 'PageUp' || e.key === 'PageDown') {
        if (isTypingTarget(e.target)) return;
        const b = latest.current.bindings[e.key === 'PageUp' ? 'itemPrev' : 'itemNext'];
        if (!b) return;
        e.preventDefault();
        b.run();
      }
    };
    const onPointer = () => setModality('pointer');
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [back]);

  // ---- Manette : lecture toutes les 16 ms tant qu'une manette est branchée. Un minuteur plutôt que
  // requestAnimationFrame : quand l'affichage ralentit (télé peu puissante, page chargée), les images
  // s'espacent et un appui bref tomberait entre deux lectures ; le minuteur, lui, garde son rythme.
  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    const memories = new Map<number, PadMemory>();
    let timer = 0;
    const connectedPads = () => [...navigator.getGamepads()].filter((p): p is Gamepad => Boolean(p?.connected));
    const tick = () => {
      const now = performance.now();
      for (const pad of connectedPads()) {
        const { actions, memory } = readActions(memories.get(pad.index) ?? EMPTY_MEMORY, pad, now);
        memories.set(pad.index, memory);
        // Pas d'action quand l'onglet n'a pas le focus : la manette peut servir à autre chose.
        if (document.hasFocus()) for (const a of actions) runAction(a);
      }
      if (connectedPads().length === 0) {
        window.clearInterval(timer);
        timer = 0;
      }
    };
    const sync = () => {
      const any = connectedPads().length > 0;
      setGamepad(any);
      if (any && !timer) timer = window.setInterval(tick, 16);
    };
    sync();
    window.addEventListener('gamepadconnected', sync);
    window.addEventListener('gamepaddisconnected', sync);
    return () => {
      window.removeEventListener('gamepadconnected', sync);
      window.removeEventListener('gamepaddisconnected', sync);
      if (timer) window.clearInterval(timer);
    };
  }, [runAction]);

  const value = useMemo(() => ({ gamepad, bindings, register }), [gamepad, bindings, register]);
  return <TvContext.Provider value={value}>{children}</TvContext.Provider>;
}

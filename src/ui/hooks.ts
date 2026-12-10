/** Hooks d'interface partagés (sans dépendance). */
import { useEffect, useSyncExternalStore } from 'react';

function mediaStore(query: string) {
  return {
    subscribe(cb: () => void): () => void {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    get: () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(query).matches,
  };
}
const REDUCED_MOTION = mediaStore('(prefers-reduced-motion: reduce)');
const SYSTEM_DARK = mediaStore('(prefers-color-scheme: dark)');
const serverFalse = () => false;

/** true si l'utilisateur a demandé moins d'animations (préférence système). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(REDUCED_MOTION.subscribe, REDUCED_MOTION.get, serverFalse);
}
/** true si le système est en thème sombre (utilisé quand le thème choisi est « system »). */
export function useSystemDark(): boolean {
  return useSyncExternalStore(SYSTEM_DARK.subscribe, SYSTEM_DARK.get, serverFalse);
}

/** true si la cible de l'événement est un champ de saisie (on n'y intercepte pas les raccourcis). */
export function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
}

/** Raccourci clavier global. `allowInFields` : actif même pendant une saisie (ex. Ctrl+K). */
export function useHotkey(match: (e: KeyboardEvent) => boolean, handler: (e: KeyboardEvent) => void, { allowInFields = false, enabled = true } = {}): void {
  useEffect(() => {
    if (!enabled) return;
    const on = (e: KeyboardEvent) => {
      if (!allowInFields && isTypingTarget(e.target)) return;
      if (match(e)) handler(e);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [match, handler, allowInFields, enabled]);
}

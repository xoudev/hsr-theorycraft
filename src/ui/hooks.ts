/** Hooks d'interface partagés (sans dépendance). */
import { useEffect, useState, useSyncExternalStore } from 'react';

const RM_QUERY = '(prefers-reduced-motion: reduce)';
function subscribeRM(cb: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia(RM_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
/** true si l'utilisateur a demandé moins d'animations (préférence système). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeRM,
    () => (typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(RM_QUERY).matches),
    () => false,
  );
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

/** Visible à l'écran (pour suspendre le rendu WebGL hors écran). */
export function useInView(el: Element | null, rootMargin = '0px'): boolean {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? true), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [el, rootMargin]);
  return inView;
}

/**
 * Parallaxe légère de l'art (v6, gardée en v7 sur les bandeaux seulement) : l'art suit le pointeur, ou,
 * au clavier et à la manette, l'élément focalisé dans le bandeau. Le calcul est dans le CSS
 * (`index.css`, `.depth-host` / `.depth-mid`). Coupé en mouvement réduit : les variables restent à 0.
 */
import { useEffect, type RefObject } from 'react';
import { useReducedMotion } from '../hooks';

/** Pointeur fin (souris, pavé tactile) : pas de parallaxe au doigt, où le survol n'existe pas. */
function finePointer(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

/**
 * Écrit sur `ref` : `--px`, `--py` (de -1 à 1, 0 au centre) et `data-lit` quand le pointeur ou le focus
 * est dessus. Une seule écriture par image (requestAnimationFrame).
 */
export function usePointerDepth<T extends HTMLElement>(ref: RefObject<T | null>): void {
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    let frame = 0;
    let next: { x: number; y: number } | null = null;
    const write = () => {
      frame = 0;
      if (!next) return;
      el.style.setProperty('--px', next.x.toFixed(3));
      el.style.setProperty('--py', next.y.toFixed(3));
    };
    const queue = (x: number, y: number) => {
      // Bornes : un pointeur qui sort par un coin ne pousse jamais l'effet au-delà de son amplitude.
      next = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) };
      if (!frame) frame = requestAnimationFrame(write);
    };
    const fromPoint = (cx: number, cy: number, scale = 1) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      queue((((cx - r.left) / r.width) * 2 - 1) * scale, (((cy - r.top) / r.height) * 2 - 1) * scale);
    };
    const rest = () => {
      el.removeAttribute('data-lit');
      queue(0, 0);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      el.setAttribute('data-lit', '');
      fromPoint(e.clientX, e.clientY);
    };
    const onFocusIn = (e: FocusEvent) => {
      // Focus donné par la souris (clic) : le pointeur pilote déjà l'effet.
      const input = document.documentElement.dataset.input;
      if (input !== 'keyboard' && input !== 'gamepad') return;
      const r = (e.target as HTMLElement).getBoundingClientRect();
      el.setAttribute('data-lit', '');
      fromPoint(r.left + r.width / 2, r.top + r.height / 2, 0.5);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (!el.contains(e.relatedTarget as Node | null)) rest();
    };
    if (finePointer()) {
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerleave', rest);
    }
    el.addEventListener('focusin', onFocusIn);
    el.addEventListener('focusout', onFocusOut);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', rest);
      el.removeEventListener('focusin', onFocusIn);
      el.removeEventListener('focusout', onFocusOut);
    };
  }, [ref, reduced]);
}

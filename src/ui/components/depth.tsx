/**
 * Effets de profondeur v6 (« effet waouh » demandé, sans tomber dans le décor gratuit) :
 *
 * - `usePointerDepth` : un élément suit le pointeur (ou, au clavier et à la manette, l'élément focalisé
 *   qu'il contient) et expose sa position en variables CSS. Les cartes s'inclinent et accrochent la lumière,
 *   la vitrine de la fiche bouge par plans. Le calcul est fait dans le CSS (`index.css`, section v6).
 * - `NameReveal` : le nom monte lettre par lettre derrière un cache, une fois, à l'ouverture.
 * - `CountUp` : un chiffre monte jusqu'à sa valeur la première fois qu'il apparaît.
 *
 * Tout est coupé en mouvement réduit : les variables restent à leur valeur de repos, le nom et les chiffres
 * s'affichent directement. Aucun effet ne boucle, aucun ne conditionne la lecture.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useReducedMotion } from '../hooks';

/** Pointeur fin (souris, pavé tactile) : pas d'inclinaison au doigt, où le survol n'existe pas. */
function finePointer(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

/**
 * Écrit sur `ref` : `--px`, `--py` (de -1 à 1, 0 au centre), `--mx`, `--my` (de 0 à 100 %), et `data-lit`
 * quand le pointeur ou le focus est dessus. Une seule écriture par image (requestAnimationFrame).
 *
 * `followFocus` : au clavier ou à la manette, la position suit l'élément focalisé à l'intérieur
 * (la vitrine « regarde » la relique choisie), avec une amplitude réduite de moitié.
 */
export function usePointerDepth<T extends HTMLElement>(ref: RefObject<T | null>, { followFocus = false }: { followFocus?: boolean } = {}): void {
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    let frame = 0;
    let next: { x: number; y: number } | null = null;
    const write = () => {
      frame = 0;
      if (!next) return;
      const { x, y } = next;
      el.style.setProperty('--px', x.toFixed(3));
      el.style.setProperty('--py', y.toFixed(3));
      el.style.setProperty('--mx', `${((x + 1) * 50).toFixed(1)}%`);
      el.style.setProperty('--my', `${((y + 1) * 50).toFixed(1)}%`);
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
      if (document.documentElement.dataset.input !== 'keyboard' && document.documentElement.dataset.input !== 'gamepad') return;
      const t = e.target as HTMLElement;
      el.setAttribute('data-lit', '');
      if (!followFocus || t === el) {
        queue(0, -0.35); // carte focalisée : légère bascule vers l'avant, reflet en haut
        return;
      }
      const r = t.getBoundingClientRect();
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
  }, [ref, reduced, followFocus]);
}

/**
 * Nom en très grand qui se révèle lettre par lettre (montée derrière un cache, 32 ms d'écart).
 * Le titre qui l'entoure doit porter `aria-label={text}` : les lettres découpées sont masquées aux lecteurs
 * d'écran, qui lisent le nom entier d'un bloc. `replayKey` relance l'effet (changement de perso sans démonter la page).
 */
export function NameReveal({ text, replayKey }: { text: string; replayKey: string }) {
  const reduced = useReducedMotion();
  if (reduced) return <>{text}</>;
  const words = text.split(' ');
  let index = 0;
  return (
    <span key={replayKey}>
      <span aria-hidden className="name-reveal">
        {words.map((w, wi) => (
          // Un mot ne se coupe jamais entre deux lignes : les lettres d'un mot restent dans un bloc insécable.
          <span key={`${w}-${wi}`} className="inline-block whitespace-nowrap">
            {[...w].map((ch, ci) => {
              const i = index++;
              return (
                <span key={ci} className="name-reveal-mask">
                  <span className="name-reveal-ch" style={{ animationDelay: `${120 + i * 32}ms` }}>
                    {ch}
                  </span>
                </span>
              );
            })}
            {wi < words.length - 1 ? ' ' : null}
          </span>
        ))}
      </span>
    </span>
  );
}

/** Courbe de sortie : démarre vite, se pose en douceur (le chiffre « arrive » sur sa valeur). */
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

/**
 * Chiffre qui monte de 0 à `value` en `duration` ms, la première fois qu'il est à l'écran.
 * Le lecteur d'écran lit directement la valeur finale ; seul l'affichage anime.
 */
export function CountUp({ value, format = (n) => String(Math.round(n)), duration = 1100, delay = 350 }: { value: number; format?: (n: number) => string; duration?: number; delay?: number }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  // Départ à 0 quand l'animation aura lieu (sinon un premier affichage à la valeur finale, puis un saut à 0).
  const [shown, setShown] = useState<number | null>(() => (reduced || typeof IntersectionObserver === 'undefined' ? null : 0));
  useEffect(() => {
    if (reduced || typeof IntersectionObserver === 'undefined') return;
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    let timer = 0;
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        setShown(value * easeOutExpo(t));
        if (t < 1) frame = requestAnimationFrame(tick);
        else setShown(null);
      };
      timer = window.setTimeout(() => (frame = requestAnimationFrame(tick)), delay);
    };
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          run();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [value, duration, delay, reduced]);
  // Pendant l'animation seulement : la valeur finale pour les lecteurs d'écran, le chiffre qui monte à l'écran.
  return shown === null ? (
    <span ref={ref}>{format(value)}</span>
  ) : (
    <span ref={ref}>
      <span className="sr-only">{format(value)}</span>
      <span aria-hidden>{format(shown)}</span>
    </span>
  );
}

/**
 * Texte à palettes (v7), le motif du tableau des départs : chaque lettre fait défiler quelques caractères
 * avant de se poser, de gauche à droite. Sert aux noms en très grand, aux lignes du tableau et aux chiffres.
 *
 * Accessibilité et robustesse :
 *  - la vraie lettre reste toujours dans le DOM ; le caractère qui défile est dessiné par CSS (`::before`,
 *    attribut data-g). Pendant la rotation, les lettres séparées sont cachées aux lecteurs d'écran, qui lisent
 *    une copie entière masquée à l'écran (sinon le nom serait lu lettre par lettre) ; en cases, le conteneur
 *    porte role="img" et le libellé complet ;
 *  - l'animation joue une fois, quand le texte entre à l'écran, et dure environ une seconde ; à la fin, le
 *    texte redevient du texte simple (crénage d'origine). Rien ne boucle ;
 *  - mouvement réduit : le texte s'affiche directement, sans palettes qui tournent.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useReducedMotion } from '../hooks';
import { cx } from './primitives';

const UPPER = 'ABCDEFGHIJKLMNOPRSTUVZ';
const LOWER = 'abcdefghijklmnoprstuvz';
const DIGITS = '0123456789';

/** Caractère de défilement de la même famille que la lettre visée (chiffre, minuscule, majuscule). */
export function flapGlyph(target: string, rand: () => number = Math.random): string {
  const pool = /\d/.test(target) ? DIGITS : target !== target.toUpperCase() ? LOWER : target !== target.toLowerCase() ? UPPER : '';
  if (!pool) return target;
  return pool.charAt(Math.floor(rand() * pool.length)) || target;
}

/**
 * Calendrier d'une lettre : à quel pas elle commence à tourner et à quel pas elle se pose.
 * Pur (testé) : `index` = rang de la lettre, `stagger` et `spins` en pas d'horloge.
 */
export function flapSchedule(index: number, { delaySteps = 0, stagger = 1, spins = 6 }: { delaySteps?: number; stagger?: number; spins?: number } = {}): { start: number; end: number } {
  const start = delaySteps + index * stagger;
  return { start, end: start + spins };
}

interface FlapProps {
  text: string;
  /** Cases sombres avec charnière (chiffres du tableau) ; sinon lettres nues (noms en très grand). */
  tiles?: boolean;
  className?: string;
  /** Retard avant la première palette, en ms (échelonner les lignes d'un tableau). */
  delay?: number;
  /** Nombre de caractères qui défilent avant la vraie lettre. */
  spins?: number;
}

/** Rejoue quand le texte change (un chiffre qui change sur un tableau se retourne). */
export function FlapText(props: FlapProps & { replayKey?: string }) {
  return <FlapRun key={`${props.replayKey ?? ''}|${props.text}`} {...props} />;
}

const STEP_MS = 50;

function FlapRun({ text, tiles = false, className, delay = 0, spins = 6 }: FlapProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  // Sans animation possible (mouvement réduit, environnement sans minuterie d'affichage) : texte posé.
  const [done, setDone] = useState(() => reduced || typeof window === 'undefined');
  const chars = Array.from(text);

  useEffect(() => {
    if (done) return;
    const root = ref.current;
    if (!root) return;
    const cells = [...root.querySelectorAll<HTMLElement>('.flap')];
    const plan = cells.map((_, i) => flapSchedule(i, { delaySteps: Math.round(delay / STEP_MS), stagger: 1, spins }));
    const last = plan.reduce((m, p) => Math.max(m, p.end), 0);
    let tick = 0;
    let timer = 0;
    const run = () => {
      timer = window.setInterval(() => {
        tick += 1;
        cells.forEach((el, i) => {
          const p = plan[i];
          if (!p) return;
          if (tick < p.start) return;
          if (tick < p.end) {
            el.dataset.g = flapGlyph(el.dataset.t ?? '');
            el.dataset.f = String(tick % 2);
          } else if (el.dataset.g !== undefined) {
            delete el.dataset.g;
            delete el.dataset.f;
          }
        });
        if (tick >= last) {
          window.clearInterval(timer);
          setDone(true);
        }
      }, STEP_MS);
    };
    // Ne démarre qu'à l'écran : une ligne du tableau plus bas attend qu'on y arrive.
    if (typeof IntersectionObserver === 'undefined') {
      run();
      return () => window.clearInterval(timer);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          run();
        }
      },
      { threshold: 0.1 },
    );
    io.observe(root);
    return () => {
      io.disconnect();
      window.clearInterval(timer);
    };
  }, [done, delay, spins]);

  if (tiles) {
    // Cases : le libellé complet est porté par le conteneur ; les cases elles-mêmes sont l'image du texte.
    return (
      <span ref={ref} role="img" aria-label={text} className={cx('tiles', className)}>
        {chars.map((ch, i) => (
          <span key={i} className="flap" data-t={ch} {...(done ? {} : { 'data-g': ' ' })}>
            {ch === ' ' ? '\u00a0' : ch}
          </span>
        ))}
      </span>
    );
  }
  if (done) return <span className={className}>{text}</span>;
  // Lettres nues : un mot ne se coupe jamais au milieu (chaque mot est insécable, les espaces restent des espaces).
  const words = text.split(' ');
  let n = 0;
  const out: ReactNode[] = [];
  words.forEach((w, wi) => {
    if (wi > 0) out.push(' ');
    out.push(
      <span key={wi} className="whitespace-nowrap">
        {Array.from(w).map((ch) => {
          const k = n++;
          return (
            <span key={k} className="flap" data-t={ch} data-g={' '}>
              {ch}
            </span>
          );
        })}
      </span>,
    );
  });
  // Pendant la rotation, chaque lettre est une boîte à part : un lecteur d'écran (et le calcul du nom
  // accessible) les lirait une par une. Le texte entier est donc lu depuis une copie masquée à l'écran,
  // et les volets sont cachés aux technologies d'assistance. Une fois posé, le texte redevient simple.
  return (
    <span ref={ref} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>{out}</span>
    </span>
  );
}

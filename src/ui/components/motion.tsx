/**
 * Mouvements (v5, repris en v7) : apparition des sections au défilement, mise au point
 * des grandes images une fois chargées, écran d'ouverture. Les classes CSS associées sont dans index.css
 * (`.reveal`, `.img-reveal`, `.intro*`) et sont toutes neutralisées en mouvement réduit.
 *
 * Aucune animation ne boucle : chacune répond à un événement (arrivée à l'écran, fin de chargement,
 * premier affichage de la session) et ne joue qu'une fois.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FlapText } from './flap';
import { LogoMark } from './Logo';
import { cx } from './primitives';

// ------------------------------------------------------------------ Apparition au défilement
type RevealTag = 'div' | 'section' | 'li' | 'header';

/**
 * Bloc qui monte et apparaît la première fois qu'il entre à l'écran. Sans IntersectionObserver (vieux
 * navigateur) ou en mouvement réduit, le contenu est simplement visible : le mouvement n'est jamais une
 * condition pour lire.
 */
export function Reveal({
  as: Tag = 'div',
  delay = 0,
  className,
  children,
  id,
  labelledBy,
}: {
  as?: RevealTag;
  /** Décalage en ms, pour échelonner des blocs voisins. */
  delay?: number;
  className?: string;
  children: ReactNode;
  id?: string;
  labelledBy?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      // Seuil 0 : une section très haute (49 affiches sur téléphone) doit apparaître dès que son bord entre
      // à l'écran, pas quand 8 % de sa hauteur est visible (elle laissait un trou vide sous la précédente).
      { rootMargin: '0px 0px -8% 0px', threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);
  const style = delay ? ({ '--reveal-delay': `${delay}ms` } as CSSProperties) : undefined;
  return (
    <Tag
      ref={(node: HTMLElement | null) => {
        ref.current = node;
      }}
      id={id}
      aria-labelledby={labelledBy}
      className={cx('reveal', shown && 'is-in', className)}
      style={style}
    >
      {children}
    </Tag>
  );
}

// ------------------------------------------------------------------ Écran d'ouverture
const INTRO_KEY = 'hsr-intro-vue';
/** Au-delà, on ouvre quoi qu'il arrive : une image lente ne doit pas bloquer l'accès à l'outil. */
const INTRO_MAX_MS = 2600;
/** Le temps que le tableau finisse d'afficher le nom (palettes, voir flap.tsx). */
const INTRO_MIN_MS = 1300;

function introAlreadySeen(): boolean {
  try {
    return window.sessionStorage.getItem(INTRO_KEY) === '1';
  } catch {
    // Stockage de session indisponible (navigation privée stricte) : on ne rejoue pas l'ouverture à chaque page.
    return true;
  }
}

function markIntroSeen() {
  try {
    window.sessionStorage.setItem(INTRO_KEY, '1');
  } catch {
    // Sans stockage, l'ouverture rejouera au prochain chargement : sans conséquence.
  }
}

/** Attend que la première grande image de la page soit chargée (ou en échec : on n'attend pas une image cassée). */
function firstImageSettled(): Promise<void> {
  return new Promise((resolve) => {
    let tries = 0;
    const look = () => {
      const img = document.querySelector<HTMLImageElement>('#contenu img[fetchpriority="high"], #contenu img');
      if (img) {
        if (img.complete) return resolve();
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
        return;
      }
      // La page n'a pas encore d'image (premier rendu en cours) : on regarde à nouveau, 20 fois au plus.
      if (++tries > 20) return resolve();
      requestAnimationFrame(look);
    };
    look();
  });
}

const STEPS = ['Polices', 'Compte', 'Illustration'] as const;

/**
 * Écran d'ouverture, une fois par session : le logo se trace pendant que l'appli charge ce dont la
 * première page a besoin. La barre avance avec les étapes réellement terminées (pas de faux
 * pourcentage). Une touche, un clic ou un toucher le passe. Absent en mouvement réduit.
 */
export function Intro() {
  const [visible, setVisible] = useState(() => !introAlreadySeen() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [done, setDone] = useState(0);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    markIntroSeen();
    let cancelled = false;
    const tick = () => !cancelled && setDone((d) => d + 1);
    const fonts = document.fonts?.ready ?? Promise.resolve();
    // Le compte est lu de façon synchrone au premier rendu (localStorage) : l'étape est finie quand l'appli a monté.
    const account = Promise.resolve();
    const steps = [fonts.then(tick), account.then(tick), firstImageSettled().then(tick)];
    const minDelay = new Promise((r) => setTimeout(r, INTRO_MIN_MS));
    const all = Promise.all([...steps, minDelay]);
    const cap = new Promise((r) => setTimeout(r, INTRO_MAX_MS));
    Promise.race([all, cap]).then(() => !cancelled && setLeaving(true), () => !cancelled && setLeaving(true));
    return () => {
      cancelled = true;
    };
  }, [visible]);

  // Passer : la touche ou le clic sert à fermer l'ouverture, pas à agir sur la page derrière.
  useEffect(() => {
    if (!visible || leaving) return;
    const skip = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      setLeaving(true);
    };
    window.addEventListener('keydown', skip, true);
    window.addEventListener('pointerdown', skip, true);
    return () => {
      window.removeEventListener('keydown', skip, true);
      window.removeEventListener('pointerdown', skip, true);
    };
  }, [visible, leaving]);

  // Le rideau se lève (transition CSS de 800 ms), puis l'écran est retiré du DOM.
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setVisible(false), 820);
    return () => clearTimeout(t);
  }, [leaving]);

  if (!visible) return null;
  const pct = Math.round((Math.min(done, STEPS.length) / STEPS.length) * 100);
  const current = STEPS[Math.min(done, STEPS.length - 1)] ?? STEPS[0];
  return (
    <div data-intro className={cx('intro stage fixed inset-0 z-[70] flex flex-col items-center justify-center bg-bg px-4 text-ink', leaving && 'is-leaving')}>
      <LogoMark size={96} />
      {/* Le nom de l'app arrive sur le tableau des départs, palette par palette (motif de la v7). */}
      <p className="mt-8 flex flex-col items-center gap-[0.12em] text-[clamp(2rem,7vw,5.5rem)]">
        <FlapText text="HSR" tiles />
        <FlapText text="THEORYCRAFT" tiles delay={150} />
      </p>
      <div className="mt-10 w-[min(22rem,70vw)]">
        <div
          role="progressbar"
          aria-label="Chargement de l’application"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${current} : ${pct} %`}
          className="h-[3px] overflow-hidden rounded-full bg-line"
        >
          <div className="intro-bar h-full bg-accent" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
        <p className="mt-3 flex justify-between text-[13px] text-ink-muted">
          <span>{done >= STEPS.length ? 'Prêt' : `Chargement : ${current.toLowerCase()}`}</span>
          <span>Une touche pour passer</span>
        </p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Nez de la rame entre deux pages
/** Vrai après le premier affichage : le tout premier écran n'a pas de transition, donc pas de trait. */
let firstRouteShown = false;

/**
 * Trait rouge Express (le nez de la rame) qui passe devant le bord de la nouvelle page pendant la transition.
 * À rendre avec `key` = l'adresse de la page : il se recrée et rejoue à chaque changement. Absent sans
 * l'API View Transitions (pas de balayage à accompagner) et en mouvement réduit.
 */
export function RailSweep() {
  const [show] = useState(() => {
    const shown = firstRouteShown;
    firstRouteShown = true;
    return shown && typeof document !== 'undefined' && typeof document.startViewTransition === 'function';
  });
  const [done, setDone] = useState(false);
  if (!show || done) return null;
  return <div aria-hidden className="rail-sweep" onAnimationEnd={() => setDone(true)} />;
}

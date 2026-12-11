/**
 * Bandeau de titre des pages outils (Tester, Équipes, Réglages), v5 « site de lancement » : le titre en
 * très grand, une phrase qui dit à quoi sert la page, l'orbite du logo tracée derrière (motif d'identité)
 * et, s'il y en a, l'art des persos concernés en bandes verticales à droite.
 *
 * Toujours sombre (.stage), quel que soit le thème : c'est l'affiche de la page, le contenu en dessous suit
 * le thème. Les voiles portent le contraste du texte, l'art ne passe jamais sous le titre en mode TV.
 */
import type { CSSProperties, ReactNode } from 'react';
import { characterArtUrl } from '../../data/gameData';
import { GameImg, cx } from './primitives';

export function PageHero({ title, lead, art = [], className }: { title: string; lead: ReactNode; art?: readonly string[]; className?: string }) {
  const shown = art.slice(0, 3);
  return (
    <header className={cx('stage relative isolate overflow-hidden bg-bg px-5 pt-[clamp(2.5rem,9vh,6.5rem)] pb-[clamp(2rem,6vh,4.5rem)] text-ink sm:px-8 tv:px-[4vw]', className)}>
      {/* Orbite du logo, en grand : se trace une fois à l'arrivée sur la page. Décoratif. */}
      <svg aria-hidden viewBox="0 0 1600 420" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 -z-10 h-full w-full">
        <ellipse className="orbit-ring" pathLength={1} cx="980" cy="250" rx="760" ry="150" transform="rotate(-6 980 250)" fill="none" stroke="var(--color-accent)" strokeOpacity=".25" strokeWidth="1.5" />
      </svg>
      {shown.length > 0 && (
        <div aria-hidden className="absolute inset-y-0 right-0 -z-20 hidden w-[52%] justify-end gap-2 tv:flex">
          {shown.map((id, i) => (
            <div key={id} className="hero-in relative h-full w-1/3 max-w-[15rem] overflow-hidden" style={{ '--hero-delay': `${200 + i * 120}ms` } as CSSProperties}>
              <GameImg src={characterArtUrl(id)} width={376} height={512} reveal className="h-full w-full object-cover object-top" />
            </div>
          ))}
          {/* Voile : l'art s'efface vers le titre, qui reste sur fond uni. */}
          <div className="absolute inset-0 bg-gradient-to-r from-bg from-5% via-bg/70 via-40% to-bg/20" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-bg to-transparent" />
        </div>
      )}
      <h1 className="hero-in display text-[clamp(3rem,min(14vh,11vw),10rem)] leading-[0.9] [text-wrap:balance]">{title}</h1>
      <p className="hero-in mt-4 max-w-[46rem] text-lead text-ink-muted" style={{ '--hero-delay': '140ms' } as CSSProperties}>
        {lead}
      </p>
    </header>
  );
}

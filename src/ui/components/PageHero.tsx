/**
 * Bandeau de titre des pages outils (Tester, Équipes, Réglages), v7 « panneau de quai » : le nom de la
 * page en très grand, en capitales condensées (la voix des panneaux de gare), posé sur le trait de la
 * ligne avec sa station (le même repère que la barre de navigation), puis une phrase qui dit à quoi sert
 * la page. S'il y en a, l'art des persos concernés en bandes verticales à droite.
 *
 * Toujours sombre (.stage), quel que soit le thème : c'est le panneau de la page, le contenu en dessous
 * suit le thème. Les voiles portent le contraste du texte, l'art ne passe jamais sous le titre en mode TV.
 */
import type { CSSProperties, ReactNode } from 'react';
import { characterArtUrl } from '../../data/gameData';
import { GameImg, cx } from './primitives';

export function PageHero({ title, lead, art = [], className }: { title: string; lead: ReactNode; art?: readonly string[]; className?: string }) {
  const shown = art.slice(0, 3);
  return (
    <header className={cx('stage relative isolate overflow-hidden bg-bg px-5 pt-[clamp(2.5rem,8vh,6rem)] pb-[clamp(2rem,6vh,4.5rem)] text-ink sm:px-8 tv:px-[4vw]', className)}>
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
      <h1 className="hero-in display text-[clamp(3rem,min(14vh,11vw),10rem)] uppercase [text-wrap:balance]">{title}</h1>
      {/* Le quai : la station de la page sur le trait de la ligne (même repère que la barre de navigation). Décoratif. */}
      <div aria-hidden className="hero-in relative mt-4 flex max-w-[46rem] items-center" style={{ '--hero-delay': '80ms' } as CSSProperties}>
        <span className="station-dot" style={{ borderColor: 'var(--ink)' }} />
        <span className="h-[3px] flex-1 bg-line-strong" />
      </div>
      <p className="hero-in mt-4 max-w-[46rem] text-lead text-ink-muted" style={{ '--hero-delay': '140ms' } as CSSProperties}>
        {lead}
      </p>
    </header>
  );
}

/**
 * Logo « rail en orbite » (concept validé par l'utilisateur) :
 *  - hexagone = silhouette d'une relique ;
 *  - rail elliptique incliné qui passe derrière puis devant l'hexagone (le Rail stellaire) ;
 *  - 3 graduations dorées posées aux seuils de verdict 40 / 65 / 85 % : le même motif
 *    sert de repère sur toutes les jauges de l'app (voir <Rail />).
 * Aucun élément graphique de la marque HoYoverse n'est repris.
 */
import { useId } from 'react';

const FRONT = 'M58.49 20.20A29 10.5 -24 0 1 5.51 43.80';
const BACK = 'M5.51 43.80A29 10.5 -24 0 1 58.49 20.20';

export function LogoMark({ size = 32, gapColor = 'var(--color-surface)', title }: { size?: number; gapColor?: string; title?: string }) {
  const titleId = useId();
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-labelledby={title ? titleId : undefined}
      className="shrink-0"
    >
      {title && <title id={titleId}>{title}</title>}
      <path d={BACK} fill="none" stroke="var(--color-accent)" strokeOpacity=".45" strokeWidth="2.6" />
      <path d="M32 15L46.72 23.5V40.5L32 49L17.28 40.5V23.5Z" fill="var(--color-surface-2)" stroke="var(--color-ink)" strokeWidth="2.8" strokeLinejoin="round" />
      <path d="M32 22L40.66 27V37L32 42L23.34 37V27Z" fill="none" stroke="var(--color-ink)" strokeOpacity=".35" strokeWidth="1.6" strokeLinejoin="round" />
      {/* Trait de la couleur du fond sous l'arc avant : crée l'effet « passe devant ». */}
      <path d={FRONT} fill="none" stroke={gapColor} strokeWidth="7" />
      <path d={FRONT} fill="none" stroke="var(--color-accent)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M28.5 46.8L27.25 42.75M49.1 37.05L46.6 33.35M59.5 27L55.6 24.7" stroke="var(--color-accent)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ gapColor }: { gapColor?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={34} {...(gapColor ? { gapColor } : {})} />
      <span className="font-display text-[19px] leading-none font-semibold tracking-wide text-ink">
        HSR <span className="text-ink-muted">Theorycraft</span>
      </span>
    </span>
  );
}

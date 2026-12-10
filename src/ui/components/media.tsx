/**
 * Briques du style « IPTV » (interfaces de télé et de vidéo à la demande) :
 *  - Stage : une scène sombre dans les deux thèmes, dont l'ambiance vient de l'art d'un perso (flou) ;
 *  - CharPoster : l'affiche d'un perso (art 3:4, nom, statut, avancement), un lien vers sa fiche ;
 *  - PosterRail : une rangée d'affiches qui défile à l'horizontale, avec navigation aux flèches
 *    (gauche / droite dans la rangée, haut / bas vers la rangée voisine, comme avec une télécommande).
 * Mouvement : aucun effet de zoom ni de boucle (réglage MOUVEMENT 1) ; le défilement des boutons
 * ‹ › est fluide sauf si le système demande moins d'animations.
 */
import { useCallback, useEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { characterArtUrl, getCharacter } from '../../data/gameData';
import type { CharacterStatus } from '../../engine/gapAnalysis';
import { href } from '../router';
import { useReducedMotion } from '../hooks';
import { CharArt, ElementIcon, GameImg, Num, PathIcon, Rail, RarityMark, STATUS_META, StatusLabel, cx } from './primitives';

// ------------------------------------------------------------------ Scène
export function Stage({ backdropProfileId, className, children, ...rest }: HTMLAttributes<HTMLElement> & { backdropProfileId?: string }) {
  return (
    // Bordure discrète par défaut : en thème sombre, la scène a le même fond que la page.
    <section {...rest} className={cx('stage relative isolate overflow-hidden rounded-lg bg-bg text-ink', !/\bborder/.test(className ?? '') && 'border border-line-strong', className)}>
      {backdropProfileId && (
        <>
          {/* Ambiance : l'art du perso très flou colore la scène à ses teintes. Décoratif ; le voile garantit le contraste. */}
          {/* Dosage mesuré : le point le plus clair du fond reste assez sombre pour le texte le plus pâle (AA, voir DESIGN.md). */}
          <GameImg src={characterArtUrl(backdropProfileId)} width={376} height={512} className="absolute inset-0 -z-10 h-full w-full scale-125 object-cover opacity-35 blur-3xl" />
          <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-bg/55 via-bg/65 to-bg/90" />
        </>
      )}
      {children}
    </section>
  );
}

// ------------------------------------------------------------------ Affiche
export function CharPoster({
  profileId,
  name,
  status,
  completion,
  caption,
}: {
  profileId: string;
  name: string;
  status: CharacterStatus;
  completion: number | null;
  /** Ligne facultative sous le nom (rôle dans une équipe, par exemple). */
  caption?: ReactNode;
}) {
  const c = getCharacter(profileId);
  return (
    <a href={href({ name: 'char', profileId })} className="tv-focus group block rounded-lg">
      <CharArt profileId={profileId} width={376} height={512} className="aspect-[3/4] rounded-lg border border-line transition-colors group-hover:border-ink-faint group-active:opacity-90" />
      <span className="mt-2.5 flex items-baseline justify-between gap-2">
        <span className="truncate font-semibold group-hover:underline group-hover:underline-offset-2">{name}</span>
        {c && <RarityMark rarity={c.rarity} className="shrink-0" />}
      </span>
      {caption && <span className="block truncate text-[13px] text-ink-muted">{caption}</span>}
      <span className="mt-0.5 flex items-center justify-between gap-2">
        <StatusLabel status={status} />
        {c && (
          <span className="flex shrink-0 items-center gap-1">
            <ElementIcon element={c.element} size={16} />
            <PathIcon path={c.path} size={16} />
          </span>
        )}
      </span>
      {status !== 'NO_DATA' && completion !== null && <Rail className="mt-2" progress={completion} tone={STATUS_META[status].tone} label={`Avancement de ${name}`} />}
    </a>
  );
}

// ------------------------------------------------------------------ Rangée
/** Focus de la rangée voisine (haut / bas), à l'index le plus proche, dans le même groupe de rangées. */
function focusNeighbourRail(from: HTMLElement, list: HTMLElement, dir: -1 | 1): boolean {
  const group = list.closest('[data-rail-group]');
  if (!group) return false;
  const rails = [...group.querySelectorAll<HTMLElement>('[data-rail]')];
  const target = rails[rails.indexOf(list) + dir];
  if (!target) return false;
  const items = [...list.querySelectorAll<HTMLElement>('[data-rail-item]')];
  const index = items.findIndex((li) => li.contains(from));
  const targetItems = [...target.querySelectorAll<HTMLElement>('[data-rail-item]')];
  const dest = targetItems[Math.min(Math.max(index, 0), targetItems.length - 1)];
  dest?.querySelector<HTMLElement>('a, button')?.focus();
  return Boolean(dest);
}

export function PosterRail<T>({
  id,
  title,
  count,
  items,
  itemKey,
  renderItem,
  itemClassName = 'w-[148px] sm:w-[168px]',
  label,
}: {
  id: string;
  title?: ReactNode;
  count?: number;
  items: readonly T[];
  itemKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  itemClassName?: string;
  /** Nom accessible quand la rangée n'a pas de titre visible (elle suit déjà un titre de section). */
  label?: string;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const reduced = useReducedMotion();
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, items.length]);

  const scrollByPage = (dir: -1 | 1) => listRef.current?.scrollBy({ left: dir * listRef.current.clientWidth * 0.85, behavior: reduced ? 'auto' : 'smooth' });

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof HTMLElement)) return;
    const list = e.currentTarget;
    const items = [...list.querySelectorAll<HTMLElement>('[data-rail-item]')];
    const index = items.findIndex((li) => li.contains(e.target as Node));
    if (index < 0) return;
    let handled = true;
    if (e.key === 'ArrowRight') items[index + 1]?.querySelector<HTMLElement>('a, button')?.focus();
    else if (e.key === 'ArrowLeft') items[index - 1]?.querySelector<HTMLElement>('a, button')?.focus();
    else if (e.key === 'ArrowDown') handled = focusNeighbourRail(e.target, list, 1);
    else if (e.key === 'ArrowUp') handled = focusNeighbourRail(e.target, list, -1);
    else handled = false;
    if (handled) e.preventDefault();
  };

  const titleId = `${id}-title`;
  return (
    <section aria-labelledby={title ? titleId : undefined} aria-label={title ? undefined : label}>
      <div className={cx('flex items-center justify-between gap-3', (Boolean(title) || !(edges.start && edges.end)) && 'mb-3')}>
        {title ? (
          <h3 id={titleId} className="flex items-baseline gap-2 text-[18px] font-semibold">
            {title}
            {count !== undefined && <Num className="text-[14px] font-normal text-ink-faint">{count}</Num>}
          </h3>
        ) : (
          <span />
        )}
        {!(edges.start && edges.end) && (
          <span className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              aria-controls={id}
              aria-label="Faire défiler vers la gauche"
              disabled={edges.start}
              onClick={() => scrollByPage(-1)}
              className="flex h-11 w-11 items-center justify-center rounded-md text-[20px] text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink active:bg-surface-3 disabled:opacity-35"
            >
              <span aria-hidden>‹</span>
            </button>
            <button
              type="button"
              aria-controls={id}
              aria-label="Faire défiler vers la droite"
              disabled={edges.end}
              onClick={() => scrollByPage(1)}
              className="flex h-11 w-11 items-center justify-center rounded-md text-[20px] text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink active:bg-surface-3 disabled:opacity-35"
            >
              <span aria-hidden>›</span>
            </button>
          </span>
        )}
      </div>
      {/* Marge interne : le contour de focus (3 px + 3 px) n'est jamais rogné par le défilement. */}
      <ul id={id} ref={listRef} data-rail data-arrow-nav onScroll={measure} onKeyDown={onKeyDown} className="rail-scroll -mx-2 flex snap-x gap-4 overflow-x-auto scroll-px-2 px-2 pt-2 pb-3">
        {items.map((item) => (
          <li key={itemKey(item)} data-rail-item className={cx('shrink-0 snap-start', itemClassName)}>
            {renderItem(item)}
          </li>
        ))}
      </ul>
    </section>
  );
}

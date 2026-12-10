/**
 * Briques du style « IPTV » (interfaces de télé et de vidéo à la demande) :
 *  - Stage : une scène sombre dans les deux thèmes, dont l'ambiance vient de l'art d'un perso (flou) ;
 *  - CharPoster : l'affiche d'un perso (art 3:4, nom, statut, avancement), un lien vers sa fiche ;
 *  - PosterRail : une rangée d'affiches qui défile à l'horizontale, avec navigation aux flèches
 *    (gauche / droite dans la rangée, haut / bas vers la rangée voisine, comme avec une télécommande).
 *  - Portrait : l'art en pied plein format, qui apparaît en fondu par-dessus l'art carte déjà chargé ;
 *  - Drawer : un tiroir latéral modal (saisie d'une relique, critères), fermé par Échap ou B.
 * La navigation aux flèches et à la manette est générale (ui/tv/spatialNav) : les rangées n'ont plus de
 * gestion de touches propre. Mouvement : seulement des transitions courtes, coupées si le système le demande.
 */
import { useCallback, useEffect, useId, useRef, useState, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { characterArtUrl, characterPortraitUrl, getCharacter } from '../../data/gameData';
import type { CharacterStatus } from '../../engine/gapAnalysis';
import { href } from '../router';
import { useReducedMotion } from '../hooks';
import { CharArt, ElementIcon, GameImg, Num, PathIcon, Rail, RarityMark, STATUS_META, StatusLabel, cx } from './primitives';

// ------------------------------------------------------------------ Portrait
/**
 * Art en pied (2048 px, plusieurs Mo) : l'art carte, léger, s'affiche tout de suite ; le portrait le
 * remplace en fondu une fois chargé. S'il échoue (absent, CDN bloqué), l'art carte reste : jamais d'image cassée.
 */
export function Portrait({
  profileId,
  className,
  priority = false,
  fit = 'contain',
}: {
  profileId: string;
  className?: string;
  priority?: boolean;
  /** « contain » : le perso entier (vitrine) ; « cover » : cadré serré sur le haut du corps (bandeau d'accueil). */
  fit?: 'contain' | 'cover';
}) {
  const portrait = characterPortraitUrl(profileId);
  const preview = characterArtUrl(profileId);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const ready = portrait !== undefined && loaded === portrait && failed !== portrait;
  const fitClass = fit === 'cover' ? 'object-cover object-[50%_18%]' : 'object-contain';
  return (
    <div aria-hidden className={cx('pointer-events-none', className)}>
      <GameImg
        src={preview}
        width={376}
        height={512}
        priority={priority}
        className={cx('absolute inset-0 h-full w-full transition-opacity duration-300 motion-reduce:transition-none', fitClass, ready ? 'opacity-0' : 'opacity-100')}
      />
      {portrait && failed !== portrait && (
        <img
          key={portrait}
          src={portrait}
          alt=""
          width={2048}
          height={2048}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setLoaded(portrait)}
          onError={() => setFailed(portrait)}
          className={cx('absolute inset-0 h-full w-full transition-opacity duration-300 motion-reduce:transition-none', fitClass, ready ? 'opacity-100' : 'opacity-0')}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Tiroir
/**
 * Tiroir latéral modal : un dialogue (aria-modal) qui garde le focus, se ferme par Échap / B, un clic
 * sur le voile ou son bouton « Fermer », et rend le focus à l'élément d'origine.
 */
export function Drawer({ title, onClose, children, id }: { title: ReactNode; onClose: () => void; children: ReactNode; id?: string }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.querySelector<HTMLElement>('[data-tv-autofocus], input, select, textarea, button')?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, summary')];
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  // Rendu dans <body> : au-dessus de l'en-tête et hors des scènes (isolate, overflow) ; le tiroir prend le thème de la page.
  return createPortal(
    <div id={id} role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-40" onKeyDown={onKeyDown}>
      <button type="button" tabIndex={-1} aria-label="Fermer le panneau" className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div ref={panelRef} className="absolute inset-y-0 right-0 flex w-full flex-col bg-surface shadow-[var(--shadow)] sm:w-[min(760px,92vw)]">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 sm:px-6">
          <h2 id={titleId} className="text-[18px] font-semibold">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center rounded-md px-3 text-[14px] text-ink-muted hover:bg-surface-2 hover:text-ink">
            Fermer
          </button>
        </div>
        <div className="tv-scroll min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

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
  autoFocus = false,
}: {
  profileId: string;
  name: string;
  status: CharacterStatus;
  completion: number | null;
  /** Ligne facultative sous le nom (rôle dans une équipe, par exemple). */
  caption?: ReactNode;
  /** Premier élément focalisé de la page en mode TV (clavier ou manette). */
  autoFocus?: boolean;
}) {
  const c = getCharacter(profileId);
  return (
    // data-spot : la page d'accueil suit le perso focalisé pour mettre à jour son bandeau.
    <a href={href({ name: 'char', profileId })} data-spot={profileId} data-tv-autofocus={autoFocus || undefined} className="tv-focus group block rounded-lg">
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
              tabIndex={-1}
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
              tabIndex={-1}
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
      <ul id={id} ref={listRef} data-rail onScroll={measure} className="rail-scroll -mx-2 flex snap-x gap-4 overflow-x-auto scroll-px-3 px-3 pt-3 pb-4">
        {items.map((item) => (
          <li key={itemKey(item)} data-rail-item className={cx('tv-card shrink-0 snap-start', itemClassName)}>
            {renderItem(item)}
          </li>
        ))}
      </ul>
    </section>
  );
}

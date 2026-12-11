/**
 * Briques du style télé (v4) :
 *  - Portrait : l'art en pied plein format, qui apparaît en fondu par-dessus l'art carte déjà chargé ;
 *  - Drawer : un panneau latéral modal (sections de la fiche, saisie d'une relique, critères), fermé par Échap ou B ;
 *  - Stage : une scène sombre dans les deux thèmes, dont l'ambiance vient de l'art d'un perso (flou) ;
 *  - PosterCard : l'affiche d'un perso (art seul), un lien vers sa fiche ;
 *  - Shelf : une rangée horizontale (« étagère ») qui défile au rythme du focus.
 * La navigation aux flèches et à la manette est générale (ui/tv/spatialNav). Mouvement : seulement des
 * transitions courtes, coupées si le système le demande.
 */
import { useCallback, useEffect, useId, useRef, useState, type HTMLAttributes, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { characterArtUrl, characterPortraitUrl, getCharacter } from '../../data/gameData';
import type { CharacterStatus } from '../../engine/gapAnalysis';
import { href } from '../router';
import { useReducedMotion } from '../hooks';
import { usePointerDepth } from './depth';
import { CharArt, GameImg, Num, STATUS_META, cx } from './primitives';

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
        // En plein écran (« cover »), l'art carte (376 px) serait agrandi 3 à 4 fois : un léger flou évite l'effet pixelisé
        // tant que le portrait n'est pas là (ou si le CDN est bloqué).
        className={cx('absolute inset-0 h-full w-full transition-opacity duration-300 motion-reduce:transition-none', fitClass, fit === 'cover' && 'blur-[3px]', ready ? 'opacity-0' : 'opacity-100')}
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
export function Drawer({
  title,
  onClose,
  children,
  id,
  size = 'md',
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  id?: string;
  /** « lg » : sections de la fiche (contenu en deux colonnes) ; « md » : saisie d'une pièce, critères. */
  size?: 'md' | 'lg';
}) {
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
      <div ref={panelRef} className={cx('absolute inset-y-0 right-0 flex w-full flex-col bg-surface shadow-[var(--shadow)]', size === 'lg' ? 'sm:w-[min(1180px,94vw)]' : 'sm:w-[min(760px,92vw)] 2xl:w-[min(980px,56vw)]')}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 sm:px-6">
          <h2 id={titleId} className="text-[18px] font-semibold tv:text-lead">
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
/**
 * Affiche d'un perso, au format des rangées de télé : l'art seul, sans texte dessus (le nom et le statut
 * s'affichent en grand dans le bandeau quand l'affiche a le focus). Le nom complet et le statut sont dans
 * le nom accessible ; sur téléphone (pas de bandeau qui suit le focus), le nom s'affiche sous l'art.
 * Un mince trait d'avancement, de la couleur du statut, est posé au pied de l'art.
 */
export function PosterCard({
  profileId,
  name,
  status,
  completion,
  autoFocus = false,
  detail,
  showName = false,
}: {
  profileId: string;
  name: string;
  status: CharacterStatus;
  completion: number | null;
  autoFocus?: boolean;
  /** Complément du nom accessible (ex. « Survie dans cette équipe »). */
  detail?: string;
  /** Nom visible sous l'affiche aussi en mode TV (grilles de l'accueil ; les rangées de télé n'en ont pas besoin). */
  showName?: boolean;
}) {
  const pct = status !== 'NO_DATA' && completion !== null ? Math.round(completion * 100) : null;
  const label = [name, STATUS_META[status].label, pct !== null ? `avancement ${pct} %` : null, detail].filter(Boolean).join(', ');
  const ref = useRef<HTMLAnchorElement>(null);
  usePointerDepth(ref);
  // Rareté du perso : la feuille holographique est dorée pour un 5★, violette pour un 4★ (comme les cartes du jeu de cartes à collectionner).
  const rarity = getCharacter(profileId)?.rarity ?? 4;
  return (
    // data-spot : l'accueil suit le perso focalisé ou survolé pour mettre à jour son bandeau.
    <a ref={ref} href={href({ name: 'char', profileId })} data-spot={profileId} data-tv-autofocus={autoFocus || undefined} aria-label={label} onClick={morphToFiche} className="holo-host tv-focus group block rounded-lg">
      <span className="holo-tilt relative block overflow-hidden rounded-lg" data-rarity={rarity === 5 ? '5' : '4'}>
        <CharArt profileId={profileId} width={376} height={512} className="aspect-[3/4] rounded-lg transition-[filter] group-active:brightness-95" />
        {/* Carte de collection : la feuille (couleur de la rareté) et le reflet suivent le pointeur ou s'allument au focus. Décoratif. */}
        <span aria-hidden className="holo-foil" />
        <span aria-hidden className="holo-glare" />
        {pct !== null && (
          <span aria-hidden className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-black/55">
            <span className={cx('block h-full rounded-full', STATUS_META[status].fill)} style={{ width: `${Math.max(4, pct)}%` }} />
          </span>
        )}
      </span>
      <span aria-hidden className={cx('mt-2 block truncate text-[14px] font-medium', showName ? 'tv:text-meta' : 'tv:hidden')}>
        {name}
      </span>
    </a>
  );
}

/**
 * Clic sur une affiche : son image prend le nom de transition de l'art de la fiche (`char-art`), le
 * navigateur anime alors l'affiche jusqu'à sa place dans la vitrine. Un seul élément peut porter ce nom :
 * on le retire d'abord partout. Clic avec modificateur (nouvel onglet) : rien à animer ici.
 */
function morphToFiche(e: ReactMouseEvent<HTMLAnchorElement>) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
  for (const el of document.querySelectorAll<HTMLElement>('[data-vt-morph]')) {
    el.style.removeProperty('view-transition-name');
    delete el.dataset.vtMorph;
  }
  const img = e.currentTarget.querySelector<HTMLElement>('img');
  if (!img) return;
  img.dataset.vtMorph = '';
  img.style.setProperty('view-transition-name', 'char-art');
}

// ------------------------------------------------------------------ Rangée
/**
 * Rangée horizontale (« étagère » des interfaces de télé) : un titre, des éléments qui défilent à
 * l'horizontale au rythme du focus (gauche / droite), haut / bas vers la rangée voisine (navigation
 * spatiale générale). En mode TV, pas de barre de défilement : à la souris, deux flèches apparaissent au survol.
 */
export function Shelf<T>({
  id,
  title,
  count,
  items,
  itemKey,
  renderItem,
  itemClassName = 'w-[clamp(7.5rem,13vh,11rem)]',
}: {
  id: string;
  title: ReactNode;
  count?: number;
  items: readonly T[];
  itemKey: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  itemClassName?: string;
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
  const scrollByPage = (dir: -1 | 1) => listRef.current?.scrollBy({ left: dir * listRef.current.clientWidth * 0.8, behavior: reduced ? 'auto' : 'smooth' });
  const titleId = `${id}-title`;
  const arrow = 'absolute top-1/2 z-10 hidden h-14 w-11 -translate-y-1/2 items-center justify-center rounded-md bg-bg/85 text-[26px] text-ink opacity-0 transition-opacity group-hover/shelf:opacity-100 hover:bg-surface-2 disabled:hidden sm:flex';
  return (
    <section aria-labelledby={titleId} className="group/shelf">
      <h2 id={titleId} className="flex items-baseline gap-2.5 text-meta font-semibold">
        {title}
        {count !== undefined && <Num className="font-normal text-ink-muted">{count}</Num>}
      </h2>
      <div className="relative">
        <button type="button" tabIndex={-1} aria-controls={id} aria-label="Faire défiler vers la gauche" disabled={edges.start} onClick={() => scrollByPage(-1)} className={cx(arrow, 'left-0')}>
          <span aria-hidden>‹</span>
        </button>
        {/* Marge interne : le contour de focus (3 + 3 px) et l'agrandissement de l'affiche ne sont jamais rognés. */}
        <ul id={id} ref={listRef} onScroll={measure} className="tv-scroll -mx-4 flex snap-x gap-[clamp(0.75rem,1.4vw,1.5rem)] overflow-x-auto scroll-px-4 px-4 pt-3 pb-4">
          {items.map((item, i) => (
            <li key={itemKey(item)} className={cx('tv-card shrink-0 snap-start', itemClassName)}>
              {renderItem(item, i)}
            </li>
          ))}
        </ul>
        <button type="button" tabIndex={-1} aria-controls={id} aria-label="Faire défiler vers la droite" disabled={edges.end} onClick={() => scrollByPage(1)} className={cx(arrow, 'right-0')}>
          <span aria-hidden>›</span>
        </button>
      </div>
    </section>
  );
}

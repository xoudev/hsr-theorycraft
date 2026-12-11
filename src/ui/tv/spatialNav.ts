/**
 * Navigation spatiale « télécommande » : les flèches (ou la croix de la manette) déplacent le focus vers
 * l'élément interactif le plus proche dans la direction demandée, comme sur une interface de télé.
 *
 * Deux couches :
 *  - `pickNext` : pure (rectangles en entrée, index en sortie), testée sans navigateur ;
 *  - `moveFocus` : lit le DOM (éléments focusables visibles, portée du dialogue modal ouvert) et applique.
 *
 * Règle de choix : un candidat doit être strictement dans la direction (son centre au-delà du centre de
 * l'élément courant, et pas seulement décalé sur l'autre axe). Score = distance sur l'axe de la
 * direction + 2 × écart sur l'axe orthogonal (0 si les deux se chevauchent) + un léger départage par
 * l'écart des centres. Résultat : on reste dans la même
 * rangée ou colonne tant qu'il y a quelque chose, puis on passe à la plus proche.
 */
export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const cx = (b: Box) => (b.left + b.right) / 2;
const cy = (b: Box) => (b.top + b.bottom) / 2;

/** Score d'un candidat (plus petit = meilleur), ou null s'il n'est pas dans la direction. */
export function directionalScore(from: Box, to: Box, dir: Direction): number | null {
  const horizontal = dir === 'left' || dir === 'right';
  const sign = dir === 'right' || dir === 'down' ? 1 : -1;
  const delta = horizontal ? cx(to) - cx(from) : cy(to) - cy(from);
  if (delta * sign <= 1) return null;

  // Distance entre les bords qui se font face (0 si les boîtes se touchent ou se recouvrent).
  const primary = Math.max(
    0,
    horizontal ? (sign > 0 ? to.left - from.right : from.left - to.right) : sign > 0 ? to.top - from.bottom : from.top - to.bottom,
  );
  // Écart sur l'axe orthogonal : 0 si les projections se chevauchent.
  const overlap = horizontal ? Math.min(from.bottom, to.bottom) - Math.max(from.top, to.top) : Math.min(from.right, to.right) - Math.max(from.left, to.left);
  const secondary = overlap > 0 ? 0 : -overlap;
  // Un candidat qui chevauche l'élément courant sur l'axe de la direction sans le chevaucher sur l'autre
  // est au-dessus / au-dessous (ou à côté), pas devant : c'est l'autre direction (reliques en arc).
  const alongOverlap = horizontal ? Math.min(from.right, to.right) - Math.max(from.left, to.left) : Math.min(from.bottom, to.bottom) - Math.max(from.top, to.top);
  if (alongOverlap > 0 && secondary > 0) return null;
  const centreOffset = horizontal ? Math.abs(cy(to) - cy(from)) : Math.abs(cx(to) - cx(from));
  return primary + 2 * secondary + 0.1 * centreOffset;
}

/** Index du meilleur candidat, ou -1. */
export function pickNext(from: Box, candidates: readonly Box[], dir: Direction): number {
  let best = -1;
  let bestScore = Infinity;
  candidates.forEach((c, i) => {
    const s = directionalScore(from, c, dir);
    if (s !== null && s < bestScore) {
      bestScore = s;
      best = i;
    }
  });
  return best;
}

export const ARROW_TO_DIR: Readonly<Record<string, Direction>> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Portée de la navigation : le dernier dialogue modal ouvert, sinon tout le document. */
export function navScope(doc: Document = document): ParentNode {
  const modals = doc.querySelectorAll<HTMLElement>('[aria-modal="true"]');
  return modals[modals.length - 1] ?? doc;
}

function isNavigable(el: HTMLElement): boolean {
  if (el.tabIndex < 0) return false;
  if (el.closest('[inert], [aria-hidden="true"]')) return false;
  // Éléments réservés à la tabulation (lien d'évitement « Aller au contenu ») : collés en haut à gauche,
  // ils se trouvent sur le chemin des flèches vers la barre de ligne (v7) et y bloqueraient le focus.
  if (el.closest('[data-tv-ignore]')) return false;
  // Les radios d'un groupe n'ont qu'une entrée : celle cochée (comme la tabulation).
  if (el instanceof HTMLInputElement && el.type === 'radio' && !el.checked) {
    const group = el.form ?? el.ownerDocument;
    const checked = el.name ? group.querySelector(`input[type="radio"][name="${CSS.escape(el.name)}"]:checked`) : null;
    if (checked) return false;
  }
  const rects = el.getClientRects();
  if (rects.length === 0) return false;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  // Les radios visuellement masquées (sr-only) restent navigables par leur étiquette.
  return typeof el.checkVisibility === 'function' ? el.checkVisibility({ visibilityProperty: true }) || isSrOnlyRadio(el) : true;
}
const isSrOnlyRadio = (el: HTMLElement) => el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox');

/** Boîte à utiliser pour un élément : une radio masquée prend la boîte de son étiquette. */
function boxOf(el: HTMLElement): Box {
  if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox')) {
    const label = el.closest('label') ?? (el.id ? el.ownerDocument.querySelector<HTMLElement>(`label[for="${CSS.escape(el.id)}"]`) : null);
    if (label) return label.getBoundingClientRect();
  }
  return el.getBoundingClientRect();
}

export function navigableElements(scope: ParentNode = navScope()): HTMLElement[] {
  return [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isNavigable);
}

let recheckTimer: number | undefined;

/** Vrai si l'élément est entièrement visible dans la fenêtre (1 px de tolérance pour les arrondis). */
function fullyInView(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.top >= -1 && r.bottom <= window.innerHeight + 1;
}

/**
 * Donne le focus sans saut de page, puis amène l'élément à l'écran dans son conteneur qui défile.
 * Un défilement doux peut être interrompu par l'appui suivant, et une section qui se révèle (Reveal)
 * ou une image qui se charge peut déplacer la cible pendant le trajet : on revérifie donc une fois
 * le mouvement fini et on recale sans animation si l'élément focalisé déborde encore.
 */
export function focusAndReveal(el: HTMLElement, smooth: boolean): void {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
  if (!smooth) return;
  window.clearTimeout(recheckTimer);
  recheckTimer = window.setTimeout(() => {
    if (document.activeElement === el && el.isConnected && !fullyInView(el)) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    }
  }, 650);
}

/**
 * Déplace le focus dans la direction. Sans focus utile (rien de focalisé, ou hors portée), on le pose sur
 * l'élément marqué `data-tv-autofocus`, sinon sur le premier élément du contenu. Retourne true si le focus a bougé.
 */
export function moveFocus(dir: Direction, { smooth = true } = {}): boolean {
  const scope = navScope();
  const items = navigableElements(scope);
  if (items.length === 0) return false;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const inScope = active && active !== document.body && (scope === document || (scope as HTMLElement).contains(active)) && items.includes(active);
  if (!inScope) {
    const start = (scope as ParentNode).querySelector<HTMLElement>('[data-tv-autofocus]') ?? document.querySelector<HTMLElement>('#contenu [data-tv-autofocus]');
    const target = start && isNavigable(start) ? start : (items.find((el) => el.closest('#contenu')) ?? items[0]);
    if (!target) return false;
    focusAndReveal(target, smooth);
    return true;
  }
  const others = items.filter((el) => el !== active);
  // Barre de ligne fixe en haut (v7) : page défilée, « haut » remonte d'abord dans la page (contenu
  // passé au-dessus de l'écran) ; la barre n'est prise qu'en dernier recours. Start / Retour y mènent directement.
  const content = dir === 'up' && window.scrollY > 0 ? others.filter((el) => !el.closest('[data-tv-bar]')) : others;
  let pool = content;
  let index = pickNext(boxOf(active), pool.map(boxOf), dir);
  if (index < 0 && pool !== others) {
    pool = others;
    index = pickNext(boxOf(active), pool.map(boxOf), dir);
  }
  const next = pool[index];
  if (!next) return false;
  // Entrée dans une zone qui a une porte d'entrée (rail : la rubrique courante), comme sur une télé :
  // on n'atterrit pas sur l'élément le plus proche mais sur celui désigné par `data-tv-entry`.
  const region = next.closest<HTMLElement>('[data-tv-entry]');
  const entry = region && !region.contains(active) ? region.querySelector<HTMLElement>(region.dataset.tvEntry ?? '') : null;
  focusAndReveal(entry && isNavigable(entry) ? entry : next, smooth);
  return true;
}

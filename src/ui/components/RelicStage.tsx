/**
 * Vitrine plein écran de la fiche perso (inspirée des interfaces de télé / IPTV) : l'art en pied du
 * personnage occupe le centre de l'écran, ses six reliques flottent sur les côtés, et rien d'autre.
 *
 * Décision de l'écran : « quelle pièce de ce perso dois-je changer ? ». Chaque relique porte un anneau
 * de qualité (couleur du verdict, longueur = qualité en %) et son verdict en clair ; un clic ou Entrée
 * ouvre la saisie de la pièce.
 *
 * Disposition (écran large) : la scène prend toute la largeur et la hauteur sous l'en-tête. Cavernes à
 * gauche (Tête, Mains, Corps), Pieds et ornements à droite (Pieds, Sphère, Corde), en arc autour du perso.
 * Sur mobile : l'art en haut, puis les deux colonnes côte à côte, donc la même navigation aux flèches.
 *
 * Accessibilité : chaque relique est un vrai <button> avec un nom complet ; l'anneau est décoratif
 * (aria-hidden) puisque le texte dit déjà le verdict et la qualité.
 */
import { useCallback, useLayoutEffect, type KeyboardEvent, type ReactNode } from 'react';
import { SLOT_LABEL_FR, type RelicSlot } from '../../domain/stats';
import type { Relic } from '../../domain/types';
import { characterArtUrl, characterPortraitUrl, setPieceIconUrl } from '../../data/gameData';
import type { RelicScore } from '../../engine/relicScorer';
import { setName } from '../../store/useDerived';
import { shortStat } from '../format';
import { GameImg, Num, StatIcon, VERDICT_META, cx } from './primitives';

/** Colonnes de la scène. L'ordre des lignes est aussi l'ordre des flèches haut / bas. */
export const STAGE_COLUMNS: readonly (readonly RelicSlot[])[] = [
  ['HEAD', 'HAND', 'BODY'],
  ['FOOT', 'NECK', 'OBJECT'],
];
const PLANAR: ReadonlySet<RelicSlot> = new Set(['NECK', 'OBJECT']);

/** Case voisine pour une flèche, ou null au bord (pas de bouclage : on sait toujours où l'on est). */
export function stageNeighbour(slot: RelicSlot, key: string): RelicSlot | null {
  const col = STAGE_COLUMNS.findIndex((c) => c.includes(slot));
  if (col < 0) return null;
  const row = STAGE_COLUMNS[col]!.indexOf(slot);
  const at = (c: number, r: number) => STAGE_COLUMNS[c]?.[r] ?? null;
  switch (key) {
    case 'ArrowUp':
      return at(col, row - 1);
    case 'ArrowDown':
      return at(col, row + 1);
    case 'ArrowLeft':
      return at(col - 1, row);
    case 'ArrowRight':
      return at(col + 1, row);
    default:
      return null;
  }
}

/** Sets réellement portés, avec le nombre de pièces, cavernes et ornements séparés (aucune déduction). */
export function equippedSets(relics: Partial<Record<RelicSlot, Relic>>): { cavern: [string, number][]; planar: [string, number][] } {
  const cavern = new Map<string, number>();
  const planar = new Map<string, number>();
  for (const [slot, r] of Object.entries(relics) as [RelicSlot, Relic | undefined][]) {
    if (!r) continue;
    const m = PLANAR.has(slot) ? planar : cavern;
    m.set(r.setId, (m.get(r.setId) ?? 0) + 1);
  }
  const sorted = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  return { cavern: sorted(cavern), planar: sorted(planar) };
}

/**
 * Largeur de la barre de défilement verticale, exposée en --sbw : la scène « pleine largeur » vaut
 * 100vw moins cette barre, sinon elle déborderait de quelques pixels à l'horizontale.
 */
function useScrollbarWidthVar() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--sbw', `${Math.max(0, window.innerWidth - root.clientWidth)}px`);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
}

/** Anneau de qualité : piste discrète + arc de la couleur du verdict. Décoratif. */
function QualityRing({ pct, tone, dashed }: { pct: number | null; tone: string | null; dashed: boolean }) {
  const r = 46;
  const len = 2 * Math.PI * r;
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
      <circle cx="50" cy="50" r={r} fill="none" strokeWidth="3" className="stroke-line-strong" strokeDasharray={dashed ? '4 5' : undefined} />
      {pct !== null && tone && (
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          stroke="currentColor"
          className={tone}
          strokeDasharray={`${(Math.min(100, Math.max(0, pct)) / 100) * len} ${len}`}
        />
      )}
    </svg>
  );
}

function RelicOrb({
  slot,
  relic,
  score,
  active,
  side,
  onOpen,
}: {
  slot: RelicSlot;
  relic: Relic | undefined;
  score: RelicScore | undefined;
  active: boolean;
  /** Côté de l'écran : sur grand écran, la pièce est tournée vers le perso et le texte vers l'extérieur. */
  side: 'left' | 'right';
  onOpen: (slot: RelicSlot) => void;
}) {
  const label = SLOT_LABEL_FR[slot];
  const verdict = score ? VERDICT_META[score.verdict] : null;
  const pct = score ? Math.round(score.basisPerfection) : null;
  const wrongMain = score?.mainStatStatus === 'wrong';
  const end = side === 'left' && 'lg:justify-end';
  return (
    <button
      type="button"
      data-slot={slot}
      onClick={() => onOpen(slot)}
      aria-expanded={active}
      aria-controls="relic-editor"
      className={cx(
        'group flex w-full min-w-0 items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-surface/60 active:bg-surface/80',
        side === 'left' && 'lg:flex-row-reverse lg:text-right',
        active && 'bg-surface/70 ring-2 ring-accent',
      )}
    >
      <span className="relative flex size-[60px] shrink-0 sm:size-[76px] items-center justify-center lg:size-[clamp(76px,10.5vh,104px)]">
        <QualityRing pct={pct} tone={verdict?.text ?? null} dashed={!relic} />
        <span className="flex size-[78%] items-center justify-center rounded-full bg-bg/80 transition-colors group-hover:bg-surface-2">
          {relic ? (
            <GameImg src={setPieceIconUrl(relic.setId, slot)} width={64} height={64} className="size-[78%]" fallback={<span className="text-[11px] text-ink-faint">{label}</span>} />
          ) : (
            <span aria-hidden className="text-[24px] text-ink-faint">
              +
            </span>
          )}
        </span>
      </span>
      {/* Ombre portée du texte : il passe parfois au-dessus des bords de l'art. */}
      <span className="min-w-0 flex-1 [text-shadow:0_1px_3px_rgb(0_0_0/0.85)]">
        <span className="block text-[12px] text-ink-muted">{label}</span>
        {relic ? (
          <>
            <span className={cx('flex min-w-0 items-center gap-1.5 text-[15px] font-semibold', end, wrongMain && 'text-fail')}>
              <StatIcon stat={relic.main} size={15} />
              <span className="truncate">{shortStat(relic.main)}</span>
            </span>
            <span className="line-clamp-2 text-[12px] text-ink-muted" title={setName(relic.setId)}>
              {setName(relic.setId)} · <Num>+{relic.level}</Num>
            </span>
          </>
        ) : (
          <span className="block text-[15px] font-semibold">Saisir la pièce</span>
        )}
        {verdict && pct !== null && score && (
          <span className={cx('mt-0.5 flex flex-wrap items-baseline gap-x-2 text-[13px] whitespace-nowrap', end)}>
            <span className={cx('font-semibold', verdict.text)}>{verdict.label}</span>
            <Num className="text-ink-muted">
              {pct} %{score.basis === 'projected' && <span className="sr-only"> (projeté au niveau 15)</span>}
            </Num>
          </span>
        )}
        {wrongMain && <span className="block text-[12px] font-medium text-fail">Stat principale à changer</span>}
      </span>
    </button>
  );
}

export function RelicStage({
  profileId,
  relics,
  scores,
  activeSlot,
  onOpen,
  topBar,
  identity,
  status,
}: {
  profileId: string;
  relics: Partial<Record<RelicSlot, Relic>>;
  scores: Partial<Record<RelicSlot, RelicScore>>;
  activeSlot: RelicSlot | null;
  onOpen: (slot: RelicSlot) => void;
  /** Fil d'Ariane et persos voisins, en haut de la scène. */
  topBar: ReactNode;
  /** Nom, Voie, élément, rôle (en bas à gauche). */
  identity: ReactNode;
  /** Statut et avancement (en bas à droite). */
  status: ReactNode;
}) {
  useScrollbarWidthVar();

  // Navigation « télécommande » : les flèches déplacent le focus d'une relique à sa voisine.
  const onKeyDown = useCallback((e: KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const from = e.target instanceof HTMLElement ? (e.target.closest('[data-slot]') as HTMLElement | null) : null;
    const slot = from?.dataset.slot as RelicSlot | undefined;
    if (!slot || !e.key.startsWith('Arrow')) return;
    // Au bord, la flèche ne fait rien plutôt que de changer de perso par surprise.
    e.preventDefault();
    const next = stageNeighbour(slot, e.key);
    if (next) e.currentTarget.querySelector<HTMLElement>(`[data-slot="${next}"]`)?.focus();
  }, []);

  const sets = equippedSets(relics);
  const setLine = (title: string, list: [string, number][]) =>
    list.length > 0 && (
      <p className="min-w-0">
        <span className="block text-[12px] text-ink-muted">{title}</span>
        <span className="block truncate text-[15px] font-semibold">
          {list.map(([id, n], i) => (
            <span key={id}>
              {i > 0 && ' · '}
              {setName(id)} <Num className="font-normal text-ink-muted">({n})</Num>
            </span>
          ))}
        </span>
      </p>
    );

  // Arc : sur grand écran, la ligne du milieu s'écarte du perso, celles du haut et du bas s'en rapprochent.
  const ARC = ['lg:translate-x-[var(--arc)]', '', 'lg:translate-x-[var(--arc)]'];
  const column = (slots: readonly RelicSlot[], side: 'left' | 'right') => (
    <ul
      className={cx('flex min-w-0 flex-col gap-2 lg:gap-[clamp(8px,4vh,48px)]', side === 'left' ? 'lg:[--arc:2.5rem]' : 'lg:[--arc:-2.5rem]')}
      aria-label={side === 'left' ? 'Reliques de caverne : tête, mains, corps' : 'Pieds et ornements planaires'}
    >
      {slots.map((slot, i) => (
        <li key={slot} className={ARC[i]}>
          <RelicOrb slot={slot} relic={relics[slot]} score={scores[slot]} active={activeSlot === slot} side={side} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );

  const portrait = characterPortraitUrl(profileId);
  const preview = characterArtUrl(profileId);

  return (
    <section
      aria-label="Vitrine : le personnage et ses six reliques"
      data-arrow-nav
      onKeyDown={onKeyDown}
      className="stage relative isolate -mt-8 overflow-hidden border-b border-line-strong bg-bg text-ink lg:-mt-10"
      // Pleine largeur : sort du conteneur centré de la page (largeur de la fenêtre moins la barre de défilement).
      style={{ width: 'calc(100vw - var(--sbw, 0px))', marginInline: 'calc(50% - (50vw - var(--sbw, 0px) / 2))' }}
    >
      {/* Ambiance : l'art du perso très flou, dosé et voilé pour que le texte le plus pâle reste lisible (AA, DESIGN.md). */}
      <GameImg src={preview} width={376} height={512} className="absolute inset-0 -z-20 h-full w-full scale-125 object-cover opacity-35 blur-3xl" />
      <div aria-hidden className="absolute inset-0 -z-20 bg-gradient-to-b from-bg/55 via-bg/65 to-bg/90" />

      <div className="mx-auto flex max-w-[1680px] flex-col px-4 sm:px-6 lg:h-[calc(100dvh-65px)] lg:min-h-[680px] lg:px-10">
        <div className="relative z-10 py-2">{topBar}</div>

        {/* Scène : l'art au centre, les reliques sur les côtés. */}
        <div className="relative grid min-h-0 flex-1 grid-cols-2 gap-x-2 gap-y-3 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2.4fr)_minmax(240px,1fr)] lg:gap-x-4">
          <div className="relative col-span-2 aspect-square max-h-[56vh] w-full lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:aspect-auto lg:max-h-none">
            {/* Art en pied : point focal de l'écran, chargé en priorité. Repli sur l'art carte s'il manque. */}
            <GameImg
              src={portrait}
              width={2048}
              height={2048}
              priority
              className="absolute inset-0 h-full w-full object-contain lg:scale-[1.18]"
              fallback={<GameImg src={preview} width={376} height={512} priority className="absolute inset-0 h-full w-full object-contain" />}
            />
          </div>
          <div className="relative z-10 min-w-0 lg:col-start-1 lg:row-start-1 lg:flex lg:flex-col lg:justify-center">{column(STAGE_COLUMNS[0]!, 'left')}</div>
          <div className="relative z-10 min-w-0 lg:col-start-3 lg:row-start-1 lg:flex lg:flex-col lg:justify-center">{column(STAGE_COLUMNS[1]!, 'right')}</div>
        </div>

        {/* Bas de scène : identité, sets portés, avancement. Un voile assure la lecture par-dessus l'art. */}
        <div className="relative z-10 -mx-4 mt-3 bg-gradient-to-t from-bg via-bg/90 to-bg/0 px-4 pt-6 pb-4 sm:-mx-6 sm:px-6 lg:-mx-10 lg:mt-0 lg:px-10">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(260px,340px)] lg:items-end lg:gap-10">
            <div className="min-w-0">{identity}</div>
            <div className="min-w-0 space-y-2">
              {setLine('Set de caverne porté', sets.cavern)}
              {setLine('Ornement planaire porté', sets.planar)}
              {sets.cavern.length === 0 && sets.planar.length === 0 && <p className="text-[14px] text-ink-muted">Aucune relique saisie pour l’instant.</p>}
            </div>
            <div className="min-w-0">{status}</div>
          </div>
          {/* Aide clavier : seulement les raccourcis qui existent vraiment, et seulement sur grand écran. */}
          <p className="mt-4 hidden flex-wrap gap-x-6 gap-y-1 border-t border-line pt-3 text-[13px] text-ink-muted lg:flex">
            <span>
              <kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> <kbd className="kbd">←</kbd> <kbd className="kbd">→</kbd> passer d’une relique à l’autre
            </span>
            <span>
              <kbd className="kbd">Entrée</kbd> modifier la pièce
            </span>
            <span>
              Hors des reliques, <kbd className="kbd">←</kbd> <kbd className="kbd">→</kbd> perso précédent ou suivant
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}

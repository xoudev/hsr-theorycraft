/**
 * Vitrine de la fiche perso (style IPTV) : l'art en pied occupe tout le centre de l'écran, les six
 * reliques flottent sur les côtés, en arc. Rien d'autre : l'identité et les actions sont dans le panneau
 * latéral de la fiche.
 *
 * Décision de l'écran : « quelle pièce de ce perso dois-je changer ? ». Chaque relique porte un anneau
 * de qualité (couleur du verdict, longueur = qualité en %) et son verdict en clair ; valider (clic, Entrée,
 * A) ouvre la saisie de la pièce. La navigation entre pièces est le focus spatial général (flèches, croix).
 *
 * Accessibilité : chaque relique est un vrai <button> avec son texte complet ; l'anneau est décoratif.
 */
import type { RelicSlot } from '../../domain/stats';
import { SLOT_LABEL_FR } from '../../domain/stats';
import type { Relic } from '../../domain/types';
import { setPieceIconUrl } from '../../data/gameData';
import type { RelicScore } from '../../engine/relicScorer';
import { setName } from '../../store/useDerived';
import { shortStat } from '../format';
import { Portrait } from './media';
import { GameImg, Num, StatIcon, VERDICT_META, cx } from './primitives';

/** Colonnes : cavernes à gauche, pieds et ornements planaires à droite. */
const COLUMNS: readonly (readonly RelicSlot[])[] = [
  ['HEAD', 'HAND', 'BODY'],
  ['FOOT', 'NECK', 'OBJECT'],
];
const PLANAR: ReadonlySet<RelicSlot> = new Set(['NECK', 'OBJECT']);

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
  autoFocus,
  onOpen,
}: {
  slot: RelicSlot;
  relic: Relic | undefined;
  score: RelicScore | undefined;
  active: boolean;
  /** Côté de l'écran : en mode TV, la pièce est tournée vers le perso et le texte vers l'extérieur. */
  side: 'left' | 'right';
  autoFocus: boolean;
  onOpen: (slot: RelicSlot) => void;
}) {
  const label = SLOT_LABEL_FR[slot];
  const verdict = score ? VERDICT_META[score.verdict] : null;
  const pct = score ? Math.round(score.basisPerfection) : null;
  const wrongMain = score?.mainStatStatus === 'wrong';
  const end = side === 'left' && 'tv:justify-end';
  return (
    <button
      type="button"
      data-slot={slot}
      data-tv-autofocus={autoFocus || undefined}
      onClick={() => onOpen(slot)}
      aria-haspopup="dialog"
      aria-expanded={active}
      className={cx(
        'tv-card group flex w-full min-w-0 items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-surface/60 active:bg-surface/80',
        side === 'left' && 'tv:flex-row-reverse tv:text-right',
        active && 'bg-surface/70 ring-2 ring-accent',
      )}
    >
      <span className="relative flex size-[60px] shrink-0 items-center justify-center sm:size-[76px] tv:size-[clamp(80px,12vh,124px)]">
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
      {/* En mode TV le texte passe au-dessus de l'art (clair par endroits) : il repose sur une étiquette sombre
          opaque à 80 %, comme l'incrustation d'une télé. Le contraste ne dépend plus de l'image (mesuré). */}
      <span className="min-w-0 flex-1 [text-shadow:0_1px_3px_rgb(0_0_0/0.9)] tv:flex-initial tv:min-w-[12rem] tv:max-w-[17rem] tv:rounded-md tv:bg-bg/80 tv:px-3 tv:py-2">
        <span className="block text-[12px] text-ink-muted tv:text-[13px]">{label}</span>
        {relic ? (
          <>
            <span className={cx('flex min-w-0 items-center gap-1.5 text-[15px] font-semibold tv:text-[17px]', end, wrongMain && 'text-fail')}>
              <StatIcon stat={relic.main} size={16} />
              <span className="truncate">{shortStat(relic.main)}</span>
            </span>
            <span className="line-clamp-2 text-[12px] text-ink-muted tv:text-[13px]" title={setName(relic.setId)}>
              {setName(relic.setId)} · <Num>+{relic.level}</Num>
            </span>
          </>
        ) : (
          <span className="block text-[15px] font-semibold tv:text-[17px]">Saisir la pièce</span>
        )}
        {verdict && pct !== null && score && (
          <span className={cx('mt-0.5 flex flex-wrap items-baseline gap-x-2 text-[13px] whitespace-nowrap tv:text-[14px]', end)}>
            <span className={cx('font-semibold', verdict.text)}>{verdict.label}</span>
            <Num className="text-ink-muted">
              {pct} %{score.basis === 'projected' && <span className="sr-only"> (projeté au niveau 15)</span>}
            </Num>
          </span>
        )}
        {wrongMain && <span className="block text-[12px] font-medium text-fail tv:text-[13px]">Stat principale à changer</span>}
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
}: {
  profileId: string;
  relics: Partial<Record<RelicSlot, Relic>>;
  scores: Partial<Record<RelicSlot, RelicScore>>;
  activeSlot: RelicSlot | null;
  onOpen: (slot: RelicSlot) => void;
}) {
  // Arc : en mode TV, la ligne du milieu s'écarte du perso, celles du haut et du bas s'en rapprochent.
  const ARC = ['tv:translate-x-[var(--arc)]', '', 'tv:translate-x-[var(--arc)]'];
  const column = (slots: readonly RelicSlot[], side: 'left' | 'right') => (
    <ul
      className={cx('flex min-w-0 flex-col gap-2 tv:gap-[clamp(10px,5vh,56px)]', side === 'left' ? 'tv:[--arc:3rem]' : 'tv:[--arc:-3rem]')}
      aria-label={side === 'left' ? 'Reliques de caverne : tête, mains, corps' : 'Pieds et ornements planaires'}
    >
      {slots.map((slot, i) => (
        <li key={slot} className={ARC[i]}>
          <RelicOrb slot={slot} relic={relics[slot]} score={scores[slot]} active={activeSlot === slot} side={side} autoFocus={slot === 'HEAD'} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-label="Vitrine : le personnage et ses six reliques" className="relative isolate tv:h-full">
      {/* Art en pied : point focal de l'écran, aussi grand que la scène le permet (il déborde sous les reliques). */}
      <div className="relative mx-auto aspect-square w-full max-w-[560px] tv:absolute tv:top-1/2 tv:left-1/2 tv:-z-10 tv:mx-0 tv:h-[118%] tv:w-auto tv:max-w-none tv:-translate-x-1/2 tv:-translate-y-1/2">
        <Portrait profileId={profileId} priority className="absolute inset-0" />
      </div>
      {/* Voiles latéraux : assombrissent les bords de l'art sous le texte des reliques (contraste AA mesuré). */}
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 -z-10 hidden w-[34%] bg-gradient-to-r from-bg/90 via-bg/55 to-transparent tv:block" />
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-[34%] bg-gradient-to-l from-bg/90 via-bg/55 to-transparent tv:block" />

      <div className="mt-3 grid grid-cols-2 gap-x-2 gap-y-3 tv:mt-0 tv:h-full tv:grid-cols-[minmax(290px,1fr)_minmax(0,1.1fr)_minmax(290px,1fr)] tv:items-center tv:gap-x-4 tv:px-6 xl:tv:px-10">
        <div className="min-w-0 tv:col-start-1">{column(COLUMNS[0]!, 'left')}</div>
        <div className="min-w-0 tv:col-start-3">{column(COLUMNS[1]!, 'right')}</div>
      </div>
    </section>
  );
}

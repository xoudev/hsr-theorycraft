/**
 * Les six reliques de la fiche perso (v5, vitrine) : en arc de part et d'autre de l'art en pied, comme
 * sur l'écran d'équipement du jeu. Pièces de caverne à gauche (Tête, Mains, Corps), Pieds et ornements
 * planaires à droite. Décision : « quelle pièce de ce perso dois-je changer ? ». Chaque relique porte un
 * anneau de qualité (couleur du verdict, longueur = qualité en %) et son verdict en clair ; valider
 * (clic, Entrée, A) ouvre la saisie de la pièce dans un panneau. Navigation : focus spatial général.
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
import type { CSSProperties } from 'react';
import { GameImg, Num, StatIcon, VERDICT_META, cx } from './primitives';

/** Ordre du jeu, coupé en deux arcs : trois pièces à gauche de l'art, trois à droite. */
const LEFT: readonly RelicSlot[] = ['HEAD', 'HAND', 'BODY'];
const RIGHT: readonly RelicSlot[] = ['FOOT', 'NECK', 'OBJECT'];
/**
 * Décalage horizontal de chaque pièce vers l'art (mode TV) : celles du milieu restent au bord, celles du
 * haut et du bas se rapprochent, ce qui dessine un arc autour du perso (même courbe que l'orbite tracée derrière).
 */
const ARC_LEFT = ['tv:translate-x-[3.5vw]', 'tv:translate-x-0', 'tv:translate-x-[3.5vw]'] as const;
const ARC_RIGHT = ['tv:-translate-x-[3.5vw]', 'tv:translate-x-0', 'tv:-translate-x-[3.5vw]'] as const;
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

function RelicTile({
  slot,
  relic,
  score,
  active,
  onOpen,
  mirrored,
}: {
  slot: RelicSlot;
  relic: Relic | undefined;
  score: RelicScore | undefined;
  active: boolean;
  onOpen: (slot: RelicSlot) => void;
  /** Côté gauche en mode TV : l'anneau passe à droite, face au perso, et le texte s'aligne sur lui. */
  mirrored: boolean;
}) {
  const label = SLOT_LABEL_FR[slot];
  const verdict = score ? VERDICT_META[score.verdict] : null;
  const pct = score ? Math.round(score.basisPerfection) : null;
  const wrongMain = score?.mainStatStatus === 'wrong';
  return (
    <button
      type="button"
      data-slot={slot}
      onClick={() => onOpen(slot)}
      aria-haspopup="dialog"
      aria-expanded={active}
      // Étiquette sombre opaque à 85 % : le texte passe par-dessus l'art, le contraste ne dépend plus de l'image (mesuré).
      className={cx(
        'tv-card group flex w-full min-w-0 items-center gap-[clamp(0.75rem,1.2vw,1.25rem)] rounded-xl bg-bg/85 p-[clamp(0.5rem,1vh,0.875rem)] text-left transition-colors hover:bg-surface-2 active:bg-surface-3',
        mirrored && 'tv:flex-row-reverse tv:text-right',
        active && 'ring-2 ring-accent',
      )}
    >
      <span className="relative flex size-[clamp(3.5rem,8.6vh,6.25rem)] shrink-0 items-center justify-center">
        <QualityRing pct={pct} tone={verdict?.text ?? null} dashed={!relic} />
        <span className="flex size-[78%] items-center justify-center rounded-full bg-surface-2">
          {relic ? (
            <GameImg src={setPieceIconUrl(relic.setId, slot)} width={64} height={64} className="size-[80%]" fallback={<span className="text-[11px] text-ink-faint">{label}</span>} />
          ) : (
            <span aria-hidden className="text-[24px] text-ink-faint">
              +
            </span>
          )}
        </span>
      </span>
      <span className="min-w-0 flex-1 leading-snug">
        <span className={cx('flex items-baseline justify-between gap-2', mirrored && 'tv:flex-row-reverse')}>
          <span className="text-[0.9375rem] text-ink-muted tv:text-meta">{label}</span>
          {verdict && pct !== null && score && (
            <span className="text-[0.9375rem] whitespace-nowrap tv:text-meta">
              <span className={cx('font-semibold', verdict.text)}>{verdict.label}</span>{' '}
              <Num className="text-ink-muted">
                {pct} %{score.basis === 'projected' && <span className="sr-only"> (projeté au niveau 15)</span>}
              </Num>
            </span>
          )}
        </span>
        {relic ? (
          <>
            <span className={cx('flex min-w-0 items-center gap-1.5 text-[1.0625rem] font-semibold tv:text-lead', mirrored && 'tv:justify-end', wrongMain && 'text-fail')}>
              <StatIcon stat={relic.main} size={18} />
              <span className="truncate">{shortStat(relic.main)}</span>
            </span>
            <span className="block truncate text-[0.875rem] text-ink-muted" title={setName(relic.setId)}>
              {wrongMain ? 'Stat principale à changer' : setName(relic.setId)} · <Num>+{relic.level}</Num>
            </span>
          </>
        ) : (
          <span className="block text-[1.0625rem] font-semibold tv:text-lead">Saisir la pièce</span>
        )}
      </span>
    </button>
  );
}

/**
 * Les deux arcs de reliques. En mode TV, la section occupe toute la largeur de la vitrine : un arc à
 * gauche, un à droite, l'art du perso au milieu (placé par la fiche). Sur téléphone, une simple liste.
 * Les pièces arrivent l'une après l'autre au premier affichage (`.orbit-node`, coupé en mouvement réduit).
 */
export function RelicOrbit({
  relics,
  scores,
  activeSlot,
  onOpen,
  className,
}: {
  relics: Partial<Record<RelicSlot, Relic>>;
  scores: Partial<Record<RelicSlot, RelicScore>>;
  activeSlot: RelicSlot | null;
  onOpen: (slot: RelicSlot) => void;
  className?: string;
}) {
  const arc = (slots: readonly RelicSlot[], side: 'left' | 'right', offset: number) => (
    <ul className="grid gap-2 tv:w-[clamp(16rem,20vw,24rem)] tv:gap-[2.4vh]">
      {slots.map((slot, i) => (
        <li
          key={slot}
          className={cx('orbit-node', (side === 'left' ? ARC_LEFT : ARC_RIGHT)[i])}
          style={{ '--node-delay': `${260 + (offset + i) * 90}ms` } as CSSProperties}
        >
          <RelicTile slot={slot} relic={relics[slot]} score={scores[slot]} active={activeSlot === slot} onOpen={onOpen} mirrored={side === 'left'} />
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-labelledby="relics-orbit-title" className={cx('min-w-0', className)}>
      <h2 id="relics-orbit-title" className="mb-3 text-meta font-semibold tv:sr-only">
        Reliques
      </h2>
      <div className="grid gap-2 sm:grid-cols-2 tv:flex tv:items-center tv:justify-between">
        {arc(LEFT, 'left', 0)}
        {arc(RIGHT, 'right', 3)}
      </div>
    </section>
  );
}

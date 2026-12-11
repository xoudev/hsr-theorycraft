/**
 * Les six reliques de la fiche perso (v7) : le plan de ligne du perso. Chaque pièce est une station de la
 * ligne, dans l'ordre du jeu (Tête, Mains, Corps, Pieds, puis Sphère, Corde) ; la ligne prend la couleur de
 * l'élément du perso (éclaircie si besoin pour rester visible sur la nuit, voir ui/color.ts). Les quatre
 * pièces de Caverne et les deux ornements Planaires sont deux familles de sets du jeu : une
 * correspondance en tirets les relie, et chaque segment porte au-dessus les sets réellement portés.
 *
 * Décision : « quelle pièce de ce perso dois-je changer ? ». Chaque station dit sa stat principale, son
 * verdict en clair (couleur + mot) et sa qualité en %. Valider (clic, Entrée, A) ouvre la saisie de la pièce.
 * Accessibilité : chaque station est un vrai <button> avec son texte complet ; la ligne est décorative.
 */
import type { CSSProperties } from 'react';
import { RELIC_SLOTS, SLOT_LABEL_FR, type RelicSlot } from '../../domain/stats';
import type { Relic } from '../../domain/types';
import { setPieceIconUrl } from '../../data/gameData';
import type { RelicScore } from '../../engine/relicScorer';
import { setName } from '../../store/useDerived';
import { shortStat } from '../format';
import { GameImg, Num, SEP, StatIcon, VERDICT_META, cx } from './primitives';

const PLANAR: ReadonlySet<RelicSlot> = new Set(['NECK', 'OBJECT']);
/** Pas d'animation de la ligne : une station toutes les 110 ms, ses deux demi-segments entre-temps. */
const STOP_MS = 110;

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

/** Une station : le rond de la ligne (icône de la pièce), puis ce qu'il faut savoir d'elle. */
function RelicStop({ slot, relic, score, active, onOpen }: { slot: RelicSlot; relic: Relic | undefined; score: RelicScore | undefined; active: boolean; onOpen: (slot: RelicSlot) => void }) {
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
      className="tv-focus group relative flex w-full min-w-0 items-start gap-4 rounded-lg py-3 pr-2 text-left tv:flex-col tv:items-center tv:gap-3 tv:px-2 tv:py-0 tv:text-center"
    >
      {/* Station : anneau de la couleur de la ligne, l'icône de la pièce dedans. Station vide : anneau en tirets.
          Pièce ouverte dans le panneau : anneau rouge Express (« vous êtes ici », comme la barre de navigation). */}
      <span
        className={cx(
          'relative z-10 flex size-[var(--stop)] shrink-0 items-center justify-center rounded-full border-[5px] bg-bg transition-transform duration-200 group-hover:scale-105 group-active:scale-95',
          relic ? 'border-[var(--line-color)]' : 'border-dashed border-[var(--line-color)]',
          active && 'ring-4 ring-accent ring-offset-2 ring-offset-bg',
        )}
      >
        {relic ? (
          <GameImg src={setPieceIconUrl(relic.setId, slot)} width={64} height={64} className="size-[74%]" fallback={<span className="text-[11px] text-ink-faint">{label}</span>} />
        ) : (
          <span aria-hidden className="text-[1.5rem] leading-none text-ink-muted">
            +
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1 leading-snug tv:w-full">
        <span className="sign block text-[0.9375rem] text-ink-muted tv:text-meta">{label}</span>
        {relic ? (
          <>
            <span className={cx('flex min-w-0 items-center gap-1.5 text-[1.0625rem] font-bold tv:justify-center tv:text-lead', wrongMain && 'text-fail')}>
              <StatIcon stat={relic.main} size={18} />
              <span className="truncate">{shortStat(relic.main)}</span>
            </span>
            {verdict && pct !== null && score && (
              <span className="flex items-center gap-1.5 text-[0.9375rem] whitespace-nowrap tv:justify-center tv:text-meta">
                <span aria-hidden className={cx('size-2.5 shrink-0 rounded-[1px]', verdict.fill)} />
                <span className={cx('font-bold', verdict.text)}>{verdict.label}</span>
                <Num className="text-ink-muted">
                  {pct} %{score.basis === 'projected' && <span className="sr-only"> (projeté au niveau 15)</span>}
                </Num>
              </span>
            )}
            <span className="block truncate text-[0.875rem] text-ink-muted" title={setName(relic.setId)}>
              {wrongMain ? 'Stat principale à changer' : setName(relic.setId)}
              {SEP}
              <Num>+{relic.level}</Num>
            </span>
          </>
        ) : (
          <span className="block text-[1.0625rem] font-bold tv:text-lead">Saisir la pièce</span>
        )}
      </span>
    </button>
  );
}

/**
 * Le plan de ligne. Téléphone : la ligne descend, une station par rangée. Mode TV : la ligne traverse la
 * vitrine de gauche à droite, les deux familles de sets nommées au-dessus de leur segment.
 */
export function RelicLine({
  relics,
  scores,
  activeSlot,
  onOpen,
  lineColor,
  className,
}: {
  relics: Partial<Record<RelicSlot, Relic>>;
  scores: Partial<Record<RelicSlot, RelicScore>>;
  activeSlot: RelicSlot | null;
  onOpen: (slot: RelicSlot) => void;
  /** Couleur de la ligne : l'élément du perso, lisible sur la nuit (lineColor de ui/color.ts). */
  lineColor: string;
  className?: string;
}) {
  const worn = equippedSets(relics);
  const wornText = (list: [string, number][]) => (list.length === 0 ? 'aucun set porté' : list.map(([id, n]) => `${setName(id)} (${n})`).join(SEP));
  const count = Object.values(relics).filter(Boolean).length;
  return (
    <section aria-labelledby="relics-line-title" className={cx('metro min-w-0', className)} style={{ '--line-color': lineColor } as CSSProperties}>
      <h2 id="relics-line-title" className="sign mb-2 flex items-baseline gap-3 text-meta text-ink tv:sr-only">
        Ligne des reliques <Num className="text-ink-muted">{count}/6</Num>
      </h2>
      {/* Familles de sets au-dessus de leur segment (TV) : les sets réellement portés, comptés pièce par pièce. */}
      <div className="mb-5 hidden grid-cols-6 gap-0 tv:grid">
        <p className="col-span-4 truncate border-b-2 border-line-strong pr-6 pb-1.5 text-meta">
          <span className="sign mr-3 text-ink">Caverne</span>
          <span className="text-ink-muted">{wornText(worn.cavern)}</span>
        </p>
        <p className="col-span-2 truncate border-b-2 border-dashed border-line-strong pl-6 pb-1.5 text-meta">
          <span className="sign mr-3 text-ink">Planaire</span>
          <span className="text-ink-muted">{wornText(worn.planar)}</span>
        </p>
      </div>
      <ul className="grid tv:grid-cols-6">
        {RELIC_SLOTS.map((slot, i) => {
          const first = i === 0;
          const last = i === RELIC_SLOTS.length - 1;
          // Correspondance : la moitié après Pieds et la moitié avant Sphère sont en tirets.
          const linkAfter = slot === 'FOOT';
          const linkBefore = slot === 'NECK';
          const t = 150 + i * STOP_MS;
          return (
            <li key={slot} className="metro-stop relative" style={{ '--stop-delay': `${t}ms` } as CSSProperties}>
              {!first && <span aria-hidden data-half="a" data-link={linkBefore || undefined} className="metro-seg" style={{ '--seg-delay': `${t - STOP_MS / 2}ms` } as CSSProperties} />}
              {!last && <span aria-hidden data-half="b" data-link={linkAfter || undefined} className="metro-seg" style={{ '--seg-delay': `${t}ms` } as CSSProperties} />}
              <RelicStop slot={slot} relic={relics[slot]} score={scores[slot]} active={activeSlot === slot} onOpen={onOpen} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Vitrine de la fiche perso (inspirée des interfaces de télé / IPTV) : le personnage au centre, ses six
 * reliques autour, sur une scène sombre dont l'ambiance vient de l'art du perso lui-même.
 *
 * Décision de l'écran : « quelle pièce de ce perso dois-je changer ? ». Chaque tuile répond par un
 * verdict en clair et une jauge ; un clic (ou Entrée) ouvre la saisie de la pièce.
 *
 * Disposition : cavernes à gauche (Tête, Mains, Corps), planaires et pieds à droite (Pieds, Sphère, Corde).
 * Sur mobile, l'art passe au-dessus et les deux colonnes restent côte à côte : la navigation aux flèches
 * (haut / bas dans une colonne, gauche / droite entre colonnes) est donc la même sur tous les écrans.
 *
 * Accessibilité : chaque tuile est un vrai <button> avec un nom complet (emplacement, pièce, verdict,
 * qualité) ; la jauge dessinée dans la tuile est décorative (aria-hidden) puisque le texte la dit déjà.
 */
import { useCallback, type KeyboardEvent, type ReactNode } from 'react';
import { SLOT_LABEL_FR, type RelicSlot } from '../../domain/stats';
import type { Relic } from '../../domain/types';
import { setPieceIconUrl } from '../../data/gameData';
import type { RelicScore } from '../../engine/relicScorer';
import { setName } from '../../store/useDerived';
import { shortStat } from '../format';
import { CharArt, GameImg, Num, StatIcon, VERDICT_META, cx } from './primitives';
import { Stage } from './media';

/** Colonnes de la scène. L'ordre des lignes est aussi l'ordre des flèches haut / bas. */
export const STAGE_COLUMNS: readonly (readonly RelicSlot[])[] = [
  ['HEAD', 'HAND', 'BODY'],
  ['FOOT', 'NECK', 'OBJECT'],
];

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

function RelicTile({
  slot,
  relic,
  score,
  ticks,
  active,
  onOpen,
}: {
  slot: RelicSlot;
  relic: Relic | undefined;
  score: RelicScore | undefined;
  ticks: readonly number[];
  active: boolean;
  onOpen: (slot: RelicSlot) => void;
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
      aria-expanded={active}
      aria-controls="relic-editor"
      className={cx(
        'flex w-full min-w-0 flex-col gap-2 rounded-md border p-3 text-left transition-colors',
        relic ? 'bg-surface/90 hover:bg-surface-2' : 'border-dashed bg-surface/60 hover:bg-surface-2',
        active ? 'border-accent' : relic ? 'border-line-strong hover:border-ink-faint' : 'border-line-strong',
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm bg-surface-2">
          {relic ? (
            <GameImg src={setPieceIconUrl(relic.setId, slot)} width={40} height={40} fallback={<span className="text-[11px] text-ink-faint">{label}</span>} />
          ) : (
            <span aria-hidden className="text-[20px] text-ink-faint">
              +
            </span>
          )}
        </span>
        <span className="min-w-0">
          <span className="block text-[12px] text-ink-faint">{label}</span>
          {relic ? (
            <span className={cx('flex min-w-0 items-center gap-1.5 text-[14px] font-medium', wrongMain && 'text-fail')}>
              <StatIcon stat={relic.main} size={14} />
              <span className="truncate">{shortStat(relic.main)}</span>
            </span>
          ) : (
            <span className="block text-[14px] font-medium">Saisir la pièce</span>
          )}
        </span>
      </span>

      {relic && (
        <span className="block truncate text-[12px] text-ink-muted" title={setName(relic.setId)}>
          {setName(relic.setId)} · <Num>niv. {relic.level}</Num>
        </span>
      )}

      {verdict && pct !== null && score && (
        <>
          <span className="flex items-baseline justify-between gap-2 text-[13px]">
            <span className={cx('inline-flex items-center gap-1.5 font-semibold', verdict.text)}>
              <span aria-hidden className={cx('h-2 w-2 rounded-full', verdict.fill)} />
              {verdict.label}
            </span>
            <Num className="text-ink-muted">
              {pct} %{score.basis === 'projected' && <span className="sr-only"> (projeté au niveau 15)</span>}
            </Num>
          </span>
          {/* Jauge décorative : le verdict et le pourcentage au-dessus portent l'information. */}
          <span aria-hidden className="rail block">
            <span className={cx('rail-fill block', verdict.fill)} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
            {ticks.map((t) => (
              <span key={t} className="rail-tick block" style={{ left: `${t * 100}%` }} />
            ))}
          </span>
          {wrongMain && <span className="text-[12px] text-fail">Stat principale à changer</span>}
        </>
      )}
    </button>
  );
}

export function RelicStage({
  profileId,
  relics,
  scores,
  ticks,
  activeSlot,
  onOpen,
  children,
}: {
  profileId: string;
  relics: Partial<Record<RelicSlot, Relic>>;
  scores: Partial<Record<RelicSlot, RelicScore>>;
  ticks: readonly number[];
  activeSlot: RelicSlot | null;
  onOpen: (slot: RelicSlot) => void;
  /** Bloc d'identité sous l'art (nom, Voie, statut). */
  children: ReactNode;
}) {
  // Navigation « télécommande » : les flèches déplacent le focus d'une tuile à sa voisine.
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

  const column = (slots: readonly RelicSlot[], position: string) => (
    <ul className={cx('flex min-w-0 flex-col gap-3', position)}>
      {slots.map((slot) => (
        <li key={slot}>
          <RelicTile slot={slot} relic={relics[slot]} score={scores[slot]} ticks={ticks} active={activeSlot === slot} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );

  return (
    <Stage aria-label="Vitrine : le personnage et ses six reliques" data-arrow-nav onKeyDown={onKeyDown} backdropProfileId={profileId}>
      <div className="grid grid-cols-2 gap-3 p-4 sm:gap-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(260px,340px)_minmax(0,1fr)] lg:items-center lg:gap-8 lg:p-8">
        <div className="col-span-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1">
          <CharArt profileId={profileId} width={376} height={512} priority className="mx-auto aspect-[3/4] w-full max-w-[240px] rounded-lg lg:max-w-none" />
          <div className="mt-5 text-center">{children}</div>
        </div>
        {column(STAGE_COLUMNS[0]!, 'lg:col-start-1 lg:row-start-1')}
        {column(STAGE_COLUMNS[1]!, 'lg:col-start-3 lg:row-start-1')}
      </div>
    </Stage>
  );
}

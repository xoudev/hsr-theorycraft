/**
 * Verdict d'une relique : d'abord le mot (« Bonne ») et une phrase, puis le détail chiffré replié.
 * Le vocabulaire technique (perfection, rolls pondérés) n'apparaît que dans « Voir le calcul ».
 */
import type { MainStatStatus, RelicScore, SetStatus } from '../../engine/relicScorer';
import { fmtStatValue, shortStat } from '../format';
import { Explain, Num, VERDICT_META, VerdictTag, cx } from './primitives';

export function NegativeBanner({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  return (
    <div role="alert" className="rounded-md border border-fail/40 px-4 py-3 text-[14px] text-fail">
      {[...new Set(messages)].map((m) => (
        <p key={m}>{m}</p>
      ))}
    </div>
  );
}

const MAIN_LABEL: Record<MainStatStatus, string> = { ok: 'conforme', wrong: 'à changer', fixed: 'fixe sur cet emplacement', unknown: 'pas de conseil pour ce perso' };
const SET_LABEL: Record<SetStatus, string> = { ok: 'conseillé', 'off-set': 'hors des sets conseillés', unknown: 'pas de set connu pour ce perso' };

export function RelicScoreView({ score, compact = false }: { score: RelicScore; compact?: boolean }) {
  // Les raisons du moteur sont : stat principale, set, stats à éviter. Les deux dernières sont déjà affichées ailleurs.
  const mainReason = score.reasons.find((r) => r.startsWith('Stat principale'));
  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <VerdictTag verdict={score.verdict} className="text-[17px]" />
          <span className="text-[14px] text-ink-muted">
            Qualité <Num className="font-semibold text-ink">{score.basisPerfection.toFixed(0)} %</Num>
            {score.basis === 'projected' && ' (projetée au niveau 15)'}
          </span>
        </div>
        <p className="mt-1 text-[14px] text-ink-muted">{VERDICT_META[score.verdict].help}</p>
      </div>
      <NegativeBanner messages={score.negativeHits.map((r) => r.message)} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[14px]">
        <dt className="text-ink-muted">Stat principale</dt>
        {/* Mauvaise stat principale : la raison du moteur nomme les stats attendues, plus utile que « à changer ». */}
        <dd className={cx(score.mainStatStatus === 'wrong' && 'font-medium text-fail')}>{(score.mainStatStatus === 'wrong' && mainReason?.replace(/^Stat principale /, '')) || MAIN_LABEL[score.mainStatStatus]}</dd>
        <dt className="text-ink-muted">Set</dt>
        <dd className={cx(score.setStatus === 'off-set' && 'font-medium text-warn')}>{SET_LABEL[score.setStatus]}</dd>
        {score.projection && (
          <>
            <dt className="text-ink-muted">Au niveau 15</dt>
            <dd>
              <Num>{score.projection.expected.toFixed(0)} %</Num> en moyenne, <Num>{score.projection.best.toFixed(0)} %</Num> au mieux (
              <Num>{score.projection.remainingUpgrades}</Num> améliorations restantes)
            </dd>
          </>
        )}
      </dl>
      {!compact && score.lines.length > 0 && (
        <Explain summary="Voir le calcul">
          <p>
            Chaque sous-stat est convertie en nombre d’améliorations (valeur divisée par le meilleur tirage possible), multiplié par son importance pour ce perso. La qualité
            est le total obtenu, rapporté au maximum théorique.
          </p>
          <div className="overflow-x-auto">
            <table className="mt-2 w-full min-w-[360px] text-[13px]">
              <thead>
                <tr className="text-left text-ink-faint">
                  <th className="py-1 font-medium">Sous-stat</th>
                  <th className="py-1 text-right font-medium">Valeur</th>
                  <th className="py-1 text-right font-medium">Améliorations</th>
                  <th className="py-1 text-right font-medium">Importance</th>
                  <th className="py-1 text-right font-medium">Points</th>
                </tr>
              </thead>
              <tbody>
                {score.lines.map((l) => (
                  <tr key={l.stat} className={cx('border-t border-line text-ink', l.forbidden && 'text-fail')}>
                    <td className="py-1">{shortStat(l.stat)}</td>
                    <td className="py-1 text-right">
                      <Num>{fmtStatValue(l.stat, l.value)}</Num>
                    </td>
                    <td className="py-1 text-right">
                      <Num>{l.rollEquivalent.toFixed(2)}</Num>
                    </td>
                    <td className="py-1 text-right">
                      <Num>{l.weight.toFixed(2)}</Num>
                    </td>
                    <td className="py-1 text-right">
                      <Num>{l.weighted.toFixed(2)}</Num>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Total <Num className="text-ink">{score.weightedRolls.toFixed(2)}</Num> sur <Num>{score.maxWeightedRolls.toFixed(2)}</Num> possibles, qualité actuelle{' '}
            <Num className="text-ink">{score.perfection.toFixed(1)} %</Num>
            {score.malus > 0 && (
              <>
                , pénalité pour stat à éviter <Num className="text-fail">−{score.malus.toFixed(2)}</Num>
              </>
            )}
            .
          </p>
        </Explain>
      )}
    </div>
  );
}

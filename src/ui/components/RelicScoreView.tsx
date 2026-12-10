import type { RelicScore } from '../../engine/relicScorer';
import { fmtPct, fmtStatValue, shortStat } from '../format';
import { Num, VerdictTag, cx } from './primitives';

export function NegativeBanner({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  return (
    <div role="alert" className="rounded-sm border border-garbage/50 bg-garbage/10 px-3 py-2 text-[13px] text-garbage-ink">
      {[...new Set(messages)].map((m) => (
        <p key={m}>{m}</p>
      ))}
    </div>
  );
}

export function RelicScoreView({ score, compact = false }: { score: RelicScore; compact?: boolean }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <VerdictTag verdict={score.verdict} />
        <span className="text-ink-muted">
          Perfection <Num className="text-ink">{fmtPct(score.perfection)}</Num>
        </span>
        <span className="text-ink-muted">
          Rolls pondérés <Num className="text-ink">{score.weightedRolls.toFixed(2)}</Num>
          <Num className="text-ink-faint"> / {score.maxWeightedRolls.toFixed(2)}</Num>
        </span>
        {score.projection && (
          <span className="text-ink-muted" title="Projection à +15 : espérance (rolls mid équirépartis) et meilleur cas (tout sur la meilleure ligne, roll high).">
            Projection +15 <Num className="text-ink">{fmtPct(score.projection.expected)}</Num>
            <Num className="text-ink-faint"> (max {fmtPct(score.projection.best)}, {score.projection.remainingUpgrades} amélio.)</Num>
          </span>
        )}
        {score.malus > 0 && (
          <span className="text-garbage-ink">
            Malus <Num>−{score.malus.toFixed(2)}</Num>
          </span>
        )}
      </div>
      <NegativeBanner messages={score.negativeHits.map((r) => r.message)} />
      {score.reasons.filter((r) => !score.negativeHits.some((n) => n.message === r)).length > 0 && (
        <ul className="space-y-0.5 text-[13px] text-garbage-ink">
          {score.reasons
            .filter((r) => !score.negativeHits.some((n) => n.message === r))
            .map((r) => (
              <li key={r}>{r}</li>
            ))}
        </ul>
      )}
      {!compact && score.lines.length > 0 && (
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11px] text-ink-faint">
              <th className="py-1 font-medium">Sous-stat</th>
              <th className="py-1 text-right font-medium">Valeur</th>
              <th className="py-1 text-right font-medium">Rolls (÷ high)</th>
              <th className="py-1 text-right font-medium">Poids</th>
              <th className="py-1 text-right font-medium">Pondéré</th>
            </tr>
          </thead>
          <tbody>
            {score.lines.map((l) => (
              <tr key={l.stat} className={cx('border-t border-line', l.forbidden && 'text-garbage-ink')}>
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
      )}
      <p className="text-[11px] text-ink-faint">
        Verdict basé sur {score.basis === 'current' ? 'la perfection actuelle (+15)' : 'l\'espérance à +15'}. Main stat : {score.mainStatStatus === 'ok' ? 'conforme' : score.mainStatStatus === 'wrong' ? 'NON conforme' : score.mainStatStatus === 'fixed' ? 'fixe' : 'non définie pour ce perso'} · Set :{' '}
        {score.setStatus === 'ok' ? 'conforme' : score.setStatus === 'off-set' ? 'non retenu' : 'non vérifié (aucune donnée de set)'}
      </p>
    </div>
  );
}

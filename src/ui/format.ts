import { PERCENT_STATS, STAT_SHORT_FR, type RelicStatKey } from '../domain/stats';

export function fmtStatValue(stat: RelicStatKey, value: number): string {
  if (PERCENT_STATS.has(stat)) return `${value.toFixed(1)}%`;
  if (stat === 'SpeedDelta') return value.toFixed(1);
  return value.toFixed(0);
}
export const shortStat = (s: RelicStatKey): string => STAT_SHORT_FR[s];
export const fmtPct = (n: number): string => `${n.toFixed(1)}%`;

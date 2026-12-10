/**
 * Gap Analysis : paliers (deltas exacts), traces, pièces faibles, sets incomplets
 * -> To-Do priorisée : alertes bloquantes > traces P1 > pièces faibles > paliers > farm.
 */
import { CHAR_STAT_META, RELIC_SLOTS, SLOT_LABEL_FR, STAT_SHORT_FR, type RelicSlot } from '../domain/stats';
import type { CharacterState, Relic, SetOption, Threshold, TracePriority, TraceKey } from '../domain/types';
import type { RollTable } from '../data/gameData';
import type { ResolvedBuild } from './buildResolver';
import { DEFAULT_VERDICT_THRESHOLDS, scoreRelic, targetFromBuild, type RelicScore, type VerdictThresholds } from './relicScorer';

// ------------------------------------------------------------------ Paliers
export type ThresholdStatus = 'ok' | 'fail' | 'unknown' | 'in-combat';

export interface ThresholdCheck {
  threshold: Threshold;
  current: number | undefined;
  status: ThresholdStatus;
  /** Écart signé vers la contrainte : négatif = manque (min), positif = excès (max). */
  delta: number | undefined;
  /** Progression 0..1 pour la barre. */
  progress: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const r1 = (n: number) => Math.round(n * 10) / 10;

export function checkThreshold(t: Threshold, current: number | undefined): ThresholdCheck {
  if (t.context === 'ic') return { threshold: t, current, status: 'in-combat', delta: undefined, progress: 0 };
  if (current === undefined) return { threshold: t, current, status: 'unknown', delta: undefined, progress: 0 };
  let ok = true;
  let delta: number | undefined;
  let progress = 1;
  if (t.min !== undefined && current < t.min) {
    ok = false;
    delta = r1(current - t.min);
    progress = t.min > 0 ? clamp01(current / t.min) : 0;
  }
  if (t.max !== undefined) {
    const over = t.strictMax ? current >= t.max : current > t.max;
    if (over) {
      ok = false;
      delta = r1(current - t.max);
      progress = current > 0 ? clamp01(t.max / current) : 0;
    }
  }
  if (ok) delta = t.min !== undefined ? r1(current - t.min) : t.max !== undefined ? r1(current - t.max) : 0;
  return { threshold: t, current, status: ok ? 'ok' : 'fail', delta, progress };
}

/** Libellé compact : « VIT 148/160 (-12) », « VIT 96.2/<95 (+1.2) ». */
export function formatThreshold(c: ThresholdCheck): string {
  const meta = CHAR_STAT_META[c.threshold.stat];
  const unit = meta.percent ? '%' : '';
  const target =
    c.threshold.min !== undefined && c.threshold.max !== undefined
      ? `${c.threshold.min}–${c.threshold.max}${unit}`
      : c.threshold.max !== undefined
        ? `${c.threshold.strictMax ? '<' : '≤'}${c.threshold.max}${unit}`
        : `${c.threshold.min ?? '?'}${unit}`;
  if (c.status === 'in-combat') return `${meta.label} ${target} (en combat)`;
  if (c.current === undefined) return `${meta.label} ?/${target}`;
  const d = c.delta === undefined || c.delta === 0 ? '' : ` (${c.delta > 0 ? '+' : ''}${c.delta})`;
  return `${meta.label} ${r1(c.current)}/${target}${d}`;
}

// ------------------------------------------------------------------ Sets équipés
export interface SetRequirementCheck {
  option: SetOption;
  satisfied: boolean;
  missing: { count: number; setIds: string[] }[];
}

export function checkSetOption(option: SetOption, relics: CharacterState['relics']): SetRequirementCheck {
  const cavernCounts = new Map<string, number>();
  for (const slot of ['HEAD', 'HAND', 'BODY', 'FOOT'] as const) {
    const r = relics[slot];
    if (r) cavernCounts.set(r.setId, (cavernCounts.get(r.setId) ?? 0) + 1);
  }
  const missing: SetRequirementCheck['missing'] = [];
  // Allocation gloutonne : chaque exigence consomme des pièces d'un set accepté.
  const pool = new Map(cavernCounts);
  for (const req of option.cavern) {
    const best = req.anyOf.map((s) => [s, pool.get(s) ?? 0] as const).sort((a, b) => b[1] - a[1])[0];
    if (!best || best[1] < req.count) missing.push({ count: req.count, setIds: req.anyOf });
    else pool.set(best[0], best[1] - req.count);
  }
  const sphere = relics.NECK;
  const rope = relics.OBJECT;
  const planarOk = option.planar.some((s) => sphere?.setId === s && rope?.setId === s);
  if (option.planar.length > 0 && !planarOk) missing.push({ count: 2, setIds: option.planar });
  return { option, satisfied: missing.length === 0, missing };
}

// ------------------------------------------------------------------ To-Do
export type TodoKind = 'alert' | 'trace' | 'weak-relic' | 'threshold' | 'light-cone' | 'farm';
export interface TodoItem {
  priority: 1 | 2 | 3 | 4 | 5;
  kind: TodoKind;
  message: string;
  slot?: RelicSlot;
  setIds?: string[];
}

export type CharacterStatus = 'NO_DATA' | 'ALERT' | 'IN_PROGRESS' | 'VALIDATED';

export interface GapReport {
  thresholds: ThresholdCheck[];
  relicScores: Partial<Record<RelicSlot, RelicScore>>;
  setCheck: SetRequirementCheck | null;
  todo: TodoItem[];
  completion: { overall: number | null; thresholds: number | null; relics: number | null; traces: number | null };
  status: CharacterStatus;
  alerts: string[];
}

const TRACE_LABEL: Record<TraceKey, string> = {
  basic: 'ATQ normale',
  enhancedBasic: 'ATQ normale renforcée',
  skill: 'Compétence',
  ultimate: 'Ultime',
  talent: 'Talent',
  memoSkill: 'Compétence de mnémesprit',
  memoTalent: 'Talent de mnémesprit',
  elationSkill: 'Compétence d\'Allégresse',
};
export function traceLabel(t: TraceKey): string {
  return TRACE_LABEL[t];
}

function traceGap(t: TracePriority, current: number | undefined): number | null {
  if (t.keepLow || t.target === undefined || current === undefined) return null;
  return current >= t.target ? 0 : t.target - current;
}

const mean = (xs: number[]) => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

export function analyzeCharacter(
  build: ResolvedBuild,
  state: CharacterState | undefined,
  table: RollTable,
  setName: (id: string) => string,
  verdictThresholds: VerdictThresholds = DEFAULT_VERDICT_THRESHOLDS,
): GapReport {
  const thresholds = build.thresholds.map((t) => checkThreshold(t, state?.stats[t.stat]));
  const relicScores: GapReport['relicScores'] = {};
  const todo: TodoItem[] = [];
  const alerts: string[] = [];

  if (!state) {
    return {
      thresholds,
      relicScores,
      setCheck: null,
      todo: [{ priority: 1, kind: 'alert', message: 'Pas encore de données : importe ta vitrine ou saisis ses reliques.' }],
      completion: { overall: null, thresholds: null, relics: null, traces: null },
      status: 'NO_DATA',
      alerts,
    };
  }

  // ---- Reliques ----
  for (const slot of RELIC_SLOTS) {
    const relic: Relic | undefined = state.relics[slot];
    if (!relic) continue;
    const score = scoreRelic(relic, targetFromBuild(build, relic.setId, state.activeSetOption), table, verdictThresholds);
    relicScores[slot] = score;
    for (const rule of score.negativeHits) {
      const msg = `${SLOT_LABEL_FR[slot]} : ${rule.message}`;
      alerts.push(msg);
      todo.push({ priority: 1, kind: 'alert', message: msg, slot });
    }
    if (score.mainStatStatus === 'wrong') {
      const msg = `${SLOT_LABEL_FR[slot]} : stat principale à changer (${STAT_SHORT_FR[relic.main]}).`;
      alerts.push(msg);
      todo.push({ priority: 1, kind: 'alert', message: msg, slot });
    }
  }

  // ---- Paliers bloquants ----
  for (const c of thresholds) {
    if (c.status === 'fail' && c.threshold.blocking) {
      const msg = `Stat indispensable non atteinte : ${formatThreshold(c)}${c.threshold.note ? ` (${c.threshold.note})` : ''}`;
      alerts.push(msg);
      todo.push({ priority: 1, kind: 'alert', message: msg });
    }
  }

  // ---- Traces P1 ----
  const topRank = build.traces.filter((t) => !t.keepLow).reduce((m, t) => Math.min(m, t.rank), Number.POSITIVE_INFINITY);
  for (const t of build.traces) {
    const gap = traceGap(t, state.traces[t.trace]);
    if (gap !== null && gap > 0) {
      todo.push({
        priority: t.rank === topRank ? 2 : 4,
        kind: 'trace',
        message: `${traceLabel(t.trace)} : niv. ${state.traces[t.trace]} → ${t.target}${t.targetMax ? `–${t.targetMax}` : ''} (priorité ${t.rank})`,
      });
    }
  }

  // ---- Pièces faibles / manquantes ----
  const weakSets = new Set<string>();
  const activeOption = build.setOptions.find((o) => o.id === state.activeSetOption) ?? build.setOptions[0];
  for (const slot of RELIC_SLOTS) {
    const score = relicScores[slot];
    const isCavern = slot === 'HEAD' || slot === 'HAND' || slot === 'BODY' || slot === 'FOOT';
    const neededSets = activeOption ? (isCavern ? activeOption.cavern.flatMap((c) => c.anyOf) : activeOption.planar) : [];
    if (!score) {
      todo.push({ priority: 3, kind: 'weak-relic', message: `${SLOT_LABEL_FR[slot]} : aucune pièce saisie.`, slot, setIds: neededSets });
      neededSets.forEach((s) => weakSets.add(s));
      continue;
    }
    if (score.verdict === 'GARBAGE' || score.verdict === 'TRANSITION') {
      todo.push({
        priority: 3,
        kind: 'weak-relic',
        message: `${SLOT_LABEL_FR[slot]} : ${score.verdict === 'GARBAGE' ? 'pièce à remplacer' : 'pièce provisoire'} (qualité ${score.basisPerfection.toFixed(0)} %).`,
        slot,
        setIds: neededSets,
      });
      neededSets.forEach((s) => weakSets.add(s));
    }
  }

  // ---- Paliers non bloquants ----
  for (const c of thresholds) {
    if (c.status === 'fail' && !c.threshold.blocking) todo.push({ priority: 4, kind: 'threshold', message: `Stat à améliorer : ${formatThreshold(c)}` });
  }

  // ---- Cône ----
  if (build.lightCones.length > 0 && state.lightCone && !build.lightCones.some((l) => l.id === state.lightCone?.id)) {
    todo.push({ priority: 4, kind: 'light-cone', message: 'Le cône équipé ne fait pas partie des cônes conseillés.' });
  }

  // ---- Sets ----
  const setCheck = activeOption ? checkSetOption(activeOption, state.relics) : null;
  if (setCheck && !setCheck.satisfied) {
    for (const m of setCheck.missing) {
      todo.push({ priority: 3, kind: 'weak-relic', message: `Set incomplet : il manque ${m.count} pièce${m.count > 1 ? 's' : ''} ${m.setIds.map(setName).join(' / ')}`, setIds: m.setIds });
    }
  }

  // ---- Farm ----
  if (weakSets.size > 0) {
    todo.push({ priority: 5, kind: 'farm', message: `À farmer : ${[...weakSets].map(setName).join(', ')}`, setIds: [...weakSets] });
  }

  // ---- Complétion ----
  const ocChecks = thresholds.filter((c) => c.status === 'ok' || c.status === 'fail');
  const thrPart = mean(ocChecks.map((c) => c.progress));
  // Pièce absente, mauvaise main stat ou hors set = 0 ; sinon perfection (ou projection) bornée à 100 %.
  const slotValue = (slot: RelicSlot): number => {
    const sc = relicScores[slot];
    if (!sc || sc.mainStatStatus === 'wrong' || sc.setStatus === 'off-set') return 0;
    return Math.min(1, sc.basisPerfection / 100);
  };
  const relicPart = Object.keys(state.relics).length === 0 ? null : mean(RELIC_SLOTS.map(slotValue));
  const traceVals = build.traces
    .filter((t) => !t.keepLow && t.target !== undefined && state.traces[t.trace] !== undefined)
    .map((t) => Math.min(1, (state.traces[t.trace] ?? 0) / (t.target ?? 1)));
  const tracePart = mean(traceVals);
  const overall = mean([thrPart, relicPart, tracePart].filter((x): x is number => x !== null));

  const hasGarbage = Object.values(relicScores).some((s) => s.verdict === 'GARBAGE');
  const status: CharacterStatus = alerts.length > 0 ? 'ALERT' : ocChecks.every((c) => c.status === 'ok') && !hasGarbage && Object.keys(state.relics).length === 6 ? 'VALIDATED' : 'IN_PROGRESS';

  todo.sort((a, b) => a.priority - b.priority);
  return {
    thresholds,
    relicScores,
    setCheck,
    todo,
    completion: { overall, thresholds: thrPart, relics: relicPart, traces: tracePart },
    status,
    alerts,
  };
}

/**
 * Saisie rapide d'une relique (objectif : < 5 s).
 * Boutons L / M / H : ajoutent un roll low / mid / high à la ligne (valeurs exactes du jeu).
 * Toute pièce impossible dans le jeu est signalée et non évaluée.
 */
import { useId, useMemo } from 'react';
import { CAVERN_SLOTS, RELIC_SLOTS, SLOT_LABEL_FR, SUBSTAT_KEYS, type RelicSlot, type RelicStatKey, type SubstatKey } from '../../domain/stats';
import type { Relic } from '../../domain/types';
import { ROLL_TABLE, mainStatPool, relicSets } from '../../data/gameData';
import { inferRollCount, relicInputErrors } from '../../engine/relicScorer';
import { shortStat } from '../format';
import { Label, Num, cx } from './primitives';

export interface RelicDraft {
  setId: string;
  slot: RelicSlot;
  level: number;
  main: RelicStatKey;
  subs: { stat: SubstatKey | ''; value: string }[];
}

export function emptyDraft(slot: RelicSlot = 'HEAD', setId = ''): RelicDraft {
  return { setId, slot, level: 15, main: mainStatPool(slot)[0] ?? 'HPDelta', subs: Array.from({ length: 4 }, () => ({ stat: '' as const, value: '' })) };
}

export function draftFromRelic(r: Relic): RelicDraft {
  const subs = r.subs.map((s) => ({ stat: s.stat as SubstatKey | '', value: String(Math.round(s.value * 1000) / 1000) }));
  while (subs.length < 4) subs.push({ stat: '', value: '' });
  return { setId: r.setId, slot: r.slot, level: r.level, main: r.main, subs };
}

/** Convertit le brouillon en relique ; `null` si incomplet. Les erreurs de cohérence sont séparées. */
export function relicFromDraft(d: RelicDraft): { relic: Relic | null; errors: string[] } {
  if (!d.setId) return { relic: null, errors: ['Choisis un set.'] };
  const subs: Relic['subs'] = [];
  for (const s of d.subs) {
    if (!s.stat || s.value.trim() === '') continue;
    const v = Number(s.value.replace(',', '.'));
    if (!Number.isFinite(v) || v <= 0) return { relic: null, errors: [`Valeur invalide pour ${s.stat}.`] };
    subs.push({ stat: s.stat, value: v });
  }
  const relic: Relic = { setId: d.setId, slot: d.slot, level: d.level, main: d.main, subs };
  return { relic, errors: relicInputErrors(relic, ROLL_TABLE, mainStatPool) };
}

export function RelicForm({ draft, onChange, lockSlot = false }: { draft: RelicDraft; onChange: (d: RelicDraft) => void; lockSlot?: boolean }) {
  const id = useId();
  const isCavern = (CAVERN_SLOTS as readonly string[]).includes(draft.slot);
  const sets = useMemo(
    () => Object.values(relicSets).filter((s) => s.kind === (isCavern ? 'cavern' : 'planar')).sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    [isCavern],
  );
  const mains = mainStatPool(draft.slot);
  const used = new Set(draft.subs.map((s) => s.stat).filter(Boolean));

  const setSlot = (slot: RelicSlot) => {
    const pool = mainStatPool(slot);
    const sameKind = (CAVERN_SLOTS as readonly string[]).includes(slot) === isCavern;
    onChange({ ...draft, slot, main: pool.includes(draft.main) ? draft.main : (pool[0] ?? draft.main), setId: sameKind ? draft.setId : '' });
  };
  const setSub = (i: number, patch: Partial<RelicDraft['subs'][number]>) =>
    onChange({ ...draft, subs: draft.subs.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const addRoll = (i: number, quality: 'low' | 'mid' | 'high') => {
    const s = draft.subs[i];
    if (!s?.stat) return;
    const cur = Number(s.value.replace(',', '.')) || 0;
    setSub(i, { value: String(Math.round((cur + ROLL_TABLE[s.stat][quality]) * 1000) / 1000) });
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <Label htmlFor={`${id}-slot`}>Emplacement</Label>
          <select id={`${id}-slot`} className="field w-full" value={draft.slot} disabled={lockSlot} onChange={(e) => setSlot(e.target.value as RelicSlot)}>
            {RELIC_SLOTS.map((s) => (
              <option key={s} value={s}>
                {SLOT_LABEL_FR[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Label htmlFor={`${id}-set`}>Set</Label>
          <select id={`${id}-set`} className="field w-full" value={draft.setId} onChange={(e) => onChange({ ...draft, setId: e.target.value })}>
            <option value="">Choisir…</option>
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor={`${id}-main`}>Main stat</Label>
          <select
            id={`${id}-main`}
            className="field w-full"
            value={draft.main}
            disabled={mains.length <= 1}
            onChange={(e) => onChange({ ...draft, main: e.target.value as RelicStatKey, subs: draft.subs.map((s) => (s.stat === e.target.value ? { stat: '', value: '' } : s)) })}
          >
            {mains.map((m) => (
              <option key={m} value={m}>
                {shortStat(m)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor={`${id}-lvl`}>Niveau</Label>
          <input
            id={`${id}-lvl`}
            type="number"
            min={0}
            max={15}
            step={3}
            className="field num w-full"
            value={draft.level}
            onChange={(e) => onChange({ ...draft, level: Math.min(15, Math.max(0, Math.trunc(Number(e.target.value) || 0))) })}
          />
        </div>
      </div>

      <fieldset>
        <legend className="mb-1 text-[11px] font-medium text-ink-muted">Sous-stats (valeurs affichées en jeu ; décimales exactes si connues)</legend>
        <div className="space-y-1.5">
          {draft.subs.map((s, i) => {
            const v = Number(s.value.replace(',', '.'));
            const rolls = s.stat && v > 0 ? inferRollCount(s.stat, v, ROLL_TABLE) : null;
            return (
              <div key={i} className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label={`Sous-stat ${i + 1}`}
                  className="field w-28"
                  value={s.stat}
                  onChange={(e) => setSub(i, { stat: e.target.value as SubstatKey | '', value: '' })}
                >
                  <option value="">—</option>
                  {SUBSTAT_KEYS.filter((k) => k !== draft.main && (k === s.stat || !used.has(k))).map((k) => (
                    <option key={k} value={k}>
                      {shortStat(k)}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={`Valeur sous-stat ${i + 1}`}
                  inputMode="decimal"
                  className="field num w-24"
                  value={s.value}
                  disabled={!s.stat}
                  onChange={(e) => setSub(i, { value: e.target.value.replace(/[^0-9.,]/g, '').slice(0, 8) })}
                />
                {(['low', 'mid', 'high'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={!s.stat}
                    onClick={() => addRoll(i, q)}
                    title={s.stat ? `Ajouter un roll ${q} (+${ROLL_TABLE[s.stat][q].toFixed(3)})` : undefined}
                    className="min-h-8 w-8 rounded-sm border border-line text-[11px] text-ink-muted hover:border-line-strong hover:text-ink disabled:opacity-40"
                  >
                    {q === 'low' ? 'L' : q === 'mid' ? 'M' : 'H'}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label={`Effacer la sous-stat ${i + 1}`}
                  onClick={() => setSub(i, { stat: '', value: '' })}
                  className="min-h-8 rounded-sm px-2 text-[11px] text-ink-faint hover:text-ink"
                >
                  Effacer
                </button>
                <Num className={cx('text-[11px]', rolls === null && s.stat && v > 0 ? 'text-garbage' : 'text-ink-faint')}>
                  {s.stat && v > 0 ? (rolls === null ? 'valeur impossible' : `${rolls} roll${rolls > 1 ? 's' : ''}`) : ''}
                </Num>
              </div>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

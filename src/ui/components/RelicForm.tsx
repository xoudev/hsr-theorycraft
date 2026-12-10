/**
 * Saisie rapide d'une relique (objectif : < 5 s).
 * - emplacement en un clic (boutons avec l'icône de la pièce du set choisi) ;
 * - sets récents en un clic (mémorisés), icône du set affichée à côté du sélecteur ;
 * - boutons L / M / H : ajoutent un roll low / mid / high à la ligne (valeurs exactes du jeu).
 * Toute pièce impossible dans le jeu est signalée et non évaluée.
 */
import { useId, useMemo } from 'react';
import { pushRecent, useUiPrefs } from '../../store/uiPrefs';
import { setIconUrl, setPieceIconUrl } from '../../data/gameData';
import { CAVERN_SLOTS, RELIC_SLOTS, SLOT_LABEL_FR, SUBSTAT_KEYS, type RelicSlot, type RelicStatKey, type SubstatKey } from '../../domain/stats';
import type { Relic } from '../../domain/types';
import { ROLL_TABLE, mainStatPool, relicSets } from '../../data/gameData';
import { inferRollCount, relicInputErrors } from '../../engine/relicScorer';
import { shortStat } from '../format';
import { GameImg, Label, Num, StatIcon, cx } from './primitives';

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
  const { prefs, update } = useUiPrefs();
  const recentSets = prefs.recentSets.filter((sid) => sets.some((x) => x.id === sid)).slice(0, 6);
  const chooseSet = (setId: string) => {
    onChange({ ...draft, setId });
    if (setId) update((p) => ({ recentSets: pushRecent(p.recentSets, setId) }));
  };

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
      <fieldset>
        <legend className="mb-1 text-[12px] font-medium text-ink-muted">Emplacement</legend>
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
          {RELIC_SLOTS.map((sl) => {
            const selected = draft.slot === sl;
            return (
              <button
                key={sl}
                type="button"
                aria-pressed={selected}
                disabled={lockSlot && !selected}
                onClick={() => setSlot(sl)}
                className={cx(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-sm border px-1 py-1 text-[12px]',
                  selected ? 'border-accent bg-surface-3 font-semibold text-ink' : 'border-line text-ink-muted hover:border-line-strong hover:text-ink active:bg-surface-3',
                )}
              >
                {draft.setId && (CAVERN_SLOTS as readonly string[]).includes(sl) === isCavern ? (
                  <GameImg src={setPieceIconUrl(draft.setId, sl)} width={24} height={24} className="shrink-0" />
                ) : null}
                <span className="max-w-full truncate">{SLOT_LABEL_FR[sl]}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="col-span-2 sm:col-span-1">
          <Label htmlFor={`${id}-set`}>Set {isCavern ? '(Caverne)' : '(Planaire)'}</Label>
          <div className="flex items-center gap-2">
            <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-bg', !draft.setId && 'border border-dashed border-line')} aria-hidden="true">
              <GameImg src={draft.setId ? setIconUrl(draft.setId) : undefined} width={32} height={32} />
            </span>
            <select id={`${id}-set`} className="field w-full" value={draft.setId} onChange={(e) => chooseSet(e.target.value)}>
              <option value="">Choisir…</option>
              {sets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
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
      {recentSets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] text-ink-faint">Récents :</span>
          {recentSets.map((sid) => {
            const set = sets.find((x) => x.id === sid);
            return (
              <button
                key={sid}
                type="button"
                aria-pressed={draft.setId === sid}
                onClick={() => chooseSet(sid)}
                className={cx(
                  'flex min-h-9 max-w-[220px] items-center gap-1.5 rounded-sm border px-1.5 text-[12px]',
                  draft.setId === sid ? 'border-accent text-ink' : 'border-line text-ink-muted hover:border-line-strong hover:text-ink',
                )}
              >
                <GameImg src={setIconUrl(sid)} width={22} height={22} className="shrink-0" />
                <span className="truncate">{set?.name ?? sid}</span>
              </button>
            );
          })}
        </div>
      )}

      <fieldset>
        <legend className="mb-1 text-[12px] font-medium text-ink-muted">Sous-stats (valeurs affichées en jeu ; décimales exactes si connues)</legend>
        <div className="space-y-1.5">
          {draft.subs.map((s, i) => {
            const v = Number(s.value.replace(',', '.'));
            const rolls = s.stat && v > 0 ? inferRollCount(s.stat, v, ROLL_TABLE) : null;
            return (
              <div key={i} className="flex flex-wrap items-center gap-1.5">
                <span className="flex w-4 justify-center">{s.stat && <StatIcon stat={s.stat} size={16} />}</span>
                <select
                  aria-label={`Sous-stat ${i + 1}`}
                  className="field w-28"
                  value={s.stat}
                  onChange={(e) => setSub(i, { stat: e.target.value as SubstatKey | '', value: '' })}
                >
                  <option value="">Aucune</option>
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
                    className="min-h-9 w-9 rounded-sm border border-line text-[12px] text-ink-muted hover:border-line-strong hover:text-ink active:bg-surface-3 disabled:opacity-40"
                  >
                    {q === 'low' ? 'L' : q === 'mid' ? 'M' : 'H'}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label={`Effacer la sous-stat ${i + 1}`}
                  onClick={() => setSub(i, { stat: '', value: '' })}
                  className="min-h-9 rounded-sm px-2 text-[12px] text-ink-faint hover:text-ink active:bg-surface-3"
                >
                  Effacer
                </button>
                <Num className={cx('text-[11px]', rolls === null && s.stat && v > 0 ? 'text-garbage-ink' : 'text-ink-faint')}>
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

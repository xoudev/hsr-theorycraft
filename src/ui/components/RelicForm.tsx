/**
 * Saisie rapide d'une relique (objectif : moins de 5 s).
 * - emplacement en un clic (boutons avec l'icône de la pièce du set choisi) ;
 * - sets récents en un clic (mémorisés), icône du set affichée à côté du sélecteur ;
 * - boutons bas / moy / haut : ajoutent un tirage bas, moyen ou haut à la ligne (valeurs exactes du jeu).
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
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-ink">Emplacement</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {RELIC_SLOTS.map((sl) => {
            const selected = draft.slot === sl;
            return (
              <button
                key={sl}
                type="button"
                aria-pressed={selected}
                disabled={lockSlot && !selected}
                onClick={() => setSlot(sl)}
                // Emplacement choisi : bordure or + fond + graisse (jamais la couleur seule).
                className={cx(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-md border px-1 py-1 text-[13px] transition-colors disabled:opacity-40',
                  selected ? 'border-accent bg-surface-2 font-semibold text-ink' : 'border-line-strong text-ink-muted hover:text-ink active:bg-surface-2',
                )}
              >
                {draft.setId && (CAVERN_SLOTS as readonly string[]).includes(sl) === isCavern ? <GameImg src={setPieceIconUrl(draft.setId, sl)} width={24} height={24} className="shrink-0" /> : null}
                <span className="max-w-full truncate">{SLOT_LABEL_FR[sl]}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,0.8fr)]">
        <div className="col-span-2 sm:col-span-1">
          <Label htmlFor={`${id}-set`}>Set</Label>
          <div className="flex items-center gap-2">
            <span className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-2', !draft.setId && 'border border-dashed border-line-strong')} aria-hidden="true">
              <GameImg src={draft.setId ? setIconUrl(draft.setId) : undefined} width={36} height={36} />
            </span>
            <select id={`${id}-set`} className="field w-full min-w-0" value={draft.setId} onChange={(e) => chooseSet(e.target.value)}>
              <option value="">Choisir un set {isCavern ? 'de caverne' : 'planaire'}</option>
              {sets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <Label htmlFor={`${id}-main`}>Stat principale</Label>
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
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-ink-faint">Sets récents :</span>
          {recentSets.map((sid) => {
            const set = sets.find((x) => x.id === sid);
            return (
              <button
                key={sid}
                type="button"
                aria-pressed={draft.setId === sid}
                onClick={() => chooseSet(sid)}
                className={cx(
                  'flex min-h-11 max-w-[240px] items-center gap-2 rounded-md border px-2 text-[13px] transition-colors',
                  draft.setId === sid ? 'border-accent bg-surface-2 font-medium text-ink' : 'border-line-strong text-ink-muted hover:text-ink active:bg-surface-2',
                )}
              >
                <GameImg src={setIconUrl(sid)} width={24} height={24} className="shrink-0" />
                <span className="truncate">{set?.name ?? sid}</span>
              </button>
            );
          })}
        </div>
      )}

      <fieldset>
        <legend className="text-[13px] font-medium text-ink">Sous-stats</legend>
        <p className="mb-3 text-[13px] text-ink-muted">Recopie les valeurs affichées en jeu. Les boutons bas, moy. et haut ajoutent un tirage de cette valeur, pratique pour suivre une pièce qu’on monte.</p>
        <div className="space-y-3">
          {draft.subs.map((s, i) => {
            const v = Number(s.value.replace(',', '.'));
            const rolls = s.stat && v > 0 ? inferRollCount(s.stat, v, ROLL_TABLE) : null;
            const statName = s.stat ? shortStat(s.stat) : `sous-stat ${i + 1}`;
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 border-b border-line pb-3 last:border-0 last:pb-0">
                <span className="flex w-4 justify-center">{s.stat && <StatIcon stat={s.stat} size={16} />}</span>
                <select aria-label={`Sous-stat ${i + 1}`} className="field w-32" value={s.stat} onChange={(e) => setSub(i, { stat: e.target.value as SubstatKey | '', value: '' })}>
                  <option value="">Aucune</option>
                  {SUBSTAT_KEYS.filter((k) => k !== draft.main && (k === s.stat || !used.has(k))).map((k) => (
                    <option key={k} value={k}>
                      {shortStat(k)}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={`Valeur de ${statName}`}
                  inputMode="decimal"
                  className="field num w-24"
                  value={s.value}
                  disabled={!s.stat}
                  placeholder="0"
                  onChange={(e) => setSub(i, { value: e.target.value.replace(/[^0-9.,]/g, '').slice(0, 8) })}
                />
                <span className="flex gap-1">
                  {(['low', 'mid', 'high'] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={!s.stat}
                      onClick={() => addRoll(i, q)}
                      aria-label={s.stat ? `Ajouter un tirage ${QUALITY_LABEL[q].long} à ${statName} (+${ROLL_TABLE[s.stat][q].toFixed(3)})` : `Ajouter un tirage ${QUALITY_LABEL[q].long}`}
                      title={s.stat ? `+${ROLL_TABLE[s.stat][q].toFixed(3)}` : undefined}
                      className="min-h-11 rounded-md border border-line-strong px-2.5 text-[13px] text-ink-muted transition-colors hover:text-ink active:bg-surface-2 disabled:opacity-40"
                    >
                      {QUALITY_LABEL[q].short}
                    </button>
                  ))}
                </span>
                <button
                  type="button"
                  aria-label={`Effacer ${statName}`}
                  onClick={() => setSub(i, { stat: '', value: '' })}
                  disabled={!s.stat && !s.value}
                  className="min-h-11 rounded-md px-2.5 text-[13px] text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink active:bg-surface-3 disabled:opacity-40"
                >
                  Effacer
                </button>
                <Num className={cx('text-[13px]', rolls === null && s.stat && v > 0 ? 'text-fail' : 'text-ink-faint')}>
                  {s.stat && v > 0 ? (rolls === null ? 'valeur impossible en jeu' : `${rolls} tirage${rolls > 1 ? 's' : ''}`) : ''}
                </Num>
              </div>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

const QUALITY_LABEL = { low: { short: 'bas', long: 'bas' }, mid: { short: 'moy.', long: 'moyen' }, high: { short: 'haut', long: 'haut' } } as const;

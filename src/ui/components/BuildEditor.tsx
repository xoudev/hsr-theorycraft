/**
 * « Éditer les critères de build » : surcharge CUSTOM sauvegardée dans localStorage.
 * Validée par CustomBuildSchema avant écriture (slug Prydwen inclus, car injecté dans une URL).
 */
import { useState } from 'react';
import { CHAR_STAT_KEYS, CHAR_STAT_META, FLAT_TO_PERCENT, SUBSTAT_KEYS, type RelicStatKey, type SubstatKey } from '../../domain/stats';
import type { CustomBuildOverride, Threshold, VariableSlot } from '../../domain/types';
import { mainStatPool, relicSets } from '../../data/gameData';
import { VARIABLE_SLOTS, type ResolvedBuild } from '../../engine/buildResolver';
import { CustomBuildSchema } from '../../store/schemas';
import { useAccount } from '../../store/AccountStore';
import { shortStat } from '../format';
import { SLOT_LABEL_FR } from '../../domain/stats';
import { Button, Label, Num, cx } from './primitives';
import { useToast } from '../toast';

const STEPS = [0, 0.25, 0.5, 0.75, 1] as const;
const EDITABLE_SUBSTATS = SUBSTAT_KEYS.filter((k) => !FLAT_TO_PERCENT[k]);
const snap = (w: number) => STEPS.reduce((best, s) => (Math.abs(s - w) < Math.abs(best - w) ? s : best), 0);

export function BuildEditor({ build, onClose }: { build: ResolvedBuild; onClose: () => void }) {
  const { state, dispatch } = useAccount();
  const toast = useToast();
  const existing = state.customBuilds[build.profileId];
  const [weights, setWeights] = useState<Record<SubstatKey, number>>(() => ({ ...build.weights }));
  const [mainStats, setMainStats] = useState<Record<VariableSlot, RelicStatKey[]>>(
    () => Object.fromEntries(VARIABLE_SLOTS.map((s) => [s, [...build.mainStats[s].stats]])) as Record<VariableSlot, RelicStatKey[]>,
  );
  const [cavernSets, setCavernSets] = useState<string[]>(build.cavernSets ?? []);
  const [planarSets, setPlanarSets] = useState<string[]>(build.planarSets ?? []);
  const [thresholds, setThresholds] = useState<Threshold[]>(build.thresholds.map((t) => ({ ...t })));
  const [slug, setSlug] = useState(build.prydwenSlug);
  const [error, setError] = useState<string | null>(null);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = () => {
    const override: CustomBuildOverride = {
      weights: Object.fromEntries(EDITABLE_SUBSTATS.map((k) => [k, weights[k]])),
      mainStats,
      ...(cavernSets.length > 0 ? { cavernSets } : {}),
      ...(planarSets.length > 0 ? { planarSets } : {}),
      thresholds,
      ...(slug !== build.prydwenSlug || existing?.prydwenSlug ? { prydwenSlug: slug } : {}),
      updatedAt: new Date().toISOString(),
    };
    const r = CustomBuildSchema.safeParse(override);
    if (!r.success) {
      const i = r.error.issues[0];
      setError(`Critère invalide (${i?.path.join('.') ?? ''}) : ${i?.message ?? ''}`);
      return;
    }
    const previous = state.customBuilds[build.profileId];
    dispatch({ type: 'setCustomBuild', profileId: build.profileId, override: r.data as CustomBuildOverride });
    toast({ message: 'Critères CUSTOM enregistrés.', tone: 'success', undo: () => dispatch({ type: 'setCustomBuild', profileId: build.profileId, override: previous }) });
    onClose();
  };

  const allSets = Object.values(relicSets).sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 text-[13px] font-semibold">Poids des sous-stats</h3>
        <p className="mb-2 text-[11px] text-ink-faint">Les stats plates (PV / ATQ / DÉF) valent automatiquement 40 % du poids de leur équivalent en %.</p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {EDITABLE_SUBSTATS.map((k) => (
            <div key={k} className="flex items-center justify-between gap-2">
              <span className="w-20 text-ink-muted">{shortStat(k)}</span>
              <div role="radiogroup" aria-label={`Poids ${shortStat(k)}`} className="flex">
                {STEPS.map((s) => {
                  const active = snap(weights[k]) === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setWeights({ ...weights, [k]: s })}
                      className={cx('num min-h-8 w-11 border border-line text-[12px] first:rounded-l-sm last:rounded-r-sm', active ? 'bg-ink text-bg' : 'text-ink-muted hover:text-ink')}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-[13px] font-semibold">Main stats acceptées</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {VARIABLE_SLOTS.map((slot) => (
            <div key={slot}>
              <Label>{SLOT_LABEL_FR[slot]}</Label>
              <div className="flex flex-wrap gap-1">
                {mainStatPool(slot).map((m) => {
                  const on = mainStats[slot].includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setMainStats({ ...mainStats, [slot]: toggle(mainStats[slot], m) })}
                      className={cx('min-h-8 rounded-sm border px-2 text-[12px]', on ? 'border-ink bg-ink text-bg' : 'border-line text-ink-muted hover:text-ink')}
                    >
                      {shortStat(m)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        {(['cavern', 'planar'] as const).map((kind) => {
          const selected = kind === 'cavern' ? cavernSets : planarSets;
          const set = kind === 'cavern' ? setCavernSets : setPlanarSets;
          return (
            <div key={kind}>
              <h3 className="mb-2 text-[13px] font-semibold">{kind === 'cavern' ? 'Sets de caverne acceptés' : 'Sets planaires acceptés'}</h3>
              <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-sm border border-line p-2">
                {allSets
                  .filter((s) => s.kind === kind)
                  .map((s) => (
                    <label key={s.id} className="flex min-h-7 cursor-pointer items-center gap-2 text-[13px]">
                      <input type="checkbox" checked={selected.includes(s.id)} onChange={() => set(toggle(selected, s.id))} />
                      {s.name}
                    </label>
                  ))}
              </div>
              <p className="mt-1 text-[11px] text-ink-faint">Aucune case = set non vérifié lors du scan.</p>
            </div>
          );
        })}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[13px] font-semibold">Paliers (hors combat)</h3>
          <Button variant="ghost" onClick={() => setThresholds([...thresholds, { stat: 'spd', min: 0, context: 'oc' }])}>
            Ajouter un palier
          </Button>
        </div>
        <div className="space-y-1.5">
          {thresholds.map((t, i) => (
            <div key={i} className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Stat"
                className="field"
                value={t.stat}
                onChange={(e) => setThresholds(thresholds.map((x, j) => (j === i ? { ...x, stat: e.target.value as Threshold['stat'] } : x)))}
              >
                {CHAR_STAT_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {CHAR_STAT_META[k].label}
                  </option>
                ))}
              </select>
              {(['min', 'max'] as const).map((b) => (
                <input
                  key={b}
                  aria-label={b}
                  placeholder={b}
                  inputMode="decimal"
                  className="field num w-24"
                  value={t[b] ?? ''}
                  onChange={(e) => {
                    const v = e.target.value === '' ? undefined : Number(e.target.value);
                    setThresholds(thresholds.map((x, j) => (j === i ? { ...x, [b]: v !== undefined && Number.isFinite(v) ? v : undefined } : x)));
                  }}
                />
              ))}
              <select
                aria-label="Contexte"
                className="field"
                value={t.context}
                onChange={(e) => setThresholds(thresholds.map((x, j) => (j === i ? { ...x, context: e.target.value as 'oc' | 'ic' } : x)))}
              >
                <option value="oc">hors combat</option>
                <option value="ic">en combat</option>
              </select>
              <Button variant="ghost" onClick={() => setThresholds(thresholds.filter((_, j) => j !== i))}>
                Retirer
              </Button>
            </div>
          ))}
          {thresholds.length === 0 && <p className="text-ink-faint">Aucun palier.</p>}
        </div>
      </section>

      <section>
        <Label htmlFor="slug">Slug Prydwen ({build.slugOrigin === 'derived' ? 'dérivé du nom anglais' : 'personnalisé'})</Label>
        <input id="slug" className="field num w-full max-w-sm" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().slice(0, 80))} />
      </section>

      {error && (
        <p role="alert" className="text-garbage-ink">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <Button variant="primary" onClick={save}>
          Enregistrer (CUSTOM)
        </Button>
        <Button onClick={onClose}>Annuler</Button>
        {existing && (
          <Button
            variant="danger"
            onClick={() => {
              const previous = state.customBuilds[build.profileId];
              dispatch({ type: 'setCustomBuild', profileId: build.profileId, override: undefined });
              toast({ message: 'Critères CUSTOM supprimés.', undo: () => dispatch({ type: 'setCustomBuild', profileId: build.profileId, override: previous }) });
              onClose();
            }}
          >
            Revenir aux données {build.confidence === 'CUSTOM' ? 'source' : ''}
          </Button>
        )}
        <Num className="ml-auto self-center text-[11px] text-ink-faint">{existing ? `modifié le ${existing.updatedAt.slice(0, 10)}` : ''}</Num>
      </div>
    </div>
  );
}

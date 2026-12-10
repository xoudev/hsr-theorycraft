/**
 * « Modifier les critères » : surcharge CUSTOM sauvegardée dans localStorage.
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
      setError(`Un critère n’est pas valide (${i?.path.join('.') ?? ''}) : ${i?.message ?? ''}`);
      return;
    }
    const previous = state.customBuilds[build.profileId];
    dispatch({ type: 'setCustomBuild', profileId: build.profileId, override: r.data as CustomBuildOverride });
    toast({ message: 'Critères enregistrés pour ce personnage.', tone: 'success', undo: () => dispatch({ type: 'setCustomBuild', profileId: build.profileId, override: previous }) });
    onClose();
  };

  const allSets = Object.values(relicSets).sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  return (
    <div className="space-y-8">
      <section aria-labelledby="be-w">
        <h3 id="be-w" className="text-[15px] font-semibold">
          Importance des sous-stats
        </h3>
        <p className="mt-1 mb-3 text-[13px] text-ink-muted">0 = inutile, 1 = indispensable. Les valeurs fixes (PV, ATQ, DÉF sans %) comptent automatiquement pour 40 % de leur version en %.</p>
        <div className="grid gap-x-8 gap-y-2 md:grid-cols-2">
          {EDITABLE_SUBSTATS.map((k) => (
            <div key={k} className="flex items-center justify-between gap-3">
              <span className="text-[14px] text-ink-muted">{shortStat(k)}</span>
              <div role="radiogroup" aria-label={`Importance de ${shortStat(k)}`} className="inline-flex rounded-md border border-line-strong p-0.5">
                {STEPS.map((s) => {
                  const active = snap(weights[k]) === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setWeights({ ...weights, [k]: s })}
                      className={cx('num min-h-11 w-11 rounded-[7px] text-[13px] transition-colors', active ? 'bg-primary font-semibold text-on-primary' : 'text-ink-muted hover:text-ink')}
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

      <section aria-labelledby="be-m">
        <h3 id="be-m" className="mb-3 text-[15px] font-semibold">
          Stats principales acceptées
        </h3>
        <div className="grid gap-5 sm:grid-cols-2">
          {VARIABLE_SLOTS.map((slot) => (
            <div key={slot} role="group" aria-labelledby={`be-m-${slot}`}>
              <p id={`be-m-${slot}`} className="mb-1.5 text-[13px] font-medium text-ink">
                {SLOT_LABEL_FR[slot]}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {mainStatPool(slot).map((m) => {
                  const on = mainStats[slot].includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setMainStats({ ...mainStats, [slot]: toggle(mainStats[slot], m) })}
                      className={cx(
                        'min-h-11 rounded-md border px-3 text-[13px] transition-colors',
                        on ? 'border-transparent bg-primary font-semibold text-on-primary' : 'border-line-strong text-ink-muted hover:text-ink active:bg-surface-2',
                      )}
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

      <section className="grid gap-6 sm:grid-cols-2">
        {(['cavern', 'planar'] as const).map((kind) => {
          const selected = kind === 'cavern' ? cavernSets : planarSets;
          const set = kind === 'cavern' ? setCavernSets : setPlanarSets;
          return (
            <fieldset key={kind}>
              <legend className="mb-2 text-[15px] font-semibold">{kind === 'cavern' ? 'Sets de caverne acceptés' : 'Sets planaires acceptés'}</legend>
              <div className="max-h-56 overflow-y-auto rounded-md border border-line-strong p-1.5">
                {allSets
                  .filter((s) => s.kind === kind)
                  .map((s) => (
                    <label key={s.id} className="flex min-h-11 items-center gap-2.5 rounded-sm px-2 text-[14px] hover:bg-surface-2">
                      <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={selected.includes(s.id)} onChange={() => set(toggle(selected, s.id))} />
                      {s.name}
                    </label>
                  ))}
              </div>
              <p className="mt-1.5 text-[13px] text-ink-faint">Aucune case cochée : le set ne sera pas vérifié.</p>
            </fieldset>
          );
        })}
      </section>

      <section aria-labelledby="be-t">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 id="be-t" className="text-[15px] font-semibold">
            Stats à atteindre
          </h3>
          <Button variant="ghost" onClick={() => setThresholds([...thresholds, { stat: 'spd', min: 0, context: 'oc' }])}>
            Ajouter une stat
          </Button>
        </div>
        <div className="space-y-4">
          {thresholds.map((t, i) => (
            <div key={i} className="flex flex-wrap items-end gap-3 border-b border-line pb-4 last:border-0 last:pb-0">
              <div>
                <Label htmlFor={`thr-stat-${i}`}>Stat</Label>
                <select
                  id={`thr-stat-${i}`}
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
              </div>
              {(['min', 'max'] as const).map((b) => (
                <div key={b}>
                  <Label htmlFor={`thr-${b}-${i}`}>{b === 'min' ? 'Minimum' : 'Maximum'}</Label>
                  <input
                    id={`thr-${b}-${i}`}
                    inputMode="decimal"
                    className="field num w-24"
                    value={t[b] ?? ''}
                    onChange={(e) => {
                      const v = e.target.value === '' ? undefined : Number(e.target.value);
                      setThresholds(thresholds.map((x, j) => (j === i ? { ...x, [b]: v !== undefined && Number.isFinite(v) ? v : undefined } : x)));
                    }}
                  />
                </div>
              ))}
              <div>
                <Label htmlFor={`thr-ctx-${i}`}>Mesurée</Label>
                <select
                  id={`thr-ctx-${i}`}
                  className="field"
                  value={t.context}
                  onChange={(e) => setThresholds(thresholds.map((x, j) => (j === i ? { ...x, context: e.target.value as 'oc' | 'ic' } : x)))}
                >
                  <option value="oc">hors combat</option>
                  <option value="ic">en combat</option>
                </select>
              </div>
              <Button variant="ghost" onClick={() => setThresholds(thresholds.filter((_, j) => j !== i))}>
                Retirer <span className="sr-only">{CHAR_STAT_META[t.stat].label}</span>
              </Button>
            </div>
          ))}
          {thresholds.length === 0 && <p className="text-ink-faint">Aucune stat à atteindre.</p>}
        </div>
      </section>

      <section>
        <Label htmlFor="slug" hint={build.slugOrigin === 'derived' ? '(déduit du nom anglais)' : '(personnalisé)'}>
          Adresse de la page Prydwen
        </Label>
        <input id="slug" className="field w-full max-w-sm" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().slice(0, 80))} />
        <p className="mt-1.5 text-[13px] text-ink-faint">Le dernier morceau de l’adresse, par exemple « castorice ». À changer seulement si le lien Guide Prydwen ne marche pas.</p>
      </section>

      {error && (
        <p role="alert" className="text-fail">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-5">
        <Button variant="primary" onClick={save}>
          Enregistrer mes critères
        </Button>
        <Button onClick={onClose}>Annuler</Button>
        {existing && (
          <Button
            variant="danger"
            onClick={() => {
              const previous = state.customBuilds[build.profileId];
              dispatch({ type: 'setCustomBuild', profileId: build.profileId, override: undefined });
              toast({ message: 'Retour au build conseillé.', undo: () => dispatch({ type: 'setCustomBuild', profileId: build.profileId, override: previous }) });
              onClose();
            }}
          >
            Revenir au build conseillé
          </Button>
        )}
        {existing && <span className="ml-auto text-[13px] text-ink-faint">Modifié le <Num>{new Date(existing.updatedAt).toLocaleDateString('fr-FR')}</Num></span>}
      </div>
    </div>
  );
}

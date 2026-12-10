/**
 * Fiche personnage + Gap Analysis :
 * paliers avec delta exact, To-Do priorisée, build recommandé (avec origine de chaque donnée),
 * 6 emplacements notés, saisie manuelle des stats / traces.
 */
import { useState } from 'react';
import { CHAR_STAT_KEYS, CHAR_STAT_META, RELIC_SLOTS, SLOT_LABEL_FR, type RelicSlot } from '../../domain/stats';
import type { TraceKey } from '../../domain/types';
import { BOX, FRIBBELS_URL, PRYDWEN_BASE, ROLL_TABLE, getCharacter, getLightCone, labels, profileDisplayName } from '../../data/gameData';
import { weightCoherenceWarnings } from '../../engine/buildResolver';
import { formatThreshold, traceLabel } from '../../engine/gapAnalysis';
import { effectiveWeights, scoreRelic, targetFromBuild } from '../../engine/relicScorer';
import { FLAT_TO_PERCENT, type SubstatKey } from '../../domain/stats';
import { useAccount } from '../../store/AccountStore';
import { setName, useDerived } from '../../store/useDerived';
import { href } from '../router';
import { fmtStatValue, shortStat } from '../format';
import { BuildEditor } from '../components/BuildEditor';
import { RelicForm, draftFromRelic, emptyDraft, relicFromDraft, type RelicDraft } from '../components/RelicForm';
import { NegativeBanner, RelicScoreView } from '../components/RelicScoreView';
import { Bar, Button, CharIcon, ConfidenceBadge, Label, Num, OriginTag, Panel, PercentBar, RarityMark, STATUS_META, VerdictTag, cx } from '../components/primitives';

const TODO_KIND_LABEL = { alert: 'Alerte', trace: 'Trace', 'weak-relic': 'Relique', threshold: 'Palier', 'light-cone': 'Cône', farm: 'Farm' } as const;
const ROLE_LABEL = { MAIN_DPS: 'Main DPS', SUB_DPS: 'Sub-DPS', SUPPORT: 'Support', SUSTAIN: 'Sustain' } as const;
const TRACE_KEYS: TraceKey[] = ['basic', 'enhancedBasic', 'skill', 'ultimate', 'talent', 'memoSkill', 'memoTalent', 'elationSkill'];

export function CharacterView({ profileId }: { profileId: string }) {
  const { state, dispatch } = useAccount();
  const { buildById, reports } = useDerived();
  const [editingBuild, setEditingBuild] = useState(false);
  const [editingSlot, setEditingSlot] = useState<RelicSlot | null>(null);
  const [draft, setDraft] = useState<RelicDraft | null>(null);

  const profile = BOX.find((p) => p.id === profileId);
  const c = getCharacter(profileId);
  const build = buildById.get(profileId);
  const report = reports.get(profileId);
  const ch = state.characters[profileId];
  if (!profile || !c || !build || !report) return <p>Personnage introuvable.</p>;

  const name = profileDisplayName(profile);
  const activeOption = build.setOptions.find((o) => o.id === ch?.activeSetOption) ?? build.setOptions[0];
  const coherence = weightCoherenceWarnings(build, (s) => CHAR_STAT_META[s].substat);

  const openSlot = (slot: RelicSlot) => {
    const r = ch?.relics[slot];
    setDraft(r ? draftFromRelic(r) : emptyDraft(slot, slot === 'NECK' || slot === 'OBJECT' ? (activeOption?.planar[0] ?? '') : (activeOption?.cavern[0]?.anyOf[0] ?? '')));
    setEditingSlot(slot);
  };
  const draftResult = draft ? relicFromDraft(draft) : null;
  const liveScore = draftResult?.relic && draftResult.errors.length === 0 ? scoreRelic(draftResult.relic, targetFromBuild(build, draftResult.relic.setId, ch?.activeSetOption), ROLL_TABLE, state.settings.verdictThresholds) : null;

  return (
    <div className="space-y-5">
      <a href={href({ name: 'box' })} className="text-[12px] text-ink-muted hover:text-ink">
        Retour à la box
      </a>

      <header className="flex flex-wrap items-start gap-4">
        <CharIcon profileId={profileId} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold">{name}</h1>
            <RarityMark rarity={c.rarity} />
            <ConfidenceBadge confidence={build.confidence} />
            {build.role && <span className="text-[12px] text-ink-muted">{ROLE_LABEL[build.role]}</span>}
          </div>
          <p className="text-ink-muted">
            {labels.paths[c.path]} · {labels.elements[c.element]?.name}
            {ch && (
              <>
                {' '}
                · source {ch.source === 'demo' ? <span className="text-transition">DÉMO (données d'exemple)</span> : ch.source} · màj <Num>{ch.updatedAt.slice(0, 10)}</Num>
              </>
            )}
          </p>
          <p className="mt-1 flex flex-wrap gap-3 text-[12px]">
            <a className="text-ink-muted underline hover:text-ink" href={`${PRYDWEN_BASE}${encodeURIComponent(build.prydwenSlug)}`} target="_blank" rel="noopener noreferrer">
              Fiche Prydwen
            </a>
            <a className="text-ink-muted underline hover:text-ink" href={FRIBBELS_URL} target="_blank" rel="noopener noreferrer">
              Fribbels Optimizer
            </a>
            <a className="text-ink-muted underline hover:text-ink" href={href({ name: 'drop', profileId })}>
              Tester un drop pour ce perso
            </a>
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className={cx('text-[12px] font-medium', STATUS_META[report.status].cls)}>{STATUS_META[report.status].label}</p>
            <PercentBar value={report.completion.overall} />
          </div>
          <Button variant="primary" onClick={() => setEditingBuild((v) => !v)} aria-expanded={editingBuild}>
            Éditer les critères de build
          </Button>
        </div>
      </header>

      {editingBuild && (
        <Panel title="Critères de build (surcharge CUSTOM)">
          <BuildEditor build={build} onClose={() => setEditingBuild(false)} />
        </Panel>
      )}

      <NegativeBanner messages={report.alerts} />
      {coherence.length > 0 && (
        <div className="rounded-sm border border-transition/40 bg-transition/10 px-3 py-2 text-[12px] text-transition">
          {coherence.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <Panel title="Paliers" actions={<OriginTag origin={build.thresholdOrigin} />}>
            {report.thresholds.length === 0 ? (
              <p className="text-ink-muted">Aucun palier défini pour ce personnage. Ajoute-en via « Éditer les critères de build ».</p>
            ) : (
              <ul className="space-y-3">
                {report.thresholds.map((t, i) => (
                  <li key={i}>
                    <div className="mb-1 flex items-baseline justify-between gap-2">
                      <Num className={cx(t.status === 'fail' ? (t.threshold.blocking ? 'text-garbage' : 'text-transition') : t.status === 'ok' ? 'text-valid' : 'text-ink-muted')}>
                        {formatThreshold(t)}
                      </Num>
                      <span className="text-[11px] text-ink-faint">{t.threshold.note ?? (t.threshold.blocking ? 'bloquant' : '')}</span>
                    </div>
                    <Bar progress={t.progress} tone={t.status === 'ok' ? 'ok' : t.status === 'fail' ? 'fail' : 'neutral'} label={formatThreshold(t)} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="To-Do priorisée">
            {report.todo.length === 0 ? (
              <p className="text-valid">Rien à faire : tous les critères connus sont remplis.</p>
            ) : (
              <ol className="space-y-1.5">
                {report.todo.map((t, i) => (
                  <li key={i} className="flex gap-3">
                    <Num className="w-6 shrink-0 text-ink-faint">P{t.priority}</Num>
                    <span className={cx('w-14 shrink-0 text-[11px] uppercase', t.kind === 'alert' ? 'text-garbage' : 'text-ink-faint')}>{TODO_KIND_LABEL[t.kind]}</span>
                    <span>{t.message}</span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <Panel title="Build recommandé" actions={<OriginTag origin={build.setOrigin} />}>
          <div className="space-y-4">
            {build.setOptions.length > 0 ? (
              <div>
                <Label htmlFor="set-opt">Option de sets active</Label>
                <select
                  id="set-opt"
                  className="field w-full"
                  value={activeOption?.id ?? ''}
                  onChange={(e) => dispatch({ type: 'patchCharacter', profileId, patch: { activeSetOption: e.target.value } })}
                >
                  {build.setOptions.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {activeOption && (
                  <ul className="mt-2 space-y-0.5 text-[13px] text-ink-muted">
                    {activeOption.cavern.map((cv, i) => (
                      <li key={i}>
                        <Num>{cv.count}p</Num> {cv.anyOf.map(setName).join(' ou ')}
                      </li>
                    ))}
                    {activeOption.planar.length > 0 && (
                      <li>
                        <Num>2p</Num> {activeOption.planar.map(setName).join(' ou ')}
                      </li>
                    )}
                    {activeOption.note && <li className="text-transition">{activeOption.note}</li>}
                  </ul>
                )}
                {report.setCheck && (
                  <p className={cx('mt-1 text-[12px]', report.setCheck.satisfied ? 'text-valid' : 'text-transition')}>
                    {report.setCheck.satisfied ? 'Bonus de sets actifs.' : `Bonus manquants : ${report.setCheck.missing.map((m) => `${m.count}p ${m.setIds.map(setName).join(' / ')}`).join(' ; ')}`}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-transition">
                Sets non fournis pour ce personnage (badge POIDS COMMUNAUTÉ). Définis les sets acceptés via « Éditer les critères » pour fiabiliser le scan cross-box.
              </p>
            )}

            <div>
              <h3 className="mb-1 text-[12px] font-semibold">Main stats</h3>
              <table className="w-full text-[13px]">
                <tbody>
                  {(['BODY', 'FOOT', 'NECK', 'OBJECT'] as const).map((s) => (
                    <tr key={s} className="border-t border-line">
                      <td className="py-1 text-ink-muted">{SLOT_LABEL_FR[s]}</td>
                      <td className="py-1">{build.mainStats[s].stats.map(shortStat).join(' / ') || '—'}</td>
                      <td className="py-1 text-right">
                        <OriginTag origin={build.mainStats[s].origin} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-[12px] font-semibold">Poids effectifs des sous-stats</h3>
                <OriginTag origin={build.weightOrigin} />
              </div>
              <p className="num text-[12px] text-ink-muted">
                {(Object.entries(effectiveWeights(build.weights, [...build.negativeRules, ...(activeOption?.negativeRules ?? [])])) as [SubstatKey, number][])
                  .filter(([, w]) => w > 0)
                  .sort((a, b) => b[1] - a[1])
                  .map(([k, w]) => `${shortStat(k)} ${Math.round(w * 100) / 100}${FLAT_TO_PERCENT[k] ? '*' : ''}`)
                  .join(' · ') || 'aucun'}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-faint">* stat plate = 40 % du poids de son équivalent %. Stats interdites par une règle négative = 0.</p>
            </div>

            <div>
              <h3 className="mb-1 text-[12px] font-semibold">Cônes de lumière</h3>
              {build.lightCones.length === 0 ? (
                <p className="text-ink-muted">Non fournis dans la spec vérifiée.</p>
              ) : (
                <ol className="space-y-0.5 text-[13px]">
                  {build.lightCones.map((l) => (
                    <li key={l.id} className={cx(ch?.lightCone?.id === l.id && 'text-valid')}>
                      <Num className="text-ink-faint">#{l.rank}</Num> {getLightCone(l.id)?.name ?? l.id}
                      {l.superimposition && <Num className="text-ink-faint"> S{l.superimposition}</Num>}
                      {l.note && <span className="text-ink-faint"> — {l.note}</span>}
                      {ch?.lightCone?.id === l.id && <span className="text-[11px]"> (équipé)</span>}
                    </li>
                  ))}
                </ol>
              )}
              {ch?.lightCone && !build.lightCones.some((l) => l.id === ch.lightCone?.id) && (
                <p className="mt-1 text-[12px] text-ink-muted">
                  Équipé : {getLightCone(ch.lightCone.id)?.name ?? ch.lightCone.id} <Num>S{ch.lightCone.superimposition}</Num>
                </p>
              )}
            </div>

            <div>
              <h3 className="mb-1 text-[12px] font-semibold">Traces (priorité)</h3>
              {build.traces.length === 0 ? (
                <p className="text-ink-muted">Non fournies dans la spec vérifiée.</p>
              ) : (
                <ul className="space-y-0.5 text-[13px]">
                  {build.traces.map((t) => (
                    <li key={t.trace}>
                      <Num className="text-ink-faint">P{t.rank}</Num> {traceLabel(t.trace)}{' '}
                      <Num className="text-ink-muted">
                        {t.keepLow ? 'laisser niv. 1' : t.target !== undefined ? `→ ${t.target}${t.targetMax ? `–${t.targetMax}` : ''}` : ''}
                      </Num>
                      {ch?.traces[t.trace] !== undefined && <Num className="text-ink-faint"> (actuel {ch.traces[t.trace]})</Num>}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {build.notes.length > 0 && (
              <ul className="space-y-0.5 border-t border-line pt-2 text-[12px] text-ink-faint">
                {build.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      </div>

      <Panel title="Reliques">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {RELIC_SLOTS.map((slot) => {
            const r = ch?.relics[slot];
            const s = report.relicScores[slot];
            return (
              <div key={slot} className={cx('rounded-sm border bg-surface-2 p-3', editingSlot === slot ? 'border-accent' : 'border-line')}>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[12px] font-semibold">{SLOT_LABEL_FR[slot]}</span>
                  {s && <VerdictTag verdict={s.verdict} />}
                </div>
                {r && s ? (
                  <>
                    <p className="truncate text-[12px] text-ink-muted">{setName(r.setId)}</p>
                    <p className="text-[13px]">
                      {shortStat(r.main)} <Num className="text-ink-faint">+{r.level}</Num>
                    </p>
                    <p className="num mt-1 text-[12px] text-ink-muted">{r.subs.map((x) => `${shortStat(x.stat)} ${fmtStatValue(x.stat, x.value)}`).join(' · ')}</p>
                    <p className="mt-1 text-[12px]">
                      <Num>{s.basisPerfection.toFixed(1)}%</Num>
                      <span className="text-ink-faint"> {s.basis === 'projected' ? 'projeté' : 'perfection'}</span>
                      {s.negativeHits.length > 0 && <span className="text-garbage"> · règle négative</span>}
                    </p>
                  </>
                ) : (
                  <p className="text-[12px] text-ink-faint">Emplacement vide.</p>
                )}
                <Button variant="ghost" className="mt-2 -ml-2" onClick={() => openSlot(slot)}>
                  {r ? 'Modifier' : 'Saisir'}
                </Button>
              </div>
            );
          })}
        </div>

        {editingSlot && draft && (
          <div className="mt-4 grid gap-4 border-t border-line pt-4 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-[13px] font-semibold">{SLOT_LABEL_FR[editingSlot]} — saisie</h3>
              <RelicForm draft={draft} onChange={setDraft} lockSlot />
              {draftResult && draftResult.errors.length > 0 && (
                <ul role="alert" className="mt-2 text-[12px] text-garbage">
                  {draftResult.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  disabled={!draftResult?.relic || draftResult.errors.length > 0}
                  onClick={() => {
                    if (!draftResult?.relic) return;
                    dispatch({ type: 'setRelic', profileId, slot: editingSlot, relic: draftResult.relic });
                    setEditingSlot(null);
                  }}
                >
                  Enregistrer
                </Button>
                <Button onClick={() => setEditingSlot(null)}>Annuler</Button>
                {ch?.relics[editingSlot] && (
                  <Button
                    variant="danger"
                    onClick={() => {
                      dispatch({ type: 'setRelic', profileId, slot: editingSlot, relic: undefined });
                      setEditingSlot(null);
                    }}
                  >
                    Vider l'emplacement
                  </Button>
                )}
              </div>
            </div>
            <div>{liveScore ? <RelicScoreView score={liveScore} /> : <p className="text-ink-faint">Le score s'affiche dès que la pièce est complète et cohérente.</p>}</div>
          </div>
        )}
      </Panel>

      <StatsAndTraces key={`${profileId}-${ch?.updatedAt ?? ''}`} profileId={profileId} />
    </div>
  );
}

function StatsAndTraces({ profileId }: { profileId: string }) {
  const { state, dispatch } = useAccount();
  const ch = state.characters[profileId];
  const patchStat = (k: (typeof CHAR_STAT_KEYS)[number], raw: string) => {
    const stats = { ...(ch?.stats ?? {}) };
    const v = Number(raw.replace(',', '.'));
    if (raw.trim() === '' || !Number.isFinite(v) || v < 0) delete stats[k];
    else stats[k] = Math.min(v, 1_000_000);
    dispatch({ type: 'patchCharacter', profileId, patch: { stats } });
  };
  const patchTrace = (k: TraceKey, raw: string) => {
    const traces = { ...(ch?.traces ?? {}) };
    const v = Math.trunc(Number(raw));
    if (raw.trim() === '' || !Number.isFinite(v)) delete traces[k];
    else traces[k] = Math.min(15, Math.max(0, v));
    dispatch({ type: 'patchCharacter', profileId, patch: { traces } });
  };
  return (
    <Panel title="Stats hors combat & niveaux de traces (saisie manuelle)">
      <p className="mb-3 text-[12px] text-ink-faint">Valeurs du panneau de personnage en jeu (hors combat). L'import de vitrine les remplit automatiquement ; une saisie manuelle reste prioritaire jusqu'à la prochaine synchro.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {CHAR_STAT_KEYS.map((k) => (
          <div key={k}>
            <Label htmlFor={`st-${k}`}>
              {CHAR_STAT_META[k].label}
              {CHAR_STAT_META[k].percent ? ' (%)' : ''}
            </Label>
            <input id={`st-${k}`} inputMode="decimal" className="field num w-full" defaultValue={ch?.stats[k] ?? ''} onBlur={(e) => patchStat(k, e.target.value)} />
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {TRACE_KEYS.map((k) => (
          <div key={k}>
            <Label htmlFor={`tr-${k}`}>{traceLabel(k)}</Label>
            <input id={`tr-${k}`} inputMode="numeric" className="field num w-full" defaultValue={ch?.traces[k] ?? ''} onBlur={(e) => patchTrace(k, e.target.value)} />
          </div>
        ))}
      </div>
    </Panel>
  );
}

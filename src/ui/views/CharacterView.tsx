/**
 * Fiche personnage + Gap Analysis.
 * Décision de l'écran : « que dois-je améliorer sur ce perso ? » -> la To-Do priorisée et les paliers
 * sont en tête, à côté de l'art du perso ; le build recommandé et les 6 reliques suivent.
 * QOL : ← / → pour passer au perso précédent / suivant (ordre alphabétique), persos récents mémorisés,
 * suppression d'une relique annulable.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CHAR_STAT_KEYS, CHAR_STAT_META, RELIC_SLOTS, SLOT_LABEL_FR, FLAT_TO_PERCENT, type CharStatKey, type RelicSlot, type SubstatKey } from '../../domain/stats';
import type { TraceKey } from '../../domain/types';
import { BOX, FRIBBELS_URL, PRYDWEN_BASE, ROLL_TABLE, coneArtUrl, coneIconUrl, getCharacter, getLightCone, profileDisplayName, setPieceIconUrl } from '../../data/gameData';
import { weightCoherenceWarnings } from '../../engine/buildResolver';
import { formatThreshold, traceLabel } from '../../engine/gapAnalysis';
import { effectiveWeights, scoreRelic, targetFromBuild } from '../../engine/relicScorer';
import { useAccount } from '../../store/AccountStore';
import { pushRecent, useUiPrefs } from '../../store/uiPrefs';
import { setName, useDerived } from '../../store/useDerived';
import { href } from '../router';
import { fmtStatValue, shortStat } from '../format';
import { useHotkey } from '../hooks';
import { useToast } from '../toast';
import { BuildEditor } from '../components/BuildEditor';
import { RelicForm, draftFromRelic, emptyDraft, relicFromDraft, type RelicDraft } from '../components/RelicForm';
import { NegativeBanner, RelicScoreView } from '../components/RelicScoreView';
import {
  Button,
  CharArt,
  ConfidenceBadge,
  ElementIcon,
  GameImg,
  Kbd,
  Label,
  Num,
  OriginTag,
  Panel,
  PathIcon,
  Rail,
  RarityMark,
  STATUS_META,
  StatIcon,
  TiltCard,
  VERDICT_TONE,
  VerdictTag,
  cx,
} from '../components/primitives';

const TODO_KIND_LABEL = { alert: 'Alerte', trace: 'Trace', 'weak-relic': 'Relique', threshold: 'Palier', 'light-cone': 'Cône', farm: 'Farm' } as const;
const ROLE_LABEL = { MAIN_DPS: 'Main DPS', SUB_DPS: 'Sub-DPS', SUPPORT: 'Support', SUSTAIN: 'Sustain' } as const;
const TRACE_KEYS: TraceKey[] = ['basic', 'enhancedBasic', 'skill', 'ultimate', 'talent', 'memoSkill', 'memoTalent', 'elationSkill'];
/** Icône de stat du jeu pour chaque stat de personnage (pas d'icône officielle pour l'Allégresse). */
const CHAR_STAT_ICON: Partial<Record<CharStatKey, string>> = {
  hp: 'HPDelta',
  atk: 'AttackDelta',
  def: 'DefenceDelta',
  spd: 'SpeedDelta',
  critRate: 'CriticalChanceBase',
  critDmg: 'CriticalDamageBase',
  breakEffect: 'BreakDamageAddedRatioBase',
  effectHit: 'StatusProbabilityBase',
  effectRes: 'StatusResistanceBase',
  energyRegen: 'SPRatioBase',
  healBoost: 'HealRatioBase',
};

/** Ordre de navigation précédent / suivant : alphabétique, comme le tri « Nom » de la box. */
const NAV_ORDER = [...BOX].sort((a, b) => profileDisplayName(a).localeCompare(profileDisplayName(b), 'fr')).map((p) => p.id);
const nameOf = (id: string) => {
  const p = BOX.find((b) => b.id === id);
  return p ? profileDisplayName(p) : id;
};

export function CharacterView({ profileId }: { profileId: string }) {
  const { state, dispatch } = useAccount();
  const { buildById, reports } = useDerived();
  const { update } = useUiPrefs();
  const toast = useToast();
  const [editingBuild, setEditingBuild] = useState(false);
  const [editingSlot, setEditingSlot] = useState<RelicSlot | null>(null);
  const [draft, setDraft] = useState<RelicDraft | null>(null);

  useEffect(() => {
    update((p) => ({ recentProfiles: pushRecent(p.recentProfiles, profileId) }));
  }, [profileId, update]);

  const idx = NAV_ORDER.indexOf(profileId);
  const prevId = NAV_ORDER[(idx - 1 + NAV_ORDER.length) % NAV_ORDER.length] ?? profileId;
  const nextId = NAV_ORDER[(idx + 1) % NAV_ORDER.length] ?? profileId;
  const goTo = useCallback((id: string) => {
    window.location.hash = href({ name: 'char', profileId: id });
  }, []);
  useHotkey(
    useCallback((e: KeyboardEvent) => (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey, []),
    useCallback((e: KeyboardEvent) => goTo(e.key === 'ArrowLeft' ? prevId : nextId), [goTo, prevId, nextId]),
    { enabled: editingSlot === null && !editingBuild },
  );

  const profile = BOX.find((p) => p.id === profileId);
  const c = getCharacter(profileId);
  const build = buildById.get(profileId);
  const report = reports.get(profileId);
  const ch = state.characters[profileId];
  const ticks = useMemo(() => {
    const t = state.settings.verdictThresholds;
    return [t.transition / 100, t.solid / 100, t.godRoll / 100];
  }, [state.settings.verdictThresholds]);
  if (!profile || !c || !build || !report) return <p>Personnage introuvable.</p>;

  const name = profileDisplayName(profile);
  const activeOption = build.setOptions.find((o) => o.id === ch?.activeSetOption) ?? build.setOptions[0];
  const coherence = weightCoherenceWarnings(build, (s) => CHAR_STAT_META[s].substat);
  const status = STATUS_META[report.status];

  const openSlot = (slot: RelicSlot) => {
    const r = ch?.relics[slot];
    setDraft(r ? draftFromRelic(r) : emptyDraft(slot, slot === 'NECK' || slot === 'OBJECT' ? (activeOption?.planar[0] ?? '') : (activeOption?.cavern[0]?.anyOf[0] ?? '')));
    setEditingSlot(slot);
  };
  const draftResult = draft ? relicFromDraft(draft) : null;
  const liveScore =
    draftResult?.relic && draftResult.errors.length === 0
      ? scoreRelic(draftResult.relic, targetFromBuild(build, draftResult.relic.setId, ch?.activeSetOption), ROLL_TABLE, state.settings.verdictThresholds)
      : null;

  const clearSlot = (slot: RelicSlot) => {
    const previous = ch?.relics[slot];
    dispatch({ type: 'setRelic', profileId, slot, relic: undefined });
    setEditingSlot(null);
    if (previous) {
      toast({ message: `Emplacement ${SLOT_LABEL_FR[slot]} de ${name} vidé.`, undo: () => dispatch({ type: 'setRelic', profileId, slot, relic: previous }) });
    }
  };
  const weights = (Object.entries(effectiveWeights(build.weights, [...build.negativeRules, ...(activeOption?.negativeRules ?? [])])) as [SubstatKey, number][])
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1]);
  const topCone = build.lightCones[0];

  return (
    <div className="space-y-5">
      <nav aria-label="Navigation entre personnages" className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <a href={href({ name: 'box' })} className="flex min-h-9 items-center text-ink-muted hover:text-ink">
          Retour à la box
        </a>
        <span className="flex items-center gap-1">
          <a href={href({ name: 'char', profileId: prevId })} className="flex min-h-9 items-center rounded-sm px-2 text-ink-muted hover:bg-surface-2 hover:text-ink" aria-label={`Personnage précédent : ${nameOf(prevId)}`}>
            <Kbd>←</Kbd>
            <span className="ml-1.5 hidden sm:inline">{nameOf(prevId)}</span>
          </a>
          <a href={href({ name: 'char', profileId: nextId })} className="flex min-h-9 items-center rounded-sm px-2 text-ink-muted hover:bg-surface-2 hover:text-ink" aria-label={`Personnage suivant : ${nameOf(nextId)}`}>
            <span className="mr-1.5 hidden sm:inline">{nameOf(nextId)}</span>
            <Kbd>→</Kbd>
          </a>
        </span>
      </nav>

      {/* En-tête : l'art est le point focal visuel, la To-Do le point focal de décision. */}
      <section className="grid gap-5 lg:grid-cols-[minmax(220px,300px)_minmax(0,1fr)]">
        <TiltCard max={6} className="mx-auto w-full max-w-[240px] sm:max-w-[300px] lg:max-w-none">
          <div className="tilt-lift relative overflow-hidden rounded-lg border border-line">
            <CharArt profileId={profileId} width={376} height={512} priority layered className="aspect-[3/4]" />
            <div className="tilt-layer-plate absolute top-2 left-2 flex gap-1.5 rounded-sm bg-bg/75 px-1.5 py-1">
              <ElementIcon element={c.element} size={22} />
              <PathIcon path={c.path} size={22} />
            </div>
          </div>
        </TiltCard>

        <div className="min-w-0 space-y-4">
          <header className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="text-[34px] leading-none font-bold">{name}</h1>
              <RarityMark rarity={c.rarity} />
              <ConfidenceBadge confidence={build.confidence} />
            </div>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-muted">
              <PathIcon path={c.path} withLabel />
              <ElementIcon element={c.element} withLabel />
              {build.role && <span>{ROLE_LABEL[build.role]}</span>}
              {ch && (
                <span>
                  source {ch.source === 'demo' ? <span className="text-transition">DÉMO (données d'exemple)</span> : ch.source} · màj <Num>{ch.updatedAt.slice(0, 10)}</Num>
                </span>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <div className="min-w-[220px] flex-1">
                <p className="mb-1 flex items-baseline justify-between text-[13px]">
                  <span className={cx('font-semibold', status.cls)}>{status.label}</span>
                  <Num className="text-ink-muted">{report.completion.overall === null ? 'aucune donnée' : `${Math.round(report.completion.overall * 100)} %`}</Num>
                </p>
                <Rail progress={report.completion.overall ?? 0} tone={report.status === 'ALERT' ? 'fail' : report.status === 'VALIDATED' ? 'ok' : 'warn'} label={`Complétion de ${name}`} />
              </div>
              <Button variant="primary" onClick={() => setEditingBuild((v) => !v)} aria-expanded={editingBuild}>
                Éditer les critères de build
              </Button>
            </div>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
              <a className="text-ink-muted underline hover:text-ink" href={`${PRYDWEN_BASE}${encodeURIComponent(build.prydwenSlug)}`} target="_blank" rel="noopener noreferrer">
                Fiche Prydwen (nouvel onglet)
              </a>
              <a className="text-ink-muted underline hover:text-ink" href={FRIBBELS_URL} target="_blank" rel="noopener noreferrer">
                Fribbels Optimizer (nouvel onglet)
              </a>
              <a className="text-ink-muted underline hover:text-ink" href={href({ name: 'drop', profileId })}>
                Tester un drop pour ce perso
              </a>
            </p>
          </header>

          <NegativeBanner messages={report.alerts} />
          {coherence.length > 0 && (
            <div className="rounded-sm border border-transition/40 bg-transition/10 px-3 py-2 text-[12px] text-transition">
              {coherence.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          )}

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="To-Do priorisée">
              {report.todo.length === 0 ? (
                <p className={ch ? 'text-valid' : 'text-ink-muted'}>
                  {ch ? 'Rien à faire : tous les critères connus sont remplis.' : 'Aucune donnée pour ce perso : importe ta vitrine ou saisis ses reliques plus bas.'}
                </p>
              ) : (
                <ol className="space-y-2">
                  {report.todo.map((t, i) => (
                    <li key={i} className="flex gap-3">
                      <Num className="w-6 shrink-0 text-ink-faint">P{t.priority}</Num>
                      <span className={cx('w-14 shrink-0 text-[12px]', t.kind === 'alert' ? 'text-garbage-ink' : 'text-ink-faint')}>{TODO_KIND_LABEL[t.kind]}</span>
                      <span>{t.message}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>

            <Panel title="Paliers" actions={<OriginTag origin={build.thresholdOrigin} />}>
              {report.thresholds.length === 0 ? (
                <p className="text-ink-muted">Aucun palier défini pour ce personnage. Ajoute-en via « Éditer les critères de build ».</p>
              ) : (
                <ul className="space-y-3">
                  {report.thresholds.map((t, i) => {
                    const icon = CHAR_STAT_ICON[t.threshold.stat];
                    return (
                      <li key={i}>
                        <div className="mb-1 flex items-baseline justify-between gap-2">
                          <span className="flex items-center gap-1.5">
                            {icon && <StatIcon stat={icon} size={16} />}
                            <Num className={cx(t.status === 'fail' ? (t.threshold.blocking ? 'text-garbage-ink' : 'text-transition') : t.status === 'ok' ? 'text-valid' : 'text-ink-muted')}>
                              {formatThreshold(t)}
                            </Num>
                          </span>
                          <span className="text-[12px] text-ink-faint">{t.threshold.note ?? (t.threshold.blocking ? 'bloquant' : '')}</span>
                        </div>
                        <Rail progress={t.progress} tone={t.status === 'ok' ? 'ok' : t.status === 'fail' ? (t.threshold.blocking ? 'fail' : 'warn') : 'neutral'} label={formatThreshold(t)} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      </section>

      {editingBuild && (
        <Panel title="Critères de build (surcharge CUSTOM)">
          <BuildEditor build={build} onClose={() => setEditingBuild(false)} />
        </Panel>
      )}

      <Panel title="Reliques" actions={<span className="text-[12px] text-ink-faint">graduations : seuils transition / solide / god roll</span>}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {RELIC_SLOTS.map((slot) => {
            const r = ch?.relics[slot];
            const s = report.relicScores[slot];
            return (
              <article key={slot} className={cx('rounded-md border bg-surface-2 p-3', editingSlot === slot ? 'border-accent' : 'border-line')}>
                <div className="flex items-start gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-sm bg-bg">
                    {r ? (
                      <GameImg src={setPieceIconUrl(r.setId, slot)} width={44} height={44} alt="" fallback={<span className="text-[11px] text-ink-faint">{SLOT_LABEL_FR[slot]}</span>} />
                    ) : (
                      <span aria-hidden className="text-[18px] text-ink-faint">+</span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[15px] font-semibold">{SLOT_LABEL_FR[slot]}</h3>
                      {s && <VerdictTag verdict={s.verdict} />}
                    </div>
                    {r ? (
                      <>
                        <p className="truncate text-[12px] text-ink-muted" title={setName(r.setId)}>
                          {setName(r.setId)}
                        </p>
                        <p className="flex items-center gap-1.5 text-[13px]">
                          <StatIcon stat={r.main} size={15} />
                          {shortStat(r.main)} <Num className="text-ink-faint">+{r.level}</Num>
                        </p>
                      </>
                    ) : (
                      <p className="text-[12px] text-ink-faint">Emplacement vide.</p>
                    )}
                  </div>
                </div>
                {r && s && (
                  <>
                    <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px] text-ink-muted">
                      {r.subs.map((x) => (
                        <li key={x.stat} className="flex items-center gap-1">
                          <StatIcon stat={x.stat} size={13} />
                          <span>{shortStat(x.stat)}</span>
                          <Num className="ml-auto text-ink">{fmtStatValue(x.stat, x.value)}</Num>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2.5">
                      <p className="mb-1 flex items-baseline justify-between text-[12px]">
                        <span className="text-ink-faint">{s.basis === 'projected' ? 'perfection projetée +15' : 'perfection'}</span>
                        <Num>{s.basisPerfection.toFixed(1)}%</Num>
                      </p>
                      <Rail progress={s.basisPerfection / 100} tone={VERDICT_TONE[s.verdict]} ticks={ticks} label={`Perfection ${SLOT_LABEL_FR[slot]}`} />
                      {s.negativeHits.length > 0 && <p className="mt-1 text-[12px] text-garbage-ink">Règle négative touchée</p>}
                    </div>
                  </>
                )}
                <Button variant="ghost" className="mt-2 -ml-2" onClick={() => openSlot(slot)} aria-expanded={editingSlot === slot}>
                  {r ? 'Modifier' : 'Saisir'} <span className="sr-only">{SLOT_LABEL_FR[slot]}</span>
                </Button>
              </article>
            );
          })}
        </div>

        {editingSlot && draft && (
          <div className="mt-4 grid gap-4 border-t border-line pt-4 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-[16px] font-semibold">Saisie : {SLOT_LABEL_FR[editingSlot]}</h3>
              <RelicForm draft={draft} onChange={setDraft} lockSlot />
              {draftResult && draftResult.errors.length > 0 && (
                <ul role="alert" className="mt-2 text-[12px] text-garbage-ink">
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
                    const previous = ch?.relics[editingSlot];
                    const slot = editingSlot;
                    dispatch({ type: 'setRelic', profileId, slot, relic: draftResult.relic });
                    setEditingSlot(null);
                    toast({
                      message: `Emplacement ${SLOT_LABEL_FR[slot]} enregistré.`,
                      tone: 'success',
                      undo: () => dispatch({ type: 'setRelic', profileId, slot, relic: previous }),
                    });
                  }}
                >
                  Enregistrer la pièce
                </Button>
                <Button onClick={() => setEditingSlot(null)}>Fermer sans enregistrer</Button>
                {ch?.relics[editingSlot] && (
                  <Button variant="danger" onClick={() => clearSlot(editingSlot)}>
                    Vider l'emplacement
                  </Button>
                )}
              </div>
            </div>
            <div>{liveScore ? <RelicScoreView score={liveScore} /> : <p className="text-ink-faint">Le score s'affiche dès que la pièce est complète et cohérente.</p>}</div>
          </div>
        )}
      </Panel>

      <Panel title="Build recommandé" actions={<OriginTag origin={build.setOrigin} />}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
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
                  <ul className="mt-2 space-y-1.5 text-[13px]">
                    {activeOption.cavern.map((cv, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <span className="flex -space-x-2">
                          {cv.anyOf.slice(0, 3).map((id) => (
                            <GameImg key={id} src={setPieceIconUrl(id, 'BODY')} width={30} height={30} className="rounded-sm bg-bg" />
                          ))}
                        </span>
                        <span>
                          <Num className="text-ink-muted">{cv.count}p</Num> {cv.anyOf.map(setName).join(' ou ')}
                        </span>
                      </li>
                    ))}
                    {activeOption.planar.length > 0 && (
                      <li className="flex items-center gap-2">
                        <span className="flex -space-x-2">
                          {activeOption.planar.slice(0, 3).map((id) => (
                            <GameImg key={id} src={setPieceIconUrl(id, 'NECK')} width={30} height={30} className="rounded-sm bg-bg" />
                          ))}
                        </span>
                        <span>
                          <Num className="text-ink-muted">2p</Num> {activeOption.planar.map(setName).join(' ou ')}
                        </span>
                      </li>
                    )}
                    {activeOption.note && <li className="text-transition">{activeOption.note}</li>}
                  </ul>
                )}
                {report.setCheck && (
                  <p className={cx('mt-2 text-[12px]', report.setCheck.satisfied ? 'text-valid' : 'text-transition')}>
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
              <h3 className="mb-1 text-[15px] font-semibold">Main stats</h3>
              <table className="w-full text-[13px]">
                <tbody>
                  {(['BODY', 'FOOT', 'NECK', 'OBJECT'] as const).map((s) => (
                    <tr key={s} className="border-t border-line">
                      <td className="py-1.5 text-ink-muted">{SLOT_LABEL_FR[s]}</td>
                      <td className="py-1.5">
                        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          {build.mainStats[s].stats.length === 0
                            ? 'non fourni'
                            : build.mainStats[s].stats.map((m) => (
                                <span key={m} className="inline-flex items-center gap-1">
                                  <StatIcon stat={m} size={14} />
                                  {shortStat(m)}
                                </span>
                              ))}
                        </span>
                      </td>
                      <td className="py-1.5 text-right">
                        <OriginTag origin={build.mainStats[s].origin} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-[15px] font-semibold">Poids effectifs des sous-stats</h3>
                <OriginTag origin={build.weightOrigin} />
              </div>
              {weights.length === 0 ? (
                <p className="text-ink-muted">aucun</p>
              ) : (
                <ul className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                  {weights.map(([k, w]) => (
                    <li key={k} className="flex items-center gap-1.5 text-[12px]">
                      <StatIcon stat={k} size={13} />
                      <span className="text-ink-muted">
                        {shortStat(k)}
                        {FLAT_TO_PERCENT[k] ? '*' : ''}
                      </span>
                      <span className="h-1 flex-1 rounded-full bg-surface-3">
                        <span className="block h-1 rounded-full bg-ink-muted" style={{ width: `${w * 100}%` }} />
                      </span>
                      <Num className="w-8 text-right">{Math.round(w * 100) / 100}</Num>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-[12px] text-ink-faint">* stat plate = 40 % du poids de son équivalent %. Stats interdites par une règle négative = 0.</p>
            </div>

            {build.notes.length > 0 && (
              <ul className="space-y-0.5 border-t border-line pt-2 text-[12px] text-ink-faint">
                {build.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <h3 className="mb-2 text-[15px] font-semibold">Cônes de lumière</h3>
              {build.lightCones.length === 0 ? (
                <p className="text-ink-muted">Non fournis dans la spec vérifiée.</p>
              ) : (
                <div className="flex gap-4">
                  {topCone && (
                    <TiltCard className="w-28 shrink-0 sm:w-32">
                      <GameImg
                        src={coneArtUrl(topCone.id)}
                        width={348}
                        height={408}
                        alt={`Art du cône ${getLightCone(topCone.id)?.name ?? ''}`}
                        className="tilt-layer-art h-auto w-full"
                        fallback={<GameImg src={coneIconUrl(topCone.id)} width={96} height={96} />}
                      />
                    </TiltCard>
                  )}
                  <ol className="min-w-0 flex-1 space-y-1.5 text-[13px]">
                    {build.lightCones.map((l) => {
                      const equipped = ch?.lightCone?.id === l.id;
                      return (
                        <li key={l.id} className={cx('flex items-center gap-2', equipped && 'text-valid')}>
                          <GameImg src={coneIconUrl(l.id)} width={30} height={30} className="shrink-0 rounded-sm bg-bg" />
                          <span className="min-w-0">
                            <Num className="text-ink-faint">#{l.rank}</Num> {getLightCone(l.id)?.name ?? l.id}
                            {l.superimposition && <Num className="text-ink-faint"> S{l.superimposition}</Num>}
                            {l.note && <span className="text-ink-faint"> ({l.note})</span>}
                            {equipped && <span className="text-[12px]"> · équipé</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
              {ch?.lightCone && !build.lightCones.some((l) => l.id === ch.lightCone?.id) && (
                <p className="mt-2 text-[12px] text-ink-muted">
                  Équipé : {getLightCone(ch.lightCone.id)?.name ?? ch.lightCone.id} <Num>S{ch.lightCone.superimposition}</Num>
                </p>
              )}
            </div>

            <div>
              <h3 className="mb-1 text-[15px] font-semibold">Traces (priorité)</h3>
              {build.traces.length === 0 ? (
                <p className="text-ink-muted">Non fournies dans la spec vérifiée.</p>
              ) : (
                <ul className="space-y-1 text-[13px]">
                  {build.traces.map((t) => (
                    <li key={t.trace}>
                      <Num className="text-ink-faint">P{t.rank}</Num> {traceLabel(t.trace)}{' '}
                      <Num className="text-ink-muted">{t.keepLow ? 'laisser niv. 1' : t.target !== undefined ? `→ ${t.target}${t.targetMax ? `–${t.targetMax}` : ''}` : ''}</Num>
                      {ch?.traces[t.trace] !== undefined && <Num className="text-ink-faint"> (actuel {ch.traces[t.trace]})</Num>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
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
      <p className="mb-3 text-[12px] text-ink-faint">
        Valeurs du panneau de personnage en jeu (hors combat). L'import de vitrine les remplit automatiquement ; une saisie manuelle reste prioritaire jusqu'à la prochaine synchro. Enregistrement à la sortie du champ.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {CHAR_STAT_KEYS.map((k) => (
          <div key={k}>
            <Label htmlFor={`st-${k}`}>
              <span className="inline-flex items-center gap-1">
                {CHAR_STAT_ICON[k] && <StatIcon stat={CHAR_STAT_ICON[k]} size={13} />}
                {CHAR_STAT_META[k].label}
                {CHAR_STAT_META[k].percent ? ' (%)' : ''}
              </span>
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

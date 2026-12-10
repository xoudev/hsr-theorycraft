/**
 * Testeur rapide de drop : « Garbage ou À garder ? ».
 * Calcul Fribbels pour la cible choisie + scan cross-box automatique sur les 51 profils.
 * Le verdict « À RECYCLER » n'apparaît que si AUCUN profil ne dépasse le seuil « Solide ».
 */
import { useMemo, useState } from 'react';
import { BOX, ROLL_TABLE, profileDisplayName } from '../../data/gameData';
import { diagnoseDrop } from '../../engine/crossBox';
import { useAccount } from '../../store/AccountStore';
import { useDerived } from '../../store/useDerived';
import { href } from '../router';
import { RelicForm, emptyDraft, relicFromDraft, type RelicDraft } from '../components/RelicForm';
import { RelicScoreView } from '../components/RelicScoreView';
import { Button, CharIcon, Label, Num, Panel, VerdictTag, cx } from '../components/primitives';

const nameOf = (id: string) => {
  const p = BOX.find((b) => b.id === id);
  return p ? profileDisplayName(p) : id;
};

export function DropTesterView({ initialTarget }: { initialTarget?: string }) {
  const { state } = useAccount();
  const { builds, buildById } = useDerived();
  const [target, setTarget] = useState<string>(initialTarget ?? '');
  const [draft, setDraft] = useState<RelicDraft>(() => emptyDraft('BODY'));

  const { relic, errors } = relicFromDraft(draft);
  const activeOptions = useMemo(
    () => Object.fromEntries(Object.values(state.characters).map((c) => [c.profileId, c.activeSetOption])),
    [state.characters],
  );
  const diagnosis =
    relic && errors.length === 0 && relic.subs.length > 0
      ? diagnoseDrop(relic, target ? buildById.get(target) : undefined, builds, ROLL_TABLE, {
          thresholds: state.settings.verdictThresholds,
          includeUnknownSets: state.settings.crossBoxIncludeUnknownSets,
          activeOptions,
        })
      : null;

  const sortedProfiles = [...BOX].sort((a, b) => profileDisplayName(a).localeCompare(profileDisplayName(b), 'fr'));
  const solid = state.settings.verdictThresholds.solid;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-lg font-semibold">Testeur de drop</h1>
        <p className="text-ink-muted">
          Garbage ou à garder ? Rolls pondérés Fribbels pour la cible + vérification automatique sur toute la box (seuil cross-box <Num>{solid}%</Num>).
        </p>
      </header>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Pièce" actions={<Button variant="ghost" onClick={() => setDraft(emptyDraft(draft.slot))}>Réinitialiser</Button>}>
          <div className="mb-4">
            <Label htmlFor="drop-target">Personnage cible (optionnel)</Label>
            <select id="drop-target" className="field w-full" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Aucun — scanner toute la box</option>
              {sortedProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {profileDisplayName(p)}
                  {buildById.get(p.id)?.confidence === 'VERIFIED' ? ' (vérifié)' : ''}
                </option>
              ))}
            </select>
          </div>
          <RelicForm draft={draft} onChange={setDraft} />
          {errors.length > 0 && draft.setId && (
            <ul role="alert" className="mt-3 text-[12px] text-garbage">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-5">
          {!diagnosis ? (
            <Panel title="Verdict">
              <p className="text-ink-muted">Choisis un set, une main stat et au moins une sous-stat : le verdict se calcule en direct.</p>
            </Panel>
          ) : (
            <>
              <DecisionBanner decision={diagnosis.decision} targetName={target ? nameOf(target) : undefined} keepNames={diagnosis.keepFor.map((k) => `${nameOf(k.profileId)} — ${k.score.basisPerfection.toFixed(0)} %`)} />
              {diagnosis.target && (
                <Panel title={`Pour ${nameOf(diagnosis.target.profileId)}`}>
                  <RelicScoreView score={diagnosis.target.score} />
                </Panel>
              )}
              <Panel title={`Scan cross-box : ${diagnosis.keepFor.length} profil${diagnosis.keepFor.length > 1 ? 's' : ''} ≥ ${solid} %`}>
                {diagnosis.keepFor.length === 0 ? (
                  <p className="text-ink-muted">Aucun personnage de la box ne valorise cette pièce (set, main stat et rolls pondérés vérifiés).</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {diagnosis.keepFor.map((k) => (
                      <li key={k.profileId} className="flex items-center gap-3 py-1.5">
                        <CharIcon profileId={k.profileId} size={28} />
                        <a href={href({ name: 'char', profileId: k.profileId })} className="flex-1 hover:text-accent">
                          {nameOf(k.profileId)}
                        </a>
                        {k.setUnverified && <span className="text-[11px] text-transition">set non vérifié</span>}
                        <Num className="w-16 text-right">{k.score.basisPerfection.toFixed(1)}%</Num>
                        <VerdictTag verdict={k.score.verdict} />
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DecisionBanner({ decision, targetName, keepNames }: { decision: 'KEEP_FOR_TARGET' | 'KEEP_FOR_OTHERS' | 'RECYCLE'; targetName?: string; keepNames: string[] }) {
  const tone = decision === 'RECYCLE' ? 'border-garbage/50 bg-garbage/10 text-garbage' : 'border-valid/50 bg-valid/10 text-valid';
  let title: string;
  let body: string;
  if (decision === 'KEEP_FOR_TARGET') {
    title = `À GARDER pour ${targetName ?? 'la cible'}`;
    body = keepNames.length > 0 ? `Utile aussi pour : ${keepNames.slice(0, 4).join(', ')}` : '';
  } else if (decision === 'KEEP_FOR_OTHERS') {
    title = targetName ? `Mauvais pour ${targetName}, mais À GARDER pour :` : 'À GARDER pour :';
    body = keepNames.slice(0, 6).join(', ');
  } else {
    title = 'GARBAGE — À RECYCLER';
    body = 'Vérifié contre les 51 profils de la box : aucun ne dépasse le seuil.';
  }
  return (
    <div role="status" className={cx('rounded-md border px-4 py-3', tone)}>
      <p className="text-base font-semibold">{title}</p>
      {body && <p className="mt-0.5 text-[13px]">{body}</p>}
    </div>
  );
}

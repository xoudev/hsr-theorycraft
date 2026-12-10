/**
 * « Tester une relique » : tu viens d'obtenir une pièce, faut-il la garder ?
 * Gauche : 1. pour qui (facultatif), 2. la pièce. Droite : le verdict en direct, puis les autres persos
 * de la box qui en tireraient une bonne qualité. « À recycler » n'apparaît que si AUCUN profil
 * ne dépasse le seuil « Bonne ».
 */
import { useMemo, useState, type ReactNode } from 'react';
import { BOX, ROLL_TABLE, profileDisplayName, setPieceIconUrl } from '../../data/gameData';
import { SLOT_LABEL_FR } from '../../domain/stats';
import { setName } from '../../store/useDerived';
import { useUiPrefs } from '../../store/uiPrefs';
import { diagnoseDrop, type DropDecision } from '../../engine/crossBox';
import { useAccount } from '../../store/AccountStore';
import { useDerived } from '../../store/useDerived';
import { href } from '../router';
import { RelicForm, emptyDraft, relicFromDraft, type RelicDraft } from '../components/RelicForm';
import { RelicScoreView } from '../components/RelicScoreView';
import { Button, CharIcon, GameImg, Label, Num, Rail, VERDICT_TONE, VerdictTag, cx } from '../components/primitives';

const nameOf = (id: string) => {
  const p = BOX.find((b) => b.id === id);
  return p ? profileDisplayName(p) : id;
};

function Step({ n, title, children, actions }: { n: number; title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section aria-labelledby={`step-${n}`} className="rounded-lg border border-line bg-surface p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 id={`step-${n}`} className="flex items-baseline gap-2.5 text-[18px] font-semibold">
          <Num className="text-ink-faint">{n}.</Num>
          {title}
        </h2>
        {actions && <div className="flex flex-wrap gap-1">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function DropTesterView({ initialTarget }: { initialTarget?: string }) {
  const { state } = useAccount();
  const { builds, buildById } = useDerived();
  const { prefs, update } = useUiPrefs();
  // Cible : celle du lien (« Tester une relique pour X ») sinon la dernière utilisée.
  const [target, setTargetState] = useState<string>(initialTarget ?? prefs.dropTarget);
  const setTarget = (id: string) => {
    setTargetState(id);
    update({ dropTarget: id });
  };
  const [draft, setDraft] = useState<RelicDraft>(() => emptyDraft('BODY'));
  const ticks = [state.settings.verdictThresholds.transition / 100, state.settings.verdictThresholds.solid / 100, state.settings.verdictThresholds.godRoll / 100];

  const { relic, errors } = relicFromDraft(draft);
  const activeOptions = useMemo(() => Object.fromEntries(Object.values(state.characters).map((c) => [c.profileId, c.activeSetOption])), [state.characters]);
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
  const others = diagnosis ? diagnosis.keepFor.filter((k) => k.profileId !== target) : [];

  return (
    <div className="space-y-10">
      <header className="max-w-2xl">
        <h1 className="display text-[44px] sm:text-[52px]">Tester une relique</h1>
        <p className="mt-3 text-[16px] text-ink-muted">
          Tu viens d’obtenir une pièce ? Recopie-la : l’app te dit si elle vaut la peine d’être gardée, pour ton perso ou pour n’importe quel autre de ta box.
        </p>
      </header>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Step n={1} title="Pour qui ?">
            <Label htmlFor="drop-target" hint="(facultatif)">
              Personnage
            </Label>
            <select id="drop-target" className="field w-full" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Personne en particulier : vérifier toute la box</option>
              {sortedProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {profileDisplayName(p)}
                  {buildById.get(p.id)?.confidence === 'VERIFIED' ? ' (build vérifié)' : ''}
                </option>
              ))}
            </select>
            <p className="mt-2 text-[14px] text-ink-muted">Dans tous les cas, l’app vérifie aussi les autres persos de ta box.</p>
          </Step>

          <Step
            n={2}
            title="La pièce"
            actions={
              <>
                <Button variant="ghost" title="Garde l’emplacement, le set et la stat principale ; vide les sous-stats" onClick={() => setDraft({ ...emptyDraft(draft.slot, draft.setId), main: draft.main })}>
                  Pièce suivante
                </Button>
                <Button variant="ghost" onClick={() => setDraft(emptyDraft(draft.slot))}>
                  Tout effacer
                </Button>
              </>
            }
          >
            <RelicForm draft={draft} onChange={setDraft} />
            {errors.length > 0 && draft.setId && (
              <ul role="alert" className="mt-4 space-y-0.5 text-[14px] text-fail">
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </Step>
        </div>

        <div className="space-y-6 lg:sticky lg:top-24">
          {!diagnosis ? (
            <section aria-labelledby="verdict-wait" className="rounded-lg border border-dashed border-line-strong p-6">
              <h2 id="verdict-wait" className="text-[18px] font-semibold">
                Verdict
              </h2>
              <p className="mt-2 text-ink-muted">Il s’affiche ici dès que tu as choisi un set, la stat principale et au moins une sous-stat.</p>
            </section>
          ) : (
            <>
              <Decision
                decision={diagnosis.decision}
                targetName={target ? nameOf(target) : undefined}
                othersCount={others.length}
                solid={solid}
                pieceIcon={relic ? setPieceIconUrl(relic.setId, relic.slot) : undefined}
                pieceLabel={relic ? `${SLOT_LABEL_FR[relic.slot]} · ${setName(relic.setId)}` : ''}
              />
              {diagnosis.target && (
                <section aria-labelledby="for-target" className="rounded-lg border border-line bg-surface p-5 sm:p-6">
                  <h2 id="for-target" className="mb-3 text-[18px] font-semibold">
                    Pour {nameOf(diagnosis.target.profileId)}
                  </h2>
                  <RelicScoreView score={diagnosis.target.score} />
                </section>
              )}
              <section aria-labelledby="others" className="rounded-lg border border-line bg-surface p-5 sm:p-6">
                <h2 id="others" className="text-[18px] font-semibold">
                  {target ? 'Autres persos qui en voudraient' : 'Persos qui en voudraient'}
                </h2>
                <p className="mt-1 text-[14px] text-ink-muted">
                  Ceux pour qui cette pièce atteint au moins la qualité « Bonne » (<Num>{solid} %</Num>), set et stat principale compris.
                </p>
                {others.length === 0 ? (
                  <p className="mt-3 text-ink-muted">Aucun.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-line">
                    {others.map((k) => (
                      <li key={k.profileId} className="flex items-center gap-3 py-2.5">
                        <CharIcon profileId={k.profileId} size={36} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                            <a href={href({ name: 'char', profileId: k.profileId })} className="font-medium hover:underline hover:underline-offset-2">
                              {nameOf(k.profileId)}
                            </a>
                            <VerdictTag verdict={k.score.verdict} />
                          </div>
                          <Rail className="mt-1.5" progress={k.score.basisPerfection / 100} tone={VERDICT_TONE[k.score.verdict]} ticks={ticks} label={`Qualité pour ${nameOf(k.profileId)}`} />
                          <p className="mt-1 text-[13px] text-ink-faint">
                            Qualité <Num>{k.score.basisPerfection.toFixed(0)} %</Num>
                            {k.setUnverified && ' · aucun set connu pour ce perso, le set n’a pas été vérifié'}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Decision({
  decision,
  targetName,
  othersCount,
  solid,
  pieceIcon,
  pieceLabel,
}: {
  decision: DropDecision;
  targetName?: string;
  othersCount: number;
  solid: number;
  pieceIcon: string | undefined;
  pieceLabel: string;
}) {
  const keep = decision !== 'RECYCLE';
  let title: string;
  let body: string;
  if (decision === 'KEEP_FOR_TARGET') {
    title = 'À garder';
    body = `Bonne pièce pour ${targetName ?? 'ce perso'}.${othersCount > 0 ? ` Elle servirait aussi à ${othersCount} autre${othersCount > 1 ? 's' : ''} perso${othersCount > 1 ? 's' : ''}.` : ''}`;
  } else if (decision === 'KEEP_FOR_OTHERS') {
    title = 'À garder';
    body = targetName
      ? `Pas idéale pour ${targetName}, mais utile à ${othersCount} autre${othersCount > 1 ? 's' : ''} perso${othersCount > 1 ? 's' : ''} de ta box.`
      : `Utile à ${othersCount} perso${othersCount > 1 ? 's' : ''} de ta box.`;
  } else {
    title = 'À recycler';
    body = `Aucun personnage de ta box n’en tirerait une qualité d’au moins ${solid} %. Tu peux t’en servir comme matériau.`;
  }
  return (
    <div role="status" className={cx('flex items-center gap-5 rounded-lg border-2 bg-surface p-5 sm:p-6', keep ? 'border-ok' : 'border-fail')}>
      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md bg-surface-2">
        <GameImg src={pieceIcon} width={56} height={56} alt="" />
      </span>
      <div className="min-w-0">
        <p className={cx('display text-[36px]', keep ? 'text-ok' : 'text-fail')}>{title}</p>
        <p className="mt-1.5">{body}</p>
        <p className="mt-1 text-[13px] text-ink-faint">{pieceLabel}</p>
      </div>
    </div>
  );
}

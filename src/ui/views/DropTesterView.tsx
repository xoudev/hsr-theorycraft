/**
 * « Tester une relique » v4 : tu viens d'obtenir une pièce, faut-il la garder ?
 * Mode TV, trois colonnes comme un lecteur IPTV (liste des chaînes, guide, aperçu) :
 *  - à gauche, « Pour qui ? » : la liste des persos, comme une liste de chaînes (facultatif) ;
 *  - au centre, la pièce à recopier ;
 *  - à droite, le verdict en très grand, sur l'ambiance du perso visé, puis les autres persos de la box
 *    qui en tireraient une bonne qualité. « À recycler » n'apparaît que si AUCUN profil ne dépasse « Bonne ».
 * Chaque colonne défile seule, au rythme du focus. Sous 1536 px de large, la liste « chaînes » laisse la place à
 * une liste déroulante (la pièce garde assez de largeur) ; sur téléphone, tout se suit.
 */
import { useMemo, useState, type CSSProperties } from 'react';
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
import { Stage } from '../components/media';
import { PageHero } from '../components/PageHero';
import { Button, CharIcon, GameImg, Label, Num, Rail, VERDICT_TONE, VerdictTag, cx } from '../components/primitives';

const nameOf = (id: string) => {
  const p = BOX.find((b) => b.id === id);
  return p ? profileDisplayName(p) : id;
};
const SORTED = [...BOX].sort((a, b) => profileDisplayName(a).localeCompare(profileDisplayName(b), 'fr'));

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
  const t = state.settings.verdictThresholds;
  const ticks = [t.transition / 100, t.solid / 100, t.godRoll / 100];

  const { relic, errors } = relicFromDraft(draft);
  const activeOptions = useMemo(() => Object.fromEntries(Object.values(state.characters).map((c) => [c.profileId, c.activeSetOption])), [state.characters]);
  const diagnosis =
    relic && errors.length === 0 && relic.subs.length > 0
      ? diagnoseDrop(relic, target ? buildById.get(target) : undefined, builds, ROLL_TABLE, {
          thresholds: t,
          includeUnknownSets: state.settings.crossBoxIncludeUnknownSets,
          activeOptions,
        })
      : null;

  // Liste « chaînes » : toute la box d'abord, puis les persos récents, puis les autres par ordre alphabétique.
  const recent = prefs.recentProfiles.filter((id) => BOX.some((p) => p.id === id)).slice(0, 5);
  const channels = ['', ...recent, ...SORTED.map((p) => p.id).filter((id) => !recent.includes(id))];
  const others = diagnosis ? diagnosis.keepFor.filter((k) => k.profileId !== target) : [];

  return (
    <>
      <PageHero title="Tester une relique" lead="Recopie la pièce que tu viens d’obtenir : l’app te dit si elle vaut la peine d’être gardée, pour ton perso ou pour n’importe quel autre de ta box." art={target ? [target] : []} />
      <div className="px-5 pt-6 pb-10 sm:px-8 tv:grid tv:items-start tv:grid-cols-[minmax(0,1fr)_minmax(22rem,36%)] tv:p-0 2xl:tv:grid-cols-[minmax(16rem,21rem)_minmax(0,1fr)_minmax(24rem,31%)]">
      {/* Colonne 1 (mode TV) : pour qui ? */}
      <nav aria-label="Pour qui tester la pièce" className="tv-scroll hidden 2xl:tv:block tv:sticky tv:top-0 tv:h-[100svh] tv:overflow-y-auto tv:border-r tv:border-line tv:bg-surface-2/60 tv:px-3 tv:py-[4vh]">
        <p className="px-3 pb-3 text-meta font-semibold">Pour qui ?</p>
        <ul role="radiogroup" aria-label="Personnage visé" className="space-y-1">
          {channels.map((id, i) => {
            const checked = target === id;
            return (
              <li key={id || 'all'}>
                {i === 1 && recent.length > 0 && <p className="px-3 pt-3 pb-1 text-[0.875rem] text-ink-muted">Récents</p>}
                {i === recent.length + 1 && <p className="px-3 pt-3 pb-1 text-[0.875rem] text-ink-muted">Toute la box (A à Z)</p>}
                <button
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  data-tv-autofocus={checked || undefined}
                  onClick={() => setTarget(id)}
                  className={cx(
                    'tv-pill relative flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left text-meta transition-colors',
                    checked ? 'bg-surface-3 font-semibold text-ink' : 'text-ink-muted hover:bg-surface-3/70 hover:text-ink',
                  )}
                >
                  {/* Cible choisie : pastille + trait or + gras (pas la couleur seule). */}
                  {checked && <span aria-hidden className="absolute top-3 bottom-3 left-0 w-[3px] rounded-full bg-accent" />}
                  {id ? (
                    <CharIcon profileId={id} size={40} className="rounded-lg" />
                  ) : (
                    <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-[0.8125rem] font-semibold">
                      Box
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate">{id ? nameOf(id) : 'Personne en particulier'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Colonne 2 : la pièce. */}
      <section aria-labelledby="drop-title" className="tv:min-h-[100svh] tv:px-[3vw] tv:py-[4vh]">
        <h2 id="drop-title" className="text-lead font-semibold">
          La pièce obtenue
        </h2>

        {/* Téléphone et TV moins large : la cible en liste déroulante (la liste « chaînes » demande 1536 px). */}
        <div className="mt-6 max-w-[40rem] 2xl:tv:hidden">
          <Label htmlFor="drop-target" hint="(facultatif)">
            Pour qui ?
          </Label>
          <select id="drop-target" className="field w-full" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Personne en particulier : vérifier toute la box</option>
            {SORTED.map((p) => (
              <option key={p.id} value={p.id}>
                {profileDisplayName(p)}
                {buildById.get(p.id)?.confidence === 'VERIFIED' ? ' (build vérifié)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lead font-semibold">La pièce</h2>
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" title="Garde l’emplacement, le set et la stat principale ; vide les sous-stats" onClick={() => setDraft({ ...emptyDraft(draft.slot, draft.setId), main: draft.main })}>
              Pièce suivante
            </Button>
            <Button variant="ghost" onClick={() => setDraft(emptyDraft(draft.slot))}>
              Tout effacer
            </Button>
          </div>
        </div>
        <div className="mt-3 max-w-[52rem]">
          <RelicForm draft={draft} onChange={setDraft} />
          {errors.length > 0 && draft.setId && (
            <ul role="alert" className="mt-4 space-y-0.5 text-[14px] text-fail">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Colonne 3 : le verdict, toujours sombre, sur l'ambiance du perso visé. */}
      <Stage
        aria-label="Verdict"
        backdropProfileId={target || undefined}
        className="tv-scroll mt-10 rounded-xl border-0 tv:sticky tv:top-0 tv:mt-0 tv:h-[100svh] tv:overflow-y-auto tv:rounded-none"
      >
        <div className="space-y-8 px-6 py-8 tv:px-[2.2vw] tv:py-[4vh]">
          {!diagnosis ? (
            <div role="status">
              <p className="text-meta text-ink-muted">Verdict{target ? ` pour ${nameOf(target)}` : ''}</p>
              <p className="display mt-2 text-title">En attente de la pièce</p>
              <p className="mt-3 text-meta text-ink-muted">Il s’affiche ici dès que tu as choisi un set, la stat principale et au moins une sous-stat.</p>
            </div>
          ) : (
            <>
              <Decision
                key={diagnosis.decision}
                decision={diagnosis.decision}
                targetName={target ? nameOf(target) : undefined}
                othersCount={others.length}
                solid={t.solid}
                pieceIcon={relic ? setPieceIconUrl(relic.setId, relic.slot) : undefined}
                pieceLabel={relic ? `${SLOT_LABEL_FR[relic.slot]} · ${setName(relic.setId)}` : ''}
              />
              {diagnosis.target && (
                <section aria-labelledby="for-target">
                  <h2 id="for-target" className="mb-3 text-lead font-semibold">
                    Pour {nameOf(diagnosis.target.profileId)}
                  </h2>
                  <RelicScoreView score={diagnosis.target.score} />
                </section>
              )}
              <section aria-labelledby="others">
                <h2 id="others" className="text-lead font-semibold">
                  {target ? 'Autres persos qui en voudraient' : 'Persos qui en voudraient'}
                </h2>
                <p className="mt-1 text-[0.9375rem] text-ink-muted">
                  Qualité d’au moins « Bonne » (<Num>{t.solid} %</Num>), set et stat principale compris.
                </p>
                {others.length === 0 ? (
                  <p className="mt-3 text-ink-muted">Aucun.</p>
                ) : (
                  <ul className="mt-3 space-y-1">
                    {others.map((k) => (
                      <li key={k.profileId}>
                        <a href={href({ name: 'char', profileId: k.profileId })} className="tv-pill flex min-h-14 items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-surface-2">
                          <CharIcon profileId={k.profileId} size={44} className="rounded-lg" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="truncate font-medium">{nameOf(k.profileId)}</span>
                              <span className="flex shrink-0 items-baseline gap-2">
                                <VerdictTag verdict={k.score.verdict} />
                                <Num className="text-[13px] text-ink-muted">{k.score.basisPerfection.toFixed(0)} %</Num>
                              </span>
                            </span>
                            <Rail className="mt-1.5" progress={k.score.basisPerfection / 100} tone={VERDICT_TONE[k.score.verdict]} ticks={ticks} label={`Qualité pour ${nameOf(k.profileId)}`} />
                            {k.setUnverified && <span className="mt-1 block text-[12px] text-ink-muted">set non vérifié : aucune source de build pour ce perso</span>}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </Stage>
    </div>
    </>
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
  // Le verdict est le point focal de l'écran : un mot, en très grand, dans la couleur du verdict (le mot porte le sens, pas la couleur seule).
  // Révélation façon tirage (une fois par nouveau verdict, voir `key` à l'appel) : faisceau or quand la pièce
  // sert au perso visé, vert quand elle sert à d'autres, aucun faisceau et pièce ternie quand elle part au recyclage.
  const beam = decision === 'KEEP_FOR_TARGET' ? 'var(--accent)' : decision === 'KEEP_FOR_OTHERS' ? 'var(--ok)' : null;
  return (
    <div role="status" className="flex items-start gap-5">
      <span className="relative isolate shrink-0">
        {beam && <span aria-hidden className="verdict-beam" style={{ '--beam': beam } as CSSProperties} />}
        <span className={cx('verdict-card flex size-[clamp(4.5rem,10vh,7rem)] items-center justify-center rounded-xl bg-surface-2', !beam && 'verdict-recycle')}>
          <GameImg src={pieceIcon} width={96} height={96} alt="" className="size-[80%]" />
        </span>
      </span>
      <div className="min-w-0">
        <p className="text-[0.9375rem] text-ink-muted">{pieceLabel}</p>
        <p className={cx('display mt-1 -mb-[0.15em] overflow-hidden pb-[0.15em] text-hero', keep ? 'text-ok' : 'text-fail')}>
          <span className="verdict-word">{title}</span>
        </p>
        <p className="mt-3 text-meta">{body}</p>
      </div>
    </div>
  );
}

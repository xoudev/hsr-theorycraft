/**
 * « Tester une relique » (v4, habillé en v7) : tu viens d'obtenir une pièce, faut-il la garder ?
 * Mode TV, trois colonnes :
 *  - à gauche, « Pour qui ? » : la liste des persos (facultatif) ;
 *  - au centre, la pièce à recopier ;
 *  - à droite (de nuit), le billet de la pièce composté d'un tampon « À garder » ou « À recycler », puis les
 *    autres persos de la box qui en tireraient une bonne qualité. « À recycler » n'apparaît que si AUCUN
 *    profil ne dépasse « Bonne ».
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
import { Button, CharIcon, GameImg, Label, Num, Rail, SEP, VERDICT_TONE, VerdictTag, cx } from '../components/primitives';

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
      <nav aria-label="Pour qui tester la pièce" className="tv-scroll hidden 2xl:tv:block tv:sticky tv:top-[var(--bar-h)] tv:h-[calc(100svh-var(--bar-h))] tv:overflow-y-auto tv:border-r tv:border-line tv:bg-surface-2/60 tv:px-3 tv:py-[4vh]">
        <p className="display px-3 pb-3 text-[1.75rem] uppercase">Pour qui ?</p>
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
                    'tv-pill relative flex min-h-14 w-full items-center gap-3 rounded-md px-3 text-left text-meta transition-colors',
                    checked ? 'bg-surface-3 font-bold text-ink' : 'text-ink-muted hover:bg-surface-3/70 hover:text-ink',
                  )}
                >
                  {/* Cible choisie : trait rouge (« vous êtes ici », comme la barre) + fond + gras (pas la couleur seule). */}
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
        <h2 id="drop-title" className="display text-[clamp(1.75rem,3.6vh,2.5rem)] uppercase">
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
          <h2 className="sign text-meta">Sa fiche</h2>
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
        className="tv-scroll mt-10 rounded-lg border-0 tv:sticky tv:top-[var(--bar-h)] tv:mt-0 tv:h-[calc(100svh-var(--bar-h))] tv:overflow-y-auto tv:rounded-none"
      >
        <div className="space-y-8 px-6 py-8 tv:px-[2.2vw] tv:py-[4vh]">
          {!diagnosis ? (
            <div role="status">
              <p className="sign text-meta text-ink-muted">Verdict{target ? ` pour ${nameOf(target)}` : ''}</p>
              <p className="display mt-2 text-title uppercase">En attente de la pièce</p>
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
                pieceLabel={relic ? `${SLOT_LABEL_FR[relic.slot]}${SEP}${setName(relic.setId)}` : ''}
              />
              {diagnosis.target && (
                <section aria-labelledby="for-target">
                  <h2 id="for-target" className="display mb-3 text-[1.75rem] uppercase">
                    Pour {nameOf(diagnosis.target.profileId)}
                  </h2>
                  <RelicScoreView score={diagnosis.target.score} />
                </section>
              )}
              <section aria-labelledby="others">
                <h2 id="others" className="display text-[1.75rem] uppercase">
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
                        <a href={href({ name: 'char', profileId: k.profileId })} className="tv-pill flex min-h-14 items-center gap-3 rounded-md px-2 py-1.5 transition-colors hover:bg-surface-2">
                          <CharIcon profileId={k.profileId} size={44} className="rounded-md" />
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
  // Destination du billet : le perso visé, les autres persos de la box, ou le recyclage.
  const destination =
    decision === 'KEEP_FOR_TARGET' ? (targetName ?? 'Ce perso') : decision === 'KEEP_FOR_OTHERS' ? `${othersCount} perso${othersCount > 1 ? 's' : ''} de ta box` : 'Recyclage (matériau)';
  // Le verdict est le point focal de l'écran : le billet de la pièce est composté, un tampon tombe dessus avec
  // le mot en très grand, dans la couleur du verdict (le mot porte le sens, pas la couleur seule). Une fois
  // par nouveau verdict (voir `key` à l'appel) ; le billet encaisse le coup (`.stamp-hit`).
  return (
    <div role="status">
      <p className="sign text-[0.9375rem] text-ink-muted tv:text-meta">Verdict{targetName ? ` pour ${targetName}` : ''}</p>
      <div className="stamp-hit mt-3">
        <div className="ticket" style={{ '--stub': '3.5rem' } as CSSProperties}>
          <div className="flex items-center gap-4 px-4 pt-4">
            <span className="flex size-[clamp(3.5rem,8vh,5rem)] shrink-0 items-center justify-center rounded-md bg-surface-2">
              <GameImg src={pieceIcon} width={96} height={96} alt="" className="size-[80%]" />
            </span>
            <span className="min-w-0">
              <span className="sign block text-[13px] text-ink-muted">Pièce testée</span>
              <span className="block font-bold tv:text-meta">{pieceLabel}</span>
            </span>
          </div>
          {/* Le tampon, sur le billet : double filet, incliné, il tombe et s'imprime (index.css, `.stamp`). */}
          {/* Taille bornée par la largeur de la colonne (≈ 4 vw) : le mot tient sur une ligne, sans déborder du billet. */}
          <p className="px-4 pt-6 pb-7 text-center text-[clamp(2.25rem,min(7vh,11vw),4.5rem)] tv:text-[clamp(2.25rem,min(6.5vh,3.4vw),4.5rem)]">
            <span className={cx('stamp whitespace-nowrap', keep ? 'text-ok' : 'text-fail')}>{title}</span>
          </p>
          <div className="ticket-stub flex items-center justify-between gap-3 px-4 text-[0.9375rem] tv:text-meta">
            <span className="sign text-ink-muted">Destination</span>
            <span className="truncate font-bold">{destination}</span>
          </div>
        </div>
      </div>
      <p className="mt-4 text-meta">{body}</p>
    </div>
  );
}

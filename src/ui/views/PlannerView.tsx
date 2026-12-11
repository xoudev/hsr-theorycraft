/**
 * « Équipes » : 3 équipes à jouer en même temps (contenu endgame), sans doublon de perso ni de cône,
 * puis les sets à farmer en priorité pour ces équipes.
 * Écran en deux temps : choisir une combinaison (liste courte), lire ses équipes et son farm.
 * Mode TV : trois colonnes : les combinaisons en liste à gauche, les 3 équipes au centre (v7 : chaque
 * équipe est une rame, ses membres des voitures attelées), le farm à droite (v7 : les sets sont les
 * prochains arrêts d'une ligne, le premier en rouge Express). Chaque colonne défile seule, au rythme du focus.
 */
import { useMemo, useState } from 'react';
import { BOX, coneIconUrl, getLightCone, profileDisplayName, setIconUrl } from '../../data/gameData';
import { TEAMS } from '../../data/teams';
import { rankFarmTargets } from '../../engine/farmPlanner';
import { rankTeamCombos, type PlannerMemberInfo } from '../../engine/teamPlanner';
import { useAccount } from '../../store/AccountStore';
import { setName, useDerived } from '../../store/useDerived';
import { SLOT_LABEL_FR } from '../../domain/stats';
import { href } from '../router';
import { CharArt, Explain, GameImg, Num, Rail, SEP, cx } from '../components/primitives';
import { PageHero } from '../components/PageHero';
import { Reveal } from '../components/motion';

const nameOf = (id: string) => {
  const p = BOX.find((b) => b.id === id);
  return p ? profileDisplayName(p) : id;
};
const shortTeam = (name: string) => name.split(' (')[0] ?? name;

export function PlannerView() {
  const { state } = useAccount();
  const { buildById, reports } = useDerived();

  const info = useMemo(
    () =>
      (id: string): PlannerMemberInfo => {
        const b = buildById.get(id);
        const cone = state.characters[id]?.lightCone?.id;
        return {
          ...(b?.role ? { role: b.role } : {}),
          lightCones: b?.lightCones ?? [],
          ...(cone ? { equippedConeId: cone } : {}),
          completion: reports.get(id)?.completion.overall ?? null,
        };
      },
    [buildById, reports, state.characters],
  );
  const combos = useMemo(() => rankTeamCombos(TEAMS, 3, info), [info]);
  const [selected, setSelected] = useState(0);
  const plan = combos[selected] ?? combos[0];
  // Bandeau : l'art du premier membre de chaque équipe de la combinaison choisie.
  const heroArt = useMemo(() => (plan ? plan.assignments.flatMap((a) => a.members.slice(0, 1)) : []), [plan]);

  const farm = useMemo(() => {
    const ids = plan?.feasible ? plan.assignments.flatMap((a) => a.members) : TEAMS.flatMap((t) => [...t.core, ...t.sustainCandidates]);
    // Seuls les membres renseignés comptent : un perso sans données n'a pas de besoin connu.
    const unique = [...new Set(ids)];
    const known = unique.filter((id) => state.characters[id]);
    const targets = rankFarmTargets(
      known.flatMap((id) => {
        const build = buildById.get(id);
        const report = reports.get(id);
        return build && report ? [{ build, state: state.characters[id], report }] : [];
      }),
    ).slice(0, 12);
    return { targets, excluded: unique.length - known.length };
  }, [plan, buildById, reports, state.characters]);
  const maxDemand = farm.targets[0]?.demand ?? 1;

  return (
    <>
      <PageHero title="Équipes" lead="Le contenu de fin de jeu demande plusieurs équipes en même temps. Choisis une combinaison de 3 équipes : l’app vérifie qu’aucun perso ni aucun cône n’est utilisé deux fois, puis te dit quels sets farmer en premier." art={heroArt} />
      <div className="space-y-12 px-5 pt-6 pb-10 sm:px-8 tv:grid tv:items-start tv:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)_minmax(18rem,26rem)] tv:space-y-0 tv:p-0">
      {/* Colonne 1 (mode TV) : titre et choix de la combinaison. La marge interne garde le contour de focus entier. */}
      <div className="space-y-10 tv-scroll tv:sticky tv:top-[var(--bar-h)] tv:h-[calc(100svh-var(--bar-h))] tv:space-y-6 tv:overflow-y-auto tv:border-r tv:border-line tv:bg-surface-2/60 tv:px-4 tv:py-[4vh]">
      <section aria-labelledby="combos-title">
        <h2 id="combos-title" className="display text-[clamp(1.75rem,3.6vh,2.5rem)] uppercase tv:px-2">
          Combinaisons possibles
        </h2>
        <p className="mt-1 text-[0.9375rem] text-ink-muted tv:px-2">Classées de la mieux préparée à la moins préparée.</p>
        <div role="radiogroup" aria-labelledby="combos-title" className="mt-4 grid gap-1.5 sm:grid-cols-2 tv:grid-cols-1">
          {combos.map((c, i) => {
            const active = i === selected;
            return (
              <button
                key={c.teamIds.join('+')}
                type="button"
                role="radio"
                aria-checked={active}
                data-tv-autofocus={active || undefined}
                onClick={() => setSelected(i)}
                className={cx(
                  'tv-pill relative rounded-md px-4 py-3 text-left text-meta transition-colors',
                  active ? 'bg-surface-3 text-ink' : 'text-ink hover:bg-surface-3/70 active:bg-surface-3',
                )}
              >
                {/* Combinaison choisie : trait rouge (« vous êtes ici », comme la barre) + fond + gras (pas la couleur seule). */}
                {active && <span aria-hidden className="absolute top-3 bottom-3 left-0 w-[3px] rounded-full bg-accent" />}
                <span className={cx('block', active && 'font-bold')}>{c.assignments.map((a) => shortTeam(a.team.name)).join(' + ')}</span>
                <span className="mt-0.5 block text-[0.9375rem]">
                  {c.feasible ? (
                    <span className="text-ink-muted">
                      {c.readiness !== null ? (
                        <>
                          Prête à <Num>{Math.round(c.readiness * 100)} %</Num>
                        </>
                      ) : (
                        'Préparation inconnue'
                      )}
                      {SEP}
                      <Num>{c.coverage.withData}</Num> persos sur <Num>{c.coverage.total}</Num> avec des données
                    </span>
                  ) : (
                    <span className="text-fail">Impossible : un perso ou un cône est en double</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      </div>

      {plan && (
        <>
          {/* Colonne 2 (mode TV) : les 3 équipes, chacune en scène avec ses affiches. */}
          <section aria-labelledby="teams-title" className="space-y-5 tv:min-h-[100svh] tv:space-y-4 tv:px-[3vw] tv:py-[4vh]">
            <h2 id="teams-title" className="text-[20px] font-semibold tv:sr-only">
              Les 3 équipes
            </h2>
            {!plan.feasible && (
              <div role="alert" className="rounded-md border border-fail/40 px-4 py-3 text-fail">
                {plan.issues.map((i) => (
                  <p key={i}>{i}</p>
                ))}
              </div>
            )}
            {/* Une rame par équipe : les membres sont les voitures, attelées les unes aux autres (attelage décoratif dès 4 colonnes). */}
            <div className="space-y-10 tv:space-y-[4vh]">
              {plan.assignments.map((a, teamIndex) => (
                <Reveal key={a.team.id} as="section" labelledBy={`team-${a.team.id}`} delay={teamIndex * 80}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h3 id={`team-${a.team.id}`} className="display text-title uppercase">
                      {a.team.name}
                    </h3>
                    <span className="text-meta text-ink-muted">Équipe {teamIndex + 1} sur 3</span>
                  </div>
                  {/* Mode TV : affiches plus petites (largeur bornée par la hauteur d'écran) pour voir plus d'une équipe à la fois. */}
                  <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 tv:mt-3 tv:grid-cols-[repeat(4,minmax(0,clamp(7.5rem,16vh,12rem)))] tv:gap-x-[1.6vw]">
                    {a.members.map((id) => {
                      const alloc = plan.cones.find((c) => c.profileId === id);
                      const completion = reports.get(id)?.completion.overall ?? null;
                      return (
                        <li
                          key={id}
                          className="scroll-in tv-card relative min-w-0 sm:not-first:before:absolute sm:not-first:before:top-[32%] sm:not-first:before:right-full sm:not-first:before:h-1.5 sm:not-first:before:w-4 sm:not-first:before:bg-line-strong tv:not-first:before:w-[1.6vw]"
                        >
                          <a href={href({ name: 'char', profileId: id })} className="tv-focus group block rounded-lg">
                            <CharArt profileId={id} width={376} height={512} className="aspect-[3/4] rounded-md transition-[filter] group-hover:brightness-110" />
                            <span className="mt-2.5 flex items-baseline justify-between gap-2">
                              <span className="display truncate text-[1.25rem] uppercase group-hover:underline group-hover:underline-offset-2 tv:text-[clamp(1.25rem,2.4vh,1.625rem)]">{nameOf(id)}</span>
                              <Num className="shrink-0 text-[13px] text-ink-muted">{completion === null ? '' : `${Math.round(completion * 100)} %`}</Num>
                            </span>
                            <span className="block text-[13px] text-ink-muted">{a.sustain === id ? 'Survie' : completion === null ? 'Pas de données' : '\u00a0'}</span>
                            <Rail className="mt-1.5" progress={completion ?? 0} tone={completion === null ? 'neutral' : completion >= 0.85 ? 'ok' : 'warn'} label={`Avancement de ${nameOf(id)}`} />
                            <span className="mt-2 flex items-center gap-1.5 text-[13px] text-ink-muted">
                              {alloc?.coneId && <GameImg src={coneIconUrl(alloc.coneId)} width={22} height={22} className="shrink-0" />}
                              <span className="truncate">{alloc?.coneId ? getLightCone(alloc.coneId)?.name : 'Cône conseillé inconnu'}</span>
                            </span>
                            {alloc?.downgradedFrom && <span className="mt-1 block text-[13px] text-warn">Son meilleur cône est déjà pris par une autre équipe.</span>}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                  {a.team.notes.length > 0 && <p className="mt-3 max-w-[60rem] text-[0.9375rem] text-ink-muted">{a.team.notes.join(' ')}</p>}
                </Reveal>
              ))}
            </div>
          </section>

          {/* Colonne 3 (mode TV) : quoi farmer. */}
          <section aria-labelledby="farm-title" className="tv-scroll tv:sticky tv:top-[var(--bar-h)] tv:h-[calc(100svh-var(--bar-h))] tv:overflow-y-auto tv:border-l tv:border-line tv:px-[2vw] tv:py-[4vh]">
            <h2 id="farm-title" className="display text-[clamp(1.75rem,3.6vh,2.5rem)] uppercase">
              Quoi farmer en premier
            </h2>
            <p className="mt-1 max-w-2xl text-[14px] text-ink-muted">
              Les sets classés selon le nombre de pièces qui manquent ou sont à remplacer chez les persos {plan.feasible ? 'de ces 3 équipes' : 'de toutes les équipes'}.
              {farm.excluded > 0 && ` ${farm.excluded} perso${farm.excluded > 1 ? 's' : ''} sans données ne ${farm.excluded > 1 ? 'sont' : 'est'} pas compté${farm.excluded > 1 ? 's' : ''}.`}
            </p>
            <Explain summary="Comment le classement est fait" className="mt-2">
              <p>Chaque pièce absente, hors des sets conseillés ou avec la mauvaise stat principale compte pour 1 ; une pièce faible compte pour une fraction.</p>
              <p>
                Les données libres utilisées ne disent pas quel second set partage chaque donjon (Caverne) : vérifie-le en jeu avant de dépenser ton énergie.
              </p>
            </Explain>
            {farm.targets.length === 0 ? (
              <p className="mt-4 text-ink-muted">
                Rien à classer pour l’instant : il faut connaître les reliques des membres.{' '}
                <a href={href({ name: 'data' })} className="underline underline-offset-2 hover:text-ink">
                  Importer ma vitrine
                </a>
              </p>
            ) : (
              // Prochains arrêts : les sets à farmer sont les stations d'une ligne, dans l'ordre ; le trait passe
              // derrière les icônes (segment porté par chaque ligne de liste, coupé au centre de la première et de la dernière).
              <ol className="mt-5">
                {farm.targets.map((f, i) => (
                  <li
                    key={f.setId}
                    className="scroll-in relative flex gap-4 py-3.5 before:absolute before:top-0 before:bottom-0 before:left-[calc(1.5rem-1.5px)] before:w-[3px] before:bg-line-strong first:before:top-[calc(0.875rem+1.5rem)] last:before:bottom-auto last:before:h-[calc(0.875rem+1.5rem)] only:before:hidden"
                  >
                    {/* Station : l'icône du set dans un anneau ; le premier arrêt (le plus demandé) porte l'anneau rouge Express. */}
                    <span className={cx('relative z-10 flex size-12 shrink-0 items-center justify-center rounded-full border-[3px] bg-bg', i === 0 ? 'border-accent' : 'border-ink-faint')}>
                      <GameImg src={setIconUrl(f.setId)} width={40} height={40} className="size-9" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className={cx(i === 0 && 'font-bold')}>
                          <Num className="text-ink-faint">{i + 1}.</Num> {setName(f.setId)} <span className="sign text-[12px] font-normal text-ink-faint">{f.kind === 'cavern' ? 'Caverne' : 'Planaire'}</span>
                        </span>
                        <span className="text-[13px] text-ink-muted">
                          <Num>{f.demand.toFixed(1)}</Num> pièce{f.demand >= 2 ? 's' : ''} à trouver
                        </span>
                      </div>
                      <Rail className="mt-1.5" progress={f.demand / maxDemand} tone="neutral" label={`Besoin en ${setName(f.setId)}`} />
                      <p className="mt-1.5 text-[13px] text-ink-faint">
                        Pour : {f.needs.map((n) => `${nameOf(n.profileId)} (${n.slots.map((s) => SLOT_LABEL_FR[s]).join(', ')})`).join(SEP)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
    </>
  );
}

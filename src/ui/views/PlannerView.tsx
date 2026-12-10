/**
 * Planificateur 3 équipes Endgame + optimiseur de farm.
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
import { CharArt, GameImg, Num, Panel, Rail, TiltCard, cx } from '../components/primitives';

const nameOf = (id: string) => {
  const p = BOX.find((b) => b.id === id);
  return p ? profileDisplayName(p) : id;
};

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
    <div className="space-y-5">
      <header>
        <h1 className="text-[30px] leading-tight font-bold">Équipes & Farm</h1>
        <p className="text-ink-muted">3 équipes simultanées sans doublon de personnage ni de cône (1 exemplaire supposé par cône), sustains attribués selon les swaps de la spec.</p>
      </header>

      <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Panel title="Combinaisons (5 équipes, 3 à la fois)">
          <ul className="space-y-1">
            {combos.map((c, i) => (
              <li key={c.teamIds.join('+')}>
                <button
                  type="button"
                  onClick={() => setSelected(i)}
                  aria-pressed={i === selected}
                  className={cx('w-full rounded-sm border px-2.5 py-2 text-left active:bg-surface-3', i === selected ? 'border-accent bg-surface-2' : 'border-line hover:border-line-strong')}
                >
                  <span className="block text-[13px]">{c.assignments.map((a) => a.team.name.split(' (')[0]).join(' + ')}</span>
                  <span className={cx('text-[12px]', c.feasible ? 'text-valid' : 'text-garbage-ink')}>
                    {c.feasible ? 'Faisable' : 'Impossible'}
                    {c.readiness !== null && c.feasible && (
                      <span className="text-ink-faint">
                        {' '}
                        · préparation <Num>{Math.round(c.readiness * 100)}%</Num> · <Num>{c.coverage.withData}/{c.coverage.total}</Num> renseignés
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>

        {plan && (
          <div className="space-y-5">
            {!plan.feasible && (
              <div role="alert" className="rounded-sm border border-garbage/50 bg-garbage/10 px-3 py-2 text-garbage-ink">
                {plan.issues.map((i) => (
                  <p key={i}>{i}</p>
                ))}
              </div>
            )}
            <div className="space-y-3">
              {plan.assignments.map((a) => (
                <Panel key={a.team.id} title={a.team.name} bodyClassName="p-3">
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {a.members.map((id) => {
                      const alloc = plan.cones.find((c) => c.profileId === id);
                      const completion = reports.get(id)?.completion.overall ?? null;
                      return (
                        <li key={id} className="min-w-0">
                          <TiltCard max={5}>
                            <a href={href({ name: 'char', profileId: id })} className="tilt-lift block overflow-hidden rounded-md border border-line bg-surface-2">
                              <CharArt profileId={id} width={376} height={512} layered className="aspect-[4/3]" />
                              <span className="tilt-layer-plate block space-y-1 px-2 pt-1.5 pb-2">
                                <span className="block truncate font-display text-[15px] font-semibold">
                                  {nameOf(id)}
                                  {a.sustain === id && <span className="font-sans text-[12px] font-normal text-ink-faint"> · sustain</span>}
                                </span>
                                <span className="flex items-center gap-1.5 text-[12px] text-ink-faint">
                                  {alloc?.coneId && <GameImg src={coneIconUrl(alloc.coneId)} width={20} height={20} className="shrink-0" />}
                                  <span className="truncate">{alloc?.coneId ? getLightCone(alloc.coneId)?.name : 'Cône : non fourni'}</span>
                                </span>
                                {alloc?.downgradedFrom && <span className="block text-[12px] text-transition">1er choix de cône pris ailleurs</span>}
                                <span className="flex items-center gap-2">
                                  <Rail className="flex-1" progress={completion ?? 0} tone={completion === null ? 'neutral' : completion >= 0.85 ? 'ok' : 'warn'} label={`Complétion de ${nameOf(id)}`} />
                                  <Num className="w-12 text-right text-[12px] text-ink-muted">{completion === null ? 'n.r.' : `${Math.round(completion * 100)}%`}</Num>
                                </span>
                              </span>
                            </a>
                          </TiltCard>
                        </li>
                      );
                    })}
                  </ul>
                  {a.team.notes.length > 0 && <p className="mt-2 text-[12px] text-ink-faint">{a.team.notes.join(' ')}</p>}
                </Panel>
              ))}
              <p className="text-[12px] text-ink-faint">n.r. = perso non renseigné (aucune donnée importée ni saisie).</p>
            </div>

            <Panel title="Où farmer en priorité">
              <p className="mb-3 text-[12px] text-ink-faint">
                Classement par set selon le déficit cumulé des pièces des persos {plan.feasible ? 'de cette combinaison' : 'des 5 équipes'} (pièce absente, hors set ou mauvaise main stat = déficit 1). Les sources
                open-source utilisées ne fournissent pas la paire de sets de chaque Caverne : vérifie en jeu quel second set partage le domaine.
                {farm.excluded > 0 && ` ${farm.excluded} membre(s) sans données exclu(s) du calcul.`}
              </p>
              {farm.targets.length === 0 ? (
                <p className="text-ink-muted">Aucun besoin détecté : renseigne les reliques des membres (import vitrine ou saisie) pour obtenir un classement.</p>
              ) : (
                <ol className="space-y-2.5">
                  {farm.targets.map((f, i) => (
                    <li key={f.setId} className="flex gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm bg-bg">
                        <GameImg src={setIconUrl(f.setId)} width={40} height={40} />
                      </span>
                      <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span>
                          <Num className="text-ink-faint">{i + 1}.</Num> {setName(f.setId)} <span className="text-[12px] text-ink-faint">{f.kind === 'cavern' ? 'Caverne' : 'Planaire'}</span>
                        </span>
                        <Num className="text-ink-muted">{f.demand.toFixed(2)}</Num>
                      </div>
                      <Rail className="mt-1" progress={f.demand / maxDemand} tone={i === 0 ? 'accent' : 'neutral'} label={`Demande ${setName(f.setId)}`} />
                      <p className="mt-1 text-[12px] text-ink-faint">{f.needs.map((n) => `${nameOf(n.profileId)} (${n.slots.map((s) => SLOT_LABEL_FR[s]).join(', ')})`).join(' · ')}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}

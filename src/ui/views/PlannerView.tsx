/**
 * Planificateur 3 équipes Endgame + optimiseur de farm.
 */
import { useMemo, useState } from 'react';
import { BOX, getLightCone, profileDisplayName } from '../../data/gameData';
import { TEAMS } from '../../data/teams';
import { rankFarmTargets } from '../../engine/farmPlanner';
import { rankTeamCombos, type PlannerMemberInfo } from '../../engine/teamPlanner';
import { useAccount } from '../../store/AccountStore';
import { setName, useDerived } from '../../store/useDerived';
import { SLOT_LABEL_FR } from '../../domain/stats';
import { href } from '../router';
import { Bar, CharIcon, Num, Panel, PercentBar, cx } from '../components/primitives';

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
        <h1 className="text-lg font-semibold">Équipes & Farm</h1>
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
                  className={cx('w-full rounded-sm border px-2.5 py-2 text-left', i === selected ? 'border-accent bg-surface-2' : 'border-line hover:border-line-strong')}
                >
                  <span className="block text-[13px]">{c.assignments.map((a) => a.team.name.split(' (')[0]).join(' + ')}</span>
                  <span className={cx('text-[11px]', c.feasible ? 'text-valid' : 'text-garbage')}>
                    {c.feasible ? 'Faisable' : 'Impossible'}
                    {c.readiness !== null && c.feasible && (
                      <Num className="text-ink-faint">
                        {' '}
                        · préparation {Math.round(c.readiness * 100)}% · {c.coverage.withData}/{c.coverage.total} renseignés
                      </Num>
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
              <div role="alert" className="rounded-sm border border-garbage/50 bg-garbage/10 px-3 py-2 text-garbage">
                {plan.issues.map((i) => (
                  <p key={i}>{i}</p>
                ))}
              </div>
            )}
            <div className="grid gap-3 lg:grid-cols-3">
              {plan.assignments.map((a) => (
                <Panel key={a.team.id} title={a.team.name}>
                  <ul className="space-y-2">
                    {a.members.map((id) => {
                      const alloc = plan.cones.find((c) => c.profileId === id);
                      return (
                        <li key={id} className="flex items-start gap-2.5">
                          <CharIcon profileId={id} size={32} />
                          <div className="min-w-0 flex-1">
                            <a href={href({ name: 'char', profileId: id })} className="block truncate text-[13px] hover:text-accent">
                              {nameOf(id)}
                              {a.sustain === id && <span className="text-[11px] text-ink-faint"> · sustain</span>}
                            </a>
                            <p className="truncate text-[11px] text-ink-faint">
                              {alloc?.coneId ? getLightCone(alloc.coneId)?.name : 'Cône : non fourni'}
                              {alloc?.downgradedFrom && <span className="text-transition"> (1er choix pris ailleurs)</span>}
                            </p>
                            <PercentBar value={reports.get(id)?.completion.overall ?? null} />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {a.team.notes.length > 0 && <p className="mt-3 text-[11px] text-ink-faint">{a.team.notes.join(' ')}</p>}
                </Panel>
              ))}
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
                    <li key={f.setId}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span>
                          <Num className="text-ink-faint">{i + 1}.</Num> {setName(f.setId)} <span className="text-[11px] text-ink-faint">{f.kind === 'cavern' ? 'Caverne' : 'Planaire'}</span>
                        </span>
                        <Num className="text-ink-muted">{f.demand.toFixed(2)}</Num>
                      </div>
                      <Bar progress={f.demand / maxDemand} tone="neutral" label={`Demande ${setName(f.setId)}`} />
                      <p className="mt-0.5 text-[11px] text-ink-faint">{f.needs.map((n) => `${nameOf(n.profileId)} (${n.slots.map((s) => SLOT_LABEL_FR[s]).join(', ')})`).join(' · ')}</p>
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

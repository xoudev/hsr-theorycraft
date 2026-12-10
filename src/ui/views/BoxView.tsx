/**
 * Ma Box : les 49 personnages (51 profils) en liste dense, filtrable,
 * avec complétion et alertes visibles d'un coup d'œil.
 */
import { useMemo, useState } from 'react';
import { BOX, getCharacter, labels, profileDisplayName } from '../../data/gameData';
import { countBoxCharacters } from '../../data/box';
import { TEAMS } from '../../data/teams';
import { PATH_IDS, ELEMENT_IDS } from '../../data/generatedSchema';
import type { Confidence } from '../../domain/types';
import type { CharacterStatus } from '../../engine/gapAnalysis';
import { useAccount } from '../../store/AccountStore';
import { useDerived } from '../../store/useDerived';
import { href } from '../router';
import { Button, CharIcon, ConfidenceBadge, EmptyState, Label, Num, PercentBar, RarityMark, STATUS_META, cx } from '../components/primitives';

const teamOf = (id: string) => TEAMS.filter((t) => t.core.includes(id) || t.sustainCandidates.includes(id));

export function BoxView() {
  const { state, dispatch } = useAccount();
  const { buildById, reports } = useDerived();
  const [q, setQ] = useState('');
  const [path, setPath] = useState('');
  const [element, setElement] = useState('');
  const [rarity, setRarity] = useState('');
  const [conf, setConf] = useState<'' | Confidence>('');
  const [team, setTeam] = useState('');
  const [status, setStatus] = useState<'' | CharacterStatus>('');

  const rows = useMemo(
    () =>
      BOX.map((p) => {
        const c = getCharacter(p.id);
        const b = buildById.get(p.id);
        const r = reports.get(p.id);
        return { p, c, b, r, name: profileDisplayName(p), teams: teamOf(p.id) };
      }),
    [buildById, reports],
  );

  const filtered = rows
    .filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()))
    .filter((x) => !path || x.c?.path === path)
    .filter((x) => !element || x.c?.element === element)
    .filter((x) => !rarity || String(x.c?.rarity) === rarity)
    .filter((x) => !conf || x.b?.confidence === conf)
    .filter((x) => !team || x.teams.some((t) => t.id === team))
    .filter((x) => !status || x.r?.status === status)
    .sort((a, b) => {
      // Alertes d'abord, puis persos d'équipe, puis nom.
      const prio = (s?: CharacterStatus) => (s === 'ALERT' ? 0 : s === 'IN_PROGRESS' ? 1 : s === 'VALIDATED' ? 2 : 3);
      return prio(a.r?.status) - prio(b.r?.status) || b.teams.length - a.teams.length || a.name.localeCompare(b.name, 'fr');
    });

  const filled = Object.keys(state.characters).length;
  const alertCount = rows.filter((x) => x.r?.status === 'ALERT').length;
  const verified = rows.filter((x) => x.b?.confidence === 'VERIFIED').length;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Ma Box</h1>
          <p className="text-ink-muted">
            <Num>{countBoxCharacters()}</Num> personnages · <Num>{BOX.length}</Num> profils (Pionnier ×3 Voies) · <Num>{verified}</Num> builds vérifiés ·{' '}
            <Num>{filled}</Num> renseignés · <Num className={alertCount > 0 ? 'text-garbage' : ''}>{alertCount}</Num> en alerte
          </p>
        </div>
      </header>

      {filled === 0 && (
        <EmptyState
          title="Aucun personnage renseigné"
          body="Synchronise ta vitrine (8 persos exposés) ou charge la démo (Castorice + La Grande Herta, données d'exemple) pour voir les diagnostics."
          action={
            <>
              <a href={href({ name: 'data' })} className="inline-flex min-h-8 items-center rounded-sm bg-accent px-3 text-[13px] font-semibold text-bg">
                Importer ma vitrine
              </a>
              <Button onClick={() => dispatch({ type: 'loadDemo' })}>Charger la démo</Button>
            </>
          }
        />
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        <div className="col-span-2 sm:col-span-4 xl:col-span-1">
          <Label htmlFor="f-q">Recherche</Label>
          <input id="f-q" className="field w-full" placeholder="Nom" value={q} onChange={(e) => setQ(e.target.value.slice(0, 40))} />
        </div>
        <Filter id="f-path" label="Voie" value={path} onChange={setPath} options={PATH_IDS.map((p) => [p, labels.paths[p] ?? p])} />
        <Filter id="f-el" label="Élément" value={element} onChange={setElement} options={ELEMENT_IDS.map((e) => [e, labels.elements[e]?.name ?? e])} />
        <Filter id="f-r" label="Rareté" value={rarity} onChange={setRarity} options={[['5', '5★'], ['4', '4★']]} />
        <Filter
          id="f-c"
          label="Badge"
          value={conf}
          onChange={(v) => setConf(v as '' | Confidence)}
          options={[['VERIFIED', 'Vérifié 4.7'], ['COMMUNITY', 'Poids communauté'], ['CUSTOM', 'Custom']]}
        />
        <Filter id="f-t" label="Équipe" value={team} onChange={setTeam} options={TEAMS.map((t) => [t.id, t.name])} />
        <Filter
          id="f-s"
          label="Statut"
          value={status}
          onChange={(v) => setStatus(v as '' | CharacterStatus)}
          options={(Object.keys(STATUS_META) as CharacterStatus[]).map((s) => [s, STATUS_META[s].label])}
        />
      </div>

      <div className="overflow-x-auto rounded-md border border-line bg-surface">
        <table className="w-full min-w-[760px] text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-[11px] text-ink-faint">
              <th className="px-3 py-2 font-medium">Personnage</th>
              <th className="px-3 py-2 font-medium">Voie · Élément</th>
              <th className="px-3 py-2 font-medium">Source du build</th>
              <th className="px-3 py-2 font-medium">Équipe</th>
              <th className="px-3 py-2 font-medium">Complétion</th>
              <th className="px-3 py-2 font-medium">Statut</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(({ p, c, b, r, name, teams }) => (
              <tr key={p.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                <td className="px-3 py-1.5">
                  <a href={href({ name: 'char', profileId: p.id })} className="flex items-center gap-2.5 hover:text-accent">
                    <CharIcon profileId={p.id} />
                    <span className="font-medium">{name}</span>
                    {c && <RarityMark rarity={c.rarity} />}
                  </a>
                </td>
                <td className="px-3 py-1.5 text-ink-muted">
                  {c ? `${labels.paths[c.path] ?? c.path} · ${labels.elements[c.element]?.name ?? c.element}` : '—'}
                </td>
                <td className="px-3 py-1.5">{b && <ConfidenceBadge confidence={b.confidence} />}</td>
                <td className="px-3 py-1.5 text-ink-muted">{teams.map((t) => t.name.split(' (')[0]).join(', ') || '—'}</td>
                <td className="px-3 py-1.5">
                  <PercentBar value={r?.completion.overall ?? null} />
                </td>
                <td className="px-3 py-1.5">
                  {r && (
                    <span className={cx('text-[12px] font-medium', STATUS_META[r.status].cls)}>
                      {STATUS_META[r.status].label}
                      {r.alerts.length > 0 && <Num> · {r.alerts.length}</Num>}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="px-3 py-6 text-center text-ink-muted">Aucun personnage ne correspond à ces filtres.</p>}
      </div>
    </div>
  );
}

function Filter({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <select id={id} className="field w-full" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Tous</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

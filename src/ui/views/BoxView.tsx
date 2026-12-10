/**
 * Ma Box. Décision de l'écran : « sur quel perso travailler maintenant ? »
 *  - en tête : la carte stellaire 3D (vue d'ensemble des statuts) et la file « À traiter en priorité »
 *    (To-Do de toute la box, alertes d'abord) ;
 *  - dessous : les 51 profils en cartes 3D (ou en liste dense), filtres / tri / vue mémorisés.
 */
import { Suspense, lazy, useCallback, useMemo } from 'react';
import { BOX, getCharacter, labels, profileDisplayName } from '../../data/gameData';
import { countBoxCharacters } from '../../data/box';
import { TEAMS } from '../../data/teams';
import { PATH_IDS, ELEMENT_IDS } from '../../data/generatedSchema';
import type { CharacterStatus } from '../../engine/gapAnalysis';
import { useAccount } from '../../store/AccountStore';
import { useDerived } from '../../store/useDerived';
import { BOX_SORTS, EMPTY_FILTERS, useUiPrefs, type BoxFilters, type BoxSort } from '../../store/uiPrefs';
import { href } from '../router';
import { useReducedMotion } from '../hooks';
import {
  Button,
  CharArt,
  CharIcon,
  ConfidenceBadge,
  ElementIcon,
  EmptyState,
  Label,
  Num,
  PathIcon,
  PercentBar,
  RarityMark,
  Rail,
  STATUS_META,
  TiltCard,
  cx,
} from '../components/primitives';
import type { StarEntry } from '../components/StarMap';

const StarMap = lazy(() => import('../components/StarMap'));

const teamOf = (id: string) => TEAMS.filter((t) => t.core.includes(id) || t.sustainCandidates.includes(id));
const STATUS_ORDER: Record<CharacterStatus, number> = { ALERT: 0, IN_PROGRESS: 1, VALIDATED: 2, NO_DATA: 3 };
const SORT_LABEL: Record<BoxSort, string> = {
  priority: 'Priorité (alertes d’abord)',
  name: 'Nom',
  'completion-asc': 'Complétion croissante',
  'completion-desc': 'Complétion décroissante',
  rarity: 'Rareté',
};
const TODO_KIND_LABEL = { alert: 'Alerte', trace: 'Trace', 'weak-relic': 'Relique', threshold: 'Palier', 'light-cone': 'Cône', farm: 'Farm' } as const;

export function BoxView({ onOpenSearch }: { onOpenSearch: () => void }) {
  const { state, dispatch } = useAccount();
  const { buildById, reports } = useDerived();
  const { prefs, update } = useUiPrefs();
  const reducedMotion = useReducedMotion();
  const f = prefs.boxFilters;
  const setFilter = (patch: Partial<BoxFilters>) => update((p) => ({ boxFilters: { ...p.boxFilters, ...patch } }));

  const rows = useMemo(
    () =>
      BOX.map((p) => {
        const c = getCharacter(p.id);
        return { p, c, b: buildById.get(p.id), r: reports.get(p.id), name: profileDisplayName(p), teams: teamOf(p.id) };
      }),
    [buildById, reports],
  );

  const filtered = rows
    .filter((x) => !f.q || x.name.toLowerCase().includes(f.q.toLowerCase()))
    .filter((x) => !f.path || x.c?.path === f.path)
    .filter((x) => !f.element || x.c?.element === f.element)
    .filter((x) => !f.rarity || String(x.c?.rarity) === f.rarity)
    .filter((x) => !f.conf || x.b?.confidence === f.conf)
    .filter((x) => !f.team || x.teams.some((t) => t.id === f.team))
    .filter((x) => !f.status || x.r?.status === f.status)
    .sort((a, b) => {
      const byName = a.name.localeCompare(b.name, 'fr');
      const ca = a.r?.completion.overall ?? null;
      const cb = b.r?.completion.overall ?? null;
      switch (prefs.boxSort) {
        case 'name':
          return byName;
        case 'completion-asc':
          return (ca ?? 2) - (cb ?? 2) || byName;
        case 'completion-desc':
          return (cb ?? -1) - (ca ?? -1) || byName;
        case 'rarity':
          return (b.c?.rarity ?? 0) - (a.c?.rarity ?? 0) || byName;
        default:
          return STATUS_ORDER[a.r?.status ?? 'NO_DATA'] - STATUS_ORDER[b.r?.status ?? 'NO_DATA'] || b.teams.length - a.teams.length || byName;
      }
    });

  const filled = Object.keys(state.characters).length;
  const counts = useMemo(() => {
    const out: Record<CharacterStatus, number> = { ALERT: 0, IN_PROGRESS: 0, VALIDATED: 0, NO_DATA: 0 };
    for (const x of rows) out[x.r?.status ?? 'NO_DATA']++;
    return out;
  }, [rows]);
  const verified = rows.filter((x) => x.b?.confidence === 'VERIFIED').length;
  const activeFilters = Object.values(f).filter(Boolean).length;

  // File de travail globale : To-Do de chaque perso renseigné, triée par priorité puis complétion.
  const queue = useMemo(
    () =>
      rows
        .filter((x) => state.characters[x.p.id] && x.r)
        .flatMap((x) => (x.r?.todo ?? []).map((t) => ({ ...t, profileId: x.p.id, name: x.name, completion: x.r?.completion.overall ?? 0 })))
        .sort((a, b) => a.priority - b.priority || a.completion - b.completion)
        .slice(0, 7),
    [rows, state.characters],
  );

  const starEntries = useMemo<StarEntry[]>(
    () =>
      rows.flatMap((x) =>
        x.c
          ? [
              {
                id: x.p.id,
                name: x.name,
                path: x.c.path,
                rarity: x.c.rarity,
                statusLabel: STATUS_META[x.r?.status ?? 'NO_DATA'].label,
                color: STATUS_META[x.r?.status ?? 'NO_DATA'].hex,
                completion: x.r?.completion.overall ?? null,
              },
            ]
          : [],
      ),
    [rows],
  );
  const openChar = useCallback((id: string) => {
    window.location.hash = href({ name: 'char', profileId: id });
  }, []);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[30px] leading-tight font-bold">Ma Box</h1>
          <p className="text-ink-muted">
            <Num>{countBoxCharacters()}</Num> personnages · <Num>{BOX.length}</Num> profils (Pionnier ×3 Voies) · <Num>{verified}</Num> builds vérifiés ·{' '}
            <Num>{filled}</Num> renseignés
          </p>
        </div>
        <Button variant="ghost" onClick={onOpenSearch}>
          Aller à un perso…
        </Button>
      </header>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="flex flex-col overflow-hidden rounded-md border border-line bg-surface" aria-labelledby="starmap-title">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <h2 id="starmap-title" className="text-[16px] font-semibold">
              Carte stellaire
            </h2>
            {reducedMotion ? (
              <span className="text-[12px] text-ink-faint">Rotation désactivée (mouvement réduit)</span>
            ) : (
              <Button variant="ghost" aria-pressed={prefs.starMapPaused} onClick={() => update({ starMapPaused: !prefs.starMapPaused })}>
                {prefs.starMapPaused ? 'Reprendre la rotation' : 'Mettre en pause'}
              </Button>
            )}
          </header>
          <p className="sr-only">
            Vue 3D de la box : {counts.ALERT} en alerte, {counts.IN_PROGRESS} en cours, {counts.VALIDATED} validés, {counts.NO_DATA} non renseignés. La grille plus bas contient les mêmes
            informations.
          </p>
          <div className="h-[300px] bg-bg sm:h-[340px] xl:h-auto xl:min-h-[340px] xl:flex-1">
            <Suspense fallback={<p className="flex h-full items-center justify-center text-ink-faint">Chargement de la carte 3D…</p>}>
              <StarMap entries={starEntries} onSelect={openChar} paused={prefs.starMapPaused} />
            </Suspense>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line px-3 py-2 text-[12px] text-ink-muted">
            {(Object.keys(STATUS_META) as CharacterStatus[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={f.status === s}
                title={`Filtrer la grille : ${STATUS_META[s].label}`}
                onClick={() => setFilter({ status: f.status === s ? '' : s })}
                className={cx('flex min-h-9 items-center gap-1.5 rounded-sm px-1.5 hover:bg-surface-2 active:bg-surface-3', f.status === s && 'bg-surface-2 text-ink')}
              >
                <span aria-hidden className={cx('h-2.5 w-2.5 rounded-full', STATUS_META[s].fill)} />
                {STATUS_META[s].label} <Num className="text-ink">{counts[s]}</Num>
              </button>
            ))}
            <span className="ml-auto flex flex-wrap items-center gap-1 text-ink-faint">
              Anneaux, du centre vers l’extérieur :
              {PATH_IDS.map((p) => (
                <PathIcon key={p} path={p} size={15} />
              ))}
            </span>
          </div>
        </section>

        <section className="rounded-md border border-line bg-surface" aria-labelledby="queue-title">
          <header className="border-b border-line px-4 py-2.5">
            <h2 id="queue-title" className="text-[16px] font-semibold">
              À traiter en priorité
            </h2>
          </header>
          {filled === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Aucun personnage renseigné"
                body="Importe ta vitrine (8 persos exposés) ou charge la démo (Castorice et La Grande Herta, données d'exemple) pour obtenir une file de travail."
                action={
                  <>
                    <a href={href({ name: 'data' })} className="inline-flex min-h-9 items-center rounded-sm bg-accent px-3 text-[13px] font-semibold text-bg hover:bg-[#e0c084]">
                      Importer ma vitrine
                    </a>
                    <Button onClick={() => dispatch({ type: 'loadDemo' })}>Charger la démo</Button>
                  </>
                }
              />
            </div>
          ) : queue.length === 0 ? (
            <p className="p-4 text-valid">Rien à traiter : tous les critères connus des persos renseignés sont remplis.</p>
          ) : (
            <ol className="divide-y divide-line">
              {queue.map((t, i) => (
                <li key={`${t.profileId}-${i}`}>
                  <a href={href({ name: 'char', profileId: t.profileId })} className="flex items-start gap-3 px-4 py-2.5 hover:bg-surface-2 active:bg-surface-3">
                    <CharIcon profileId={t.profileId} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-semibold">{t.name}</span>
                        <span className={cx('text-[12px]', t.kind === 'alert' ? 'text-garbage-ink' : 'text-ink-faint')}>
                          P{t.priority} · {TODO_KIND_LABEL[t.kind]}
                        </span>
                      </span>
                      <span className="block text-[13px] text-ink-muted">{t.message}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section aria-labelledby="roster-title" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="roster-title" className="text-[20px] font-semibold">
            Personnages{' '}
            <Num className="text-[14px] font-normal text-ink-muted">
              {filtered.length}/{BOX.length}
            </Num>
          </h2>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label htmlFor="f-sort">Tri</Label>
              <select id="f-sort" className="field" value={prefs.boxSort} onChange={(e) => update({ boxSort: e.target.value as BoxSort })}>
                {BOX_SORTS.map((s) => (
                  <option key={s} value={s}>
                    {SORT_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div role="group" aria-label="Affichage" className="flex rounded-sm border border-line">
              {(['cards', 'list'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={prefs.boxView === v}
                  onClick={() => update({ boxView: v })}
                  className={cx('min-h-9 px-3 text-[13px] active:bg-surface', prefs.boxView === v ? 'bg-surface-3 font-semibold text-ink' : 'text-ink-muted hover:text-ink')}
                >
                  {v === 'cards' ? 'Cartes' : 'Liste'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
          <div className="col-span-2 sm:col-span-4 xl:col-span-1">
            <Label htmlFor="f-q">Nom</Label>
            <input id="f-q" className="field w-full" placeholder="Filtrer par nom" value={f.q} onChange={(e) => setFilter({ q: e.target.value.slice(0, 40) })} />
          </div>
          <Filter id="f-path" label="Voie" value={f.path} onChange={(v) => setFilter({ path: v })} options={PATH_IDS.map((p) => [p, labels.paths[p] ?? p])} />
          <Filter id="f-el" label="Élément" value={f.element} onChange={(v) => setFilter({ element: v })} options={ELEMENT_IDS.map((e) => [e, labels.elements[e]?.name ?? e])} />
          <Filter id="f-r" label="Rareté" value={f.rarity} onChange={(v) => setFilter({ rarity: v })} options={[['5', '5★'], ['4', '4★']]} />
          <Filter
            id="f-c"
            label="Badge"
            value={f.conf}
            onChange={(v) => setFilter({ conf: v })}
            options={[['VERIFIED', 'Vérifié 4.7'], ['COMMUNITY', 'Poids communauté'], ['CUSTOM', 'Custom']]}
          />
          <Filter id="f-t" label="Équipe" value={f.team} onChange={(v) => setFilter({ team: v })} options={TEAMS.map((t) => [t.id, t.name])} />
          <Filter id="f-s" label="Statut" value={f.status} onChange={(v) => setFilter({ status: v })} options={(Object.keys(STATUS_META) as CharacterStatus[]).map((s) => [s, STATUS_META[s].label])} />
        </div>
        {activeFilters > 0 && (
          <p className="flex items-center gap-2 text-[13px] text-ink-muted">
            <Num>{activeFilters}</Num> filtre{activeFilters > 1 ? 's' : ''} actif{activeFilters > 1 ? 's' : ''} (mémorisés)
            <Button variant="ghost" onClick={() => update({ boxFilters: EMPTY_FILTERS })}>
              Réinitialiser
            </Button>
          </p>
        )}

        {filtered.length === 0 ? (
          <EmptyState
            title="Aucun personnage ne correspond"
            body="Les filtres actifs excluent toute la box."
            action={<Button onClick={() => update({ boxFilters: EMPTY_FILTERS })}>Réinitialiser les filtres</Button>}
          />
        ) : prefs.boxView === 'cards' ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-7">
            {filtered.map(({ p, c, b, r, name }) => (
              <li key={p.id}>
                <TiltCard>
                  {/* Bordure basse dorée / violette = rareté 5★ / 4★ (convention du jeu), pas une décoration. */}
                  <a
                    href={href({ name: 'char', profileId: p.id })}
                    aria-label={`${name}, ${STATUS_META[r?.status ?? 'NO_DATA'].label}`}
                    className={cx('tilt-lift relative block overflow-hidden rounded-md border border-b-2 border-line bg-surface', c?.rarity === 5 ? 'border-b-r5/80' : 'border-b-r4/80')}
                  >
                    <CharArt profileId={p.id} width={376} height={512} layered className="aspect-[3/4]" />
                    <div className="tilt-layer-plate absolute top-1.5 left-1.5 flex flex-col gap-1 rounded-sm bg-bg/70 p-1">
                      {c && <ElementIcon element={c.element} size={18} />}
                      {c && <PathIcon path={c.path} size={18} />}
                    </div>
                    {b && b.confidence !== 'COMMUNITY' && <ConfidenceBadge confidence={b.confidence} className="tilt-layer-plate absolute top-1.5 right-1.5" />}
                    <div className="tilt-layer-plate absolute inset-x-0 bottom-0 bg-gradient-to-t from-bg via-bg/90 to-transparent px-2.5 pt-8 pb-2">
                      <p className="truncate font-display text-[16px] leading-tight font-semibold">{name}</p>
                      <p className="mt-0.5 flex items-center justify-between text-[12px]">
                        <span className={STATUS_META[r?.status ?? 'NO_DATA'].cls}>{STATUS_META[r?.status ?? 'NO_DATA'].label}</span>
                        {c && <RarityMark rarity={c.rarity} />}
                      </p>
                      {r && r.status !== 'NO_DATA' && (
                        <Rail
                          className="mt-1.5"
                          progress={r.completion.overall ?? 0}
                          tone={r.status === 'ALERT' ? 'fail' : r.status === 'VALIDATED' ? 'ok' : 'warn'}
                          label={`Complétion de ${name}`}
                        />
                      )}
                    </div>
                  </a>
                </TiltCard>
              </li>
            ))}
          </ul>
        ) : (
          <div className="overflow-x-auto rounded-md border border-line bg-surface">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-ink-faint">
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
                      <a href={href({ name: 'char', profileId: p.id })} className="flex min-h-9 items-center gap-2.5 hover:text-accent">
                        <CharIcon profileId={p.id} />
                        <span className="font-medium">{name}</span>
                        {c && <RarityMark rarity={c.rarity} />}
                      </a>
                    </td>
                    <td className="px-3 py-1.5 text-ink-muted">
                      {c ? (
                        <span className="flex items-center gap-3">
                          <PathIcon path={c.path} withLabel />
                          <ElementIcon element={c.element} withLabel />
                        </span>
                      ) : (
                        'inconnu'
                      )}
                    </td>
                    <td className="px-3 py-1.5">{b && <ConfidenceBadge confidence={b.confidence} />}</td>
                    <td className="px-3 py-1.5 text-ink-muted">{teams.map((t) => t.name.split(' (')[0]).join(', ') || 'aucune'}</td>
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
          </div>
        )}
      </section>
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

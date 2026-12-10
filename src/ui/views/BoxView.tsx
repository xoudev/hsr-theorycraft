/**
 * Accueil « Mes personnages », style IPTV. Une seule question : « sur quel perso travailler maintenant ? »
 *  - en tête, un bandeau : par défaut le perso le plus urgent et sa prochaine action ; dès qu'une affiche
 *    reçoit le focus (flèches, manette), le bandeau passe à ce perso, comme le programme survolé d'une
 *    interface de télé. Sans données, il propose importer ou la démo ;
 *  - dessous, toute la box : en rangées d'affiches par statut (défaut), en grille ou en tableau, avec
 *    recherche, filtres de statut visibles et filtres avancés repliés (divulgation progressive).
 * Mode TV : bandeau fixe en haut, la box défile seule dessous, au rythme du focus ; la page ne défile pas.
 */
import { useEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import { BOX, getCharacter, labels, profileDisplayName } from '../../data/gameData';
import { countBoxCharacters } from '../../data/box';
import { TEAMS } from '../../data/teams';
import { PATH_IDS, ELEMENT_IDS } from '../../data/generatedSchema';
import type { CharacterStatus, TodoItem } from '../../engine/gapAnalysis';
import { useAccount } from '../../store/AccountStore';
import { useDerived } from '../../store/useDerived';
import { BOX_SORTS, BOX_VIEWS, EMPTY_FILTERS, useUiPrefs, type BoxFilters, type BoxSort, type BoxView as BoxViewMode } from '../../store/uiPrefs';
import { href } from '../router';
import { CharPoster, PosterRail, Portrait, Stage } from '../components/media';
import {
  Button,
  CharArt,
  CharIcon,
  ConfidenceBadge,
  EmptyState,
  Label,
  Num,
  PRIORITY_META,
  Rail,
  RarityMark,
  STATUS_META,
  StatusLabel,
  buttonClass,
  cx,
} from '../components/primitives';

const VIEW_LABEL: Record<BoxViewMode, string> = { rows: 'Rangées', grid: 'Grille', list: 'Liste' };
/** Titres des rangées, dans l'ordre d'urgence. */
const ROW_TITLE: Record<CharacterStatus, string> = { ALERT: 'À corriger', IN_PROGRESS: 'À améliorer', VALIDATED: 'Prêts', NO_DATA: 'Pas encore importés' };
const ROW_ORDER: readonly CharacterStatus[] = ['ALERT', 'IN_PROGRESS', 'VALIDATED', 'NO_DATA'];

const teamOf = (id: string) => TEAMS.filter((t) => t.core.includes(id) || t.sustainCandidates.includes(id));
const STATUS_ORDER: Record<CharacterStatus, number> = { ALERT: 0, IN_PROGRESS: 1, VALIDATED: 2, NO_DATA: 3 };
const STATUS_CHIPS: readonly { value: '' | CharacterStatus; label: string }[] = [
  { value: '', label: 'Tous' },
  { value: 'ALERT', label: 'À corriger' },
  { value: 'IN_PROGRESS', label: 'À améliorer' },
  { value: 'VALIDATED', label: 'Prêts' },
  { value: 'NO_DATA', label: 'Pas importés' },
];
const SORT_LABEL: Record<BoxSort, string> = {
  priority: 'Ce qui demande le plus d’attention',
  name: 'Nom (A à Z)',
  'completion-asc': 'Les moins avancés d’abord',
  'completion-desc': 'Les plus avancés d’abord',
  rarity: 'Rareté (5★ d’abord)',
};

export function BoxView() {
  const { state, dispatch } = useAccount();
  const { buildById, reports } = useDerived();
  const { prefs, update } = useUiPrefs();
  const f = prefs.boxFilters;
  const setFilter = (patch: Partial<BoxFilters>) => update((p) => ({ boxFilters: { ...p.boxFilters, ...patch } }));
  // Les filtres avancés s'ouvrent d'eux-mêmes si l'un d'eux est actif (sinon on ne comprendrait pas le résultat).
  const advancedActive = [f.path, f.element, f.rarity, f.conf, f.team].filter(Boolean).length;
  const [moreOpen, setMoreOpen] = useState(advancedActive > 0 || prefs.boxSort !== 'priority');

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
    .filter((x) => !f.status || (x.r?.status ?? 'NO_DATA') === f.status)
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
  const activeFilters = Object.values(f).filter(Boolean).length;

  // « À faire ensuite » : l'action la plus urgente de chaque perso renseigné, puis tri par urgence et avancement.
  const next = useMemo(
    () =>
      rows
        .flatMap((x) => {
          const first: TodoItem | undefined = x.r?.todo[0];
          if (!state.characters[x.p.id] || !x.r || !first) return [];
          return [{ item: first, more: x.r.todo.length - 1, profileId: x.p.id, name: x.name, completion: x.r.completion.overall ?? 0 }];
        })
        .sort((a, b) => a.item.priority - b.item.priority || a.completion - b.completion),
    [rows, state.characters],
  );
  const featured = next[0];

  // Bandeau qui suit le focus : délai court pour ne pas changer d'image à chaque pas d'une rangée parcourue vite.
  const [focusId, setFocusId] = useState<string | null>(null);
  const spotTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(spotTimer.current), []);
  const onRosterFocus = (e: FocusEvent<HTMLElement>) => {
    const id = e.target.closest('[data-spot]')?.getAttribute('data-spot');
    if (!id || !BOX.some((p) => p.id === id)) return;
    window.clearTimeout(spotTimer.current);
    spotTimer.current = window.setTimeout(() => setFocusId(id), 250);
  };
  const spotId = focusId ?? featured?.profileId ?? null;
  const spot = spotId ? rows.find((x) => x.p.id === spotId) : undefined;
  const spotTodo = spot?.r && state.characters[spot.p.id] ? spot.r.todo[0] : undefined;
  const spotStatus: CharacterStatus = spot && state.characters[spot.p.id] ? (spot.r?.status ?? 'NO_DATA') : 'NO_DATA';
  const spotPct = spotStatus === 'NO_DATA' ? null : (spot?.r?.completion.overall ?? null);
  /** Premier perso de la box affichée : il reçoit le focus à l'arrivée sur la page (mode TV). */
  const firstShown = prefs.boxView === 'rows' ? ROW_ORDER.map((s) => filtered.find((x) => (x.r?.status ?? 'NO_DATA') === s)).find(Boolean)?.p.id : filtered[0]?.p.id;
  const billboardSize = 'tv:h-[clamp(230px,38vh,470px)] tv:shrink-0 tv:rounded-none tv:border-0 tv:border-b tv:border-line';

  return (
    <div className="space-y-12 tv:flex tv:h-full tv:flex-col tv:space-y-0">
      <header className="max-w-2xl tv:sr-only">
        <h1 className="display text-[44px] sm:text-[52px]">Mes personnages</h1>
        <p className="mt-3 text-[16px] text-ink-muted">
          Ouvre un personnage pour voir ce qui lui manque : reliques à remplacer, stats à atteindre, traces à monter. Ta box compte <Num>{countBoxCharacters()}</Num> personnages
          {filled > 0 && (
            <>
              , dont <Num>{filled}</Num> avec des données
            </>
          )}
          .
        </p>
      </header>

      {filled === 0 ? (
        <Stage aria-labelledby="start-title" className={cx('p-6 sm:p-10 tv:flex tv:flex-col tv:justify-center tv:px-10', billboardSize)}>
          <h2 id="start-title" className="display text-[36px] sm:text-[44px]">
            Pour commencer
          </h2>
          <p className="mt-3 max-w-2xl text-[16px] text-ink-muted">
            L’app a besoin de tes reliques pour te conseiller. Le plus rapide : importer ta vitrine de profil (les 8 persos que tu y exposes). Tu peux aussi essayer avec deux
            personnages d’exemple, ou ouvrir n’importe quel perso plus bas et saisir ses reliques à la main.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href={href({ name: 'data' })} className={buttonClass('primary')}>
              Importer ma vitrine
            </a>
            <Button onClick={() => dispatch({ type: 'loadDemo' })}>Essayer avec la démo</Button>
          </div>
        </Stage>
      ) : !spot ? (
        <Stage aria-labelledby="next-title" className={cx('p-6 sm:p-10 tv:flex tv:flex-col tv:justify-center tv:px-10', billboardSize)}>
          <h2 id="next-title" className="display text-[36px] sm:text-[44px]">
            Tout est en ordre
          </h2>
          <p className="mt-3 max-w-2xl text-[16px] text-ink-muted">Les persos que tu as renseignés remplissent tous leurs critères connus. Importe ta vitrine à nouveau après tes prochains farms.</p>
        </Stage>
      ) : (
        /* Bandeau : le perso focalisé, sinon le plus urgent, comme le programme mis en avant d'une interface de télé.
           En mode TV, l'art en pied occupe la droite, fondu vers le texte ; le texte reste sur la partie unie (contraste mesuré). */
        <Stage aria-labelledby="next-title" backdropProfileId={spot.p.id} className={billboardSize}>
          <Portrait
            key={spot.p.id}
            profileId={spot.p.id}
            fit="cover"
            priority
            className="absolute inset-y-0 right-0 -z-10 hidden w-[62%] [mask-image:linear-gradient(to_right,transparent,black_38%)] tv:block"
          />
          <div className="grid gap-6 p-5 sm:p-8 md:grid-cols-[minmax(160px,230px)_minmax(0,1fr)] md:items-center lg:gap-10 lg:p-10 tv:flex tv:h-full tv:max-w-[52%] tv:flex-col tv:justify-center tv:gap-0 tv:px-10 tv:py-6 xl:tv:px-14">
            <CharArt profileId={spot.p.id} width={376} height={512} priority className="mx-auto aspect-[3/4] w-full max-w-[180px] rounded-lg md:max-w-none tv:hidden" />
            <div className="min-w-0">
              <h2 id="next-title" className="text-[14px] font-medium text-ink-muted">
                {focusId ? 'Sélection' : 'À faire ensuite'}
              </h2>
              <p className="display mt-1 text-[44px] leading-none sm:text-[60px] tv:text-[clamp(40px,7vh,76px)]">{spot.name}</p>
              <p className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[14px]">
                <StatusLabel status={spotStatus} />
                {spotPct !== null && (
                  <span className="text-ink-muted">
                    Avancement <Num className="font-semibold text-ink">{Math.round(spotPct * 100)} %</Num>
                  </span>
                )}
                {spotTodo && spot.r && spot.r.todo.length > 1 && (
                  <span className="text-ink-muted">
                    <Num>{spot.r.todo.length}</Num> actions
                  </span>
                )}
              </p>
              {spotTodo ? (
                <p className="mt-2 max-w-2xl text-[17px] tv:line-clamp-2">
                  <span className={cx('mr-2 font-semibold', PRIORITY_META[spotTodo.priority].cls)}>{PRIORITY_META[spotTodo.priority].label}</span>
                  {spotTodo.message}
                </p>
              ) : (
                <p className="mt-2 max-w-2xl text-[17px] text-ink-muted">
                  {spotStatus === 'NO_DATA' ? 'Pas encore de données : ouvre sa fiche pour saisir ses reliques, ou importe ta vitrine.' : 'Rien à faire : tous ses critères connus sont remplis.'}
                </p>
              )}
              <div className="mt-6 flex flex-wrap gap-3 tv:mt-5">
                {/* Libellés courts (le nom est juste au-dessus, en grand) ; le nom complet reste lu par les lecteurs d'écran. */}
                <a href={href({ name: 'char', profileId: spot.p.id })} className={buttonClass('primary')}>
                  Ouvrir la fiche<span className="sr-only"> de {spot.name}</span>
                </a>
                <a href={href({ name: 'drop', profileId: spot.p.id })} className={buttonClass('secondary')}>
                  Tester une relique<span className="sr-only"> pour {spot.name}</span>
                </a>
              </div>
            </div>
          </div>
        </Stage>
      )}

      <section aria-labelledby="roster-title" onFocus={onRosterFocus} className="space-y-5 tv:flex tv:min-h-0 tv:flex-1 tv:flex-col tv:space-y-3 tv:px-8 tv:pt-4 xl:tv:px-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="roster-title" className="text-[20px] font-semibold">
            Toute la box
          </h2>
          <p className="text-[14px] text-ink-faint" aria-live="polite">
            <Num>{filtered.length}</Num> sur <Num>{BOX.length}</Num> affichés
          </p>
        </div>

        {/* Mode TV : la barre d'outils tient sur une ligne, pour laisser la hauteur aux affiches. */}
        <div className="space-y-4 tv:flex tv:flex-wrap tv:items-end tv:gap-x-6 tv:gap-y-3 tv:space-y-0">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-72 tv:w-52">
              <Label htmlFor="f-q">Chercher un nom</Label>
              <input id="f-q" type="search" className="field w-full" placeholder="Castorice, Acheron…" value={f.q} onChange={(e) => setFilter({ q: e.target.value.slice(0, 40) })} />
            </div>
            <div role="group" aria-label="Filtrer par statut" className="flex flex-wrap gap-1.5">
              {STATUS_CHIPS.map((s) => {
                const pressed = f.status === s.value;
                const count = s.value ? counts[s.value] : BOX.length;
                return (
                  <button
                    key={s.label}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => setFilter({ status: s.value })}
                    className={cx(
                      'inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-[14px] tv:px-2.5 transition-colors',
                      pressed ? 'border-transparent bg-primary font-semibold text-on-primary' : 'border-line-strong bg-surface text-ink-muted hover:text-ink active:bg-surface-2',
                    )}
                  >
                    {s.value && <span aria-hidden className={cx('h-2 w-2 rounded-full', STATUS_META[s.value].fill)} />}
                    {s.label}
                    <Num className={pressed ? '' : 'text-ink-faint'}>{count}</Num>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" aria-expanded={moreOpen} aria-controls="more-filters" onClick={() => setMoreOpen((o) => !o)}>
                <span aria-hidden className={cx('inline-block transition-transform', moreOpen && 'rotate-90')}>
                  ›
                </span>
                Filtres et tri
                {advancedActive > 0 && <Num className="rounded-full bg-surface-3 px-1.5 text-[12px] text-ink">{advancedActive}</Num>}
              </Button>
              {activeFilters > 0 && (
                <Button variant="ghost" onClick={() => update({ boxFilters: EMPTY_FILTERS })}>
                  Effacer les filtres
                </Button>
              )}
            </div>
            <div role="group" aria-label="Affichage" className="inline-flex rounded-md border border-line-strong p-0.5">
              {BOX_VIEWS.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={prefs.boxView === v}
                  onClick={() => update({ boxView: v })}
                  className={cx('min-h-11 rounded-[7px] px-3.5 text-[14px] transition-colors', prefs.boxView === v ? 'bg-surface-3 font-semibold text-ink' : 'text-ink-muted hover:text-ink')}
                >
                  {VIEW_LABEL[v]}
                </button>
              ))}
            </div>
          </div>

          {moreOpen && (
            <div id="more-filters" className="grid gap-4 rounded-lg border border-line bg-surface p-5 sm:grid-cols-2 lg:grid-cols-3">
              <Filter id="f-path" label="Voie" value={f.path} onChange={(v) => setFilter({ path: v })} options={PATH_IDS.map((p) => [p, labels.paths[p] ?? p])} />
              <Filter id="f-el" label="Élément" value={f.element} onChange={(v) => setFilter({ element: v })} options={ELEMENT_IDS.map((e) => [e, labels.elements[e]?.name ?? e])} />
              <Filter id="f-r" label="Rareté" value={f.rarity} onChange={(v) => setFilter({ rarity: v })} options={[['5', '5 étoiles'], ['4', '4 étoiles']]} />
              <Filter id="f-t" label="Équipe" value={f.team} onChange={(v) => setFilter({ team: v })} options={TEAMS.map((t) => [t.id, t.name])} />
              <Filter
                id="f-c"
                label="Source du build conseillé"
                value={f.conf}
                onChange={(v) => setFilter({ conf: v })}
                options={[
                  ['VERIFIED', 'Build vérifié 4.7'],
                  ['COMMUNITY', 'Estimation communautaire'],
                  ['CUSTOM', 'Mes critères'],
                ]}
              />
              <div>
                <Label htmlFor="f-sort">Trier par</Label>
                <select id="f-sort" className="field w-full" value={prefs.boxSort} onChange={(e) => update({ boxSort: e.target.value as BoxSort })}>
                  {BOX_SORTS.map((s) => (
                    <option key={s} value={s}>
                      {SORT_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Mode TV : seule cette zone défile, au rythme du focus (la marge garde le contour de focus entier). */}
        <div className="tv-scroll tv:-mx-3 tv:min-h-0 tv:flex-1 tv:overflow-y-auto tv:px-3 tv:pb-4">
        {filtered.length === 0 ? (
          <EmptyState
            title="Aucun personnage ne correspond"
            body={f.q ? `Aucun nom ne contient « ${f.q} » avec ces filtres.` : 'Les filtres choisis excluent toute la box.'}
            action={<Button onClick={() => update({ boxFilters: EMPTY_FILTERS })}>Effacer les filtres</Button>}
          />
        ) : prefs.boxView === 'rows' ? (
          /* Rangées par statut, de la plus urgente à la moins urgente ; flèches haut / bas pour changer de rangée. */
          <div className="space-y-8 tv:space-y-4">
            {ROW_ORDER.map((status) => {
              const items = filtered.filter((x) => (x.r?.status ?? 'NO_DATA') === status);
              if (items.length === 0) return null;
              return (
                <PosterRail
                  key={status}
                  id={`row-${status.toLowerCase()}`}
                  title={
                    <span className="flex items-center gap-2">
                      <span aria-hidden className={cx('h-2.5 w-2.5 rounded-full', STATUS_META[status].fill)} />
                      {ROW_TITLE[status]}
                    </span>
                  }
                  count={items.length}
                  items={items}
                  itemKey={(x) => x.p.id}
                  itemClassName="w-[148px] sm:w-[168px] tv:w-[clamp(120px,15vh,176px)]"
                  renderItem={(x) => <CharPoster profileId={x.p.id} name={x.name} status={status} completion={x.r?.completion.overall ?? null} autoFocus={x.p.id === firstShown} />}
                />
              );
            })}
          </div>
        ) : prefs.boxView === 'grid' ? (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {filtered.map(({ p, r, name }) => (
              <li key={p.id} className="tv-card">
                <CharPoster profileId={p.id} name={name} status={r?.status ?? 'NO_DATA'} completion={r?.completion.overall ?? null} autoFocus={p.id === firstShown} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[720px] text-[14px]">
              <thead>
                <tr className="border-b border-line text-left text-[13px] text-ink-faint">
                  <th className="px-4 py-3 font-medium">Personnage</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium">Avancement</th>
                  <th className="px-4 py-3 font-medium">Build conseillé</th>
                  <th className="px-4 py-3 font-medium">Équipe</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ p, c, b, r, name, teams }) => {
                  const pct = r?.completion.overall;
                  return (
                    <tr key={p.id} className="border-b border-line transition-colors last:border-0 hover:bg-surface-2">
                      <td className="px-4 py-2">
                        <a
                          href={href({ name: 'char', profileId: p.id })}
                          data-spot={p.id}
                          data-tv-autofocus={p.id === firstShown || undefined}
                          className="flex min-h-11 items-center gap-3 font-medium hover:underline hover:underline-offset-2"
                        >
                          <CharIcon profileId={p.id} size={36} />
                          <span>{name}</span>
                          {c && <RarityMark rarity={c.rarity} />}
                        </a>
                      </td>
                      <td className="px-4 py-2">
                        <StatusLabel status={r?.status ?? 'NO_DATA'} />
                      </td>
                      <td className="px-4 py-2">
                        {pct === null || pct === undefined ? (
                          <span className="text-ink-faint">pas de données</span>
                        ) : (
                          <span className="flex items-center gap-3">
                            <Rail className="w-24" progress={pct} tone={STATUS_META[r?.status ?? 'NO_DATA'].tone} label={`Avancement de ${name}`} />
                            <Num className="text-ink-muted">{Math.round(pct * 100)} %</Num>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2">{b && <ConfidenceBadge confidence={b.confidence} />}</td>
                      <td className="px-4 py-2 text-ink-muted">{teams.map((t) => t.name.split(' (')[0]).join(', ') || <span className="text-ink-faint">aucune</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </div>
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

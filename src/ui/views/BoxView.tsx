/**
 * Accueil « Mes personnages » v7, la gare de l'Express. Une seule question : « sur quel perso travailler
 * maintenant ? »
 *  - le quai (toujours de nuit) : le prochain départ, c'est-à-dire le perso dont l'action est la plus
 *    urgente. Son art en fond, son nom en très grand (il s'affiche palette par palette), où il en est,
 *    la prochaine action et deux boutons ;
 *  - à côté, le tableau des départs : les persos sur lesquels travailler, une ligne chacun (nom, Voie du
 *    perso, avancement, état). Choisir une ligne met ce perso à quai ;
 *  - en défilant (suit le thème) : « Reprendre » (persos ouverts récemment), puis la box en billets, par
 *    statut, du plus urgent au moins urgent ;
 *  - pas de champ de recherche ni de filtres à l'écran : la recherche est dans la barre (ou Ctrl K, Y).
 */
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { BOX, getCharacter, labels, profileDisplayName } from '../../data/gameData';
import { countBoxCharacters } from '../../data/box';
import { TEAMS } from '../../data/teams';
import type { CharacterStatus, GapReport } from '../../engine/gapAnalysis';
import { useAccount } from '../../store/AccountStore';
import { useDerived } from '../../store/useDerived';
import { useUiPrefs } from '../../store/uiPrefs';
import { href } from '../router';
import { PosterCard, Portrait, Shelf } from '../components/media';
import { Reveal } from '../components/motion';
import { usePointerDepth } from '../components/depth';
import { FlapText } from '../components/flap';
import { Button, CharArt, ElementIcon, Num, PRIORITY_META, PathIcon, RarityMark, STATUS_META, StatusLabel, buttonClass, cx } from '../components/primitives';

/** Titres des groupes, dans l'ordre d'urgence. */
const ROW_TITLE: Record<CharacterStatus, string> = { ALERT: 'À corriger', IN_PROGRESS: 'À améliorer', VALIDATED: 'Prêts', NO_DATA: 'Pas encore importés' };
const ROW_ORDER: readonly CharacterStatus[] = ['ALERT', 'IN_PROGRESS', 'VALIDATED', 'NO_DATA'];
const teamCount = (id: string) => TEAMS.filter((t) => t.core.includes(id) || t.sustainCandidates.includes(id)).length;

/**
 * Colonnes du tableau des départs : N°, destination (le perso), Voie (sa Voie dans le jeu, comme la voie
 * d'un quai), avancement, état. La colonne Voie n'apparaît que sur les grands écrans (place) ; sur
 * téléphone, l'état passe sous le nom (une colonne de moins, le nom n'est plus coupé).
 */
// Colonnes du tableau. Chaque ligne est sa propre grille (un bouton) : aucune colonne n'est « auto », sinon
// elles changeaient de largeur d'une ligne à l'autre (« 78% » contre « -- ») et la colonne Voie se décalait.
//  - Avanc. : 3,4 fois la taille des cases, de quoi loger « 100% » (case mesurée : 0,78 em, jour 0,07 em) ;
//  - État : la place de « Pas encore importé », le libellé le plus long.
// Seuil en rem (90rem = 1440 px) : Tailwind range les variantes min-[…] avec `sm:` (40rem) seulement si les
// unités sont les mêmes ; en px, `sm:` passait après et la 5e colonne partait à la ligne au-delà de 1440 px.
// La taille des cases (clamp(1rem,2vh,1.35rem)) est écrite en toutes lettres ici et sur les cases : Tailwind
// ne lit que des classes complètes dans le source.
const BOARD_COLS =
  'grid-cols-[2.6rem_minmax(0,1fr)_calc(clamp(1rem,2vh,1.35rem)*3.4)] sm:grid-cols-[2.6rem_minmax(0,1fr)_calc(clamp(1rem,2vh,1.35rem)*3.4)_9.5rem] min-[90rem]:grid-cols-[2.6rem_minmax(0,1fr)_minmax(8rem,11rem)_calc(clamp(1rem,2vh,1.35rem)*3.4)_10.5rem]';

interface Entry {
  id: string;
  name: string;
  status: CharacterStatus;
  report: GapReport | undefined;
  completion: number | null;
}

const pctOf = (e: Entry) => (e.status !== 'NO_DATA' && e.completion !== null ? Math.round(e.completion * 100) : null);

export function BoxView() {
  const { state, dispatch } = useAccount();
  const { reports } = useDerived();
  const { prefs } = useUiPrefs();
  const filled = Object.keys(state.characters).length;

  const entries = useMemo(
    () =>
      BOX.map((p): Entry => {
        const r = reports.get(p.id);
        const known = Boolean(state.characters[p.id]);
        const status: CharacterStatus = known ? (r?.status ?? 'NO_DATA') : 'NO_DATA';
        return { id: p.id, name: profileDisplayName(p), status, report: known ? r : undefined, completion: known ? (r?.completion.overall ?? null) : null };
      }),
    [reports, state.characters],
  );
  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);

  // Groupes par statut ; dans chaque groupe, l'action la plus urgente d'abord, puis le moins avancé.
  const shelves = useMemo(
    () =>
      ROW_ORDER.map((status) => ({
        status,
        items: entries
          .filter((e) => e.status === status)
          .sort(
            (a, b) =>
              (a.report?.todo[0]?.priority ?? 9) - (b.report?.todo[0]?.priority ?? 9) ||
              (a.completion ?? 2) - (b.completion ?? 2) ||
              teamCount(b.id) - teamCount(a.id) ||
              a.name.localeCompare(b.name, 'fr'),
          ),
      })).filter((s) => s.items.length > 0),
    [entries],
  );
  const recent = prefs.recentProfiles.map((id) => byId.get(id)).filter((e): e is Entry => Boolean(e));
  // Prochain départ par défaut : le perso renseigné dont l'action la plus urgente l'est le plus.
  const featured = shelves.find((s) => s.status !== 'NO_DATA' && s.status !== 'VALIDATED')?.items[0];

  // Perso à quai : choisi sur le tableau des départs ; par défaut, celui dont l'action est la plus urgente.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const spot = (pickedId ? byId.get(pickedId) : undefined) ?? featured ?? recent[0] ?? shelves[0]?.items[0];
  // Lignes du tableau : le prochain départ, les persos récents, puis les deux premiers de chaque groupe (8 au plus, sans doublon).
  const picks = useMemo(() => {
    const ids = [featured?.id, ...recent.map((e) => e.id), ...shelves.flatMap((sh) => sh.items.slice(0, 2).map((e) => e.id))];
    return [...new Set(ids.filter((id): id is string => Boolean(id)))]
      .slice(0, 8)
      .map((id) => byId.get(id))
      .filter((e): e is Entry => Boolean(e));
  }, [featured, recent, shelves, byId]);
  const pad = 'px-5 sm:px-8 tv:px-[4vw]';
  // Quai par plans : l'art suit le pointeur (ou l'élément focalisé au clavier et à la manette).
  const heroRef = useRef<HTMLElement>(null);
  usePointerDepth(heroRef);

  return (
    <div className="relative isolate">
      <h1 className="sr-only">Mes personnages</h1>

      {/* Le quai, de nuit dans les deux thèmes : le prochain départ et le tableau des départs. */}
      <section
        ref={heroRef}
        aria-labelledby="hero-name"
        className={cx(
          'stage depth-host relative isolate overflow-hidden bg-bg pb-8 text-ink tv:flex tv:min-h-[calc(100svh-var(--bar-h))] tv:flex-col tv:justify-end tv:pt-[4vh] tv:pb-[5vh]',
          spot && filled > 0 ? 'pt-[44svh]' : 'pt-16',
          pad,
        )}
      >
        {/* Fond : l'art en pied, cadré sur le haut du corps. Décoratif ; les voiles portent le contraste (mesuré). */}
        {spot && filled > 0 && (
          <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[64svh] tv:h-full">
            <div className="scroll-recede absolute inset-0">
              <Portrait key={spot.id} profileId={spot.id} fit="cover" priority className="swap-in depth-mid absolute inset-y-0 right-0 w-full tv:w-[72%]" />
            </div>
            <div className="absolute inset-y-0 left-0 hidden w-[62%] bg-gradient-to-r from-bg from-30% via-bg/80 via-60% to-transparent tv:block" />
            <div className="absolute inset-x-0 bottom-0 h-[70%] bg-gradient-to-t from-bg from-15% via-bg/80 via-55% to-transparent tv:h-[45%]" />
          </div>
        )}

        {filled === 0 ? (
          <div className="tv:max-w-[62%]">
            <p className="hero-in sign text-meta text-ink-muted">
              Ta box : <Num>{countBoxCharacters()}</Num> personnages, aucun importé
            </p>
            <h2 id="hero-name" className="hero-in display mt-3 text-[clamp(3rem,min(13vh,11vw),10rem)] uppercase" style={{ '--hero-delay': '120ms' } as CSSProperties}>
              <FlapText text="Pour commencer" />
            </h2>
            <p className="hero-in mt-5 max-w-[38rem] text-lead" style={{ '--hero-delay': '220ms' } as CSSProperties}>
              L’app a besoin de tes reliques pour te conseiller. Le plus rapide : importer ta vitrine de profil (les 8 persos que tu y exposes), ou essayer avec deux persos d’exemple.
            </p>
            <div className="hero-in mt-6 flex flex-wrap gap-3" style={{ '--hero-delay': '320ms' } as CSSProperties}>
              <a href={href({ name: 'data' })} data-tv-autofocus className={buttonClass('primary')}>
                Importer ma vitrine
              </a>
              <Button onClick={() => dispatch({ type: 'loadDemo' })}>Essayer avec la démo</Button>
            </div>
          </div>
        ) : spot ? (
          <div className="grid gap-8 tv:grid-cols-[minmax(0,46fr)_minmax(0,54fr)] tv:items-end tv:gap-[3vw]">
            <div key={spot.id} className="swap-in min-w-0">
              <Hero entry={spot} pinned={pickedId === null} />
            </div>
            {picks.length > 1 && <DepartureBoard picks={picks} spotId={spot.id} onPick={setPickedId} />}
          </div>
        ) : null}
      </section>

      {/* La box en billets, par statut : chaque groupe monte à l'écran quand on l'atteint. Suit le thème. */}
      <div className={cx('space-y-[clamp(3rem,9vh,6rem)] pt-[clamp(2.5rem,7vh,4.5rem)] pb-16 tv:pb-[12vh]', pad)}>
        {filled > 0 && !featured && (
          <p role="status" className="text-lead">
            <span className="font-semibold">Tout est en ordre.</span> <span className="text-ink-muted">Tes persos renseignés remplissent tous leurs critères connus.</span>
          </p>
        )}
        {recent.length > 0 && (
          <Reveal>
            <Shelf
              id="row-recent"
              title="Reprendre"
              items={recent}
              itemKey={(e) => e.id}
              renderItem={(e) => <PosterCard profileId={e.id} name={e.name} status={e.status} completion={e.completion} />}
            />
          </Reveal>
        )}
        {shelves.map((sh) => (
          <Reveal key={sh.status} as="section" id={`row-${sh.status}`} labelledBy={`row-${sh.status}-title`}>
            <div className="mb-[clamp(1.25rem,3.5vh,2.25rem)] flex flex-wrap items-end justify-between gap-x-6 gap-y-1 border-b-2 border-line-strong pb-3">
              <h2 id={`row-${sh.status}-title`} className="display flex items-center gap-4 text-[clamp(2.25rem,min(7vh,7vw),4.5rem)] uppercase">
                {/* Signal de l'état du groupe : la même couleur que l'état sur chaque billet. */}
                <span aria-hidden className={cx('size-[0.32em] shrink-0 rounded-[2px]', STATUS_META[sh.status].fill)} />
                {ROW_TITLE[sh.status]}
              </h2>
              <p className="text-meta text-ink-muted">
                <Num>{sh.items.length}</Num> perso{sh.items.length > 1 ? 's' : ''}
              </p>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-[clamp(0.75rem,1.4vw,1.5rem)] gap-y-7 tv:grid-cols-[repeat(auto-fill,minmax(clamp(9.5rem,11.5vw,13rem),1fr))]">
              {sh.items.map((e) => (
                <li key={e.id} className="scroll-in">
                  <PosterCard profileId={e.id} name={e.name} status={e.status} completion={e.completion} />
                </li>
              ))}
            </ul>
          </Reveal>
        ))}
      </div>
    </div>
  );
}

/** Texte du quai : identité, nom en très grand, où il en est, ce qu'il faut faire ensuite. */
function Hero({ entry, pinned }: { entry: Entry; pinned: boolean }) {
  const c = getCharacter(entry.id);
  const todo = entry.report?.todo[0];
  const pct = pctOf(entry);
  const actions = entry.report?.todo.length ?? 0;
  const next = pinned && (entry.status === 'ALERT' || entry.status === 'IN_PROGRESS');
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-meta text-ink-muted">
        <span className="sign text-ink">{next ? 'Prochain départ' : 'À quai'}</span>
        {c && <RarityMark rarity={c.rarity} large />}
        {c && (
          <span className="inline-flex items-center gap-2">
            <ElementIcon element={c.element} size={22} />
            {labels.elements[c.element]?.name ?? c.element}
          </span>
        )}
        {c && (
          <span className="inline-flex items-center gap-2">
            <PathIcon path={c.path} size={22} />
            {labels.paths[c.path] ?? c.path}
          </span>
        )}
      </p>
      <h2 id="hero-name" aria-label={entry.name} className="display mt-3 text-[clamp(3rem,min(13vh,11vw),10rem)] uppercase [text-wrap:balance]">
        <FlapText text={entry.name} replayKey={entry.id} />
      </h2>
      <p className="mt-5 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-meta">
        <StatusLabel status={entry.status} large />
        {pct !== null && (
          <span className="text-ink-muted">
            Avancement <Num className="font-bold text-ink">{pct} %</Num>
          </span>
        )}
        {entry.status !== 'NO_DATA' && actions > 0 && (
          <span className="text-ink-muted">
            <Num className="font-bold text-ink">{actions}</Num> action{actions > 1 ? 's' : ''}
          </span>
        )}
      </p>
      <p className="mt-3 max-w-[40rem] text-lead tv:line-clamp-2">
        {entry.status === 'NO_DATA' ? (
          <span className="text-ink-muted">Pas encore de données : ouvre sa fiche pour saisir ses reliques, ou importe ta vitrine.</span>
        ) : todo ? (
          <>
            <span className={cx('mr-2 font-bold', PRIORITY_META[todo.priority].cls)}>{PRIORITY_META[todo.priority].label}</span>
            {todo.message}
          </>
        ) : (
          <span className="text-ink-muted">Rien à faire : tous ses critères connus sont remplis.</span>
        )}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href={href({ name: 'char', profileId: entry.id })} data-tv-autofocus className={buttonClass('primary')}>
          Ouvrir la fiche <span className="sr-only">de {entry.name}</span>
        </a>
        <a href={href({ name: 'drop', profileId: entry.id })} className={buttonClass('secondary')}>
          Tester une relique <span className="sr-only">pour {entry.name}</span>
        </a>
      </div>
    </>
  );
}

/**
 * Tableau des départs : une ligne par perso à travailler, qui s'affiche palette par palette en arrivant
 * à l'écran (une fois). Choisir une ligne met ce perso à quai ; la ligne à quai porte la rame (case du
 * numéro en rouge Express, comme la station courante de la barre) et `aria-pressed`.
 */
function DepartureBoard({ picks, spotId, onPick }: { picks: readonly Entry[]; spotId: string; onPick: (id: string) => void }) {
  return (
    <section aria-labelledby="picks-title" className="hero-in min-w-0 overflow-hidden rounded-lg bg-board ring-1 ring-line-strong" style={{ '--hero-delay': '260ms' } as CSSProperties}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line-strong px-4 py-3 tv:px-5">
        <h2 id="picks-title" className="display text-[clamp(1.5rem,3.2vh,2.25rem)] uppercase">
          Tableau des départs
        </h2>
        <p className="text-[13px] text-ink-muted tv:text-[clamp(0.8125rem,1.45vh,1rem)]">Choisis le perso à mettre à quai</p>
      </div>
      {/* En-têtes de colonnes : décoratifs (chaque ligne dit tout dans son nom accessible). */}
      <div aria-hidden className={cx('sign grid items-center gap-3 px-4 pt-2.5 pb-1.5 text-[12px] text-ink-faint tv:px-5 tv:text-[clamp(0.75rem,1.3vh,0.9375rem)]', BOARD_COLS)}>
        <span>N°</span>
        <span>Destination</span>
        <span className="hidden min-[90rem]:block">Voie</span>
        <span className="text-right">Avanc.</span>
        <span className="hidden sm:block">État</span>
      </div>
      <ul className="pb-1.5">
        {picks.map((e, i) => {
          const on = e.id === spotId;
          const pct = pctOf(e);
          const c = getCharacter(e.id);
          const delay = 120 + i * 110;
          return (
            <li key={e.id} className="border-t border-line first:border-t-0">
              <button
                type="button"
                aria-pressed={on}
                aria-label={[e.name, STATUS_META[e.status].label, pct !== null ? `avancement ${pct} %` : null].filter(Boolean).join(', ')}
                onClick={() => onPick(e.id)}
                className={cx('grid w-full items-center gap-3 px-4 py-1.5 text-left transition-colors tv:px-5 tv:py-[clamp(0.3rem,0.75vh,0.6rem)]', BOARD_COLS, on ? 'bg-surface-2' : 'hover:bg-surface active:bg-surface-2')}
              >
                {/* Case du numéro : rouge Express sur la ligne à quai (le perso affiché à gauche). */}
                <span aria-hidden style={on ? ({ '--tile': 'var(--accent)', '--tile-ink': 'var(--on-accent)' } as CSSProperties) : undefined}>
                  <FlapText text={String(i + 1).padStart(2, '0')} tiles delay={delay} spins={4} className="text-[clamp(1rem,2vh,1.35rem)]" />
                </span>
                <span className="flex min-w-0 items-center gap-3">
                  <CharArt profileId={e.id} width={376} height={512} className="size-[clamp(2rem,4.2vh,2.75rem)] shrink-0 rounded-sm" />
                  <span aria-hidden className="min-w-0">
                    <span className="display block truncate text-[clamp(1.15rem,2.5vh,1.75rem)] uppercase">
                      <FlapText text={e.name} delay={delay + 60} spins={5} />
                    </span>
                    {/* Téléphone : l'état sous le nom (la colonne État est masquée). */}
                    <span className={cx('flex items-center gap-1.5 text-[12px] font-bold sm:hidden', STATUS_META[e.status].cls)}>
                      <span className={cx('size-2 shrink-0 rounded-[1px]', STATUS_META[e.status].fill)} />
                      <span className="truncate">{STATUS_META[e.status].label}</span>
                    </span>
                  </span>
                </span>
                <span aria-hidden className="hidden min-w-0 items-center gap-2 text-[14px] text-ink-muted min-[90rem]:flex tv:text-[clamp(0.875rem,1.5vh,1.0625rem)]">
                  {c && <PathIcon path={c.path} size={18} />}
                  <span className="truncate">{c ? (labels.paths[c.path] ?? c.path) : ''}</span>
                </span>
                <span aria-hidden className="justify-self-end">
                  {/* Sans remplissage : une case vide, avec sa charnière, se lirait comme un signe moins. */}
                  <FlapText text={pct !== null ? `${pct}%` : '--'} tiles delay={delay + 120} spins={5} className="text-[clamp(1rem,2vh,1.35rem)]" />
                </span>
                <span aria-hidden className={cx('hidden min-w-0 items-center gap-1.5 text-[13px] font-bold sm:flex tv:text-[clamp(0.8125rem,1.45vh,1rem)]', STATUS_META[e.status].cls)}>
                  <span className={cx('size-2.5 shrink-0 rounded-[1px]', STATUS_META[e.status].fill)} />
                  <span className="truncate">{STATUS_META[e.status].label}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

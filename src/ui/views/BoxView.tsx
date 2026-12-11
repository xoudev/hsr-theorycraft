/**
 * Accueil « Mes personnages » v5, façon site de lancement de jeu. Une seule question : « sur quel perso
 * travailler maintenant ? »
 *  - un bandeau plein écran : l'art du perso mis en avant en fond, son nom en très grand, où il en est et
 *    la prochaine action, deux boutons (ouvrir sa fiche, tester une relique pour lui). En dessous, une bande
 *    de vignettes pour mettre un autre perso en avant (sélection de perso) ;
 *  - en défilant : « Reprendre » (persos ouverts récemment), puis la box en grilles d'affiches par statut,
 *    du plus urgent au moins urgent. Chaque groupe apparaît en montant quand on l'atteint ;
 *  - pas de champ de recherche ni de filtres à l'écran : la recherche est dans le rail (ou Ctrl K, Y).
 * Écran toujours sombre (comme une scène vidéo), quel que soit le thème.
 */
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { BOX, elementColor, getCharacter, labels, profileDisplayName } from '../../data/gameData';
import { countBoxCharacters } from '../../data/box';
import { TEAMS } from '../../data/teams';
import type { CharacterStatus, GapReport } from '../../engine/gapAnalysis';
import { useAccount } from '../../store/AccountStore';
import { useDerived } from '../../store/useDerived';
import { useUiPrefs } from '../../store/uiPrefs';
import { href } from '../router';
import { PosterCard, Portrait, Shelf } from '../components/media';
import { Reveal } from '../components/motion';
import { NameReveal, usePointerDepth } from '../components/depth';
import { Button, CharArt, ElementIcon, Num, PRIORITY_META, PathIcon, RarityMark, StatusLabel, buttonClass, cx } from '../components/primitives';

/** Titres des rangées, dans l'ordre d'urgence. */
const ROW_TITLE: Record<CharacterStatus, string> = { ALERT: 'À corriger', IN_PROGRESS: 'À améliorer', VALIDATED: 'Prêts', NO_DATA: 'Pas encore importés' };
const ROW_ORDER: readonly CharacterStatus[] = ['ALERT', 'IN_PROGRESS', 'VALIDATED', 'NO_DATA'];
const teamCount = (id: string) => TEAMS.filter((t) => t.core.includes(id) || t.sustainCandidates.includes(id)).length;

interface Entry {
  id: string;
  name: string;
  status: CharacterStatus;
  report: GapReport | undefined;
  completion: number | null;
}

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

  // Rangées par statut ; dans chaque rangée, l'action la plus urgente d'abord, puis le moins avancé.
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
  // Mis en avant par défaut : le perso renseigné dont l'action la plus urgente l'est le plus.
  const featured = shelves.find((s) => s.status !== 'NO_DATA' && s.status !== 'VALIDATED')?.items[0];

  // Perso mis en avant : choisi dans la bande de vignettes du bandeau (comme la sélection de perso d'un
  // site de lancement) ; par défaut, celui dont l'action est la plus urgente.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const spot = (pickedId ? byId.get(pickedId) : undefined) ?? featured ?? recent[0] ?? shelves[0]?.items[0];
  // Vignettes : le perso par défaut, les persos récents, puis les deux premiers de chaque rangée (8 au plus, sans doublon).
  const picks = useMemo(() => {
    const ids = [featured?.id, ...recent.map((e) => e.id), ...shelves.flatMap((sh) => sh.items.slice(0, 2).map((e) => e.id))];
    return [...new Set(ids.filter((id): id is string => Boolean(id)))]
      .slice(0, 8)
      .map((id) => byId.get(id))
      .filter((e): e is Entry => Boolean(e));
  }, [featured, recent, shelves, byId]);
  const pad = 'px-5 sm:px-8 tv:px-[4vw]';
  // Bandeau par plans : l'art suit le pointeur (ou l'élément focalisé au clavier et à la manette).
  const heroRef = useRef<HTMLElement>(null);
  usePointerDepth(heroRef, { followFocus: true });
  const spotChar = spot ? getCharacter(spot.id) : undefined;

  return (
    <div className="stage relative isolate bg-bg text-ink">
      <h1 className="sr-only">Mes personnages</h1>

      {/* Bandeau plein écran, façon site de lancement : l'art du perso mis en avant en fond, son nom en très grand. */}
      <section
        ref={heroRef}
        aria-labelledby="hero-name"
        style={spotChar ? ({ '--element': elementColor(spotChar.element) } as CSSProperties) : undefined}
        className={cx('depth-host relative isolate flex min-h-[86svh] flex-col justify-end overflow-hidden pt-16 pb-8 tv:min-h-[calc(100svh-3.5rem)] tv:pb-[6vh]', pad)}
      >
        {/* Fond : l'art en pied, cadré sur le haut du corps. Décoratif ; les voiles portent le contraste (mesuré). */}
        {spot && (
          <div aria-hidden className="absolute inset-0 -z-10">
            <div className="scroll-recede absolute inset-0">
              <Portrait key={spot.id} profileId={spot.id} fit="cover" priority className="swap-in depth-mid absolute inset-y-0 right-0 w-full tv:w-[74%]" />
            </div>
            {/* Lumière de l'élément du perso mis en avant, sous le pointeur : par-dessus l'art, sous les voiles
                qui portent le texte (le contraste du texte n'en dépend pas). Décoratif. */}
            <div className="element-light" style={{ zIndex: 0 }} />
            <div className="absolute inset-y-0 left-0 hidden w-[72%] bg-gradient-to-r from-bg from-25% via-bg/80 via-55% to-transparent tv:block" />
            <div className="absolute inset-x-0 bottom-0 h-[92%] bg-gradient-to-t from-bg from-40% via-bg/85 via-70% to-transparent tv:h-[60%] tv:from-20% tv:via-55%" />
          </div>
        )}

        {filled === 0 ? (
          <div className="tv:max-w-[60%]">
            <p className="hero-in text-meta text-ink-muted">
              Ta box : <Num>{countBoxCharacters()}</Num> personnages, aucun importé
            </p>
            <h2 id="hero-name" className="hero-in display mt-2 text-[clamp(3rem,min(13vh,11vw),10rem)] leading-[0.92]" style={{ '--hero-delay': '120ms' } as CSSProperties}>
              Pour commencer
            </h2>
            <p className="hero-in mt-4 max-w-[38rem] text-lead" style={{ '--hero-delay': '220ms' } as CSSProperties}>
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
          <>
            <div key={spot.id} className="swap-in tv:max-w-[62%]">
              <Hero entry={spot} pinned={pickedId === null} />
            </div>
            {picks.length > 1 && (
              <div className="mt-8 tv:mt-[4vh]">
                <h2 id="picks-title" className="mb-2 text-meta text-ink-muted">
                  Mettre un autre perso en avant
                </h2>
                <ul aria-labelledby="picks-title" className="tv-scroll -mx-1 flex gap-3 overflow-x-auto px-1 py-2">
                  {picks.map((e, i) => {
                    const on = e.id === spot.id;
                    return (
                      <li key={e.id} className="hero-in shrink-0" style={{ '--hero-delay': `${380 + i * 60}ms` } as CSSProperties}>
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={e.name}
                          onClick={() => setPickedId(e.id)}
                          className={cx(
                            'tv-card block rounded-md transition-[opacity,box-shadow] hover:opacity-100 active:opacity-90',
                            on ? 'ring-2 ring-accent ring-offset-2 ring-offset-bg' : 'opacity-70',
                          )}
                        >
                          <CharArt profileId={e.id} width={376} height={512} className="aspect-[3/4] w-[clamp(3.5rem,7vh,5rem)] rounded-md" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        ) : null}
      </section>

      {/* La box, par statut : chaque groupe monte à l'écran quand on l'atteint. */}
      <div className={cx('space-y-[clamp(3rem,9vh,6rem)] pt-[clamp(2rem,6vh,4rem)] pb-16 tv:pb-[12vh]', pad)}>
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
            <div className="mb-[clamp(1rem,3vh,2rem)] flex flex-wrap items-end justify-between gap-x-6 gap-y-1 border-b border-line pb-3">
              <h2 id={`row-${sh.status}-title`} className="display text-[clamp(2.25rem,min(7vh,7vw),4.5rem)]">
                {ROW_TITLE[sh.status]}
              </h2>
              <p className="text-meta text-ink-muted">
                <Num>{sh.items.length}</Num> perso{sh.items.length > 1 ? 's' : ''}
              </p>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-[clamp(0.75rem,1.4vw,1.5rem)] gap-y-6 tv:grid-cols-[repeat(auto-fill,minmax(clamp(8.5rem,11vw,12rem),1fr))]">
              {sh.items.map((e) => (
                <li key={e.id} className="scroll-in">
                  <PosterCard profileId={e.id} name={e.name} status={e.status} completion={e.completion} showName />
                </li>
              ))}
            </ul>
          </Reveal>
        ))}
      </div>
    </div>
  );
}

/** Texte du bandeau : identité, nom en très grand, où il en est, ce qu'il faut faire ensuite. */
function Hero({ entry, pinned }: { entry: Entry; pinned: boolean }) {
  const c = getCharacter(entry.id);
  const todo = entry.report?.todo[0];
  const pct = entry.completion === null ? null : Math.round(entry.completion * 100);
  const actions = entry.report?.todo.length ?? 0;
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-meta text-ink-muted">
        {pinned && entry.status !== 'NO_DATA' && <span className="font-semibold text-ink">À faire ensuite</span>}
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
      <h2 id="hero-name" aria-label={entry.name} className="display mt-2 text-[clamp(3rem,min(13vh,11vw),10rem)] leading-[0.92] [text-wrap:balance]">
        <NameReveal text={entry.name} replayKey={entry.id} />
      </h2>
      <p className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-meta">
        <StatusLabel status={entry.status} large />
        {pct !== null && (
          <span className="text-ink-muted">
            Avancement <Num className="font-semibold text-ink">{pct} %</Num>
          </span>
        )}
        {entry.status !== 'NO_DATA' && actions > 0 && (
          <span className="text-ink-muted">
            <Num className="font-semibold text-ink">{actions}</Num> action{actions > 1 ? 's' : ''}
          </span>
        )}
      </p>
      <p className="mt-3 max-w-[40rem] text-lead tv:line-clamp-2">
        {entry.status === 'NO_DATA' ? (
          <span className="text-ink-muted">Pas encore de données : ouvre sa fiche pour saisir ses reliques, ou importe ta vitrine.</span>
        ) : todo ? (
          <>
            <span className={cx('mr-2 font-semibold', PRIORITY_META[todo.priority].cls)}>{PRIORITY_META[todo.priority].label}</span>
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

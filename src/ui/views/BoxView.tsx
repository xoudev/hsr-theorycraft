/**
 * Accueil « Mes personnages » v4 : liste immersive, sur le modèle des écrans d'accueil de télé (Google TV,
 * « immersive list »). Une seule question : « sur quel perso travailler maintenant ? »
 *  - tout l'écran est le perso mis en avant : son art en pied occupe le fond, un voile sombre à gauche et en
 *    bas porte le texte (statut, nom en très grand, prochaine action) ;
 *  - en bas, les rangées d'affiches (art seul) : « Reprendre » (persos ouverts récemment), puis la box par
 *    statut, du plus urgent au moins urgent. Dès qu'une affiche a le focus (ou est survolée), le fond et le
 *    texte passent à ce perso ; valider ouvre sa fiche ;
 *  - pas de champ de recherche ni de filtres à l'écran : la recherche est dans le rail (ou Ctrl K, Y).
 * Écran toujours sombre (comme une scène vidéo), quel que soit le thème.
 */
import { useEffect, useMemo, useRef, useState, type FocusEvent, type SyntheticEvent } from 'react';
import { BOX, getCharacter, labels, profileDisplayName } from '../../data/gameData';
import { countBoxCharacters } from '../../data/box';
import { TEAMS } from '../../data/teams';
import type { CharacterStatus, GapReport } from '../../engine/gapAnalysis';
import { useAccount } from '../../store/AccountStore';
import { useDerived } from '../../store/useDerived';
import { useUiPrefs } from '../../store/uiPrefs';
import { href } from '../router';
import { useReducedMotion } from '../hooks';
import { PosterCard, Portrait, Shelf } from '../components/media';
import { Button, ElementIcon, Num, PRIORITY_META, PathIcon, RarityMark, StatusLabel, buttonClass, cx } from '../components/primitives';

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

  // Le fond suit le focus (et le survol) : court délai pour ne pas changer d'image à chaque pas d'une rangée parcourue vite.
  const [focusId, setFocusId] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const follow = (e: SyntheticEvent<HTMLElement>) => {
    const id = (e.target as HTMLElement).closest('[data-spot]')?.getAttribute('data-spot');
    if (!id || !byId.has(id) || id === focusId) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFocusId(id), 220);
  };

  // Comme sur une télé : la rangée qui reçoit le focus remonte en haut de la zone des rangées (pas de rangée coupée au-dessus).
  const rowsRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const onRowsFocus = (e: FocusEvent<HTMLDivElement>) => {
    follow(e);
    const box = rowsRef.current;
    const row = e.target.closest('section');
    if (!box || !row || box.scrollHeight <= box.clientHeight + 1) return;
    requestAnimationFrame(() => box.scrollTo({ top: Math.max(0, row.offsetTop - 8), behavior: reduced ? 'auto' : 'smooth' }));
  };

  const spot = (focusId ? byId.get(focusId) : undefined) ?? featured ?? recent[0] ?? shelves[0]?.items[0];
  const firstCard = (recent[0] ?? shelves[0]?.items[0])?.id;
  const heroPad = 'px-5 sm:px-8 tv:px-[4vw]';

  return (
    <div className="stage relative isolate min-h-full bg-bg text-ink tv:h-full tv:overflow-hidden">
      <h1 className="sr-only">Mes personnages</h1>

      {/* Fond : l'art en pied du perso mis en avant, cadré sur le haut du corps. Décoratif ; les voiles portent le contraste (mesuré). */}
      {spot && (
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[min(76vh,640px)] overflow-hidden tv:h-full">
          <Portrait key={spot.id} profileId={spot.id} fit="cover" priority className="absolute inset-y-0 right-0 w-full tv:w-[72%]" />
          <div className="absolute inset-y-0 left-0 hidden w-[78%] bg-gradient-to-r from-bg from-30% via-bg/85 via-55% to-transparent tv:block" />
          <div className="absolute inset-x-0 bottom-0 h-[70%] bg-gradient-to-t from-bg from-15% via-bg/85 via-50% to-transparent tv:h-[64%] tv:from-35%" />
        </div>
      )}

      {/* Bandeau : le perso mis en avant (texte sur la partie voilée). */}
      <section
        aria-labelledby="hero-name"
        className={cx('flex min-h-[min(76vh,640px)] flex-col justify-end pb-6 tv:h-[47%] tv:min-h-0 tv:max-w-[60%] tv:justify-center tv:pt-[3vh] tv:pb-0', heroPad)}
      >
        {filled === 0 ? (
          <>
            <p className="text-meta text-ink-muted">
              Ta box : <Num>{countBoxCharacters()}</Num> personnages, aucun importé
            </p>
            <h2 id="hero-name" className="display mt-2 text-hero">
              Pour commencer
            </h2>
            <p className="mt-4 max-w-[38rem] text-lead">
              L’app a besoin de tes reliques pour te conseiller. Le plus rapide : importer ta vitrine de profil (les 8 persos que tu y exposes), ou essayer avec deux persos d’exemple.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href={href({ name: 'data' })} data-tv-autofocus className={buttonClass('primary')}>
                Importer ma vitrine
              </a>
              <Button onClick={() => dispatch({ type: 'loadDemo' })}>Essayer avec la démo</Button>
            </div>
          </>
        ) : spot ? (
          <Hero entry={spot} pinned={focusId === null} />
        ) : null}
      </section>

      {/* Rangées : la box. En mode TV, elles défilent seules (au focus) dans le bas de l'écran. */}
      <div ref={rowsRef} onFocus={onRowsFocus} onMouseOver={follow} className={cx('space-y-5 tv-scroll pb-8 tv:absolute tv:inset-x-0 tv:top-[47%] tv:bottom-0 tv:space-y-[2vh] tv:overflow-y-auto tv:pt-[1vh] tv:pb-[5vh]', heroPad)}>
        {filled > 0 && !featured && (
          <p role="status" className="text-lead">
            <span className="font-semibold">Tout est en ordre.</span> <span className="text-ink-muted">Tes persos renseignés remplissent tous leurs critères connus.</span>
          </p>
        )}
        {recent.length > 0 && (
          <Shelf
            id="row-recent"
            title="Reprendre"
            items={recent}
            itemKey={(e) => e.id}
            renderItem={(e) => <PosterCard profileId={e.id} name={e.name} status={e.status} completion={e.completion} autoFocus={e.id === firstCard && filled > 0} />}
          />
        )}
        {shelves.map((s) => (
          <Shelf
            key={s.status}
            id={`row-${s.status}`}
            title={ROW_TITLE[s.status]}
            count={s.items.length}
            items={s.items}
            itemKey={(e) => e.id}
            renderItem={(e, i) => (
              <PosterCard profileId={e.id} name={e.name} status={e.status} completion={e.completion} autoFocus={recent.length === 0 && i === 0 && s === shelves[0] && filled > 0} />
            )}
          />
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
      <h2 id="hero-name" className="display mt-2 text-hero [text-wrap:balance]">
        {entry.name}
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
    </>
  );
}

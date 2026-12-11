/**
 * Palette de commandes (Ctrl/Cmd+K ou « / ») : aller à n'importe quel perso ou vue en 2 touches.
 * Motif ARIA combobox + listbox (aria-activedescendant) : le focus reste dans le champ,
 * ↑/↓ déplacent la sélection, Entrée valide, Échap ferme et rend le focus à l'élément d'origine.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BOX, getCharacter, labels, profileDisplayName } from '../../data/gameData';
import { useUiPrefs } from '../../store/uiPrefs';
import { useDerived } from '../../store/useDerived';
import { href, type Route } from '../router';
import { matches, normalize } from '../search';
import { NAV } from '../nav';
import { CharIcon, DOT, ElementIcon, Kbd, PathIcon, SEP, StatusLabel } from './primitives';

/** Mots que les joueurs tapent réellement pour chaque page (anciens noms compris). */
const VIEW_KEYWORDS: Partial<Record<Route['name'], string>> = {
  box: 'box accueil liste',
  drop: 'drop garbage garder recycler testeur',
  plan: 'farm planificateur endgame combinaisons',
  data: 'import export sauvegarde vitrine uid theme sombre clair provenance',
};

interface Item {
  id: string;
  label: string;
  hint: string;
  route: Route;
  profileId?: string;
  haystack: string;
}

// Les pages viennent de la même liste que l'en-tête : un seul nom par destination dans toute l'app.
const VIEWS: Item[] = NAV.map((n) => ({
  id: `v-${n.route.name}`,
  label: n.label,
  hint: n.hint,
  route: n.route,
  haystack: normalize(`${n.label} ${n.hint} ${VIEW_KEYWORDS[n.route.name] ?? ''}`),
}));

/** Monté uniquement quand la palette est ouverte : chaque ouverture repart d'un état vierge. */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const { prefs } = useUiPrefs();
  const { reports } = useDerived();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const listId = useId();

  const characterItems = useMemo<Item[]>(
    () =>
      BOX.map((p) => {
        const c = getCharacter(p.id);
        const name = profileDisplayName(p);
        const path = c ? (labels.paths[c.path] ?? '') : '';
        const el = c ? (labels.elements[c.element]?.name ?? '') : '';
        return { id: `c-${p.id}`, label: name, hint: [path, el].filter(Boolean).join(SEP), route: { name: 'char' as const, profileId: p.id }, profileId: p.id, haystack: normalize(`${name} ${path} ${el} ${c?.nameEn ?? ''}`) };
      }).sort((a, b) => a.label.localeCompare(b.label, 'fr')),
    [],
  );

  const results = useMemo(() => {
    if (!query.trim()) {
      const recent = prefs.recentProfiles.flatMap((id) => characterItems.filter((i) => i.profileId === id));
      return [...recent, ...VIEWS, ...characterItems.filter((i) => !recent.includes(i))].slice(0, 60);
    }
    return [...VIEWS, ...characterItems].filter((i) => matches(i.haystack, query)).slice(0, 60);
  }, [query, prefs.recentProfiles, characterItems]);

  useLayoutEffect(() => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Focus avant la première image : une frappe ou un Échap juste après l'ouverture va bien au champ
    // (avec une image de retard, ils partaient encore au bouton qui a ouvert la recherche).
    inputRef.current?.focus();
  }, []);

  // Échap ferme la recherche où que soit le focus. Écouté en capture sur la fenêtre : il passe avant le
  // « retour » de la navigation TV (clavier, ou touche B de la manette, qui envoie un Échap).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
      returnFocus.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, listId]);

  const close = () => {
    onClose();
    returnFocus.current?.focus();
  };
  const go = (item: Item | undefined) => {
    if (!item) return;
    window.location.hash = href(item.route);
    onClose();
  };
  const recentCount = query.trim() ? 0 : prefs.recentProfiles.length;

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center px-3 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Recherche rapide">
      {/* Voile simple, sans flou : la palette est le seul dialogue centré, son ombre suffit à la détacher. */}
      <button type="button" aria-label="Fermer la recherche" tabIndex={-1} className="absolute inset-0 bg-black/40" onClick={close} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-lg border border-line-strong bg-surface shadow-[var(--shadow)]">
        <div className="flex items-center gap-2 border-b border-line px-3">
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={results.length > 0 ? `${listId}-${active}` : undefined}
            aria-label="Rechercher un personnage ou une page"
            placeholder="Un perso, une voie, un élément ou une page"
            className="min-h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-faint"
            value={query}
            maxLength={60}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(results.length - 1, a + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                go(results[active]);
              } else if (e.key === 'Tab') {
                // Piège de focus minimal : le champ est le seul élément focalisable du dialogue.
                e.preventDefault();
              }
            }}
          />
          <Kbd>Échap</Kbd>
        </div>
        <ul id={listId} role="listbox" aria-label="Résultats" className="max-h-[50vh] overflow-y-auto py-1">
          {results.length === 0 && <li className="px-4 py-6 text-center text-ink-muted">Aucun résultat pour « {query} ». Essaie un nom, une voie (Érudition) ou un élément (Glace).</li>}
          {results.map((item, i) => {
            const c = item.profileId ? getCharacter(item.profileId) : undefined;
            const report = item.profileId ? reports.get(item.profileId) : undefined;
            return (
              <li
                key={item.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className="cmd-option flex min-h-11 items-center gap-3 px-3 py-1.5"
                onPointerMove={() => setActive(i)}
                onClick={() => go(item)}
              >
                {item.profileId ? <CharIcon profileId={item.profileId} size={30} /> : <span aria-hidden className="flex h-[30px] w-[30px] items-center justify-center rounded-md bg-surface-2 text-[12px] text-ink-faint">page</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.label}</span>
                  <span className="flex items-center gap-1.5 text-[12px] text-ink-faint">
                    {c && <PathIcon path={c.path} size={13} />}
                    {c && <ElementIcon element={c.element} size={13} />}
                    {item.hint}
                    {i < recentCount && <span>{DOT} consulté récemment</span>}
                  </span>
                </span>
                {report && <StatusLabel status={report.status} className="shrink-0 text-[12px]" />}
              </li>
            );
          })}
        </ul>
        <p className="hidden flex-wrap gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-[12px] text-ink-faint sm:flex">
          <span>
            <Kbd>↑</Kbd> <Kbd>↓</Kbd> naviguer
          </span>
          <span>
            <Kbd>Entrée</Kbd> ouvrir
          </span>
          <span>
            <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> ou <Kbd>/</Kbd> rouvrir
          </span>
        </p>
      </div>
    </div>
  );
}

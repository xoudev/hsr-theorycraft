/**
 * Palette de commandes (Ctrl/Cmd+K ou « / ») : aller à n'importe quel perso ou vue en 2 touches.
 * Motif ARIA combobox + listbox (aria-activedescendant) : le focus reste dans le champ,
 * ↑/↓ déplacent la sélection, Entrée valide, Échap ferme et rend le focus à l'élément d'origine.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BOX, getCharacter, labels, profileDisplayName } from '../../data/gameData';
import { useUiPrefs } from '../../store/uiPrefs';
import { useDerived } from '../../store/useDerived';
import { href, type Route } from '../router';
import { matches, normalize } from '../search';
import { CharIcon, ElementIcon, Kbd, PathIcon, STATUS_META, cx } from './primitives';

interface Item {
  id: string;
  label: string;
  hint: string;
  route: Route;
  profileId?: string;
  haystack: string;
}

const VIEWS: Item[] = [
  { id: 'v-box', label: 'Ma Box', hint: 'Vue', route: { name: 'box' }, haystack: 'ma box personnages accueil' },
  { id: 'v-drop', label: 'Testeur de drop', hint: 'Vue', route: { name: 'drop' }, haystack: 'testeur de drop relique garbage garder' },
  { id: 'v-plan', label: 'Équipes & Farm', hint: 'Vue', route: { name: 'plan' }, haystack: 'equipes farm planificateur endgame' },
  { id: 'v-data', label: 'Import, export & réglages', hint: 'Vue', route: { name: 'data' }, haystack: 'import export reglages vitrine uid sauvegarde' },
];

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
        return { id: `c-${p.id}`, label: name, hint: [path, el].filter(Boolean).join(' · '), route: { name: 'char' as const, profileId: p.id }, profileId: p.id, haystack: normalize(`${name} ${path} ${el} ${c?.nameEn ?? ''}`) };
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

  useEffect(() => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Focus après le rendu du dialogue.
    const h = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(h);
  }, []);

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
      {/* Seul élément « verre » de l'app (dose R-10) : sépare la palette du contenu qu'elle survole. */}
      <button type="button" aria-label="Fermer la recherche" tabIndex={-1} className="absolute inset-0 bg-bg/70 backdrop-blur-sm" onClick={close} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-lg border border-line-strong bg-surface shadow-[0_24px_60px_-20px_rgb(0_0_0/0.9)]">
        <div className="flex items-center gap-2 border-b border-line px-3">
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={results.length > 0 ? `${listId}-${active}` : undefined}
            aria-label="Rechercher un personnage ou une vue"
            placeholder="Personnage, voie, élément ou vue…"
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
              } else if (e.key === 'Escape') {
                e.preventDefault();
                close();
              } else if (e.key === 'Tab') {
                // Piège de focus minimal : le champ est le seul élément focalisable du dialogue.
                e.preventDefault();
              }
            }}
          />
          <Kbd>Échap</Kbd>
        </div>
        <ul id={listId} role="listbox" aria-label="Résultats" className="max-h-[50vh] overflow-y-auto py-1">
          {results.length === 0 && <li className="px-4 py-6 text-center text-ink-muted">Aucun résultat pour « {query} ». Essaie un nom, une voie (« Érudition ») ou un élément.</li>}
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
                {item.profileId ? <CharIcon profileId={item.profileId} size={30} /> : <span aria-hidden className="w-[30px] text-center text-ink-faint">#</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.label}</span>
                  <span className="flex items-center gap-1.5 text-[12px] text-ink-faint">
                    {c && <PathIcon path={c.path} size={13} />}
                    {c && <ElementIcon element={c.element} size={13} />}
                    {item.hint}
                    {i < recentCount && <span className="text-ink-muted">· récent</span>}
                  </span>
                </span>
                {report && <span className={cx('text-[12px]', STATUS_META[report.status].cls)}>{STATUS_META[report.status].label}</span>}
              </li>
            );
          })}
        </ul>
        <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-[12px] text-ink-faint">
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

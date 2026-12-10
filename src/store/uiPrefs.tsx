/**
 * Préférences d'interface (QOL) persistées séparément du compte : filtres et tri de la box,
 * vue cartes/liste, persos récents, derniers sets saisis, thème.
 * Même politique que le compte : validation Zod à la lecture, valeur par défaut si invalide,
 * jamais de crash si le stockage est indisponible.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { BOX_PROFILE_IDS } from '../data/box';

export const UI_PREFS_KEY = 'hsr-tc:ui:v1';

const ProfileId = z.string().refine((id) => BOX_PROFILE_IDS.has(id));
const ShortText = z.string().max(40);

export const BOX_SORTS = ['priority', 'name', 'completion-asc', 'completion-desc', 'rarity'] as const;
export type BoxSort = (typeof BOX_SORTS)[number];

/** Affichage de la box : rangées d'affiches par statut, grille d'affiches, ou tableau. */
export const BOX_VIEWS = ['rows', 'grid', 'list'] as const;
export type BoxView = (typeof BOX_VIEWS)[number];

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Affichage de la fiche perso : « stage » = vitrine (perso au centre, reliques autour), « classic » = en-tête + onglets. */
export const CHAR_LAYOUTS = ['stage', 'classic'] as const;
export type CharLayout = (typeof CHAR_LAYOUTS)[number];

export const BoxFiltersSchema = z.object({
  q: ShortText,
  path: ShortText,
  element: ShortText,
  rarity: ShortText,
  conf: ShortText,
  team: ShortText,
  status: ShortText,
});
export type BoxFilters = z.infer<typeof BoxFiltersSchema>;
export const EMPTY_FILTERS: BoxFilters = { q: '', path: '', element: '', rarity: '', conf: '', team: '', status: '' };

export const UiPrefsSchema = z.object({
  version: z.literal(1),
  boxFilters: BoxFiltersSchema,
  boxSort: z.enum(BOX_SORTS),
  /** « cards » (avant le style IPTV) devient « rows » : les affiches en rangées remplacent la grille par défaut. */
  boxView: z.preprocess((v) => (v === 'cards' ? 'rows' : v), z.enum(BOX_VIEWS)),
  recentProfiles: z.array(ProfileId).max(8),
  recentSets: z.array(z.string().regex(/^\d{1,6}$/)).max(8),
  dropTarget: z.union([ProfileId, z.literal('')]),
  /** Thème : « system » suit prefers-color-scheme. Défaut pour les préférences enregistrées avant la v3. */
  theme: z.enum(THEMES).default('system'),
  /** Ajouté après la v3 : les préférences déjà enregistrées reçoivent la vitrine par défaut. */
  charLayout: z.enum(CHAR_LAYOUTS).default('stage'),
});
export type UiPrefs = z.infer<typeof UiPrefsSchema>;

export const DEFAULT_UI_PREFS: UiPrefs = {
  version: 1,
  boxFilters: EMPTY_FILTERS,
  boxSort: 'priority',
  boxView: 'rows',
  recentProfiles: [],
  recentSets: [],
  dropTarget: '',
  theme: 'system',
  charLayout: 'stage',
};

export function loadUiPrefs(storage: Pick<Storage, 'getItem'> | undefined): UiPrefs {
  try {
    const raw = storage?.getItem(UI_PREFS_KEY);
    if (!raw) return DEFAULT_UI_PREFS;
    const parsed = UiPrefsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_UI_PREFS;
  } catch {
    return DEFAULT_UI_PREFS;
  }
}

/** Ajoute en tête d'une liste « récents » sans doublon, bornée. */
export function pushRecent<T>(list: readonly T[], item: T, max = 8): T[] {
  return [item, ...list.filter((x) => x !== item)].slice(0, max);
}

interface Ctx {
  prefs: UiPrefs;
  update: (patch: Partial<UiPrefs> | ((p: UiPrefs) => Partial<UiPrefs>)) => void;
}
const UiPrefsContext = createContext<Ctx | null>(null);

function safeStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function UiPrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<UiPrefs>(() => loadUiPrefs(safeStorage()));
  useEffect(() => {
    // Thème : attribut sur <html> (lu par index.css). « system » = pas d'attribut, la media query décide.
    if (prefs.theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', prefs.theme);
    try {
      safeStorage()?.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Quota ou mode privé : les préférences restent en mémoire pour la session, sans bloquer l'app.
    }
  }, [prefs]);
  const update = useCallback<Ctx['update']>((patch) => {
    setPrefs((p) => {
      const next = { ...p, ...(typeof patch === 'function' ? patch(p) : patch) };
      return UiPrefsSchema.safeParse(next).success ? next : p;
    });
  }, []);
  const value = useMemo(() => ({ prefs, update }), [prefs, update]);
  return <UiPrefsContext.Provider value={value}>{children}</UiPrefsContext.Provider>;
}

export function useUiPrefs(): Ctx {
  const ctx = useContext(UiPrefsContext);
  if (!ctx) throw new Error('useUiPrefs hors de <UiPrefsProvider>');
  return ctx;
}

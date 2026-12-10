/**
 * État du compte : React context + reducer, persisté dans localStorage.
 *  - Lecture : validation Zod ; un contenu corrompu est sauvegardé à part (jamais perdu) puis l'état repart à vide.
 *  - Écriture : à chaque changement ; une erreur de quota est remontée à l'UI, jamais avalée.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import type { CharacterState, CustomBuildOverride, Relic } from '../domain/types';
import type { RelicSlot } from '../domain/stats';
import { ACCOUNT } from '../data/box';
import { AccountStateSchema, type AccountState, type Settings } from './schemas';
import type { ImportResult } from '../import/ImportAdapter';
import { mergeImport } from '../import/merge';
import { buildDemoCharacters } from './demo';

export const STORAGE_KEY = 'hsr-tc:account:v1';

export function emptyAccount(): AccountState {
  return {
    version: 1,
    uid: ACCOUNT.uid,
    characters: {},
    customBuilds: {},
    settings: { verdictThresholds: { transition: 40, solid: 65, godRoll: 85 }, crossBoxIncludeUnknownSets: true },
  };
}

type Action =
  | { type: 'upsertCharacter'; character: CharacterState }
  | { type: 'removeCharacter'; profileId: string }
  | { type: 'setRelic'; profileId: string; slot: RelicSlot; relic: Relic | undefined }
  | { type: 'patchCharacter'; profileId: string; patch: Partial<Pick<CharacterState, 'stats' | 'traces' | 'activeSetOption' | 'lightCone'>> }
  | { type: 'setCustomBuild'; profileId: string; override: CustomBuildOverride | undefined }
  | { type: 'applyImport'; result: ImportResult }
  | { type: 'replace'; state: AccountState }
  | { type: 'setSettings'; settings: Settings }
  | { type: 'loadDemo' };

function blankCharacter(profileId: string): CharacterState {
  return { profileId, relics: {}, stats: {}, traces: {}, source: 'manual', updatedAt: new Date().toISOString() };
}

function reducer(state: AccountState, action: Action): AccountState {
  const now = new Date().toISOString();
  switch (action.type) {
    case 'upsertCharacter':
      return { ...state, characters: { ...state.characters, [action.character.profileId]: { ...action.character, updatedAt: now } } };
    case 'removeCharacter': {
      const characters = { ...state.characters };
      delete characters[action.profileId];
      return { ...state, characters };
    }
    case 'setRelic': {
      const prev = state.characters[action.profileId] ?? blankCharacter(action.profileId);
      const relics = { ...prev.relics };
      if (action.relic) relics[action.slot] = action.relic;
      else delete relics[action.slot];
      return { ...state, characters: { ...state.characters, [action.profileId]: { ...prev, relics, source: prev.source === 'mihomo' ? 'mihomo' : 'manual', updatedAt: now } } };
    }
    case 'patchCharacter': {
      const prev = state.characters[action.profileId] ?? blankCharacter(action.profileId);
      return { ...state, characters: { ...state.characters, [action.profileId]: { ...prev, ...action.patch, updatedAt: now } } };
    }
    case 'setCustomBuild': {
      const customBuilds = { ...state.customBuilds };
      if (action.override) customBuilds[action.profileId] = action.override;
      else delete customBuilds[action.profileId];
      return { ...state, customBuilds };
    }
    case 'applyImport':
      return mergeImport(state, action.result);
    case 'replace':
      return action.state;
    case 'setSettings':
      return { ...state, settings: action.settings };
    case 'loadDemo': {
      // La démo n'écrase jamais un perso déjà renseigné.
      const characters = { ...state.characters };
      for (const c of buildDemoCharacters(now)) if (!characters[c.profileId]) characters[c.profileId] = c;
      return { ...state, characters };
    }
  }
}

export interface LoadOutcome {
  state: AccountState;
  warning?: string;
}

export function loadAccount(storage: Pick<Storage, 'getItem' | 'setItem'>): LoadOutcome {
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { state: emptyAccount(), warning: 'localStorage inaccessible : les données ne seront pas sauvegardées.' };
  }
  if (!raw) return { state: emptyAccount() };
  try {
    const parsed = AccountStateSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return { state: parsed.data as AccountState };
  } catch {
    /* JSON illisible : traité ci-dessous */
  }
  const backupKey = `${STORAGE_KEY}:corrupt:${Date.now()}`;
  try {
    storage.setItem(backupKey, raw);
  } catch {
    /* quota : on prévient simplement */
  }
  return { state: emptyAccount(), warning: `Données locales invalides : sauvegardées sous « ${backupKey} », état réinitialisé.` };
}

interface Ctx {
  state: AccountState;
  dispatch: (a: Action) => void;
  storageWarning: string | null;
  dismissWarning: () => void;
}
const AccountContext = createContext<Ctx | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => loadAccount(window.localStorage));
  const [state, dispatch] = useReducer(reducer, initial.state);
  const [storageWarning, setStorageWarning] = useState<string | null>(initial.warning ?? null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // Synchronisation avec un système externe (localStorage) : remonter son échec est l'usage prévu.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStorageWarning(err instanceof DOMException && err.name === 'QuotaExceededError' ? 'Stockage local plein : exporte ton compte.' : 'Échec de sauvegarde locale.');
    }
  }, [state]);

  const dismissWarning = useCallback(() => setStorageWarning(null), []);
  const value = useMemo(() => ({ state, dispatch, storageWarning, dismissWarning }), [state, storageWarning, dismissWarning]);
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): Ctx {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error('useAccount hors AccountProvider');
  return ctx;
}

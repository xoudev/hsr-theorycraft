/**
 * Fusion en cache d'un import dans l'état du compte.
 * Règle : seuls les personnages présents dans l'import sont mis à jour ; les autres
 * (synchronisés avant ou saisis à la main) ne sont JAMAIS écrasés ni supprimés.
 * Pour un perso mis à jour, les choix locaux (option de sets active, traces que l'API
 * ne fournit pas) sont conservés.
 */
import type { AccountState } from '../store/schemas';
import type { ImportResult } from './ImportAdapter';

export function mergeImport(state: AccountState, result: ImportResult, now = new Date()): AccountState {
  const characters = { ...state.characters };
  for (const incoming of result.characters) {
    const previous = characters[incoming.profileId];
    characters[incoming.profileId] = {
      ...incoming,
      traces: { ...(previous?.traces ?? {}), ...incoming.traces },
      ...(previous?.activeSetOption ? { activeSetOption: previous.activeSetOption } : {}),
    };
  }
  return {
    ...state,
    characters,
    lastSync: { at: now.toISOString(), source: result.source, profileIds: result.characters.map((c) => c.profileId) },
  };
}

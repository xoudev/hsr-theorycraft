/** Routage par hash, sans dépendance. Les paramètres sont validés (ID de profil ∈ box). */
import { useEffect, useState } from 'react';
import { BOX_PROFILE_IDS } from '../data/box';

export type Route =
  | { name: 'box' }
  | { name: 'char'; profileId: string }
  | { name: 'drop'; profileId?: string }
  | { name: 'plan' }
  | { name: 'data' };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/');
  const [head, param] = parts;
  if (head === 'char' && param && BOX_PROFILE_IDS.has(param)) return { name: 'char', profileId: param };
  if (head === 'drop') return param && BOX_PROFILE_IDS.has(param) ? { name: 'drop', profileId: param } : { name: 'drop' };
  if (head === 'plan') return { name: 'plan' };
  if (head === 'data') return { name: 'data' };
  return { name: 'box' };
}

export function href(r: Route): string {
  switch (r.name) {
    case 'char':
      return `#/char/${r.profileId}`;
    case 'drop':
      return r.profileId ? `#/drop/${r.profileId}` : '#/drop';
    default:
      return `#/${r.name}`;
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

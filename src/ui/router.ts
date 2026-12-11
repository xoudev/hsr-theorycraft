/** Routage par hash, sans dépendance. Les paramètres sont validés (ID de profil ∈ box). */
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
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
    const on = () => {
      const next = parseRoute(window.location.hash);
      // Transition animée entre deux pages (View Transitions API), si le navigateur la connaît et si le
      // système ne demande pas moins d'animations. Sinon, changement immédiat : rien ne dépend de l'animation.
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduce && typeof document.startViewTransition === 'function') {
        const t = document.startViewTransition(() => flushSync(() => setRoute(next)));
        // Transition interrompue (autre navigation rapide) : la page est déjà à jour, rien à signaler.
        t.ready.catch(() => undefined);
        t.finished.catch(() => undefined);
      } else {
        setRoute(next);
      }
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

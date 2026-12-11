/**
 * Icônes du rail de navigation, dessinées pour l'app (pas de bibliothèque d'icônes) :
 *  - Persos : une carte de perso (cadre 3:4 et buste), comme les affiches de l'accueil ;
 *  - Tester : l'hexagone de relique du logo ;
 *  - Équipes : trois bustes ;
 *  - Réglages : deux curseurs (les seuils de qualité, l'import) ;
 *  - Rechercher : la loupe, convention universelle.
 * Toujours décoratives (aria-hidden) : le libellé du lien porte le nom.
 */
import type { NavIconName } from '../nav';

export function NavIcon({ name, size = 26 }: { name: NavIconName; size?: number }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
      {name === 'persos' && (
        <g {...common}>
          <rect x="5" y="2.5" width="14" height="19" rx="2.5" />
          <circle cx="12" cy="10" r="3" />
          <path d="M7.5 19c.8-2.6 2.4-4 4.5-4s3.7 1.4 4.5 4" />
        </g>
      )}
      {name === 'relic' && (
        <g {...common}>
          <path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z" />
          <path d="M12 7.6 16 9.9v4.2l-4 2.3-4-2.3V9.9z" strokeOpacity=".55" />
        </g>
      )}
      {name === 'teams' && (
        <g {...common}>
          <circle cx="12" cy="7.5" r="2.8" />
          <path d="M7.2 16.5c.7-2.6 2.5-4 4.8-4s4.1 1.4 4.8 4" />
          <circle cx="5" cy="10.5" r="2.2" />
          <path d="M1.8 18c.4-1.9 1.6-3 3.2-3" />
          <circle cx="19" cy="10.5" r="2.2" />
          <path d="M22.2 18c-.4-1.9-1.6-3-3.2-3" />
        </g>
      )}
      {name === 'settings' && (
        <g {...common}>
          <path d="M3 7h3.6M11.4 7H21M3 17h9.6M17.4 17H21" />
          <circle cx="9" cy="7" r="2.4" />
          <circle cx="15" cy="17" r="2.4" />
        </g>
      )}
      {name === 'search' && (
        <g {...common}>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m15.5 15.5 5 5" />
        </g>
      )}
    </svg>
  );
}

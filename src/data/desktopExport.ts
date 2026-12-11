/**
 * Données statiques partagées avec l'appli de bureau (desktop/core/data/static.json).
 * Fonction pure : le script d'export l'écrit, le test vérifie que le fichier versionné lui est identique.
 */
import { ACCOUNT, BOX_PROFILES } from './box';
import { TEAMS } from './teams';
import { VERIFIED_BUILDS } from './verified-builds';
import { buildDemoCharacters } from '../store/demo';

/** Date figée de la démo : l'appli de bureau la remplace par l'heure du chargement. */
export const DESKTOP_DEMO_DATE = '2000-01-01T00:00:00.000Z';

export function buildDesktopStatic() {
  return {
    schemaVersion: 1,
    account: ACCOUNT,
    box: BOX_PROFILES,
    teams: TEAMS,
    verifiedBuilds: VERIFIED_BUILDS,
    demo: buildDemoCharacters(DESKTOP_DEMO_DATE),
  };
}

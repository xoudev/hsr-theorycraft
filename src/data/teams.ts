/**
 * Les 5 équipes de la spec vérifiée. `core` = membres fixes ; `sustainCandidates` = sustains
 * acceptés par ordre de préférence (le planificateur résout les conflits entre équipes).
 * Seuls les swaps explicitement cités dans la spec sont encodés.
 */
export interface TeamDef {
  id: string;
  name: string;
  core: string[];
  sustainCandidates: string[];
  notes: string[];
}

export const TEAMS: readonly TeamDef[] = [
  {
    id: 't1-castorice',
    name: 'Castorice (Souvenir / PV)',
    core: ['1407', '8008', '1301', '1303'],
    sustainCandidates: [],
    notes: ['Gallagher est le sustain intégré de l\'équipe.'],
  },
  {
    id: 't2-herta',
    name: 'La Grande Herta (Érudition / AoE)',
    core: ['1401', '1314', '1309'],
    sustainCandidates: ['1304', '1203'],
    notes: ['Luocha remplace Aventurine si Achéron joue en même temps (swap de la spec).'],
  },
  {
    id: 't3-elation',
    name: 'Allégresse (Meta 4.x)',
    core: ['1506', '1511', '1502'],
    sustainCandidates: ['1203'],
    notes: [],
  },
  {
    id: 't4-acheron',
    name: 'Achéron (Nihilité)',
    core: ['1308', '1006', '1106'],
    sustainCandidates: ['1304'],
    notes: [],
  },
  {
    id: 't5-dot',
    name: 'DoT',
    core: ['1005', '1307', '1210'],
    sustainCandidates: ['1203'],
    notes: [],
  },
];

import type { CharStatKey, RelicSlot, RelicStatKey, SubstatKey } from './stats';

/** Badge de confiance affiché sur chaque fiche. */
export type Confidence = 'VERIFIED' | 'COMMUNITY' | 'CUSTOM';

/** D'où vient chaque morceau d'une recommandation (affiché dans l'UI). */
export type DataOrigin = 'verified-4.7' | 'starrailscore' | 'fribbels-import' | 'fribbels-sets' | 'custom' | 'none';

export type VariableSlot = 'BODY' | 'FOOT' | 'NECK' | 'OBJECT';

export type TraceKey =
  | 'basic'
  | 'enhancedBasic'
  | 'skill'
  | 'ultimate'
  | 'talent'
  | 'memoSkill'
  | 'memoTalent'
  | 'elationSkill';

export interface TracePriority {
  trace: TraceKey;
  /** Niveau visé (min). Absent = seul l'ordre de priorité est fourni par la spec. */
  target?: number;
  /** Borne haute d'une fourchette « 9–10 ». */
  targetMax?: number;
  /** 1 = priorité la plus haute ; deux traces au même rang sont à égalité (« Ultime = Talent »). */
  rank: number;
  /** Trace volontairement laissée bas (ex. ATQ normale de Castorice niveau 1) : jamais une tâche. */
  keepLow?: boolean;
}

/** Contrainte sur une stat totale du personnage. */
export interface Threshold {
  stat: CharStatKey;
  /** Valeur minimale requise (incluse). */
  min?: number;
  /** Valeur maximale autorisée. */
  max?: number;
  /** `true` -> la valeur doit être STRICTEMENT inférieure à `max` (ex. Castorice VIT < 95). */
  strictMax?: boolean;
  /** Valeur idéale (affichée comme second repère sur la barre). */
  ideal?: number;
  /** 'oc' = hors combat (vérifiable depuis la vitrine), 'ic' = en combat (non vérifiable automatiquement). */
  context: 'oc' | 'ic';
  /** Un palier bloquant remonte en tête de la To-Do. */
  blocking?: boolean;
  note?: string;
}

/** Règle négative : une sous-stat qui ne doit PAS être présente (malus + bannière rouge). */
export interface NegativeRule {
  stat: SubstatKey;
  /** Rolls pondérés retirés par roll-équivalent de la stat interdite. */
  penaltyPerRoll: number;
  message: string;
}

/** Une option de sets : ex. 4p Poète + 2p planaire Bone Collection. */
export interface SetOption {
  id: string;
  label: string;
  /** Pièces de caverne : [{count:4, anyOf:['124']}] ou 2p/2p : [{count:2, anyOf:['121']}, {count:2, anyOf:['130','125']}]. */
  cavern: { count: 2 | 4; anyOf: string[] }[];
  /** Sets planaires acceptés (ordre = préférence). */
  planar: string[];
  note?: string;
  /** Règles négatives propres à cette option (ex. Jade build Poète : pas de VIT). */
  negativeRules?: NegativeRule[];
}

export interface LightConeRec {
  id: string;
  /** Rang : deux cônes au même rang sont à égalité (« A / B »). */
  rank: number;
  superimposition?: number;
  note?: string;
}

export type TeamRole = 'MAIN_DPS' | 'SUB_DPS' | 'SUPPORT' | 'SUSTAIN';

export interface VerifiedBuild {
  profileId: string;
  role: TeamRole;
  setOptions: SetOption[];
  mainStats: Partial<Record<VariableSlot, RelicStatKey[]>>;
  thresholds: Threshold[];
  negativeRules: NegativeRule[];
  traces: TracePriority[];
  lightCones: LightConeRec[];
  /** Surcharges de poids de sous-stats. Absent = poids StarRailScore (affiché comme tel). */
  substatWeights?: Partial<Record<SubstatKey, number>>;
  notes: string[];
}

/** Surcharge utilisateur (localStorage) : priorité absolue. */
export interface CustomBuildOverride {
  weights?: Partial<Record<SubstatKey, number>>;
  mainStats?: Partial<Record<VariableSlot, RelicStatKey[]>>;
  cavernSets?: string[];
  planarSets?: string[];
  thresholds?: Threshold[];
  prydwenSlug?: string;
  updatedAt: string;
}

export interface SubstatLine {
  stat: SubstatKey;
  /** Valeur en unités d'affichage (6.48 = 6,48 % ; 2.6 = 2,6 VIT ; 42.34 = 42,34 PV). */
  value: number;
}

export interface Relic {
  setId: string;
  slot: RelicSlot;
  level: number;
  main: RelicStatKey;
  subs: SubstatLine[];
}

export interface CharacterState {
  profileId: string;
  level?: number;
  eidolon?: number;
  lightCone?: { id: string; superimposition: number; level?: number };
  relics: Partial<Record<RelicSlot, Relic>>;
  /** Stats totales hors combat, unités d'affichage. */
  stats: Partial<Record<CharStatKey, number>>;
  traces: Partial<Record<TraceKey, number>>;
  activeSetOption?: string;
  source: 'mihomo' | 'manual' | 'demo' | 'import';
  updatedAt: string;
}

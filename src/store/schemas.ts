/**
 * Schémas Zod de tout ce qui entre dans l'état persistant (localStorage, import JSON, adaptateurs).
 * Rien n'est stocké sans être passé par ici : bornes numériques, clés allowlistées, tailles max.
 */
import { z } from 'zod';
import { CHAR_STAT_KEYS, RELIC_SLOTS, RELIC_STAT_KEYS, SUBSTAT_KEYS } from '../domain/stats';
import { BOX_PROFILE_IDS } from '../data/box';

export const ProfileId = z.string().refine((id) => BOX_PROFILE_IDS.has(id), 'Personnage hors box');
const SetId = z.string().regex(/^\d{3}$/);
const ConeId = z.string().regex(/^\d{5}$/);
const IsoDate = z.iso.datetime();

export const SubstatLineSchema = z.object({
  stat: z.enum(SUBSTAT_KEYS),
  value: z.number().positive().max(10_000),
});

export const RelicSchema = z.object({
  setId: SetId,
  slot: z.enum(RELIC_SLOTS),
  level: z.number().int().min(0).max(15),
  main: z.enum(RELIC_STAT_KEYS),
  subs: z.array(SubstatLineSchema).max(4),
});

const TRACE_KEYS = ['basic', 'enhancedBasic', 'skill', 'ultimate', 'talent', 'memoSkill', 'memoTalent', 'elationSkill'] as const;

export const CharacterStateSchema = z.object({
  profileId: ProfileId,
  level: z.number().int().min(1).max(80).optional(),
  eidolon: z.number().int().min(0).max(6).optional(),
  lightCone: z
    .object({ id: ConeId, superimposition: z.number().int().min(1).max(5), level: z.number().int().min(1).max(80).optional() })
    .optional(),
  relics: z.partialRecord(z.enum(RELIC_SLOTS), RelicSchema),
  stats: z.partialRecord(z.enum(CHAR_STAT_KEYS), z.number().min(0).max(1_000_000)),
  traces: z.partialRecord(z.enum(TRACE_KEYS), z.number().int().min(0).max(15)),
  activeSetOption: z.string().max(40).optional(),
  source: z.enum(['mihomo', 'manual', 'demo', 'import']),
  updatedAt: IsoDate,
});

const Weight = z.number().min(0).max(1);
const ThresholdSchema = z.object({
  stat: z.enum(CHAR_STAT_KEYS),
  min: z.number().min(0).max(1_000_000).optional(),
  max: z.number().min(0).max(1_000_000).optional(),
  strictMax: z.boolean().optional(),
  ideal: z.number().min(0).max(1_000_000).optional(),
  context: z.enum(['oc', 'ic']),
  blocking: z.boolean().optional(),
  note: z.string().max(200).optional(),
});
const VariableSlotEnum = z.enum(['BODY', 'FOOT', 'NECK', 'OBJECT']);

export const CustomBuildSchema = z.object({
  weights: z.partialRecord(z.enum(SUBSTAT_KEYS), Weight).optional(),
  mainStats: z.partialRecord(VariableSlotEnum, z.array(z.enum(RELIC_STAT_KEYS)).max(12)).optional(),
  cavernSets: z.array(SetId).max(40).optional(),
  planarSets: z.array(SetId).max(40).optional(),
  thresholds: z.array(ThresholdSchema).max(20).optional(),
  /** Slug injecté dans une URL : format strict. */
  prydwenSlug: z.string().regex(/^[a-z0-9-]{1,80}$/).optional(),
  updatedAt: IsoDate,
});

export const SettingsSchema = z.object({
  verdictThresholds: z
    .object({ transition: z.number().min(0).max(100), solid: z.number().min(0).max(100), godRoll: z.number().min(0).max(100) })
    .refine((t) => t.transition <= t.solid && t.solid <= t.godRoll, 'Seuils non ordonnés'),
  crossBoxIncludeUnknownSets: z.boolean(),
});

export const AccountStateSchema = z.object({
  version: z.literal(1),
  uid: z.string().regex(/^\d{9,10}$/),
  characters: z.record(z.string().regex(/^\d{4}$/), CharacterStateSchema),
  customBuilds: z.record(z.string().regex(/^\d{4}$/), CustomBuildSchema),
  settings: SettingsSchema,
  lastSync: z
    .object({ at: IsoDate, source: z.string().max(40), profileIds: z.array(z.string().regex(/^\d{4}$/)).max(60) })
    .optional(),
});

export type AccountState = z.infer<typeof AccountStateSchema>;
export type Settings = z.infer<typeof SettingsSchema>;

/** Taille max acceptée pour un fichier importé / une réponse collée (anti-DoS navigateur). */
export const MAX_IMPORT_BYTES = 3 * 1024 * 1024;

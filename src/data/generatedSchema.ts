/**
 * Schémas Zod des fichiers produits par `scripts/sync-game-data.ts` dans `src/data/generated/`.
 * Partagés entre le script (validation avant écriture) et l'app (validation au chargement) :
 * un fichier corrompu ou modifié à la main est rejeté des deux côtés.
 */
import { z } from 'zod';
import { RELIC_SLOTS, SUBSTAT_KEYS } from '../domain/stats';

export const NumericId = z.string().regex(/^\d{1,6}$/, 'ID numérique attendu');
/** Chemin d'asset StarRailRes : empêche toute traversée de répertoire ou URL arbitraire. */
export const AssetPath = z.string().regex(/^(icon|image)\/[a-z_]+\/[A-Za-z0-9_]+\.png$/, 'Chemin d\'asset invalide');

export const PATH_IDS = ['Warrior', 'Rogue', 'Mage', 'Shaman', 'Warlock', 'Knight', 'Priest', 'Memory', 'Elation'] as const;
export const ELEMENT_IDS = ['Physical', 'Fire', 'Ice', 'Thunder', 'Wind', 'Quantum', 'Imaginary'] as const;
export const PathId = z.enum(PATH_IDS);
export const ElementId = z.enum(ELEMENT_IDS);
export type PathId = z.infer<typeof PathId>;
export type ElementId = z.infer<typeof ElementId>;

export const GenCharacter = z.object({
  id: NumericId,
  name: z.string().min(1).max(80),
  nameEn: z.string().min(1).max(80),
  tag: z.string().max(40),
  rarity: z.union([z.literal(4), z.literal(5)]),
  path: PathId,
  element: ElementId,
  icon: AssetPath,
  /** Art du perso (376×512 ~250 Ko). Optionnel : les anciens snapshots n'en ont pas. */
  preview: AssetPath.optional(),
  /**
   * Art en pied plein format (StarRailRes `image/character_portrait`, PNG détouré, plusieurs Mo).
   * Sert à la vitrine plein écran ; jamais téléchargé par `sync-data:icons` (trop lourd), donc
   * toujours lu sur le CDN. Optionnel : l'UI retombe sur `preview` s'il manque.
   */
  portrait: AssetPath.optional(),
});
export type GenCharacter = z.infer<typeof GenCharacter>;

export const GenLightCone = z.object({
  id: NumericId,
  name: z.string().min(1).max(120),
  nameEn: z.string().min(1).max(120),
  rarity: z.number().int().min(3).max(5),
  path: PathId,
  icon: AssetPath,
  /** Art du cône (348×408 ~180 Ko). */
  preview: AssetPath.optional(),
});
export type GenLightCone = z.infer<typeof GenLightCone>;

export const GenRelicSet = z.object({
  id: NumericId,
  name: z.string().min(1).max(120),
  nameEn: z.string().min(1).max(120),
  kind: z.enum(['cavern', 'planar']),
  desc: z.array(z.string().max(1000)).max(2),
  icon: AssetPath,
  /** Icône de chaque pièce 5★ du set (lue dans relics.json, pas déduite d'une convention de nommage). */
  pieceIcons: z.partialRecord(z.enum(RELIC_SLOTS), AssetPath).optional(),
});
export type GenRelicSet = z.infer<typeof GenRelicSet>;

export const GenRelicPiece = z.object({ setId: NumericId, slot: z.enum(RELIC_SLOTS) });

const AffixRoll = z.object({ base: z.number().positive(), step: z.number().nonnegative(), stepNum: z.number().int().min(0) });
const MainAffix = z.object({ base: z.number().positive(), step: z.number().nonnegative() });

export const GenRelicAffixes = z.object({
  /** Sous-stats 5★ : un roll vaut base + k*step, k ∈ [0, stepNum]. Unités brutes du jeu (fractions). */
  sub: z.record(z.enum(SUBSTAT_KEYS), AffixRoll),
  /** Main stats 5★ par emplacement : valeur au niveau L = base + L*step. */
  main: z.record(z.enum(RELIC_SLOTS), z.record(z.string().regex(/^[A-Za-z]+$/), MainAffix)),
});
export type GenRelicAffixes = z.infer<typeof GenRelicAffixes>;

export const GenLabels = z.object({
  paths: z.record(PathId, z.string()),
  elements: z.record(ElementId, z.object({ name: z.string(), color: z.string().regex(/^#[0-9A-Fa-f]{6}$/) })),
  properties: z.record(z.string().regex(/^[A-Za-z]+$/), z.string().max(80)),
  pathIcons: z.partialRecord(PathId, AssetPath).optional(),
  elementIcons: z.partialRecord(ElementId, AssetPath).optional(),
  propertyIcons: z.record(z.string().regex(/^[A-Za-z]+$/), AssetPath).optional(),
});
export type GenLabels = z.infer<typeof GenLabels>;

const Weight = z.number().min(0).max(1);
export const GenScoringEntry = z.object({
  /** Clés "1".."6" = HEAD, HAND, BODY, FOOT, NECK, OBJECT (convention StarRailScore). */
  main: z.record(z.enum(['1', '2', '3', '4', '5', '6']), z.record(z.string().regex(/^[A-Za-z]+$/), Weight)),
  weight: z.record(z.enum(SUBSTAT_KEYS), Weight),
  max: z.number().nonnegative(),
});
export type GenScoringEntry = z.infer<typeof GenScoringEntry>;

export const GenSourceMeta = z.object({
  url: z.url(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.number().int().nonnegative(),
});

export const GenMeta = z.object({
  schemaVersion: z.literal(1),
  generatedAt: z.iso.datetime(),
  language: z.literal('fr'),
  iconsLocal: z.boolean(),
  iconBaseUrl: z.string(),
  sources: z.array(GenSourceMeta),
});
export type GenMeta = z.infer<typeof GenMeta>;

export const GenCharacters = z.record(NumericId, GenCharacter);
export const GenLightCones = z.record(NumericId, GenLightCone);
export const GenRelicSets = z.record(NumericId, GenRelicSet);
export const GenRelicPieces = z.record(NumericId, GenRelicPiece);
export const GenScoring = z.record(NumericId, GenScoringEntry);

/** Format interne de l'import Fribbels (produit par scripts/import-fribbels-scoring.ts). */
export const GenFribbelsScoring = z.record(
  NumericId,
  z.object({
    weights: z.partialRecord(z.enum(SUBSTAT_KEYS), Weight),
    mainStats: z.partialRecord(z.enum(RELIC_SLOTS), z.array(z.string().regex(/^[A-Za-z]+$/)).max(12)),
  }),
);
export type GenFribbelsScoring = z.infer<typeof GenFribbelsScoring>;

/**
 * Sets de reliques de l'optimiseur Fribbels (produit par scripts/import-fribbels-sets.ts).
 * `cavern` : paires de sets de caverne, [a, a] = 4 pièces, [a, b] = 2 + 2 ; `planar` : sets planaires.
 */
const SetIdStr = z.string().regex(/^\d{3}$/);
export const GenFribbelsSets = z.record(
  NumericId,
  z.object({
    file: z.string().regex(/^src\/lib\/conditionals\/character\/\d+\/\w+\.ts$/),
    cavern: z.array(z.tuple([SetIdStr, SetIdStr])).min(1).max(12),
    planar: z.array(SetIdStr).min(1).max(12),
  }),
);
export type GenFribbelsSets = z.infer<typeof GenFribbelsSets>;

export const GenFribbelsSetsFile = z.object({
  /** Vide tant qu'aucun import n'a été fait (le fichier versionné sert alors de graine). */
  source: z
    .object({
      repository: z.literal('https://github.com/fribbels/hsr-optimizer'),
      commit: z.string().regex(/^[0-9a-f]{40}$/),
      importedAt: z.iso.datetime(),
    })
    .nullable(),
  characters: GenFribbelsSets,
});
export type GenFribbelsSetsFile = z.infer<typeof GenFribbelsSetsFile>;

export const SCORE_SLOT_INDEX: Record<(typeof RELIC_SLOTS)[number], '1' | '2' | '3' | '4' | '5' | '6'> = {
  HEAD: '1',
  HAND: '2',
  BODY: '3',
  FOOT: '4',
  NECK: '5',
  OBJECT: '6',
};

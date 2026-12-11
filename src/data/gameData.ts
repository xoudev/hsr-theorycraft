/**
 * Chargement + validation des données générées (Couche 1).
 * Les JSON sont importés statiquement : l'app fonctionne hors-ligne dès le clone
 * (le snapshot versionné sert de seed) et `npm run sync-data` les rafraîchit.
 */
import charactersJson from './generated/characters.json';
import lightConesJson from './generated/light_cones.json';
import relicSetsJson from './generated/relic_sets.json';
import relicPiecesJson from './generated/relic_pieces.json';
import relicAffixesJson from './generated/relic_affixes.json';
import labelsJson from './generated/labels.json';
import scoringJson from './generated/scoring.json';
import fribbelsJson from './generated/fribbels-scoring.json';
import fribbelsSetsJson from './generated/fribbels-sets.json';
import metaJson from './generated/meta.json';
import {
  GenCharacters,
  GenLightCones,
  GenRelicSets,
  GenRelicPieces,
  GenRelicAffixes,
  GenLabels,
  GenScoring,
  GenFribbelsScoring,
  GenFribbelsSetsFile,
  GenMeta,
  type GenCharacter,
  type GenLightCone,
  type GenRelicSet,
  type PathId,
  type ElementId,
} from './generatedSchema';
import { PERCENT_STATS, SUBSTAT_KEYS, type RelicSlot, type RelicStatKey, type SubstatKey } from '../domain/stats';
import { BOX_PROFILES, type BoxProfile } from './box';

export class GameDataError extends Error {
  constructor(file: string, detail: string) {
    super(`Données générées invalides (${file}) : ${detail}. Relance « npm run sync-data ».`);
    this.name = 'GameDataError';
  }
}

function load<T>(file: string, schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } }, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new GameDataError(file, `${i?.path.map(String).join('.') ?? ''} ${i?.message ?? ''}`.trim());
  }
  return r.data;
}

export const characters = load('characters.json', GenCharacters, charactersJson);
export const lightCones = load('light_cones.json', GenLightCones, lightConesJson);
/**
 * Texte du jeu : certains noms portent les deux accords du Pionnier, « {F#Libératrice}{M#Libérateur} ».
 * Le jeu choisit selon le Pionnier du joueur, inconnu ici : on affiche les deux formes, sans en inventer.
 */
export function cleanGameText(s: string): string {
  return s.replace(/\{F#([^}]*)\}\{M#([^}]*)\}/g, (_m, f: string, m: string) => (f === m ? f : `${m}/${f}`));
}
const rawRelicSets = load('relic_sets.json', GenRelicSets, relicSetsJson);
export const relicSets: typeof rawRelicSets = Object.fromEntries(Object.entries(rawRelicSets).map(([id, s]) => [id, { ...s, name: cleanGameText(s.name) }]));
export const relicPieces = load('relic_pieces.json', GenRelicPieces, relicPiecesJson);
export const relicAffixes = load('relic_affixes.json', GenRelicAffixes, relicAffixesJson);
export const labels = load('labels.json', GenLabels, labelsJson);
export const communityScoring = load('scoring.json', GenScoring, scoringJson);
export const fribbelsScoring = load('fribbels-scoring.json', GenFribbelsScoring, fribbelsJson);
/** Sets simulés par l'optimiseur Fribbels (sets génériques de comparaison exclus), commit tracé. */
export const fribbelsSets = load('fribbels-sets.json', GenFribbelsSetsFile, fribbelsSetsJson);
export const meta = load('meta.json', GenMeta, metaJson);

// ---------------------------------------------------------------------------------------------
// Valeurs des rolls (low / mid / high) en unités d'affichage, calculées depuis les données du jeu.
// ---------------------------------------------------------------------------------------------
export interface RollValues {
  low: number;
  mid: number;
  high: number;
  /** Valeurs brutes pour la décomposition d'une sous-stat en rolls. */
  base: number;
  step: number;
  stepNum: number;
}
export type RollTable = Record<SubstatKey, RollValues>;

const toDisplay = (stat: RelicStatKey, raw: number) => (PERCENT_STATS.has(stat) ? raw * 100 : raw);

export function buildRollTable(affixes = relicAffixes): RollTable {
  const out = {} as RollTable;
  for (const k of SUBSTAT_KEYS) {
    const a = affixes.sub[k];
    const base = toDisplay(k, a.base);
    const step = toDisplay(k, a.step);
    out[k] = { base, step, stepNum: a.stepNum, low: base, mid: base + step * (a.stepNum / 2), high: base + step * a.stepNum };
  }
  return out;
}
export const ROLL_TABLE: RollTable = buildRollTable();

/** Main stats possibles par emplacement (données du jeu). */
export function mainStatPool(slot: RelicSlot): RelicStatKey[] {
  return Object.keys(relicAffixes.main[slot]) as RelicStatKey[];
}

/** Valeur de la main stat d'une 5★ au niveau donné (unités d'affichage). */
export function mainStatValue(slot: RelicSlot, stat: RelicStatKey, level: number): number | undefined {
  const a = relicAffixes.main[slot][stat];
  if (!a) return undefined;
  return toDisplay(stat, a.base + a.step * level);
}

// ---------------------------------------------------------------------------------------------
// Lookups & présentation
// ---------------------------------------------------------------------------------------------
export function iconUrl(assetPath: string): string {
  // assetPath est validé par regex (AssetPath) au chargement : pas d'URL arbitraire possible.
  return `${meta.iconBaseUrl}${assetPath}`;
}

/*
 * Accesseurs d'images. Tous renvoient `undefined` quand l'asset n'existe pas dans le snapshot
 * (ancien snapshot, entrée sans image) : l'UI affiche alors un repli texte, jamais une image cassée.
 */
const maybeUrl = (p: string | undefined) => (p ? iconUrl(p) : undefined);
export const pathIconUrl = (path: PathId) => maybeUrl(labels.pathIcons?.[path]);
export const elementIconUrl = (el: ElementId) => maybeUrl(labels.elementIcons?.[el]);
export const statIconUrl = (stat: string) => maybeUrl(labels.propertyIcons?.[stat]);
export const characterArtUrl = (id: string) => maybeUrl(characters[id]?.preview);
/**
 * Art en pied (plusieurs Mo) : toujours lu sur jsDelivr, le seul hôte d'images autorisé par la CSP.
 * Le chemin est validé par AssetPath au chargement, comme pour les autres images.
 */
const PORTRAIT_BASE_URL = 'https://cdn.jsdelivr.net/gh/Mar-7th/StarRailRes@master/';
export const characterPortraitUrl = (id: string) => {
  const p = characters[id]?.portrait;
  return p ? `${PORTRAIT_BASE_URL}${p}` : undefined;
};
export const coneArtUrl =(id: string) => maybeUrl(lightCones[id]?.preview);
export const coneIconUrl = (id: string) => maybeUrl(lightCones[id]?.icon);
export const setIconUrl = (id: string) => maybeUrl(relicSets[id]?.icon);
export const setPieceIconUrl = (id: string, slot: RelicSlot) => maybeUrl(relicSets[id]?.pieceIcons?.[slot]) ?? setIconUrl(id);
/** Couleur officielle de l'élément (elements.json), utilisée pour teinter le fond des arts. */
export const elementColor = (el: ElementId) => labels.elements[el]?.color ?? '#9AA2B5';

export function getCharacter(id: string): GenCharacter | undefined {
  return characters[id];
}
export function getLightCone(id: string): GenLightCone | undefined {
  return lightCones[id];
}
export function getRelicSet(id: string): GenRelicSet | undefined {
  return relicSets[id];
}

const TRAILBLAZER_PATH_FR: Record<string, string> = { Memory: 'Souvenir', Shaman: 'Harmonie', Elation: 'Allégresse' };

export function profileDisplayName(profile: BoxProfile): string {
  if (profile.displayName) return profile.displayName;
  const c = characters[profile.id];
  if (!c) return profile.id;
  if (c.name.includes('{NICKNAME}')) return `Pionnier (${TRAILBLAZER_PATH_FR[c.path] ?? c.path})`;
  return c.name;
}

export function statLabel(stat: string): string {
  return labels.properties[stat] ?? stat;
}

/** Slug Prydwen dérivé du nom anglais (modifiable par personnage dans l'UI). */
export function derivePrydwenSlug(profileId: string): string {
  const c = characters[profileId];
  if (!c) return '';
  if (c.nameEn.includes('{NICKNAME}')) {
    const pathSlug: Record<string, string> = { Memory: 'remembrance', Shaman: 'harmony', Elation: 'elation' };
    return `trailblazer-${pathSlug[c.path] ?? c.path.toLowerCase()}`;
  }
  return c.nameEn
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const PRYDWEN_BASE = 'https://www.prydwen.gg/star-rail/characters/';
export const FRIBBELS_URL = 'https://fribbels.github.io/hsr-optimizer';

export const BOX: readonly BoxProfile[] = BOX_PROFILES;

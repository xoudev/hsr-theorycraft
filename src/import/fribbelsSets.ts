/**
 * Lecture des sets de reliques que l'optimiseur de Fribbels (fribbels/hsr-optimizer, open source)
 * utilise pour simuler chaque perso : `simulation.relicSets` (caverne, paires 4p ou 2p + 2p) et
 * `simulation.ornamentSets` (planaires), dans src/lib/conditionals/character/<groupe>/<Perso>.ts.
 *
 * Ce module est pur (aucun accès disque ni réseau) : le script `import-fribbels-sets` lui passe le
 * texte des fichiers d'un clone local. Règles, pour ne rien inventer :
 *  - les sets écrits dans la liste du perso sont gardés ; les listes partagées ajoutées par étalement
 *    (`...SPREAD_RELICS_4P_GENERAL_CONDITIONALS`, etc.) sont IGNORÉES : ce sont des sets génériques
 *    de comparaison (ex. Aigle de la frontière du crépuscule pour tous), pas des recommandations ;
 *  - un set Fribbels est relié à nos données par son nom anglais exact ; un nom introuvable ou un set
 *    du mauvais type (planaire dans la liste caverne, etc.) est rejeté et signalé dans `warnings` ;
 *  - quand un perso a une version retravaillée (`id: '1005b1'`), c'est elle qui est retenue ;
 *  - un perso sans simulation (la plupart des supports) n'a pas d'entrée : son set reste inconnu.
 */
import { GenFribbelsSets, type GenFribbelsSets as TFribbelsSets } from '../data/generatedSchema';

export interface FribbelsSourceFile {
  /** Chemin relatif dans le dépôt Fribbels, gardé pour la traçabilité. */
  path: string;
  content: string;
}

export interface KnownRelicSet {
  nameEn: string;
  kind: 'cavern' | 'planar';
}

const MAX_FILE_CHARS = 1_000_000;
const SET_KEY = /^[A-Za-z0-9]+$/;

/** `export const Sets = { PoetOfMourningCollapse: 'Poet of Mourning Collapse', ... }` -> clé -> nom anglais. */
export function parseFribbelsSetNames(constantsTs: string): Map<string, string> {
  const block = /export const Sets = \{([\s\S]*?)\n\}/.exec(constantsTs.slice(0, MAX_FILE_CHARS));
  if (!block?.[1]) throw new Error('Constante « Sets » introuvable dans constants.ts');
  const out = new Map<string, string>();
  for (const m of block[1].matchAll(/(\w+): '((?:[^'\\]|\\.)*)'/g)) {
    const [, key, raw] = m;
    if (key && raw !== undefined && SET_KEY.test(key)) out.set(key, raw.replace(/\\(.)/g, '$1'));
  }
  if (out.size === 0) throw new Error('Constante « Sets » vide');
  return out;
}

/** Contenu entre crochets de `<champ>: [ ... ],` (la liste se ferme sur une ligne qui ne contient que `],`). */
function listBlock(src: string, field: 'relicSets' | 'ornamentSets'): string | null {
  const m = new RegExp(`${field}:\\s*\\[([\\s\\S]*?)\\n\\s*\\],`).exec(src);
  return m?.[1] ?? null;
}

/** Retire les lignes d'étalement (`...SPREAD_X`) : sets génériques de comparaison. */
function withoutSpreads(block: string): string {
  return block
    .split('\n')
    .filter((l) => !/^\s*\.\.\./.test(l))
    .join('\n');
}

export function parseFribbelsSets(
  files: readonly FribbelsSourceFile[],
  constantsTs: string,
  knownSets: Readonly<Record<string, KnownRelicSet>>,
  /** Persos présents dans nos données du jeu : un perso plus récent que l'instantané est ignoré. */
  knownCharacterIds?: ReadonlySet<string>,
): { data: TFribbelsSets; warnings: string[] } {
  const warnings: string[] = [];
  const names = parseFribbelsSetNames(constantsTs);
  const idByEnglishName = new Map(Object.entries(knownSets).map(([id, s]) => [s.nameEn.toLowerCase(), id] as const));

  const resolve = (key: string, kind: 'cavern' | 'planar', where: string): string | null => {
    const name = names.get(key);
    const id = name ? idByEnglishName.get(name.toLowerCase()) : undefined;
    if (!id) {
      warnings.push(`${where} : set « ${key} » sans correspondance dans les données du jeu, ignoré`);
      return null;
    }
    if (knownSets[id]?.kind !== kind) {
      warnings.push(`${where} : set « ${key} » n'est pas un set ${kind === 'cavern' ? 'de caverne' : 'planaire'}, ignoré`);
      return null;
    }
    return id;
  };

  // Version retenue par perso : la variante « b1 » (perso retravaillé) passe devant la version d'origine.
  const chosen = new Map<string, { file: FribbelsSourceFile; rework: boolean }>();
  for (const file of files) {
    if (file.content.length > MAX_FILE_CHARS) {
      warnings.push(`${file.path} : fichier trop volumineux, ignoré`);
      continue;
    }
    for (const m of file.content.matchAll(/\n\s*id: '(\d{4})(b1)?'/g)) {
      const id = m[1];
      if (!id) continue;
      const rework = m[2] === 'b1';
      const prev = chosen.get(id);
      if (!prev || (rework && !prev.rework)) chosen.set(id, { file, rework });
    }
  }

  const data: TFribbelsSets = {};
  for (const [charId, { file }] of [...chosen].sort(([a], [b]) => a.localeCompare(b))) {
    if (knownCharacterIds && !knownCharacterIds.has(charId)) {
      warnings.push(`${file.path} (${charId}) : perso absent des données du jeu (relancer « npm run sync-data »), ignoré`);
      continue;
    }
    const relicBlock = listBlock(file.content, 'relicSets');
    if (relicBlock === null) continue; // pas de simulation : aucun set connu chez Fribbels
    const ornamentBlock = listBlock(file.content, 'ornamentSets') ?? '';
    const where = `${file.path} (${charId})`;

    const cavern: [string, string][] = [];
    for (const m of withoutSpreads(relicBlock).matchAll(/\[\s*Sets\.(\w+)\s*,\s*Sets\.(\w+)\s*,?\s*\]/g)) {
      const a = m[1] ? resolve(m[1], 'cavern', where) : null;
      const b = m[2] ? resolve(m[2], 'cavern', where) : null;
      if (a && b && !cavern.some(([x, y]) => x === a && y === b)) cavern.push([a, b]);
    }
    const planar: string[] = [];
    for (const m of withoutSpreads(ornamentBlock).matchAll(/Sets\.(\w+)/g)) {
      const p = m[1] ? resolve(m[1], 'planar', where) : null;
      if (p && !planar.includes(p)) planar.push(p);
    }
    if (cavern.length === 0 || planar.length === 0) {
      warnings.push(`${where} : seulement des sets génériques, aucun set propre au perso`);
      continue;
    }
    data[charId] = { file: file.path, cavern, planar };
  }
  // Dernière barrière : le résultat respecte le schéma chargé par l'app.
  return { data: GenFribbelsSets.parse(data), warnings };
}


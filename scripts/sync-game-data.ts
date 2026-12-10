/**
 * npm run sync-data            -> régénère src/data/generated/*.json
 * npm run sync-data:icons      -> idem + télécharge icônes et arts (persos de la box, cônes recommandés)
 *                                 dans public/game-assets/ pour un usage hors-ligne (~40 Mo)
 *
 * Sources (dépôts GitHub publics, lus via raw.githubusercontent.com — zéro CORS au runtime) :
 *  - Mar-7th/StarRailRes  : noms FR/EN, IDs officiels, icônes, valeurs exactes des affixes de reliques
 *  - Mar-7th/StarRailScore: poids communautaires main stats / sous-stats
 *
 * Le script valide tout avec Zod AVANT d'écrire, et écrit de façon atomique (fichier temporaire
 * puis rename) : en cas d'erreur, les fichiers existants (le seed versionné) restent intacts.
 */
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchResource, parseJson, type FetchedResource } from './lib/http';
import { buildGeneratedData, type RawSources } from './lib/transform';
import { BOX_PROFILES } from '../src/data/box';
import { VERIFIED_BUILDS } from '../src/data/verified-builds';
import { GenMeta, AssetPath } from '../src/data/generatedSchema';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'src/data/generated');
const ICON_DIR = join(ROOT, 'public/game-assets');

const RES = 'https://raw.githubusercontent.com/Mar-7th/StarRailRes/master';
const SCORE = 'https://raw.githubusercontent.com/Mar-7th/StarRailScore/master/score.json';
export const CDN_ICON_BASE = 'https://cdn.jsdelivr.net/gh/Mar-7th/StarRailRes@master/';

const SOURCES: Record<keyof RawSources, string> = {
  charactersFr: `${RES}/index_new/fr/characters.json`,
  charactersEn: `${RES}/index_new/en/characters.json`,
  lightConesFr: `${RES}/index_new/fr/light_cones.json`,
  lightConesEn: `${RES}/index_new/en/light_cones.json`,
  relicSetsFr: `${RES}/index_new/fr/relic_sets.json`,
  relicSetsEn: `${RES}/index_new/en/relic_sets.json`,
  relics: `${RES}/index_new/fr/relics.json`,
  relicMainAffixes: `${RES}/index_new/fr/relic_main_affixes.json`,
  relicSubAffixes: `${RES}/index_new/fr/relic_sub_affixes.json`,
  paths: `${RES}/index_new/fr/paths.json`,
  elements: `${RES}/index_new/fr/elements.json`,
  properties: `${RES}/index_new/fr/properties.json`,
  score: SCORE,
};

async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  const tmp = `${file}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 1)}\n`, 'utf8');
  await rename(tmp, file);
}

async function downloadIcons(paths: Iterable<string>): Promise<number> {
  let n = 0;
  for (const p of new Set(paths)) {
    // Validation stricte : aucun chemin arbitraire ne peut sortir de public/game-assets.
    if (!AssetPath.safeParse(p).success) continue;
    const res = await fetchResource(`${RES}/${p}`, { maxBytes: 2 * 1024 * 1024 });
    const dest = join(ICON_DIR, p);
    if (!dest.startsWith(ICON_DIR)) continue;
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, res.body);
    n++;
  }
  return n;
}

async function main(): Promise<void> {
  const withIcons = process.argv.includes('--download-icons');
  console.log('Synchronisation des données de jeu…');

  const entries = Object.entries(SOURCES) as [keyof RawSources, string][];
  const fetched: FetchedResource[] = [];
  const raw = {} as RawSources;
  // Séquentiel volontaire : 13 requêtes, on reste poli avec raw.githubusercontent.com.
  for (const [key, url] of entries) {
    const res = await fetchResource(url);
    fetched.push(res);
    raw[key] = parseJson(res);
    console.log(`  ✓ ${url.replace('https://raw.githubusercontent.com/', '')} (${(res.bytes / 1024).toFixed(0)} Ko)`);
  }

  const required = BOX_PROFILES.map((b) => b.id);
  const data = buildGeneratedData(raw, required);
  for (const w of data.warnings) console.warn(`  ! ${w}`);

  let iconsLocal = false;
  if (withIcons) {
    const boxIds = new Set(required);
    // Arts lourds (~200 Ko) limités aux persos de la box et aux cônes cités par les builds vérifiés.
    const recommendedCones = new Set(VERIFIED_BUILDS.flatMap((b) => b.lightCones.map((l) => l.id)));
    const boxChars = Object.values(data.characters).filter((c) => boxIds.has(c.id));
    const icons = [
      ...boxChars.flatMap((c) => [c.icon, ...(c.preview ? [c.preview] : [])]),
      ...Object.values(data.relicSets).flatMap((s) => [s.icon, ...Object.values(s.pieceIcons ?? {})]),
      ...Object.values(data.lightCones).filter((l) => l.rarity >= 4).map((l) => l.icon),
      ...Object.values(data.lightCones).filter((l) => recommendedCones.has(l.id) && l.preview).map((l) => l.preview as string),
      ...Object.values(data.labels.pathIcons ?? {}),
      ...Object.values(data.labels.elementIcons ?? {}),
      ...Object.values(data.labels.propertyIcons ?? {}),
    ];
    const n = await downloadIcons(icons);
    iconsLocal = true;
    console.log(`  ✓ ${n} icônes téléchargées dans public/game-assets/`);
  }

  const meta = GenMeta.parse({
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    language: 'fr',
    iconsLocal,
    iconBaseUrl: iconsLocal ? '/game-assets/' : CDN_ICON_BASE,
    sources: fetched.map((f) => ({ url: f.url, sha256: f.sha256, bytes: f.bytes })),
  });

  await mkdir(OUT_DIR, { recursive: true });
  await writeJsonAtomic(join(OUT_DIR, 'characters.json'), data.characters);
  await writeJsonAtomic(join(OUT_DIR, 'light_cones.json'), data.lightCones);
  await writeJsonAtomic(join(OUT_DIR, 'relic_sets.json'), data.relicSets);
  await writeJsonAtomic(join(OUT_DIR, 'relic_pieces.json'), data.relicPieces);
  await writeJsonAtomic(join(OUT_DIR, 'relic_affixes.json'), data.relicAffixes);
  await writeJsonAtomic(join(OUT_DIR, 'labels.json'), data.labels);
  await writeJsonAtomic(join(OUT_DIR, 'scoring.json'), data.scoring);
  await writeJsonAtomic(join(OUT_DIR, 'meta.json'), meta);

  console.log(
    `Terminé : ${Object.keys(data.characters).length} persos, ${Object.keys(data.lightCones).length} cônes, ` +
      `${Object.keys(data.relicSets).length} sets, ${Object.keys(data.scoring).length} profils de poids.`,
  );
}

main().catch((err: unknown) => {
  console.error(`Échec de la synchronisation : ${err instanceof Error ? err.message : String(err)}`);
  console.error('Les fichiers existants de src/data/generated/ n\'ont pas été modifiés.');
  process.exit(1);
});

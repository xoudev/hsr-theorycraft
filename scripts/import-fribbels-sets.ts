/**
 * npm run import-fribbels-sets -- <chemin d'un clone LOCAL de fribbels/hsr-optimizer>
 *
 * Lit les sets de reliques que l'optimiseur de Fribbels simule pour chaque perso et les écrit dans
 * src/data/generated/fribbels-sets.json, avec le commit du clone pour la traçabilité.
 * Clone conseillé (léger) :
 *   git clone --depth 1 https://github.com/fribbels/hsr-optimizer.git /tmp/hsr-optimizer
 *
 * Sécurité : aucun accès réseau ; seuls des fichiers .ts du dossier des persos sont lus (taille et
 * nombre bornés) ; `git rev-parse` est lancé sans shell ; le résultat est validé par Zod puis écrit de
 * façon atomique (fichier temporaire puis rename).
 */
import { execFileSync } from 'node:child_process';
import { readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFribbelsSets, type FribbelsSourceFile } from '../src/import/fribbelsSets';
import { GenCharacters, GenFribbelsSetsFile, GenRelicSets } from '../src/data/generatedSchema';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/data/generated/fribbels-sets.json');
const RELIC_SETS = join(ROOT, 'src/data/generated/relic_sets.json');
const CHARACTERS = join(ROOT, 'src/data/generated/characters.json');
const MAX_FILES = 600;
const MAX_BYTES = 1024 * 1024;

async function readBounded(file: string): Promise<string> {
  const info = await stat(file);
  if (!info.isFile() || info.size > MAX_BYTES) throw new Error(`Fichier refusé (taille ou type) : ${file}`);
  return readFile(file, 'utf8');
}

async function main(): Promise<void> {
  const arg = process.argv[2];
  if (!arg) throw new Error('Usage : npm run import-fribbels-sets -- <chemin du clone hsr-optimizer>');
  const repo = resolve(arg);
  const charDir = join(repo, 'src/lib/conditionals/character');

  const commit = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 10_000 }).trim();
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('Commit du clone illisible');

  const files: FribbelsSourceFile[] = [];
  for (const group of await readdir(charDir, { withFileTypes: true })) {
    if (!group.isDirectory() || !/^\d+$/.test(group.name)) continue;
    for (const entry of await readdir(join(charDir, group.name), { withFileTypes: true })) {
      if (!entry.isFile() || !/^\w+\.ts$/.test(entry.name)) continue;
      const full = join(charDir, group.name, entry.name);
      // Le chemin reste dans le dossier des persos (pas de lien qui en sort).
      if (!full.startsWith(charDir + sep)) continue;
      files.push({ path: relative(repo, full).split(sep).join('/'), content: await readBounded(full) });
      if (files.length > MAX_FILES) throw new Error('Trop de fichiers de persos : clone inattendu');
    }
  }
  if (files.length === 0) throw new Error(`Aucun fichier de perso dans ${charDir}`);

  const constants = await readBounded(join(repo, 'src/lib/constants/constants.ts'));
  const knownSets = GenRelicSets.parse(JSON.parse(await readFile(RELIC_SETS, 'utf8')) as unknown);
  const knownCharacters = new Set(Object.keys(GenCharacters.parse(JSON.parse(await readFile(CHARACTERS, 'utf8')) as unknown)));
  const { data, warnings } = parseFribbelsSets(files, constants, knownSets, knownCharacters);
  warnings.forEach((w) => console.warn(`  ! ${w}`));

  const out = GenFribbelsSetsFile.parse({
    source: { repository: 'https://github.com/fribbels/hsr-optimizer', commit, importedAt: new Date().toISOString() },
    characters: data,
  });
  await writeFile(`${OUT}.tmp`, `${JSON.stringify(out, null, 1)}\n`, 'utf8');
  await rename(`${OUT}.tmp`, OUT);
  console.log(`${Object.keys(data).length} perso(s) avec des sets Fribbels (commit ${commit.slice(0, 7)}) -> src/data/generated/fribbels-sets.json`);
}

main().catch((err: unknown) => {
  console.error(`Échec : ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

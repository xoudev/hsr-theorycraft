/**
 * npm run import-fribbels -- ./chemin/vers/fribbels-scoring.json
 * Convertit des scoringMetadata Fribbels (fichier LOCAL) vers src/data/generated/fribbels-scoring.json.
 * Ces poids passent devant StarRailScore mais derrière verified-builds.ts et les réglages CUSTOM.
 */
import { readFile, stat, writeFile, rename } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFribbelsScoring } from '../src/import/fribbelsScoring';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/data/generated/fribbels-scoring.json');
const MAX_BYTES = 5 * 1024 * 1024;

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error('Usage : npm run import-fribbels -- <fichier.json>');
  const info = await stat(file);
  if (info.size > MAX_BYTES) throw new Error('Fichier trop volumineux');
  const { data, warnings } = parseFribbelsScoring(JSON.parse(await readFile(file, 'utf8')) as unknown);
  warnings.forEach((w) => console.warn(`  ! ${w}`));
  await writeFile(`${OUT}.tmp`, `${JSON.stringify(data, null, 1)}\n`, 'utf8');
  await rename(`${OUT}.tmp`, OUT);
  console.log(`${Object.keys(data).length} profil(s) Fribbels importé(s) -> src/data/generated/fribbels-scoring.json`);
}

main().catch((err: unknown) => {
  console.error(`Échec : ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

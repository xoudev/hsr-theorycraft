/**
 * npm run export-desktop-data
 *
 * Écrit desktop/core/data/static.json : la box, le compte, les équipes, les builds vérifiés et la démo,
 * lus dans les modules TypeScript qui restent la seule source de vérité. L'appli de bureau (Rust)
 * embarque ce fichier ; `desktopExport.test.ts` échoue si le fichier n'est plus à jour.
 *
 * Sécurité : aucun accès réseau, écriture atomique (fichier temporaire puis rename).
 */
import { rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDesktopStatic } from '../src/data/desktopExport';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'desktop/core/data/static.json');

async function main(): Promise<void> {
  const tmp = `${OUT}.tmp`;
  await writeFile(tmp, `${JSON.stringify(buildDesktopStatic(), null, 2)}\n`, 'utf8');
  await rename(tmp, OUT);
  console.log(`Écrit : ${OUT}`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});

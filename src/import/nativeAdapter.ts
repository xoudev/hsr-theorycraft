/**
 * Export / import complet du compte (format natif de l'app, versionné).
 */
import { z } from 'zod';
import { AccountStateSchema, type AccountState } from '../store/schemas';
import { ImportError } from './ImportAdapter';

export const EXPORT_APP_ID = 'hsr-theorycraft';

const ExportEnvelope = z.object({
  app: z.literal(EXPORT_APP_ID),
  exportedAt: z.iso.datetime(),
  account: AccountStateSchema,
});

export function serializeAccount(state: AccountState, now = new Date()): string {
  return JSON.stringify({ app: EXPORT_APP_ID, exportedAt: now.toISOString(), account: state }, null, 2);
}

export function parseAccountExport(input: unknown): AccountState {
  const r = ExportEnvelope.safeParse(input);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new ImportError(`Fichier d'export invalide (${i?.path.join('.') || 'racine'} : ${i?.message ?? 'format inconnu'}).`);
  }
  return r.data.account;
}

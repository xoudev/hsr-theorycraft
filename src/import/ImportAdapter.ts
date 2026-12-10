/**
 * Contrat commun des sources d'import (Mihomo aujourd'hui ; Fribbels / Reliquary Archiver demain).
 * Un adaptateur reçoit une donnée NON FIABLE (`unknown`), la valide, et ne renvoie que des
 * `CharacterState` déjà conformes au schéma de stockage. Il ne touche jamais au store.
 */
import type { CharacterState } from '../domain/types';

export interface ImportSkip {
  id: string;
  reason: string;
}

export interface ImportResult {
  source: string;
  characters: CharacterState[];
  skipped: ImportSkip[];
  /** Avertissements non bloquants (ex. relique non 5★ ignorée). */
  warnings: string[];
  player?: { uid: string; nickname: string; level?: number };
}

export interface ImportAdapter {
  readonly id: string;
  readonly label: string;
  parse(input: unknown, now?: Date): ImportResult;
}

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

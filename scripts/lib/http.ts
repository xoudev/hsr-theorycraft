/**
 * Téléchargement HTTP défensif pour les scripts de synchronisation :
 *  - allowlist d'hôtes (le script ne peut pas être détourné vers un autre domaine) ;
 *  - timeout, taille max, retries avec backoff exponentiel ;
 *  - empreinte SHA-256 du contenu brut pour la traçabilité (meta.json).
 */
import { createHash } from 'node:crypto';

const ALLOWED_HOSTS = new Set(['raw.githubusercontent.com']);
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BYTES = 15 * 1024 * 1024;

export interface FetchedResource {
  url: string;
  bytes: number;
  sha256: string;
  body: Buffer;
}

export class FetchError extends Error {
  constructor(
    message: string,
    readonly url: string,
  ) {
    super(message);
    this.name = 'FetchError';
  }
}

function assertAllowed(url: string): void {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) {
    throw new FetchError(`Hôte non autorisé : ${u.hostname}`, url);
  }
}

async function once(url: string, timeoutMs: number, maxBytes: number): Promise<Buffer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: 'error' });
    if (!res.ok) throw new FetchError(`HTTP ${res.status}`, url);
    const declared = Number(res.headers.get('content-length') ?? '0');
    if (declared > maxBytes) throw new FetchError(`Réponse trop volumineuse (${declared} o)`, url);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) throw new FetchError(`Réponse trop volumineuse (${buf.byteLength} o)`, url);
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchResource(
  url: string,
  { retries = 3, timeoutMs = DEFAULT_TIMEOUT_MS, maxBytes = DEFAULT_MAX_BYTES } = {},
): Promise<FetchedResource> {
  assertAllowed(url);
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const body = await once(url, timeoutMs, maxBytes);
      return { url, body, bytes: body.byteLength, sha256: createHash('sha256').update(body).digest('hex') };
    } catch (err) {
      lastErr = err;
      // Pas de retry sur un 404 : la ressource n'existe pas.
      if (err instanceof FetchError && err.message === 'HTTP 404') break;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
  const reason = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new FetchError(`Échec du téléchargement après ${retries + 1} tentative(s) : ${reason}`, url);
}

export function parseJson(res: FetchedResource): unknown {
  try {
    return JSON.parse(res.body.toString('utf8')) as unknown;
  } catch {
    throw new FetchError('JSON invalide', res.url);
  }
}

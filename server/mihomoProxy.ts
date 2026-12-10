/**
 * Proxy local (dev + preview) vers l'API publique Mihomo.
 *
 * Pourquoi un middleware plutôt que `server.proxy` ?
 *  - On n'expose qu'UNE route en lecture seule, avec un UID validé par regex :
 *    impossible d'utiliser ce proxy comme relais ouvert (SSRF) vers un autre chemin/hôte.
 *  - Aucun header du navigateur (cookies, etc.) n'est transmis à l'amont.
 *  - Timeout + taille de réponse bornés (anti-DoS local).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

export const MIHOMO_UPSTREAM = 'https://api.mihomo.me';
export const MIHOMO_LOCAL_PREFIX = '/api/mihomo';
const ALLOWED_LANGS = new Set(['fr', 'en']);
const UPSTREAM_TIMEOUT_MS = 15_000;
const MAX_BODY_BYTES = 5 * 1024 * 1024;

export type ProxyTarget = { ok: true; url: string } | { ok: false; status: number; message: string };

/** Valide la requête entrante et construit l'URL amont. Fonction pure (testée). */
export function resolveMihomoTarget(method: string | undefined, rawUrl: string | undefined): ProxyTarget {
  if (method !== 'GET') return { ok: false, status: 405, message: 'Méthode non autorisée' };
  if (!rawUrl) return { ok: false, status: 400, message: 'URL manquante' };
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, 'http://localhost');
  } catch {
    return { ok: false, status: 400, message: 'URL invalide' };
  }
  // Refuse les URL « protocol-relative » (//hote/...) : seule une route locale est acceptée.
  if (!rawUrl.startsWith('/') || rawUrl.startsWith('//') || parsed.origin !== 'http://localhost') {
    return { ok: false, status: 404, message: 'Route inconnue' };
  }
  const match = /^\/sr_info_parsed\/(\d{9,10})$/.exec(parsed.pathname);
  if (!match) return { ok: false, status: 404, message: 'Route inconnue' };
  const lang = parsed.searchParams.get('lang') ?? 'fr';
  if (!ALLOWED_LANGS.has(lang)) return { ok: false, status: 400, message: 'Langue non supportée' };
  return { ok: true, url: `${MIHOMO_UPSTREAM}/sr_info_parsed/${match[1]}?lang=${lang}` };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const target = resolveMihomoTarget(req.method, req.url);
  if (!target.ok) {
    sendJson(res, target.status, { error: target.message });
    return;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(target.url, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'hsr-theorycraft-local/0.1' },
      signal: controller.signal,
      redirect: 'error',
    });
    const declared = Number(upstream.headers.get('content-length') ?? '0');
    if (declared > MAX_BODY_BYTES) {
      sendJson(res, 502, { error: 'Réponse amont trop volumineuse' });
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.byteLength > MAX_BODY_BYTES) {
      sendJson(res, 502, { error: 'Réponse amont trop volumineuse' });
      return;
    }
    res.statusCode = upstream.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(buf);
  } catch (err) {
    // Log serveur détaillé, message client générique (pas de fuite de stack).
    console.error('[mihomo-proxy] échec amont :', err instanceof Error ? err.message : err);
    const aborted = err instanceof Error && err.name === 'AbortError';
    sendJson(res, aborted ? 504 : 502, { error: aborted ? 'Délai amont dépassé' : 'API Mihomo injoignable' });
  } finally {
    clearTimeout(timer);
  }
}

export function mihomoProxyPlugin(): Plugin {
  const mount = (register: (path: string, fn: (req: IncomingMessage, res: ServerResponse) => void) => void) =>
    register(MIHOMO_LOCAL_PREFIX, (req, res) => {
      void handle(req, res);
    });
  return {
    name: 'hsr-mihomo-proxy',
    configureServer(server) {
      mount(server.middlewares.use.bind(server.middlewares));
    },
    configurePreviewServer(server) {
      mount(server.middlewares.use.bind(server.middlewares));
    },
  };
}

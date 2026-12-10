import { describe, expect, it } from 'vitest';
import { resolveMihomoTarget } from './mihomoProxy';

describe('proxy Mihomo (anti-SSRF)', () => {
  it('construit l\'URL amont pour un UID valide', () => {
    expect(resolveMihomoTarget('GET', '/sr_info_parsed/700638156?lang=fr')).toEqual({ ok: true, url: 'https://api.mihomo.me/sr_info_parsed/700638156?lang=fr' });
  });
  it.each([
    ['POST', '/sr_info_parsed/700638156', 405],
    ['GET', '/sr_info_parsed/abc', 404],
    ['GET', '/sr_info_parsed/700638156/../../admin', 404],
    ['GET', '//evil.example.com/sr_info_parsed/700638156', 404],
    ['GET', '/sr_info/700638156', 404],
    ['GET', '/sr_info_parsed/700638156?lang=xx', 400],
  ])('%s %s -> %i', (method, url, status) => {
    const r = resolveMihomoTarget(method, url);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(status);
  });
});

/**
 * Garde-fous « zéro hallucination » : chaque ID référencé dans la couche vérifiée doit exister
 * dans les données officielles générées, avec le bon type.
 */
import { describe, expect, it } from 'vitest';
import { BOX_PROFILES, countBoxCharacters } from '../box';
import { characters, communityScoring, lightCones, mainStatPool, relicSets } from '../gameData';
import { VERIFIED_BUILDS } from '../verified-builds';
import { TEAMS } from '../teams';

describe('box', () => {
  it('49 personnages, 51 profils (Pionnier ×3 Voies)', () => {
    expect(countBoxCharacters()).toBe(49);
    expect(BOX_PROFILES).toHaveLength(51);
  });
  it('27 personnages 5★ et 22 personnages 4★', () => {
    const nonTb = BOX_PROFILES.filter((p) => !p.group);
    expect(nonTb.filter((p) => characters[p.id]?.rarity === 5)).toHaveLength(26);
    expect(nonTb.filter((p) => characters[p.id]?.rarity === 4)).toHaveLength(22);
  });
  it('chaque profil existe dans les données et a des poids communautaires', () => {
    for (const p of BOX_PROFILES) {
      expect(characters[p.id], p.id).toBeDefined();
      expect(communityScoring[p.id], p.id).toBeDefined();
    }
  });
  it('pas de doublon', () => {
    expect(new Set(BOX_PROFILES.map((p) => p.id)).size).toBe(BOX_PROFILES.length);
  });
});

describe('builds vérifiés', () => {
  it('18 builds, tous dans la box', () => {
    expect(VERIFIED_BUILDS).toHaveLength(18);
    const box = new Set(BOX_PROFILES.map((p) => p.id));
    for (const b of VERIFIED_BUILDS) expect(box.has(b.profileId), b.profileId).toBe(true);
  });
  it('chaque set existe et est du bon type (caverne vs planaire)', () => {
    for (const b of VERIFIED_BUILDS) {
      for (const o of b.setOptions) {
        for (const c of o.cavern) for (const id of c.anyOf) expect(relicSets[id]?.kind, `${b.profileId} ${id}`).toBe('cavern');
        for (const id of o.planar) expect(relicSets[id]?.kind, `${b.profileId} ${id}`).toBe('planar');
      }
    }
  });
  it('chaque cône existe', () => {
    for (const b of VERIFIED_BUILDS) for (const l of b.lightCones) expect(lightCones[l.id], `${b.profileId} ${l.id}`).toBeDefined();
  });
  it('chaque main stat est possible sur son emplacement', () => {
    for (const b of VERIFIED_BUILDS) {
      for (const [slot, stats] of Object.entries(b.mainStats)) {
        const pool = mainStatPool(slot as 'BODY');
        for (const s of stats ?? []) expect(pool, `${b.profileId} ${slot} ${s}`).toContain(s);
      }
    }
  });
  it('les équipes ne référencent que des profils de la box', () => {
    const box = new Set(BOX_PROFILES.map((p) => p.id));
    for (const t of TEAMS) for (const id of [...t.core, ...t.sustainCandidates]) expect(box.has(id), id).toBe(true);
  });
});

describe('données de démo', () => {
  it('chaque pièce de démo est une pièce possible dans le jeu, et les persos passent le schéma de stockage', async () => {
    const { buildDemoCharacters } = await import('../../store/demo');
    const { CharacterStateSchema } = await import('../../store/schemas');
    const { relicInputErrors } = await import('../../engine/relicScorer');
    const { ROLL_TABLE } = await import('../gameData');
    for (const c of buildDemoCharacters('2026-12-10T00:00:00.000Z')) {
      expect(CharacterStateSchema.safeParse(c).success).toBe(true);
      for (const r of Object.values(c.relics)) expect(relicInputErrors(r, ROLL_TABLE, mainStatPool), `${c.profileId} ${r.slot}`).toEqual([]);
    }
  });
});

describe('sets de l’optimiseur Fribbels (fribbels-sets.json)', () => {
  it('source tracée, chaque set existe et est du bon type', async () => {
    const { fribbelsSets, relicSets, characters } = await import('../gameData');
    expect(fribbelsSets.source?.commit).toMatch(/^[0-9a-f]{40}$/);
    for (const [id, e] of Object.entries(fribbelsSets.characters)) {
      expect(characters[id], id).toBeDefined();
      for (const s of e.cavern.flat()) expect(relicSets[s]?.kind, `${id} ${s}`).toBe('cavern');
      for (const s of e.planar) expect(relicSets[s]?.kind, `${id} ${s}`).toBe('planar');
    }
  });
});

/**
 * npm run export-desktop-golden
 *
 * Fixtures de parité pour le moteur Rust de l'appli de bureau : le moteur TypeScript (référence testée)
 * calcule des résultats sur la démo et sur des pièces construites, et les écrit dans
 * desktop/core/tests/golden/. Les tests Rust doivent retrouver exactement les mêmes chaînes et les
 * mêmes nombres (à 1e-9 près). Aucun accès réseau ; écriture atomique.
 */
import { rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCOUNT } from '../src/data/box';
import { BOX, ROLL_TABLE, getRelicSet, mainStatPool, relicPieces } from '../src/data/gameData';
import { TEAMS } from '../src/data/teams';
import { RELIC_SLOTS, SUBSTAT_KEYS, type RelicSlot } from '../src/domain/stats';
import type { CharacterState, CustomBuildOverride, Relic } from '../src/domain/types';
import { RESOLVER_SOURCES, resolveAll } from '../src/engine/boxBuilds';
import { resolveBuild } from '../src/engine/buildResolver';
import { diagnoseDrop } from '../src/engine/crossBox';
import { rankFarmTargets } from '../src/engine/farmPlanner';
import { analyzeCharacter } from '../src/engine/gapAnalysis';
import { DEFAULT_VERDICT_THRESHOLDS, relicInputErrors, scoreRelic, targetFromBuild } from '../src/engine/relicScorer';
import { rankTeamCombos, type PlannerMemberInfo } from '../src/engine/teamPlanner';
import { createMihomoAdapter } from '../src/import/mihomoAdapter';
import { mergeImport } from '../src/import/merge';
import { buildDemoCharacters } from '../src/store/demo';
import type { AccountState } from '../src/store/schemas';
import { normalize } from '../src/ui/search';
import { fmtStatValue } from '../src/ui/format';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'desktop/core/tests/golden');
const NOW = '2026-01-02T03:04:05.000Z';

// Mêmes définitions que l'app (useDerived.setName, AccountStore.emptyAccount), recopiées ici parce que ces
// modules sont des .tsx (React) que la configuration TypeScript des scripts ne compile pas.
const setName = (id: string): string => getRelicSet(id)?.name ?? `Set ${id}`;
const emptyAccount = (): AccountState => ({
  version: 1,
  uid: ACCOUNT.uid,
  characters: {},
  customBuilds: {},
  settings: { verdictThresholds: { transition: 40, solid: 65, godRoll: 85 }, crossBoxIncludeUnknownSets: true },
});

async function writeJson(name: string, data: unknown): Promise<void> {
  const out = join(OUT_DIR, name);
  const tmp = `${out}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data)}\n`, 'utf8');
  await rename(tmp, out);
  console.log(`Écrit : ${out}`);
}

// ---------------------------------------------------------------- Builds
const CUSTOM: Record<string, CustomBuildOverride> = {
  '1407': {
    weights: { SpeedDelta: 0.5, CriticalChanceBase: 1 },
    mainStats: { FOOT: ['SpeedDelta'], OBJECT: [] },
    cavernSets: ['102', '124'],
    thresholds: [{ stat: 'spd', min: 120, context: 'oc', blocking: true }],
    prydwenSlug: 'castorice-custom',
    updatedAt: NOW,
  },
  '1101': { planarSets: ['302'], updatedAt: NOW },
  '1102': { updatedAt: NOW },
};
const baseBuilds = resolveAll({});
const customBuilds = resolveAll(CUSTOM);

// ---------------------------------------------------------------- Pièces
const demo = buildDemoCharacters(NOW);
const demoRelics: Relic[] = demo.flatMap((c) => RELIC_SLOTS.flatMap((s) => (c.relics[s] ? [c.relics[s] as Relic] : [])));

/** Pièces construites (déterministes) pour couvrir projection, 3 lignes, main stats variées. */
function syntheticRelics(): Relic[] {
  const out: Relic[] = [];
  const sets = ['102', '124', '122', '302', '319', '322'];
  let i = 0;
  for (const slot of RELIC_SLOTS) {
    for (const main of mainStatPool(slot)) {
      const pool = SUBSTAT_KEYS.filter((k) => k !== main);
      const pick = (n: number) => pool[(i * 5 + n * 3) % pool.length] as (typeof SUBSTAT_KEYS)[number];
      const lines = [...new Set([pick(0), pick(1), pick(2), pick(3)])];
      const level = [0, 3, 6, 9, 12, 15][i % 6] as number;
      const count = i % 3 === 0 ? 3 : 4;
      const subs = lines.slice(0, count).map((stat, n) => {
        const r = ROLL_TABLE[stat];
        const v = n === 0 ? r.high * (1 + Math.floor(level / 3)) : n === 1 ? r.mid : r.low;
        return { stat, value: Math.round(v * 1000) / 1000 };
      });
      const planar = slot === 'NECK' || slot === 'OBJECT';
      const setId = planar ? (sets[3 + (i % 3)] as string) : (sets[i % 3] as string);
      out.push({ setId, slot, level, main, subs });
      i++;
    }
  }
  return out;
}
const synth = syntheticRelics();
const allRelics = [...demoRelics, ...synth];

const scores = allRelics.flatMap((relic, ri) =>
  baseBuilds.map((b) => ({ relic: ri, profileId: b.profileId, score: scoreRelic(relic, targetFromBuild(b, relic.setId), ROLL_TABLE, DEFAULT_VERDICT_THRESHOLDS) })),
);
const strict = { transition: 50, solid: 70, godRoll: 90 };
const scoresStrict = allRelics.map((relic, ri) => ({ relic: ri, score: scoreRelic(relic, targetFromBuild(baseBuilds[3]!, relic.setId), ROLL_TABLE, strict) }));

const invalid: Relic[] = [
  { setId: '124', slot: 'HEAD', level: 16, main: 'AttackDelta', subs: [{ stat: 'HPDelta', value: 10 }] },
  { setId: '124', slot: 'BODY', level: 3, main: 'CriticalDamageBase', subs: [
    { stat: 'CriticalDamageBase', value: 5.184 },
    { stat: 'SpeedDelta', value: 99 },
    { stat: 'SpeedDelta', value: 2.3 },
    { stat: 'HPAddedRatio', value: -1 },
    { stat: 'DefenceAddedRatio', value: 4.32 },
  ] },
  { setId: '124', slot: 'FOOT', level: 0, main: 'SpeedDelta', subs: [
    { stat: 'CriticalChanceBase', value: 6.48 },
    { stat: 'CriticalDamageBase', value: 12.96 },
    { stat: 'HPAddedRatio', value: 8.64 },
  ] },
];
const inputErrors = [...allRelics, ...invalid].map((r) => relicInputErrors(r, ROLL_TABLE, mainStatPool));

// ---------------------------------------------------------------- Rapports
const byProfile = new Map(demo.map((c) => [c.profileId, c]));
const transplant = (c: CharacterState, profileId: string): CharacterState => ({ ...c, profileId });
const extraStates: CharacterState[] = ['1401', '1301', '8008', '1303', '1309', '1506', '1005', '1308'].flatMap((id, n) => {
  const src = demo[n % demo.length] as CharacterState;
  const c = transplant(src, id);
  // Traces et stats variées pour exercer paliers et traces.
  c.traces = { basic: 6, skill: 8, ultimate: 10, talent: 7, memoSkill: 4, memoTalent: 10 };
  c.stats = { ...c.stats, spd: 134 + n * 7, breakEffect: 90 + n * 20, critRate: 55 + n * 4, critDmg: 150 + n * 12, hp: 5000 + n * 900, atk: 2500 + n * 200 };
  if (n % 2 === 0) c.activeSetOption = 'fribbels-does-not-exist';
  if (n === 3) {
    const relics = { ...c.relics };
    delete relics.NECK;
    c.relics = relics;
  }
  return [c];
});
const reports = [
  ...baseBuilds.map((b) => ({ profileId: b.profileId, state: null as CharacterState | null, report: analyzeCharacter(b, undefined, ROLL_TABLE, setName) })),
  ...baseBuilds.flatMap((b) => {
    const s = byProfile.get(b.profileId);
    return s ? [{ profileId: b.profileId, state: s, report: analyzeCharacter(b, s, ROLL_TABLE, setName) }] : [];
  }),
  ...extraStates.map((s) => {
    const b = baseBuilds.find((x) => x.profileId === s.profileId)!;
    return { profileId: s.profileId, state: s, report: analyzeCharacter(b, s, ROLL_TABLE, setName, strict) };
  }),
  ...customBuilds.filter((b) => CUSTOM[b.profileId]).map((b) => {
    const s = byProfile.get(b.profileId) ?? null;
    return { profileId: b.profileId, state: s, custom: true, report: analyzeCharacter(b, s ?? undefined, ROLL_TABLE, setName) };
  }),
];

// ---------------------------------------------------------------- Farm, équipes, testeur
const states: Record<string, CharacterState> = Object.fromEntries([...demo, ...extraStates].map((c) => [c.profileId, c]));
const reportOf = (id: string) => {
  const b = baseBuilds.find((x) => x.profileId === id)!;
  return analyzeCharacter(b, states[id], ROLL_TABLE, setName);
};
const farm = rankFarmTargets(Object.keys(states).map((id) => ({ build: baseBuilds.find((b) => b.profileId === id)!, state: states[id], report: reportOf(id) })));
const info = (id: string): PlannerMemberInfo => {
  const b = baseBuilds.find((x) => x.profileId === id);
  const cone = states[id]?.lightCone?.id;
  return {
    ...(b?.role ? { role: b.role } : {}),
    lightCones: b?.lightCones ?? [],
    ...(cone ? { equippedConeId: cone } : {}),
    completion: states[id] ? reportOf(id).completion.overall : null,
  };
};
const combos = rankTeamCombos(TEAMS, 3, info);
const combos2 = rankTeamCombos(TEAMS, 2, () => ({ lightCones: [], completion: null }));

const targets: (string | undefined)[] = [undefined, '1407', '1401', '1309', '8008', '1102'];
const drops = allRelics.flatMap((relic, ri) =>
  targets.map((t) => ({
    relic: ri,
    target: t ?? null,
    diag: diagnoseDrop(relic, t ? baseBuilds.find((b) => b.profileId === t) : undefined, baseBuilds, ROLL_TABLE, { includeUnknownSets: ri % 2 === 0, activeOptions: { '1407': 'poet' } }),
  })),
);

// ---------------------------------------------------------------- Import Mihomo + fusion
const adapter = createMihomoAdapter((id) => relicPieces[id]?.slot as RelicSlot | undefined);
const mihomoFixture = {
  player: { uid: '700638156', nickname: 'Xou_', level: 70 },
  characters: [
    {
      id: '1407', level: 80, rank: 0,
      light_cone: { id: '23040', rank: 1, level: 80 },
      relics: [
        { id: '61241', set_id: '124', level: 15, rarity: 5, main_affix: { type: 'HPDelta', value: 705.6 }, sub_affix: [
          { type: 'CriticalDamageBase', value: 0.1296 }, { type: 'CriticalChanceBase', value: 0.0648 },
          { type: 'SpeedDelta', value: 2.3 }, { type: 'HPAddedRatio', value: 0.0432 }, { type: 'Unknown', value: 1 } ] },
        { id: 51241, set_id: 124, level: 12, rarity: 4, main_affix: { type: 'HPDelta', value: 1 }, sub_affix: [] },
        { id: '99999', set_id: '124', level: 22, rarity: 5, main_affix: { type: 'AttackDelta', value: 1 } },
        { id: '61243', set_id: '124', level: 15, rarity: 5, main_affix: { type: 'NotAStat', value: 1 }, sub_affix: [] },
      ],
      attributes: [{ field: 'hp', value: 1630, percent: false }, { field: 'spd', value: 95 }, { field: 'crit_rate', value: 0.05, percent: true }],
      additions: [{ field: 'hp', value: 6000 }, { field: 'crit_rate', value: 0.6, percent: true }, { field: 'elation_dmg', value: 0.123 }],
      skills: [
        { id: '140701', level: 1, type: 'Normal' }, { id: '140702', level: 9, type: 'BPSkill' }, { id: '140703', level: 10, type: 'Ultra' },
        { id: '140704', level: 10, type: 'Talent' }, { id: '140705', level: 6, type: 'Servant' }, { id: '140706', level: 5, type: 'ServantPassive' },
        { id: '140707', level: 3, type: 'Normal' }, { id: '140708', level: 2 },
      ],
    },
    { id: '8007', level: 70, rank: 6, relics: [], attributes: [{ field: 'spd', value: 161.2 }], skills: [{ id: '1', level: 4, type: 'ElationSkill' }] },
    { id: '1310', level: 80, relics: [] },
    { nope: true },
    { id: '1102', level: 200, relics: [] },
  ],
};
const mihomo = adapter.parse(mihomoFixture, new Date(NOW));
const before = emptyAccount();
before.characters['1407'] = { ...demo[0]!, traces: { basic: 2, elationSkill: 1 }, activeSetOption: 'poet' };
const merged = mergeImport(before, mihomo, new Date(NOW));

// ---------------------------------------------------------------- Formats
const fmt = (['CriticalChanceBase', 'SpeedDelta', 'HPDelta', 'AttackDelta', 'IceAddedRatio'] as const).flatMap((stat) =>
  [0, 0.25, 0.05, 1.15, 2.5, 12.5, 6.48, 17.496, 42.3381, 100.95, 2.35].map((value) => ({ stat, value, text: fmtStatValue(stat, value) })),
);
const search = ['Achéron', 'Dan Heng • Imbibitor Lunae', 'Pionnier (Allégresse)', 'ÉLÉONORE', 'Aiôn ★ Aha'].map((s) => ({ input: s, normalized: normalize(s) }));

async function main(): Promise<void> {
  await writeJson('builds.json', { base: baseBuilds, custom: customBuilds, customInput: CUSTOM, single1407: resolveBuild('1407', CUSTOM['1407'], RESOLVER_SOURCES) });
  await writeJson('scores.json', { rollTable: ROLL_TABLE, relics: allRelics, scores, scoresStrict, invalid, inputErrors, strict });
  await writeJson('reports.json', { now: NOW, demo, extraStates, reports });
  await writeJson('planning.json', { farm, combos, combos2, drops, targets: targets.map((t) => t ?? null) });
  await writeJson('imports.json', { now: NOW, mihomoFixture, mihomo, before, merged, fmt, search, box: BOX.map((b) => b.id) });
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});

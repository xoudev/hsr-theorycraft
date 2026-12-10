/**
 * Adaptateur Mihomo `sr_info_parsed` (vitrine en jeu, 8 personnages max).
 *
 * Le schéma est volontairement LÂCHE en lecture (looseObject) et STRICT en sortie :
 * seuls les champs utiles sont lus, puis le résultat repasse par CharacterStateSchema.
 * Les valeurs en % de l'API sont des fractions (0.0648) -> converties en unités d'affichage (6.48).
 */
import { z } from 'zod';
import { CHAR_STAT_META, isRelicStatKey, isSubstatKey, PERCENT_STATS, RELIC_SLOTS, type CharStatKey, type RelicSlot } from '../domain/stats';
import type { CharacterState, Relic, TraceKey } from '../domain/types';
import { resolveBoxProfileId } from '../data/box';
import { CharacterStateSchema } from '../store/schemas';
import { ImportError, type ImportAdapter, type ImportResult } from './ImportAdapter';

const Affix = z.looseObject({ type: z.string(), value: z.number() });
const Relic = z.looseObject({
  id: z.coerce.string(),
  set_id: z.coerce.string(),
  level: z.number(),
  rarity: z.number(),
  main_affix: Affix,
  sub_affix: z.array(Affix).default([]),
});
const Stat = z.looseObject({ field: z.string(), value: z.number(), percent: z.boolean().optional() });
const Skill = z.looseObject({ id: z.coerce.string(), level: z.number(), type: z.string().optional() });
const Character = z.looseObject({
  id: z.coerce.string(),
  level: z.number().optional(),
  rank: z.number().optional(),
  light_cone: z.looseObject({ id: z.coerce.string(), rank: z.number(), level: z.number().optional() }).nullable().optional(),
  relics: z.array(Relic).default([]),
  attributes: z.array(Stat).default([]),
  additions: z.array(Stat).default([]),
  skills: z.array(Skill).default([]),
});
const Response = z.looseObject({
  player: z.looseObject({ uid: z.coerce.string(), nickname: z.string(), level: z.number().optional() }),
  characters: z.array(z.unknown()),
});

/** Champs `field` de l'API -> stats de personnage. */
const FIELD_MAP: Record<string, CharStatKey> = {
  hp: 'hp',
  atk: 'atk',
  def: 'def',
  spd: 'spd',
  crit_rate: 'critRate',
  crit_dmg: 'critDmg',
  break_dmg: 'breakEffect',
  effect_hit: 'effectHit',
  effect_res: 'effectRes',
  sp_rate: 'energyRegen',
  heal_rate: 'healBoost',
};
function mapField(field: string): CharStatKey | undefined {
  return FIELD_MAP[field] ?? (/elation/i.test(field) ? 'elation' : undefined);
}

/** Types de compétence de l'API -> traces. Types inconnus ignorés (saisie manuelle possible). */
export function mapSkillType(type: string | undefined): TraceKey | undefined {
  if (!type) return undefined;
  const t = type.toLowerCase();
  if (t === 'normal') return 'basic';
  if (t === 'bpskill') return 'skill';
  if (t === 'ultra') return 'ultimate';
  if (t === 'talent') return 'talent';
  if (/servant|memosprite/.test(t)) return /talent|passive/.test(t) ? 'memoTalent' : 'memoSkill';
  if (/elation/.test(t)) return 'elationSkill';
  return undefined;
}

export function slotFromRelicId(id: string, lookup: (id: string) => RelicSlot | undefined): RelicSlot | undefined {
  const known = lookup(id);
  if (known) return known;
  // Repli : le dernier chiffre de l'ID d'une pièce 5★ code l'emplacement (1..6).
  const idx = Number(id.slice(-1)) - 1;
  return RELIC_SLOTS[idx];
}

const toDisplay = (stat: string, v: number) => (isRelicStatKey(stat) && PERCENT_STATS.has(stat) ? v * 100 : v);
const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

export function createMihomoAdapter(relicSlotLookup: (id: string) => RelicSlot | undefined): ImportAdapter {
  return {
    id: 'mihomo',
    label: 'Vitrine en jeu (API Mihomo)',
    parse(input: unknown, now = new Date()): ImportResult {
      const parsed = Response.safeParse(input);
      if (!parsed.success) throw new ImportError('Réponse Mihomo invalide : champs « player » / « characters » introuvables.');
      const result: ImportResult = {
        source: 'mihomo',
        characters: [],
        skipped: [],
        warnings: [],
        player: { uid: parsed.data.player.uid, nickname: parsed.data.player.nickname, ...(parsed.data.player.level ? { level: parsed.data.player.level } : {}) },
      };

      for (const rawChar of parsed.data.characters.slice(0, 20)) {
        const c = Character.safeParse(rawChar);
        if (!c.success) {
          result.skipped.push({ id: '?', reason: 'Personnage illisible' });
          continue;
        }
        const ch = c.data;
        const profileId = resolveBoxProfileId(ch.id);
        if (!profileId) {
          result.skipped.push({ id: ch.id, reason: 'Hors de la box déclarée (non importé)' });
          continue;
        }

        const relics: Partial<Record<RelicSlot, Relic>> = {};
        for (const r of ch.relics) {
          if (r.rarity !== 5) {
            result.warnings.push(`${ch.id} : relique ${r.id} ignorée (rareté ${r.rarity}).`);
            continue;
          }
          const slot = slotFromRelicId(r.id, relicSlotLookup);
          if (!slot || !isRelicStatKey(r.main_affix.type)) {
            result.warnings.push(`${ch.id} : relique ${r.id} ignorée (emplacement ou main stat inconnus).`);
            continue;
          }
          const subs = r.sub_affix
            .filter((s) => isSubstatKey(s.type))
            .slice(0, 4)
            .map((s) => ({ stat: s.type as Relic['subs'][number]['stat'], value: round(toDisplay(s.type, s.value)) }));
          relics[slot] = { setId: r.set_id, slot, level: Math.min(15, Math.max(0, Math.trunc(r.level))), main: r.main_affix.type, subs };
        }

        const totals: Partial<Record<CharStatKey, number>> = {};
        for (const s of [...ch.attributes, ...ch.additions]) {
          const key = mapField(s.field);
          if (!key) continue;
          const v = CHAR_STAT_META[key].percent ? s.value * 100 : s.value;
          totals[key] = round((totals[key] ?? 0) + v, 2);
        }

        const traces: Partial<Record<TraceKey, number>> = {};
        for (const sk of ch.skills) {
          const key = mapSkillType(sk.type);
          if (key && traces[key] === undefined) traces[key] = Math.trunc(sk.level);
        }

        const candidate: CharacterState = {
          profileId,
          ...(ch.level ? { level: ch.level } : {}),
          ...(ch.rank !== undefined ? { eidolon: ch.rank } : {}),
          ...(ch.light_cone ? { lightCone: { id: ch.light_cone.id, superimposition: ch.light_cone.rank, ...(ch.light_cone.level ? { level: ch.light_cone.level } : {}) } } : {}),
          relics,
          stats: totals,
          traces,
          source: 'mihomo',
          updatedAt: now.toISOString(),
        };
        const valid = CharacterStateSchema.safeParse(candidate);
        if (valid.success) result.characters.push(valid.data as CharacterState);
        else result.skipped.push({ id: ch.id, reason: `Données hors bornes : ${valid.error.issues[0]?.path.join('.') ?? ''}` });
      }
      return result;
    },
  };
}

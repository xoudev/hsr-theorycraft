import { describe, expect, it } from 'vitest';
import { ROLL_TABLE, getRelicSet } from '../../data/gameData';
import type { CharacterState } from '../../domain/types';
import { resolveAll } from '../boxBuilds';
import { analyzeCharacter, checkSetOption, checkThreshold, formatThreshold } from '../gapAnalysis';

const builds = resolveAll();
const get = (id: string) => builds.find((b) => b.profileId === id)!;
const setName = (id: string) => getRelicSet(id)?.name ?? id;

describe('détecteur de paliers', () => {
  it('min : VIT 148/160 (-12)', () => {
    const c = checkThreshold({ stat: 'spd', min: 160, context: 'oc' }, 148);
    expect(c.status).toBe('fail');
    expect(c.delta).toBe(-12);
    expect(formatThreshold(c)).toBe('VIT 148/160 (-12)');
    expect(c.progress).toBeCloseTo(148 / 160);
  });
  it('min atteint : delta positif', () => {
    const c = checkThreshold({ stat: 'spd', min: 160, context: 'oc' }, 161.2);
    expect(c.status).toBe('ok');
    expect(formatThreshold(c)).toBe('VIT 161.2/160 (+1.2)');
  });
  it('max strict : 95 VIT exactement = échec (STRICTEMENT < 95)', () => {
    expect(checkThreshold({ stat: 'spd', max: 95, strictMax: true, context: 'oc' }, 95).status).toBe('fail');
    expect(checkThreshold({ stat: 'spd', max: 95, strictMax: true, context: 'oc' }, 94.9).status).toBe('ok');
    expect(checkThreshold({ stat: 'spd', max: 95, context: 'oc' }, 95).status).toBe('ok');
  });
  it('fourchette TC 60–68 %', () => {
    const t = { stat: 'critRate', min: 60, max: 68, context: 'oc' } as const;
    expect(checkThreshold(t, 59).status).toBe('fail');
    expect(checkThreshold(t, 64).status).toBe('ok');
    expect(checkThreshold(t, 70).status).toBe('fail');
    expect(checkThreshold(t, 70).delta).toBe(2);
  });
  it('palier en combat : jamais évalué automatiquement', () => {
    expect(checkThreshold({ stat: 'breakEffect', min: 180, context: 'ic' }, 170).status).toBe('in-combat');
  });
  it('stat inconnue : statut unknown', () => {
    expect(checkThreshold({ stat: 'hp', min: 8000, context: 'oc' }, undefined).status).toBe('unknown');
  });
});

describe('sets équipés', () => {
  it('2p/2p du Pionnier Souvenir : Sacerdos + Oracle/Valkyrie + planaire', () => {
    const rmc = get('8008');
    const option = rmc.setOptions[0]!;
    const r = (setId: string) => ({ setId, slot: 'HEAD' as const, level: 15, main: 'HPDelta' as const, subs: [] });
    const ok = checkSetOption(option, {
      HEAD: r('121'),
      HAND: r('121'),
      BODY: r('125'),
      FOOT: r('125'),
      NECK: { ...r('323'), slot: 'NECK' },
      OBJECT: { ...r('323'), slot: 'OBJECT' },
    });
    expect(ok.satisfied).toBe(true);
    const ko = checkSetOption(option, { HEAD: r('121'), HAND: r('121'), BODY: r('121'), FOOT: r('124') });
    expect(ko.satisfied).toBe(false);
    expect(ko.missing.map((m) => m.setIds)).toContainEqual(['130', '125']);
  });
});

describe('analyse complète + To-Do priorisée', () => {
  it('Castorice à 96 VIT avec une sous-stat VIT : alertes bloquantes en tête', () => {
    const state: CharacterState = {
      profileId: '1407',
      relics: {
        HEAD: { setId: '124', slot: 'HEAD', level: 15, main: 'HPDelta', subs: [{ stat: 'SpeedDelta', value: 2.6 }] },
        BODY: { setId: '124', slot: 'BODY', level: 15, main: 'AttackAddedRatio', subs: [] },
      },
      stats: { spd: 96, hp: 8200, critRate: 64, critDmg: 190 },
      traces: { memoSkill: 8, memoTalent: 10, ultimate: 10 },
      source: 'manual',
      updatedAt: new Date().toISOString(),
    };
    const rep = analyzeCharacter(get('1407'), state, ROLL_TABLE, setName);
    expect(rep.status).toBe('ALERT');
    const kinds = rep.todo.map((t) => t.priority);
    expect(kinds).toEqual([...kinds].sort((a, b) => a - b));
    expect(rep.todo[0]?.kind).toBe('alert');
    expect(rep.alerts.some((a) => a.includes('VIT interdite'))).toBe(true);
    expect(rep.alerts.some((a) => a.includes('stat principale à changer'))).toBe(true);
    expect(rep.alerts.some((a) => a.includes('Stat indispensable non atteinte'))).toBe(true);
    // Trace P1 (mnémesprit 8 -> 10) en priorité 2 ; ATQ normale « keepLow » jamais listée.
    expect(rep.todo.find((t) => t.kind === 'trace')?.priority).toBe(2);
    expect(rep.todo.some((t) => t.message.includes('ATQ normale'))).toBe(false);
    expect(rep.todo.at(-1)?.kind).toBe('farm');
  });

  it('aucune donnée -> NO_DATA', () => {
    expect(analyzeCharacter(get('1401'), undefined, ROLL_TABLE, setName).status).toBe('NO_DATA');
  });
});

/**
 * Navigation TV : choix de la cible au focus spatial (pur, rectangles) et lecture de la manette (pure,
 * instantanés). Aucun navigateur ni manette réelle : les deux fonctions testées n'ont pas d'effet de bord.
 */
import { describe, expect, it } from 'vitest';
import { EMPTY_MEMORY, REPEAT_DELAY_MS, REPEAT_INTERVAL_MS, readActions, type PadSnapshot } from '../gamepad';
import { directionalScore, pickNext, type Box } from '../spatialNav';

const box = (left: number, top: number, w = 100, h = 100): Box => ({ left, top, right: left + w, bottom: top + h });

describe('focus spatial', () => {
  // Deux rangées de trois affiches, la seconde décalée vers la droite.
  const grid = [box(0, 0), box(120, 0), box(240, 0), box(60, 200), box(180, 200), box(300, 200)];

  it('reste dans la rangée vers la droite et s’arrête au bord', () => {
    expect(pickNext(grid[0]!, grid, 'right')).toBe(1);
    expect(pickNext(grid[2]!, grid.slice(0, 3), 'right')).toBe(-1);
  });
  it('descend vers l’élément le plus aligné de la rangée du dessous', () => {
    expect(pickNext(grid[1]!, grid, 'down')).toBe(3);
    expect(pickNext(grid[2]!, grid, 'down')).toBe(4);
  });
  it('ignore ce qui n’est pas dans la direction demandée', () => {
    expect(directionalScore(grid[1]!, grid[0]!, 'right')).toBeNull();
    expect(directionalScore(grid[0]!, grid[0]!, 'up')).toBeNull();
    expect(pickNext(grid[0]!, grid, 'up')).toBe(-1);
  });
  it('préfère un voisin aligné, même un peu plus loin, à un voisin décalé', () => {
    const from = box(0, 0);
    const aligned = box(300, 0);
    const offset = box(150, 400);
    expect(pickNext(from, [offset, aligned], 'right')).toBe(1);
  });
  it('ne prend pas pour « à droite » une case seulement au-dessus (reliques en arc)', () => {
    // Vitrine : la colonne de gauche est en arc, Mains est décalée vers la gauche sous Tête.
    const head = box(488, 205, 299, 139);
    const hand = box(440, 389, 299, 139);
    const neck = box(1101, 389, 299, 139);
    const foot = box(1053, 205, 299, 139);
    expect(directionalScore(hand, head, 'right')).toBeNull();
    expect(pickNext(hand, [head, neck, foot], 'right')).toBe(1);
    expect(pickNext(foot, [head, hand, neck], 'right')).toBe(-1);
  });
});

const pad = (pressed: number[] = [], axes: number[] = [0, 0]): PadSnapshot => ({
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })),
  axes,
});

describe('lecture de la manette', () => {
  it('un bouton déclenche une seule action à l’appui, pas tant qu’il reste enfoncé', () => {
    const first = readActions(EMPTY_MEMORY, pad([0]), 0);
    expect(first.actions).toEqual(['select']);
    expect(readActions(first.memory, pad([0]), 16).actions).toEqual([]);
    const released = readActions(first.memory, pad([]), 32);
    expect(readActions(released.memory, pad([0]), 48).actions).toEqual(['select']);
  });
  it('associe B, Y, LB / RB, LT / RT et Start à leurs actions', () => {
    expect(readActions(EMPTY_MEMORY, pad([1, 3, 4, 5, 6, 7, 9]), 0).actions).toEqual(['back', 'search', 'menuPrev', 'menuNext', 'itemPrev', 'itemNext', 'menu']);
  });
  it('une direction tenue se répète après un délai, puis à intervalle régulier', () => {
    let m = readActions(EMPTY_MEMORY, pad([15]), 0);
    expect(m.actions).toEqual(['right']);
    m = readActions(m.memory, pad([15]), REPEAT_DELAY_MS - 1);
    expect(m.actions).toEqual([]);
    m = readActions(m.memory, pad([15]), REPEAT_DELAY_MS);
    expect(m.actions).toEqual(['right']);
    m = readActions(m.memory, pad([15]), REPEAT_DELAY_MS + REPEAT_INTERVAL_MS);
    expect(m.actions).toEqual(['right']);
  });
  it('le stick gauche sert de croix, au-delà de la zone morte, sur l’axe dominant', () => {
    expect(readActions(EMPTY_MEMORY, pad([], [0.3, 0.2]), 0).actions).toEqual([]);
    expect(readActions(EMPTY_MEMORY, pad([], [0.2, -0.9]), 0).actions).toEqual(['up']);
    expect(readActions(EMPTY_MEMORY, pad([], [-0.8, 0.6]), 0).actions).toEqual(['left']);
  });
  it('changer de direction agit tout de suite, relâcher arrête la répétition', () => {
    const right = readActions(EMPTY_MEMORY, pad([15]), 0);
    expect(readActions(right.memory, pad([13]), 10).actions).toEqual(['down']);
    const released = readActions(right.memory, pad([]), 10);
    expect(released.memory.held).toBeNull();
    expect(readActions(released.memory, pad([]), 2000).actions).toEqual([]);
  });
  it('une gâchette analogique compte comme appuyée au-delà de la moitié de sa course', () => {
    const half: PadSnapshot = { buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: false, value: i === 7 ? 0.8 : 0 })), axes: [0, 0] };
    expect(readActions(EMPTY_MEMORY, half, 0).actions).toEqual(['itemNext']);
  });
});

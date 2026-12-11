import { describe, expect, it } from 'vitest';
import { contrastRatio, lineColor, luminance } from '../color';
import { flapGlyph, flapSchedule } from '../components/flap';

describe('couleurs de ligne (v7)', () => {
  it('calcule la luminance WCAG et refuse un format inconnu', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
    expect(luminance('#000000')).toBe(0);
    expect(luminance('rouge')).toBeNull();
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
  });

  it('éclaircit une couleur d’élément trop sombre jusqu’à 3:1 sur la nuit', () => {
    const quantum = lineColor('#1C29BA');
    expect(quantum).not.toBe('#1c29ba');
    expect(contrastRatio(quantum, '#100d0c')).toBeGreaterThanOrEqual(3);
  });

  it('garde une couleur déjà lisible et remplace une couleur invalide', () => {
    expect(lineColor('#47C7FD')).toBe('#47c7fd');
    expect(lineColor('#FFFFFF')).toBe('#ffffff');
    expect(contrastRatio(lineColor('pas une couleur'), '#100d0c')).toBeGreaterThanOrEqual(3);
  });
});

describe('palettes (v7)', () => {
  it('fait défiler un caractère de la même famille que la lettre visée', () => {
    const r = () => 0.5;
    expect(flapGlyph('7', r)).toMatch(/\d/);
    expect(flapGlyph('a', r)).toMatch(/[a-z]/);
    expect(flapGlyph('Q', r)).toMatch(/[A-Z]/);
    // Ponctuation et espaces : pas de défilement.
    expect(flapGlyph('%', r)).toBe('%');
    expect(flapGlyph(' ', r)).toBe(' ');
  });

  it('échelonne les lettres de gauche à droite et pose chacune après ses tours', () => {
    expect(flapSchedule(0)).toEqual({ start: 0, end: 6 });
    expect(flapSchedule(3, { delaySteps: 2, stagger: 1, spins: 4 })).toEqual({ start: 5, end: 9 });
  });
});

/**
 * Couleurs calculées (v7). Les couleurs d'élément viennent des données du jeu (labels.json) ; certaines
 * sont trop sombres pour se voir sur la nuit (Quantique #1C29BA). `lineColor` les éclaircit juste assez
 * pour qu'une ligne de métro reste lisible, sans changer de teinte.
 */
const HEX = /^#([0-9a-f]{6})$/i;
const FALLBACK = '#9aa2b5';

/** Luminance relative WCAG 2.x d'une couleur #rrggbb ; null si la couleur n'est pas au bon format. */
export function luminance(hex: string): number | null {
  const m = HEX.exec(hex.trim());
  if (!m?.[1]) return null;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (ch[0] ?? 0) + 0.7152 * (ch[1] ?? 0) + 0.0722 * (ch[2] ?? 0);
}

/** Rapport de contraste WCAG entre deux couleurs #rrggbb (1 à 21) ; null si l'une est invalide. */
export function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

function mixWithWhite(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Couleur de ligne pour un fond de nuit : la couleur d'origine si elle atteint `minRatio` de contraste
 * avec `bg` (3:1 par défaut, le seuil WCAG des éléments graphiques), sinon mélangée au blanc par pas de
 * 5 % jusqu'à l'atteindre. Couleur invalide : gris neutre.
 */
export function lineColor(hex: string, bg = '#100d0c', minRatio = 3): string {
  const base = HEX.test(hex.trim()) ? hex.trim().toLowerCase() : FALLBACK;
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const c = t === 0 ? base : mixWithWhite(base, t);
    if ((contrastRatio(c, bg) ?? 0) >= minRatio) return c;
  }
  return '#ffffff';
}

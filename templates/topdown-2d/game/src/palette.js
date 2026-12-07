// Colours derived from the settings, without any dependency (tested in assets-tools/test).

const parse = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) =>
  `#${rgb
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const mix = (a, b, t) => {
  const A = parse(a);
  const B = parse(b);
  return toHex(A.map((v, i) => v + (B[i] - v) * t));
};
const darken = (hex, amount) => mix(hex, '#000000', amount);

/**
 * Foliage colour of trees and of the border bushes: green on green ground, a darker shade of the
 * ground elsewhere (dry sand shrubs, not green bushes).
 * @param {string} grass ground colour (#rrggbb)
 * @returns {string}
 */
export function leafColor(grass) {
  const [r, g, b] = parse(grass);
  if (g >= r && g >= b) return darken(mix(grass, '#2e8b4a', 0.65), 0.05);
  return darken(grass, 0.3);
}

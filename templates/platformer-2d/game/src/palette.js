// Colours of the backdrop (sky and two rows of hills), derived from the two colour parameters.
// Pure functions without any import, so they can be tested with plain Node. The hills always stand
// out from the sky behind them, whatever the colours the child or the theme chose (GB-055).

const parse = (hex) => {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
};
const toHex = (rgb) =>
  '#' +
  rgb
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const mixColors = (a, b, t) => {
  const A = parse(a);
  const B = parse(b);
  return toHex(A.map((v, i) => v + (B[i] - v) * t));
};
const shadeColor = (hex, amount) =>
  amount >= 0 ? mixColors(hex, '#ffffff', amount) : mixColors(hex, '#000000', -amount);

/** Perceived brightness, 0 (black) to 1 (white). */
export function luminance(hex) {
  const [r, g, b] = parse(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** Moves `color` away from `ref` (darker over a light ref, lighter over a dark one) until the
 *  brightness differs by at least `min`. */
function separate(color, ref, min) {
  const dir = luminance(ref) >= 0.45 ? -1 : 1;
  let out = color;
  for (let k = 1; k <= 16 && Math.abs(luminance(out) - luminance(ref)) < min; k++) {
    out = shadeColor(color, dir * 0.05 * k);
  }
  return out;
}

/**
 * @param {string} sky colour of the sky
 * @param {string} ground colour of the ground (hills take its hue)
 * @param {string} visualStyle 'pixel-art' | 'cartoon' | 'hand-drawn'
 * @returns {{skyTop: string, skyMid: string, skyBottom: string, far: string, hill: string}}
 */
export function backdropColors(sky, ground, visualStyle) {
  // The horizon is lighter than the top, but not washed out (less so in pixel art).
  const skyBottom = shadeColor(sky, visualStyle === 'pixel-art' ? 0.18 : 0.3);
  // What the hills are seen against: the lower part of the sky.
  const behind = mixColors(sky, skyBottom, 0.6);
  return {
    skyTop: shadeColor(sky, -0.12),
    skyMid: sky,
    skyBottom,
    far: separate(mixColors(sky, ground, 0.45), behind, 0.09),
    hill: separate(mixColors(sky, ground, 0.8), behind, 0.2),
  };
}

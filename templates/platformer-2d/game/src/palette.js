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

/** Levels per colour channel of the pixel-art look (`PIXEL_ART_LEVELS` of templates/_shared/gb-style.js, which a test keeps equal). */
export const PIXEL_ART_LEVELS = 24;
/** Distance between two of those levels, in 8-bit values (not a whole number: the levels are rounded). */
export const PIXEL_ART_STEP = 255 / (PIXEL_ART_LEVELS - 1);

/** Size, in game pixels, of a "big pixel" of the pixel-art look (`addPixelate` in gb-style.js). */
export const PIXEL_ART_BLOCK = 3;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/**
 * Pixels of the sky gradient (RGBA, row by row). A smooth gradient over a dark colour only has a
 * few 8-bit levels, which shows as wide flat bands; an ordered (Bayer) dither spreads the steps so
 * the sky looks smooth in every theme (GB-055).
 * With `step` > 1 the colours are dithered between the levels of a coarse palette (multiples of
 * `step`): the pixel-art look (gb-style.js) squeezes the picture to PIXEL_ART_LEVELS levels per
 * channel, which would turn a smooth sky into wide bands with a ragged edge; a sky that is
 * already on those levels goes through unchanged. (With only 6 levels the dither itself was the
 * visible "band" of GB-073: the channels cross their levels at different heights, so for a stretch
 * the dots alternate between two clearly different hues, teal and blue; 24 levels keep them close.)
 * @param {number} w
 * @param {number} h
 * @param {{skyTop: string, skyMid: string, skyBottom: string}} c
 * @param {number} [step] distance between two levels of the palette (1 = every 8-bit level)
 * @returns {Uint8ClampedArray}
 */
export function skyPixels(w, h, c, step = 1) {
  const top = parse(c.skyTop);
  const mid = parse(c.skyMid);
  const bottom = parse(c.skyBottom);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const t = h > 1 ? y / (h - 1) : 0;
    const [from, to, k] = t < 0.7 ? [top, mid, t / 0.7] : [mid, bottom, (t - 0.7) / 0.3];
    const rgb = from.map((v, i) => v + (to[i] - v) * k);
    for (let x = 0; x < w; x++) {
      const threshold = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
      const o = (y * w + x) * 4;
      for (let i = 0; i < 3; i++)
        out[o + i] = Math.round(Math.floor(rgb[i] / step + threshold) * step);
      out[o + 3] = 255;
    }
  }
  return out;
}

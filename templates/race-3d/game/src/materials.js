// Material factory: the `visualStyle` parameter switches the whole look of the game.
//   low-poly   -> flat shaded facets
//   cartoon-3d -> smooth toon shading in a few flat bands of light, plus a dark outline
//                 (toon.js: inverted hull) on the solid objects
import * as THREE from 'three';

let toonGradient = null;

/**
 * Light bands of the toon look. MeshToonMaterial maps dot(normal, light) from -1..1 onto this
 * strip of 16 texels (0.125 of dot each) with no filtering, so equal neighbours make one flat
 * band: shade (dot < 0), then four steps up to full light at dot > 0.875. The toon sun is low
 * (see world.js) so the flat ground sits just under the 0.625 step: the slopes of the hills
 * visibly step between bands instead of staying in the top one.
 */
const BAND_STEPS = [
  [0, 0.45],
  [0.375, 0.62],
  [0.625, 0.8],
  [0.875, 1],
];
/** Band levels (16 values, never decreasing) of a list of [from dot, level] steps. */
function bandsOf(steps) {
  return Array.from({ length: 16 }, (_, i) => {
    const dot = -1 + (i + 0.5) / 8; // middle of the texel
    return steps.reduce((level, [from, value]) => (dot >= from ? value : level), steps[0][1]);
  });
}
export const TOON_BANDS = bandsOf([[-1, 0.45], ...BAND_STEPS]);

/**
 * Softer bands for the hero. The chase camera looks at the hero from behind and the sun is in
 * front of it, so its back always sits in the shade band: with the world bands it came out
 * dark and the steps were hard to read. A higher shade floor keeps its own colour readable.
 */
const HERO_BAND_STEPS = [
  [-1, 0.68],
  [0, 0.76],
  [0.375, 0.84],
  [0.625, 0.92],
  [0.875, 1],
];
export const HERO_BANDS = bandsOf(HERO_BAND_STEPS);

function makeGradient(levels) {
  const data = new Uint8Array(levels.map((v) => Math.round(v * 255)));
  const texture = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  texture.userData.shared = true;
  return texture;
}

/** Band gradient texture used by MeshToonMaterial (created once). */
export function getToonGradient() {
  toonGradient ??= makeGradient(TOON_BANDS);
  return toonGradient;
}

let heroGradient = null;

/** Softer band gradient of the hero (created once). */
export function getHeroGradient() {
  heroGradient ??= makeGradient(HERO_BANDS);
  return heroGradient;
}

/**
 * Build a material for the given visual style.
 * `options` may contain: color, vertexColors, emissive, side.
 */
export function makeMaterial(style, options = {}) {
  if (style === 'cartoon-3d') {
    return new THREE.MeshToonMaterial({ gradientMap: getToonGradient(), ...options });
  }
  return new THREE.MeshStandardMaterial({
    flatShading: true,
    roughness: 0.85,
    metalness: 0,
    ...options,
  });
}

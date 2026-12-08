// Sky picture (GB-062): an equirectangular skybox from the `sky` slot of assets.json (CC0 Kenney
// skyboxes: 4096 x 2048 PNG, horizon in the middle row). The fog takes the colour of the horizon
// and the lights follow the brightness of the picture, so the island sits in its sky.
// The game works without it: no slot, a missing file or an unreadable picture keep the plain
// sky colour (`skyColor`).
import * as THREE from 'three';
import { clamp } from './utils.js';

/** Size the picture is shrunk to for the GPU and for the colour reading (4096 x 2048 is heavy). */
const TEXTURE_WIDTH = 2048;
const TEXTURE_HEIGHT = 1024;
/** Rows around the horizon that give the fog colour (fraction of the picture height). */
const HORIZON_BAND = 0.08;
/** Darkest the lights go under a night sky: the game stays readable. */
const MIN_LIGHT = 0.55;

/**
 * Average colour and brightness of a band of pixels (pure, tested without a browser).
 * @param {Uint8ClampedArray|number[]} rgba pixels, 4 values per pixel
 * @param {number} width
 * @param {number} height
 * @returns {{ r: number, g: number, b: number, luminance: number }} channels and luminance, 0..1
 */
export function averageColor(rgba, width, height) {
  let r = 0;
  let g = 0;
  let b = 0;
  const count = width * height;
  if (count <= 0) return { r: 0.5, g: 0.5, b: 0.5, luminance: 0.5 };
  for (let i = 0; i < count * 4; i += 4) {
    r += rgba[i];
    g += rgba[i + 1];
    b += rgba[i + 2];
  }
  r /= count * 255;
  g /= count * 255;
  b /= count * 255;
  return { r, g, b, luminance: 0.2126 * r + 0.7152 * g + 0.0722 * b };
}

/**
 * How strong the lights are under a sky of this brightness: full light for a bright sky, down to
 * MIN_LIGHT for a night or space sky.
 * @param {number} luminance 0..1 (of the picture as stored, so close to perceived brightness)
 */
export function lightFactor(luminance) {
  return MIN_LIGHT + (1 - MIN_LIGHT) * clamp(luminance / 0.6, 0, 1);
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // The game page has an opaque origin (sandbox): the library answers with CORS headers, and
    // without `anonymous` the canvas could not be read back.
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`sky picture not loaded: ${url}`));
    img.src = url;
  });
}

/**
 * Load the sky of the `sky` slot.
 * @param {string|undefined} url
 * @returns {Promise<null | { texture: THREE.Texture, fogColor: THREE.Color, light: number }>}
 *   null on any failure (the game keeps `skyColor`)
 */
export async function loadSky(url) {
  if (!url || !/\.(png|jpe?g|webp)(\?.*)?$/i.test(url)) return null;
  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = TEXTURE_WIDTH;
    canvas.height = TEXTURE_HEIGHT;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;

    let fogColor = new THREE.Color('#a8c8e8');
    let light = 1;
    try {
      const band = Math.max(1, Math.round(TEXTURE_HEIGHT * HORIZON_BAND));
      const top = Math.floor((TEXTURE_HEIGHT - band * 2) / 2);
      const pixels = ctx.getImageData(0, top, TEXTURE_WIDTH, band * 2).data;
      const c = averageColor(pixels, TEXTURE_WIDTH, band * 2);
      // The picture is sRGB, the fog is mixed in linear space: THREE.Color.setRGB converts.
      fogColor = new THREE.Color().setRGB(c.r, c.g, c.b, THREE.SRGBColorSpace);
      light = lightFactor(c.luminance);
    } catch (err) {
      console.warn('Sky colours could not be read, using a neutral fog:', err);
    }
    return { texture, fogColor, light };
  } catch (err) {
    console.warn('Sky picture could not be loaded, using the sky colour instead:', url, err);
    return null;
  }
}

// Sky picture (GB-062): an equirectangular skybox from the `sky` slot of assets.json (CC0 Kenney
// skyboxes: 4096 x 2048 PNG, horizon in the middle row). The fog takes the colour of the horizon
// and the lights follow the brightness of the picture, so the island sits in its sky.
// The game works without it: no slot, a missing file or an unreadable picture keep the plain
// sky colour (`skyColor`).
// GB-114: the child picks a sky with the `sky` parameter (day, sunset, night, space). Each value
// names a CC0 skybox of the library; when none can be loaded a gradient of the same mood is drawn
// instead. `auto` (the default) keeps the sky of the theme (the `sky` slot).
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

/** Values of the `sky` parameter that name a sky of their own (`auto` = the sky of the theme). */
export const SKY_KINDS = ['day', 'sunset', 'night', 'space'];

const SKYBOXES_1 = '/assets/kenney-skyboxes-1/Skyboxes/';
const SKYBOXES_SPACE = '/assets/kenney-skyboxes-space/Skyboxes/';

/** Skybox pictures of each kind, best first (the space pack is only in the full profile). */
const SKY_PICTURES = {
  day: [`${SKYBOXES_1}skybox-day.png`],
  sunset: [`${SKYBOXES_1}skybox-morning.png`],
  night: [`${SKYBOXES_1}skybox-night.png`],
  space: [`${SKYBOXES_SPACE}skybox-space-galaxy.png`, `${SKYBOXES_1}skybox-space.png`],
};

/** Gradient of each kind, drawn when no picture can be loaded: zenith, horizon, below the horizon. */
export const SKY_GRADIENTS = {
  day: { stops: ['#3f95e0', '#bfe4ff', '#d9efff'], stars: 0 },
  sunset: { stops: ['#4b3a85', '#ff9a5c', '#ffd0a0'], stars: 0 },
  night: { stops: ['#050a22', '#2a3a78', '#1a2250'], stars: 450 },
  space: { stops: ['#02020a', '#1b1440', '#0a0820'], stars: 900 },
};

/**
 * Which pictures to try for a value of the `sky` parameter (pure, tested without a browser).
 * `auto`, an empty or an unknown value means the sky of the theme: the URL of the `sky` slot.
 * @param {string|undefined} choice
 * @param {string|undefined} slotUrl
 * @returns {string[]}
 */
export function skyPictureUrls(choice, slotUrl) {
  if (SKY_KINDS.includes(choice)) return SKY_PICTURES[choice];
  return slotUrl ? [slotUrl] : [];
}

/** Kind to draw as a gradient when no picture loads: null for `auto` (the plain sky colour stays). */
export function skyGradientKind(choice) {
  return SKY_KINDS.includes(choice) ? choice : null;
}

/** Draw the gradient sky of a kind (equirectangular, horizon in the middle row) on `canvas`. */
function paintGradient(canvas, kind) {
  const { stops, stars } = SKY_GRADIENTS[kind];
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const h = canvas.height;
  const gradient = g.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, stops[0]);
  gradient.addColorStop(0.5, stops[1]);
  gradient.addColorStop(1, stops[2]);
  g.fillStyle = gradient;
  g.fillRect(0, 0, canvas.width, h);
  // Fixed pseudo-random stars (same sky at every start), only in the upper half.
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < stars; i++) {
    const y = rand() * h * 0.45;
    const fade = 1 - y / (h * 0.5); // fewer, dimmer stars near the horizon
    g.globalAlpha = (0.35 + rand() * 0.65) * fade;
    g.fillStyle = '#ffffff';
    const size = rand() < 0.1 ? 3 : 2;
    g.fillRect(rand() * canvas.width, y, size, size);
  }
  g.globalAlpha = 1;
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
 * Turn a 2:1 canvas into a sky: the texture, the fog colour read at the horizon and the light.
 * @param {HTMLCanvasElement} canvas TEXTURE_WIDTH x TEXTURE_HEIGHT, already painted
 * @returns {{ texture: THREE.Texture, fogColor: THREE.Color, light: number }}
 */
function skyFromCanvas(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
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
}

function newCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;
  return canvas;
}

/**
 * Load the sky picture at `url`.
 * @param {string|undefined} url
 * @returns {Promise<null | { texture: THREE.Texture, fogColor: THREE.Color, light: number }>}
 *   null on any failure (the game keeps `skyColor`)
 */
export async function loadSky(url) {
  if (!url || !/\.(png|jpe?g|webp)(\?.*)?$/i.test(url)) return null;
  try {
    const img = await loadImage(url);
    const canvas = newCanvas();
    canvas
      .getContext('2d', { willReadFrequently: true })
      .drawImage(img, 0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
    return skyFromCanvas(canvas);
  } catch (err) {
    console.warn('Sky picture could not be loaded, using the sky colour instead:', url, err);
    return null;
  }
}

/** The gradient sky of a kind (see SKY_GRADIENTS), or null outside a browser. */
export function gradientSky(kind) {
  if (!SKY_GRADIENTS[kind] || typeof document === 'undefined') return null;
  try {
    const canvas = newCanvas();
    paintGradient(canvas, kind);
    return skyFromCanvas(canvas);
  } catch (err) {
    console.warn('Gradient sky could not be drawn:', err);
    return null;
  }
}

/**
 * The sky for a value of the `sky` parameter (GB-114): the first picture of its kind that loads,
 * else its gradient. `auto` gives the sky of the theme (`slotUrl`), or null for the plain colour.
 */
export async function loadSkyChoice(choice, slotUrl) {
  for (const url of skyPictureUrls(choice, slotUrl)) {
    const sky = await loadSky(url);
    if (sky) return sky;
  }
  const kind = skyGradientKind(choice);
  return kind ? gradientSky(kind) : null;
}

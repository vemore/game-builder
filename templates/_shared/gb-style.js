// Visual styles of the 2D games (GB-019), served as /vendor/gb-style.js.
//
// Every 2D template draws its graphics through a `visualStyle` parameter ('pixel-art', 'cartoon',
// 'hand-drawn'). On top of the procedural drawing, this module gives each style a rendering of its
// own, applied to the whole picture, so that the three styles are told apart at a glance:
//   - pixel-art  : the picture is cut into big square pixels and keeps a short palette;
//   - cartoon    : bright flat colours with a strong contrast (the thick outlines are drawn by the
//                  template itself, see `outlineWidth`);
//   - hand-drawn : paper tint, grain, and a wobbly line that "boils" like a pencil drawing.
// Phaser games use camera filters (`applyPhaserStyle`, WebGL only: anything else is left as is);
// canvas games use `canvasStyle` (offscreen low resolution, jittered strokes).
//
// `isPreview()` is true in the clips recorded for the wizard cards (`?preview=1`): the game shows
// no words at all (one clip for every language), see `previewLabel`.

/** True when the page was opened to record a wizard preview clip (`?preview=1`). */
export function isPreview() {
  try {
    return new URLSearchParams(location.search).get('preview') === '1';
  } catch {
    return false;
  }
}

/** Language-neutral symbols that replace the words of the HUD in the preview clips. */
const PREVIEW_SYMBOLS = {
  'hud.score': '★',
  'hud.coins': '●',
  'hud.gems': '◆',
  // Not the stopwatch emoji: headless Chromium (the recorder) has no glyph for it and draws a box.
  'hud.time': '◔',
  'hud.lives': '',
};

/** Label of a HUD counter: the translated word, or a symbol in a preview clip (no text). */
export function previewLabel(key, word) {
  return isPreview() ? (PREVIEW_SYMBOLS[key] ?? '') : word;
}

/** Thickness (px) of the outline of the shapes the templates draw, per style. */
export function outlineWidth(style, w, h) {
  const base = Math.min(w, h);
  if (style === 'cartoon') return Math.max(3.5, Math.min(7, base / 5));
  if (style === 'hand-drawn') return 2;
  return Math.max(2, base / 9);
}

// --- Phaser 4 camera filters ------------------------------------------------------------------

/**
 * Levels per colour channel kept by the pixel-art look (GB-074, GB-073). 6 levels (the first
 * choice) squashed every soft gradient or tint of the CC0 assets: a sky turned into a teal / blue
 * checkerboard band, dark themes went grey, desert trees olive. 24 levels (about 14 000 colours)
 * keep the "limited palette" feel but stay faithful to the colours of the art; 16 left visible
 * bands on dark skies, 18 speckled them. No dithering in the filter: its noise (Phaser's
 * interleaved gradient noise, one grain per screen pixel) ignores the 3 px grid of the big pixels
 * and dirties the flat tiles. The platformer sky is dithered by the template on the same levels
 * (`PIXEL_ART_LEVELS` in platformer-2d/game/src/palette.js: keep the two equal, a test checks it).
 */
export const PIXEL_ART_LEVELS = 24;

const WOBBLE_FRAMES = 3;
const WOBBLE_W = 160;
const WOBBLE_H = 90;
const WOBBLE_KEY = 'gb_wobble_';
const PAPER_KEY = 'gb_paper';

/** Smooth random noise around 0.5 (displacement maps): the pencil line does not jitter to zero. */
function makeWobbleTexture(scene, index) {
  const key = `${WOBBLE_KEY}${index}`;
  if (scene.textures.exists(key)) return key;
  const small = document.createElement('canvas');
  small.width = 20;
  small.height = 12;
  const sctx = small.getContext('2d');
  const data = sctx.createImageData(small.width, small.height);
  let seed = 7919 * (index + 3);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < data.data.length; i += 4) {
    data.data[i] = 128 + (rand() - 0.5) * 255;
    data.data[i + 1] = 128 + (rand() - 0.5) * 255;
    data.data[i + 2] = 128;
    data.data[i + 3] = 255;
  }
  sctx.putImageData(data, 0, 0);
  const tex = scene.textures.createCanvas(key, WOBBLE_W, WOBBLE_H);
  tex.context.imageSmoothingEnabled = true;
  tex.context.drawImage(small, 0, 0, WOBBLE_W, WOBBLE_H);
  tex.refresh();
  return key;
}

/** Cream paper with fibres and light speckles (blended over the picture). */
function makePaperTexture(scene) {
  if (scene.textures.exists(PAPER_KEY)) return PAPER_KEY;
  const w = 256;
  const h = 144;
  const tex = scene.textures.createCanvas(PAPER_KEY, w, h);
  const c = tex.context;
  c.fillStyle = '#f4ecd8';
  c.fillRect(0, 0, w, h);
  let seed = 4242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 900; i++) {
    c.fillStyle = `rgba(120, 95, 60, ${0.04 + rand() * 0.08})`;
    c.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1);
  }
  for (let i = 0; i < 140; i++) {
    c.strokeStyle = `rgba(120, 95, 60, ${0.05 + rand() * 0.07})`;
    c.beginPath();
    const x = rand() * w;
    const y = rand() * h;
    c.moveTo(x, y);
    c.lineTo(x + (rand() - 0.5) * 12, y + (rand() - 0.5) * 8);
    c.stroke();
  }
  tex.refresh();
  return PAPER_KEY;
}

/**
 * Give the scene's main camera the rendering of `style` (and remove the one of the previous style).
 * Safe to call again when the style changes live. Returns true when a filter was applied.
 * @param {Phaser.Scene} scene
 * @param {'pixel-art'|'cartoon'|'hand-drawn'|string} style
 */
export function applyPhaserStyle(scene, style) {
  const cam = scene.cameras.main;
  const list = cam?.filters?.external;
  if (!list || scene.game.renderer?.type !== Phaser.WEBGL) return false;
  list.clear();
  scene.__gbBoil?.remove(false);
  scene.__gbBoil = null;

  if (style === 'pixel-art') {
    // Big square pixels and a small palette: the look of an old console.
    list.addPixelate(3);
    const n = PIXEL_ART_LEVELS;
    list.addQuantize({ steps: [n, n, n, 1], dither: false });
    return true;
  }
  if (style === 'cartoon') {
    // Saturated, contrasted colours: flat and cheerful.
    const cm = list.addColorMatrix();
    cm.colorMatrix.saturate(0.7).contrast(0.18, true);
    return true;
  }
  if (style === 'hand-drawn') {
    // A pencil line that wobbles (three noise maps swapped ~7 times a second), a washed-out
    // palette and the grain of the paper.
    const keys = Array.from({ length: WOBBLE_FRAMES }, (_, i) => makeWobbleTexture(scene, i));
    const displacement = list.addDisplacement(keys[0], 0.014, 0.014);
    let frame = 0;
    scene.__gbBoil = scene.time.addEvent({
      delay: 140,
      loop: true,
      callback: () => {
        frame = (frame + 1) % WOBBLE_FRAMES;
        displacement.setTexture(keys[frame]);
      },
    });
    const cm = list.addColorMatrix();
    cm.colorMatrix.saturate(-0.45).contrast(-0.08, true);
    list.addBlend(makePaperTexture(scene), Phaser.BlendModes.MULTIPLY, 0.55);
    return true;
  }
  return false;
}

// --- canvas games (CSS and SVG filters) -------------------------------------------------------

/** Theme of the arcade game -> visual style (the neon theme has no style of its own). */
const STYLE_OF_THEME = { retro: 'pixel-art', candy: 'cartoon', sketch: 'hand-drawn' };
export const styleOfTheme = (theme) => STYLE_OF_THEME[theme] ?? null;

/** Size of a "big pixel", in drawing buffer pixels per game pixel, for the pixel-art look. */
const PIXEL_FACTOR = 4;

/**
 * Divider of the drawing buffer of a canvas game: the pixel-art look draws on a small buffer that
 * the browser enlarges without smoothing (`image-rendering: pixelated`).
 */
export const canvasPixelFactor = (style) => (style === 'pixel-art' ? PIXEL_FACTOR : 1);

let boilRaf = 0;
let pencilFilter = null;
let paperLayer = null;

/** SVG filter that shakes the picture by a few pixels (turbulence map re-rolled ~7 times a second). */
function ensurePencilFilter() {
  if (pencilFilter) return pencilFilter;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML =
    '<filter id="gb-pencil" x="-2%" y="-2%" width="104%" height="104%">' +
    '<feTurbulence type="fractalNoise" baseFrequency="0.018 0.022" numOctaves="2" seed="1" result="n"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="n" scale="9" xChannelSelector="R" yChannelSelector="G"/>' +
    '</filter>';
  document.body.appendChild(svg);
  pencilFilter = svg.querySelector('feTurbulence');
  return pencilFilter;
}

/** Cream paper laid over the picture (multiply), grain drawn once on a small canvas. */
function ensurePaperLayer() {
  if (paperLayer) return paperLayer;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 144;
  const g = c.getContext('2d');
  g.fillStyle = '#f4ecd8';
  g.fillRect(0, 0, c.width, c.height);
  let seed = 4242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(120, 95, 60, ${0.04 + rand() * 0.08})`;
    g.fillRect(rand() * c.width, rand() * c.height, 1 + rand() * 2, 1);
  }
  paperLayer = document.createElement('div');
  paperLayer.style.cssText =
    'position:fixed;inset:0;pointer-events:none;mix-blend-mode:multiply;opacity:.6;' +
    `background:url(${c.toDataURL()}) center/cover;image-rendering:auto;`;
  document.body.appendChild(paperLayer);
  return paperLayer;
}

/**
 * Give a canvas game the look of `style`: pixelated enlargement, saturated colours, or a pencil
 * drawing on paper. Call again to change style (null removes every effect). The caller sizes the
 * drawing buffer with `canvasPixelFactor(style)`.
 * @param {HTMLCanvasElement} canvas
 * @param {'pixel-art'|'cartoon'|'hand-drawn'|null} style
 */
export function applyCanvasStyle(canvas, style) {
  cancelAnimationFrame(boilRaf);
  boilRaf = 0;
  canvas.style.imageRendering = style === 'pixel-art' ? 'pixelated' : '';
  canvas.style.filter = '';
  if (paperLayer) paperLayer.style.display = 'none';
  if (style === 'cartoon') {
    canvas.style.filter = 'saturate(1.5) contrast(1.15)';
  } else if (style === 'hand-drawn') {
    const turbulence = ensurePencilFilter();
    canvas.style.filter = 'url(#gb-pencil) saturate(0.65)';
    ensurePaperLayer().style.display = '';
    let lastStep = -1;
    const tick = () => {
      const step = Math.floor(performance.now() / 140);
      if (step !== lastStep) {
        lastStep = step;
        turbulence.setAttribute('seed', String((step % 3) + 1));
      }
      boilRaf = requestAnimationFrame(tick);
    };
    tick();
  }
}

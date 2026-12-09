// Procedural placeholder graphics, drawn on canvas textures. They are redrawn in place (same keys)
// whenever the style or a colour changes, so sprites already on screen update instantly.
// The sky, the hills and the clouds are those of the platformer (same palette code).
import { shape, shade, mix, clear, OUTLINE } from './draw.js';
import { GAME_WIDTH, GAME_HEIGHT } from './context.js';
import { backdropColors, skyPixels, PIXEL_ART_BLOCK, PIXEL_ART_STEP } from './palette.js';

/** Body colours of the rival karts (the player's kart takes `heroColor`). */
export const RIVAL_COLORS = ['#ff5a5f', '#ffb020', '#8a5cff', '#2bc48a', '#ff7ac8', '#5ec8ff'];

/** Create or refresh a canvas texture: draw(ctx, w, h) paints it. */
function canvasTexture(scene, key, w, h, draw) {
  const tex = scene.textures.exists(key)
    ? scene.textures.get(key)
    : scene.textures.createCanvas(key, w, h);
  const ctx = tex.context;
  clear(ctx);
  draw(ctx, w, h);
  tex.refresh();
  return tex;
}

// --- karts --------------------------------------------------------------------------------------

/** A kart seen from the side, facing right: low body, a seat in the middle, a front bumper. */
function drawKart(ctx, s, color) {
  const st = s.visualStyle;
  // Spoiler at the back and the seat back.
  shape(ctx, st, 'rect', 2, 6, 10, 8, shade(color, -0.25), { radius: 2, shine: false });
  shape(ctx, st, 'rect', 18, 4, 8, 16, '#3a3f4a', { radius: 3, shine: false });
  // Body.
  shape(ctx, st, 'rect', 4, 14, 58, 16, color, { radius: 7 });
  // Nose and a stripe.
  shape(ctx, st, 'rect', 52, 18, 12, 10, shade(color, 0.2), { radius: 4, shine: false });
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  if (st === 'pixel-art') ctx.fillRect(30, 18, 16, 3);
  else ctx.fillRect(30, 18, 18, 3);
}

function drawWheel(ctx, s) {
  const st = s.visualStyle;
  shape(ctx, st, 'ellipse', 1, 1, 18, 18, '#2b2b33', { shine: false });
  shape(ctx, st, 'ellipse', 6, 6, 8, 8, '#c9ced8', { outline: null, shine: false });
  // A spoke, so the turning wheel can be seen.
  ctx.fillStyle = '#2b2b33';
  ctx.fillRect(9, 4, 2, 12);
}

/** Helmet of a driver without a picture (the drawn hero, the rivals without theme art). */
function drawDriver(ctx, s, color) {
  const st = s.visualStyle;
  shape(ctx, st, 'rect', 4, 16, 16, 12, shade(color, -0.2), { radius: 5, shine: false });
  shape(ctx, st, 'ellipse', 2, 0, 20, 20, color);
  shape(ctx, st, 'rect', 11, 6, 11, 7, '#bfe9ff', { radius: 3, shine: false });
}

// --- track objects ------------------------------------------------------------------------------

function drawCone(ctx, s) {
  const st = s.visualStyle;
  shape(ctx, st, 'rect', 1, 26, 22, 6, '#e8642c', { radius: 2, shine: false });
  ctx.save();
  ctx.fillStyle = '#ff7a3d';
  ctx.beginPath();
  ctx.moveTo(12, 1);
  ctx.lineTo(20, 27);
  ctx.lineTo(4, 27);
  ctx.closePath();
  ctx.fill();
  if (st !== 'pixel-art') {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = st === 'cartoon' ? 3 : 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(7, 14, 10, 4);
  ctx.restore();
}

function drawCrate(ctx, s) {
  const st = s.visualStyle;
  const wood = '#b07a3e';
  shape(ctx, st, 'rect', 1, 3, 26, 26, wood, { radius: 3 });
  ctx.strokeStyle = shade(wood, -0.35);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(6, 8);
  ctx.lineTo(22, 24);
  ctx.moveTo(22, 8);
  ctx.lineTo(6, 24);
  ctx.stroke();
}

function drawTyres(ctx, s) {
  const st = s.visualStyle;
  for (const y of [18, 6]) {
    shape(ctx, st, 'rect', 1, y, 28, 12, '#30323a', { radius: 6, shine: false });
    shape(ctx, st, 'rect', 8, y + 4, 14, 4, '#55596a', { outline: null, shine: false });
  }
}

/** A boost pad lying on the road: arrows pointing right. */
function drawBoost(ctx, s, w, h) {
  const st = s.visualStyle;
  shape(ctx, st, 'rect', 0, 0, w, h, '#2fd6ff', { radius: 4, shine: false });
  ctx.fillStyle = '#ffffff';
  for (let x = 8; x < w - 8; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, 3);
    ctx.lineTo(x + 9, h / 2);
    ctx.lineTo(x, h - 3);
    ctx.lineTo(x + 5, h / 2);
    ctx.closePath();
    ctx.fill();
  }
}

/** Start and finish gate: two poles and a checkered banner. */
function drawGate(ctx, s, w, h) {
  const st = s.visualStyle;
  shape(ctx, st, 'rect', 2, 10, 8, h - 10, '#e8e8f0', { radius: 3, shine: false });
  shape(ctx, st, 'rect', w - 10, 10, 8, h - 10, '#e8e8f0', { radius: 3, shine: false });
  const cell = 10;
  const top = 6;
  for (let row = 0; row < 3; row++)
    for (let x = 0; x < w - 8; x += cell) {
      ctx.fillStyle = (x / cell + row) % 2 ? '#2b2233' : '#ffffff';
      ctx.fillRect(4 + x, top + row * cell, cell, cell);
    }
  if (st !== 'pixel-art') {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = st === 'cartoon' ? 3 : 1.5;
    ctx.strokeRect(4, top, w - 8, cell * 3);
  }
}

function drawCoin(ctx, s, w) {
  shape(ctx, s.visualStyle, 'ellipse', 12 - w / 2, 2, w, 20, '#ffd23a', { shine: true });
  if (w > 10)
    shape(ctx, s.visualStyle, 'ellipse', 12 - w / 4, 7, w / 2, 10, '#ffb800', {
      outline: null,
      shine: false,
    });
}

// --- backgrounds (same as the platformer) -------------------------------------------------------

function drawHills(ctx, s, w, h) {
  const { far, hill } = backdropColors(s.skyColor, s.groundColor, s.visualStyle);
  const layer = (color, base, amp, phase) => {
    const ridge = [];
    for (let x = 0; x <= w; x += 6) {
      const y =
        h -
        base -
        amp * Math.sin((x / w) * Math.PI * 2 + phase) -
        amp * 0.5 * Math.sin((x / w) * Math.PI * 4 + phase * 2);
      ridge.push([x, s.visualStyle === 'pixel-art' ? Math.round(y / 4) * 4 : y]);
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const [x, y] of ridge) ctx.lineTo(x, y);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    if (s.visualStyle !== 'pixel-art') {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = s.visualStyle === 'cartoon' ? 5 : 1.6;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ridge.forEach(([x, y], i) => {
        const jitter = s.visualStyle === 'hand-drawn' ? Math.sin(x * 0.9 + phase) * 1.2 : 0;
        if (i === 0) ctx.moveTo(x, y + jitter);
        else ctx.lineTo(x, y + jitter);
      });
      ctx.stroke();
    }
  };
  layer(far, 250, 40, 1);
  layer(hill, 190, 36, 3);
}

function drawClouds(ctx, s, w) {
  const st = s.visualStyle;
  const parts = (x, y, k) =>
    [
      [0, 8, 46, 22],
      [18, 0, 40, 28],
      [44, 9, 42, 20],
    ].map(([dx, dy, rw, rh]) => [x + dx * k, y + dy * k, rw * k, rh * k]);
  const puff = (x, y, k) => {
    if (st === 'cartoon') {
      ctx.fillStyle = OUTLINE;
      for (const [px, py, pw, ph] of parts(x, y, k)) {
        ctx.beginPath();
        ctx.ellipse(px + pw / 2, py + ph / 2, pw / 2 + 4, ph / 2 + 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const [px, py, pw, ph] of parts(x, y, k)) {
      shape(ctx, st, 'ellipse', px, py, pw, ph, '#ffffff', { outline: null, shine: false });
    }
  };
  puff(30, 60, 1.2);
  puff(260, 120, 0.9);
  puff(380, 40, 0.7);
  return w;
}

/** Sky texture size: the game size rounded up to whole "big pixels" of the pixel-art look. */
export const SKY_W = Math.ceil(GAME_WIDTH / PIXEL_ART_BLOCK) * PIXEL_ART_BLOCK;
export const SKY_H = Math.ceil(GAME_HEIGHT / PIXEL_ART_BLOCK) * PIXEL_ART_BLOCK;

function drawSky(ctx, s, w, h) {
  const c = backdropColors(s.skyColor, s.groundColor, s.visualStyle);
  const image = ctx.createImageData(w, h);
  if (s.visualStyle === 'pixel-art') {
    const bw = w / PIXEL_ART_BLOCK;
    const bh = h / PIXEL_ART_BLOCK;
    const small = skyPixels(bw, bh, c, PIXEL_ART_STEP);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const from = (Math.floor(y / PIXEL_ART_BLOCK) * bw + Math.floor(x / PIXEL_ART_BLOCK)) * 4;
        image.data.set(small.subarray(from, from + 4), (y * w + x) * 4);
      }
    }
  } else {
    image.data.set(skyPixels(w, h, c));
  }
  ctx.putImageData(image, 0, 0);
}

/** Colours of the track itself (drawn with Graphics by the scene), from the settings. */
export function trackColors(s) {
  const dirt = shade(mix(s.groundColor, '#8a5a34', 0.7), -0.08);
  return {
    grass: s.groundColor,
    grassLight: shade(s.groundColor, 0.25),
    dirt,
    dirtDark: shade(dirt, -0.2),
    road: mix('#5a5f6b', s.groundColor, 0.12),
    roadLine: '#f4f1e6',
    ramp: '#ffcf3a',
    rampStripe: '#2b2233',
    outline: OUTLINE,
  };
}

/** Create (first call) or redraw (later calls) every placeholder texture from the settings. */
export function buildTextures(scene, s) {
  const keys = [];
  const add = (key, w, h, draw) => {
    canvasTexture(scene, key, w, h, draw);
    keys.push(key);
  };
  add('kart', 66, 32, (c) => drawKart(c, s, s.heroColor));
  RIVAL_COLORS.forEach((color, i) => add(`kart_r${i}`, 66, 32, (c) => drawKart(c, s, color)));
  add('wheel', 20, 20, (c) => drawWheel(c, s));
  add('driver', 24, 28, (c) => drawDriver(c, s, shade(s.heroColor, 0.15)));
  RIVAL_COLORS.forEach((color, i) => add(`driver_r${i}`, 24, 28, (c) => drawDriver(c, s, color)));
  add('cone', 24, 32, (c) => drawCone(c, s));
  add('crate', 28, 30, (c) => drawCrate(c, s));
  add('tyres', 30, 30, (c) => drawTyres(c, s));
  add('boost', 72, 12, (c, w, h) => drawBoost(c, s, w, h));
  add('gate', 120, 130, (c, w, h) => drawGate(c, s, w, h));
  [24, 14, 6].forEach((w, i) => add(`coin_${i}`, 24, 24, (c) => drawCoin(c, s, w)));
  add('bg_sky', SKY_W, SKY_H, (c, w, h) => drawSky(c, s, w, h));
  add('bg_hills', 480, GAME_HEIGHT, (c, w, h) => drawHills(c, s, w, h));
  add('bg_clouds', 480, GAME_HEIGHT, (c, w) => drawClouds(c, s, w));
  const mode =
    s.visualStyle === 'pixel-art'
      ? Phaser.Textures.FilterMode.NEAREST
      : Phaser.Textures.FilterMode.LINEAR;
  for (const key of keys) scene.textures.get(key).setFilter(mode);
}

// Procedural placeholder graphics, drawn on canvas textures. They are redrawn in place (same keys)
// whenever the style or a colour changes, so sprites already on screen update instantly.
import { shape, shade, mix, rng, clear, OUTLINE } from './draw.js';
import { TILE, GAME_WIDTH, GAME_HEIGHT } from './context.js';
import { backdropColors, skyPixels, PIXEL_ART_BLOCK, PIXEL_ART_STEP } from './palette.js';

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

/** Wave height of the grass edge at column x (periodic so the tile repeats seamlessly). */
const grassEdge = (x) => 11 + Math.sin((x / TILE) * Math.PI * 4) * 3;

function dirtColor(s) {
  return shade(mix(s.groundColor, '#8a5a34', 0.78), -0.08);
}

function drawDirt(ctx, s) {
  const dirt = dirtColor(s);
  ctx.fillStyle = dirt;
  ctx.fillRect(0, 0, TILE, TILE);
  // A few darker pebbles; positions are fixed so the pattern is stable.
  const rand = rng(5);
  ctx.fillStyle = shade(dirt, -0.18);
  for (let i = 0; i < 5; i++) {
    const x = rand.int(3, TILE - 9);
    const y = rand.int(3, TILE - 9);
    if (s.visualStyle === 'cartoon') {
      ctx.beginPath();
      ctx.ellipse(x + 3, y + 2, 4, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(
        x,
        y,
        s.visualStyle === 'pixel-art' ? 4 : 6,
        s.visualStyle === 'pixel-art' ? 4 : 2,
      );
    }
  }
}

function drawGrassTop(ctx, s) {
  drawDirt(ctx, s);
  const grass = s.groundColor;
  const pixel = s.visualStyle === 'pixel-art';
  ctx.fillStyle = grass;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(TILE, 0);
  const step = pixel ? 4 : 1;
  for (let x = TILE; x >= 0; x -= step) {
    const edge = pixel ? Math.round(grassEdge(x) / 4) * 4 : grassEdge(x);
    ctx.lineTo(x, edge);
    if (pixel) ctx.lineTo(x - step, edge);
  }
  ctx.closePath();
  ctx.fill();
  // Light top strip + dark edge line.
  ctx.fillStyle = shade(grass, 0.25);
  ctx.fillRect(0, 0, TILE, 4);
  if (s.visualStyle !== 'hand-drawn') {
    ctx.strokeStyle = shade(grass, -0.4);
    ctx.lineWidth = pixel ? 3 : s.visualStyle === 'cartoon' ? 5 : 2.5;
    ctx.beginPath();
    for (let x = 0; x <= TILE; x += step) {
      const edge = pixel ? Math.round(grassEdge(x) / 4) * 4 : grassEdge(x);
      if (x === 0) ctx.moveTo(x, edge);
      else ctx.lineTo(x, edge);
    }
    ctx.stroke();
  } else {
    ctx.strokeStyle = shade(grass, -0.5);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= TILE; x += 2) {
      const edge = grassEdge(x) + Math.sin(x * 1.7) * 0.9;
      if (x === 0) ctx.moveTo(x, edge);
      else ctx.lineTo(x, edge);
    }
    ctx.stroke();
  }
}

function drawPlatformTile(ctx, s) {
  shape(ctx, s.visualStyle, 'rect', 1, 3, TILE - 2, TILE - 6, '#b98a55', { radius: 6 });
  ctx.fillStyle = s.groundColor;
  ctx.fillRect(3, 3, TILE - 6, 8);
  ctx.fillStyle = shade(s.groundColor, 0.25);
  ctx.fillRect(3, 3, TILE - 6, 3);
}

// --- characters ---------------------------------------------------------------------------------

function drawEyes(ctx, style, x, y, look = 2) {
  shape(ctx, style, 'ellipse', x, y, 9, 10, '#ffffff', { outline: '#2b2233', shine: false });
  ctx.fillStyle = '#2b2233';
  ctx.fillRect(x + 4 + look - 1, y + 3, 3, 5);
}

function drawHero(ctx, s, pose) {
  const st = s.visualStyle;
  const color = s.heroColor;
  const foot = shade(color, -0.45);
  // Feet first (behind the body).
  const lift = { idle: [0, 0], walk1: [0, 4], walk2: [4, 0], jump: [-1, -1] }[pose];
  shape(ctx, st, 'rect', 6, 31 - lift[0], 10, 8, foot, { radius: 3, shine: false });
  shape(ctx, st, 'rect', 17, 31 - lift[1], 10, 8, foot, { radius: 3, shine: false });
  shape(ctx, st, 'rect', 3, 6, 26, 28, color, { radius: 11 });
  // Belly and face.
  ctx.save();
  ctx.fillStyle = shade(color, 0.35);
  ctx.beginPath();
  ctx.ellipse(16, 27, 7, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawEyes(ctx, st, 8, 11, 2);
  drawEyes(ctx, st, 17, 11, 2);
  // Little tuft on the head.
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(14, 2, 4, 5);
}

function drawWalker(ctx, s, squash) {
  const st = s.visualStyle;
  const h = squash ? 18 : 22;
  shape(ctx, st, 'ellipse', 1, 26 - h, 34, h, '#7bd957', { radius: 10 });
  drawEyes(ctx, st, 8, 26 - h + 3, 1);
  drawEyes(ctx, st, 18, 26 - h + 3, 1);
  ctx.strokeStyle = '#2b2233';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(6, 26 - h + 2);
  ctx.lineTo(16, 26 - h + 6);
  ctx.moveTo(30, 26 - h + 2);
  ctx.lineTo(20, 26 - h + 6);
  ctx.stroke();
}

function drawBat(ctx, s, flap) {
  const st = s.visualStyle;
  const wing = '#6a4c93';
  ctx.fillStyle = '#2b2233';
  const up = flap ? -6 : 6;
  for (const side of [-1, 1]) {
    const cx = 18 + side * 6;
    ctx.fillStyle = wing;
    ctx.strokeStyle = '#2b2233';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, 12);
    ctx.lineTo(18 + side * 17, 12 + up);
    ctx.lineTo(18 + side * 13, 22);
    ctx.lineTo(18 + side * 8, 19);
    ctx.closePath();
    ctx.fill();
    if (st !== 'pixel-art') ctx.stroke();
  }
  shape(ctx, st, 'ellipse', 9, 7, 18, 17, '#8a63c7', { radius: 8 });
  ctx.fillStyle = '#ffd23a';
  ctx.fillRect(12, 13, 4, 4);
  ctx.fillRect(20, 13, 4, 4);
}

function drawCoin(ctx, s, w) {
  shape(ctx, s.visualStyle, 'ellipse', 12 - w / 2, 2, w, 20, '#ffd23a', { shine: true });
  if (w > 10)
    shape(ctx, s.visualStyle, 'ellipse', 12 - w / 4, 7, w / 2, 10, '#ffb800', {
      outline: null,
      shine: false,
    });
}

function drawFlag(ctx, s) {
  ctx.fillStyle = '#e8e8f0';
  ctx.fillRect(6, 4, 5, 92);
  ctx.strokeStyle = '#2b2233';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 4, 5, 92);
  shape(ctx, s.visualStyle, 'ellipse', 3, 0, 11, 11, '#ffd23a', { shine: false });
  ctx.fillStyle = '#ff5a5f';
  ctx.beginPath();
  ctx.moveTo(11, 10);
  ctx.lineTo(44, 24);
  ctx.lineTo(11, 38);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2b2233';
  ctx.lineWidth = 2;
  ctx.stroke();
}

// --- backgrounds --------------------------------------------------------------------------------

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
    // Cartoon: a thick dark line along the ridge. Hand-drawn: a thin pencil line.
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
  layer(far, 190, 40, 1);
  layer(hill, 140, 36, 3);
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
      // Thick outline behind the whole cloud, so the puffs merge into one shape.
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
  ctx.globalAlpha = 1;
  return w;
}

/** Sky texture size: the game size rounded up to whole "big pixels" of the pixel-art look. */
export const SKY_W = Math.ceil(GAME_WIDTH / PIXEL_ART_BLOCK) * PIXEL_ART_BLOCK;
export const SKY_H = Math.ceil(GAME_HEIGHT / PIXEL_ART_BLOCK) * PIXEL_ART_BLOCK;

function drawSky(ctx, s, w, h) {
  const c = backdropColors(s.skyColor, s.groundColor, s.visualStyle);
  const image = ctx.createImageData(w, h);
  if (s.visualStyle === 'pixel-art') {
    // One dither dot per big pixel, on the levels of the pixel-art palette (see skyPixels).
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

/** Texture keys that must be re-filtered when the style changes. */
const KEYS = [
  'tile_dirt',
  'tile_top',
  'tile_plat',
  'hero_idle',
  'hero_walk1',
  'hero_walk2',
  'hero_jump',
  'walker_a',
  'walker_b',
  'bat_a',
  'bat_b',
  'coin_0',
  'coin_1',
  'coin_2',
  'flag',
  'bg_sky',
  'bg_hills',
  'bg_clouds',
];

/** Create (first call) or redraw (later calls) every placeholder texture from the settings. */
export function buildTextures(scene, s) {
  const T = TILE;
  canvasTexture(scene, 'tile_dirt', T, T, (c) => drawDirt(c, s));
  canvasTexture(scene, 'tile_top', T, T, (c) => drawGrassTop(c, s));
  canvasTexture(scene, 'tile_plat', T, T, (c) => drawPlatformTile(c, s));
  for (const pose of ['idle', 'walk1', 'walk2', 'jump'])
    canvasTexture(scene, `hero_${pose}`, 32, 40, (c) => drawHero(c, s, pose));
  canvasTexture(scene, 'walker_a', 36, 26, (c) => drawWalker(c, s, false));
  canvasTexture(scene, 'walker_b', 36, 26, (c) => drawWalker(c, s, true));
  canvasTexture(scene, 'bat_a', 36, 26, (c) => drawBat(c, s, true));
  canvasTexture(scene, 'bat_b', 36, 26, (c) => drawBat(c, s, false));
  [24, 14, 6].forEach((w, i) =>
    canvasTexture(scene, `coin_${i}`, 24, 24, (c) => drawCoin(c, s, w)),
  );
  canvasTexture(scene, 'flag', 48, 96, (c) => drawFlag(c, s));
  canvasTexture(scene, 'bg_sky', SKY_W, SKY_H, (c, w, h) => drawSky(c, s, w, h));
  canvasTexture(scene, 'bg_hills', 480, GAME_HEIGHT, (c, w, h) => drawHills(c, s, w, h));
  canvasTexture(scene, 'bg_clouds', 480, GAME_HEIGHT, (c, w) => drawClouds(c, s, w));
  // Crisp pixels for the pixel-art style, smooth filtering otherwise.
  const mode =
    s.visualStyle === 'pixel-art'
      ? Phaser.Textures.FilterMode.NEAREST
      : Phaser.Textures.FilterMode.LINEAR;
  for (const key of KEYS) scene.textures.get(key).setFilter(mode);
}

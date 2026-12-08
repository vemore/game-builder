// Procedural placeholder graphics, drawn on canvas textures. They are redrawn in place (same keys)
// whenever the style or a colour changes, so sprites already on screen update instantly.
import { shape, shade, mix, rng, clear, OUTLINE } from './draw.js';
import { TILE } from './context.js';
import { leafColor } from './palette.js';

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

// --- terrain ------------------------------------------------------------------------------------

function drawGrass(ctx, s) {
  const base = s.grassColor;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TILE, TILE);
  const rand = rng(11);
  const style = s.visualStyle;
  for (let i = 0; i < 9; i++) {
    const x = rand.int(2, TILE - 6);
    const y = rand.int(2, TILE - 6);
    ctx.fillStyle = rand() < 0.5 ? shade(base, -0.12) : shade(base, 0.12);
    ctx.strokeStyle = ctx.fillStyle;
    if (style === 'pixel-art') {
      ctx.fillRect(x, y, 4, 4);
    } else if (style === 'cartoon') {
      ctx.beginPath();
      ctx.ellipse(x + 2, y + 2, 3.5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y + 5);
      ctx.lineTo(x + 2, y);
      ctx.moveTo(x + 4, y + 5);
      ctx.lineTo(x + 5, y + 1);
      ctx.stroke();
    }
  }
}

function drawWater(ctx, s) {
  ctx.fillStyle = s.waterColor;
  ctx.fillRect(0, 0, TILE, TILE);
  ctx.strokeStyle = shade(s.waterColor, 0.35);
  ctx.lineWidth = s.visualStyle === 'pixel-art' ? 3 : 2;
  for (const y of [9, 24]) {
    ctx.beginPath();
    for (let x = 0; x <= TILE; x += s.visualStyle === 'pixel-art' ? 4 : 1) {
      const yy = y + Math.sin((x / TILE) * Math.PI * 2) * 2.5;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
}

function drawSand(ctx, s) {
  ctx.fillStyle = mix('#e8d9a0', s.grassColor, 0.15);
  ctx.fillRect(0, 0, TILE, TILE);
}

function drawTree(ctx, s, ground) {
  const st = s.visualStyle;
  shape(ctx, st, 'rect', 20, 34, 10, 28, '#8a5a34', { radius: 3 });
  const leaf = leafColor(ground);
  shape(ctx, st, 'ellipse', 3, 18, 28, 26, shade(leaf, -0.1), { shine: false });
  shape(ctx, st, 'ellipse', 19, 18, 28, 26, shade(leaf, -0.1), { shine: false });
  shape(ctx, st, 'ellipse', 8, 2, 34, 32, leaf);
}

function drawRock(ctx, s) {
  shape(ctx, s.visualStyle, 'ellipse', 1, 4, 30, 22, '#9aa0a8');
  shape(ctx, s.visualStyle, 'ellipse', 9, 7, 12, 6, '#c1c6cc', { outline: null, shine: false });
}

function drawDeco(ctx, s, kind) {
  const colors = ['#ffffff', '#ffd23a', '#ff7aa8'];
  ctx.fillStyle = '#2e8b4a';
  ctx.fillRect(5, 6, 2, 6);
  shape(ctx, s.visualStyle, 'ellipse', 1, 0, 10, 8, colors[kind], { outline: null, shine: false });
  ctx.fillStyle = '#ffb800';
  ctx.fillRect(5, 3, 3, 2);
}

function drawShadow(ctx, w, h) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

// --- characters ---------------------------------------------------------------------------------

function drawEye(ctx, style, x, y, look = 0) {
  shape(ctx, style, 'ellipse', x, y, 7, 8, '#ffffff', { outline: '#2b2233', shine: false });
  ctx.fillStyle = '#2b2233';
  ctx.fillRect(x + 2.5 + look, y + 3, 3, 4);
}

/** Hero frames: dir = 'down' | 'up' | 'side' (side faces right; flip it for left), step = 0 | 1. */
function drawHero(ctx, s, dir, step) {
  const st = s.visualStyle;
  const color = s.heroColor;
  const foot = shade(color, -0.5);
  const lift = step === 0 ? [0, 3] : [3, 0];
  if (dir === 'side') {
    shape(ctx, st, 'rect', 8, 30 - lift[0], 8, 7, foot, { radius: 3, shine: false });
    shape(ctx, st, 'rect', 14, 30 - lift[1], 8, 7, foot, { radius: 3, shine: false });
  } else {
    shape(ctx, st, 'rect', 5, 30 - lift[0], 8, 7, foot, { radius: 3, shine: false });
    shape(ctx, st, 'rect', 15, 30 - lift[1], 8, 7, foot, { radius: 3, shine: false });
  }
  shape(ctx, st, 'rect', 3, 10, 22, 24, color, { radius: 9 });
  // Head with hair.
  shape(ctx, st, 'ellipse', 3, 1, 22, 20, '#ffd6a8');
  if (dir === 'down') {
    drawEye(ctx, st, 6, 8, 0);
    drawEye(ctx, st, 15, 8, 0);
    ctx.fillStyle = '#6b3f1d';
    ctx.fillRect(5, 2, 18, 4);
  } else if (dir === 'up') {
    shape(ctx, st, 'ellipse', 3, 1, 22, 20, '#6b3f1d');
  } else {
    drawEye(ctx, st, 14, 8, 1);
    ctx.fillStyle = '#6b3f1d';
    ctx.fillRect(4, 2, 16, 5);
    ctx.fillRect(4, 2, 5, 12);
  }
}

function drawEnemy(ctx, s, step) {
  const st = s.visualStyle;
  const squash = step === 0 ? 0 : 3;
  shape(ctx, st, 'ellipse', 1, 5 + squash, 28, 22 - squash, '#c05cff');
  drawEye(ctx, st, 5, 9 + squash, 0);
  drawEye(ctx, st, 16, 9 + squash, 0);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(4, 8 + squash);
  ctx.lineTo(12, 11 + squash);
  ctx.moveTo(26, 8 + squash);
  ctx.lineTo(18, 11 + squash);
  ctx.stroke();
}

function drawGem(ctx, s) {
  ctx.fillStyle = '#4fe3ff';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(10, 1);
  ctx.lineTo(19, 9);
  ctx.lineTo(10, 23);
  ctx.lineTo(1, 9);
  ctx.closePath();
  ctx.fill();
  if (s.visualStyle !== 'pixel-art') ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.moveTo(10, 3);
  ctx.lineTo(15, 9);
  ctx.lineTo(10, 9);
  ctx.closePath();
  ctx.fill();
}

function drawExit(ctx, s, open) {
  const st = s.visualStyle;
  shape(ctx, st, 'ellipse', 2, 4, 40, 46, open ? '#7a5cff' : '#8a8f98');
  shape(ctx, st, 'ellipse', 9, 12, 26, 32, open ? '#e9a6ff' : '#4a4f58', {
    outline: null,
    shine: false,
  });
  shape(ctx, st, 'ellipse', 15, 20, 14, 18, open ? '#ffffff' : '#2d3138', {
    outline: null,
    shine: false,
  });
}

/** Create (first call) or redraw (later calls) every placeholder texture from the settings. */
export function buildTextures(scene, s, ground = s.grassColor) {
  const T = TILE;
  const keys = [];
  const add = (key, w, h, draw) => {
    canvasTexture(scene, key, w, h, draw);
    keys.push(key);
  };
  add('grass', T, T, (c) => drawGrass(c, s));
  add('water', T, T, (c) => drawWater(c, s));
  add('sand', T, T, (c) => drawSand(c, s));
  add('tree', 50, 64, (c) => drawTree(c, s, ground));
  add('rock', 32, 30, (c) => drawRock(c, s));
  for (let k = 0; k < 3; k++) add(`deco_${k}`, 12, 12, (c) => drawDeco(c, s, k));
  add('shadow', 28, 10, (c, w, h) => drawShadow(c, w, h));
  for (const dir of ['down', 'up', 'side'])
    for (const step of [0, 1]) add(`hero_${dir}_${step}`, 28, 38, (c) => drawHero(c, s, dir, step));
  for (const step of [0, 1]) add(`enemy_${step}`, 30, 28, (c) => drawEnemy(c, s, step));
  add('gem', 20, 24, (c) => drawGem(c, s));
  add('exit_closed', 44, 52, (c) => drawExit(c, s, false));
  add('exit_open', 44, 52, (c) => drawExit(c, s, true));
  const mode =
    s.visualStyle === 'pixel-art'
      ? Phaser.Textures.FilterMode.NEAREST
      : Phaser.Textures.FilterMode.LINEAR;
  for (const key of keys) scene.textures.get(key).setFilter(mode);
}

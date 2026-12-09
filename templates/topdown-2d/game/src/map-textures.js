// Procedural graphics of the map shapes (GB-145): the floor pattern of each layout, roads, walls,
// pontoons, buildings, space stations and the props of each layout (lamps, crates, pillars, palm
// trees, cacti, boulders, asteroids, blocks). Drawn in the visual style of the game, in colours
// taken from the ground of the theme where it makes sense, and redrawn in place with the others.
import { shape, shade, mix, rng } from './draw.js';
import { TILE } from './context.js';

const ASPHALT = '#4b4f58';

/** Floor of a layout (the `grass` texture): tufts for a meadow, slabs for a city, stars in space... */
export function drawFloor(ctx, s, layout) {
  const base = s.grassColor;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TILE, TILE);
  const rand = rng(11);
  const pixel = s.visualStyle === 'pixel-art';
  if (layout === 'streets') {
    // Paving slabs.
    ctx.strokeStyle = shade(base, -0.18);
    ctx.lineWidth = pixel ? 2 : 1.5;
    ctx.strokeRect(1, 1, TILE / 2 - 1, TILE / 2 - 1);
    ctx.strokeRect(TILE / 2, 1, TILE / 2 - 1, TILE / 2 - 1);
    ctx.strokeRect(1, TILE / 2, TILE - 2, TILE / 2 - 1);
    return;
  }
  if (layout === 'rooms') {
    // Flagstones.
    ctx.strokeStyle = shade(base, -0.25);
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, TILE - 2, TILE - 2);
    ctx.fillStyle = shade(base, 0.08);
    ctx.fillRect(3, 3, TILE / 2 - 4, TILE / 2 - 4);
    return;
  }
  if (layout === 'space') {
    // A dark sky with stars.
    ctx.fillStyle = shade(base, -0.55);
    ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = rand() < 0.3 ? '#ffe9a8' : '#ffffff';
      const size = rand() < 0.25 ? 2 : 1;
      ctx.fillRect(rand.int(1, TILE - 3), rand.int(1, TILE - 3), size, size);
    }
    return;
  }
  if (layout === 'dunes' || layout === 'islands') {
    // Sand grains and small ripples.
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = rand() < 0.5 ? shade(base, -0.1) : shade(base, 0.12);
      ctx.fillRect(rand.int(1, TILE - 3), rand.int(1, TILE - 3), 2, 2);
    }
    return;
  }
  // meadow and open: small tufts (or soft dots) of a lighter and a darker shade.
  const style = s.visualStyle;
  for (let i = 0; i < 9; i++) {
    const x = rand.int(2, TILE - 6);
    const y = rand.int(2, TILE - 6);
    ctx.fillStyle = rand() < 0.5 ? shade(base, -0.12) : shade(base, 0.12);
    ctx.strokeStyle = ctx.fillStyle;
    if (style === 'pixel-art') {
      ctx.fillRect(x, y, 4, 4);
    } else if (style === 'cartoon' || layout === 'open') {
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

/** Small decoration of a layout (`deco_<kind>`, 12 x 12): flowers, pebbles, stars, shells... */
export function drawDeco(ctx, s, kind, layout) {
  const st = s.visualStyle;
  const flat = { outline: null, shine: false };
  if (layout === 'meadow') {
    const colors = ['#ffffff', '#ffd23a', '#ff7aa8'];
    ctx.fillStyle = '#2e8b4a';
    ctx.fillRect(5, 6, 2, 6);
    shape(ctx, st, 'ellipse', 1, 0, 10, 8, colors[kind], flat);
    ctx.fillStyle = '#ffb800';
    ctx.fillRect(5, 3, 3, 2);
  } else if (layout === 'space') {
    // Twinkles and a tiny crater.
    if (kind === 2) {
      shape(ctx, st, 'ellipse', 2, 3, 8, 6, shade(s.grassColor, -0.7), flat);
      return;
    }
    ctx.fillStyle = kind === 0 ? '#ffffff' : '#9fd8ff';
    ctx.fillRect(5, 1, 2, 10);
    ctx.fillRect(1, 5, 10, 2);
  } else if (layout === 'islands') {
    // Shells and starfish.
    const color = ['#ffd9c2', '#ff9a7a', '#fff1d6'][kind];
    shape(ctx, st, 'ellipse', 2, 3, 8, 7, color, { shine: false });
  } else if (layout === 'rooms') {
    // Cracks and pebbles.
    ctx.strokeStyle = shade(s.grassColor, -0.4);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(1, 2 + kind * 2);
    ctx.lineTo(6, 6);
    ctx.lineTo(11, 4 + kind);
    ctx.stroke();
  } else if (layout === 'dunes') {
    // Pebbles and dry grass.
    if (kind === 0) {
      ctx.strokeStyle = shade(s.grassColor, -0.35);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(3, 11);
      ctx.lineTo(2, 3);
      ctx.moveTo(6, 11);
      ctx.lineTo(6, 1);
      ctx.moveTo(9, 11);
      ctx.lineTo(10, 4);
      ctx.stroke();
      return;
    }
    shape(ctx, st, 'ellipse', 2, 4, 8, 6, shade(s.grassColor, -0.25 - kind * 0.08), flat);
  } else {
    // streets / open: confetti of the ground colour.
    const color = [shade(s.grassColor, 0.25), shade(s.grassColor, -0.2), '#ffffff'][kind];
    shape(ctx, st, 'ellipse', 3, 3, 6, 6, color, flat);
  }
}

// --- terrain tiles ------------------------------------------------------------------------------

function drawRoad(ctx, s) {
  const base = mix(ASPHALT, s.grassColor, 0.12);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TILE, TILE);
  const rand = rng(5);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = rand() < 0.5 ? shade(base, 0.1) : shade(base, -0.1);
    ctx.fillRect(rand.int(1, TILE - 3), rand.int(1, TILE - 3), 2, 2);
  }
}

/** Roof of a building, seen from above (tiled over the building). */
function drawRoof(ctx, s) {
  const base = mix('#a65a48', s.grassColor, 0.3);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TILE, TILE);
  ctx.fillStyle = shade(base, -0.18);
  for (let y = 0; y < TILE; y += 8) ctx.fillRect(0, y + 6, TILE, 2);
  ctx.fillStyle = shade(base, 0.15);
  for (let y = 0; y < TILE; y += 8) ctx.fillRect(0, y, TILE, 1);
}

/** Front of a building, with windows (tiled along its bottom row). */
function drawFacade(ctx, s, h) {
  const base = mix('#d8c8a8', s.grassColor, 0.2);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TILE, h);
  ctx.fillStyle = '#5d86b8';
  ctx.fillRect(5, 3, 8, h - 6);
  ctx.fillRect(TILE - 13, 3, 8, h - 6);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(5, 3, 3, h - 6);
  ctx.fillRect(TILE - 13, 3, 3, h - 6);
  ctx.fillStyle = shade(base, -0.3);
  ctx.fillRect(0, h - 2, TILE, 2);
}

/** Top of a solid wall (rooms). */
function drawWall(ctx, s) {
  const base = mix(shade(s.grassColor, -0.45), '#3a3644', 0.4);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TILE, TILE);
  ctx.fillStyle = shade(base, 0.12);
  ctx.fillRect(3, 3, TILE / 2 - 5, TILE / 2 - 5);
  ctx.fillRect(TILE / 2 + 2, TILE / 2 + 2, TILE / 2 - 5, TILE / 2 - 5);
}

/** Face of a wall seen from the room below it: bricks. */
function drawWallFace(ctx, s) {
  const base = mix(shade(s.grassColor, -0.2), '#6d6878', 0.4);
  ctx.fillStyle = shade(base, -0.35);
  ctx.fillRect(0, 0, TILE, TILE);
  const bh = TILE / 4;
  for (let row = 0; row < 4; row++) {
    const off = row % 2 ? TILE / 4 : 0;
    for (let x = -off; x < TILE; x += TILE / 2) {
      ctx.fillStyle = row === 0 ? shade(base, 0.12) : base;
      ctx.fillRect(x + 1, row * bh + 1, TILE / 2 - 2, bh - 2);
    }
  }
}

/** Wooden planks of a pontoon. */
function drawDeck(ctx, s) {
  const base = '#a8743f';
  ctx.fillStyle = shade(base, -0.35);
  ctx.fillRect(0, 0, TILE, TILE);
  for (let x = 0; x < TILE; x += 8) {
    ctx.fillStyle = (x / 8) % 2 ? base : shade(base, 0.1);
    ctx.fillRect(x + 1, 0, 6, TILE);
  }
  ctx.fillStyle = shade(base, -0.45);
  ctx.fillRect(0, 2, TILE, 2);
  ctx.fillRect(0, TILE - 4, TILE, 2);
  if (s.visualStyle !== 'pixel-art') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (const x of [4, 20]) ctx.fillRect(x, 8, 2, 2);
  }
}

/** Metal panels of a space station. */
function drawStation(ctx) {
  const base = '#a7b0c2';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TILE, TILE);
  ctx.strokeStyle = shade(base, -0.3);
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, TILE - 2, TILE - 2);
  ctx.fillStyle = shade(base, -0.35);
  for (const [x, y] of [
    [4, 4],
    [TILE - 6, 4],
    [4, TILE - 6],
    [TILE - 6, TILE - 6],
  ])
    ctx.fillRect(x, y, 2, 2);
  ctx.fillStyle = '#5be0ff';
  ctx.fillRect(TILE / 2 - 3, TILE / 2 - 3, 6, 6);
}

/** Crescent of a dune ridge (light side, dark side), purely visual. */
function drawDune(ctx, s, w, h) {
  ctx.lineWidth = 3;
  ctx.strokeStyle = shade(s.grassColor, 0.22);
  ctx.beginPath();
  ctx.ellipse(w / 2, h, w / 2 - 2, h - 3, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = shade(s.grassColor, -0.16);
  ctx.beginPath();
  ctx.ellipse(w / 2, h + 3, w / 2 - 6, h - 4, 0, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();
}

// --- props --------------------------------------------------------------------------------------

function drawLamp(ctx, s) {
  const st = s.visualStyle;
  shape(ctx, st, 'rect', 10, 10, 5, 34, '#5b6270', { radius: 2, shine: false });
  shape(ctx, st, 'rect', 6, 40, 13, 6, '#3f4450', { radius: 2, shine: false });
  shape(ctx, st, 'ellipse', 3, 1, 19, 13, '#ffe27a');
}

function drawCrate(ctx, s, layout) {
  const st = s.visualStyle;
  const wood = layout === 'space' ? '#8d97a8' : '#b07a3e';
  shape(ctx, st, 'rect', 2, 4, 26, 24, wood, { radius: 3 });
  ctx.strokeStyle = shade(wood, -0.35);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(6, 8);
  ctx.lineTo(24, 24);
  ctx.moveTo(24, 8);
  ctx.lineTo(6, 24);
  ctx.stroke();
}

function drawPillar(ctx, s) {
  const st = s.visualStyle;
  const stone = mix('#b9b4c4', s.grassColor, 0.25);
  shape(ctx, st, 'rect', 3, 32, 24, 8, shade(stone, -0.2), { radius: 2, shine: false });
  shape(ctx, st, 'rect', 6, 6, 18, 30, stone, { radius: 3 });
  shape(ctx, st, 'rect', 3, 1, 24, 8, shade(stone, 0.1), { radius: 2, shine: false });
}

function drawPalm(ctx, s) {
  const st = s.visualStyle;
  shape(ctx, st, 'rect', 21, 26, 8, 36, '#9a6a3a', { radius: 3 });
  const leaf = '#3fae55';
  shape(ctx, st, 'ellipse', 1, 14, 26, 12, shade(leaf, -0.12), { shine: false });
  shape(ctx, st, 'ellipse', 23, 14, 26, 12, shade(leaf, -0.12), { shine: false });
  shape(ctx, st, 'ellipse', 8, 4, 16, 18, leaf, { shine: false });
  shape(ctx, st, 'ellipse', 26, 4, 16, 18, leaf, { shine: false });
  shape(ctx, st, 'ellipse', 18, 10, 14, 12, shade(leaf, 0.12));
}

function drawCactus(ctx, s) {
  const st = s.visualStyle;
  const green = '#4f9e57';
  shape(ctx, st, 'rect', 1, 12, 8, 16, green, { radius: 4, shine: false });
  shape(ctx, st, 'rect', 21, 8, 8, 16, green, { radius: 4, shine: false });
  shape(ctx, st, 'rect', 10, 2, 10, 38, green, { radius: 5 });
}

/** Rock in the colour of the ground (sandstone in the desert). */
function drawBoulder(ctx, s) {
  const stone = mix('#a58a6a', s.grassColor, 0.35);
  shape(ctx, s.visualStyle, 'ellipse', 1, 4, 30, 24, shade(stone, -0.1));
  shape(ctx, s.visualStyle, 'ellipse', 8, 7, 13, 7, shade(stone, 0.2), {
    outline: null,
    shine: false,
  });
}

function drawAsteroid(ctx, s) {
  const st = s.visualStyle;
  const rock = '#8c7f78';
  shape(ctx, st, 'ellipse', 1, 2, 30, 26, rock);
  const flat = { outline: null, shine: false };
  shape(ctx, st, 'ellipse', 7, 9, 8, 6, shade(rock, -0.3), flat);
  shape(ctx, st, 'ellipse', 18, 15, 7, 5, shade(rock, -0.3), flat);
  shape(ctx, st, 'ellipse', 14, 5, 5, 4, shade(rock, -0.25), flat);
}

/** A big toy block in a colour that stands out from the ground. */
function drawBlock(ctx, s) {
  const color = mix(shade(s.grassColor, -0.35), '#ffffff', 0.1);
  shape(ctx, s.visualStyle, 'rect', 2, 2, 28, 28, color, { radius: 6 });
}

/**
 * Every map texture, through `add(key, w, h, draw)` (textures.js). Props stand on their feet
 * (origin 0.5, 1); terrain tiles are tiled.
 */
export function addMapTextures(add, s, layout) {
  const T = TILE;
  add('road', T, T, (c) => drawRoad(c, s));
  add('roof', T, T, (c) => drawRoof(c, s));
  add('facade', T, 14, (c, w, h) => drawFacade(c, s, h));
  add('wall', T, T, (c) => drawWall(c, s));
  add('wallface', T, T, (c) => drawWallFace(c, s));
  add('deck', T, T, (c) => drawDeck(c, s));
  add('station', T, T, (c) => drawStation(c));
  add('dune', 96, 18, (c, w, h) => drawDune(c, s, w, h));
  add('lamp', 25, 48, (c) => drawLamp(c, s));
  add('crate', 30, 30, (c) => drawCrate(c, s, layout));
  add('pillar', 30, 42, (c) => drawPillar(c, s));
  add('palm', 50, 64, (c) => drawPalm(c, s));
  add('cactus', 30, 42, (c) => drawCactus(c, s));
  add('boulder', 32, 30, (c) => drawBoulder(c, s));
  add('asteroid', 32, 30, (c) => drawAsteroid(c, s));
  add('block', 32, 32, (c) => drawBlock(c, s));
}

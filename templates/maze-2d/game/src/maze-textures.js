// Graphics of the maze only (the others are those of the top-down adventure, textures.js and
// map-textures.js, kept identical): hedges for a meadow maze and the soft light of the torch.
import { clear, shade } from './draw.js';
import { TILE } from './context.js';
import { leafColor } from './palette.js';

/** Top of a hedge, seen from above: round leaves in the foliage colour of the ground. */
function drawHedge(ctx, s, ground) {
  const leaf = leafColor(ground);
  ctx.fillStyle = shade(leaf, -0.15);
  ctx.fillRect(0, 0, TILE, TILE);
  const pixel = s.visualStyle === 'pixel-art';
  const blobs = [
    [10, 10, 9],
    [28, 9, 8],
    [19, 22, 10],
    [8, 31, 8],
    [31, 30, 9],
  ];
  for (const [x, y, r] of blobs) {
    ctx.fillStyle = leaf;
    if (pixel) ctx.fillRect(x - r, y - r, r * 2, r * 2);
    else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = shade(leaf, 0.18);
    if (pixel) ctx.fillRect(x - r / 2, y - r / 2, r / 2, r / 2);
    else {
      ctx.beginPath();
      ctx.arc(x - r / 3, y - r / 3, r / 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Side of a hedge seen from the path below it: darker leaves and a shadow at the foot. */
function drawHedgeFace(ctx, s, ground) {
  drawHedge(ctx, s, ground);
  const leaf = leafColor(ground);
  ctx.fillStyle = shade(leaf, -0.35);
  ctx.fillRect(0, TILE * 0.55, TILE, TILE * 0.45);
  ctx.fillStyle = shade(leaf, -0.2);
  for (let x = 2; x < TILE; x += 8) ctx.fillRect(x, TILE * 0.6, 4, TILE * 0.3);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, TILE - 4, TILE, 4);
}

/** The light of the torch: white in the middle, fading to nothing (erased from the darkness). */
function drawLight(ctx, w) {
  const r = w / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, w);
}

/** Size (px) of the light texture; it is scaled to the `lightRadius` parameter. */
export const LIGHT_SIZE = 256;

/** Create (first call) or redraw (later calls) the maze textures, like buildTextures. */
export function buildMazeTextures(scene, s, ground = s.grassColor) {
  const add = (key, w, h, draw) => {
    const tex = scene.textures.exists(key)
      ? scene.textures.get(key)
      : scene.textures.createCanvas(key, w, h);
    clear(tex.context);
    draw(tex.context, w, h);
    tex.refresh();
    tex.setFilter(
      s.visualStyle === 'pixel-art' && key !== 'light'
        ? Phaser.Textures.FilterMode.NEAREST
        : Phaser.Textures.FilterMode.LINEAR,
    );
  };
  add('hedge', TILE, TILE, (c) => drawHedge(c, s, ground));
  add('hedgeface', TILE, TILE, (c) => drawHedgeFace(c, s, ground));
  add('light', LIGHT_SIZE, LIGHT_SIZE, (c, w) => drawLight(c, w));
}

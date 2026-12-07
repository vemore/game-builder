// Tiny 2D canvas drawing toolkit used to generate placeholder graphics when no asset is available.
// Three visual styles share one API: 'pixel-art' (blocky), 'cartoon' (smooth + thick outline) and
// 'hand-drawn' (wobbly sketch lines). Every game graphic is drawn through shape() so that changing
// the visualStyle parameter restyles the whole game at once.

import { outlineWidth } from '/vendor/gb-style.js';

export const OUTLINE = '#2b2233';

/** Small deterministic random generator (mulberry32). Same seed -> same sequence. */
export function rng(seed) {
  let a = seed >>> 0 || 1;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = (min, max) => Math.floor(min + next() * (max - min + 1)); // inclusive
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  next.shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  return next;
}

/** "#rrggbb" -> [r, g, b]. */
export function parseHex(hex) {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h.padEnd(6, '0').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** [r, g, b] -> "#rrggbb". */
export function toHex(rgb) {
  return (
    '#' +
    rgb
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

/** "#rrggbb" -> 0xrrggbb (Phaser tint / fill colours). */
export function hexToInt(hex) {
  return parseInt(String(hex).replace('#', '').slice(0, 6), 16);
}

/** Mix two colours. t = 0 gives a, t = 1 gives b. */
export function mix(a, b, t) {
  const A = parseHex(a);
  const B = parseHex(b);
  return toHex(A.map((v, i) => v + (B[i] - v) * t));
}

/** amount > 0 lightens, amount < 0 darkens (range -1..1). */
export function shade(hex, amount) {
  return amount >= 0 ? mix(hex, '#ffffff', amount) : mix(hex, '#000000', -amount);
}

export function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// --- path helpers -----------------------------------------------------------------------------

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function ellipsePath(ctx, cx, cy, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.closePath();
}

/** Closed smooth path through jittered points: gives the "pencil" look of the hand-drawn style. */
function wobblyPath(ctx, kind, x, y, w, h, seed, amount) {
  const rand = rng(seed);
  const pts = [];
  if (kind === 'ellipse') {
    const steps = 20;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const j = 1 + (rand() - 0.5) * amount * 0.12;
      pts.push([x + w / 2 + Math.cos(a) * (w / 2) * j, y + h / 2 + Math.sin(a) * (h / 2) * j]);
    }
  } else {
    const per = 9;
    const edge = (x0, y0, x1, y1) => {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / per));
      for (let i = 0; i < n; i++) {
        const t = i / n;
        pts.push([
          x0 + (x1 - x0) * t + (rand() - 0.5) * amount,
          y0 + (y1 - y0) * t + (rand() - 0.5) * amount,
        ]);
      }
    };
    edge(x, y, x + w, y);
    edge(x + w, y, x + w, y + h);
    edge(x + w, y + h, x, y + h);
    edge(x, y + h, x, y);
  }
  ctx.beginPath();
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const first = mid(pts[pts.length - 1], pts[0]);
  ctx.moveTo(first[0], first[1]);
  for (let i = 0; i < pts.length; i++) {
    const m = mid(pts[i], pts[(i + 1) % pts.length]);
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  ctx.closePath();
}

// --- pixel style helpers ----------------------------------------------------------------------

function pixelEllipse(ctx, cx, cy, rx, ry, cell, color) {
  ctx.fillStyle = color;
  for (let yy = -ry; yy < ry; yy += cell) {
    const yc = yy + cell / 2;
    const half = rx * Math.sqrt(Math.max(0, 1 - (yc / ry) * (yc / ry)));
    const hw = Math.round(half / cell) * cell;
    if (hw > 0) ctx.fillRect(Math.round(cx - hw), Math.round(cy + yy), hw * 2, cell);
  }
}

/**
 * Draw one filled shape in the requested style.
 * @param {CanvasRenderingContext2D} ctx
 * @param {'pixel-art'|'cartoon'|'hand-drawn'} style
 * @param {'rect'|'ellipse'} kind
 * @param {object} opts { radius, outline (colour or null), seed, shine (boolean, default true) }
 */
export function shape(ctx, style, kind, x, y, w, h, fill, opts = {}) {
  const outline = opts.outline === undefined ? OUTLINE : opts.outline;
  const shine = opts.shine !== false;
  const radius = opts.radius ?? Math.min(w, h) * 0.3;
  ctx.save();
  if (style === 'pixel-art') {
    const cell = Math.max(2, Math.round(Math.min(w, h) / 9));
    const x0 = Math.round(x / cell) * cell;
    const y0 = Math.round(y / cell) * cell;
    const w0 = Math.max(cell * 2, Math.round(w / cell) * cell);
    const h0 = Math.max(cell * 2, Math.round(h / cell) * cell);
    if (kind === 'ellipse') {
      const cx = x0 + w0 / 2;
      const cy = y0 + h0 / 2;
      if (outline) pixelEllipse(ctx, cx, cy, w0 / 2 + cell, h0 / 2 + cell, cell, outline);
      pixelEllipse(ctx, cx, cy, w0 / 2, h0 / 2, cell, fill);
      if (shine)
        pixelEllipse(
          ctx,
          cx - w0 * 0.12,
          cy - h0 * 0.22,
          w0 * 0.22,
          h0 * 0.14,
          cell,
          shade(fill, 0.3),
        );
    } else {
      if (outline) {
        ctx.fillStyle = outline;
        ctx.fillRect(x0, y0, w0, h0);
        ctx.clearRect(x0, y0, cell, cell);
        ctx.clearRect(x0 + w0 - cell, y0, cell, cell);
        ctx.clearRect(x0, y0 + h0 - cell, cell, cell);
        ctx.clearRect(x0 + w0 - cell, y0 + h0 - cell, cell, cell);
      }
      const inset = outline ? cell : 0;
      ctx.fillStyle = fill;
      ctx.fillRect(x0 + inset, y0 + inset, w0 - inset * 2, h0 - inset * 2);
      if (shine) {
        ctx.fillStyle = shade(fill, 0.28);
        ctx.fillRect(x0 + inset, y0 + inset, w0 - inset * 2, cell);
        ctx.fillStyle = shade(fill, -0.22);
        ctx.fillRect(x0 + inset, y0 + h0 - inset - cell, w0 - inset * 2, cell);
      }
    }
  } else if (style === 'hand-drawn') {
    const seed = opts.seed ?? Math.floor(x * 31 + y * 17 + w * 7 + h * 3);
    wobblyPath(ctx, kind, x, y, w, h, seed, 2.2);
    ctx.fillStyle = shade(fill, 0.06);
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Pencil hatching inside the shape.
    ctx.strokeStyle = shade(fill, -0.3);
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1.2;
    for (let i = -h; i < w; i += 5) {
      ctx.beginPath();
      ctx.moveTo(x + i, y + h);
      ctx.lineTo(x + i + h, y);
      ctx.stroke();
    }
    ctx.restore();
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2;
      ctx.stroke();
      wobblyPath(ctx, kind, x, y, w, h, seed + 99, 2.6);
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  } else {
    // cartoon
    if (kind === 'ellipse') ellipsePath(ctx, x + w / 2, y + h / 2, w / 2, h / 2);
    else roundRectPath(ctx, x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (shine) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(x, y, w, h * 0.38);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(x, y + h * 0.78, w, h * 0.22);
      ctx.restore();
    }
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = outlineWidth('cartoon', w, h); // thick comic outline
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Clear a canvas context fully (works after save/restore changes). */
export function clear(ctx) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

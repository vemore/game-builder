import { PNG } from 'pngjs';

/**
 * Cuts a downloaded 2D picture into hero frames (GB-002 follow-up). Pictures found online are
 * very often sprite sheets (a grid of poses, sometimes with a line of text and an opaque
 * background): used as is, the whole sheet would become the player. Pure Node (pngjs), PNG only.
 *
 * Steps: background (existing transparency, or an opaque colour shared by the corners that is
 * flood-filled from the border and made transparent), connected blobs (8-neighbours), merge of
 * blobs that nearly touch (detached eyes, tails), removal of text-like and tiny blobs, then
 *  - one blob left (or a clearly dominant one): a single picture;
 *  - several similar blobs: a sheet, the first row of frames is kept (bottom-centred on a common
 *    canvas so the animation does not jitter);
 *  - nothing sensible: `SpriteUnsupportedError`.
 */

export class SpriteUnsupportedError extends Error {}

export interface SpriteResult {
  kind: 'single' | 'sheet';
  /** PNG files, in animation order. A single picture left untouched is the original bytes. */
  frames: Buffer[];
  width: number;
  height: number;
  /** True for small pictures, which look better scaled without smoothing. */
  pixelArt: boolean;
}

const ALPHA_VISIBLE = 16;
const MIN_ANALYSED_SIDE = 16;
const MAX_BLOBS = 1500;
const MAX_FRAMES = 8;
const BG_CORNER_TOLERANCE = 12;
const BG_FLOOD_TOLERANCE = 30;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  mass: number;
  /** Component labels merged into this blob. */
  labels: number[];
}

const boxW = (b: Box) => b.x1 - b.x0 + 1;
const boxH = (b: Box) => b.y1 - b.y0 + 1;

function colourDistance(px: Uint8Array, i: number, r: number, g: number, b: number): number {
  const o = i * 4;
  return Math.abs(px[o]! - r) + Math.abs(px[o + 1]! - g) + Math.abs(px[o + 2]! - b);
}

/** Opaque colour of the corners (at least three agree and half of the border matches), or null. */
function detectBackground(px: Uint8Array, w: number, h: number): [number, number, number] | null {
  const corners = [0, w - 1, (h - 1) * w, h * w - 1];
  for (const c of corners) {
    if (px[c * 4 + 3]! < 255) return null;
    const [r, g, b] = [px[c * 4]!, px[c * 4 + 1]!, px[c * 4 + 2]!];
    const agree = corners.filter((o) => colourDistance(px, o, r, g, b) <= BG_CORNER_TOLERANCE);
    if (agree.length < 3) continue;
    let match = 0;
    let total = 0;
    const visit = (i: number) => {
      total++;
      if (colourDistance(px, i, r, g, b) <= BG_FLOOD_TOLERANCE) match++;
    };
    for (let x = 0; x < w; x++) {
      visit(x);
      visit((h - 1) * w + x);
    }
    for (let y = 1; y < h - 1; y++) {
      visit(y * w);
      visit(y * w + w - 1);
    }
    return match / total >= 0.5 ? [r, g, b] : null;
  }
  return null;
}

/** Flood-fills the background from the border; returns a mask of the background pixels. */
function floodBackground(
  px: Uint8Array,
  w: number,
  h: number,
  [r, g, b]: [number, number, number],
): Uint8Array {
  const bg = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  const push = (i: number) => {
    if (bg[i] || colourDistance(px, i, r, g, b) > BG_FLOOD_TOLERANCE) return;
    bg[i] = 1;
    stack[top++] = i;
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (top > 0) {
    const i = stack[--top]!;
    const x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < w * (h - 1)) push(i + w);
  }
  return bg;
}

interface Grid {
  cw: number;
  ch: number;
}

const GRID_MAX_CROSSING = 0.05;
/** Share of a cell edge that may be crossed by one shape: more means a line cuts through it. */
const GRID_MAX_EDGE_SHARE = 0.6;

/**
 * Sheets whose sprites touch each other (no empty pixel between two poses) cannot be separated
 * by connected components. When the picture is a regular grid of cells (cell sizes dividing the
 * picture) in which only a few pixels cross the cell lines, and never most of an edge (which
 * would mean a line cuts through a shape), the smallest such grid is returned, so that the few
 * touching pixels can be cut at the lines. Null when no line is crossed at all.
 */
function detectGrid(fg: Uint8Array, w: number, h: number): Grid | null {
  let mass = 0;
  for (let i = 0; i < fg.length; i++) mass += fg[i]!;
  if (mass === 0) return null;
  const sizes = (n: number) => {
    const out: number[] = [];
    for (let c = 8; c <= Math.min(128, n / 2); c++) if (n % c === 0) out.push(c);
    return out;
  };
  /** Pixels crossing the cell lines, or -1 when a line cuts through a shape. */
  const crossing = (cw: number, ch: number) => {
    let total = 0;
    for (let x = cw; x < w; x += cw) {
      for (let y0 = 0; y0 < h; y0 += ch) {
        let n = 0;
        for (let y = y0; y < y0 + ch; y++) if (fg[y * w + x - 1] && fg[y * w + x]) n++;
        if (n > ch * GRID_MAX_EDGE_SHARE) return -1;
        total += n;
      }
    }
    for (let y = ch; y < h; y += ch) {
      for (let x0 = 0; x0 < w; x0 += cw) {
        let n = 0;
        for (let x = x0; x < x0 + cw; x++) if (fg[(y - 1) * w + x] && fg[y * w + x]) n++;
        if (n > cw * GRID_MAX_EDGE_SHARE) return -1;
        total += n;
      }
    }
    return total;
  };
  let best: (Grid & { area: number; n: number }) | null = null;
  for (const cw of sizes(w)) {
    for (const ch of sizes(h)) {
      if ((w / cw) * (h / ch) < 6 || (best && cw * ch >= best.area)) continue;
      const n = crossing(cw, ch);
      if (n >= 0 && n / mass <= GRID_MAX_CROSSING) best = { cw, ch, area: cw * ch, n };
    }
  }
  return best && best.n > 0 ? { cw: best.cw, ch: best.ch } : null;
}

/** Connected components of the foreground mask (8 neighbours): label per pixel and boxes. */
function labelBlobs(fg: Uint8Array, w: number, h: number, grid: Grid | null) {
  const labels = new Int32Array(w * h);
  const boxes: Box[] = [];
  const stack = new Int32Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (!fg[start] || labels[start]) continue;
    const label = boxes.length + 1;
    const box: Box = { x0: w, y0: h, x1: -1, y1: -1, mass: 0, labels: [label] };
    let top = 0;
    stack[top++] = start;
    labels[start] = label;
    while (top > 0) {
      const i = stack[--top]!;
      const x = i % w;
      const y = (i - x) / w;
      const cellX = grid ? Math.floor(x / grid.cw) : 0;
      const cellY = grid ? Math.floor(y / grid.ch) : 0;
      box.mass++;
      if (x < box.x0) box.x0 = x;
      if (x > box.x1) box.x1 = x;
      if (y < box.y0) box.y0 = y;
      if (y > box.y1) box.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const n = ny * w + nx;
          if (grid && (Math.floor(nx / grid.cw) !== cellX || Math.floor(ny / grid.ch) !== cellY)) {
            continue;
          }
          if (fg[n] && !labels[n]) {
            labels[n] = label;
            stack[top++] = n;
          }
        }
      }
    }
    boxes.push(box);
    if (boxes.length > MAX_BLOBS) {
      throw new SpriteUnsupportedError('too many separate shapes');
    }
  }
  return { labels, boxes };
}

/**
 * Attaches small blobs (detached eyes, sparks, a tail tip) to a big blob closer than `gap`
 * pixels. Two big blobs are never merged: frames of a tight sheet must stay apart, and blobs
 * that really touch are already one component.
 */
function mergeNear(boxes: Box[], gap: number): Box[] {
  const SMALL = 0.15;
  const list = boxes.map((b) => ({ ...b, labels: [...b.labels] }));
  const near = (a: Box, b: Box) =>
    a.x0 <= b.x1 + gap && a.x1 >= b.x0 - gap && a.y0 <= b.y1 + gap && a.y1 >= b.y0 - gap;
  list.sort((a, b) => b.mass - a.mass);
  for (let i = list.length - 1; i > 0; i--) {
    const small = list[i]!;
    const big = list.slice(0, i).find((o) => small.mass < o.mass * SMALL && near(small, o));
    if (!big) continue;
    big.x0 = Math.min(big.x0, small.x0);
    big.y0 = Math.min(big.y0, small.y0);
    big.x1 = Math.max(big.x1, small.x1);
    big.y1 = Math.max(big.y1, small.y1);
    big.mass += small.mass;
    big.labels.push(...small.labels);
    list.splice(i, 1);
  }
  return list;
}

/** Drops text lines, specks and other things much smaller than the main shapes. */
function keepSprites(blobs: Box[]): Box[] {
  if (blobs.length === 0) return [];
  const maxMass = Math.max(...blobs.map((b) => b.mass));
  const reference = Math.max(...blobs.filter((b) => b.mass >= maxMass * 0.5).map(boxH));
  return blobs.filter((b) => boxH(b) >= reference * 0.5 && b.mass >= maxMass * 0.04);
}

/** Copies the pixels of one blob into a PNG-ready RGBA canvas, bottom-centred. */
function renderFrame(
  src: Uint8Array,
  labels: Int32Array,
  w: number,
  blob: Box,
  canvasW: number,
  canvasH: number,
): Buffer {
  const out = new PNG({ width: canvasW, height: canvasH });
  const own = new Set(blob.labels);
  const offX = Math.floor((canvasW - boxW(blob)) / 2);
  const offY = canvasH - boxH(blob);
  for (let y = blob.y0; y <= blob.y1; y++) {
    for (let x = blob.x0; x <= blob.x1; x++) {
      const i = y * w + x;
      if (!own.has(labels[i]!)) continue;
      const o = ((y - blob.y0 + offY) * canvasW + (x - blob.x0 + offX)) * 4;
      out.data[o] = src[i * 4]!;
      out.data[o + 1] = src[i * 4 + 1]!;
      out.data[o + 2] = src[i * 4 + 2]!;
      out.data[o + 3] = src[i * 4 + 3]!;
    }
  }
  return PNG.sync.write(out);
}

function similarTo(main: Box, other: Box): boolean {
  const h = boxH(other) / boxH(main);
  const m = other.mass / main.mass;
  return h >= 0.6 && h <= 1 / 0.6 && m >= 0.25 && m <= 4;
}

/** The first row (left to right) of similar blobs; the reading order when no row has two. */
function firstRow(blobs: Box[]): Box[] {
  const sorted = [...blobs].sort((a, b) => a.y0 + a.y1 - (b.y0 + b.y1));
  const heights = blobs.map(boxH).sort((a, b) => a - b);
  const tolerance = heights[Math.floor(heights.length / 2)]! * 0.6;
  const rows: Box[][] = [];
  let rowCentre = -Infinity;
  for (const b of sorted) {
    const centre = (b.y0 + b.y1) / 2;
    const row = rows[rows.length - 1];
    if (row && centre - rowCentre <= tolerance) {
      row.push(b);
      rowCentre = row.reduce((s, o) => s + (o.y0 + o.y1) / 2, 0) / row.length;
    } else {
      rows.push([b]);
      rowCentre = centre;
    }
  }
  const chosen = rows.find((r) => r.length >= 2);
  const list = chosen ?? [...blobs].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  return (chosen ? list.sort((a, b) => a.x0 - b.x0) : list).slice(0, MAX_FRAMES);
}

/**
 * Turns a PNG into hero frames. Throws `SpriteUnsupportedError` when it cannot be cut sensibly
 * or is not a PNG.
 */
export function cutSprites(data: Buffer): SpriteResult {
  let png: PNG;
  try {
    png = PNG.sync.read(data);
  } catch {
    throw new SpriteUnsupportedError('not a readable PNG');
  }
  const { width: w, height: h } = png;
  const px = png.data as unknown as Uint8Array;
  const original = (): SpriteResult => ({
    kind: 'single',
    frames: [data],
    width: w,
    height: h,
    pixelArt: Math.max(w, h) <= 64,
  });
  // Tiny pictures (a single icon) are not analysed.
  if (w < MIN_ANALYSED_SIDE || h < MIN_ANALYSED_SIDE) return original();

  let transparent = 0;
  for (let i = 0; i < w * h; i++) if (px[i * 4 + 3]! < ALPHA_VISIBLE) transparent++;
  const hasAlpha = transparent / (w * h) >= 0.02;

  const fg = new Uint8Array(w * h);
  let backgroundRemoved = false;
  if (hasAlpha) {
    for (let i = 0; i < w * h; i++) fg[i] = px[i * 4 + 3]! >= ALPHA_VISIBLE ? 1 : 0;
  } else {
    const colour = detectBackground(px, w, h);
    // A full opaque picture without a plain background is used as it is.
    if (!colour) return original();
    const bg = floodBackground(px, w, h, colour);
    for (let i = 0; i < w * h; i++) {
      if (bg[i]) px[i * 4 + 3] = 0;
      else fg[i] = 1;
    }
    backgroundRemoved = true;
  }

  const { labels, boxes } = labelBlobs(fg, w, h, detectGrid(fg, w, h));
  const gap = Math.min(8, Math.max(2, Math.round(Math.max(w, h) * 0.008)));
  const sprites = keepSprites(mergeNear(boxes, gap));
  if (sprites.length === 0) throw new SpriteUnsupportedError('nothing left in the picture');

  const main = sprites.reduce((a, b) => (b.mass > a.mass ? b : a));
  const similar = sprites.filter((b) => b === main || similarTo(main, b));

  if (similar.length === 1) {
    const total = sprites.reduce((s, b) => s + b.mass, 0);
    if (sprites.length > 1 && main.mass < total * 0.6) {
      throw new SpriteUnsupportedError('several different pictures');
    }
    if (!backgroundRemoved && sprites.length === 1) return original();
    const frame = renderFrame(px, labels, w, main, boxW(main), boxH(main));
    return {
      kind: 'single',
      frames: [frame],
      width: boxW(main),
      height: boxH(main),
      pixelArt: Math.max(boxW(main), boxH(main)) <= 64,
    };
  }

  const row = firstRow(similar);
  const canvasW = Math.max(...row.map(boxW));
  const canvasH = Math.max(...row.map(boxH));
  return {
    kind: 'sheet',
    frames: row.map((b) => renderFrame(px, labels, w, b, canvasW, canvasH)),
    width: canvasW,
    height: canvasH,
    pixelArt: Math.max(canvasW, canvasH) <= 64,
  };
}

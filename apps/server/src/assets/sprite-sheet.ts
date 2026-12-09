import { PNG } from 'pngjs';
import type { RgbaImage } from './image-decode';

/**
 * Cuts a downloaded 2D picture into hero frames (GB-002 follow-up). Pictures found online are
 * very often sprite sheets (a grid of poses, sometimes with a line of text and an opaque
 * background): used as is, the whole sheet would become the player. Pure Node (pngjs), PNG only.
 *
 * Steps: background (existing transparency, or an opaque colour shared by the corners that is
 * flood-filled from the border and made transparent), connected blobs (8-neighbours), merge of
 * blobs that nearly touch (detached eyes, tails), removal of text-like and tiny blobs, then
 *  - one blob left (or a clearly dominant one): a single picture, accepted only when its
 *    background was removed and one subject remains (no title, no scene, no opaque rectangle);
 *  - several similar blobs: a sheet. The row with the longest run of similar poses gives the
 *    walk animation (bottom-centred on a common canvas so it does not jitter); when no two
 *    neighbours look alike, only the first sprite is kept;
 *  - nothing sensible: `SpriteUnsupportedError`.
 *
 * Backgrounds: the colour of the border is flood-filled; sheets whose cells have their own
 * background (separated by grid lines of the border colour) get each cell's background removed
 * too.
 */

/**
 * LEAF MODULE: pngjs only (plus `import type`), because assets-tools loads this file directly with
 * plain Node for `sheetFrameRects` (type stripping, no module resolution of extensionless
 * imports). Decoding other formats lives in `sprite-cut.ts`; a node test guards this.
 */
export class SpriteUnsupportedError extends Error {}

export interface SpriteResult {
  kind: 'single' | 'sheet';
  /** PNG files, in animation order (the walk cycle). A single picture is left untouched. */
  frames: Buffer[];
  width: number;
  height: number;
  /** True for small pictures, which look better scaled without smoothing. */
  pixelArt: boolean;
  /** Standing frames, when the source has some of its own (a zip with an Idle animation). */
  idle?: Buffer[];
  /** The picture shown in the air (one pose, the game only plays the first one). */
  jump?: Buffer[];
  /** The picture shown when the hero is hurt (one pose). */
  hurt?: Buffer[];
  /**
   * Other runs of similar poses of a sheet (not the walk cycle): candidates for the jump and the
   * hurt pose, to be named by `applyPoses` (a person or the AI decides which is which).
   */
  extraRuns?: ExtraRuns;
}

/** One pose cut from a sheet (RGBA, cropped to its bounding box). */
export interface PoseCrop {
  w: number;
  h: number;
  data: Uint8Array;
}

/** The poses of a sheet that are not its walk cycle, in reading order, and the walk itself. */
export interface ExtraRuns {
  walk: PoseCrop[];
  runs: PoseCrop[][];
  /** The sheet as a PNG (when it is not too big): its titles help to tell the poses apart. */
  sheet?: Buffer;
}

const ALPHA_VISIBLE = 16;
const MIN_ANALYSED_SIDE = 16;
const MAX_BLOBS = 1500;
const MAX_FRAMES = 8;
const BG_CORNER_TOLERANCE = 12;
const BG_FLOOD_TOLERANCE = 30;
/** JPEG blurs the edges and adds noise: wider tolerances for pictures from a lossy file. */
const LOSSY_CORNER_TOLERANCE = 28;
const LOSSY_FLOOD_TOLERANCE = 70;
const LOSSY_BG_INSIDE_SHARE = 0.4;
const BG_INSIDE_SHARE = 0.12;
/** Sheets with this many shapes and no walk run of `CATALOGUE_MIN_RUN` poses are catalogues. */
const CATALOGUE_SPRITES = 40;
const CATALOGUE_MIN_RUN = 5;
/** A cell background must cover this share of the outer ring of its cell. */
const CELL_RING_SHARE = 0.85;
/** Poses of a walk cycle: bounding boxes within this share of the first frame. */
const POSE_MAX_WIDTH_DIFF = 0.25;
const POSE_MAX_HEIGHT_DIFF = 0.2;
const POSE_MIN_OVERLAP = 0.62;
const POSE_MIN_COLOUR_MATCH = 0.88;
/** Poses sharing at least this share of their colours are the same character (a hero's poses). */
const HERO_GROUP_COLOUR_MATCH = 0.7;
/** JPEG noise spreads the colours of a pose over more histogram bins. */
const LOSSY_POSE_MIN_COLOUR_MATCH = 0.7;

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
function detectBackground(
  px: Uint8Array,
  w: number,
  h: number,
  lossy = false,
): [number, number, number] | null {
  const cornerTolerance = lossy ? LOSSY_CORNER_TOLERANCE : BG_CORNER_TOLERANCE;
  const floodTolerance = lossy ? LOSSY_FLOOD_TOLERANCE : BG_FLOOD_TOLERANCE;
  const corners = [0, w - 1, (h - 1) * w, h * w - 1];
  for (const c of corners) {
    if (px[c * 4 + 3]! < 255) return null;
    const [r, g, b] = [px[c * 4]!, px[c * 4 + 1]!, px[c * 4 + 2]!];
    const agree = corners.filter((o) => colourDistance(px, o, r, g, b) <= cornerTolerance);
    if (agree.length < 3) continue;
    let match = 0;
    let total = 0;
    const visit = (i: number) => {
      total++;
      if (colourDistance(px, i, r, g, b) <= floodTolerance) match++;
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
  lossy = false,
): Uint8Array {
  const tolerance = lossy ? LOSSY_FLOOD_TOLERANCE : BG_FLOOD_TOLERANCE;
  const bg = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  const push = (i: number) => {
    if (bg[i] || colourDistance(px, i, r, g, b) > tolerance) return;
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

/**
 * Sheets whose cells have their own background (a grid of coloured cells separated by lines of
 * the border colour): once the border colour is gone each cell is an opaque rectangle. When at
 * least three similar filled rectangles remain, the colour that dominates the outer ring of each
 * one is flood-filled from its border and made transparent.
 */
function removeCellBackgrounds(
  px: Uint8Array,
  fg: Uint8Array,
  w: number,
  h: number,
  lossy = false,
): void {
  const tolerance = lossy ? LOSSY_FLOOD_TOLERANCE : BG_FLOOD_TOLERANCE;
  const { boxes } = labelBlobs(fg, w, h, null);
  const filled = boxes.filter(
    (b) => boxW(b) >= 8 && boxH(b) >= 8 && b.mass >= boxW(b) * boxH(b) * 0.9,
  );
  if (filled.length < 3) return;
  const median = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)]!;
  const mw = median(filled.map(boxW));
  const mh = median(filled.map(boxH));
  const cells = filled.filter(
    (b) => Math.abs(boxW(b) - mw) <= mw * 0.25 && Math.abs(boxH(b) - mh) <= mh * 0.25,
  );
  if (cells.length < 3) return;
  for (const box of cells) {
    const ring: number[] = [];
    for (let x = box.x0; x <= box.x1; x++) ring.push(box.y0 * w + x, box.y1 * w + x);
    for (let y = box.y0 + 1; y < box.y1; y++) ring.push(y * w + box.x0, y * w + box.x1);
    const votes = new Map<string, { n: number; at: number }>();
    for (const i of ring) {
      const key = `${px[i * 4]! >> 3},${px[i * 4 + 1]! >> 3},${px[i * 4 + 2]! >> 3}`;
      const v = votes.get(key);
      if (v) v.n++;
      else votes.set(key, { n: 1, at: i });
    }
    const top = [...votes.values()].sort((a, b) => b.n - a.n)[0]!;
    if (top.n < ring.length * CELL_RING_SHARE) continue;
    const r = px[top.at * 4]!;
    const g = px[top.at * 4 + 1]!;
    const b = px[top.at * 4 + 2]!;
    const stack: number[] = [];
    const removed: number[] = [];
    const push = (i: number) => {
      if (!fg[i] || colourDistance(px, i, r, g, b) > tolerance) return;
      fg[i] = 0;
      px[i * 4 + 3] = 0;
      stack.push(i);
      removed.push(i);
    };
    for (const i of ring) push(i);
    while (stack.length > 0) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      if (x > box.x0) push(i - 1);
      if (x < box.x1) push(i + 1);
      if (y > box.y0) push(i - w);
      if (y < box.y1) push(i + w);
    }
    // A cell that is nothing but its border colour is a solid sprite, not a background: undo.
    if (removed.length > box.mass * 0.95) {
      for (const i of removed) {
        fg[i] = 1;
        px[i * 4 + 3] = 255;
      }
    }
  }
}

interface Grid {
  cw: number;
  ch: number;
}

const GRID_MAX_CROSSING = 0.05;
/** Grids crossing at most this times the fewest crossings, or this share of the mass, compete. */
const GRID_CROSSING_SLACK = 3;
const GRID_CROSSING_FLOOR = 0.01;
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
  const candidates: (Grid & { area: number; n: number })[] = [];
  for (const cw of sizes(w)) {
    for (const ch of sizes(h)) {
      if ((w / cw) * (h / ch) < 6) continue;
      const n = crossing(cw, ch);
      if (n >= 0 && n / mass <= GRID_MAX_CROSSING) candidates.push({ cw, ch, area: cw * ch, n });
    }
  }
  if (candidates.length === 0) return null;
  // Lines through a gap cross nothing, so a finer grid than the real one looks as good and
  // separates more: the finest wins. But a line through a body crosses many pixels: when sprites
  // fill their cell edge to edge (GB-043) the real grid crosses next to nothing, while every
  // finer grid cuts bodies. So only grids that cross about as little as the best one compete.
  const fewest = Math.min(...candidates.map((c) => c.n));
  const allowed = Math.max(fewest * GRID_CROSSING_SLACK, mass * GRID_CROSSING_FLOOR);
  const best = candidates.filter((c) => c.n <= allowed).reduce((a, b) => (b.area < a.area ? b : a));
  return best.n > 0 ? { cw: best.cw, ch: best.ch } : null;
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

/** The pixels of one blob, cropped to its bounding box (RGBA, other shapes left transparent). */
interface Crop {
  w: number;
  h: number;
  data: Uint8Array;
}

function cropBlob(src: Uint8Array, labels: Int32Array, w: number, blob: Box): Crop {
  const cw = boxW(blob);
  const ch = boxH(blob);
  const data = new Uint8Array(cw * ch * 4);
  const own = new Set(blob.labels);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = (blob.y0 + y) * w + blob.x0 + x;
      if (!own.has(labels[i]!)) continue;
      data.set(src.subarray(i * 4, i * 4 + 4), (y * cw + x) * 4);
    }
  }
  return { w: cw, h: ch, data };
}

/** Writes a crop bottom-centred on a PNG canvas (frames share one canvas: no jitter). */
function renderFrame(crop: Crop, canvasW: number, canvasH: number): Buffer {
  const out = new PNG({ width: canvasW, height: canvasH });
  const offX = Math.floor((canvasW - crop.w) / 2);
  const offY = canvasH - crop.h;
  for (let y = 0; y < crop.h; y++) {
    out.data.set(
      crop.data.subarray(y * crop.w * 4, (y + 1) * crop.w * 4),
      ((y + offY) * canvasW + offX) * 4,
    );
  }
  return PNG.sync.write(out);
}

function similarTo(main: Box, other: Box): boolean {
  const h = boxH(other) / boxH(main);
  const m = other.mass / main.mass;
  return h >= 0.6 && h <= 1 / 0.6 && m >= 0.25 && m <= 4;
}

/** Share of the pixels of `a` and `b` (bottom-centred on a common canvas) that overlap. */
export function maskOverlap(a: Crop, b: Crop): number {
  const cw = Math.max(a.w, b.w);
  const ch = Math.max(a.h, b.h);
  const mask = (c: Crop) => {
    const m = new Uint8Array(cw * ch);
    const offX = Math.floor((cw - c.w) / 2);
    const offY = ch - c.h;
    for (let y = 0; y < c.h; y++) {
      for (let x = 0; x < c.w; x++) {
        if (c.data[(y * c.w + x) * 4 + 3]! >= ALPHA_VISIBLE) m[(y + offY) * cw + x + offX] = 1;
      }
    }
    return m;
  };
  const ma = mask(a);
  const mb = mask(b);
  let both = 0;
  let either = 0;
  for (let i = 0; i < ma.length; i++) {
    both += ma[i]! & mb[i]!;
    either += ma[i]! | mb[i]!;
  }
  return either === 0 ? 0 : both / either;
}

/** Colour histogram intersection (3 bits per channel) of the visible pixels, 0 to 1. */
export function colourMatch(a: Crop, b: Crop): number {
  const histogram = (c: Crop) => {
    const bins = new Float64Array(512);
    let n = 0;
    for (let i = 0; i < c.w * c.h; i++) {
      if (c.data[i * 4 + 3]! < ALPHA_VISIBLE) continue;
      const bin =
        ((c.data[i * 4]! >> 5) << 6) | ((c.data[i * 4 + 1]! >> 5) << 3) | (c.data[i * 4 + 2]! >> 5);
      bins[bin] = bins[bin]! + 1;
      n++;
    }
    return { bins, n };
  };
  const ha = histogram(a);
  const hb = histogram(b);
  if (ha.n === 0 || hb.n === 0) return 0;
  let common = 0;
  for (let i = 0; i < 512; i++) common += Math.min(ha.bins[i]! / ha.n, hb.bins[i]! / hb.n);
  return common;
}

/** True when `b` looks like another pose of the same character as `a` (same size, outline, colours). */
export function similarPose(a: Crop, b: Crop, minColourMatch = POSE_MIN_COLOUR_MATCH): boolean {
  return (
    Math.abs(b.w - a.w) <= a.w * POSE_MAX_WIDTH_DIFF &&
    Math.abs(b.h - a.h) <= a.h * POSE_MAX_HEIGHT_DIFF &&
    maskOverlap(a, b) >= POSE_MIN_OVERLAP &&
    colourMatch(a, b) >= minColourMatch
  );
}

/** Rows of blobs (top to bottom), each sorted left to right. */
function buildRows(blobs: Box[]): Box[][] {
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
  return rows.map((r) => r.sort((a, b) => a.x0 - b.x0));
}

/**
 * The walk cycle of a sheet: the longest run of consecutive poses of one row that all look like
 * the first pose of the run and like their neighbour (earliest on a tie, at most `MAX_FRAMES`).
 * A run of one means that no two neighbours look alike (front, back, side views...).
 */
function walkRun(
  rows: Box[][],
  crops: Map<Box, Crop>,
  minColourMatch: number,
  only?: ReadonlySet<Box>,
): Box[] {
  let best: Box[] = [];
  for (const row of rows) {
    for (let start = 0; start < row.length; start++) {
      if (only && !only.has(row[start]!)) continue;
      const first = crops.get(row[start]!)!;
      const run = [row[start]!];
      for (let k = start + 1; k < row.length && run.length < MAX_FRAMES; k++) {
        const next = crops.get(row[k]!)!;
        if (
          (only && !only.has(row[k]!)) ||
          !similarPose(first, next, minColourMatch) ||
          !similarPose(crops.get(run[run.length - 1]!)!, next, minColourMatch)
        )
          break;
        run.push(row[k]!);
      }
      if (run.length > best.length) best = run;
    }
  }
  return best;
}

/**
 * Groups the poses of a sheet by character: reading order (rows top to bottom, left to right),
 * each pose joining the first group whose first pose has the same colours (`HERO_GROUP_COLOUR_MATCH`),
 * or starting a new one. Poses of one character vary a little (a raised glove), two characters
 * of different colours (a hero and its enemies) stay far apart.
 */
function colourGroups(rows: Box[][], crops: Map<Box, Crop>): Box[][] {
  const groups: Box[][] = [];
  for (const b of rows.flat()) {
    const crop = crops.get(b)!;
    const group = groups.find(
      (g) => colourMatch(crops.get(g[0]!)!, crop) >= HERO_GROUP_COLOUR_MATCH,
    );
    if (group) group.push(b);
    else groups.push([b]);
  }
  return groups;
}

/**
 * The walk of the hero of a sheet that shows several characters (GB-045). The longest run of
 * similar poses can belong to an enemy (six red poses in a row, while the hero has fewer): the
 * character who owns the most poses, the first one in reading order counting half as much again
 * (a sheet starts with its hero), is the hero. The longest run of THAT character replaces the
 * plain longest run when it belongs to another character and is a real cycle (two poses or more).
 */
function heroWalkRun(
  rows: Box[][],
  crops: Map<Box, Crop>,
  minColourMatch: number,
  longest: Box[],
): Box[] {
  if (longest.length === 0) return longest;
  const groups = colourGroups(rows, crops);
  if (groups.length < 2) return longest;
  const first = rows[0]![0]!;
  const weight = (g: Box[]) => g.length * (g.includes(first) ? 1.5 : 1);
  const hero = groups.reduce((a, b) => (weight(b) > weight(a) ? b : a));
  if (hero.includes(longest[0]!)) return longest;
  const run = walkRun(rows, crops, minColourMatch, new Set(hero));
  return run.length >= 2 ? run : longest;
}

/**
 * Number of shapes of at least `minMass` pixels and 6 px of height when only the 4 neighbours
 * count (the 8-neighbour blobs of an atlas are glued by single diagonal pixels).
 */
function countShapes4(fg: Uint8Array, w: number, h: number, minMass: number): number {
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let count = 0;
  for (let start = 0; start < w * h; start++) {
    if (!fg[start] || seen[start]) continue;
    let top = 0;
    let mass = 0;
    let y0 = h;
    let y1 = -1;
    stack[top++] = start;
    seen[start] = 1;
    while (top > 0) {
      const i = stack[--top]!;
      const x = i % w;
      const y = (i - x) / w;
      mass++;
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      const visit = (n: number) => {
        if (fg[n] && !seen[n]) {
          seen[n] = 1;
          stack[top++] = n;
        }
      };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    if (mass >= minMass && y1 - y0 + 1 >= 6) count++;
  }
  return count;
}

/**
 * Letters of a big title: at least six small shapes on one line, each at least 12% of the main
 * shape's height, together wider than half of it. A scene or a banner is never a hero.
 */
function hasTextLine(blobs: Box[], main: Box): boolean {
  const small = blobs.filter((b) => b !== main && boxH(b) <= boxH(main) * 0.4);
  const heights = small.map(boxH).sort((a, b) => a - b);
  if (small.length < 6) return false;
  const letter = heights[Math.floor(heights.length / 2)]!;
  // A small caption is only dropped; a title is a sign of a banner.
  if (letter < boxH(main) * 0.12) return false;
  for (const anchor of small) {
    const line = small.filter(
      (b) => Math.abs((b.y0 + b.y1) / 2 - (anchor.y0 + anchor.y1) / 2) <= letter * 0.8,
    );
    if (line.length < 6) continue;
    const span = Math.max(...line.map((b) => b.x1)) - Math.min(...line.map((b) => b.x0));
    if (span >= boxW(main) * 0.5) return true;
  }
  return false;
}

/**
 * Turns decoded pixels into hero frames (`image.data` is modified): a single picture or a sheet
 * with its walk cycle. `originalPng` gives the picture as a PNG file, for a single picture that
 * needs no change. Throws `SpriteUnsupportedError` when it cannot be cut sensibly. `lossy` is true
 * for pictures from a JPEG (wider background tolerances).
 */
export function cutPixels(
  image: RgbaImage,
  originalPng: () => Buffer,
  lossy = false,
): SpriteResult {
  const { width: w, height: h } = image;
  const px = image.data;
  // Kept before the background is removed, for the AI that names the poses of a sheet.
  const sheetPng = Math.max(w, h) <= MAX_SHOWN_SHEET ? originalPng() : undefined;
  const original = (): SpriteResult => ({
    kind: 'single',
    frames: [originalPng()],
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
  let bgInside = 0;
  if (hasAlpha) {
    for (let i = 0; i < w * h; i++) fg[i] = px[i * 4 + 3]! >= ALPHA_VISIBLE ? 1 : 0;
  } else {
    const colour = detectBackground(px, w, h, lossy);
    // A full opaque picture without a plain background (a photo, a scene) cannot be a hero.
    if (!colour) throw new SpriteUnsupportedError('no transparency and no plain background');
    const bg = floodBackground(px, w, h, colour, lossy);
    for (let i = 0; i < w * h; i++) {
      if (bg[i]) px[i * 4 + 3] = 0;
      else fg[i] = 1;
    }
    backgroundRemoved = true;
    removeCellBackgrounds(px, fg, w, h, lossy);
    // Pixels of the background colour that the flood could not reach (enclosed by the subject).
    for (let i = 0; i < w * h; i++) {
      if (
        fg[i] &&
        colourDistance(px, i, colour[0], colour[1], colour[2]) <=
          (lossy ? LOSSY_FLOOD_TOLERANCE : BG_FLOOD_TOLERANCE)
      ) {
        bgInside++;
      }
    }
  }

  const { labels, boxes } = labelBlobs(fg, w, h, detectGrid(fg, w, h));
  const gap = Math.min(8, Math.max(2, Math.round(Math.max(w, h) * 0.008)));
  const merged = mergeNear(boxes, gap);
  const sprites = keepSprites(merged);
  if (sprites.length === 0) throw new SpriteUnsupportedError('nothing left in the picture');

  const main = sprites.reduce((a, b) => (b.mass > a.mass ? b : a));
  const similar = sprites.filter((b) => b === main || similarTo(main, b));
  const single = (blob: Box, checkShapes = false): SpriteResult => {
    const crop = cropBlob(px, labels, w, blob);
    if (checkShapes) {
      // The first sprite of a sheet without a walk must itself be one drawing, not an atlas.
      const mask = new Uint8Array(crop.w * crop.h);
      for (let i = 0; i < mask.length; i++)
        mask[i] = crop.data[i * 4 + 3]! >= ALPHA_VISIBLE ? 1 : 0;
      const mass = mask.reduce((sum, v) => sum + v, 0);
      if (countShapes4(mask, crop.w, crop.h, Math.max(12, mass * 0.0005)) >= 12) {
        throw new SpriteUnsupportedError('the first shape is a mass of separate shapes');
      }
    }
    return {
      kind: 'single',
      frames: [renderFrame(crop, crop.w, crop.h)],
      width: crop.w,
      height: crop.h,
      pixelArt: Math.max(crop.w, crop.h) <= 64,
    };
  };

  if (similar.length === 1) {
    const total = sprites.reduce((s, b) => s + b.mass, 0);
    if (sprites.length > 1 && main.mass < total * 0.6) {
      throw new SpriteUnsupportedError('several different pictures');
    }
    if (sprites.length >= 3) throw new SpriteUnsupportedError('too many unrelated shapes');
    if (bgInside > main.mass * (lossy ? LOSSY_BG_INSIDE_SHARE : BG_INSIDE_SHARE)) {
      throw new SpriteUnsupportedError('the background colour is all over the picture (a scene)');
    }
    // Everything dropped as "small" must stay small: a big atlas with a mass of little objects
    // around one huge shape is not one subject.
    const dropped = merged.filter((b) => !sprites.includes(b));
    const droppedMass = dropped.reduce((sum, b) => sum + b.mass, 0);
    const substantial = dropped.filter((b) => b.mass >= main.mass * 0.002 && boxH(b) >= 6);
    if (droppedMass >= main.mass * 0.5 || substantial.length >= 12) {
      throw new SpriteUnsupportedError('many other shapes around the main one');
    }
    if (countShapes4(fg, w, h, Math.max(12, total * 0.0005)) >= 12) {
      throw new SpriteUnsupportedError('a mass of separate shapes (an atlas)');
    }
    if (hasTextLine(merged, main)) throw new SpriteUnsupportedError('a title or a text line');
    // The subject must not be an opaque rectangle spanning the picture (a scene, a banner).
    if (
      main.mass >= boxW(main) * boxH(main) * 0.9 &&
      boxW(main) >= w * 0.9 &&
      boxH(main) >= h * 0.9 &&
      boxW(main) >= 24
    ) {
      throw new SpriteUnsupportedError('an opaque rectangle, not a character');
    }
    if (!backgroundRemoved && merged.length === 1) return original();
    return single(main);
  }

  const rows = buildRows(similar);
  const crops = new Map<Box, Crop>(similar.map((b) => [b, cropBlob(px, labels, w, b)]));
  const minColourMatch = lossy ? LOSSY_POSE_MIN_COLOUR_MATCH : POSE_MIN_COLOUR_MATCH;
  const longest = walkRun(rows, crops, minColourMatch);
  const run = heroWalkRun(rows, crops, minColourMatch, longest);
  // A catalogue (a tile atlas, a pack preview) is many different things, not one character. The
  // longest cycle counts, not the hero's: a sheet of enemies and heroes is not a catalogue.
  if (sprites.length >= CATALOGUE_SPRITES && longest.length < CATALOGUE_MIN_RUN) {
    throw new SpriteUnsupportedError('a catalogue of different pictures');
  }
  if (run.length < 2) return single(rows[0]![0]!, true);
  const canvasW = Math.max(...run.map(boxW));
  const canvasH = Math.max(...run.map(boxH));
  // The other poses of the sheet that look like the same character (a sheet often shows enemies
  // next to the hero), row by row: one of them may be the jump, another the hurt pose.
  const inWalk = new Set(run);
  const cropOf = (b: Box) => {
    let c = crops.get(b);
    if (!c) {
      c = cropBlob(px, labels, w, b);
      crops.set(b, c);
    }
    return c;
  };
  const walkFirst = cropOf(run[0]!);
  const others =
    sprites.length <= MAX_EXTRA_SPRITES
      ? sprites.filter(
          (b) => !inWalk.has(b) && colourMatch(walkFirst, cropOf(b)) >= EXTRA_MIN_COLOUR_MATCH,
        )
      : [];
  // The walk may be the wrong row (the idle row can win, GB-078): when nothing else shares the
  // walk's colours, every other pose of the same shapes is offered as a candidate.
  const candidates =
    others.length > 0 || sprites.length > MAX_EXTRA_SPRITES
      ? others
      : similar.filter((b) => !inWalk.has(b));
  const runs = buildRows(candidates)
    .flatMap((row) =>
      Array.from({ length: Math.ceil(row.length / MAX_FRAMES) }, (_, i) =>
        row.slice(i * MAX_FRAMES, (i + 1) * MAX_FRAMES),
      ),
    )
    .slice(0, MAX_EXTRA_RUNS);
  return {
    kind: 'sheet',
    frames: run.map((b) => renderFrame(crops.get(b)!, canvasW, canvasH)),
    width: canvasW,
    height: canvasH,
    pixelArt: Math.max(canvasW, canvasH) <= 64,
    // Without any other row the sheet itself is still shown to the AI (GB-078): its titles tell
    // whether the line mixes the idle and the walk. Two poses leave nothing to choose.
    ...((runs.length > 0 || (sheetPng && run.length > 2)) && {
      extraRuns: {
        walk: run.map(cropOf),
        runs: runs.map((r) => r.map(cropOf)),
        ...(sheetPng && { sheet: sheetPng }),
      },
    }),
  };
}

/** Runs of poses offered as jump / hurt candidates for one sheet. */
const MAX_EXTRA_RUNS = 12;
/** Colours a pose must share with the walk to be a candidate for the same character. */
const EXTRA_MIN_COLOUR_MATCH = 0.7;
/** Sheets with more shapes than this are catalogues: no extra poses are looked for. */
const MAX_EXTRA_SPRITES = 150;
/** A sheet is shown whole to the AI when neither side is bigger than this (the decoded maximum: GB-109). */
const MAX_SHOWN_SHEET = 2048;

export interface SheetRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SheetRects {
  /** Every run of similar poses (two or more rectangles, left to right) found in the sheet. */
  rows: SheetRect[][];
  /** The longest run (the best candidate for a cycle). */
  run: SheetRect[];
}

/** An animation holds at most this many frames. */
const MAX_RUN_FRAMES = 32;
/** A sheet is bigger than this on one side: not analysed. */
const MAX_SHEET_SIDE = 2048;
/** Share of the shapes of a sheet that must belong to a run (otherwise it is a catalogue). */
const MIN_RUN_COVERAGE = 0.6;

const rectOf = (b: Box): SheetRect => ({ x: b.x0, y: b.y0, w: boxW(b), h: boxH(b) });

/**
 * Runs of consecutive poses of one row that all look like the first of their run and like their
 * neighbour (two or more); the rest of the row starts the next run.
 */
function runsOfRow(
  row: Box[],
  crop: (b: Box) => Crop,
  minLength = 2,
  maxLength = MAX_RUN_FRAMES,
): Box[][] {
  const runs: Box[][] = [];
  let i = 0;
  while (i < row.length) {
    const first = crop(row[i]!);
    const run = [row[i]!];
    let k = i + 1;
    for (; k < row.length && run.length < maxLength; k++) {
      const next = crop(row[k]!);
      if (!similarPose(first, next) || !similarPose(crop(run[run.length - 1]!), next)) break;
      run.push(row[k]!);
    }
    if (run.length >= minLength) runs.push(run);
    i = Math.max(k, i + 1);
  }
  return runs;
}

/**
 * Rectangles of the animations of a sprite sheet, without re-rendering anything (GB-022 step C).
 * The sheet must already have a transparent background (an opaque one is skipped: null). Each run
 * of similar poses in a row is one animation; a catalogue of different things, a single sprite
 * or a sheet too big give null.
 */
export function sheetFrameRects(data: Buffer): SheetRects | null {
  let png: PNG;
  try {
    png = PNG.sync.read(data);
  } catch {
    return null;
  }
  const { width: w, height: h } = png;
  if (w < MIN_ANALYSED_SIDE || h < MIN_ANALYSED_SIDE || w > MAX_SHEET_SIDE || h > MAX_SHEET_SIDE) {
    return null;
  }
  const px = png.data as unknown as Uint8Array;
  let transparent = 0;
  for (let i = 0; i < w * h; i++) if (px[i * 4 + 3]! < ALPHA_VISIBLE) transparent++;
  if (transparent / (w * h) < 0.02) return null;
  const fg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) fg[i] = px[i * 4 + 3]! >= ALPHA_VISIBLE ? 1 : 0;

  let blobs;
  try {
    blobs = labelBlobs(fg, w, h, detectGrid(fg, w, h));
  } catch (err) {
    if (err instanceof SpriteUnsupportedError) return null;
    throw err;
  }
  const gap = Math.min(8, Math.max(2, Math.round(Math.max(w, h) * 0.008)));
  const sprites = keepSprites(mergeNear(blobs.boxes, gap));
  if (sprites.length < 2) return null;

  const crops = new Map<Box, Crop>();
  const crop = (b: Box): Crop => {
    let c = crops.get(b);
    if (!c) {
      c = cropBlob(px, blobs.labels, w, b);
      crops.set(b, c);
    }
    return c;
  };
  const runs = buildRows(sprites).flatMap((row) => runsOfRow(row, crop));
  const best = runs.reduce<Box[]>((a, r) => (r.length > a.length ? r : a), []);
  if (best.length < 2) return null;
  if (sprites.length >= CATALOGUE_SPRITES && best.length < CATALOGUE_MIN_RUN) return null;
  const covered = runs.reduce((n, r) => n + r.length, 0);
  if (covered < sprites.length * MIN_RUN_COVERAGE) return null;
  return { rows: runs.map((r) => r.map(rectOf)), run: best.map(rectOf) };
}

/**
 * A hero whose longer side is under this, or whose shorter side is under `MIN_HERO_SHORT_SIDE`,
 * is an icon or a glyph, not a character. A tiny but real character (10 x 14) stays valid.
 */
const MIN_HERO_SIDE = 12;
const MIN_HERO_SHORT_SIDE = 8;

/** True when every visible pixel of every frame has the same colour (a flat glyph or icon). */
function isFlatColour(frames: readonly Buffer[]): boolean {
  let first: number | null = null;
  for (const frame of frames) {
    const { data } = PNG.sync.read(frame);
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! < ALPHA_VISIBLE) continue;
      // Compare on 4 bits per channel so anti-aliasing noise does not count as shading.
      const key = ((data[i]! >> 4) << 8) | ((data[i + 1]! >> 4) << 4) | (data[i + 2]! >> 4);
      if (first === null) first = key;
      else if (key !== first) return false;
    }
  }
  return true;
}

/**
 * Refuses what cannot be a character: a hero under 12 px on its longer side or 8 px on its shorter side (an icon), and
 * frames that are all one flat colour with no shading, which is what the letters and digits of a
 * font look like once cut. Returns its argument.
 */
export function assertHero(result: SpriteResult): SpriteResult {
  if (
    Math.max(result.width, result.height) < MIN_HERO_SIDE ||
    Math.min(result.width, result.height) < MIN_HERO_SHORT_SIDE
  ) {
    throw new SpriteUnsupportedError('too small to be a character');
  }
  if (isFlatColour(result.frames)) {
    throw new SpriteUnsupportedError('flat single-colour shapes (glyphs, not a character)');
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// Frames that already are separate pictures (an animated GIF, the files of a zip) and extra poses
// of a sheet (GB-013)
// ---------------------------------------------------------------------------------------------

/**
 * Hero pictures are reduced to fit this many pixels (GB-079): they are drawn at a few dozen on
 * screen. Pixel art (64 px at most) is never touched.
 */
const MAX_HERO_SIDE = 128;
/** At most this many frames per animation are kept (evenly spread). */
const MAX_HERO_FRAMES = 12;

/** `count` items evenly spread over a list (the list itself when it is short enough). */
function spread<T>(list: readonly T[], count: number): T[] {
  if (list.length <= count) return [...list];
  return Array.from({ length: count }, (_, i) => list[Math.floor((i * list.length) / count)]!);
}

/** Foreground mask of a picture: its transparency, or its plain background flood-filled away. */
function foregroundOf(image: RgbaImage): Uint8Array {
  const { width: w, height: h, data: px } = image;
  const fg = new Uint8Array(w * h);
  let transparent = 0;
  for (let i = 0; i < w * h; i++) if (px[i * 4 + 3]! < ALPHA_VISIBLE) transparent++;
  if (transparent / (w * h) >= 0.02) {
    for (let i = 0; i < w * h; i++) fg[i] = px[i * 4 + 3]! >= ALPHA_VISIBLE ? 1 : 0;
    return fg;
  }
  const colour = detectBackground(px, w, h);
  if (!colour) throw new SpriteUnsupportedError('no transparency and no plain background');
  const bg = floodBackground(px, w, h, colour);
  for (let i = 0; i < w * h; i++) {
    if (bg[i]) px[i * 4 + 3] = 0;
    else fg[i] = 1;
  }
  return fg;
}

/**
 * Crops of the poses of one animation. When every picture has the same size (an animated GIF, the
 * files of one zip folder) they share one crop box, so the position of the character inside the
 * pictures is kept; otherwise each picture is cropped on its own. Empty pictures are dropped.
 */
function cropFrames(images: readonly RgbaImage[]): PoseCrop[] {
  const masks = images.map((img) => ({ img, fg: foregroundOf(img) }));
  const bounds = masks.map(({ img, fg }) => {
    let x0 = img.width;
    let y0 = img.height;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        if (!fg[y * img.width + x]) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    return x1 < 0 ? null : { x0, y0, x1, y1 };
  });
  const same = images.every((i) => i.width === images[0]!.width && i.height === images[0]!.height);
  const shared = bounds.filter((b): b is NonNullable<typeof b> => b !== null);
  const union =
    same && shared.length > 0
      ? {
          x0: Math.min(...shared.map((b) => b.x0)),
          y0: Math.min(...shared.map((b) => b.y0)),
          x1: Math.max(...shared.map((b) => b.x1)),
          y1: Math.max(...shared.map((b) => b.y1)),
        }
      : null;
  const crops: PoseCrop[] = [];
  masks.forEach(({ img, fg }, k) => {
    const box = union ?? bounds[k];
    if (!box || !bounds[k]) return;
    const cw = box.x1 - box.x0 + 1;
    const ch = box.y1 - box.y0 + 1;
    const data = new Uint8Array(cw * ch * 4);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const i = (box.y0 + y) * img.width + box.x0 + x;
        if (!fg[i]) continue;
        data.set(img.data.subarray(i * 4, i * 4 + 4), (y * cw + x) * 4);
      }
    }
    crops.push({ w: cw, h: ch, data });
  });
  return crops;
}

/** Box-filter reduction of a crop (alpha-weighted, so edges stay clean). */
function shrinkCrop(crop: PoseCrop, factor: number): PoseCrop {
  if (factor >= 1) return crop;
  const w = Math.max(1, Math.round(crop.w * factor));
  const h = Math.max(1, Math.round(crop.h * factor));
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy0 = Math.floor((y * crop.h) / h);
    const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * crop.h) / h));
    for (let x = 0; x < w; x++) {
      const sx0 = Math.floor((x * crop.w) / w);
      const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * crop.w) / w));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          const i = (sy * crop.w + sx) * 4;
          const alpha = crop.data[i + 3]!;
          r += crop.data[i]! * alpha;
          g += crop.data[i + 1]! * alpha;
          b += crop.data[i + 2]! * alpha;
          a += alpha;
          n++;
        }
      }
      const o = (y * w + x) * 4;
      if (a > 0) {
        data[o] = Math.round(r / a);
        data[o + 1] = Math.round(g / a);
        data[o + 2] = Math.round(b / a);
        data[o + 3] = Math.round(a / n);
      }
    }
  }
  return { w, h, data };
}

/** The shrink factor that fits all the crops in `MAX_HERO_SIDE` (1 when they already fit). */
function fitFactor(crops: readonly PoseCrop[]): number {
  const side = Math.max(...crops.map((c) => Math.max(c.w, c.h)));
  return side > MAX_HERO_SIDE ? MAX_HERO_SIDE / side : 1;
}

/**
 * Shrinks the finished frames of a hero (GB-079) when the canvas is bigger than `MAX_HERO_SIDE`
 * and the picture is not pixel art: a single big picture or a big sheet cut by `cutPixels`.
 */
export function fitHero(result: SpriteResult): SpriteResult {
  const side = Math.max(result.width, result.height);
  if (side <= MAX_HERO_SIDE) return result;
  const factor = MAX_HERO_SIDE / side;
  const w = Math.max(1, Math.round(result.width * factor));
  const h = Math.max(1, Math.round(result.height * factor));
  const shrink = (frames: Buffer[]) =>
    frames.map((f) => {
      const png = PNG.sync.read(f);
      const c = shrinkCrop({ w: png.width, h: png.height, data: png.data }, factor);
      return renderFrame(c, c.w, c.h);
    });
  return {
    ...result,
    kind: result.frames.length === 1 && result.kind === 'single' ? 'single' : result.kind,
    frames: shrink(result.frames),
    width: w,
    height: h,
    pixelArt: Math.max(w, h) <= 64,
    ...(result.idle && { idle: shrink(result.idle) }),
    ...(result.jump && { jump: shrink(result.jump) }),
    ...(result.hurt && { hurt: shrink(result.hurt) }),
  };
}

function renderCrops(crops: readonly PoseCrop[], canvasW: number, canvasH: number): Buffer[] {
  return crops.map((c) => renderFrame(c, canvasW, canvasH));
}

const canvasOf = (crops: readonly PoseCrop[]) => ({
  w: Math.max(...crops.map((c) => c.w)),
  h: Math.max(...crops.map((c) => c.h)),
});

/**
 * Frames that are already separate pictures of the same animation (the frames of an animated
 * GIF): background removed, cropped, bottom-centred on one canvas. One picture gives a single
 * hero. Throws `SpriteUnsupportedError` when no frame has a usable background.
 */
export function cutFrameImages(images: readonly RgbaImage[]): SpriteResult {
  const cropped = cropFrames(images);
  if (cropped.length === 0) throw new SpriteUnsupportedError('nothing left in the pictures');
  const factor = fitFactor(cropped);
  const crops = spread(cropped, MAX_HERO_FRAMES).map((c) => shrinkCrop(c, factor));
  const { w, h } = canvasOf(crops);
  return {
    kind: crops.length === 1 ? 'single' : 'sheet',
    frames: renderCrops(crops, w, h),
    width: w,
    height: h,
    pixelArt: Math.max(w, h) <= 64,
  };
}

/** The pictures of each animation of a hero found as separate files (a zip of frames). */
export interface HeroPictures {
  walk: readonly RgbaImage[];
  idle?: readonly RgbaImage[];
  jump?: readonly RgbaImage[];
  hurt?: readonly RgbaImage[];
}

/**
 * A hero from separate animations: `walk` (two frames or more, required) and optionally `idle`,
 * `jump` and `hurt`. All the frames share one canvas (bottom-centred) so that switching between
 * animations does not make the hero jump. The jump and hurt animations are kept whole (spread
 * over at most `MAX_HERO_FRAMES`): the games pick the frame from the vertical speed and the hit.
 */
export function cutHeroPictures(pictures: HeroPictures): SpriteResult {
  return assertHero(buildHero(pictures));
}

function buildHero(pictures: HeroPictures): SpriteResult {
  const walk = cropFrames(pictures.walk);
  if (walk.length < 2) throw new SpriteUnsupportedError('a walk needs two frames or more');
  const idle = pictures.idle ? cropFrames(pictures.idle) : [];
  const jump = pictures.jump ? cropFrames(pictures.jump) : [];
  const hurt = pictures.hurt ? cropFrames(pictures.hurt) : [];
  const walkKept = spread(walk, MAX_HERO_FRAMES);
  const idleKept = spread(idle, MAX_HERO_FRAMES);
  const jumpPose = spread(jump, MAX_HERO_FRAMES);
  const hurtPose = spread(hurt, MAX_HERO_FRAMES);
  const all = [...walkKept, ...idleKept, ...jumpPose, ...hurtPose];
  const factor = fitFactor(all);
  const shrink = (list: PoseCrop[]) => list.map((c) => shrinkCrop(c, factor));
  const walkCrops = shrink(walkKept);
  const idleCrops = shrink(idleKept);
  const jumpCrops = shrink(jumpPose);
  const hurtCrops = shrink(hurtPose);
  const { w, h } = canvasOf([...walkCrops, ...idleCrops, ...jumpCrops, ...hurtCrops]);
  return {
    kind: 'sheet',
    frames: renderCrops(walkCrops, w, h),
    width: w,
    height: h,
    pixelArt: Math.max(w, h) <= 64,
    ...(idleCrops.length > 0 && { idle: renderCrops(idleCrops, w, h) }),
    ...(jumpCrops.length > 0 && { jump: renderCrops(jumpCrops, w, h) }),
    ...(hurtCrops.length > 0 && { hurt: renderCrops(hurtCrops, w, h) }),
  };
}

/** Part of the walk line that is the real walk (GB-078): pose indexes, both included. */
export interface WalkRange {
  from: number;
  to: number;
}

/** A pose of `ExtraRuns`: the run (index in `runs`) and optionally the frame inside it. */
export interface PoseRef {
  run: number;
  frame?: number;
}

/**
 * Names the walk, jump and hurt poses of a sheet among its other runs of poses (`extraRuns`),
 * once someone (the AI) has looked at them. `walk` replaces the walk cycle found by the shapes
 * when that one is not the hero's walk (an idle row, an enemy): the run must have two poses or
 * more. The jump pose defaults to the middle of its run and the hurt pose to the first one.
 * `walkRange` keeps only a part of the walk line (two poses or more) when that line mixes the idle
 * and the walk. Refs that point at nothing are ignored. Frames are re-rendered on a bigger common canvas when
 * a chosen pose does not fit the walk's one.
 */
export function applyPoses(
  result: SpriteResult,
  picks: {
    walk?: PoseRef | null;
    jump?: PoseRef | null;
    hurt?: PoseRef | null;
    walkRange?: WalkRange | null;
  },
): SpriteResult {
  const { extraRuns, ...rest } = result;
  if (!extraRuns) return rest;
  const pose = (ref: PoseRef | null | undefined, fallback: (n: number) => number) => {
    const run = ref ? extraRuns.runs[ref.run] : undefined;
    if (!ref || !run) return null;
    const index = Math.min(Math.max(ref.frame ?? fallback(run.length), 0), run.length - 1);
    return run[index]!;
  };
  const chosenWalk = picks.walk ? extraRuns.runs[picks.walk.run] : undefined;
  const part = picks.walkRange
    ? extraRuns.walk.slice(Math.max(0, picks.walkRange.from), picks.walkRange.to + 1)
    : [];
  const ownWalk = part.length >= 2 && part.length < extraRuns.walk.length ? part : extraRuns.walk;
  const walk = chosenWalk && chosenWalk.length >= 2 ? chosenWalk : ownWalk;
  const jump = pose(picks.jump, (n) => Math.floor(n / 2));
  const hurt = pose(picks.hurt, () => 0);
  if (!jump && !hurt && walk === extraRuns.walk) return rest;
  const poses = [jump, hurt].filter((p): p is PoseCrop => p !== null);
  const { w, h } = canvasOf([...walk, ...poses]);
  return fitHero({
    ...rest,
    // The walk pictures on a canvas that holds every pose.
    frames:
      walk === extraRuns.walk && w === rest.width && h === rest.height
        ? rest.frames
        : renderCrops(walk, w, h),
    width: w,
    height: h,
    pixelArt: Math.max(w, h) <= 64,
    ...(jump && { jump: renderCrops([jump], w, h) }),
    ...(hurt && { hurt: renderCrops([hurt], w, h) }),
  });
}

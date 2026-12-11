import { PNG } from 'pngjs';
import type { CompositePart } from '@game-builder/shared';
import type { RgbaImage } from './image-decode';

/**
 * Pixel work of the composed elements (GB-100): reading a sheet, assembling the parts of an
 * element into one picture, and finding groups of neighbouring tiles whose drawing continues
 * across the margin between tiles (the candidates shown to the model).
 *
 * LOADED WITH PLAIN NODE by assets-tools (index.mjs): it may only import pngjs and types. The
 * pictures shown to the model live in `compose-render.ts`.
 */

export class ComposeError extends Error {}

/** Largest assembled picture (`COMPOSITE_MAX_SIDE` of the shared module: this file loads with plain Node). */
const MAX_SIDE = 1024;

/** Decodes a PNG sheet. */
export function readSheet(buf: Buffer): RgbaImage {
  const png = PNG.sync.read(buf);
  return { width: png.width, height: png.height, data: png.data };
}

/** `#rrggbb` as `[r, g, b]`, or null. */
export function parseKeyColor(hex: string | undefined): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex ?? '');
  if (!m) return null;
  const n = Number.parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export interface AssembleOptions {
  /** Opaque background colour of the sheet (`#rrggbb`), made transparent. */
  keyColor?: string | undefined;
  /** Mirror the assembled picture. */
  flipX?: boolean | undefined;
}

export interface Assembled {
  png: Buffer;
  width: number;
  height: number;
}

/**
 * Assembles the parts of one element: every source rectangle is copied to its place, the
 * background colour becomes transparent, the empty rows and columns around the drawing are
 * trimmed, and the picture is optionally mirrored. Same input, same bytes. Throws `ComposeError`
 * for a rectangle outside the sheet or a picture with nothing visible.
 */
export function assembleComposite(
  sheet: RgbaImage,
  parts: readonly CompositePart[],
  options: AssembleOptions = {},
): Assembled {
  if (!parts.length) throw new ComposeError('no part');
  const key = parseKeyColor(options.keyColor);
  let width = 0;
  let height = 0;
  for (const p of parts) {
    if (p.x + p.w > sheet.width || p.y + p.h > sheet.height) {
      throw new ComposeError(
        `part ${p.x},${p.y} ${p.w}x${p.h} is outside the sheet (${sheet.width}x${sheet.height})`,
      );
    }
    width = Math.max(width, p.dx + p.w);
    height = Math.max(height, p.dy + p.h);
  }
  const canvas = new Uint8Array(width * height * 4);
  for (const p of parts) {
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        const s = ((p.y + y) * sheet.width + p.x + x) * 4;
        const a = sheet.data[s + 3]!;
        if (a === 0) continue;
        const r = sheet.data[s]!;
        const g = sheet.data[s + 1]!;
        const b = sheet.data[s + 2]!;
        if (key && r === key[0] && g === key[1] && b === key[2]) continue;
        const d = ((p.dy + y) * width + p.dx + x) * 4;
        canvas[d] = r;
        canvas[d + 1] = g;
        canvas[d + 2] = b;
        canvas[d + 3] = a;
      }
    }
  }
  return trimToPng(canvas, width, height, options.flipX);
}

/** Smallest box holding every visible pixel of a canvas, or null for an empty one. */
function visibleBox(canvas: Uint8Array, width: number, height: number): Box | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (canvas[(y * width + x) * 4 + 3] === 0) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { minX, minY, maxX, maxY };
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Crops the rows and columns that are entirely transparent, optionally mirrors, encodes. */
function trimToPng(
  canvas: Uint8Array,
  width: number,
  height: number,
  flipX: boolean | undefined,
  box: Box | null = visibleBox(canvas, width, height),
): Assembled {
  if (!box) throw new ComposeError('nothing visible once assembled');
  const { minX, minY, maxX, maxY } = box;
  const outW = maxX - minX + 1;
  const outH = maxY - minY + 1;
  const png = new PNG({ width: outW, height: outH });
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const sx = flipX ? maxX - x : minX + x;
      const s = ((minY + y) * width + sx) * 4;
      const d = (y * outW + x) * 4;
      png.data[d] = canvas[s]!;
      png.data[d + 1] = canvas[s + 1]!;
      png.data[d + 2] = canvas[s + 2]!;
      png.data[d + 3] = canvas[s + 3]!;
    }
  }
  return { png: PNG.sync.write(png), width: outW, height: outH };
}

/** A whole picture to paint at (`x`, `y`) (may be negative), optionally mirrored. */
export interface PlacedImage {
  image: RgbaImage;
  x: number;
  y: number;
  flipX?: boolean | undefined;
}

/**
 * Assembles loose pieces (GB-136: the body, arms, legs and face of a character): the pieces are
 * painted in order, the last one on top, with the alpha of their edges blended (straight alpha,
 * "over"), then the result is trimmed like `assembleComposite`. Same input, same bytes. Throws
 * `ComposeError` for no piece or nothing visible.
 */
export function assembleLayers(layers: readonly PlacedImage[]): Assembled {
  return assembleLayerFrames([layers])[0]!;
}

/**
 * Assembles several poses of one character (GB-164: a standing picture and the steps of a walk)
 * on one common canvas: every pose is painted like `assembleLayers` would, then all of them are
 * cropped to the same box (the union of what is visible in any pose), so the pictures have the
 * same size and the same origin and a game can swap them without the character jumping.
 */
export function assembleLayerFrames(frames: readonly (readonly PlacedImage[])[]): Assembled[] {
  if (!frames.length || frames.some((f) => !f.length)) throw new ComposeError('no layer');
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const layers of frames) {
    for (const l of layers) {
      minX = Math.min(minX, l.x);
      minY = Math.min(minY, l.y);
      maxX = Math.max(maxX, l.x + l.image.width);
      maxY = Math.max(maxY, l.y + l.image.height);
    }
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new ComposeError(`assembled picture of ${width}x${height} is too large`);
  }
  const canvases = frames.map((layers) => paintLayers(layers, minX, minY, width, height));
  let box: Box | null = null;
  for (const canvas of canvases) {
    const b = visibleBox(canvas, width, height);
    if (!b) continue;
    box = box
      ? {
          minX: Math.min(box.minX, b.minX),
          minY: Math.min(box.minY, b.minY),
          maxX: Math.max(box.maxX, b.maxX),
          maxY: Math.max(box.maxY, b.maxY),
        }
      : b;
  }
  return canvases.map((canvas) => trimToPng(canvas, width, height, false, box));
}

function paintLayers(
  layers: readonly PlacedImage[],
  minX: number,
  minY: number,
  width: number,
  height: number,
): Uint8Array {
  const canvas = new Uint8Array(width * height * 4);
  for (const l of layers) {
    const { image } = l;
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const sx = l.flipX ? image.width - 1 - x : x;
        const s = (y * image.width + sx) * 4;
        const sa = image.data[s + 3]!;
        if (sa === 0) continue;
        const d = ((l.y - minY + y) * width + (l.x - minX + x)) * 4;
        if (sa === 255 || canvas[d + 3] === 0) {
          canvas[d] = image.data[s]!;
          canvas[d + 1] = image.data[s + 1]!;
          canvas[d + 2] = image.data[s + 2]!;
          canvas[d + 3] = sa;
          continue;
        }
        const a = sa / 255;
        const da = canvas[d + 3]! / 255;
        const oa = a + da * (1 - a);
        for (let c = 0; c < 3; c++) {
          canvas[d + c] = Math.round((image.data[s + c]! * a + canvas[d + c]! * da * (1 - a)) / oa);
        }
        canvas[d + 3] = Math.round(oa * 255);
      }
    }
  }
  return canvas;
}

// --- Candidates -------------------------------------------------------------------------------

export interface GridInfo {
  cell: number;
  pitch: number;
  keyColor?: string | undefined;
}

export interface CellBox {
  col: number;
  row: number;
  across: number;
  down: number;
}

/** A group of neighbouring tiles that look like one object. */
export interface Candidate {
  /** Stable number, shown to the model. */
  n: number;
  cells: [number, number][];
  box: CellBox;
}

/** Number of tiles of the sheet in each direction. */
export function gridSize(sheet: RgbaImage, grid: GridInfo): { cols: number; rows: number } {
  const fit = (side: number) =>
    side < grid.cell ? 0 : Math.floor((side - grid.cell) / grid.pitch) + 1;
  return { cols: fit(sheet.width), rows: fit(sheet.height) };
}

/** A tile is "full" when nearly all of its pixels are drawn: ground, wall, road, a texture. */
const FULL_RATIO = 0.98;
/** Lowest number of aligned opaque pixels along the edge for two tiles to be linked. */
const MIN_ALIGNED = 3;
/** Share of the opaque pixels of the busiest edge that must be aligned. */
const MIN_ALIGNED_SHARE = 0.5;
export const MAX_CANDIDATE_CELLS = 36;
export const MAX_CANDIDATE_SIDE = 6;

interface TileMask {
  opaque: Uint8Array;
  count: number;
  full: boolean;
}

function tileMask(sheet: RgbaImage, grid: GridInfo, col: number, row: number): TileMask {
  const key = parseKeyColor(grid.keyColor);
  const { cell } = grid;
  const opaque = new Uint8Array(cell * cell);
  let count = 0;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const s = ((row * grid.pitch + y) * sheet.width + col * grid.pitch + x) * 4;
      if (sheet.data[s + 3] === 0) continue;
      if (
        key &&
        sheet.data[s] === key[0] &&
        sheet.data[s + 1] === key[1] &&
        sheet.data[s + 2] === key[2]
      ) {
        continue;
      }
      opaque[y * cell + x] = 1;
      count++;
    }
  }
  return { opaque, count, full: count >= FULL_RATIO * cell * cell };
}

/** Opaque pixels of the shared edge of two tiles: how many are aligned, and the busiest side. */
function edgeStrength(
  a: TileMask,
  b: TileMask,
  cell: number,
  horizontal: boolean,
): { aligned: number; busiest: number } {
  let aligned = 0;
  let edgeA = 0;
  let edgeB = 0;
  for (let i = 0; i < cell; i++) {
    const pa = horizontal ? a.opaque[i * cell + cell - 1]! : a.opaque[(cell - 1) * cell + i]!;
    const pb = horizontal ? b.opaque[i * cell]! : b.opaque[i]!;
    edgeA += pa;
    edgeB += pb;
    if (pa && pb) aligned++;
  }
  return { aligned, busiest: Math.max(edgeA, edgeB) };
}

/** True when the drawing goes on across the edge shared by `a` (last line) and `b` (first line). */
function linked(a: TileMask, b: TileMask, cell: number, horizontal: boolean): boolean {
  if (a.count === 0 || b.count === 0 || (a.full && b.full)) return false;
  const { aligned, busiest } = edgeStrength(a, b, cell, horizontal);
  return aligned >= MIN_ALIGNED && aligned >= MIN_ALIGNED_SHARE * busiest;
}

/**
 * A group whose tiles touch along a straight line only by a thin contact is two objects side by
 * side (two stalls, a bin against a lamp, GB-141): along the whole line, the aligned pixels are
 * less than `SPLIT_BELOW` of the pixels the edges carry. Each side is then looked at again.
 */
const SPLIT_BELOW = 0.5;

type Cell = [number, number];

function splitWeakCuts(
  cells: Cell[],
  masks: (c: number, r: number) => TileMask,
  cell: number,
  edges: ReadonlySet<string>,
): Cell[][] {
  if (cells.length < 3) return [cells];
  const has = new Set(cells.map(([c, r]) => `${c},${r}`));
  const box = boxOf(cells);
  let best: { ratio: number; side: (c: number, r: number) => boolean } | null = null;
  const consider = (
    pairs: [Cell, Cell][],
    horizontal: boolean,
    side: (c: number, r: number) => boolean,
  ) => {
    let aligned = 0;
    let busiest = 0;
    for (const [a, b] of pairs) {
      const e = edgeStrength(masks(a[0], a[1]), masks(b[0], b[1]), cell, horizontal);
      aligned += e.aligned;
      busiest += e.busiest;
    }
    if (pairs.length === 0 || busiest === 0) return;
    const ratio = aligned / busiest;
    if (ratio < SPLIT_BELOW && (!best || ratio < best.ratio)) best = { ratio, side };
  };
  for (let c = box.col; c < box.col + box.across - 1; c++) {
    const pairs: [Cell, Cell][] = [];
    for (let r = box.row; r < box.row + box.down; r++)
      if (has.has(`${c},${r}`) && has.has(`${c + 1},${r}`))
        pairs.push([
          [c, r],
          [c + 1, r],
        ]);
    consider(pairs, true, (x) => x <= c);
  }
  for (let r = box.row; r < box.row + box.down - 1; r++) {
    const pairs: [Cell, Cell][] = [];
    for (let c = box.col; c < box.col + box.across; c++)
      if (has.has(`${c},${r}`) && has.has(`${c},${r + 1}`))
        pairs.push([
          [c, r],
          [c, r + 1],
        ]);
    consider(pairs, false, (_x, y) => y <= r);
  }
  if (!best) return [cells];
  const { side } = best as { side: (c: number, r: number) => boolean };
  const first = cells.filter(([c, r]) => side(c, r));
  const second = cells.filter(([c, r]) => !side(c, r));
  if (!first.length || !second.length) return [cells];
  return [first, second].flatMap((part) =>
    connectedParts(part, edges).flatMap((p) => splitWeakCuts(p, masks, cell, edges)),
  );
}

/** Tiles of `cells` joined to each other by linked edges. */
function connectedParts(cells: Cell[], edges: ReadonlySet<string>): Cell[][] {
  const left = new Map(cells.map((c) => [`${c[0]},${c[1]}`, c]));
  const parts: Cell[][] = [];
  while (left.size) {
    const [startKey, start] = left.entries().next().value as [string, Cell];
    left.delete(startKey);
    const part: Cell[] = [start];
    for (let i = 0; i < part.length; i++) {
      const [c, r] = part[i]!;
      const around: [number, number, boolean][] = [
        [c + 1, r, edges.has(`${c},${r},h`)],
        [c - 1, r, edges.has(`${c - 1},${r},h`)],
        [c, r + 1, edges.has(`${c},${r},v`)],
        [c, r - 1, edges.has(`${c},${r - 1},v`)],
      ];
      for (const [nc, nr, joined] of around) {
        const k = `${nc},${nr}`;
        if (joined && left.has(k)) {
          part.push(left.get(k)!);
          left.delete(k);
        }
      }
    }
    parts.push(part);
  }
  return parts;
}

/**
 * Groups of 2 to 36 neighbouring tiles (box 6 x 6 at most, at most half of them full) whose
 * drawing continues across the margin between tiles. Numbered row by row from the top-left tile
 * of each group, so the numbers are stable for a given sheet.
 */
export function findCandidates(sheet: RgbaImage, grid: GridInfo): Candidate[] {
  const { cols, rows } = gridSize(sheet, grid);
  const masks: TileMask[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) masks.push(tileMask(sheet, grid, c, r));
  const parent = Array.from({ length: cols * rows }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  const edges = new Set<string>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c + 1 < cols && linked(masks[i]!, masks[i + 1]!, grid.cell, true)) {
        union(i, i + 1);
        edges.add(`${c},${r},h`);
      }
      if (r + 1 < rows && linked(masks[i]!, masks[i + cols]!, grid.cell, false)) {
        union(i, i + cols);
        edges.add(`${c},${r},v`);
      }
    }
  }
  const groups = new Map<number, [number, number][]>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (masks[r * cols + c]!.count === 0) continue;
      const root = find(r * cols + c);
      const list = groups.get(root) ?? [];
      list.push([c, r]);
      groups.set(root, list);
    }
  }
  const found: Omit<Candidate, 'n'>[] = [];
  const parts = [...groups.values()].flatMap((g) =>
    g.length > MAX_CANDIDATE_CELLS
      ? [g]
      : splitWeakCuts(g, (c, r) => masks[r * cols + c]!, grid.cell, edges),
  );
  for (const cells of parts) {
    if (cells.length < 2 || cells.length > MAX_CANDIDATE_CELLS) continue;
    const box = boxOf(cells);
    if (box.across > MAX_CANDIDATE_SIDE || box.down > MAX_CANDIDATE_SIDE) continue;
    const full = cells.filter(([c, r]) => masks[r * cols + c]!.full).length;
    if (full > cells.length / 2) continue;
    found.push({ cells, box });
  }
  found.sort((a, b) => a.box.row - b.box.row || a.box.col - b.box.col);
  return found.map((f, i) => ({ n: i + 1, ...f }));
}

/** Smallest box holding the tiles. */
export function boxOf(cells: readonly (readonly [number, number])[]): CellBox {
  const cs = cells.map(([c]) => c);
  const rs = cells.map(([, r]) => r);
  const col = Math.min(...cs);
  const row = Math.min(...rs);
  return { col, row, across: Math.max(...cs) - col + 1, down: Math.max(...rs) - row + 1 };
}

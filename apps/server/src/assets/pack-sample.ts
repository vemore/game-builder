import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { PNG } from 'pngjs';
import type { AssetManifestEntry, PackEntry } from '@game-builder/shared';

/**
 * Sample sheet of an asset pack for the vision pass (GB-022 step B): up to 24 pictures of the
 * pack scaled into 96 px cells of a 6x4 grid (576x384) over a neutral checkerboard. 3D packs
 * show their own preview pictures instead (up to 6 cells of 192 px). Pure Node (pngjs).
 */

export const SHEET_COLS = 6;
export const SHEET_ROWS = 4;
export const CELL = 96;
export const SHEET_WIDTH = SHEET_COLS * CELL;
export const SHEET_HEIGHT = SHEET_ROWS * CELL;
const PREVIEW_COLS = 3;
const PREVIEW_ROWS = 2;
const PREVIEW_CELL = 192;
/** Originals are used directly only up to this size (bigger ones are read from `_thumbs/`). */
const MAX_DIRECT_SIDE = 128;
const MIN_SIDE = 8;
const PREVIEW_MAX_BYTES = 12 * 1024 * 1024;
/** Folders / names that show the core of a theme come first. */
const PRIORITY = /char|player|hero|enem|monster|mob|creature|tile|terrain|ground|platform|dungeon/i;
const HIGH_RES = /(^|\/)(double|retina|@2x|x2)(\/|$)/i;

export interface PackSample {
  /** The sheet, PNG encoded. */
  png: Buffer;
  /** Pictures placed on it. */
  count: number;
  /** Where each picture came from (relative paths), for logs and tests. */
  sources: string[];
}

interface Picture {
  rel: string;
  png: PNG;
}

function readPng(file: string, maxBytes = 4 * 1024 * 1024): PNG | null {
  try {
    if (statSync(file).size > maxBytes) return null;
    return PNG.sync.read(readFileSync(file));
  } catch {
    return null;
  }
}

/** Indices 0..n-1 ordered so that any prefix is spread over the range (0, middle, quarters...). */
export function spreadOrder(n: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const queue: [number, number][] = [[0, n]];
  while (queue.length) {
    const [lo, hi] = queue.shift()!;
    if (hi <= lo) continue;
    const mid = lo + Math.floor((hi - lo) / 2);
    if (!seen.has(mid)) {
      seen.add(mid);
      out.push(mid);
    }
    queue.push([lo, mid], [mid + 1, hi]);
  }
  return out;
}

/** Entries to look at, in order: round robin over the pack's folders, core content first. */
export function chooseEntries(
  pack: Pick<PackEntry, 'preferredPrefix'>,
  entries: readonly AssetManifestEntry[],
  limit: number,
): AssetManifestEntry[] {
  const prefix = pack.preferredPrefix?.toLowerCase();
  const usable = entries.filter((e) => {
    if (!/\.png$/i.test(e.path) || (e.kind !== 'sprite' && e.kind !== 'tileset' && e.kind !== 'ui'))
      return false;
    if ((e.width ?? MIN_SIDE) < MIN_SIDE || (e.height ?? MIN_SIDE) < MIN_SIDE) return false;
    return !HIGH_RES.test(e.path);
  });
  const inPrefix = prefix
    ? usable.filter((e) => e.path.toLowerCase().includes(`/${prefix.replace(/^\/|\/$/g, '')}/`))
    : [];
  const pool = inPrefix.length ? inPrefix : usable;
  const folders = new Map<string, AssetManifestEntry[]>();
  for (const e of [...pool].sort((a, b) => a.path.localeCompare(b.path))) {
    const dir = dirname(e.path);
    (folders.get(dir) ?? folders.set(dir, []).get(dir)!).push(e);
  }
  const ordered = [...folders.entries()]
    .map(([dir, list]) => ({ dir, list: spreadOrder(list.length).map((i) => list[i]!) }))
    .sort((a, b) => Number(PRIORITY.test(b.dir)) - Number(PRIORITY.test(a.dir)));
  const picked: AssetManifestEntry[] = [];
  for (let round = 0; picked.length < limit; round++) {
    let any = false;
    for (const f of ordered) {
      const e = f.list[round];
      if (!e) continue;
      any = true;
      picked.push(e);
      if (picked.length >= limit) break;
    }
    if (!any) break;
  }
  return picked;
}

/** Reads the picture of an entry: the thumbnail when there is one, else a small original. */
function loadEntry(assetsDir: string, e: AssetManifestEntry): PNG | null {
  const thumb = join(assetsDir, '_thumbs', `${e.path}.png`);
  if (existsSync(thumb)) return readPng(thumb);
  const big = Math.max(e.width ?? 0, e.height ?? 0);
  if (big > 0 && big <= MAX_DIRECT_SIDE) return readPng(join(assetsDir, e.path));
  return null;
}

/** Preview pictures shipped with a (3D) pack: `Previews/*.png`, `preview.png`... */
export function findPreviewFiles(packDir: string, limit: number): string[] {
  const found: string[] = [];
  const stack: { abs: string; depth: number; inPreviews: boolean }[] = [
    { abs: packDir, depth: 0, inPreviews: false },
  ];
  while (stack.length) {
    const cur = stack.shift()!;
    let names: import('node:fs').Dirent[];
    try {
      names = readdirSync(cur.abs, { withFileTypes: true });
    } catch {
      continue;
    }
    names.sort((a, b) => a.name.localeCompare(b.name));
    for (const d of names) {
      if (d.isSymbolicLink() || d.name.startsWith('.')) continue;
      const abs = join(cur.abs, d.name);
      if (d.isDirectory()) {
        if (cur.depth < 3) {
          stack.push({
            abs,
            depth: cur.depth + 1,
            inPreviews: cur.inPreviews || /^previews?$/i.test(d.name),
          });
        }
      } else if (
        extname(d.name).toLowerCase() === '.png' &&
        (cur.inPreviews || /^preview/i.test(d.name))
      ) {
        found.push(abs);
      }
    }
  }
  return spreadOrder(found.length)
    .slice(0, limit)
    .sort((a, b) => a - b)
    .map((i) => found[i]!);
}

function checker(width: number, height: number): PNG {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const light = ((x >> 3) + (y >> 3)) % 2 === 0;
      const v = light ? 205 : 170;
      const i = (y * width + x) * 4;
      png.data[i] = v;
      png.data[i + 1] = v;
      png.data[i + 2] = v;
      png.data[i + 3] = 255;
    }
  }
  return png;
}

/**
 * Draws `src` centred in the `cell` x `cell` box at (ox, oy) of `dst`, alpha-blended. Larger
 * pictures are averaged by area (no aliasing), smaller ones are enlarged with nearest neighbour
 * (pixel art stays crisp), by a whole factor when it is at least 2.
 */
export function drawFitted(dst: PNG, src: PNG, ox: number, oy: number, cell: number): void {
  const pad = Math.max(2, Math.floor(cell / 24));
  const inner = cell - 2 * pad;
  let scale = Math.min(inner / src.width, inner / src.height);
  if (scale >= 2) scale = Math.floor(scale);
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const x0 = ox + Math.floor((cell - w) / 2);
  const y0 = oy + Math.floor((cell - h) / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      if (scale >= 1) {
        const sx = Math.min(src.width - 1, Math.floor(x / scale));
        const sy = Math.min(src.height - 1, Math.floor(y / scale));
        const i = (sy * src.width + sx) * 4;
        r = src.data[i]!;
        g = src.data[i + 1]!;
        b = src.data[i + 2]!;
        a = src.data[i + 3]! / 255;
      } else {
        const fx0 = x / scale;
        const fx1 = (x + 1) / scale;
        const fy0 = y / scale;
        const fy1 = (y + 1) / scale;
        let weight = 0;
        for (let sy = Math.floor(fy0); sy < Math.min(src.height, Math.ceil(fy1)); sy++) {
          const wy = Math.min(sy + 1, fy1) - Math.max(sy, fy0);
          for (let sx = Math.floor(fx0); sx < Math.min(src.width, Math.ceil(fx1)); sx++) {
            const wx = Math.min(sx + 1, fx1) - Math.max(sx, fx0);
            const wgt = wx * wy;
            const i = (sy * src.width + sx) * 4;
            const al = src.data[i + 3]! / 255;
            r += src.data[i]! * al * wgt;
            g += src.data[i + 1]! * al * wgt;
            b += src.data[i + 2]! * al * wgt;
            a += al * wgt;
            weight += wgt;
          }
        }
        if (weight > 0) {
          if (a > 0) {
            r /= a;
            g /= a;
            b /= a;
          }
          a /= weight;
        }
      }
      if (a <= 0) continue;
      const di = ((y0 + y) * dst.width + (x0 + x)) * 4;
      dst.data[di] = Math.round(r * a + dst.data[di]! * (1 - a));
      dst.data[di + 1] = Math.round(g * a + dst.data[di + 1]! * (1 - a));
      dst.data[di + 2] = Math.round(b * a + dst.data[di + 2]! * (1 - a));
    }
  }
}

function compose(
  pictures: Picture[],
  cols: number,
  rows: number,
  cell: number,
): { png: Buffer; sources: string[] } {
  const sheet = checker(cols * cell, rows * cell);
  pictures.slice(0, cols * rows).forEach((p, i) => {
    drawFitted(sheet, p.png, (i % cols) * cell, Math.floor(i / cols) * cell, cell);
  });
  return { png: PNG.sync.write(sheet), sources: pictures.map((p) => p.rel) };
}

/**
 * Builds the sample sheet of a pack, or null when there is nothing to show (the pack is then
 * classified by its names only). `entries` are the manifest entries of the pack's library.
 */
export function buildPackSample(
  assetsDir: string,
  pack: Pick<PackEntry, 'id' | 'dimension' | 'preferredPrefix'>,
  entries: readonly AssetManifestEntry[],
): PackSample | null {
  if (pack.dimension === '3d') {
    const files = findPreviewFiles(join(assetsDir, pack.id), PREVIEW_COLS * PREVIEW_ROWS);
    const pictures: Picture[] = [];
    for (const file of files) {
      const png = readPng(file, PREVIEW_MAX_BYTES);
      if (png && png.width >= MIN_SIDE && png.height >= MIN_SIDE) {
        pictures.push({ rel: file.slice(assetsDir.length + 1), png });
      }
    }
    if (!pictures.length) return null;
    const sheet = compose(pictures, PREVIEW_COLS, PREVIEW_ROWS, PREVIEW_CELL);
    return { ...sheet, count: pictures.length };
  }
  const limit = SHEET_COLS * SHEET_ROWS;
  const pictures: Picture[] = [];
  // Take more candidates than cells: some have no thumbnail and are skipped.
  for (const e of chooseEntries(pack, entries, limit * 3)) {
    const png = loadEntry(assetsDir, e);
    if (png && png.width >= MIN_SIDE && png.height >= MIN_SIDE) pictures.push({ rel: e.path, png });
    if (pictures.length >= limit) break;
  }
  if (!pictures.length) return null;
  const sheet = compose(pictures, SHEET_COLS, SHEET_ROWS, CELL);
  return { ...sheet, count: pictures.length };
}

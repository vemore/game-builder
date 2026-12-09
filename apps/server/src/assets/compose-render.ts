import { PNG } from 'pngjs';
import { gridParts } from '@game-builder/shared';
import {
  ComposeError,
  assembleComposite,
  gridSize,
  parseKeyColor,
  type Candidate,
  type GridInfo,
} from './compose-image';
import type { RgbaImage } from './image-decode';
import { drawNumber, numberHeight, numberWidth } from './pixel-digits';

/**
 * The pictures shown to the model by the composed-elements agent (GB-100): the sheet enlarged with
 * a numbered grid (so it can name tiles by column and row), and a montage of numbered candidates
 * (groups of neighbouring tiles assembled into one picture each). Pure, no model call here.
 */

/** Longest side of a picture sent to the model (larger ones are downscaled by the vision input). */
export const MAX_IMAGE_SIDE = 1568;
const CHECKER_A: Rgb = [200, 200, 205];
const CHECKER_B: Rgb = [224, 224, 228];
const GRID_LINE: Rgb = [90, 110, 220];
const LABEL: Rgb = [20, 20, 120];
const LABEL_SCALE = 2;

type Rgb = readonly [number, number, number];

class Canvas {
  readonly png: PNG;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.png = new PNG({ width, height });
  }
  put(x: number, y: number, c: Rgb): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.png.data.set([c[0], c[1], c[2], 255], (y * this.width + x) * 4);
  }
  checker(x0: number, y0: number, w: number, h: number): void {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        this.put(x, y, (((x - x0) >> 3) + ((y - y0) >> 3)) % 2 === 0 ? CHECKER_A : CHECKER_B);
      }
    }
  }
  number(x: number, y: number, n: number): void {
    drawNumber((px, py) => this.put(px, py, LABEL), x, y, n, LABEL_SCALE);
  }
  toPng(): Buffer {
    return PNG.sync.write(this.png);
  }
}

/** Integer factor that enlarges a `w` x `h` picture ×2, or ×1 when a side would pass the limit. */
function gridFactor(w: number, h: number, margin: number): number {
  return Math.max(w, h) * 2 + margin > MAX_IMAGE_SIDE ? 1 : 2;
}

/**
 * The sheet enlarged (×2, or ×1 when it would be too big), tiles outlined, column numbers on top
 * and row numbers on the left. The background colour of the sheet is shown as a checkerboard.
 */
export function renderGridSheet(sheet: RgbaImage, grid: GridInfo): Buffer {
  const { cols, rows } = gridSize(sheet, grid);
  const f = gridFactor(sheet.width, sheet.height, 40);
  const left = numberWidth(Math.max(0, rows - 1), LABEL_SCALE) + 8;
  const top = numberHeight(LABEL_SCALE) + 8;
  const canvas = new Canvas(left + sheet.width * f + 1, top + sheet.height * f + 1);
  canvas.checker(left, top, sheet.width * f, sheet.height * f);
  const key = parseKeyColor(grid.keyColor);
  for (let y = 0; y < sheet.height; y++) {
    for (let x = 0; x < sheet.width; x++) {
      const s = (y * sheet.width + x) * 4;
      if (sheet.data[s + 3]! < 16) continue;
      const rgb: Rgb = [sheet.data[s]!, sheet.data[s + 1]!, sheet.data[s + 2]!];
      if (key && rgb[0] === key[0] && rgb[1] === key[1] && rgb[2] === key[2]) continue;
      for (let dy = 0; dy < f; dy++) {
        for (let dx = 0; dx < f; dx++) canvas.put(left + x * f + dx, top + y * f + dy, rgb);
      }
    }
  }
  // Outline of every tile: top and left edges, then the closing edges.
  const cellPx = grid.cell * f;
  for (let c = 0; c <= cols; c++) {
    const x = left + (c < cols ? c * grid.pitch * f : (cols - 1) * grid.pitch * f + cellPx);
    for (let y = top; y < top + (rows - 1) * grid.pitch * f + cellPx; y++)
      canvas.put(x, y, GRID_LINE);
  }
  for (let r = 0; r <= rows; r++) {
    const y = top + (r < rows ? r * grid.pitch * f : (rows - 1) * grid.pitch * f + cellPx);
    for (let x = left; x < left + (cols - 1) * grid.pitch * f + cellPx; x++)
      canvas.put(x, y, GRID_LINE);
  }
  // Numbers: skipped when they would touch their neighbour.
  const colStep = Math.max(
    1,
    Math.ceil((numberWidth(cols - 1, LABEL_SCALE) + 3) / (grid.pitch * f)),
  );
  for (let c = 0; c < cols; c += colStep) canvas.number(left + c * grid.pitch * f + 2, 3, c);
  const rowStep = Math.max(1, Math.ceil((numberHeight(LABEL_SCALE) + 3) / (grid.pitch * f)));
  for (let r = 0; r < rows; r += rowStep) {
    canvas.number(3, top + r * grid.pitch * f + 2, r);
  }
  return canvas.toPng();
}

export const CANDIDATES_PER_IMAGE = 48;
export const MAX_CANDIDATE_IMAGES = 2;
const TILE_BOX = 96;
const TILE_PAD = 6;
const PER_ROW = 8;

export interface CandidateMontage {
  images: Buffer[];
  /** Numbers of the candidates drawn, in order. */
  shown: number[];
  /** Candidates left out because there are more than 96 (the smallest ones). */
  omitted: number;
}

/** The parts of a candidate: one per tile, so the drawing is joined across the margin. */
export function candidateParts(candidate: Candidate, grid: GridInfo) {
  const { col, row } = candidate.box;
  return candidate.cells.flatMap(([c, r]) =>
    gridParts(grid.cell, grid.pitch, c, r, 1, 1).map((p) => ({
      ...p,
      dx: (c - col) * grid.cell,
      dy: (r - row) * grid.cell,
    })),
  );
}

/**
 * Each candidate assembled, enlarged by a whole factor up to 96 px, on a checkerboard with its
 * number. 48 per picture, 2 pictures at most (the biggest candidates when there are more).
 */
export function renderCandidateSheets(
  sheet: RgbaImage,
  candidates: readonly Candidate[],
  grid: GridInfo,
): CandidateMontage {
  const max = CANDIDATES_PER_IMAGE * MAX_CANDIDATE_IMAGES;
  const kept =
    candidates.length > max
      ? [...candidates]
          .sort((a, b) => b.cells.length - a.cells.length || a.n - b.n)
          .slice(0, max)
          .sort((a, b) => a.n - b.n)
      : [...candidates];
  const images: Buffer[] = [];
  const labelH = numberHeight(LABEL_SCALE) + 4;
  const boxW = TILE_BOX + 2 * TILE_PAD;
  const boxH = TILE_BOX + labelH + 2 * TILE_PAD;
  for (let start = 0; start < kept.length; start += CANDIDATES_PER_IMAGE) {
    const batch = kept.slice(start, start + CANDIDATES_PER_IMAGE);
    const rows = Math.ceil(batch.length / PER_ROW);
    const canvas = new Canvas(Math.min(batch.length, PER_ROW) * boxW, rows * boxH);
    batch.forEach((cand, i) => {
      const x0 = (i % PER_ROW) * boxW;
      const y0 = Math.floor(i / PER_ROW) * boxH;
      canvas.checker(x0 + 1, y0 + 1, boxW - 2, boxH - 2);
      canvas.number(x0 + TILE_PAD, y0 + 3, cand.n);
      let art;
      try {
        art = assembleComposite(sheet, candidateParts(cand, grid), { keyColor: grid.keyColor });
      } catch (err) {
        if (err instanceof ComposeError) return;
        throw err;
      }
      const decoded = PNG.sync.read(art.png);
      const f = Math.max(1, Math.floor(TILE_BOX / Math.max(art.width, art.height)));
      const ox = x0 + TILE_PAD + Math.floor((TILE_BOX - art.width * f) / 2);
      const oy = y0 + labelH + TILE_PAD + Math.floor((TILE_BOX - art.height * f) / 2);
      for (let y = 0; y < art.height; y++) {
        for (let x = 0; x < art.width; x++) {
          const s = (y * art.width + x) * 4;
          if (decoded.data[s + 3]! < 16) continue;
          const rgb: Rgb = [decoded.data[s]!, decoded.data[s + 1]!, decoded.data[s + 2]!];
          for (let dy = 0; dy < f; dy++) {
            for (let dx = 0; dx < f; dx++) canvas.put(ox + x * f + dx, oy + y * f + dy, rgb);
          }
        }
      }
    });
    images.push(canvas.toPng());
  }
  return { images, shown: kept.map((c) => c.n), omitted: candidates.length - kept.length };
}

/** Assembled elements side by side, numbered 1..n (the review picture of `compose-packs --review`). */
export function renderElementSheet(pictures: readonly Buffer[]): Buffer {
  const decoded = pictures.map((b) => PNG.sync.read(b));
  const labelH = numberHeight(LABEL_SCALE) + 4;
  const per = 8;
  const rows = Math.max(1, Math.ceil(decoded.length / per));
  const canvas = new Canvas(
    Math.max(1, Math.min(decoded.length, per)) * (TILE_BOX + 12),
    rows * (TILE_BOX + labelH + 12),
  );
  decoded.forEach((png, i) => {
    const x0 = (i % per) * (TILE_BOX + 12);
    const y0 = Math.floor(i / per) * (TILE_BOX + labelH + 12);
    canvas.checker(x0 + 1, y0 + 1, TILE_BOX + 10, TILE_BOX + labelH + 10);
    canvas.number(x0 + 6, y0 + 3, i + 1);
    const f = Math.max(1, Math.floor(TILE_BOX / Math.max(png.width, png.height)));
    const ox = x0 + 6 + Math.floor((TILE_BOX - png.width * f) / 2);
    const oy = y0 + labelH + 6 + Math.floor((TILE_BOX - png.height * f) / 2);
    for (let y = 0; y < png.height; y++) {
      for (let x = 0; x < png.width; x++) {
        const s = (y * png.width + x) * 4;
        if (png.data[s + 3]! < 16) continue;
        const rgb: Rgb = [png.data[s]!, png.data[s + 1]!, png.data[s + 2]!];
        for (let dy = 0; dy < f; dy++) {
          for (let dx = 0; dx < f; dx++) canvas.put(ox + x * f + dx, oy + y * f + dy, rgb);
        }
      }
    }
  });
  return canvas.toPng();
}

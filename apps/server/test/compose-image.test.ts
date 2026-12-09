import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { gridParts } from '@game-builder/shared';
import {
  ComposeError,
  assembleComposite,
  findCandidates,
  gridSize,
  readSheet,
} from '../src/assets/compose-image';
import {
  CANDIDATES_PER_IMAGE,
  renderCandidateSheets,
  renderElementSheet,
  renderGridSheet,
} from '../src/assets/compose-render';
import { GRID, KEY, carSheet, colour, makeSheet } from './compose-helpers';

const pixel = (img: { width: number; data: Uint8Array | Buffer }, x: number, y: number) =>
  Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

describe('assembleComposite (GB-100)', () => {
  it('joins the tiles across the margin: same pixels as the original drawing', () => {
    const sheet = carSheet();
    const parts = gridParts(16, 17, 2, 1, 3, 2);
    const { png, width, height } = assembleComposite(sheet, parts, { keyColor: KEY });
    expect([width, height]).toEqual([40, 20]);
    const out = PNG.sync.read(png);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        expect(pixel(out, x, y), `${x},${y}`).toEqual(colour(x + 4, y + 6));
      }
    }
  });

  it('makes the background colour transparent and trims empty rows and columns', () => {
    const sheet = carSheet();
    const { png } = assembleComposite(sheet, gridParts(16, 17, 2, 1, 3, 2), { keyColor: KEY });
    const out = PNG.sync.read(png);
    // Edges of the trimmed picture are all drawn: no empty border is left.
    for (let x = 0; x < out.width; x++) {
      expect(pixel(out, x, 0)[3]).toBe(255);
      expect(pixel(out, x, out.height - 1)[3]).toBe(255);
    }
    // No magenta left anywhere.
    for (let i = 0; i < out.data.length; i += 4) {
      expect(out.data[i] === 255 && out.data[i + 1] === 0 && out.data[i + 2] === 255).toBe(false);
    }
  });

  it('keeps the background when no key colour is given', () => {
    const sheet = carSheet();
    const { width } = assembleComposite(sheet, gridParts(16, 17, 2, 1, 3, 2));
    expect(width).toBe(48);
  });

  it('mirrors the picture with flipX', () => {
    const sheet = carSheet();
    const parts = gridParts(16, 17, 2, 1, 3, 2);
    const a = PNG.sync.read(assembleComposite(sheet, parts, { keyColor: KEY }).png);
    const b = PNG.sync.read(assembleComposite(sheet, parts, { keyColor: KEY, flipX: true }).png);
    expect([b.width, b.height]).toEqual([a.width, a.height]);
    for (const [x, y] of [
      [0, 0],
      [3, 7],
      [39, 19],
    ] as const) {
      expect(pixel(b, a.width - 1 - x, y)).toEqual(pixel(a, x, y));
    }
  });

  it('writes the same bytes every time', () => {
    const sheet = carSheet();
    const parts = gridParts(16, 17, 2, 1, 3, 2);
    const one = assembleComposite(sheet, parts, { keyColor: KEY }).png;
    const two = assembleComposite(carSheet(), parts, { keyColor: KEY }).png;
    expect(one.equals(two)).toBe(true);
  });

  it('refuses a rectangle outside the sheet and a picture with nothing visible', () => {
    const sheet = carSheet();
    expect(() =>
      assembleComposite(sheet, gridParts(16, 17, 7, 3, 2, 1), { keyColor: KEY }),
    ).toThrow(ComposeError);
    expect(() =>
      assembleComposite(sheet, gridParts(16, 17, 0, 0, 1, 1), { keyColor: KEY }),
    ).toThrow(/nothing visible/);
    expect(() => assembleComposite(sheet, [])).toThrow(ComposeError);
  });

  it('reads a PNG sheet', () => {
    const png = new PNG({ width: 2, height: 1 });
    png.data.set([1, 2, 3, 255, 4, 5, 6, 0]);
    const img = readSheet(PNG.sync.write(png));
    expect([img.width, img.height]).toEqual([2, 1]);
    expect(Array.from(img.data.subarray(0, 4))).toEqual([1, 2, 3, 255]);
  });
});

describe('renderGridSheet and renderCandidateSheets (GB-100)', () => {
  it('enlarges the sheet and numbers columns and rows', () => {
    const sheet = carSheet();
    const png = PNG.sync.read(renderGridSheet(sheet, GRID));
    expect(png.width).toBeGreaterThan(sheet.width * 2);
    expect(png.height).toBeGreaterThan(sheet.height * 2);
    // Digits are drawn in dark blue in the top margin (column numbers) and the left one (rows).
    const blue = (x: number, y: number) => {
      const p = pixel(png, x, y);
      return p[0] === 20 && p[1] === 20 && p[2] === 120;
    };
    let top = 0;
    for (let y = 0; y < 14; y++) for (let x = 0; x < png.width; x++) if (blue(x, y)) top++;
    let left = 0;
    for (let x = 0; x < 14; x++) for (let y = 14; y < png.height; y++) if (blue(x, y)) left++;
    expect(top).toBeGreaterThan(20);
    expect(left).toBeGreaterThan(20);
  });

  it('keeps big sheets under 1568 px', () => {
    const big = makeSheet(60, 60, () => null);
    expect(gridSize(big, GRID)).toEqual({ cols: 60, rows: 60 });
    const png = PNG.sync.read(renderGridSheet(big, GRID));
    expect(Math.max(png.width, png.height)).toBeLessThanOrEqual(1568);
  });

  it('draws each candidate on a checkerboard with its number', () => {
    const sheet = carSheet();
    const candidates = findCandidates(sheet, GRID);
    expect(candidates).toHaveLength(1);
    const montage = renderCandidateSheets(sheet, candidates, GRID);
    expect(montage.images).toHaveLength(1);
    expect(montage.shown).toEqual([1]);
    expect(montage.omitted).toBe(0);
    const png = PNG.sync.read(montage.images[0]!);
    expect(png.width).toBe(96 + 12);
    let digits = 0;
    for (let y = 0; y < 14; y++)
      for (let x = 0; x < png.width; x++) {
        const p = pixel(png, x, y);
        if (p[0] === 20 && p[1] === 20 && p[2] === 120) digits++;
      }
    expect(digits).toBeGreaterThan(5);
  });

  it('shows 96 candidates at most, in two pictures, and says how many were left out', () => {
    const sheet = carSheet();
    const one = findCandidates(sheet, GRID)[0]!;
    const many = Array.from({ length: 100 }, (_, i) => ({ ...one, n: i + 1 }));
    const montage = renderCandidateSheets(sheet, many, GRID);
    expect(montage.images).toHaveLength(2);
    expect(montage.shown).toHaveLength(2 * CANDIDATES_PER_IMAGE);
    expect(montage.omitted).toBe(4);
  });

  it('draws a review sheet of assembled elements', () => {
    const sheet = carSheet();
    const art = assembleComposite(sheet, gridParts(16, 17, 2, 1, 3, 2), { keyColor: KEY }).png;
    const png = PNG.sync.read(renderElementSheet([art, art]));
    expect(png.width).toBe(2 * 108);
  });
});

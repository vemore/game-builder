import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { cutSprites, SpriteUnsupportedError } from '../src/assets/sprite-sheet';
import { PNG_1X1, makePng, type Rgba } from './helpers';

const PINK: Rgba = [255, 120, 200, 255];
const CLEAR: Rgba = [0, 0, 0, 0];
const BLUE: Rgba = [40, 90, 220, 255];
const DARK: Rgba = [20, 20, 30, 255];

/** A little character: a body, a head and two feet, `size` wide at most. */
function sprite(lx: number, ly: number, body: Rgba = BLUE): Rgba | null {
  if (ly >= 3 && ly <= 12 && lx >= 2 && lx <= 9) return body;
  if (ly >= 0 && ly <= 2 && lx >= 4 && lx <= 7) return DARK;
  if (ly >= 13 && ly <= 15 && (lx === 3 || lx === 4 || lx === 7 || lx === 8)) return DARK;
  return null;
}

/** A grid of `cols` x `rows` sprites, one per `cell` pixels, on a background. */
function sheet(opts: {
  cols: number;
  rows: number;
  cell: number;
  gap: number;
  bg: Rgba;
  text?: boolean;
}) {
  const { cols, rows, cell, gap, bg } = opts;
  const width = cols * cell;
  const textRows = opts.text ? 14 : 0;
  const height = rows * cell + textRows;
  return makePng(width, height, (x, y) => {
    if (opts.text && y >= rows * cell + 3 && y < rows * cell + 10 && x >= 4 && x < width - 4) {
      // Letters: 3 px wide glyph strokes with 2 px between them.
      if ((x - 4) % 5 < 3 && (y + x) % 7 !== 0) return DARK;
    }
    if (y >= rows * cell) return bg;
    const lx = (x % cell) - gap;
    const ly = (y % cell) - gap;
    return sprite(lx, ly) ?? bg;
  });
}

describe('cutSprites', () => {
  it('keeps a single transparent picture untouched', () => {
    const png = makePng(40, 40, (x, y) => (x > 8 && x < 32 && y > 5 && y < 36 ? BLUE : CLEAR));
    const result = cutSprites(png);
    expect(result.kind).toBe('single');
    expect(result.frames).toHaveLength(1);
    expect(result.frames[0]!.equals(png)).toBe(true);
  });

  it('keeps tiny pictures as they are (a 1x1 icon)', () => {
    const result = cutSprites(PNG_1X1);
    expect(result.kind).toBe('single');
    expect(result.frames[0]!.equals(PNG_1X1)).toBe(true);
  });

  it('makes the plain background of a single picture transparent and crops it', () => {
    const png = makePng(80, 60, (x, y) =>
      x >= 20 && x < 50 && y >= 10 && y < 45 ? (x === 30 ? DARK : BLUE) : PINK,
    );
    const result = cutSprites(png);
    expect(result.kind).toBe('single');
    expect(result.width).toBe(30);
    expect(result.height).toBe(35);
    const out = PNG.sync.read(result.frames[0]!);
    expect(out.width).toBe(30);
    expect(out.data[3]).toBe(255); // the picture itself stays opaque
  });

  it('uses an opaque picture without a plain background as it is', () => {
    const png = makePng(40, 40, (x, y) => [x * 6, y * 6, (x + y) * 3, 255]);
    const result = cutSprites(png);
    expect(result.kind).toBe('single');
    expect(result.frames[0]!.equals(png)).toBe(true);
  });

  it('cuts a grid sheet on a coloured background into same-size frames', () => {
    const result = cutSprites(sheet({ cols: 4, rows: 2, cell: 20, gap: 4, bg: PINK }));
    expect(result.kind).toBe('sheet');
    expect(result.frames).toHaveLength(4); // first row only
    expect(result.width).toBe(8);
    expect(result.height).toBe(16);
    for (const frame of result.frames) {
      const png = PNG.sync.read(frame);
      expect(png.width).toBe(8);
      expect(png.height).toBe(16);
      expect(png.data[3]).toBe(0); // corner: background made transparent
      expect(png.data[(8 * 16 - 1) * 4 + 3]).toBe(0);
    }
  });

  it('cuts a sheet whose background is already transparent', () => {
    const result = cutSprites(sheet({ cols: 3, rows: 3, cell: 24, gap: 6, bg: CLEAR }));
    expect(result.kind).toBe('sheet');
    expect(result.frames).toHaveLength(3);
  });

  it('ignores a line of text under the sprites', () => {
    const result = cutSprites(sheet({ cols: 4, rows: 2, cell: 20, gap: 4, bg: PINK, text: true }));
    expect(result.kind).toBe('sheet');
    expect(result.frames).toHaveLength(4);
    expect(result.height).toBe(16);
  });

  it('separates sprites that touch each other on a regular grid', () => {
    // 3 x 3 cells of 16 px: the feet of one sprite touch the head of the one below.
    const png = makePng(48, 48, (x, y) => sprite(x % 16, y % 16) ?? CLEAR);
    const result = cutSprites(png);
    expect(result.kind).toBe('sheet');
    expect(result.frames).toHaveLength(3);
    expect(result.height).toBe(16);
  });

  it('refuses a picture made of several different things', () => {
    const png = makePng(120, 80, (x, y) => {
      if (x >= 4 && x < 44 && y >= 4 && y < 44) return BLUE;
      for (const ox of [56, 80, 100]) {
        if (x >= ox && x < ox + 22 && y >= 4 && y < 26) return DARK;
      }
      return PINK;
    });
    expect(() => cutSprites(png)).toThrow(SpriteUnsupportedError);
  });

  it('refuses an empty picture and files that are not PNG', () => {
    expect(() => cutSprites(makePng(32, 32, () => CLEAR))).toThrow(SpriteUnsupportedError);
    expect(() => cutSprites(Buffer.from('GIF89a......'))).toThrow(SpriteUnsupportedError);
  });
});

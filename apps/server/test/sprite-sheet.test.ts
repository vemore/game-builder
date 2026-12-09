import { GifWriter } from 'omggif';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { cutSprites } from '../src/assets/sprite-cut';
import {
  applyPoses,
  cutFrameImages,
  cutHeroPictures,
  sheetFrameRects,
  SpriteUnsupportedError,
} from '../src/assets/sprite-sheet';
import { PNG_1X1, makePng, type Rgba } from './helpers';

const PINK: Rgba = [255, 120, 200, 255];
const CLEAR: Rgba = [0, 0, 0, 0];
const BLUE: Rgba = [40, 90, 220, 255];
const DARK: Rgba = [20, 20, 30, 255];

/** A little character: a body, a head and two feet, `size` wide at most. */
function sprite(lx: number, ly: number, body: Rgba = BLUE): Rgba | null {
  if (ly >= 3 && ly <= 12 && lx >= 2 && lx <= 13) return body;
  if (ly >= 0 && ly <= 2 && lx >= 5 && lx <= 10) return DARK;
  if (ly >= 13 && ly <= 15 && (lx === 5 || lx === 10)) return DARK;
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
    const png = makePng(40, 40, (x, y) =>
      x > 8 && x < 32 && y > 5 && y < 36 ? (y > 30 ? DARK : BLUE) : CLEAR,
    );
    const result = cutSprites(png);
    expect(result.kind).toBe('single');
    expect(result.frames).toHaveLength(1);
    expect(result.frames[0]!.equals(png)).toBe(true);
  });

  it('refuses tiny pictures (a 1x1 icon, a 10 px glyph)', () => {
    expect(() => cutSprites(PNG_1X1)).toThrow(SpriteUnsupportedError);
    expect(() => cutSprites(makePng(10, 10, (x) => (x < 5 ? BLUE : DARK)))).toThrow(
      SpriteUnsupportedError,
    );
  });

  it('refuses flat single-colour shapes (letters of a font) but not shaded ones', () => {
    const glyphs = makePng(80, 24, (x, y) =>
      y > 4 && y < 20 && x % 10 < 6 && x >= 4 && x < 76 && !(y > 10 && y < 14 && x % 10 > 1)
        ? DARK
        : CLEAR,
    );
    expect(() => cutSprites(glyphs)).toThrow(SpriteUnsupportedError);
    const shaded = makePng(40, 40, (x, y) =>
      x > 8 && x < 32 && y > 5 && y < 36 ? (x < 20 ? BLUE : DARK) : CLEAR,
    );
    expect(cutSprites(shaded).kind).toBe('single');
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

  it('refuses an opaque picture without a plain background (a photo, a scene)', () => {
    const png = makePng(40, 40, (x, y) => [x * 6, y * 6, (x + y) * 3, 255]);
    expect(() => cutSprites(png)).toThrow(SpriteUnsupportedError);
  });

  it('cuts a grid sheet on a coloured background into same-size frames', () => {
    const result = cutSprites(sheet({ cols: 4, rows: 2, cell: 20, gap: 4, bg: PINK }));
    expect(result.kind).toBe('sheet');
    expect(result.frames).toHaveLength(4); // first row only
    expect(result.width).toBe(12);
    expect(result.height).toBe(16);
    for (const frame of result.frames) {
      const png = PNG.sync.read(frame);
      expect(png.width).toBe(12);
      expect(png.height).toBe(16);
      expect(png.data[3]).toBe(0); // corner: background made transparent
      expect(png.data[(12 * 16 - 1) * 4 + 3]).toBe(0);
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

  it('cuts sprites that fill their cell from edge to edge on a regular grid (GB-043)', () => {
    // 3 x 3 cells of 32 px; the nose and the tail of neighbours meet on the cell line, and a finer
    // grid (16 px) would cut every body in two.
    const pig = (lx: number, ly: number, v: number): Rgba | null => {
      if (ly === 14 && (lx <= 2 || lx >= 29)) return DARK; // tail and nose reach the cell edge
      if (ly >= 8 && ly < 24 && lx >= 3 && lx < 29) return lx < 8 ? BLUE : [230, 170, 130, 255];
      if (ly >= 24 && ly < 28 && [6 + v, 10 + v, 20 + v, 24 + v].includes(lx)) return DARK;
      return null;
    };
    const png = makePng(96, 96, (x, y) => pig(x % 32, y % 32, Math.floor(x / 32) % 2) ?? CLEAR);
    const result = cutSprites(png);
    expect(result.kind).toBe('sheet');
    expect(result.frames).toHaveLength(3);
    expect(result.width).toBeGreaterThanOrEqual(28);
    expect(result.width).toBeLessThanOrEqual(32);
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

  describe('single pictures must be one clean subject', () => {
    const GRASS: Rgba = [110, 190, 90, 255];
    const WOOD: Rgba = [120, 70, 40, 255];
    const SLATE: Rgba = [90, 100, 130, 255];
    const WHITE: Rgba = [250, 250, 250, 255];

    it('refuses a banner: a fenced scene on grass with a house, animals and a title', () => {
      const png = makePng(200, 120, (x, y) => {
        // Fence around the scene, connected to a house in the corner.
        if (x < 4 || x >= 196 || y < 4 || y >= 116) return GRASS;
        if (x < 8 || x >= 192 || y < 8 || y >= 112) return WOOD;
        if (x >= 8 && x < 50 && y >= 70 && y < 112) return SLATE; // house
        if (x >= 50 && x < 110 && y >= 20 && y < 44) return DARK; // title sign
        if (y >= 28 && y < 36 && x >= 54 && x < 106 && (x - 54) % 6 < 4) return WHITE; // letters
        for (const ox of [70, 100, 130, 160]) {
          if (x >= ox && x < ox + 14 && y >= 70 && y < 86) return BLUE; // animals
        }
        return GRASS;
      });
      expect(() => cutSprites(png)).toThrow(SpriteUnsupportedError);
    });

    it('refuses a character with a big title line of letters', () => {
      const png = makePng(120, 100, (x, y) => {
        if (x >= 40 && x < 80 && y >= 40 && y < 90) return BLUE;
        // Ten big letters on one line above the character.
        if (y >= 8 && y < 28 && x >= 10 && x < 110 && (x - 10) % 10 < 7) return DARK;
        return CLEAR;
      });
      expect(() => cutSprites(png)).toThrow(SpriteUnsupportedError);
    });

    it('keeps a character that has a small caption under it', () => {
      const png = makePng(120, 100, (x, y) => {
        if (x >= 40 && x < 80 && y >= 10 && y < 80) return y < 30 ? DARK : BLUE;
        if (y >= 90 && y < 94 && x >= 20 && x < 100 && (x - 20) % 8 < 5) return DARK;
        return CLEAR;
      });
      const result = cutSprites(png);
      expect(result.kind).toBe('single');
      expect(result.width).toBe(40);
    });

    it('refuses a big shape surrounded by a crowd of small objects (an atlas)', () => {
      const png = makePng(200, 120, (x, y) => {
        if (x >= 10 && x < 90 && y >= 10 && y < 110) return BLUE;
        // Twenty small items on a grid to the right.
        if (x >= 100 && y >= 10 && x % 20 < 8 && y % 20 < 8 && x < 200) return DARK;
        return CLEAR;
      });
      expect(() => cutSprites(png)).toThrow(SpriteUnsupportedError);
    });

    it('refuses an atlas whose items are glued together by diagonal pixels', () => {
      // A checkerboard of 6 px squares: every square touches its neighbours by a corner only.
      const png = makePng(120, 120, (x, y) =>
        (Math.floor(x / 6) + Math.floor(y / 6)) % 2 === 0 ? BLUE : CLEAR,
      );
      expect(() => cutSprites(png)).toThrow(SpriteUnsupportedError);
    });

    it('refuses a sheet whose first shape is itself an atlas of glued items', () => {
      const png = makePng(200, 110, (x, y) => {
        if (x < 100) return (Math.floor(x / 6) + Math.floor(y / 6)) % 2 === 0 ? BLUE : CLEAR;
        return x >= 120 && x < 190 && y >= 10 && y < 60 ? DARK : CLEAR;
      });
      expect(() => cutSprites(png)).toThrow(SpriteUnsupportedError);
    });

    it('refuses an opaque rectangle that fills the whole picture', () => {
      const png = makePng(100, 60, (x, y) => (x < 4 || y < 4 ? GRASS : x % 9 === 0 ? DARK : BLUE));
      expect(() => cutSprites(png)).toThrow(SpriteUnsupportedError);
    });
  });

  describe('sheets with grid lines', () => {
    const LINE: Rgba = [0, 170, 30, 255];
    const PURPLE: Rgba = [150, 20, 145, 255];

    /** Purple cells (24 x 32) separated and surrounded by 3 px lines of green, one sprite each. */
    const gridSheet = (cols: number) =>
      makePng(cols * 27 + 3, 35, (x, y) => {
        const cx = (x - 3) % 27;
        const cy = y - 3;
        if (x < 3 || cy < 0 || cy >= 32 || cx >= 24 || cx < 0) return LINE;
        const lx = cx - 7;
        if (lx >= 0 && lx < 12 && cy >= 8 && cy < 30) return lx < 6 ? BLUE : DARK;
        return PURPLE;
      });

    it('removes the background of every cell, not only the grid lines', () => {
      const result = cutSprites(gridSheet(5));
      expect(result.kind).toBe('sheet');
      expect(result.frames).toHaveLength(5);
      expect(result.width).toBe(12);
      expect(result.height).toBe(22);
      for (const frame of result.frames) {
        const png = PNG.sync.read(frame);
        const opaque = [...Array(png.width * png.height).keys()].filter(
          (i) => png.data[i * 4 + 3]! > 0,
        );
        expect(opaque).toHaveLength(12 * 22); // the sprite only: no purple left
        for (const i of opaque) {
          expect([BLUE[0], DARK[0]]).toContain(png.data[i * 4]!);
        }
      }
    });

    it('does not eat a solid sprite whose colour covers the whole outline', () => {
      const png = makePng(96, 48, (x, y) => {
        const lx = (x % 24) - 6;
        const ly = (y % 24) - 4;
        return lx >= 0 && lx < 12 && ly >= 0 && ly < 14 ? (ly < 4 ? DARK : BLUE) : PINK;
      });
      expect(cutSprites(png).frames).toHaveLength(4);
    });
  });

  it('refuses a catalogue of many different things (a tile atlas)', () => {
    const colours: Rgba[] = [
      BLUE,
      DARK,
      [200, 40, 40, 255],
      [40, 180, 60, 255],
      [220, 200, 30, 255],
    ];
    const png = makePng(8 * 20, 6 * 20, (x, y) => {
      const c = Math.floor(x / 20);
      const r = Math.floor(y / 20);
      const size = 6 + ((c * 7 + r * 3) % 9);
      const lx = (x % 20) - 2;
      const ly = (y % 20) - 2;
      return lx >= 0 && lx < size && ly >= 0 && ly < 16 - ((c + r) % 4) * 2
        ? colours[(c * 2 + r) % 5]!
        : CLEAR;
    });
    expect(() => cutSprites(png)).toThrow(SpriteUnsupportedError);
  });

  describe('walk cycle of a sheet', () => {
    const RED: Rgba = [220, 40, 40, 255];
    const GREEN: Rgba = [40, 200, 60, 255];

    /** A pose of a 16 x 20 character; `variant` moves the feet and a hand. */
    const pose = (lx: number, ly: number, variant: number, body: Rgba): Rgba | null => {
      if (ly >= 2 && ly < 14 && lx >= 2 && lx < 14) return body;
      if (ly >= 0 && ly < 2 && lx >= 5 && lx < 11) return DARK;
      const stride = variant % 2 === 0 ? 0 : 1;
      if (
        ly >= 14 &&
        ly < 20 &&
        (lx === 4 + stride || lx === 5 + stride || lx === 10 - stride || lx === 11 - stride)
      ) {
        return DARK;
      }
      return null;
    };
    /** Each pose is `[variant, body, width scale]`; a different pose is much bigger or another colour. */
    const rowSheet = (rows: ('walk' | 'big' | 'other' | 'none')[][]) =>
      makePng(Math.max(...rows.map((r) => r.length)) * 30, rows.length * 40, (x, y) => {
        const kind = rows[Math.floor(y / 40)]![Math.floor(x / 30)] ?? 'none';
        const col = Math.floor(x / 30);
        if (kind === 'none') return CLEAR;
        const lx = (x % 30) - 6;
        const ly = (y % 40) - 6;
        if (kind === 'walk') return pose(lx, ly, col, BLUE) ?? CLEAR;
        if (kind === 'big') {
          // A parachute-like pose: more than twice as wide.
          return lx >= -4 && lx < 24 && ly >= 0 && ly < 20 ? GREEN : CLEAR;
        }
        return pose(lx, ly, col, RED) ?? CLEAR; // same shape, other colours
      });

    it('stops the walk at the first pose that is not like the others', () => {
      const result = cutSprites(rowSheet([['walk', 'walk', 'walk', 'big', 'walk']]));
      expect(result.kind).toBe('sheet');
      expect(result.frames).toHaveLength(3);
    });

    it('does not mix other-coloured poses into the walk', () => {
      const result = cutSprites(rowSheet([['walk', 'walk', 'other', 'other', 'walk']]));
      expect(result.frames).toHaveLength(2);
    });

    it('prefers the row that looks like a walk cycle over the first row', () => {
      const result = cutSprites(
        rowSheet([
          ['walk', 'other', 'big', 'other'],
          ['walk', 'walk', 'walk', 'walk'],
        ]),
      );
      expect(result.kind).toBe('sheet');
      expect(result.frames).toHaveLength(4);
    });

    it('takes the walk of the hero, not the longer run of an enemy (GB-045)', () => {
      // 'walk' is the blue hero, 'other' a red enemy: the red run is the longest (5 poses) but
      // the hero owns most of the poses of the sheet and starts it.
      const result = cutSprites(
        rowSheet([
          ['walk', 'other', 'other', 'other', 'other', 'other'],
          ['walk', 'walk', 'walk', 'walk'],
          ['walk', 'walk', 'walk'],
        ]),
      );
      expect(result.kind).toBe('sheet');
      expect(result.frames).toHaveLength(4);
      for (const frame of result.frames) {
        const { data } = PNG.sync.read(frame);
        for (let i = 0; i < data.length; i += 4) expect(data[i]! < 150).toBe(true); // no red
      }
    });

    it('still takes the longest run when the hero has no walk of its own', () => {
      const result = cutSprites(
        rowSheet([
          ['walk', 'other', 'other', 'other', 'other', 'other'],
          ['walk', 'big', 'walk', 'big', 'walk'],
        ]),
      );
      expect(result.frames).toHaveLength(5);
    });

    it('keeps only the first pose when no two neighbours look alike', () => {
      const result = cutSprites(rowSheet([['walk', 'other', 'big', 'other', 'big']]));
      expect(result.kind).toBe('single');
      expect(result.frames).toHaveLength(1);
      expect(result.width).toBe(12);
    });
  });
});

describe('sheetFrameRects', () => {
  it('gives the rectangles of each row of a transparent grid sheet', () => {
    const out = sheetFrameRects(sheet({ cols: 4, rows: 2, cell: 20, gap: 4, bg: CLEAR }))!;
    expect(out.rows.map((r) => r.length)).toEqual([4, 4]);
    expect(out.run).toHaveLength(4);
    expect(out.rows[0]![0]).toEqual({ x: 6, y: 4, w: 12, h: 16 });
    expect(out.rows[1]![2]).toEqual({ x: 46, y: 24, w: 12, h: 16 });
    // Left to right in the row.
    expect(out.rows[0]!.map((r) => r.x)).toEqual([6, 26, 46, 66]);
  });

  it('gives one run for a strip', () => {
    const out = sheetFrameRects(sheet({ cols: 6, rows: 1, cell: 20, gap: 4, bg: CLEAR }))!;
    expect(out.rows).toHaveLength(1);
    expect(out.run).toHaveLength(6);
  });

  it('splits a row at the first pose that does not look like the others', () => {
    const GREEN: Rgba = [40, 200, 60, 255];
    const png = makePng(120, 40, (x, y) => {
      const col = Math.floor(x / 30);
      const lx = (x % 30) - 6;
      const ly = y - 6;
      if (col < 2) return sprite(lx + 6, ly + 6) ?? CLEAR;
      return lx >= -4 && lx < 24 && ly >= 0 && ly < 20 ? GREEN : CLEAR;
    });
    const out = sheetFrameRects(png)!;
    expect(out.rows.map((r) => r.length)).toEqual([2, 2]);
  });

  it('skips sheets with an opaque background (nothing is re-rendered, no flood fill)', () => {
    expect(sheetFrameRects(sheet({ cols: 4, rows: 2, cell: 20, gap: 4, bg: PINK }))).toBeNull();
  });

  it('gives nothing for a single sprite, a catalogue of different shapes, junk or a huge picture', () => {
    const one = makePng(40, 40, (x, y) => (x > 8 && x < 32 && y > 5 && y < 36 ? BLUE : CLEAR));
    expect(sheetFrameRects(one)).toBeNull();
    const shapes = makePng(160, 40, (x, y) => {
      const col = Math.floor(x / 40);
      const lx = x % 40;
      // Each cell is a rectangle of another size and colour.
      const w = 8 + col * 6;
      return lx >= 4 && lx < 4 + w && y >= 4 && y < 4 + w
        ? ([col * 60, 90, 200 - col * 40, 255] as Rgba)
        : CLEAR;
    });
    expect(sheetFrameRects(shapes)).toBeNull();
    expect(sheetFrameRects(Buffer.from('not a png'))).toBeNull();
    expect(sheetFrameRects(makePng(4000, 20, () => CLEAR))).toBeNull();
  });

  it('leaves cutSprites alone: the same grid still cuts to one row of frames', () => {
    const png = sheet({ cols: 4, rows: 2, cell: 20, gap: 4, bg: CLEAR });
    expect(cutSprites(png).frames).toHaveLength(4);
  });
});

describe('other formats and separate frames (GB-013)', () => {
  const body = (lx: number, ly: number, c: Rgba): Rgba | null => {
    if (ly >= 3 && ly <= 12 && lx >= 2 && lx <= 13) return c;
    if (ly >= 0 && ly <= 2 && lx >= 5 && lx <= 10) return DARK;
    if (ly >= 13 && ly <= 15 && (lx === 5 || lx === 10)) return DARK;
    return null;
  };
  const rawOf = (png: Buffer) => PNG.sync.read(png).data;

  it('cuts a sheet saved as JPEG (noisy background and all)', () => {
    const png = sheet({ cols: 4, rows: 1, cell: 24, gap: 4, bg: PINK });
    const { width, height } = PNG.sync.read(png);
    const file = jpeg.encode({ data: rawOf(png), width, height }, 85).data;
    const result = cutSprites(file);
    expect(result.kind).toBe('sheet');
    expect(result.frames).toHaveLength(4);
    // The cut frames are PNG files with a transparent background.
    const first = PNG.sync.read(result.frames[0]!);
    expect(first.data[3]).toBe(0);
  });

  it('cuts a single WebP character', () => {
    const webp = Buffer.from(
      'UklGRkIAAABXRUJQVlA4TDYAAAAvF8AHEBcgEEhxJJMsFkwGmP8VjEAgCWzYUec/4FuDoraNpCEZkgE65+4/ov8TEHmAXap/SgM=',
      'base64',
    );
    const result = cutSprites(webp);
    // Already transparent and one subject: kept as it is (as a PNG file).
    expect(result.kind).toBe('single');
    expect(result).toMatchObject({ width: 24, height: 32 });
    expect(PNG.sync.read(result.frames[0]!)).toMatchObject({ width: 24, height: 32 });
  });

  it('uses the frames of an animated GIF, on one canvas, with the background removed', () => {
    const out = Buffer.alloc(8192);
    // 0 = background colour (opaque pink), 1 = body, 2 = dark.
    const palette = [0xff78c8, 0x285adc, 0x14141e, 0x000000];
    const w = new GifWriter(out, 24, 24, { palette });
    for (const step of [0, 2, 4]) {
      const px: number[] = [];
      for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
          const c = body(x - 4 - step / 2, y - 4, BLUE);
          px.push(c === null ? 0 : c === BLUE ? 1 : 2);
        }
      }
      w.addFrame(0, 0, 24, 24, px, { delay: 8 });
    }
    const result = cutSprites(out.subarray(0, w.end()));
    expect(result.kind).toBe('sheet');
    expect(result.frames).toHaveLength(3);
    // The three frames share one canvas (the union of the poses) and a transparent background.
    const sizes = result.frames.map((f) => `${PNG.sync.read(f).width}x${PNG.sync.read(f).height}`);
    expect(new Set(sizes).size).toBe(1);
    expect(PNG.sync.read(result.frames[0]!).data[3]).toBe(0);
  });

  describe('cutFrameImages', () => {
    const img = (w: number, h: number, paint: (x: number, y: number) => Rgba) => {
      const png = PNG.sync.read(makePng(w, h, paint));
      return { width: w, height: h, data: png.data as unknown as Uint8Array };
    };

    it('keeps the place of the character when every picture has the same size', () => {
      // A 4 x 4 square at x = 2 then at x = 10: a shared crop box spans both.
      const frames = [2, 10].map((x0) =>
        img(20, 20, (x, y) =>
          x >= x0 && x < x0 + 4 && y >= 6 && y < 10 ? [200, 0, 0, 255] : [0, 0, 0, 0],
        ),
      );
      const result = cutFrameImages(frames);
      expect(result.kind).toBe('sheet');
      expect(result).toMatchObject({ width: 12, height: 4 });
      const second = PNG.sync.read(result.frames[1]!);
      expect(second.data[3]).toBe(0);
      expect(second.data[(0 * 12 + 9) * 4 + 3]).toBe(255);
    });

    it('crops pictures of different sizes on their own, bottom-centred', () => {
      const small = img(10, 10, (x, y) => (x < 4 && y < 4 ? [0, 200, 0, 255] : [0, 0, 0, 0]));
      const big = img(30, 30, (x, y) => (x < 8 && y < 10 ? [0, 200, 0, 255] : [0, 0, 0, 0]));
      const result = cutFrameImages([small, big]);
      expect(result).toMatchObject({ width: 8, height: 10 });
      const first = PNG.sync.read(result.frames[0]!);
      // 4 x 4 square sits at the bottom, centred.
      expect(first.data[(9 * 8 + 3) * 4 + 3]).toBe(255);
      expect(first.data[3]).toBe(0);
    });

    it('drops empty pictures and fits big ones in 128 px (GB-079)', () => {
      const empty = img(10, 10, () => [0, 0, 0, 0]);
      const huge = img(600, 400, (x, y) =>
        x >= 100 && x < 500 && y >= 0 && y < 400 ? [0, 0, 200, 255] : [0, 0, 0, 0],
      );
      const result = cutFrameImages([empty, huge, huge]);
      expect(result.frames).toHaveLength(2);
      expect(Math.max(result.width, result.height)).toBe(128);
    });

    it('refuses pictures with neither transparency nor a plain background', () => {
      const photo = img(32, 32, (x, y) => [(x * 8) % 256, (y * 8) % 256, (x * y) % 256, 255]);
      expect(() => cutFrameImages([photo, photo])).toThrow(SpriteUnsupportedError);
    });
  });

  describe('cutHeroPictures', () => {
    const picture = (c: Rgba, h = 20) => {
      const png = PNG.sync.read(
        makePng(24, 24, (x, y) =>
          x >= 6 && x < 18 && y >= 24 - h ? (y < 24 - h + 4 ? DARK : c) : CLEAR,
        ),
      );
      return { width: 24, height: 24, data: png.data as unknown as Uint8Array };
    };

    it('builds a hero from separate animations on one canvas', () => {
      const walk = [picture(BLUE), picture(BLUE, 18), picture(BLUE, 19)];
      const idle = [picture(BLUE, 20), picture(BLUE, 19)];
      const jump = [picture(BLUE, 12), picture(BLUE, 22), picture(BLUE, 14)];
      const hurt = [picture(BLUE, 10), picture(BLUE, 16)];
      const hero = cutHeroPictures({ walk, idle, jump, hurt });
      expect(hero.frames).toHaveLength(3);
      expect(hero.idle).toHaveLength(2);
      // The whole jump and hurt animations are kept.
      expect(hero.jump).toHaveLength(3);
      expect(hero.hurt).toHaveLength(2);
      const heightOf = (f: Buffer) => {
        const png = PNG.sync.read(f);
        let top = png.height;
        for (let y = 0; y < png.height; y++) {
          for (let x = 0; x < png.width; x++)
            if (png.data[(y * png.width + x) * 4 + 3]) top = Math.min(top, y);
        }
        return png.height - top;
      };
      expect(hero.jump!.map(heightOf)).toEqual([12, 22, 14]);
      expect(hero.hurt!.map(heightOf)).toEqual([10, 16]);
      for (const f of [...hero.frames, ...hero.idle!, ...hero.jump!, ...hero.hurt!]) {
        expect(PNG.sync.read(f)).toMatchObject({ width: hero.width, height: hero.height });
      }
    });

    it('needs a walk of two frames', () => {
      expect(() => cutHeroPictures({ walk: [picture(BLUE)] })).toThrow(SpriteUnsupportedError);
    });
  });

  describe('other rows of a sheet (jump and hurt candidates)', () => {
    const RED: Rgba = [220, 40, 40, 255];
    /** A pose of a 16 x 20 character; `variant` moves the feet. `tall` stretches the body. */
    const pose = (lx: number, ly: number, variant: number, body: Rgba, tall = 0): Rgba | null => {
      if (ly >= 2 && ly < 14 + tall && lx >= 2 && lx < 14) return body;
      if (ly >= 0 && ly < 2 && lx >= 5 && lx < 11) return DARK;
      const stride = variant % 2 === 0 ? 0 : 1;
      const feet = 14 + tall;
      if (
        ly >= feet &&
        ly < feet + 6 &&
        (lx === 4 + stride || lx === 5 + stride || lx === 10 - stride || lx === 11 - stride)
      ) {
        return DARK;
      }
      return null;
    };
    /** Row 1: the walk (4 poses); row 2: three taller poses of the same colours; row 3: red enemies. */
    const heroSheet = () =>
      makePng(4 * 30, 3 * 40, (x, y) => {
        const row = Math.floor(y / 40);
        const col = Math.floor(x / 30);
        const lx = (x % 30) - 6;
        const ly = (y % 40) - 6;
        if (row === 0) return pose(lx, ly, col, BLUE) ?? CLEAR;
        if (row === 1) return col < 3 ? (pose(lx, ly, col, BLUE, 6 + 2 * col) ?? CLEAR) : CLEAR;
        return col < 2 ? (pose(lx, ly, col, RED) ?? CLEAR) : CLEAR;
      });

    it('keeps the poses that look like the walk character and leaves the others out', () => {
      const result = cutSprites(heroSheet());
      expect(result.kind).toBe('sheet');
      expect(result.frames).toHaveLength(4);
      const extra = result.extraRuns!;
      expect(extra.walk).toHaveLength(4);
      // The taller poses of the same colours are candidates; the red enemies are not.
      expect(extra.runs.length).toBeGreaterThanOrEqual(1);
      expect(extra.runs[0]).toHaveLength(3);
      const reds = extra.runs.flat().filter((c) => {
        for (let i = 0; i < c.w * c.h; i++)
          if (c.data[i * 4 + 3] && (c.data[i * 4] ?? 0) > 150) return true;
        return false;
      });
      expect(reds).toHaveLength(0);
      expect(extra.sheet).toBeInstanceOf(Buffer);
    });

    it('keeps the original sheet for the AI beyond 1024 px, up to the decoded maximum (GB-109)', () => {
      // The same poses on a canvas 1200 px wide.
      const wide = makePng(1200, 3 * 40, (x, y) => {
        const row = Math.floor(y / 40);
        const col = Math.floor(x / 30);
        if (col > 3) return CLEAR;
        const lx = (x % 30) - 6;
        const ly = (y % 40) - 6;
        if (row === 0) return pose(lx, ly, col, BLUE) ?? CLEAR;
        if (row === 1) return col < 3 ? (pose(lx, ly, col, BLUE, 6 + 2 * col) ?? CLEAR) : CLEAR;
        return CLEAR;
      });
      const extra = cutSprites(wide).extraRuns!;
      expect(extra.sheet).toBeInstanceOf(Buffer);
    });

    it('offers rows of other colours when nothing shares the walk colours (GB-078)', () => {
      const GREEN: Rgba = [30, 200, 60, 255];
      // Row 0: a blue walk (4 poses); row 1: 3 taller poses of the same shapes, but green.
      const data = makePng(4 * 30, 2 * 40, (x, y) => {
        const row = Math.floor(y / 40);
        const col = Math.floor(x / 30);
        const lx = (x % 30) - 6;
        const ly = (y % 40) - 6;
        if (row === 0) return pose(lx, ly, col, BLUE) ?? CLEAR;
        return col < 3 ? (pose(lx, ly, col, GREEN, 6 + 2 * col) ?? CLEAR) : CLEAR;
      });
      const extra = cutSprites(data).extraRuns!;
      expect(extra.walk).toHaveLength(4);
      expect(extra.runs).toHaveLength(1);
      expect(extra.runs[0]).toHaveLength(3);
    });

    it('shrinks a big non-pixel-art sheet and a big single picture to 128 px (GB-079)', () => {
      const body = (lx: number, ly: number, s: number, c: Rgba): Rgba | null =>
        lx >= 20 && lx < 20 + s && ly >= 10 && ly < 10 + s ? c : null;
      const single = makePng(400, 400, (x, y) => {
        const c: Rgba = [x % 50, 90 + (y % 60), 200 - (x % 70), 255];
        return body(x, y, 300, c) ?? CLEAR;
      });
      const one = cutSprites(single);
      expect(Math.max(one.width, one.height)).toBeLessThanOrEqual(128);
      expect(one.pixelArt).toBe(false);
      expect(PNG.sync.read(one.frames[0]!).width).toBe(one.width);
      const many = makePng(4 * 220, 220, (x, y) => {
        const col = Math.floor(x / 220);
        const s = 150 + col * 6;
        return body(x % 220, y, s, [40 + col * 5, 90, 220, 255]) ?? CLEAR;
      });
      const result = cutSprites(many);
      expect(result.kind).toBe('sheet');
      expect(Math.max(result.width, result.height)).toBeLessThanOrEqual(128);
      for (const f of result.frames) {
        expect(PNG.sync.read(f)).toMatchObject({ width: result.width, height: result.height });
      }
    });

    it('names the jump and the hurt poses, re-rendering the canvas when a pose is taller', () => {
      const result = cutSprites(heroSheet());
      const named = applyPoses(result, { jump: { run: 0 }, hurt: { run: 0, frame: 2 } });
      expect(named.extraRuns).toBeUndefined();
      expect(named.jump).toHaveLength(1);
      expect(named.hurt).toHaveLength(1);
      expect(named.height).toBeGreaterThanOrEqual(result.height);
      expect(named.width).toBeGreaterThanOrEqual(result.width);
      for (const f of [...named.frames, ...named.jump!, ...named.hurt!]) {
        expect(PNG.sync.read(f)).toMatchObject({ width: named.width, height: named.height });
      }
    });

    it('re-renders the walk on a bigger canvas when the chosen pose is bigger', () => {
      const crop = (w: number, h: number) => ({
        w,
        h,
        data: new Uint8Array(w * h * 4).fill(255),
      });
      const png = (w: number, h: number) => makePng(w, h, () => [255, 255, 255, 255]);
      const base = {
        kind: 'sheet' as const,
        frames: [png(4, 4), png(4, 4)],
        width: 4,
        height: 4,
        pixelArt: true,
        extraRuns: { walk: [crop(4, 4), crop(4, 4)], runs: [[crop(8, 10), crop(6, 6)]] },
      };
      const named = applyPoses(base, { jump: { run: 0, frame: 0 }, hurt: { run: 0, frame: 1 } });
      expect(named).toMatchObject({ width: 8, height: 10, pixelArt: true });
      for (const f of [...named.frames, ...named.jump!, ...named.hurt!]) {
        expect(PNG.sync.read(f)).toMatchObject({ width: 8, height: 10 });
      }
      // Without a frame the jump is the middle of its run (here the second pose, 6 x 6).
      const middle = applyPoses(base, { jump: { run: 0 } });
      expect(middle).toMatchObject({ width: 6, height: 6 });
    });

    it('replaces the walk by the run the AI names as the hero walk (GB-045)', () => {
      const crop = (w: number, h: number, shade: number) => ({
        w,
        h,
        data: new Uint8Array(w * h * 4).fill(shade),
      });
      const png = (w: number, h: number) => makePng(w, h, () => [255, 255, 255, 255]);
      const base = {
        kind: 'sheet' as const,
        frames: [png(4, 4), png(4, 4)],
        width: 4,
        height: 4,
        pixelArt: true,
        extraRuns: {
          walk: [crop(4, 4, 255), crop(4, 4, 255)],
          runs: [[crop(5, 6, 200), crop(5, 6, 200), crop(5, 6, 200)], [crop(3, 3, 100)]],
        },
      };
      const named = applyPoses(base, { walk: { run: 0 } });
      expect(named.frames).toHaveLength(3);
      expect(named).toMatchObject({ width: 5, height: 6 });
      expect(PNG.sync.read(named.frames[0]!).data[3]).toBe(200);
      // A single pose is not a walk, and a missing row changes nothing.
      expect(applyPoses(base, { walk: { run: 1 } }).frames).toHaveLength(2);
      expect(applyPoses(base, { walk: { run: 9 } }).frames).toHaveLength(2);
    });

    it('ignores references to rows that do not exist', () => {
      const result = cutSprites(heroSheet());
      const none = applyPoses(result, { jump: { run: 5 }, hurt: null });
      expect(none.jump).toBeUndefined();
      expect(none.hurt).toBeUndefined();
      expect(none.frames).toEqual(result.frames);
    });

    it('offers the sheet but no other row for a single row, whose walking part can be kept (GB-078)', () => {
      const result = cutSprites(sheet({ cols: 4, rows: 1, cell: 24, gap: 4, bg: PINK }));
      expect(result.extraRuns).toMatchObject({ runs: [] });
      expect(result.extraRuns!.sheet).toBeInstanceOf(Buffer);
      const all = applyPoses(result, {});
      expect(all.frames).toEqual(result.frames);
      const part = applyPoses(result, { walkRange: { from: 2, to: 3 } });
      expect(part.frames).toHaveLength(2);
      expect(part.extraRuns).toBeUndefined();
      // One pose is not a walk.
      expect(applyPoses(result, { walkRange: { from: 3, to: 3 } }).frames).toHaveLength(4);
      // Two poses: nothing to choose, nothing to ask.
      const two = cutSprites(sheet({ cols: 2, rows: 1, cell: 24, gap: 4, bg: PINK }));
      expect(two.extraRuns).toBeUndefined();
    });
  });
});

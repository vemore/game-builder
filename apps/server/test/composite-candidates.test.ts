import { describe, expect, it } from 'vitest';
import { findCandidates } from '../src/assets/compose-image';
import { GRID, colour, inRect, makeSheet } from './compose-helpers';

const tileOf = (x: number) => Math.floor(x / 16);

describe('findCandidates (GB-100)', () => {
  it('finds one object of 3 x 2 tiles across the margins, ignoring lone tiles and texture zones', () => {
    // Object at tiles (2,1)..(4,2); a lone dot at tile (0,0); a full texture block 3 x 2 at (5,2).
    const sheet = makeSheet(9, 5, (x, y) => {
      const ox = x - 2 * 16;
      const oy = y - 1 * 16;
      if (inRect(ox, oy)) return colour(ox, oy);
      if (tileOf(x) === 0 && tileOf(y) === 0 && x >= 5 && x <= 9 && y >= 5 && y <= 9) {
        return colour(x, y);
      }
      if (tileOf(x) >= 6 && tileOf(x) <= 8 && tileOf(y) >= 3 && tileOf(y) <= 4) return colour(x, y);
      return null;
    });
    const found = findCandidates(sheet, GRID);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ n: 1, box: { col: 2, row: 1, across: 3, down: 2 } });
    expect(found[0]!.cells.map(([c, r]) => `${c},${r}`).sort()).toEqual(
      ['2,1', '3,1', '4,1', '2,2', '3,2', '4,2'].sort(),
    );
  });

  it('links a pair of tiles stacked vertically, like a tall tree', () => {
    // A tree of 12 x 30 px: trunk and crown over two tiles.
    const sheet = makeSheet(4, 4, (x, y) => {
      const ox = x - 16;
      const oy = y - 16;
      return ox >= 2 && ox <= 13 && oy >= 1 && oy <= 30 ? colour(ox, oy) : null;
    });
    const found = findCandidates(sheet, GRID);
    expect(found).toHaveLength(1);
    expect(found[0]!.box).toEqual({ col: 1, row: 1, across: 1, down: 2 });
  });

  it('does not link tiles that only touch by a pixel or two', () => {
    const sheet = makeSheet(3, 1, (x, y) => {
      // Two small blobs, each in its own tile, 1 pixel high where they would meet.
      if (x <= 15 && y === 8 && x >= 10) return colour(x, y);
      if (x >= 16 && y === 8 && x <= 18) return colour(x, y);
      return null;
    });
    expect(findCandidates(sheet, GRID)).toHaveLength(0);
  });

  it('keeps no group wider or taller than 6 tiles', () => {
    // A long bar 8 tiles wide, and a blob 7 tiles square (an edge of drawn pixels all around).
    const sheet = makeSheet(8, 10, (x, y) => {
      if (y >= 4 && y <= 12 && tileOf(y) === 0) return colour(x, y);
      if (tileOf(y) >= 2 && tileOf(y) <= 8 && tileOf(x) <= 6) {
        return (x * 3 + y) % 5 === 0 ? null : colour(x, y);
      }
      return null;
    });
    expect(findCandidates(sheet, GRID)).toHaveLength(0);
  });

  it('numbers candidates row by row from their top-left tile, stably', () => {
    const sheet = makeSheet(8, 4, (x, y) => {
      const blob = (tx: number, ty: number) =>
        x >= tx * 16 + 2 && x < tx * 16 + 30 && y >= ty * 16 + 2 && y < ty * 16 + 14;
      if (blob(5, 0) || blob(1, 2)) return colour(x, y);
      return null;
    });
    const found = findCandidates(sheet, GRID);
    expect(found.map((c) => [c.n, c.box.col, c.box.row])).toEqual([
      [1, 5, 0],
      [2, 1, 2],
    ]);
    expect(findCandidates(sheet, GRID)).toEqual(found);
  });

  it('splits two objects that only touch by a thin contact (GB-141)', () => {
    // A: a 2 x 2 body with a wing on its top half; B: a 1 x 2 object against the wing. Each edge
    // pair passes the test of a link alone (the top one), but along the whole line the contact is
    // under half of what the edges carry.
    const paint = (x: number, y: number) => {
      const body = x >= 2 && x <= 22 && y >= 2 && y <= 29;
      const wing = x >= 23 && x <= 31 && y >= 2 && y <= 13;
      const other = x >= 32 && x <= 47 && y >= 2 && y <= 29;
      return body || wing || other ? colour(x, y) : null;
    };
    const found = findCandidates(makeSheet(4, 3, paint), GRID);
    expect(found.map((c) => [c.box.col, c.box.row, c.box.across, c.box.down])).toEqual([
      [0, 0, 2, 2],
      [2, 0, 1, 2],
    ]);
  });

  it('keeps one object whose parts are joined along most of the shared edge', () => {
    const sheet = makeSheet(4, 3, (x, y) =>
      x >= 2 && x <= 47 && y >= 2 && y <= 29 ? colour(x, y) : null,
    );
    const found = findCandidates(sheet, GRID);
    expect(found).toHaveLength(1);
    expect(found[0]!.cells).toHaveLength(6);
  });
});

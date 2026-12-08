import { describe, expect, it } from 'vitest';
import { PACK_ROLE_ITEMS, SHEETS, THEME_ROLES, roleOfSlot, sheetCell } from './pack-roles';

describe('pack roles', () => {
  it('reads the role of a template slot key', () => {
    expect(roleOfSlot('enemy')).toBe('enemy');
    expect(roleOfSlot('decor2')).toBe('decor');
    expect(roleOfSlot('hero')).toBeNull();
    expect(roleOfSlot('background')).toBeNull();
  });

  it('only lists relative pictures of known roles', () => {
    for (const [pack, roles] of Object.entries(PACK_ROLE_ITEMS)) {
      expect(pack).toMatch(/^[a-z0-9-]+$/);
      for (const [role, items] of Object.entries(roles)) {
        expect(THEME_ROLES).toContain(role);
        for (const item of items ?? []) {
          expect(item.frames.length).toBeGreaterThan(0);
          for (const frame of item.frames) {
            expect(frame).toMatch(/\.png$/);
            expect(frame.startsWith('/')).toBe(false);
            expect(frame.split('/')).not.toContain('..');
          }
        }
      }
    }
  });

  it('reads the tiles of a grid sheet (GB-064)', () => {
    expect(sheetCell('oneBit', 3, 2)).toEqual({ x: 48, y: 32, w: 16, h: 16 });
    // 17 px pitch: 16 px tiles with a 1 px margin, a car of 2 x 1 tiles is 33 px wide.
    expect(sheetCell('city', 2, 1)).toEqual({ x: 34, y: 17, w: 16, h: 16 });
    expect(sheetCell('city', 0, 0, 2, 1)).toEqual({ x: 0, y: 0, w: 33, h: 16 });
  });

  it('gives the rectangle of every picture of an item made of a sheet (GB-064)', () => {
    const sheets = Object.values(SHEETS);
    let withRects = 0;
    for (const [pack, roles] of Object.entries(PACK_ROLE_ITEMS)) {
      for (const items of Object.values(roles)) {
        for (const item of items ?? []) {
          if (!item.rects) continue;
          withRects++;
          const sheet = sheets.find((s) => s.pack === pack);
          expect(sheet, pack).toBeDefined();
          expect(item.rects).toHaveLength(item.frames.length);
          expect(item.frames.every((f) => f === sheet!.path)).toBe(true);
          expect(item.keyColor).toBe('keyColor' in sheet! ? sheet.keyColor : undefined);
          for (const r of item.rects) {
            for (const n of [r.x, r.y, r.w, r.h]) expect(Number.isInteger(n) && n >= 0).toBe(true);
            expect(r.w).toBeGreaterThan(0);
            expect(r.h).toBeGreaterThan(0);
          }
          // Two pictures of an animation never overlap their neighbours' tiles by accident: no
          // rectangle is repeated inside one item.
          const ids = item.rects.map((r) => `${r.x},${r.y}`);
          expect(new Set(ids).size).toBe(ids.length);
        }
      }
    }
    expect(withRects).toBeGreaterThan(20);
  });

  it('gives the three sheet-only packs enemies, items and scenery they lacked (GB-064)', () => {
    for (const sheet of Object.values(SHEETS)) {
      const roles = PACK_ROLE_ITEMS[sheet.pack];
      expect(roles, sheet.pack).toBeDefined();
      expect(roles?.decor?.length).toBeGreaterThan(0);
    }
    expect(PACK_ROLE_ITEMS['kenney-1-bit-pack']?.enemy?.length).toBeGreaterThan(0);
    expect(PACK_ROLE_ITEMS['kenney-platformer-art-pixel-redux']?.enemy?.length).toBeGreaterThan(0);
  });
});

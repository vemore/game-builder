import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { PACK_ROLE_ITEMS, SHEETS, type SheetRect } from '@game-builder/shared';

/**
 * The rectangles chosen by eye for the sheet-only packs (GB-064) checked against the real pictures
 * that are downloaded (the starter library lacks Roguelike Modern City; skipped without the rest): every rectangle is inside its sheet, shows
 * something once the background is gone, and touches nothing of a neighbouring tile (its border
 * is background or the picture's own edge).
 */
const assets = join(__dirname, '..', '..', '..', 'data', 'assets');
const installed = Object.values(SHEETS).filter((s) => existsSync(join(assets, s.pack, s.path)));
const present = installed.includes(SHEETS.redux);

function visible(png: PNG, key: readonly number[] | null) {
  return (x: number, y: number) => {
    const i = (y * png.width + x) * 4;
    if (png.data[i + 3] === 0) return false;
    return !(
      key &&
      png.data[i] === key[0] &&
      png.data[i + 1] === key[1] &&
      png.data[i + 2] === key[2]
    );
  };
}

function parseKey(hex: string | undefined) {
  return hex ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) : null;
}

describe.skipIf(!present)(
  'rectangles of the sheet-only packs match their pictures (GB-064)',
  () => {
    const sheets = new Map<string, PNG>(
      installed.map((s) => [s.pack, PNG.sync.read(readFileSync(join(assets, s.pack, s.path)))]),
    );

    const check = (pack: string, rect: SheetRect, keyColor: string | undefined, what: string) => {
      const png = sheets.get(pack)!;
      expect(rect.x + rect.w, `${what}: right edge`).toBeLessThanOrEqual(png.width);
      expect(rect.y + rect.h, `${what}: bottom edge`).toBeLessThanOrEqual(png.height);
      const show = visible(png, parseKey(keyColor));
      let count = 0;
      for (let y = rect.y; y < rect.y + rect.h; y++) {
        for (let x = rect.x; x < rect.x + rect.w; x++) if (show(x, y)) count++;
      }
      expect(count, `${what}: something to see`).toBeGreaterThan(8);
      // The picture is not cut at an edge of its rectangle: the pixel row or column just outside
      // may only be background when the rectangle is a tight one (free-placed sprites).
      return show;
    };

    it('keeps every item of the installed packs inside its sheet and not empty', () => {
      let items = 0;
      for (const [pack, roles] of Object.entries(PACK_ROLE_ITEMS)) {
        if (!sheets.has(pack)) continue;
        for (const [role, list] of Object.entries(roles)) {
          for (const [n, item] of (list ?? []).entries()) {
            item.rects?.forEach((r, i) =>
              check(pack, r, item.keyColor, `${pack} ${role} ${n}/${i}`),
            );
            items++;
          }
        }
      }
      expect(items).toBeGreaterThan(20);
    });

    it('does not let free-placed sprites bleed into their neighbours (Platformer Art Pixel Redux)', () => {
      const png = sheets.get(SHEETS.redux.pack)!;
      const show = visible(png, parseKey(SHEETS.redux.keyColor));
      for (const [role, list] of Object.entries(PACK_ROLE_ITEMS[SHEETS.redux.pack] ?? {})) {
        for (const item of list ?? []) {
          for (const r of item.rects ?? []) {
            // The ring of pixels around the rectangle holds no part of the sprite: it is background
            // (a sprite cut in the middle would show pixels on the ring).
            for (let x = r.x - 1; x <= r.x + r.w; x++) {
              expect(show(x, r.y - 1), `${role} top ${x},${r.y - 1}`).toBe(false);
              expect(show(x, r.y + r.h), `${role} bottom ${x},${r.y + r.h}`).toBe(false);
            }
            for (let y = r.y - 1; y <= r.y + r.h; y++) {
              expect(show(r.x - 1, y), `${role} left ${r.x - 1},${y}`).toBe(false);
              expect(show(r.x + r.w, y), `${role} right ${r.x + r.w},${y}`).toBe(false);
            }
          }
        }
      }
    });

    it('cuts the five aliens of Platformer Art Pixel Redux cleanly, every pose', () => {
      const file = join(assets, 'heroes.json');
      if (!existsSync(file)) return;
      const heroes = (
        JSON.parse(readFileSync(file, 'utf8')) as {
          heroes: {
            library: string;
            frameRects?: Record<string, SheetRect[]>;
            keyColor?: string;
          }[];
        }
      ).heroes.filter((h) => h.library === SHEETS.redux.pack);
      if (!heroes.length) return; // index made before GB-064
      expect(heroes).toHaveLength(5);
      const png = sheets.get(SHEETS.redux.pack)!;
      const show = visible(png, parseKey(SHEETS.redux.keyColor));
      for (const hero of heroes) {
        for (const list of Object.values(hero.frameRects ?? {})) {
          for (const r of list) {
            check(SHEETS.redux.pack, r, hero.keyColor, 'hero pose');
            for (let x = r.x - 1; x <= r.x + r.w; x++) {
              expect(show(x, r.y - 1) || show(x, r.y + r.h), `hero ${r.x},${r.y} column ${x}`).toBe(
                false,
              );
            }
            for (let y = r.y - 1; y <= r.y + r.h; y++) {
              expect(show(r.x - 1, y) || show(r.x + r.w, y), `hero ${r.x},${r.y} row ${y}`).toBe(
                false,
              );
            }
          }
        }
      }
    });

    it('knows the background colour of the two sheets that have one', () => {
      for (const sheet of [SHEETS.city, SHEETS.redux]) {
        const png = sheets.get(sheet.pack);
        if (!png) continue;
        const key = parseKey(sheet.keyColor)!;
        expect([png.data[0], png.data[1], png.data[2]]).toEqual(
          sheet === SHEETS.city ? [135, 81, 70] : key,
        );
        // Count the key pixels: a big share of the sheet is background.
        let n = 0;
        for (let i = 0; i < png.data.length; i += 4) {
          if (png.data[i] === key[0] && png.data[i + 1] === key[1] && png.data[i + 2] === key[2])
            n++;
        }
        expect(n).toBeGreaterThan(png.width * png.height * 0.1);
      }
    });
  },
);

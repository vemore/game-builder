import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { CompositeFileSchema, SHEETS } from '@game-builder/shared';
import { assembleComposite, findCandidates, readSheet } from '../src/assets/compose-image';

/**
 * The reviewed description of Roguelike Modern City against the real sheet (GB-100). The pack is
 * not committed (assets are downloaded): without it in the local library
 * (`data/assets`, or GB_ASSETS_DIR) the tests are skipped.
 */
const root = join(__dirname, '..', '..', '..');
const assetsDir = process.env.GB_ASSETS_DIR ?? join(root, 'data', 'assets');
const PACK = 'kenney-roguelike-modern-city-pack';
const sheetFile = join(assetsDir, PACK, SHEETS.city.path);
const present = existsSync(sheetFile);
const descriptionFile = join(root, 'assets-tools', 'composites', `${PACK}.json`);

describe.skipIf(!present)('Roguelike Modern City composed elements (real sheet)', () => {
  const buf = present ? readFileSync(sheetFile) : Buffer.alloc(0);
  const sheet = present ? readSheet(buf) : { width: 0, height: 0, data: new Uint8Array() };
  const description = CompositeFileSchema.parse(JSON.parse(readFileSync(descriptionFile, 'utf8')));
  const grid = { cell: 16, pitch: 17, keyColor: '#ff00ff' };

  it('describes the sheet that is installed', () => {
    expect(description.source).toBe('curated');
    expect(description.sheet.sha256).toBe(createHash('sha256').update(buf).digest('hex'));
    expect(description.sheet).toMatchObject({ path: SHEETS.city.path, cell: 16, pitch: 17 });
  });

  it('keeps every part inside the sheet and assembles visible pictures with no background', () => {
    for (const el of description.elements) {
      for (const p of el.parts) {
        expect(p.x + p.w, el.id).toBeLessThanOrEqual(sheet.width);
        expect(p.y + p.h, el.id).toBeLessThanOrEqual(sheet.height);
      }
      const art = assembleComposite(sheet, el.parts, { keyColor: grid.keyColor, flipX: el.flipX });
      const png = PNG.sync.read(art.png);
      let visible = 0;
      for (let i = 0; i < png.data.length; i += 4) {
        if (png.data[i + 3] === 0) continue;
        visible++;
        // No magenta background is left.
        expect(png.data[i] === 255 && png.data[i + 1] === 0 && png.data[i + 2] === 255).toBe(false);
      }
      expect(visible, el.id).toBeGreaterThan(20);
      // No margin line: an assembled picture never has a column of transparent pixels inside a
      // car (the drawing is joined across the 1 px margin of the sheet).
      if (el.id.startsWith('car-') && /-(left|right)$/.test(el.id)) {
        expect([art.width, art.height]).toEqual([36, 24]);
        for (let x = 0; x < art.width; x++) {
          let column = 0;
          for (let y = 0; y < art.height; y++)
            column += png.data[(y * art.width + x) * 4 + 3]! > 0 ? 1 : 0;
          expect(column, `${el.id} column ${x}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('has the 12 cars, 6 tall trees and the bench', () => {
    const ids = description.elements.map((e) => e.id);
    for (const color of ['green', 'grey', 'orange']) {
      for (const view of ['left', 'right', 'back', 'front'])
        expect(ids).toContain(`car-${color}-${view}`);
    }
    expect(ids.filter((id) => id.startsWith('tree-'))).toHaveLength(6);
    expect(ids).toContain('bench-wood');
    // The two statues are separate elements, described by hand (GB-155).
    expect(ids).toEqual(expect.arrayContaining(['statue-king', 'statue-gorilla']));
    // Nine planters, three tiles wide each, none of them grouped with the benches (GB-141).
    expect(ids.filter((id) => id.startsWith('planter-'))).toHaveLength(9);
    const heroes = description.elements.filter((e) => e.roles.includes('hero'));
    expect(heroes.map((e) => e.id).sort()).toEqual([
      'car-green-right',
      'car-grey-right',
      'car-orange-right',
    ]);
    for (const h of heroes) expect(h.direction).toBe('right');
  });

  it('is found by the detector: each element is a whole group of tiles, touching no other drawing', () => {
    const candidates = findCandidates(sheet, grid);
    for (const el of description.elements) {
      // Hand-split statues (GB-155): the detector merges them into one candidate.
      if (el.id.startsWith('statue-')) continue;
      const cells = new Set(
        el.parts.map((p) => `${Math.round(p.x / grid.pitch)},${Math.round(p.y / grid.pitch)}`),
      );
      const found = candidates.find(
        (c) =>
          c.cells.length === cells.size &&
          c.cells.every(([col, row]) => cells.has(`${col},${row}`)),
      );
      expect(found, el.id).toBeDefined();
    }
  });
});

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import {
  COMPOSITE_SHEETS,
  CompositeFileSchema,
  SHEETS,
  type SheetInfo,
} from '@game-builder/shared';
import { assembleComposite, findCandidates, readSheet } from '../src/assets/compose-image';

/**
 * Every reviewed description of `assets-tools/composites/` against the real sheet of its pack
 * (GB-135). Packs are downloaded, not committed: a pack missing from the local library
 * (`data/assets`, or GB_ASSETS_DIR) is skipped.
 */
const root = join(__dirname, '..', '..', '..');
const assetsDir = process.env.GB_ASSETS_DIR ?? join(root, 'data', 'assets');
const curatedDir = join(root, 'assets-tools', 'composites');

describe('reviewed composed elements', () => {
  it('lists a reviewed file for every pack of the census that has one, and no other', () => {
    const files = readdirSync(curatedDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
      .sort();
    expect(files).toEqual(Object.keys(COMPOSITE_SHEETS).sort());
  });

  for (const pack of Object.keys(COMPOSITE_SHEETS)) {
    const sheetInfo: SheetInfo = SHEETS[COMPOSITE_SHEETS[pack]![0]!];
    const sheetFile = join(assetsDir, pack, sheetInfo.path);
    describe.skipIf(!existsSync(sheetFile))(pack, () => {
      const buf = existsSync(sheetFile) ? readFileSync(sheetFile) : Buffer.alloc(0);
      const description = CompositeFileSchema.parse(
        JSON.parse(readFileSync(join(curatedDir, `${pack}.json`), 'utf8')),
      );
      const keyColor = sheetInfo.keyColor;

      it('describes the sheet that is installed, with the grid of the census', () => {
        expect(description.source).toBe('curated');
        expect(description.sheet.sha256).toBe(createHash('sha256').update(buf).digest('hex'));
        expect(description.sheet).toMatchObject({
          path: sheetInfo.path,
          cell: sheetInfo.cell,
          pitch: sheetInfo.pitch,
        });
      });

      it('assembles visible pictures from whole groups of tiles found by the detector', () => {
        const sheet = readSheet(buf);
        const candidates = findCandidates(sheet, {
          cell: sheetInfo.cell!,
          pitch: sheetInfo.pitch!,
          ...(keyColor ? { keyColor } : {}),
        });
        for (const el of description.elements) {
          const art = assembleComposite(sheet, el.parts, { keyColor, flipX: el.flipX });
          const png = PNG.sync.read(art.png);
          let visible = 0;
          for (let i = 3; i < png.data.length; i += 4) if (png.data[i]! > 0) visible++;
          expect(visible, el.id).toBeGreaterThan(8);
          const cells = new Set(
            el.parts.map(
              (p) => `${Math.round(p.x / sheetInfo.pitch!)},${Math.round(p.y / sheetInfo.pitch!)}`,
            ),
          );
          // The two statues touch along most of their edge: the detector sees one candidate, and
          // they are split by hand, so their tiles only have to lie inside a candidate (GB-155).
          const handSplit = el.id.startsWith('statue-');
          const found = candidates.find((c) =>
            handSplit
              ? [...cells].every((k) => c.cells.some(([col, row]) => `${col},${row}` === k))
              : c.cells.length === cells.size &&
                c.cells.every(([col, row]) => cells.has(`${col},${row}`)),
          );
          expect(found, el.id).toBeDefined();
        }
      });

      it('gives a hero only to pictures that can look the right way', () => {
        for (const el of description.elements.filter((e) => e.roles.includes('hero'))) {
          expect(['right', 'front', 'top', undefined], el.id).toContain(
            el.flipX && el.direction === 'left' ? 'right' : el.direction,
          );
        }
      });
    });
  }
});

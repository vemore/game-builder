import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { cutSprites } from '../src/assets/sprite-cut';
import { SpriteUnsupportedError } from '../src/assets/sprite-sheet';

/**
 * Real CC0 sheets from OpenGameArt (see fixtures/sheets/README.md): what the cutting has to make
 * of each one, so that a change of the similarity thresholds is checked against real art and not
 * only against drawings made for the tests (GB-013).
 */
const dir = join(__dirname, 'fixtures', 'sheets');
const load = (name: string) => readFileSync(join(dir, name));

const ACCEPTED: Record<string, { walk: number; size: [number, number] }> = {
  'old-hero.png': { walk: 6, size: [12, 15] },
  'player-sprite.png': { walk: 8, size: [15, 13] },
  'knight-guy.png': { walk: 5, size: [15, 21] },
  'girl-adventurer.png': { walk: 6, size: [13, 16] },
  'miss-princess.png': { walk: 2, size: [16, 16] },
  'cat-idle.png': { walk: 3, size: [14, 12] },
  'zombies-skeletons.png': { walk: 2, size: [16, 22] },
};

const REFUSED: Record<string, RegExp> = {
  'critters-8x8.png': /no transparency and no plain background/,
  'arcade-atlas.png': /separate shapes/,
  'egyptian-catalogue.png': /catalogue/,
};

describe('real sprite sheets', () => {
  it('lists every fixture in this test', () => {
    const files = readdirSync(dir).filter((f) => f.endsWith('.png'));
    expect(files.sort()).toEqual([...Object.keys(ACCEPTED), ...Object.keys(REFUSED)].sort());
  });

  for (const [name, expected] of Object.entries(ACCEPTED)) {
    it(`cuts ${name} into a walk of ${expected.walk} frames`, () => {
      const result = cutSprites(load(name));
      expect(result.kind).toBe('sheet');
      expect(result.frames).toHaveLength(expected.walk);
      expect([result.width, result.height]).toEqual(expected.size);
      expect(result.pixelArt).toBe(true);
      for (const frame of result.frames) {
        expect(PNG.sync.read(frame)).toMatchObject({ width: result.width, height: result.height });
      }
    });
  }

  for (const [name, reason] of Object.entries(REFUSED)) {
    it(`refuses ${name}`, () => {
      expect(() => cutSprites(load(name))).toThrow(SpriteUnsupportedError);
      expect(() => cutSprites(load(name))).toThrow(reason);
    });
  }

  it('cuts the same sheets saved as high quality JPEG (flat background, no alpha)', () => {
    for (const name of ['old-hero.png', 'player-sprite.png', 'girl-adventurer.png']) {
      const png = PNG.sync.read(load(name));
      const data = Buffer.from(png.data);
      // JPEG has no transparency: the transparent pixels become a flat colour.
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! < 16) data.set([255, 120, 200, 255], i);
        else data[i + 3] = 255;
      }
      const file = jpeg.encode({ data, width: png.width, height: png.height }, 95).data;
      const result = cutSprites(file);
      expect(result.frames, name).toHaveLength(ACCEPTED[name]!.walk);
    }
  });
});

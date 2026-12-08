import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { cutSprites } from '../src/assets/sprite-cut';
import { SpriteUnsupportedError, applyPoses } from '../src/assets/sprite-sheet';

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
  // The poses of one character touch the edge of their 32 x 32 cell (GB-043).
  'piglook-32x32.png': { walk: 3, size: [32, 22] },
  // The hero's walk, not the longer one of an enemy (GB-045): see the dedicated test below.
  'classic-hero-and-baddies.png': { walk: 4, size: [10, 14] },
  // A catalogue only by accident of the grid detection: one character seen from four sides.
  'egyptian-rpg.png': { walk: 4, size: [12, 22] },
};

const REFUSED: Record<string, RegExp> = {
  'critters-8x8.png': /no transparency and no plain background/,
  'arcade-atlas.png': /separate shapes/,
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

  it('takes the walk of the hero, not of an enemy, in a sheet of heroes and baddies (GB-045)', () => {
    const result = cutSprites(load('classic-hero-and-baddies.png'));
    expect(result.kind).toBe('sheet');
    expect([result.width, result.height]).toEqual([10, 14]);
    expect(result.frames.length).toBeGreaterThanOrEqual(3);
    // The hero wears a green shirt; the baddies are red and blue.
    const count = { green: 0, red: 0, blue: 0 };
    for (const frame of result.frames) {
      const { data } = PNG.sync.read(frame);
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
        if (data[i + 3]! < 16) continue;
        if (g > r + 30 && g > b + 30) count.green++;
        else if (r > 150 && g < 90 && b < 90) count.red++;
        else if (b > r + 40 && b > g) count.blue++;
      }
    }
    expect(count.green).toBeGreaterThan(10 * result.frames.length);
    expect(count.red + count.blue).toBe(0);
    // The poses of the other characters stay out of the extra poses of the hero.
    expect(result.extraRuns!.runs.length).toBeGreaterThan(3);
  });

  it('offers the labelled MOVEMENT row as a candidate walk, and the AI answer can pick it (GB-078)', () => {
    const result = cutSprites(load('classic-hero-and-baddies.png'));
    // Line 0 is the idle row (4 poses); line 7 of the contact sheet (run 6) is MOVEMENT (3 poses).
    expect(result.extraRuns!.walk).toHaveLength(4);
    expect(result.extraRuns!.runs[6]).toHaveLength(3);
    expect(result.extraRuns!.sheet).toBeDefined();
    const fixed = applyPoses(result, { walk: { run: 6 } });
    expect(fixed.frames).toHaveLength(3);
    expect(fixed.frames.length).toBeLessThan(result.frames.length);
  });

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

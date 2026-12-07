import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AssetManifestEntry } from '@game-builder/shared';
import {
  CELL,
  SHEET_HEIGHT,
  SHEET_WIDTH,
  buildPackSample,
  chooseEntries,
  findPreviewFiles,
  spreadOrder,
} from '../src/assets/pack-sample';
import { makePng, type Rgba } from './helpers';

const RED: Rgba = [255, 0, 0, 255];
const BLUE: Rgba = [0, 0, 255, 255];
const CLEAR: Rgba = [0, 0, 0, 0];

describe('pack sample sheet', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gb-sample-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function put(rel: string, png: Buffer): void {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), png);
  }

  function entry(
    path: string,
    width: number,
    height: number,
    kind: AssetManifestEntry['kind'] = 'sprite',
  ): AssetManifestEntry {
    return {
      id: path.replace(/\.png$/, ''),
      library: path.split('/')[0]!,
      path,
      kind,
      tags: [],
      license: 'CC0',
      source: 'https://example.org/',
      width,
      height,
    };
  }

  const pixel = (sheet: PNG, x: number, y: number): number[] => {
    const i = (y * sheet.width + x) * 4;
    return [...sheet.data.subarray(i, i + 4)];
  };

  it('spreadOrder covers the range with spread-out prefixes', () => {
    expect(spreadOrder(0)).toEqual([]);
    expect(spreadOrder(1)).toEqual([0]);
    const order = spreadOrder(8);
    expect([...order].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(order[0]).toBe(4);
  });

  it('chooses entries round robin over folders, core folders first, without double-size copies', () => {
    const entries = [
      entry('p/Items/a.png', 16, 16),
      entry('p/Items/b.png', 16, 16),
      entry('p/Characters/c.png', 16, 16),
      entry('p/Characters/d.png', 16, 16),
      entry('p/Characters/Double/e.png', 32, 32),
      entry('p/Sounds/x.wav', 0, 0, 'sound'),
      entry('p/Tiny/f.png', 4, 4),
    ];
    const picked = chooseEntries({}, entries, 3).map((e) => e.path);
    expect(picked).toHaveLength(3);
    expect(picked[0]).toMatch(/Characters/);
    expect(picked[1]).toMatch(/Items/);
    expect(picked).not.toContain('p/Characters/Double/e.png');
    expect(picked.join()).not.toMatch(/x\.wav|Tiny/);
    const all = chooseEntries({}, entries, 10).map((e) => e.path);
    expect(all).toHaveLength(4);
  });

  it('prefers the preferredPrefix folder', () => {
    const entries = [
      entry('p/PNG/Default/a.png', 16, 16),
      entry('p/PNG/Retina/b.png', 32, 32),
      entry('p/Other/c.png', 16, 16),
    ];
    const picked = chooseEntries({ preferredPrefix: 'PNG/Default' }, entries, 5);
    expect(picked.map((e) => e.path)).toEqual(['p/PNG/Default/a.png']);
  });

  it('builds a 6x4 sheet, scales small pictures with nearest neighbour over a checkerboard', () => {
    // An 8x8 picture: red / blue halves, scaled by a whole factor, edges stay crisp.
    put(
      'p/a.png',
      makePng(8, 8, (x) => (x < 4 ? RED : BLUE)),
    );
    const sample = buildPackSample(dir, { id: 'p', dimension: '2d' }, [entry('p/a.png', 8, 8)]);
    expect(sample).not.toBeNull();
    expect(sample!.count).toBe(1);
    const sheet = PNG.sync.read(sample!.png);
    expect([sheet.width, sheet.height]).toEqual([SHEET_WIDTH, SHEET_HEIGHT]);
    // Centre of the first cell: left half red, right half blue (no blending).
    const mid = CELL / 2;
    expect(pixel(sheet, mid - 10, mid)).toEqual([255, 0, 0, 255]);
    expect(pixel(sheet, mid + 10, mid)).toEqual([0, 0, 255, 255]);
    // An untouched cell is the neutral checkerboard (grey, opaque).
    const empty = pixel(sheet, CELL * 3 + 1, CELL * 3 + 1);
    expect(empty[0]).toBe(empty[1]);
    expect(empty[3]).toBe(255);
  });

  it('composites transparent pixels over the checkerboard', () => {
    put(
      'p/a.png',
      makePng(8, 8, (x) => (x < 4 ? CLEAR : RED)),
    );
    const sample = buildPackSample(dir, { id: 'p', dimension: '2d' }, [entry('p/a.png', 8, 8)]);
    const sheet = PNG.sync.read(sample!.png);
    const left = pixel(sheet, CELL / 2 - 12, CELL / 2);
    expect(left[0]).toBe(left[1]); // grey
    expect(pixel(sheet, CELL / 2 + 12, CELL / 2)).toEqual([255, 0, 0, 255]);
  });

  it('uses the thumbnail when there is one and skips big originals without thumbnail', () => {
    put(
      'p/big.png',
      makePng(256, 256, () => RED),
    );
    put(
      '_thumbs/p/big.png.png',
      makePng(64, 64, () => BLUE),
    );
    put(
      'p/huge.png',
      makePng(300, 300, () => RED),
    );
    const entries = [entry('p/big.png', 256, 256), entry('p/huge.png', 300, 300)];
    const sample = buildPackSample(dir, { id: 'p', dimension: '2d' }, entries);
    expect(sample!.sources).toEqual(['p/big.png']);
    const sheet = PNG.sync.read(sample!.png);
    expect(pixel(sheet, CELL / 2, CELL / 2)).toEqual([0, 0, 255, 255]);
  });

  it('averages big pictures instead of dropping pixels', () => {
    // 1-pixel checker (red / blue) shrunk 4x gives a purple blend, never pure red or blue.
    put(
      'p/a.png',
      makePng(128, 128, (x, y) => ((x + y) % 2 ? RED : BLUE)),
    );
    const sample = buildPackSample(dir, { id: 'p', dimension: '2d' }, [entry('p/a.png', 128, 128)]);
    const sheet = PNG.sync.read(sample!.png);
    const p = pixel(sheet, CELL / 2, CELL / 2);
    expect(p[0]).toBeGreaterThan(80);
    expect(p[2]).toBeGreaterThan(80);
  });

  it('returns null when the pack has nothing to show', () => {
    expect(buildPackSample(dir, { id: 'p', dimension: '2d' }, [])).toBeNull();
    expect(
      buildPackSample(dir, { id: 'p', dimension: '2d' }, [entry('p/missing.png', 16, 16)]),
    ).toBeNull();
  });

  it('shows the preview pictures of a 3D pack, and nothing without them', () => {
    expect(buildPackSample(dir, { id: 'k', dimension: '3d' }, [])).toBeNull();
    put(
      'k/Previews/one.png',
      makePng(400, 300, () => RED),
    );
    put(
      'k/Previews/two.png',
      makePng(400, 300, () => BLUE),
    );
    put(
      'k/Models/glb/model.png',
      makePng(64, 64, () => RED),
    );
    put(
      'k/preview.png',
      makePng(400, 300, () => RED),
    );
    expect(
      findPreviewFiles(join(dir, 'k'), 6)
        .map((f) => f.slice(dir.length + 1))
        .sort(),
    ).toEqual(['k/Previews/one.png', 'k/Previews/two.png', 'k/preview.png']);
    const sample = buildPackSample(dir, { id: 'k', dimension: '3d' }, []);
    expect(sample!.count).toBe(3);
    const sheet = PNG.sync.read(sample!.png);
    expect(sheet.width).toBe(576);
    expect(sheet.height).toBe(384);
  });
});

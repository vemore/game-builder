import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { ComposeError, assembleLayerFrames, assembleLayers } from '../src/assets/compose-image';
import type { RgbaImage } from '../src/assets/image-decode';

/** A picture of `w` x `h` pixels; `paint(x, y)` gives [r, g, b, a]. */
function image(w: number, h: number, paint: (x: number, y: number) => number[]): RgbaImage {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) data.set(paint(x, y), (y * w + x) * 4);
  }
  return { width: w, height: h, data };
}
const solid = (w: number, h: number, rgba: number[]) => image(w, h, () => rgba);
const pixel = (png: Buffer, x: number, y: number) => {
  const p = PNG.sync.read(png);
  return Array.from(p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4));
};

describe('assembleLayers (GB-136)', () => {
  it('paints the pieces in order, the last one on top, and trims to the drawing', () => {
    const { png, width, height } = assembleLayers([
      { image: solid(10, 10, [255, 0, 0, 255]), x: 0, y: 0 },
      { image: solid(4, 4, [0, 0, 255, 255]), x: 3, y: 3 },
    ]);
    expect([width, height]).toEqual([10, 10]);
    expect(pixel(png, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(pixel(png, 4, 4)).toEqual([0, 0, 255, 255]);
  });

  it('takes negative positions: a piece left of the origin grows the picture to the left', () => {
    const { png, width, height } = assembleLayers([
      { image: solid(4, 6, [0, 255, 0, 255]), x: -4, y: 2 },
      { image: solid(10, 10, [255, 0, 0, 255]), x: 0, y: 0 },
    ]);
    expect([width, height]).toEqual([14, 10]);
    expect(pixel(png, 0, 2)).toEqual([0, 255, 0, 255]);
    expect(pixel(png, 0, 0)[3]).toBe(0);
    expect(pixel(png, 4, 0)).toEqual([255, 0, 0, 255]);
  });

  it('mirrors a piece with flipX before painting it', () => {
    const left = image(2, 1, (x) => (x === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    const { png } = assembleLayers([{ image: left, x: 0, y: 0, flipX: true }]);
    expect(pixel(png, 0, 0)).toEqual([0, 0, 255, 255]);
    expect(pixel(png, 1, 0)).toEqual([255, 0, 0, 255]);
  });

  it('blends half transparent edges over what is below, and keeps a lone edge as it is', () => {
    const { png } = assembleLayers([
      { image: solid(2, 1, [255, 0, 0, 255]), x: 0, y: 0 },
      { image: solid(1, 1, [0, 0, 255, 128]), x: 0, y: 0 },
      { image: solid(1, 1, [0, 0, 255, 128]), x: 3, y: 0 },
    ]);
    const mixed = pixel(png, 0, 0);
    expect(mixed[3]).toBe(255);
    expect(mixed[0]).toBeGreaterThan(100);
    expect(mixed[0]).toBeLessThan(150);
    expect(mixed[2]).toBeGreaterThan(100);
    expect(pixel(png, 3, 0)).toEqual([0, 0, 255, 128]);
  });

  it('is deterministic and refuses nothing visible, no piece, or a picture over 1024 px', () => {
    const layers = [{ image: solid(3, 3, [1, 2, 3, 255]), x: 5, y: 5 }];
    expect(assembleLayers(layers).png.equals(assembleLayers(layers).png)).toBe(true);
    expect(() => assembleLayers([])).toThrow(ComposeError);
    expect(() => assembleLayers([{ image: solid(3, 3, [0, 0, 0, 0]), x: 0, y: 0 }])).toThrow(
      /nothing visible/,
    );
    expect(() =>
      assembleLayers([
        { image: solid(3, 3, [1, 1, 1, 255]), x: 0, y: 0 },
        { image: solid(3, 3, [1, 1, 1, 255]), x: 2000, y: 0 },
      ]),
    ).toThrow(/too large/);
  });
});

describe('assembleLayerFrames (GB-164)', () => {
  it('crops every pose to the same box, so the pictures keep their size and origin', () => {
    // A 10 x 10 body and a 2 x 4 leg: standing it is under the body, in the step it is raised.
    const body = { image: solid(10, 10, [255, 0, 0, 255]), x: 0, y: 0 };
    const leg = (y: number) => ({ image: solid(2, 4, [0, 0, 255, 255]), x: 4, y });
    const [standing, step] = assembleLayerFrames([
      [body, leg(10)],
      [body, leg(6)],
    ]);
    expect([standing!.width, standing!.height]).toEqual([10, 14]);
    expect([step!.width, step!.height]).toEqual([10, 14]);
    // Same origin: the leg is at row 10 standing, hidden at row 6 in the step (under the body),
    // and the rows under the body are empty in the step.
    expect(pixel(standing!.png, 4, 12)).toEqual([0, 0, 255, 255]);
    expect(pixel(step!.png, 4, 12)[3]).toBe(0);
    expect(pixel(step!.png, 0, 0)).toEqual([255, 0, 0, 255]);
  });

  it('gives the same bytes as assembleLayers for one pose, and refuses an empty pose list', () => {
    const layers = [{ image: solid(3, 3, [1, 2, 3, 255]), x: 5, y: 5 }];
    expect(assembleLayerFrames([layers])[0]!.png.equals(assembleLayers(layers).png)).toBe(true);
    expect(() => assembleLayerFrames([])).toThrow(ComposeError);
  });
});

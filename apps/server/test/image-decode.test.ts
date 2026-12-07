import { GifWriter } from 'omggif';
import jpeg from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import {
  decodeImage,
  encodePng,
  ImageDecodeError,
  MAX_DECODED_SIDE,
} from '../src/assets/image-decode';
import { makePng } from './helpers';

/** A 24 x 32 lossless WebP with alpha: a red head over a blue body on a transparent background. */
const WEBP_HERO = Buffer.from(
  'UklGRkIAAABXRUJQVlA4TDYAAAAvF8AHEBcgEEhxJJMsFkwGmP8VjEAgCWzYUec/4FuDoraNpCEZkgE65+4/ov8TEHmAXap/SgM=',
  'base64',
);

const pixel = (img: { width: number; data: Uint8Array }, x: number, y: number) =>
  Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

/** A GIF with the given frames: each is `[x, y, w, h, colour index, disposal]` on a 8 x 8 canvas. */
function gif(frames: [number, number, number, number, number, number][]): Buffer {
  const out = Buffer.alloc(4096);
  // Palette: 0 = transparent, 1 = red, 2 = blue, 3 = green.
  const writer = new GifWriter(out, 8, 8, { palette: [0x000000, 0xff0000, 0x0000ff, 0x00ff00] });
  for (const [x, y, w, h, colour, disposal] of frames) {
    writer.addFrame(x, y, w, h, new Array(w * h).fill(colour), {
      transparent: 0,
      disposal,
      delay: 5,
    });
  }
  return out.subarray(0, writer.end());
}

describe('decodeImage', () => {
  it('decodes a PNG', () => {
    const [img] = decodeImage(makePng(4, 3, (x) => (x === 1 ? [10, 20, 30, 255] : [0, 0, 0, 0])));
    expect(img).toMatchObject({ width: 4, height: 3 });
    expect(pixel(img!, 1, 2)).toEqual([10, 20, 30, 255]);
    expect(pixel(img!, 0, 0)[3]).toBe(0);
  });

  it('decodes a JPEG into opaque RGBA pixels', () => {
    const raw = Buffer.alloc(16 * 16 * 4, 255);
    for (let y = 4; y < 12; y++) {
      for (let x = 4; x < 12; x++) raw.set([200, 30, 30, 255], (y * 16 + x) * 4);
    }
    const file = jpeg.encode({ data: raw, width: 16, height: 16 }, 95).data;
    const images = decodeImage(file);
    expect(images).toHaveLength(1);
    const img = images[0]!;
    expect(img).toMatchObject({ width: 16, height: 16 });
    const [r, g, b, a] = pixel(img, 8, 8);
    expect(r!).toBeGreaterThan(170);
    expect(g!).toBeLessThan(70);
    expect(b!).toBeLessThan(70);
    expect(a).toBe(255);
    expect(pixel(img, 0, 0)[0]!).toBeGreaterThan(230);
  });

  it('decodes a WebP with transparency', () => {
    const [img] = decodeImage(WEBP_HERO);
    expect(img).toMatchObject({ width: 24, height: 32 });
    expect(pixel(img!, 0, 0)[3]).toBe(0);
    expect(pixel(img!, 10, 5)).toEqual([220, 60, 60, 255]);
    expect(pixel(img!, 10, 20)).toEqual([40, 90, 220, 255]);
  });

  it('refuses an animated WebP (only the still decoder exists)', () => {
    const animated = Buffer.from(WEBP_HERO);
    animated.write('VP8X', 12, 'ascii');
    animated[20] = 0x02;
    expect(() => decodeImage(animated)).toThrow(ImageDecodeError);
  });

  it('gives one picture for a GIF with one frame and one per frame for an animated GIF', () => {
    expect(decodeImage(gif([[0, 0, 8, 8, 1, 0]]))).toHaveLength(1);
    const frames = decodeImage(
      gif([
        [0, 0, 4, 4, 1, 0],
        [4, 4, 4, 4, 2, 0],
      ]),
    );
    expect(frames).toHaveLength(2);
    expect(frames[0]).toMatchObject({ width: 8, height: 8 });
    expect(pixel(frames[0]!, 1, 1)).toEqual([255, 0, 0, 255]);
    expect(pixel(frames[0]!, 6, 6)[3]).toBe(0);
    // Without disposal the first frame stays under the second one.
    expect(pixel(frames[1]!, 1, 1)).toEqual([255, 0, 0, 255]);
    expect(pixel(frames[1]!, 6, 6)).toEqual([0, 0, 255, 255]);
  });

  it('clears the previous frame when its disposal says "restore to background"', () => {
    const frames = decodeImage(
      gif([
        [0, 0, 4, 4, 1, 2],
        [4, 4, 4, 4, 2, 0],
      ]),
    );
    expect(pixel(frames[1]!, 1, 1)[3]).toBe(0);
    expect(pixel(frames[1]!, 6, 6)).toEqual([0, 0, 255, 255]);
  });

  it('refuses what is not a picture, a broken file and a picture that is too big', () => {
    expect(() => decodeImage(Buffer.from('not a picture at all'))).toThrow(ImageDecodeError);
    expect(() => decodeImage(Buffer.from('GIF89a......'))).toThrow(ImageDecodeError);
    expect(() => decodeImage(WEBP_HERO.subarray(0, 40))).toThrow(ImageDecodeError);
    const huge = Buffer.from(makePng(8, 8, () => [1, 2, 3, 255]));
    huge.writeUInt32BE(MAX_DECODED_SIDE + 1, 16);
    expect(() => decodeImage(huge)).toThrow(ImageDecodeError);
  });

  it('writes a PNG back', () => {
    const [img] = decodeImage(WEBP_HERO);
    const [again] = decodeImage(encodePng(img!));
    expect(Buffer.from(again!.data).equals(Buffer.from(img!.data))).toBe(true);
  });
});

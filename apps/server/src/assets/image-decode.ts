import { decode as decodeWebp } from '@cwasm/webp';
import { GifReader } from 'omggif';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { sniffImage } from '../util/image';

/**
 * Decoders for the pictures found online (GB-013). The studio only ever works on RGBA pixels:
 * PNG (pngjs), JPEG (jpeg-js), GIF (omggif, animated GIFs give one picture per frame) and WebP
 * (libwebp compiled to WebAssembly, still pictures only). Everything is pure JavaScript or
 * WebAssembly (no native module), so it runs the same in tests, in dev and in the container.
 *
 * Every decoder is bounded: the size announced in the header is checked before decoding, GIFs
 * keep at most `MAX_GIF_FRAMES` frames, and any decoding failure becomes `ImageDecodeError`.
 */

export class ImageDecodeError extends Error {}

/** A decoded picture: RGBA, 4 bytes per pixel, row after row. */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Pictures bigger than this on one side are refused (a sprite sheet is never bigger). */
export const MAX_DECODED_SIDE = 2048;
/** Frames kept from an animated GIF. */
export const MAX_GIF_FRAMES = 64;
/** Pictures with more pixels than this are refused before decoding (decompression bombs). */
const MAX_PIXELS = MAX_DECODED_SIDE * MAX_DECODED_SIDE;

function checkSize(width: number | undefined, height: number | undefined): void {
  if (!width || !height || width > MAX_DECODED_SIDE || height > MAX_DECODED_SIDE) {
    throw new ImageDecodeError('picture size unknown or too big');
  }
  if (width * height > MAX_PIXELS) throw new ImageDecodeError('picture too big');
}

function decodePng(data: Buffer): RgbaImage[] {
  const png = PNG.sync.read(data);
  return [{ width: png.width, height: png.height, data: png.data }];
}

function decodeJpeg(data: Buffer): RgbaImage[] {
  const img = jpeg.decode(data, {
    useTArray: true,
    formatAsRGBA: true,
    maxResolutionInMP: 8,
    maxMemoryUsageInMB: 256,
  });
  return [{ width: img.width, height: img.height, data: img.data }];
}

function decodeWebpImage(data: Buffer): RgbaImage[] {
  // Animated WebP files carry the ANIM flag in the VP8X chunk: only the still decoder exists.
  if (data.toString('ascii', 12, 16) === 'VP8X' && (data[20]! & 0x02) !== 0) {
    throw new ImageDecodeError('animated WebP is not supported');
  }
  const img = decodeWebp(data);
  return [
    {
      width: img.width,
      height: img.height,
      data: new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength),
    },
  ];
}

/**
 * GIF frames composited one after the other on the full canvas, honouring the "restore to
 * background" (2) and "restore to previous" (3) disposal methods. The transparent colour of the
 * file stays transparent.
 */
function decodeGif(data: Buffer): RgbaImage[] {
  const reader = new GifReader(data);
  const { width, height } = reader;
  checkSize(width, height);
  const count = Math.min(reader.numFrames(), MAX_GIF_FRAMES);
  const canvas = new Uint8Array(width * height * 4);
  const frames: RgbaImage[] = [];
  let pending: { disposal: number; x: number; y: number; w: number; h: number } | null = null;
  let before: Uint8Array | null = null;
  for (let i = 0; i < count; i++) {
    if (pending?.disposal === 2) {
      for (let y = pending.y; y < pending.y + pending.h; y++) {
        canvas.fill(0, (y * width + pending.x) * 4, (y * width + pending.x + pending.w) * 4);
      }
    } else if (pending?.disposal === 3 && before) {
      canvas.set(before);
    }
    const info = reader.frameInfo(i);
    before = info.disposal === 3 ? canvas.slice() : null;
    // omggif writes only the opaque pixels of the frame: transparent ones keep what is below.
    reader.decodeAndBlitFrameRGBA(i, canvas as unknown as Uint8ClampedArray);
    frames.push({ width, height, data: canvas.slice() });
    pending = { disposal: info.disposal, x: info.x, y: info.y, w: info.width, h: info.height };
  }
  return frames;
}

/**
 * Decodes a PNG, JPEG, GIF or WebP file (found by its bytes, never by its name) into RGBA
 * pictures: one, or one per frame for an animated GIF. Throws `ImageDecodeError`.
 */
export function decodeImage(data: Buffer): RgbaImage[] {
  const info = sniffImage(data);
  if (!info) throw new ImageDecodeError('not a PNG, JPEG, GIF or WebP picture');
  checkSize(info.width, info.height);
  try {
    let out: RgbaImage[];
    switch (info.ext) {
      case 'png':
        out = decodePng(data);
        break;
      case 'jpg':
        out = decodeJpeg(data);
        break;
      case 'gif':
        out = decodeGif(data);
        break;
      case 'webp':
        out = decodeWebpImage(data);
        break;
    }
    if (out.length === 0) throw new ImageDecodeError('no picture inside the file');
    return out;
  } catch (err) {
    if (err instanceof ImageDecodeError) throw err;
    throw new ImageDecodeError(err instanceof Error ? err.message : 'cannot decode the picture');
  }
}

/** PNG file of an RGBA picture. */
export function encodePng(image: RgbaImage): Buffer {
  const png = new PNG({ width: image.width, height: image.height });
  Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength).copy(png.data);
  return PNG.sync.write(png);
}

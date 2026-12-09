import type { RgbaImage } from '../src/assets/image-decode';

export const KEY = '#ff00ff';
export const GRID = { cell: 16, pitch: 17, keyColor: KEY };
export type Rgba = [number, number, number, number];

/**
 * A sheet of `cols` x `rows` tiles 17 px apart: `paint(x, y)` gives the picture in the coordinates
 * of the whole drawing laid out WITHOUT margins (16 px per tile), null = background. The margin
 * between tiles and the background are opaque magenta, like Roguelike Modern City.
 */
export function makeSheet(
  cols: number,
  rows: number,
  paint: (x: number, y: number) => Rgba | null,
): RgbaImage {
  const width = cols * 17 - 1;
  const height = rows * 17 - 1;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const col = Math.floor(x / 17);
      const row = Math.floor(y / 17);
      const lx = x % 17;
      const ly = y % 17;
      const px = lx < 16 && ly < 16 ? paint(col * 16 + lx, row * 16 + ly) : null;
      data.set(px ?? [255, 0, 255, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

/** A recognisable opaque colour for each pixel. */
export const colour = (x: number, y: number): Rgba => [
  (x * 7 + 30) % 220,
  (y * 13 + 40) % 220,
  (x * 3 + y * 5) % 200,
  255,
];

/** The drawing of a car-like object: a rectangle crossing the borders of a 3 x 2 block of tiles. */
export const inRect = (x: number, y: number) => x >= 4 && x <= 43 && y >= 6 && y <= 25;

/** A sheet of 8 x 4 tiles with the object at tiles (2, 1) to (4, 2). */
export function carSheet(): RgbaImage {
  return makeSheet(8, 4, (x, y) => {
    const ox = x - 2 * 16;
    const oy = y - 1 * 16;
    return inRect(ox, oy) ? colour(ox, oy) : null;
  });
}

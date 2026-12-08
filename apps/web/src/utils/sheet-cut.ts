/**
 * Cuts a rectangle out of a sheet (GB-064). Heroes and theme sprites of the packs that only ship
 * sheets (1-Bit Pack, Roguelike Modern City, Platformer Art Pixel Redux) are named by a sheet and a
 * rectangle; the studio draws the rectangle into a canvas of its own, so no pixel of a
 * neighbouring tile can show, and makes the opaque background colour of the sheet transparent.
 */

export interface SheetRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** `#rrggbb` as [r, g, b], or null when it is not a colour. */
export function parseKeyColor(hex: string | undefined): [number, number, number] | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? '');
  return m ? [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)] : null;
}

/** Makes every pixel of exactly the `key` colour transparent (RGBA data, in place). */
export function keyOutPixels(
  data: Uint8ClampedArray,
  key: readonly [number, number, number],
): void {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === key[0] && data[i + 1] === key[1] && data[i + 2] === key[2]) data[i + 3] = 0;
  }
}

const cuts = new WeakMap<object, Map<string, HTMLCanvasElement>>();

/**
 * The rectangle of the loaded `sheet` as a canvas of its own size (cached per sheet picture), or
 * null when the browser cannot give a 2D context.
 */
export function cutSheet(
  sheet: HTMLImageElement,
  rect: SheetRect,
  keyColor?: string,
): HTMLCanvasElement | null {
  let byKey = cuts.get(sheet);
  if (!byKey) cuts.set(sheet, (byKey = new Map()));
  const id = `${rect.x},${rect.y},${rect.w},${rect.h}|${keyColor ?? ''}`;
  const cached = byKey.get(id);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = rect.w;
  canvas.height = rect.h;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.imageSmoothingEnabled = false;
  g.drawImage(sheet, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  const key = parseKeyColor(keyColor);
  if (key) {
    const pixels = g.getImageData(0, 0, rect.w, rect.h);
    keyOutPixels(pixels.data, key);
    g.putImageData(pixels, 0, 0);
  }
  byKey.set(id, canvas);
  return canvas;
}

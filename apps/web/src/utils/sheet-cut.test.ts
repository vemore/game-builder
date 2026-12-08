import { describe, expect, it, vi } from 'vitest';
import { cutSheet, keyOutPixels, parseKeyColor } from './sheet-cut';

describe('rectangles of sheets (GB-064)', () => {
  it('reads a #rrggbb colour', () => {
    expect(parseKeyColor('#5e81a2')).toEqual([94, 129, 162]);
    expect(parseKeyColor('#FF00FF')).toEqual([255, 0, 255]);
    expect(parseKeyColor('5e81a2')).toBeNull();
    expect(parseKeyColor(undefined)).toBeNull();
  });

  it('makes only the exact key colour transparent', () => {
    const data = new Uint8ClampedArray([94, 129, 162, 255, 94, 129, 163, 255, 1, 2, 3, 0]);
    keyOutPixels(data, [94, 129, 162]);
    expect(Array.from(data)).toEqual([94, 129, 162, 0, 94, 129, 163, 255, 1, 2, 3, 0]);
  });

  it('draws just the rectangle into a canvas of its own, once per rectangle', () => {
    const drawImage = vi.fn();
    const pixels = { data: new Uint8ClampedArray([255, 0, 255, 255]) };
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
      getImageData: () => pixels,
      putImageData: vi.fn(),
      imageSmoothingEnabled: true,
    } as unknown as CanvasRenderingContext2D);
    const sheet = new Image();
    const rect = { x: 4, y: 8, w: 16, h: 16 };
    const cut = cutSheet(sheet, rect, '#ff00ff');
    expect(cut?.width).toBe(16);
    expect(cut?.height).toBe(16);
    expect(drawImage).toHaveBeenCalledWith(sheet, 4, 8, 16, 16, 0, 0, 16, 16);
    expect(pixels.data[3]).toBe(0); // the background colour is gone
    expect(cutSheet(sheet, rect, '#ff00ff')).toBe(cut); // cached
    expect(cutSheet(sheet, { ...rect, x: 5 }, '#ff00ff')).not.toBe(cut);
    expect(getContext).toHaveBeenCalledTimes(2);
    getContext.mockRestore();
  });
});

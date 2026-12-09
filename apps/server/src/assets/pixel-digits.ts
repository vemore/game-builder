/**
 * 3 x 5 pixel digits, drawn big on the numbered pictures shown to the model (the contact sheet of
 * poses, the grid and the candidates of the composed elements). Pure, no import.
 */

// 3 x 5 pixel digits, row after row.
export const DIGITS = [
  '111101101101111',
  '010110010010111',
  '111001111100111',
  '111001111001111',
  '101101111001001',
  '111100111001111',
  '111100111101111',
  '111001001001001',
  '111101111101111',
  '111101111001111',
];

/** Width of the digits of `n` once drawn at `scale`, glyphs 1 scaled pixel apart. */
export function numberWidth(n: number, scale: number): number {
  const count = String(Math.max(0, Math.trunc(n))).length;
  return count * 4 * scale - scale;
}

/** Height of a drawn number. */
export const numberHeight = (scale: number) => 5 * scale;

/**
 * Draws the number `n` with its top-left corner at (`x`, `y`), every pixel of a digit being a
 * `scale` x `scale` square handed to `put` (which clips).
 */
export function drawNumber(
  put: (x: number, y: number) => void,
  x: number,
  y: number,
  n: number,
  scale: number,
): void {
  String(Math.max(0, Math.trunc(n)))
    .split('')
    .forEach((ch, k) => {
      const glyph = DIGITS[Number(ch)]!;
      for (let gy = 0; gy < 5; gy++) {
        for (let gx = 0; gx < 3; gx++) {
          if (glyph[gy * 3 + gx] !== '1') continue;
          for (let dy = 0; dy < scale; dy++) {
            for (let dx = 0; dx < scale; dx++) {
              put(x + k * 4 * scale + gx * scale + dx, y + gy * scale + dy);
            }
          }
        }
      }
    });
}

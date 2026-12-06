// Brick wall: layout, hits and drawing data. Pure data + small helpers, no rendering here.
import { W, BRICK_TOP, BRICK_SIDE, BRICK_GAP, BRICK_HEIGHT } from './constants.js';

/**
 * Build the wall from the current config values.
 * The first `toughRows` rows (top of the wall) need two hits.
 */
export function buildBricks(values) {
  const { brickRows: rows, brickCols: cols, toughRows } = values;
  const width = (W - BRICK_SIDE * 2 - BRICK_GAP * (cols - 1)) / cols;
  const bricks = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const hp = row < toughRows ? 2 : 1;
      bricks.push({
        x: BRICK_SIDE + col * (width + BRICK_GAP),
        y: BRICK_TOP + row * (BRICK_HEIGHT + BRICK_GAP),
        w: width,
        h: BRICK_HEIGHT,
        row,
        col,
        hp,
        maxHp: hp,
        alive: true,
        // Small fixed jitter used by the hand-drawn theme so the wall looks drawn by hand.
        jitter: ((row * 7 + col * 13) % 5) - 2,
      });
    }
  }
  return bricks;
}

/** True when no brick is left. */
export const allCleared = (bricks) => bricks.every((b) => !b.alive);

/**
 * Collision between a circle and a brick.
 * @returns {{nx:number, ny:number, depth:number}|null} contact normal (pointing out of the brick)
 */
export function circleVsBrick(cx, cy, r, b) {
  const px = Math.max(b.x, Math.min(cx, b.x + b.w));
  const py = Math.max(b.y, Math.min(cy, b.y + b.h));
  const dx = cx - px;
  const dy = cy - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    return { nx: dx / d, ny: dy / d, depth: r - d };
  }
  // Circle centre inside the brick: push out along the shallowest side.
  const left = cx - b.x,
    right = b.x + b.w - cx,
    top = cy - b.y,
    bottom = b.y + b.h - cy;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { nx: -1, ny: 0, depth: m + r };
  if (m === right) return { nx: 1, ny: 0, depth: m + r };
  if (m === top) return { nx: 0, ny: -1, depth: m + r };
  return { nx: 0, ny: 1, depth: m + r };
}

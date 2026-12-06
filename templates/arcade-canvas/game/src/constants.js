// Fixed logical size of the playfield. The canvas is scaled to fit the iframe (see main.js),
// so all game code works in these 800 x 600 units whatever the screen size is.
export const W = 800;
export const H = 600;

export const PADDLE_Y = H - 40;
export const PADDLE_HEIGHT = 16;

export const BRICK_TOP = 70;
export const BRICK_SIDE = 40;
export const BRICK_GAP = 6;
export const BRICK_HEIGHT = 24;

export const POINTS_BRICK = 10;
export const POINTS_TOUGH_BRICK = 20;
export const POINTS_HAZARD = 15;
export const PENALTY_HAZARD = 20;
export const POWERUP_CHANCE = 0.15;
export const POWERUP_SECONDS = 8;

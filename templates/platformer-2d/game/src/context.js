// Shared mutable state, so scenes and main.js can talk without circular imports.
//   settings  flat { key: value } map of game.config.json values (kept up to date by config:update)
//   input     the merged keyboard + touch input (input.js)
//   artUrls   optional library art, slot key -> URL (assets.js)
//   artAnims  animations of art slots filled from a theme, slot key -> animation (assets.js)
//   artHurt   squashed picture of art slots (enemies), slot key -> URL (assets.js)
//   hero      the hero chosen by the child (gb-hero.js readHero), or null
//   scene     the running GameScene (set by the scene itself)
//   hud       the running HudScene (set by the scene itself)
export const ctx = {
  settings: {},
  input: null,
  artUrls: {},
  artAnims: {},
  artHurt: {},
  hero: null,
  scene: null,
  hud: null,
};

export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 560;
export const TILE = 40;

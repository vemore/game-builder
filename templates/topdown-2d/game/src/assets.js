// Optional library art (Kenney CC0 and others). The game always works without it: every graphic has
// a procedural fallback in textures.js. The art comes from game/assets.json only: the studio fills it
// when it generates the game (the picture the child chose, the slots of the theme, or, without
// theme, a sprite found by tags: GB-025). The game never downloads the shared asset manifest.
// Slots filled from a theme may carry an animation (frames played by /vendor/gb-anim.js).
// Anything that fails to load is silently ignored.

/**
 * Image URL of each art slot.
 * @param {string[]} slotKeys art slot keys of the game, e.g. ['enemy', 'coin']
 * @param {Record<string, {url: string}>} assetSlots content of assets.json (`slots`)
 * @returns {Record<string, string>} slot key -> URL (slots without art are absent)
 */
export function resolveArtUrls(slotKeys, assetSlots = {}) {
  const urls = {};
  for (const key of slotKeys) {
    const url = assetSlots?.[key]?.url;
    if (url && /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(url)) urls[key] = url;
  }
  return urls;
}

/**
 * Animations of the slots (assets.json `animation`), for /vendor/gb-anim.js: slot key -> animation.
 * Only real animations (two frames or more, pictures of their own) are returned.
 * @param {string[]} keys art slot keys of the game
 * @param {Record<string, {animation?: object}>} assetSlots content of assets.json (`slots`)
 */
export function readSlotAnimations(keys, assetSlots = {}) {
  const anims = {};
  for (const key of keys) {
    const anim = assetSlots?.[key]?.animation;
    if (anim && Array.isArray(anim.frames) && anim.frames.length >= 2) anims[key] = anim;
  }
  return anims;
}

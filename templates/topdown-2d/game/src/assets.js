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
 * Real animations (two frames or more) are returned, and also a still picture that is a rectangle
 * of a sheet (GB-064: one frame with x / y / w / h): gb-anim cuts it out as the slot picture.
 * @param {string[]} keys art slot keys of the game
 * @param {Record<string, {animation?: object}>} assetSlots content of assets.json (`slots`)
 */
export function readSlotAnimations(keys, assetSlots = {}) {
  const anims = {};
  for (const key of keys) {
    const anim = assetSlots?.[key]?.animation;
    if (!anim || !Array.isArray(anim.frames)) continue;
    if (anim.frames.length >= 2 || anim.frames[0]?.w) anims[key] = anim;
  }
  return anims;
}

/**
 * Squashed pictures of the slots (assets.json `hurtUrl`, GB-068): the pose an enemy shows when it
 * is stomped or hit, instead of only shrinking.
 * @param {string[]} keys art slot keys of the game
 * @param {Record<string, {hurtUrl?: string}>} assetSlots content of assets.json (`slots`)
 * @returns {Record<string, string>} slot key -> URL (slots without a squashed picture are absent)
 */
export function resolveHurtUrls(keys, assetSlots = {}) {
  const urls = {};
  for (const key of keys) {
    const url = assetSlots?.[key]?.hurtUrl;
    if (url && /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(url)) urls[key] = url;
  }
  return urls;
}

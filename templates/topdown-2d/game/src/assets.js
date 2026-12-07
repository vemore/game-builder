// Optional library art (Kenney CC0 and others). The game always works without it: every graphic has
// a procedural fallback in textures.js. Two sources are tried, in this order, for each art slot:
//   1. game/assets.json (filled by the studio: the child picked a hero / enemy / coin image),
//   2. the shared asset manifest (/assets/manifest.json), looking for a Kenney sprite with a matching tag.
//      A game with a theme (assets.json `theme`) skips this lookup: its slots are filled from the
//      packs of the theme, and a picture of another style must not slip in.
// Slots filled from a theme may carry an animation (frames played by /vendor/gb-anim.js).
// Anything that fails to load is silently ignored.

/** Art slots: key -> manifest tags that identify a suitable sprite. Edit per template in main.js. */
async function fetchManifestEntries() {
  try {
    const res = await fetch('/assets/manifest.json', { cache: 'no-cache' });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.entries) ? json.entries : [];
  } catch {
    return [];
  }
}

/**
 * Work out which image URL fills each art slot.
 * @param {Record<string, string[]>} slotTags e.g. { hero: ['player', 'hero'], coin: ['coin'] }
 * @param {Record<string, {url: string}>} assetSlots content of assets.json (`slots`)
 * @param {{ theme?: string | null }} [options] `theme` of assets.json: no global manifest lookup
 * @returns {Promise<Record<string, string>>} slot key -> URL (slots without art are absent)
 */
export async function resolveArtUrls(slotTags, assetSlots = {}, options = {}) {
  const urls = {};
  const missing = [];
  for (const key of Object.keys(slotTags)) {
    const url = assetSlots?.[key]?.url;
    if (url && /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(url)) urls[key] = url;
    else missing.push(key);
  }
  if (missing.length === 0 || options.theme) return urls;
  const entries = await fetchManifestEntries();
  for (const key of missing) {
    const tags = slotTags[key];
    const hit = entries.find(
      (e) =>
        e.kind === 'sprite' &&
        /kenney/i.test(e.library ?? '') &&
        /\.(png|webp)$/i.test(e.path ?? '') &&
        (e.width ?? 64) <= 256 &&
        (e.tags ?? []).some((t) => tags.includes(t)),
    );
    if (hit) urls[key] = `/assets/${hit.path}`;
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

import { assetUrl, type AssetManifestEntry, type AssetSlotsFile } from '@game-builder/shared';

/**
 * Art slots of the catalogue templates that a game without theme still fills with library art,
 * and the manifest tags that identify a suitable sprite (GB-025). It used to be done by each game
 * at load time from the whole manifest (7.5 MB); the server does it once, when it generates the
 * game, and writes the result in assets.json.
 */
export const TAG_SLOTS: Readonly<Record<string, readonly string[]>> = {
  enemy: ['enemy', 'slime'],
  coin: ['coin'],
  gem: ['gem', 'diamond', 'crystal'],
};

const MAX_SIDE = 256;

/**
 * First Kenney sprite of the manifest carrying one of the tags of each requested slot. Slots
 * without tags (hero, scenery, background...) are not filled. Pure: the caller loads the manifest.
 */
export function pickTagSlots(
  entries: readonly AssetManifestEntry[],
  slotKeys: readonly string[],
): AssetSlotsFile['slots'] {
  const slots: AssetSlotsFile['slots'] = {};
  for (const key of slotKeys) {
    const tags = TAG_SLOTS[key];
    if (!tags) continue;
    const hit = entries.find(
      (e) =>
        e.kind === 'sprite' &&
        /kenney/i.test(e.library) &&
        /\.(png|webp)$/i.test(e.path) &&
        (e.width ?? 64) <= MAX_SIDE &&
        e.tags.some((t) => tags.includes(t)),
    );
    if (hit) {
      slots[key] = {
        url: assetUrl(hit),
        assetId: hit.id,
        credit: { source: hit.source, ...(hit.author ? { author: hit.author } : {}) },
      };
    }
  }
  return slots;
}

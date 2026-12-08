import {
  assetUrl,
  type AssetManifestEntry,
  type AssetSlotsFile,
  type PackEntry,
} from '@game-builder/shared';
import { themePackOrder, type ThemeSlotSource } from './theme-slots';

/** Largest side of a ground tile (a big picture would be a scene, not a tile). */
const MAX_TILE_SIDE = 160;

/** Names of ground tiles first, decor and edges last. */
const GROUND_WORDS = /grass|dirt|ground|stone|floor|brick|sand|snow|ice|wall|path|road|water|lava/i;
const CENTER_WORDS = /mid|center|centre|fill|plain|0000|_a$/i;
const DECOR_WORDS =
  /cliff|slope|hill|corner|half|left|right|edge|ramp|spike|door|window|chest|sign|bridge|ladder|plant|tree|bush|rock|flower|fence|cloud|lock|key|switch|torch/i;
/** Ground that a character cannot simply walk on (the game draws water and walls itself). */
const NOT_WALKABLE = /water|lava|wall|brick|ice/i;
export const NOT_A_TILE = /tilemap|packed|preview|sample|sheet|changes|icon|button|panel|logo/i;

/** Tags of pictures that are not terrain, even when they sit in a folder called "Tiles". */
const NOT_TERRAIN_TAGS = new Set([
  'characters',
  'character',
  'players',
  'player',
  'hero',
  'enemies',
  'enemy',
  'items',
  'weapons',
  'interface',
  'ui',
]);

export const isImage = (e: AssetManifestEntry) => /\.(png|webp|gif)$/i.test(e.path);

export function sideOf(e: AssetManifestEntry): number {
  return Math.max(e.width ?? 0, e.height ?? 0);
}

function groundScore(e: AssetManifestEntry): number {
  let score = 0;
  if (GROUND_WORDS.test(e.path)) score += 3;
  if (CENTER_WORDS.test(e.path)) score += 2;
  if (DECOR_WORDS.test(e.path)) score -= 5;
  return score;
}

/**
 * Square ground tiles of the packs, as paths relative to the assets folder: the tiles picked by
 * eye in the first pack that lists some (sources.json `classify.groundTiles`; an empty list means
 * none), else the ground-like
 * names first, then by id (stable). `walkableOnly` drops water, lava, walls and ice, for a game
 * where the hero walks on the picture.
 */
export function pickGroundTiles(
  packIds: readonly string[],
  packs: ReadonlyMap<string, PackEntry>,
  entriesByLibrary: ReadonlyMap<string, readonly AssetManifestEntry[]>,
  walkableOnly = false,
): string[] {
  // Numbered tiles carry no hint: the first pack that has curated ground tiles wins.
  for (const id of packIds) {
    const curated = packs.get(id)?.groundTiles;
    // An empty curated list is a decision: the pack has no plain ground tile (its tiles carry
    // their own background), so the game draws the ground from the colour of the theme.
    if (curated) return [...curated];
  }
  const tiles: AssetManifestEntry[] = [];
  for (const id of packIds) {
    for (const e of entriesByLibrary.get(id) ?? []) {
      if (!isImage(e) || (e.kind !== 'tileset' && e.kind !== 'sprite')) continue;
      if (!e.tags.some((t) => t === 'tiles' || t === 'tile' || t === 'ground' || t === 'terrain')) {
        continue;
      }
      if (NOT_A_TILE.test(e.path) || e.tags.some((t) => NOT_TERRAIN_TAGS.has(t))) continue;
      if (walkableOnly && NOT_WALKABLE.test(e.path)) continue;
      const side = sideOf(e);
      if (side < 8 || side > MAX_TILE_SIDE || e.width !== e.height) continue;
      tiles.push(e);
    }
    // The main pack is enough when it has tiles: mixing packs would mix tile sizes.
    if (tiles.length >= 3) break;
  }
  return tiles
    .map((e) => ({ e, score: groundScore(e) }))
    .sort((a, b) => b.score - a.score || a.e.id.localeCompare(b.e.id))
    .slice(0, 3)
    .map((s) => s.e.path);
}

/**
 * The `ground` slot of a top-down game (GB-057): the plain ground tile of the theme packs that
 * show the game's view, so a desert game walks on sand. Undefined when the theme has no such
 * tile: the game then draws its own ground from the colour of the theme.
 */
export function pickGroundSlot(
  source: ThemeSlotSource,
): AssetSlotsFile['slots'][string] | undefined {
  const order = themePackOrder(source.theme, source.packs, source.views);
  const byLibrary = new Map<string, AssetManifestEntry[]>();
  for (const e of source.entries) {
    const list = byLibrary.get(e.library);
    if (list) list.push(e);
    else byLibrary.set(e.library, [e]);
  }
  const path = pickGroundTiles(order.theme, source.packs, byLibrary, true)[0];
  if (!path) return undefined;
  const entry = (byLibrary.get(path.split('/')[0] ?? '') ?? []).find((e) => e.path === path);
  if (!entry) return undefined;
  const pack = source.packs.get(entry.library);
  return {
    url: assetUrl(entry),
    assetId: entry.id,
    ...(pack?.resolution === 'tiny' || pack?.resolution === 'small' ? { pixelArt: true } : {}),
    credit: { source: entry.source, ...(entry.author ? { author: entry.author } : {}) },
  };
}

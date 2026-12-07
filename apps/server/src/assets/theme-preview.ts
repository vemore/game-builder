import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import type {
  AnimationEntry,
  AssetManifestEntry,
  HeroEntry,
  PackEntry,
  ThemeEntry,
  ThemePreview,
  ThemeSprite,
} from '@game-builder/shared';
import { findPreviewFiles } from './pack-sample';

/** Everything the scene of a theme card is made from (pure data, so it is easy to test). */
export interface ThemePreviewInput {
  theme: ThemeEntry;
  /** Every pack of the index, by id. */
  packs: ReadonlyMap<string, PackEntry>;
  /** Manifest entries, grouped by library. */
  entriesByLibrary: ReadonlyMap<string, readonly AssetManifestEntry[]>;
  animationsByLibrary: ReadonlyMap<string, readonly AnimationEntry[]>;
  heroes: readonly HeroEntry[];
  /** Pictures shipped with a 3D pack (paths relative to the assets folder). */
  previewPictures: (packId: string) => string[];
}

const SPRITE_FPS = 8;
const MAX_TILE_SIDE = 160;
const MAX_SPRITE_SIDE = 160;

/** Names of ground tiles first, decor and edges last. */
const GROUND_WORDS = /grass|dirt|ground|stone|floor|brick|sand|snow|ice|wall|path|road|water|lava/i;
const CENTER_WORDS = /mid|center|centre|fill|plain|0000|_a$/i;
const DECOR_WORDS =
  /cliff|slope|hill|corner|half|left|right|edge|ramp|spike|door|window|chest|sign|bridge|ladder|plant|tree|bush|rock|flower|fence|cloud|lock|key|switch|torch/i;
const NOT_A_TILE = /tilemap|packed|preview|sample|sheet|changes|icon|button|panel|logo/i;
const MOVING_ACTIONS = ['walk', 'move', 'run', 'fly', 'swim', 'loop', 'spin', 'idle'];

const isImage = (e: AssetManifestEntry) => /\.(png|webp|gif)$/i.test(e.path);

function sideOf(e: AssetManifestEntry): number {
  return Math.max(e.width ?? 0, e.height ?? 0);
}

function groundScore(e: AssetManifestEntry): number {
  let score = 0;
  if (GROUND_WORDS.test(e.path)) score += 3;
  if (CENTER_WORDS.test(e.path)) score += 2;
  if (DECOR_WORDS.test(e.path)) score -= 5;
  return score;
}

/** Square tiles of the theme packs: ground-like names first, then by id (stable). */
function pickGround(packIds: readonly string[], input: ThemePreviewInput): string[] {
  const tiles: AssetManifestEntry[] = [];
  for (const id of packIds) {
    for (const e of input.entriesByLibrary.get(id) ?? []) {
      if (!isImage(e) || (e.kind !== 'tileset' && e.kind !== 'sprite')) continue;
      if (!e.tags.some((t) => t === 'tiles' || t === 'tile' || t === 'ground' || t === 'terrain')) {
        continue;
      }
      if (NOT_A_TILE.test(e.path)) continue;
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

/** A wide backdrop of the theme packs (side views only), preferring the theme's own words. */
function pickBackground(
  packIds: readonly string[],
  themeId: string,
  input: ThemePreviewInput,
): string | undefined {
  const words: Record<string, RegExp> = {
    grassland: /grass|meadow|green/i,
    forest: /forest|tree|green/i,
    desert: /desert|sand/i,
    winter: /snow|ice|winter/i,
    space: /space|star/i,
    castle: /castle/i,
    ocean: /sea|water|ocean/i,
  };
  const wanted = words[themeId];
  let best: { e: AssetManifestEntry; score: number } | null = null;
  for (const id of packIds) {
    for (const e of input.entriesByLibrary.get(id) ?? []) {
      if (!isImage(e) || !e.tags.some((t) => t === 'backgrounds' || t === 'background')) continue;
      if ((e.width ?? 0) < 128 || NOT_A_TILE.test(e.path)) continue;
      const score = (wanted?.test(e.path) ? 2 : 0) + ((e.width ?? 0) >= 512 ? 1 : 0);
      if (!best || score > best.score || (score === best.score && e.id < best.e.id)) {
        best = { e, score };
      }
    }
  }
  return best?.e.path;
}

function spriteOfAnimation(a: AnimationEntry): ThemeSprite | null {
  if (a.frames.some((f) => f.w !== undefined)) return null; // atlas rectangles: not drawn here
  if (Math.max(a.width, a.height) > MAX_SPRITE_SIDE) return null;
  return { frames: a.frames.map((f) => f.path), fps: a.fps };
}

/** The character that walks across the scene: a hero of the theme packs, else a lone sprite. */
function pickActor(
  packIds: readonly string[],
  views: ThemeEntry['views'],
  input: ThemePreviewInput,
): ThemeSprite | undefined {
  // Heroes of the theme packs first, then those of compatible packs (same style, size and view).
  const order = new Map(
    [...packIds, ...input.theme.compatiblePacks].map((id, i) => [id, i] as const),
  );
  const heroes = input.heroes
    .filter((h) => order.has(h.library) && h.dimension === '2d')
    .filter((h) => !views.length || h.views.some((v) => (views as readonly string[]).includes(v)))
    .sort((a, b) => {
      const walk = (h: HeroEntry) => ((h.frames?.walk?.length ?? 0) >= 2 ? 0 : 1);
      return (
        (order.get(a.library) ?? 0) - (order.get(b.library) ?? 0) ||
        walk(a) - walk(b) ||
        a.id.localeCompare(b.id)
      );
    });
  const hero = heroes[0];
  if (hero) {
    const walk = hero.frames?.walk ?? [];
    return walk.length >= 2
      ? { frames: walk, fps: SPRITE_FPS }
      : { frames: [hero.frames?.idle?.[0] ?? hero.image], fps: SPRITE_FPS };
  }
  for (const id of packIds) {
    const still = (input.entriesByLibrary.get(id) ?? [])
      .filter(
        (e) =>
          isImage(e) &&
          e.kind === 'sprite' &&
          sideOf(e) >= 8 &&
          sideOf(e) <= MAX_SPRITE_SIDE &&
          e.tags.some((t) => t === 'characters' || t === 'player' || t === 'hero') &&
          !NOT_A_TILE.test(e.path),
      )
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (still) return { frames: [still.path], fps: SPRITE_FPS };
  }
  return undefined;
}

/** Enemies and items that move in the scene: animations first, lone sprites to fill. */
function pickExtras(
  themePacks: readonly string[],
  compatiblePacks: readonly string[],
  input: ThemePreviewInput,
  actor: ThemeSprite | undefined,
): ThemeSprite[] {
  const extras: ThemeSprite[] = [];
  const seen = new Set<string>();
  const used = new Set<string>(actor ? [actor.frames[0]!] : []);
  const rank = (a: AnimationEntry) => {
    const i = MOVING_ACTIONS.indexOf(a.action);
    return i === -1 ? MOVING_ACTIONS.length : i;
  };
  for (const group of [themePacks, compatiblePacks]) {
    for (const id of group) {
      const list = [...(input.animationsByLibrary.get(id) ?? [])]
        .filter((a) => a.frames.length >= 2 && MOVING_ACTIONS.includes(a.action))
        .sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
      for (const anim of list) {
        if (extras.length >= 2) return extras;
        if (seen.has(anim.subject)) continue;
        const sprite = spriteOfAnimation(anim);
        if (!sprite || used.has(sprite.frames[0]!)) continue;
        seen.add(anim.subject);
        extras.push(sprite);
      }
    }
  }
  for (const id of themePacks) {
    const stills = (input.entriesByLibrary.get(id) ?? [])
      .filter(
        (e) =>
          isImage(e) &&
          e.kind === 'sprite' &&
          sideOf(e) >= 8 &&
          sideOf(e) <= MAX_SPRITE_SIDE &&
          e.tags.some((t) => t === 'enemies' || t === 'items') &&
          !NOT_A_TILE.test(e.path) &&
          !used.has(e.path),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    for (const e of stills) {
      if (extras.length >= 2) return extras;
      extras.push({ frames: [e.path], fps: SPRITE_FPS });
    }
  }
  return extras;
}

/** Preview pictures of a 3D pack (its own renders), as paths relative to the assets folder. */
export function findPackPictures(assetsDir: string, packId: string, limit = 6): string[] {
  const packDir = join(assetsDir, packId);
  const found = findPreviewFiles(packDir, limit).map((f) => relative(assetsDir, f));
  if (found.length) return found.map((p) => p.split('\\').join('/'));
  try {
    return readdirSync(packDir)
      .filter((n) => /^preview.*\.(png|jpe?g)$/i.test(n))
      .sort()
      .slice(0, limit)
      .map((n) => `${packId}/${n}`);
  } catch {
    return [];
  }
}

/** The data of the live scene of a theme card. */
export function buildThemePreview(input: ThemePreviewInput): ThemePreview {
  const { theme } = input;
  const main = input.packs.get(theme.mainPack);
  const pixelated =
    main?.resolution === 'tiny' || main?.resolution === 'small' || theme.style === 'pixel-art';
  if (theme.dimension === '3d') {
    const pictures: string[] = [];
    for (const id of theme.packs) {
      for (const p of input.previewPictures(id)) {
        if (pictures.length < 6) pictures.push(p);
      }
    }
    return { kind: '3d', pixelated: false, ground: [], extras: [], pictures };
  }
  // Main pack first, then the other packs of the theme.
  const packIds = [theme.mainPack, ...theme.packs.filter((p) => p !== theme.mainPack)];
  const actor = pickActor(packIds, theme.views, input);
  return {
    kind: '2d',
    pixelated,
    ...(main?.tileSize ? { tileSize: main.tileSize } : {}),
    ...(theme.views.includes('side')
      ? (() => {
          const background = pickBackground(
            [...packIds, ...theme.compatiblePacks],
            theme.id,
            input,
          );
          return background ? { background } : {};
        })()
      : {}),
    ground: pickGround(packIds, input),
    ...(actor ? { actor } : {}),
    extras: pickExtras(packIds, theme.compatiblePacks, input, actor),
    pictures: [],
  };
}

import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  assetPathFromUrl,
  themeLayoutFor,
  type AnimationEntry,
  type AssetManifestEntry,
  type AssetSlotsFile,
  type HeroEntry,
  type PackEntry,
  type PackRoleItems,
  type ThemeEntry,
  type ThemeLayout,
  type ThemePreview,
  type ThemeSprite,
} from '@game-builder/shared';
import { findPreviewFiles } from './pack-sample';
import { isImage, NOT_A_TILE, pickGroundTiles, sideOf } from './ground-tiles';
import { pickThemeSlots } from './theme-slots';

/** Everything the scene of a theme card is made from (pure data, so it is easy to test). */
export interface ThemePreviewInput {
  theme: ThemeEntry;
  /** Every pack of the index, by id. */
  packs: ReadonlyMap<string, PackEntry>;
  /** Manifest entries, grouped by library. */
  entriesByLibrary: ReadonlyMap<string, readonly AssetManifestEntry[]>;
  animationsByLibrary: ReadonlyMap<string, readonly AnimationEntry[]>;
  heroes: readonly HeroEntry[];
  /**
   * Scene to build for a 2D theme (GB-054), from the genre of the project (`themeLayoutFor`):
   * the heroes and the cast are those of this view. Default: the first view of the theme.
   */
  layout?: ThemeLayout;
  /** Composed elements of the packs as theme role items (GB-100). */
  extraRoleItems?: ReadonlyMap<string, PackRoleItems>;
  /** Pictures shipped with a 3D pack (paths relative to the assets folder). */
  previewPictures: (packId: string) => string[];
}

const SPRITE_FPS = 8;
const MAX_SPRITE_SIDE = 160;
const MOVING_ACTIONS = ['walk', 'move', 'run', 'fly', 'swim', 'loop', 'spin', 'idle'];

/** Views a scene takes its characters and cast from (the theme's play views for an arcade scene). */
function sceneViews(layout: ThemeLayout, themeViews: ThemeEntry['views']): ThemeEntry['views'] {
  if (layout === 'arcade') return themeViews.filter((v) => v === 'side' || v === 'topdown');
  return themeViews.includes(layout) ? [layout] : themeViews;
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
  // Heroes of the theme packs first, then those of compatible packs (same style, size and view),
  // then those of any pack of the same style (a theme whose packs have no character at all, such
  // as the food or industrial platformers, still shows a hero of its style).
  const order = new Map(
    [...packIds, ...input.theme.compatiblePacks].map((id, i) => [id, i] as const),
  );
  const sameStyle = (library: string) =>
    input.packs.get(library)?.styles.includes(input.theme.style) ?? false;
  const rank = (library: string) => order.get(library) ?? order.size + 1;
  // Heroes borrowed from other packs: a different one per theme (stable), not always the same.
  const mixed = (id: string) => {
    let h = 7;
    for (const c of `${input.theme.id}|${id}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h;
  };
  const heroes = input.heroes
    .filter((h) => (order.has(h.library) || sameStyle(h.library)) && h.dimension === '2d')
    .filter((h) => !views.length || h.views.some((v) => (views as readonly string[]).includes(v)))
    .sort((a, b) => {
      const walk = (h: HeroEntry) => ((h.frames?.walk?.length ?? 0) >= 2 ? 0 : 1);
      const byId = rank(a.library) > order.size ? mixed(a.id) - mixed(b.id) : 0;
      // A composed hero (a car) only plays the actor when no character fits (GB-100).
      const composed = (h: HeroEntry) => (h.composite ? 1 : 0);
      return (
        composed(a) - composed(b) ||
        rank(a.library) - rank(b.library) ||
        walk(a) - walk(b) ||
        byId ||
        a.id.localeCompare(b.id)
      );
    });
  const hero = heroes[0];
  if (hero) {
    const walk = hero.frames?.walk ?? [];
    const keyed = hero.keyColor ? { keyColor: hero.keyColor } : {};
    if (walk.length >= 2) {
      const rects = hero.frameRects?.walk;
      return { frames: walk, ...(rects ? { rects } : {}), ...keyed, fps: SPRITE_FPS };
    }
    // Heroes made of rectangles of a sheet (GB-064) show the rectangle of their idle picture.
    const rect = hero.frameRects?.idle?.[0] ?? hero.imageRect;
    return {
      frames: [hero.frames?.idle?.[0] ?? hero.image],
      ...(rect ? { rects: [rect] } : {}),
      ...keyed,
      fps: SPRITE_FPS,
    };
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

/** Sprite of a theme slot (an animation of whole pictures, or a lone picture), or undefined. */
function spriteOfSlot(slot: AssetSlotsFile['slots'][string] | undefined): ThemeSprite | undefined {
  if (!slot) return undefined;
  const anim = slot.animation;
  const rects = anim?.frames.every((f) => f.w !== undefined && f.h !== undefined);
  if (anim && rects) {
    // Rectangles of a sheet (GB-064, hand-picked items of a pack that only has sheets).
    return {
      frames: anim.frames.map((f) => f.path),
      rects: anim.frames.map((f) => ({ x: f.x!, y: f.y!, w: f.w!, h: f.h! })),
      ...(anim.keyColor ? { keyColor: anim.keyColor } : {}),
      fps: Math.min(anim.fps, 12),
    };
  }
  if (anim && anim.frames.length >= 2) {
    if (anim.frames.some((f) => f.w !== undefined)) return undefined;
    return { frames: anim.frames.map((f) => f.path), fps: Math.min(anim.fps, 12) };
  }
  return { frames: [assetPathFromUrl(slot.url)], fps: SPRITE_FPS };
}

/**
 * Enemy, items and scenery of the scene: what a game of this theme would use (the same choice as
 * the template slots, GB-048), completed with any moving animation of the packs when the theme
 * has no enemy or no item of its own.
 */
function pickCast(
  packIds: readonly string[],
  input: ThemePreviewInput,
  actor: ThemeSprite | undefined,
  views: ThemeEntry['views'],
): Pick<ThemePreview, 'enemy' | 'items' | 'decor'> {
  const { theme } = input;
  const slots = pickThemeSlots(
    {
      style: theme.style,
      theme,
      packs: input.packs,
      entries: [...input.entriesByLibrary.values()].flat(),
      animations: [...input.animationsByLibrary.values()].flat(),
      views: views.length ? [views[0]!] : [],
      extraRoleItems: input.extraRoleItems,
      // The actor of the scene is the hero: no other slot shows the same picture (GB-139).
      taken: actor?.frames,
    },
    ['enemy', 'coin', 'gem', 'decor', 'decor2', 'decor3'],
  );
  let enemy = spriteOfSlot(slots.enemy);
  const items = [slots.coin, slots.gem]
    .map(spriteOfSlot)
    .filter((x): x is ThemeSprite => x !== undefined);
  const decor = [slots.decor, slots.decor2, slots.decor3]
    .map(spriteOfSlot)
    .filter((x): x is ThemeSprite => x !== undefined);
  if (!enemy || items.length === 0) {
    const used = new Set([actor, enemy, ...items].flatMap((x) => (x ? [x.frames[0]!] : [])));
    const extra = pickExtras(packIds, theme.compatiblePacks, input, actor).filter(
      (x) => !used.has(x.frames[0]!),
    );
    if (!enemy) enemy = extra.shift();
    if (items.length === 0 && extra[0]) items.push(extra[0]);
  }
  return { ...(enemy ? { enemy } : {}), items: items.slice(0, 2), decor: decor.slice(0, 3) };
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
    return { kind: '3d', pixelated: false, ground: [], items: [], decor: [], pictures };
  }
  // Main pack first, then the other packs of the theme.
  const packIds = [theme.mainPack, ...theme.packs.filter((p) => p !== theme.mainPack)];
  const layout = input.layout ?? themeLayoutFor(undefined, theme.views);
  // The views the scene may take its characters from: the one it shows (an arcade scene accepts
  // any 2D view of the theme).
  const views = sceneViews(layout, theme.views);
  const actor = pickActor(packIds, views, input);
  return {
    kind: '2d',
    layout,
    pixelated,
    ...(main?.tileSize ? { tileSize: main.tileSize } : {}),
    // A top-down floor has no backdrop; the side and arcade scenes use one when the packs have it.
    ...(layout !== 'topdown'
      ? (() => {
          const background = pickBackground(
            [...packIds, ...theme.compatiblePacks],
            theme.id,
            input,
          );
          return background ? { background } : {};
        })()
      : {}),
    ground: pickGroundTiles(packIds, input.packs, input.entriesByLibrary),
    ...(actor ? { actor } : {}),
    ...pickCast(packIds, input, actor, views),
    pictures: [],
  };
}

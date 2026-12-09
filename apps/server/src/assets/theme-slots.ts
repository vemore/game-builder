import {
  assetUrl,
  PACK_ROLE_ITEMS,
  roleOfSlot,
  type AnimationEntry,
  type AssetManifestEntry,
  type AssetSlotsFile,
  type PackEntry,
  type PackRoleItems,
  type ThemeEntry,
  type ThemeRole,
} from '@game-builder/shared';

type Slot = AssetSlotsFile['slots'][string];

/** Words (English, as in file names and animation subjects) that identify each theme role. */
const ROLE_WORDS: Record<ThemeRole, readonly string[]> = {
  enemy: [
    'enemy',
    'slime',
    'bee',
    'bat',
    'fish',
    'snail',
    'spider',
    'ghost',
    'monster',
    'worm',
    'bug',
    'ladybug',
    'mouse',
    'frog',
    'crab',
    'skeleton',
    'zombie',
    'blob',
    'saw',
    'sawblade',
    'barnacle',
    'robot',
    'spikeball',
    'wingman',
  ],
  coin: ['coin', 'gold', 'silver', 'bronze'],
  gem: ['gem', 'crystal', 'diamond', 'jewel', 'ruby', 'star'],
  decor: [
    'bush',
    'tree',
    'rock',
    'cactus',
    'mushroom',
    'fence',
    'sign',
    'plant',
    'flower',
    'crate',
    'barrel',
    'torch',
    'pottery',
    'flag',
  ],
};

/** Words that make a picture unfit for any role (tiles, interface, humans named like monsters). */
const REJECTED_WORDS = new Set([
  'block',
  'box',
  'hud',
  'tile',
  'tiles',
  'terrain',
  'ground',
  'background',
  'backgrounds',
  'cloud',
  'preview',
  'sample',
  'sheet',
  'icon',
  'button',
  'tilemap',
  'man',
  'active',
  'hand',
  'disabled',
  'broken',
  'side',
]);

/** Actions that make an enemy or an item look alive. */
const LIVELY = ['walk', 'move', 'run', 'fly', 'swim', 'spin', 'loop', 'idle'];
const MAX_SIDE = 160;

/** Lowercase words of a file name or a subject, camelCase and snake_case split. */
export const words = (text: string) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const isImage = (e: AssetManifestEntry) => /\.(png|webp)$/i.test(e.path);

/** True when some word of `text` is one of `wanted` (plural allowed) and none is rejected. */
function nameFits(text: string, wanted: readonly string[]): boolean {
  const list = words(text);
  if (list.some((w) => REJECTED_WORDS.has(w))) return false;
  // Two neighbouring words glued: `spike-ball` is the `spikeball`, `wing-man` the `wingman`.
  list.push(...list.slice(1).map((w, i) => list[i]! + w));
  return list.some(
    (w) => wanted.includes(w) || (w.endsWith('s') && wanted.includes(w.slice(0, -1))),
  );
}

/** Everything the choice of theme slots reads (the indexes loaded by the caller). */
export interface ThemeSlotSource {
  style: string | null;
  theme: ThemeEntry;
  packs: ReadonlyMap<string, PackEntry>;
  entries: readonly AssetManifestEntry[];
  animations: readonly AnimationEntry[];
  /** Views of the game (`side`, `topdown`): compatible packs of another view are not used. */
  views?: readonly string[];
  /**
   * Items of the theme roles that are not in `PACK_ROLE_ITEMS` (GB-100): the composed elements of
   * the packs, assembled at indexing. They come before the hand-picked items of the same pack.
   */
  extraRoleItems?: ReadonlyMap<string, PackRoleItems> | undefined;
  /**
   * Library paths already taken by slots this function does not fill (the hero, GB-139): a
   * picture serves one slot only, so a composed car chosen as the hero is not also scenery.
   */
  taken?: readonly string[] | undefined;
}

/** The fields of an animation a slot needs (an animation of the index, or a curated item). */
interface AnimationLike {
  id: string;
  frames: readonly { path: string; x?: number; y?: number; w?: number; h?: number }[];
  /** Opaque background colour of the sheet the rectangles come from (GB-064). */
  keyColor?: string | undefined;
  /** Pixel art whatever the size of the pack (a sheet is big, its tiles are not). */
  pixelArt?: boolean | undefined;
  fps: number;
  loop: boolean;
  width: number;
  height: number;
  author?: string | undefined;
  source: string;
}

const isPixelPack = (pack: PackEntry | undefined) =>
  !!pack && (pack.resolution === 'tiny' || pack.resolution === 'small');

function animationSlot(a: AnimationLike, pack: PackEntry | undefined): Slot {
  const first = a.frames[0]!;
  return {
    url: assetUrl({ path: first.path }),
    ...(isPixelPack(pack) || a.pixelArt ? { pixelArt: true } : {}),
    animation: {
      id: a.id,
      fps: a.fps,
      loop: a.loop,
      width: a.width,
      height: a.height,
      ...(a.keyColor ? { keyColor: a.keyColor } : {}),
      frames: a.frames.map((f) => ({
        path: f.path,
        ...(f.w !== undefined ? { x: f.x, y: f.y, w: f.w, h: f.h } : {}),
      })),
    },
    credit: { source: a.source, ...(a.author ? { author: a.author } : {}) },
  };
}

function stillSlot(e: AssetManifestEntry, pack: PackEntry | undefined): Slot {
  return {
    url: assetUrl(e),
    assetId: e.id,
    ...(isPixelPack(pack) ? { pixelArt: true } : {}),
    credit: { source: e.source, ...(e.author ? { author: e.author } : {}) },
  };
}

/** A candidate picture or animation for a role: its first picture identifies it. */
interface Candidate {
  /** Path of the first picture (a picture is used by one slot only). */
  key: string;
  make: () => Slot;
}

/** Manifest entries by path (cached per entries array). */
const byPath = new WeakMap<readonly AssetManifestEntry[], Map<string, AssetManifestEntry>>();
export function entryIndex(
  entries: readonly AssetManifestEntry[],
): Map<string, AssetManifestEntry> {
  let map = byPath.get(entries);
  if (!map) {
    map = new Map(entries.map((e) => [e.path, e]));
    byPath.set(entries, map);
  }
  return map;
}

/** Curated items of the pack for the role (PACK_ROLE_ITEMS), as animations or stills. */
function curated(
  packId: string,
  role: ThemeRole,
  animated: boolean,
  pack: PackEntry | undefined,
  index: ReadonlyMap<string, AssetManifestEntry>,
  ofTheme: boolean,
  extra?: PackRoleItems,
): Candidate[] {
  const out: Candidate[] = [];
  // Composed elements first: `n` counts them too, so the ids of the hand-picked items shift by
  // their number (ids are only used inside one pack/role list, built fresh for each new project).
  const items = [...(extra?.[role] ?? []), ...(PACK_ROLE_ITEMS[packId]?.[role] ?? [])];
  for (const [n, item] of items.entries()) {
    if (item.frames.length >= 2 !== animated) continue;
    if (item.ownTheme && !ofTheme) continue;
    const lib = item.fromPack ?? packId;
    const found = item.frames.map((f) => index.get(`${lib}/${f}`));
    if (found.some((e) => !e)) continue;
    const entries = found as AssetManifestEntry[];
    const first = entries[0]!;
    const rects = item.rects;
    const hurt = item.hurt ? index.get(`${lib}/${item.hurt}`) : undefined;
    const withHurt = (slot: Slot): Slot => (hurt ? { ...slot, hurtUrl: assetUrl(hurt) } : slot);
    if (rects) {
      // Rectangles of a sheet (GB-064): played as an animation of rectangles, even a still one
      // (one frame), so the game cuts the picture out of the sheet.
      if (rects.length !== entries.length) continue;
      out.push({
        key: `${first.path}#${rects[0]!.x},${rects[0]!.y}`,
        make: () =>
          animationSlot(
            {
              id: `${packId}/roles/${role}-${n}`,
              frames: entries.map((e, i) => ({ path: e.path, ...rects[i]! })),
              fps: item.fps ?? 6,
              loop: true,
              width: Math.max(...rects.map((r) => r.w)),
              height: Math.max(...rects.map((r) => r.h)),
              keyColor: item.keyColor,
              pixelArt: pack?.styles.includes('pixel-art') ?? false,
              author: first.author,
              source: first.source,
            },
            pack,
          ),
      });
      continue;
    }
    if (!animated) {
      out.push({ key: first.path, make: () => withHurt(stillSlot(first, pack)) });
      continue;
    }
    out.push({
      key: first.path,
      make: () =>
        withHurt(
          animationSlot(
            {
              id: `${packId}/roles/${role}-${n}`,
              frames: entries.map((e) => ({ path: e.path })),
              fps: item.fps ?? 6,
              loop: true,
              width: Math.max(...entries.map((e) => e.width ?? 1)),
              height: Math.max(...entries.map((e) => e.height ?? 1)),
              author: first.author,
              source: first.source,
            },
            pack,
          ),
        ),
    });
  }
  return out;
}

/** Moving animations of the pack whose subject fits the role, best first. */
function genericAnimations(
  packId: string,
  role: ThemeRole,
  animations: readonly AnimationEntry[],
  pack: PackEntry | undefined,
): Candidate[] {
  const wanted = ROLE_WORDS[role];
  return animations
    .filter((a) => a.library === packId && a.frames.length >= 2)
    .filter((a) => a.frames.every((f) => f.w === undefined)) // rectangles of atlases: not played here
    .filter((a) => LIVELY.includes(a.action))
    .filter((a) => nameFits(a.subject, wanted))
    .filter((a) => Math.max(a.width, a.height) <= MAX_SIDE)
    .sort(
      (a, b) =>
        LIVELY.indexOf(a.action) - LIVELY.indexOf(b.action) ||
        Math.abs(a.frames.length - 4) - Math.abs(b.frames.length - 4) ||
        a.id.localeCompare(b.id),
    )
    .map((a) => ({ key: a.frames[0]!.path, make: () => animationSlot(a, pack) }));
}

/** Lone pictures of the pack named after the role, in a stable order. */
function genericStills(
  packId: string,
  role: ThemeRole,
  entries: readonly AssetManifestEntry[],
  pack: PackEntry | undefined,
): Candidate[] {
  const wanted = ROLE_WORDS[role];
  return entries
    .filter((e) => e.library === packId && e.kind === 'sprite' && isImage(e))
    .filter((e) => Math.max(e.width ?? 0, e.height ?? 0) <= MAX_SIDE && (e.width ?? 0) >= 8)
    .filter((e) => nameFits(e.path.split('/').pop() ?? '', wanted))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((e) => ({ key: e.path, make: () => stillSlot(e, pack) }));
}

const viewFits = (pack: PackEntry, views: readonly string[] | undefined) =>
  !views?.length || !pack.views.length || pack.views.some((v) => views.includes(v));

/**
 * The packs to draw from, in stages: the packs of the theme showing the game's view (main pack
 * first), the other packs of the theme, then the compatible packs showing the same view.
 */
export function themePackOrder(
  theme: ThemeEntry,
  packs: ReadonlyMap<string, PackEntry>,
  views?: readonly string[],
): { theme: string[]; otherView: string[]; compatible: string[] } {
  const own = [theme.mainPack, ...theme.packs.filter((p) => p !== theme.mainPack)].filter((id) =>
    packs.has(id),
  );
  const fits = (id: string) => viewFits(packs.get(id)!, views);
  return {
    theme: own.filter(fits),
    otherView: own.filter((id) => !fits(id)),
    compatible: theme.compatiblePacks.filter((id) => packs.has(id) && fits(id)),
  };
}

/**
 * Fills the non-hero slots of a template from the theme (GB-022 step E, GB-048). The slot key
 * gives the role (`enemy`, `coin`, `gem`, `decor`, `decor2`...). The stages are those of
 * `themePackOrder` (theme packs of the game's view, other theme packs, compatible packs); in a
 * stage animations come before lone pictures, and in each
 * kind the hand-picked items of the pack (`PACK_ROLE_ITEMS`) come before the names-based search.
 * Scenery (`decor`) is taken from the packs of the theme only. A picture serves one slot only. A slot nothing fits is absent, so the game draws it itself.
 * Pure: the caller loads the indexes.
 */
export function pickThemeSlots(
  source: ThemeSlotSource,
  slotKeys: readonly string[],
): AssetSlotsFile['slots'] {
  const order = themePackOrder(source.theme, source.packs, source.views);
  const index = entryIndex(source.entries);
  const ofTheme = new Set([...order.theme, ...order.otherView]);
  const kinds = ['curatedAnimation', 'animation', 'curatedStill', 'still'] as const;
  const slots: AssetSlotsFile['slots'] = {};
  const used = new Set<string>(source.taken);
  const cache = new Map<string, Candidate[]>();
  const extra = (packId: string) => source.extraRoleItems?.get(packId);
  const list = (packId: string, role: ThemeRole, kind: (typeof kinds)[number]): Candidate[] => {
    const id = `${packId}|${role}|${kind}`;
    let found = cache.get(id);
    if (!found) {
      const pack = source.packs.get(packId);
      if (!pack || pack.dimension !== '2d') found = [];
      else if (kind === 'curatedAnimation')
        found = curated(packId, role, true, pack, index, ofTheme.has(packId), extra(packId));
      else if (kind === 'curatedStill')
        found = curated(packId, role, false, pack, index, ofTheme.has(packId), extra(packId));
      else if (kind === 'animation') {
        found = genericAnimations(packId, role, source.animations, pack);
      } else found = genericStills(packId, role, source.entries, pack);
      cache.set(id, found);
    }
    return found;
  };
  // Roles in the order the template lists them, so the first slot of a role gets the best pick.
  for (const key of slotKeys) {
    const role = roleOfSlot(key);
    if (!role) continue; // hero, background...: not filled from the theme
    // Scenery only from the theme itself (a barrel from another world would break the picture);
    // enemies and items may come from compatible packs.
    const stages =
      role === 'decor'
        ? [order.theme, order.otherView]
        : [order.theme, order.otherView, order.compatible];
    pick: for (const stage of stages) {
      for (const kind of kinds) {
        for (const packId of stage) {
          const candidate = list(packId, role, kind).find((c) => !used.has(c.key));
          if (!candidate) continue;
          used.add(candidate.key);
          slots[key] = candidate.make();
          break pick;
        }
      }
    }
  }
  return slots;
}

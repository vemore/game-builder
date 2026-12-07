import {
  assetUrl,
  type AnimationEntry,
  type AssetManifestEntry,
  type AssetSlotsFile,
  type PackEntry,
  type ThemeEntry,
} from '@game-builder/shared';

type Slot = AssetSlotsFile['slots'][string];

/** Words (English, as in manifest tags and animation subjects) that identify each theme slot. */
const SLOT_WORDS: Record<string, readonly string[]> = {
  enemy: [
    'enemy',
    'slime',
    'bee',
    'bat',
    'fly',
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
    'spikeman',
  ],
  coin: ['coin', 'gold', 'silver', 'bronze'],
  gem: ['gem', 'crystal', 'diamond', 'jewel', 'ruby', 'star', 'coin', 'key'],
};

/** Actions that make an enemy or an item look alive. */
const LIVELY = ['walk', 'move', 'run', 'fly', 'swim', 'spin', 'loop', 'idle'];
const MAX_SIDE = 160;

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const isImage = (e: AssetManifestEntry) => /\.(png|webp)$/i.test(e.path);

/** Everything the choice of theme slots reads (the indexes loaded by the caller). */
export interface ThemeSlotSource {
  style: string | null;
  theme: ThemeEntry;
  packs: ReadonlyMap<string, PackEntry>;
  entries: readonly AssetManifestEntry[];
  animations: readonly AnimationEntry[];
}

function animationSlot(a: AnimationEntry, pack: PackEntry | undefined, source: string): Slot {
  const first = a.frames[0]!;
  return {
    url: assetUrl({ path: first.path }),
    ...(pack && (pack.resolution === 'tiny' || pack.resolution === 'small')
      ? { pixelArt: true }
      : {}),
    animation: {
      id: a.id,
      fps: a.fps,
      loop: a.loop,
      width: a.width,
      height: a.height,
      frames: a.frames.map((f) => ({
        path: f.path,
        ...(f.w !== undefined ? { x: f.x, y: f.y, w: f.w, h: f.h } : {}),
      })),
    },
    credit: { source, ...(a.author ? { author: a.author } : {}) },
  };
}

function stillSlot(e: AssetManifestEntry, pack: PackEntry | undefined): Slot {
  return {
    url: assetUrl(e),
    assetId: e.id,
    ...(pack && (pack.resolution === 'tiny' || pack.resolution === 'small')
      ? { pixelArt: true }
      : {}),
    credit: { source: e.source, ...(e.author ? { author: e.author } : {}) },
  };
}

/** The best animation of the pack for the slot: a moving one whose subject has a slot word. */
function bestAnimation(
  packId: string,
  wanted: readonly string[],
  animations: readonly AnimationEntry[],
): AnimationEntry | null {
  const matches = animations
    .filter((a) => a.library === packId && a.frames.length >= 2)
    .filter((a) => a.frames.every((f) => f.w === undefined)) // rectangles of atlases: not played here
    .filter((a) => LIVELY.includes(a.action))
    .filter((a) => words(a.subject).some((w) => wanted.includes(w)))
    .filter((a) => Math.max(a.width, a.height) <= MAX_SIDE);
  matches.sort(
    (a, b) =>
      LIVELY.indexOf(a.action) - LIVELY.indexOf(b.action) ||
      Math.abs(a.frames.length - 4) - Math.abs(b.frames.length - 4) ||
      a.id.localeCompare(b.id),
  );
  return matches[0] ?? null;
}

/** The best lone picture of the pack for the slot (tagged or named with a slot word). */
function bestStill(
  packId: string,
  wanted: readonly string[],
  entries: readonly AssetManifestEntry[],
): AssetManifestEntry | null {
  const matches = entries
    .filter((e) => e.library === packId && e.kind === 'sprite' && isImage(e))
    .filter((e) => Math.max(e.width ?? 0, e.height ?? 0) <= MAX_SIDE && (e.width ?? 0) >= 8)
    .filter((e) => !/preview|sample|sheet|icon|button|hud/i.test(e.path))
    .filter((e) => {
      const base = words(e.path.split('/').pop() ?? '');
      return base.some((w) => wanted.some((x) => w === x || w.startsWith(x)));
    });
  matches.sort((a, b) => a.id.localeCompare(b.id));
  return matches[0] ?? null;
}

/**
 * Fills the non-hero slots of a template from the theme (GB-022 step E): for each slot the main
 * pack first, then the other packs of the theme, then the compatible packs; in each pack an
 * animation (frames written in `animation`, `url` is its first frame) before a lone picture.
 * A slot nothing fits is absent, so the game draws it itself. Pure: the caller loads the indexes.
 */
export function pickThemeSlots(
  source: ThemeSlotSource,
  slotKeys: readonly string[],
): AssetSlotsFile['slots'] {
  const { theme } = source;
  const order = [
    theme.mainPack,
    ...theme.packs.filter((p) => p !== theme.mainPack),
    ...theme.compatiblePacks,
  ];
  const slots: AssetSlotsFile['slots'] = {};
  for (const key of slotKeys) {
    const wanted = SLOT_WORDS[key];
    if (!wanted) continue; // hero, background, tree...: not filled from the theme
    for (const packId of order) {
      const pack = source.packs.get(packId);
      if (!pack || pack.dimension !== '2d') continue;
      const animation = bestAnimation(packId, wanted, source.animations);
      if (animation) {
        slots[key] = animationSlot(animation, pack, animation.source);
        break;
      }
      const still = bestStill(packId, wanted, source.entries);
      if (still) {
        slots[key] = stillSlot(still, pack);
        break;
      }
    }
  }
  return slots;
}

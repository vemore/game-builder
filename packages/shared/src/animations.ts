import { z } from 'zod';

/**
 * Animations of the asset packs (GB-022 step C). `data/assets/animations.json` lists, for every
 * pack, the animations found in it (enemies, items, effects, decor, heroes alike): numbered
 * files, letter frames, `base` + `base_move` pairs, atlases (Kenney XML / TXT, TexturePacker
 * JSON) and sprite sheets without an atlas. The grouping is pure so that other callers can reuse
 * it (GB-013: a zip of separate frames found online).
 *
 * LEAF MODULE: only `zod` may be imported here (plus `import type`), because assets-tools loads
 * this file directly with plain Node (type stripping). A node test guards this.
 */

export const ANIMATION_ACTIONS = [
  'idle',
  'walk',
  'run',
  'move',
  'fly',
  'swim',
  'jump',
  'hurt',
  'dead',
  'fall',
  'duck',
  'climb',
  'attack',
  'spin',
  'shoot',
  'explode',
  'open',
  'loop',
] as const;
export type AnimationAction = (typeof ANIMATION_ACTIONS)[number];
export const AnimationActionSchema = z.enum(ANIMATION_ACTIONS);

/** Rule that produced an animation. */
export const ANIMATION_ORIGINS = ['sequence', 'letters', 'pair', 'atlas', 'sheet'] as const;
export type AnimationOrigin = (typeof ANIMATION_ORIGINS)[number];

/** Default frames per second of each action. */
export const DEFAULT_FPS: Record<AnimationAction, number> = {
  idle: 4,
  walk: 8,
  run: 12,
  move: 8,
  fly: 10,
  swim: 6,
  jump: 8,
  hurt: 8,
  dead: 8,
  fall: 8,
  duck: 8,
  climb: 8,
  attack: 10,
  spin: 12,
  shoot: 12,
  explode: 15,
  open: 8,
  loop: 8,
};

/** Actions played once (the others loop). */
export const NON_LOOPING_ACTIONS: readonly AnimationAction[] = [
  'dead',
  'hurt',
  'explode',
  'open',
  'fall',
];

export const MAX_ANIMATION_FRAMES = 32;

/**
 * One frame. Without a rectangle `path` is a picture of its own; with one the frame is a part of
 * the picture (atlas or sheet). `ox` / `oy` say where a trimmed rectangle sits inside the
 * untrimmed frame (`width` x `height` of the animation).
 */
export const AnimationFrameSchema = z.object({
  path: z.string().min(1),
  x: z.number().int().min(0).optional(),
  y: z.number().int().min(0).optional(),
  w: z.number().int().positive().optional(),
  h: z.number().int().positive().optional(),
  ox: z.number().int().min(0).optional(),
  oy: z.number().int().min(0).optional(),
});
export type AnimationFrame = z.infer<typeof AnimationFrameSchema>;

export const AnimationEntrySchema = z.object({
  /** `${library}/anim/${subject}-${action}` */
  id: z.string().min(1),
  library: z.string().min(1),
  /** English words, e.g. `slime-blue`, `bee`, `coin-gold`. */
  subject: z.string().min(1),
  action: AnimationActionSchema,
  kind: z.enum(['sprite', 'tileset', 'ui']),
  /** Grouping rule that found it. */
  origin: z.enum(ANIMATION_ORIGINS),
  /**
   * Picture of the first frame, or the atlas / sheet picture when frames are rectangles (use
   * `frames[0]` for a preview then).
   */
  image: z.string().min(1),
  /** In play order. */
  frames: z.array(AnimationFrameSchema).min(1).max(MAX_ANIMATION_FRAMES),
  /** Size of the biggest frame: frames are bottom-centred in it. */
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive().max(60),
  loop: z.boolean(),
  tags: z.array(z.string()),
  license: z.literal('CC0'),
  /** Page of the pack. */
  source: z.string(),
  author: z.string().optional(),
});
export type AnimationEntry = z.infer<typeof AnimationEntrySchema>;

export const AnimationIndexSchema = z.object({
  version: z.literal(1),
  generatedAt: z.iso.datetime(),
  animations: z.array(AnimationEntrySchema),
});
export type AnimationIndex = z.infer<typeof AnimationIndexSchema>;

/** GET /api/animations?library=&subject=&action=&q=&limit=&offset= */
export const AnimationSearchQuerySchema = z.object({
  library: z.string().min(1).optional(),
  subject: z.string().min(1).optional(),
  action: AnimationActionSchema.optional(),
  /** Free words matched against subject, action and tags. */
  q: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** Entries to skip, to page through a result larger than `limit`. */
  offset: z.coerce.number().int().min(0).default(0),
});
export type AnimationSearchQuery = z.infer<typeof AnimationSearchQuerySchema>;

export const AnimationSearchResponseSchema = z.object({
  total: z.number().int().min(0),
  animations: z.array(AnimationEntrySchema),
  /** True when `total` is larger than the entries returned from `offset` (ask the next page). */
  truncated: z.boolean().optional(),
  /** Offset of the next page, present when `truncated`. */
  nextOffset: z.number().int().min(0).optional(),
});
export type AnimationSearchResponse = z.infer<typeof AnimationSearchResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Atlas parsers
// ---------------------------------------------------------------------------------------------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One sub-picture of an atlas. `ox` / `oy` / `sw` / `sh`: untrimmed frame, when trimmed. */
export interface AtlasFrame extends Rect {
  name: string;
  ox?: number;
  oy?: number;
  sw?: number;
  sh?: number;
}

/** A parsed atlas file; `imagePath` is the picture it names (relative to the atlas file). */
export interface ParsedAtlas {
  imagePath?: string;
  frames: AtlasFrame[];
}

const XML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&quot;': '"',
  '&apos;': "'",
  '&lt;': '<',
  '&gt;': '>',
};
const decodeEntities = (s: string) =>
  s.replace(/&(amp|quot|apos|lt|gt);/g, (m) => XML_ENTITIES[m]!);

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) out[m[1]!] = decodeEntities(m[2]!);
  return out;
}

const validRect = (r: Rect) =>
  [r.x, r.y, r.w, r.h].every(Number.isInteger) && r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0;

/**
 * Kenney / Starling atlas: `<TextureAtlas imagePath><SubTexture name x y width height
 * [frameX frameY frameWidth frameHeight]/>`. Frames with a rotation are ignored.
 */
export function parseKenneyXml(text: string): ParsedAtlas {
  const imagePath = /<TextureAtlas\b[^>]*?\bimagePath\s*=\s*"([^"]*)"/i.exec(text)?.[1];
  const frames: AtlasFrame[] = [];
  for (const m of text.matchAll(/<SubTexture\b([^>]*?)\/?>/gi)) {
    const a = attributes(m[1]!);
    if (a.rotated === 'true') continue;
    const frame: AtlasFrame = {
      name: a.name ?? '',
      x: Number(a.x),
      y: Number(a.y),
      w: Number(a.width),
      h: Number(a.height),
    };
    if (!frame.name || !validRect(frame)) continue;
    if (a.frameX !== undefined && a.frameWidth !== undefined) {
      const ox = -Number(a.frameX);
      const oy = -Number(a.frameY ?? 0);
      const sw = Number(a.frameWidth);
      const sh = Number(a.frameHeight ?? frame.h);
      if (ox >= 0 && oy >= 0 && sw >= frame.w + ox && sh >= frame.h + oy) {
        frame.ox = ox;
        frame.oy = oy;
        frame.sw = sw;
        frame.sh = sh;
      }
    }
    frames.push(frame);
  }
  return { ...(imagePath ? { imagePath } : {}), frames };
}

/**
 * Kenney text atlas: one `name = x y w h` line per picture. Prose files (a `Tilesheet.txt` that
 * describes a tile grid) do not match and give no frames.
 */
export function parseKenneyTxt(text: string): ParsedAtlas {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const frames: AtlasFrame[] = [];
  for (const line of lines) {
    const m = /^(\S.*?)\s*=\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)$/.exec(line);
    if (!m) continue;
    const frame: AtlasFrame = {
      name: m[1]!,
      x: Number(m[2]),
      y: Number(m[3]),
      w: Number(m[4]),
      h: Number(m[5]),
    };
    if (validRect(frame)) frames.push(frame);
  }
  // Mostly something else (a description): not an atlas.
  return frames.length >= Math.max(1, lines.length * 0.8) ? { frames } : { frames: [] };
}

interface TpFrame {
  filename?: string;
  frame?: Partial<Rect>;
  rotated?: boolean;
  trimmed?: boolean;
  spriteSourceSize?: Partial<Rect>;
  sourceSize?: { w?: number; h?: number };
}

/** TexturePacker JSON (hash or array form). An atlas with rotated frames is ignored. */
export function parseTexturePackerJson(text: string): ParsedAtlas {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { frames: [] };
  }
  const root = data as { frames?: unknown; meta?: { image?: unknown } } | null;
  if (!root || typeof root !== 'object' || !root.frames || typeof root.frames !== 'object') {
    return { frames: [] };
  }
  const list: [string, TpFrame][] = Array.isArray(root.frames)
    ? (root.frames as TpFrame[]).map((f) => [f.filename ?? '', f])
    : Object.entries(root.frames as Record<string, TpFrame>);
  const frames: AtlasFrame[] = [];
  for (const [name, f] of list) {
    if (!f || typeof f !== 'object' || !name) continue;
    if (f.rotated) return { frames: [] };
    const r = f.frame;
    const rect = { x: Number(r?.x), y: Number(r?.y), w: Number(r?.w), h: Number(r?.h) };
    if (!validRect(rect)) continue;
    const frame: AtlasFrame = { name, ...rect };
    const sw = Number(f.sourceSize?.w);
    const sh = Number(f.sourceSize?.h);
    const ox = Number(f.spriteSourceSize?.x ?? 0);
    const oy = Number(f.spriteSourceSize?.y ?? 0);
    if (f.trimmed && sw >= rect.w + ox && sh >= rect.h + oy && ox >= 0 && oy >= 0) {
      frame.ox = ox;
      frame.oy = oy;
      frame.sw = sw;
      frame.sh = sh;
    }
    frames.push(frame);
  }
  const image = root.meta?.image;
  return { ...(typeof image === 'string' && image ? { imagePath: image } : {}), frames };
}

// ---------------------------------------------------------------------------------------------
// Name analysis
// ---------------------------------------------------------------------------------------------

const ACTION_WORDS: Record<string, AnimationAction> = {
  idle: 'idle',
  stand: 'idle',
  standing: 'idle',
  rest: 'idle',
  walk: 'walk',
  walking: 'walk',
  run: 'run',
  running: 'run',
  move: 'move',
  moving: 'move',
  fly: 'fly',
  flying: 'fly',
  swim: 'swim',
  swimming: 'swim',
  jump: 'jump',
  hurt: 'hurt',
  hit: 'hurt',
  dead: 'dead',
  death: 'dead',
  die: 'dead',
  fall: 'fall',
  duck: 'duck',
  crouch: 'duck',
  climb: 'climb',
  attack: 'attack',
  slash: 'attack',
  punch: 'attack',
  spin: 'spin',
  rotate: 'spin',
  shoot: 'shoot',
  explode: 'explode',
  explosion: 'explode',
  open: 'open',
  opening: 'open',
};

/** Words that are not part of a subject name. */
const NOISE_WORDS = new Set([
  'frame',
  'frames',
  'anim',
  'animation',
  'animations',
  'sprite',
  'sprites',
  'sequence',
  'default',
  'png',
  'sheet',
  'spritesheet',
  'strip',
]);

/** Folders that say "these pictures are the frames of an animation". */
const ANIM_FOLDER = /^(anim|animations?|frames|sequences?)$/i;
/** Folders that tell nothing about the subject. */
const GENERIC_FOLDERS = new Set([
  'png',
  'pngs',
  'sprites',
  'sprite',
  'images',
  'image',
  'default',
  'export',
  'assets',
  'animations',
  'animation',
  'anim',
  'frames',
]);

/** Lowercase words of a name (camelCase, separators and digits glued to letters are split). */
export function splitWords(text: string): string[] {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const slug = (words: string[]) => words.join('-').replace(/-+/g, '-');

interface NameInfo {
  subject: string;
  action: AnimationAction | null;
}

/** Subject and action of a base name (index / letter already removed). */
function analyseBase(base: string): NameInfo {
  const words = splitWords(base);
  let action: AnimationAction | null = null;
  const rest: string[] = [];
  for (let i = words.length - 1; i >= 0; i--) {
    const a = ACTION_WORDS[words[i]!];
    if (a && action === null) action = a;
    else if (!NOISE_WORDS.has(words[i]!)) rest.unshift(words[i]!);
    // `explosion1` is the explosion itself: the noun stays in the subject.
    if (a && words[i] === 'explosion' && !rest.includes('explosion')) rest.unshift('explosion');
  }
  return { subject: slug(rest), action };
}

/** Action and subject suggested by the folders when the file name has none. */
function analyseFolders(allDirs: string[]): { action: AnimationAction | null; subject: string } {
  const dir = allDirs.filter((d) => !d.startsWith('@atlas:'));
  let action: AnimationAction | null = null;
  let actionAt = -1;
  for (let i = dir.length - 1; i >= Math.max(0, dir.length - 3); i--) {
    const seg = dir[i]!;
    if (ANIM_FOLDER.test(seg)) {
      action ??= 'loop';
      actionAt = i;
      break;
    }
    const w = splitWords(seg);
    const found = [...w].reverse().find((x) => ACTION_WORDS[x]);
    if (found) {
      action = ACTION_WORDS[found]!;
      actionAt = i;
      break;
    }
  }
  for (let i = dir.length - 1; i >= 0; i--) {
    if (i === actionAt) {
      // The folder holds the subject too (`p1_walk`): its non-action words.
      const w = splitWords(dir[i]!).filter((x) => !ACTION_WORDS[x] && !NOISE_WORDS.has(x));
      if (w.length) return { action, subject: slug(w) };
      continue;
    }
    const w = splitWords(dir[i]!);
    if (w.length && !w.every((x) => GENERIC_FOLDERS.has(x))) {
      return { action, subject: slug(w.filter((x) => !NOISE_WORDS.has(x))) };
    }
  }
  return { action, subject: '' };
}

const POSE_SUFFIX: Record<string, AnimationAction> = {
  dead: 'dead',
  death: 'dead',
  hit: 'hurt',
  hurt: 'hurt',
  fall: 'fall',
  attack: 'attack',
  jump: 'jump',
  duck: 'duck',
  rest: 'idle',
  idle: 'idle',
  stand: 'idle',
  climb: 'climb',
  open: 'open',
  spin: 'spin',
  shoot: 'shoot',
};
const PAIR_SUFFIX: Record<string, AnimationAction> = {
  move: 'move',
  fly: 'fly',
  walk: 'walk',
  swim: 'swim',
  run: 'run',
};
const SUFFIX_RE = new RegExp(
  `^(.+?)[_-](${[...Object.keys(PAIR_SUFFIX), ...Object.keys(POSE_SUFFIX)].join('|')})$`,
  'i',
);

// ---------------------------------------------------------------------------------------------
// Grouping
// ---------------------------------------------------------------------------------------------

/** A picture of the pack as listed in the manifest (`path` starts with the library). */
export interface GroupFile {
  path: string;
  width?: number;
  height?: number;
}

/** An atlas: the picture it describes and its sub-pictures. `path` is the atlas file. */
export interface GroupAtlas {
  path: string;
  /** Path of the atlas picture (same form as `GroupFile.path`). */
  image: string;
  frames: AtlasFrame[];
}

/** A sprite sheet without atlas, already cut: one list of rectangles per row of similar poses. */
export interface GroupSheet {
  path: string;
  rows: Rect[][];
}

/**
 * An animation picked by eye in a pack whose pictures are numbered tiles (`tile_0012.png`) that no
 * name rule can group (sources.json `classify.animations`, GB-056).
 */
export interface CuratedAnimation {
  /** Lowercase words joined by dashes, e.g. `monster-teal`. */
  subject: string;
  action: AnimationAction;
  /** Pictures in play order, relative to the pack folder. */
  frames: string[];
  fps?: number;
}

export interface GroupOptions {
  library: string;
  /** Animations picked by hand: they replace a grouped animation with the same id. */
  curated?: CuratedAnimation[];
  kind?: 'sprite' | 'tileset' | 'ui';
  /** Page of the pack. */
  source: string;
  author?: string;
  /** Tags of the pack, copied to every animation. */
  packTags?: string[];
  /** Only pictures under `<library>/<preferredPrefix>/` are loose frames. */
  preferredPrefix?: string;
  sheets?: GroupSheet[];
  /**
   * Interface pack (buttons, key prompts): only numbered frames and atlases are looked at, because
   * `key_a` / `mouse_move` are different icons, not frames.
   */
  interfacePack?: boolean;
}

const MAX_LETTER_FRAMES = 8;
const MAX_LETTER_SIDE = 256;
/** Words of things that come in lettered variants (a, b, c) rather than frames. */
const NOT_ANIMATED_WORDS = new Set([
  'terrain',
  'ramp',
  'ramps',
  'panel',
  'corners',
  'button',
  'joystick',
  'key',
  'keys',
  'keyboard',
]);

/**
 * Frames of one group may differ by this share of the biggest one (trimmed or redrawn frames).
 * Wide when the name gives an action (`spikeman_walk1`), narrow when it does not (`bee_a`, `bee_b`).
 */
const SIZE_TOLERANCE_ACTION = 0.4;
const SIZE_TOLERANCE_PLAIN = 0.15;

/** Effects that are played as a loop; accepted without an action word only from frame 0, 8+ frames. */
const EFFECT_WORDS = new Set([
  'fire',
  'flame',
  'flames',
  'smoke',
  'spark',
  'sparks',
  'sparkle',
  'splash',
  'lightning',
  'magic',
  'bubble',
  'poof',
  'puff',
]);
const MIN_EFFECT_FRAMES = 8;

/**
 * Things that are drawn in a few frames without any action word in the file name (`flagBlue1`,
 * `flagBlue2`; `spikeBall1`, `spikeBall_2`; `sun1`, `sun2`; `gold_1`..`gold_4`; `wingMan1`..`wingMan5`).
 * Names only say "variant" for most numbered groups (cloud1..8, bush1..4, emote_dots1..3), so a
 * numbered group without an action is an animation only when its name is one of these (GB-030).
 * Matched against the words of the name, or two neighbouring words glued (`spike` + `ball`).
 */
const ANIMATED_NAME_WORDS = new Set([
  'flag',
  'torch',
  'sun',
  'spikeball',
  'sawblade',
  'coin',
  'gold',
  'silver',
  'bronze',
  'water',
  'lava',
  'wingman',
]);
/** Such a group is a short loop (a flag waves in 2 frames, a coin spins in 4 to 8). */
const MAX_NAMED_FRAMES = 8;

/** The words of a base name plus every pair of neighbouring words glued together. */
function wordsAndPairs(base: string): string[] {
  const list = splitWords(base);
  return [...list, ...list.slice(1).map((w, i) => list[i]! + w)];
}

interface Item {
  /** Folder segments (inside the library for loose files, atlas scope for atlas frames). */
  dir: string[];
  stem: string;
  w: number;
  h: number;
  frame: AnimationFrame;
  atlas: boolean;
}

interface Draft {
  subject: string;
  action: AnimationAction;
  origin: AnimationOrigin;
  items: Item[];
  loose: boolean;
}

const similarSize = (items: Item[], tolerance: number) => {
  const maxW = Math.max(...items.map((i) => i.w));
  const maxH = Math.max(...items.map((i) => i.h));
  return items.every((i) => maxW - i.w <= maxW * tolerance && maxH - i.h <= maxH * tolerance);
};

/** Longest sides within `tolerance` of the biggest one: a spinning coin gets narrow, not short. */
const similarLongSide = (items: Item[], tolerance: number) => {
  const sides = items.map((i) => Math.max(i.w, i.h));
  const max = Math.max(...sides);
  return sides.every((s) => max - s <= max * tolerance);
};

const lastSegment = (stem: string) => stem.split('/').pop() ?? stem;

/** Numbered frames (`walk1`, `walk_01`, `Walk (1)`, `frame-0`) when the name or folder says action. */
function numberedDrafts(items: Item[]): { drafts: Draft[]; used: Set<Item> } {
  const groups = new Map<string, { base: string; items: { item: Item; n: number }[] }>();
  for (const item of items) {
    const m = /^(.*?)[\s_.-]*\(?\s*(\d{1,4})\s*\)?$/.exec(item.stem);
    if (!m) continue;
    const key = `${item.dir.join('/')}|${m[1]!.toLowerCase()}`;
    const g = groups.get(key) ?? { base: m[1]!, items: [] };
    g.items.push({ item, n: Number(m[2]) });
    groups.set(key, g);
  }
  const drafts: Draft[] = [];
  const used = new Set<Item>();
  for (const g of groups.values()) {
    if (g.items.length < 2 || g.items.length > MAX_ANIMATION_FRAMES) continue;
    g.items.sort((a, b) => a.n - b.n);
    const first = g.items[0]!.n;
    if (first > 1) continue;
    if (!g.items.every((e, i) => e.n === first + i)) continue;
    const list = g.items.map((e) => e.item);
    const info = analyseBase(g.base);
    const folder = analyseFolders(list[0]!.dir);
    let action = info.action ?? folder.action;
    let named = false;
    // An effect numbered from 0 with many frames (`fire00`..`fire19`) is an animation too.
    if (
      !action &&
      first === 0 &&
      list.length >= MIN_EFFECT_FRAMES &&
      splitWords(g.base).some((w) => EFFECT_WORDS.has(w))
    ) {
      action = 'loop';
    }
    // `flagBlue1`, `flagBlue2`: no action word, but the name is that of something that moves.
    if (
      !action &&
      list.length <= MAX_NAMED_FRAMES &&
      wordsAndPairs(g.base).some((w) => ANIMATED_NAME_WORDS.has(w))
    ) {
      action = 'loop';
      named = true;
    }
    // Variants (cloud1..8, bush1..4, emote_dots1..3) have no action word: never an animation.
    if (!action) continue;
    if (!(named ? similarLongSide : similarSize)(list, SIZE_TOLERANCE_ACTION)) continue;
    const subject = info.subject || folder.subject || 'sprite';
    drafts.push({ subject, action, origin: 'sequence', items: list, loose: !list[0]!.atlas });
    for (const i of list) used.add(i);
  }
  return { drafts, used };
}

/** Letter frames (`bee_a`, `bee_b`...) and `base` + `base_move` pairs. */
function letterAndPairDrafts(
  items: Item[],
  enabled: boolean,
): { drafts: Draft[]; poses: Map<string, Draft[]> } {
  const drafts: Draft[] = [];
  const poses = new Map<string, Draft[]>();
  const byKey = new Map<string, Item>();
  for (const i of items) byKey.set(`${i.dir.join('/')}|${i.stem.toLowerCase()}`, i);

  const letters = new Map<string, { base: string; items: { item: Item; c: number }[] }>();
  for (const item of items) {
    const m = /^(.+?)[_-]([a-z])$/.exec(item.stem);
    if (!m) continue;
    const key = `${item.dir.join('/')}|${m[1]!.toLowerCase()}`;
    const g = letters.get(key) ?? { base: m[1]!, items: [] };
    g.items.push({ item, c: m[2]!.charCodeAt(0) - 97 });
    letters.set(key, g);
  }
  for (const g of enabled ? letters.values() : []) {
    if (g.items.length < 2 || g.items.length > MAX_LETTER_FRAMES) continue;
    g.items.sort((a, b) => a.c - b.c);
    if (!g.items.every((e, i) => e.c === i)) continue;
    const list = g.items.map((e) => e.item);
    // Letters are also used for variants of tiles, panels, light masks...: HD textures and
    // structural words are not animations.
    if (list.some((i) => Math.max(i.w, i.h) > MAX_LETTER_SIDE)) continue;
    const info = analyseBase(g.base);
    if (!info.subject) continue;
    if (!info.action && splitWords(g.base).some((w) => NOT_ANIMATED_WORDS.has(w))) continue;
    if (!similarSize(list, info.action ? SIZE_TOLERANCE_ACTION : SIZE_TOLERANCE_PLAIN)) continue;
    drafts.push({
      subject: info.subject,
      action: info.action ?? 'move',
      origin: 'letters',
      items: list,
      loose: !list[0]!.atlas,
    });
  }

  for (const item of enabled ? items : []) {
    const m = SUFFIX_RE.exec(item.stem);
    if (!m) continue;
    const word = m[2]!.toLowerCase();
    const subject = slug(splitWords(m[1]!).filter((w) => !NOISE_WORDS.has(w)));
    if (!subject) continue;
    const pair = PAIR_SUFFIX[word];
    if (pair) {
      const base = byKey.get(`${item.dir.join('/')}|${m[1]!.toLowerCase()}`);
      if (base && similarSize([base, item], SIZE_TOLERANCE_ACTION)) {
        drafts.push({
          subject,
          action: pair,
          origin: 'pair',
          items: [base, item],
          loose: !item.atlas,
        });
      }
      continue;
    }
    const pose = POSE_SUFFIX[word];
    if (pose) {
      const list = poses.get(subject) ?? [];
      list.push({ subject, action: pose, origin: 'pair', items: [item], loose: !item.atlas });
      poses.set(subject, list);
    }
  }
  return { drafts, poses };
}

const isDoubleSize = (segments: string[], stem: string) =>
  segments.some((s) => /^(retina|double|2x|@2x)/i.test(s)) || /@2x$/i.test(stem);

/**
 * Finds the animations of one pack: numbered frames, letter frames, pairs, atlases and (already
 * cut) sheets. Conservative: when in doubt nothing is grouped, the pictures stay usable one by
 * one. Loose pictures win over the same names inside an atlas. Returns entries sorted by id.
 */
export function groupAnimations(
  files: readonly GroupFile[],
  atlases: readonly GroupAtlas[],
  opts: GroupOptions,
): AnimationEntry[] {
  const lib = opts.library;
  const drafts: Draft[] = [];
  const poseLists = new Map<string, Draft[]>();
  const addPoses = (p: Map<string, Draft[]>) => {
    for (const [k, v] of p) poseLists.set(k, [...(poseLists.get(k) ?? []), ...v]);
  };

  // --- loose pictures ---
  const loose: Item[] = [];
  const prefix = opts.preferredPrefix ? `${lib}/${opts.preferredPrefix}/` : null;
  for (const f of files) {
    if (!f.width || !f.height) continue;
    if (prefix && !f.path.startsWith(prefix)) continue;
    const segs = f.path.split('/').slice(1);
    const name = segs.pop() ?? '';
    const stem = name.replace(/\.[^.]+$/, '');
    if (isDoubleSize(segs, stem)) continue;
    loose.push({
      dir: segs,
      stem,
      w: f.width,
      h: f.height,
      frame: { path: f.path },
      atlas: false,
    });
  }
  const analyse = (items: Item[]) => {
    // Group keys include the directory: items of several folders can be analysed together.
    const numbered = numberedDrafts(items);
    drafts.push(...numbered.drafts);
    const rest = items.filter((i) => !numbered.used.has(i));
    const lp = letterAndPairDrafts(rest, opts.interfacePack !== true);
    drafts.push(...lp.drafts);
    addPoses(lp.poses);
  };
  analyse(loose);

  // --- atlases ---
  for (const atlas of atlases) {
    const segs = atlas.image.split('/').slice(1);
    segs.pop();
    if (isDoubleSize(segs, '') || /(^|[-_ .])(double|retina|2x|@2x)([-_ .]|$)/i.test(atlas.path)) {
      continue;
    }
    const items: Item[] = [];
    for (const f of atlas.frames) {
      const parts = f.name.replace(/\\/g, '/').split('/');
      const stem = lastSegment(parts.pop() ?? '').replace(/\.(png|jpe?g|webp|gif)$/i, '');
      if (!stem) continue;
      const frame: AnimationFrame = {
        path: atlas.image,
        x: f.x,
        y: f.y,
        w: f.w,
        h: f.h,
        ...(f.ox !== undefined && f.oy !== undefined ? { ox: f.ox, oy: f.oy } : {}),
      };
      items.push({
        dir: [`@atlas:${atlas.path}`, ...parts],
        stem,
        w: f.sw ?? f.w,
        h: f.sh ?? f.h,
        frame,
        atlas: true,
      });
    }
    analyse(items);
  }

  // --- sheets without atlas ---
  const sheetDrafts: { subject: string; action: AnimationAction; rects: Rect[]; path: string }[] =
    [];
  for (const sheet of opts.sheets ?? []) {
    const name = (sheet.path.split('/').pop() ?? '').replace(/\.[^.]+$/, '');
    const info = analyseBase(name);
    const rows = sheet.rows.filter((r) => r.length >= 2 && r.length <= MAX_ANIMATION_FRAMES);
    rows.forEach((rects, i) => {
      const folder = analyseFolders(sheet.path.split('/').slice(1, -1));
      const base = info.subject || folder.subject || 'sprite';
      sheetDrafts.push({
        subject: rows.length > 1 ? `${base}-${i + 1}` : base,
        action: info.action ?? 'loop',
        rects,
        path: sheet.path,
      });
    });
  }

  // --- poses of animated subjects become 1-frame entries ---
  const animated = new Set(drafts.map((d) => d.subject));
  for (const s of sheetDrafts) animated.add(s.subject);
  for (const [subject, list] of poseLists) {
    if (!animated.has(subject)) continue;
    for (const d of list) drafts.push(d);
  }

  // --- build entries (loose first, then atlas, then sheets; first id wins) ---
  const make = (
    subject: string,
    action: AnimationAction,
    origin: AnimationOrigin,
    image: string,
    frames: AnimationFrame[],
    sizes: { w: number; h: number }[],
  ): AnimationEntry => {
    const tags = new Set<string>([
      ...(opts.packTags ?? []).map((t) => t.toLowerCase()),
      ...subject.split('-'),
      action,
      'animation',
    ]);
    return {
      id: `${lib}/anim/${subject}-${action}`,
      library: lib,
      subject,
      action,
      kind: opts.kind ?? 'sprite',
      origin,
      image,
      frames,
      width: Math.max(...sizes.map((s) => s.w)),
      height: Math.max(...sizes.map((s) => s.h)),
      fps: DEFAULT_FPS[action],
      loop: frames.length > 1 && !NON_LOOPING_ACTIONS.includes(action),
      tags: [...tags].slice(0, 16),
      license: 'CC0',
      source: opts.source,
      ...(opts.author ? { author: opts.author } : {}),
    };
  };
  const out = new Map<string, AnimationEntry>();
  const ordered = [...drafts].sort((a, b) => Number(b.loose) - Number(a.loose));
  for (const d of ordered) {
    if (d.items.length > MAX_ANIMATION_FRAMES) continue;
    const entry = make(
      d.subject,
      d.action,
      d.items[0]!.atlas ? 'atlas' : d.origin,
      d.items[0]!.frame.path,
      d.items.map((i) => i.frame),
      d.items.map((i) => ({ w: i.w, h: i.h })),
    );
    if (!out.has(entry.id)) out.set(entry.id, entry);
  }
  for (const s of sheetDrafts) {
    const entry = make(
      s.subject,
      s.action,
      'sheet',
      s.path,
      s.rects.map((r) => ({ path: s.path, x: r.x, y: r.y, w: r.w, h: r.h })),
      s.rects,
    );
    if (!out.has(entry.id)) out.set(entry.id, entry);
  }
  // --- animations picked by hand (a missing or empty picture drops the whole animation) ---
  const bySize = new Map(files.map((f) => [f.path, f]));
  for (const c of opts.curated ?? []) {
    const found = c.frames.map((rel) => bySize.get(`${lib}/${rel}`));
    if (found.length < 1 || found.some((f) => !f?.width || !f.height)) continue;
    const list = found as Required<GroupFile>[];
    const entry = make(
      c.subject,
      c.action,
      'sequence',
      list[0]!.path,
      list.map((f) => ({ path: f.path })),
      list.map((f) => ({ w: f.width, h: f.height })),
    );
    out.set(entry.id, c.fps ? { ...entry, fps: c.fps } : entry);
  }
  return [...out.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** Names that make a picture a sprite sheet candidate. */
const SHEET_WORDS = new Set(['sheet', 'spritesheet', 'strip', 'anim', 'animation', 'animations']);
/** Pictures that are never animation strips (their wide shape is a tile row or a backdrop). */
const NOT_SHEET_WORDS = new Set([
  'tile',
  'tiles',
  'tilemap',
  'tileset',
  'tilesheet',
  'background',
  'backgrounds',
  'bg',
  'sky',
  'ground',
  'hud',
  'ui',
  'button',
  'buttons',
  'bar',
  'font',
  'preview',
  'sample',
  'logo',
  'title',
]);
export const MAX_SHEET_SIDE = 2048;

/**
 * True when a picture may be a sprite sheet without atlas, worth reading its pixels: its name says
 * sheet / strip / anim, or its width is an exact multiple (2 to 16) of its height. Pure and
 * cheap; `hasAtlas` says that an atlas already describes the picture.
 */
export function isSheetCandidate(
  file: GroupFile,
  ctx: { packKind?: string; hasAtlas?: boolean } = {},
): boolean {
  const { width: w, height: h } = file;
  if (!w || !h || ctx.hasAtlas || ctx.packKind === 'tileset') return false;
  if (w > MAX_SHEET_SIDE || h > MAX_SHEET_SIDE || h < 8) return false;
  const segs = file.path.split('/').slice(1);
  const name = (segs.pop() ?? '').replace(/\.[^.]+$/, '');
  if (isDoubleSize(segs, name)) return false;
  const words = [...segs.flatMap(splitWords), ...splitWords(name)];
  if (words.some((x) => NOT_SHEET_WORDS.has(x))) return false;
  if (splitWords(name).some((x) => SHEET_WORDS.has(x))) return w > h;
  return w % h === 0 && w / h >= 2 && w / h <= 16 && h <= 256;
}

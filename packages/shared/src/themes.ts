import { z } from 'zod';

/**
 * Styles, themes and the asset-pack index (GB-022). `data/assets/packs.json` describes each pack
 * (style, themes, view, resolution, contents, compatibilities); a theme is a (dimension, style,
 * theme id) triple backed by one or more packs.
 *
 * LEAF MODULE: only `zod` may be imported here (plus `import type`), because assets-tools loads
 * this file directly with plain Node (type stripping). A node test guards this.
 */

/** Visual styles of the wizard. The first three are 2D, the last two are 3D. */
export const STYLE_IDS = ['pixel-art', 'cartoon', 'hand-drawn', 'low-poly', 'cartoon-3d'] as const;
export type StyleId = (typeof STYLE_IDS)[number];
export const StyleIdSchema = z.enum(STYLE_IDS);

/** Dimension a style belongs to. */
export function styleDimension(style: StyleId): '2d' | '3d' {
  return style === 'low-poly' || style === 'cartoon-3d' ? '3d' : '2d';
}

/**
 * Closed catalogue of themes. Packs are classified INTO these ids (by names, then by vision);
 * a theme name is never generated text. To add one: an id here, i18n keys
 * `wizard:theme.choices.<id>.label|explain` (FR + EN) and keywords in assets-tools pack-names.
 */
export const THEME_IDS = [
  'grassland',
  'forest',
  'dungeon',
  'castle',
  'town',
  'city',
  'farm',
  'space',
  'ocean',
  'pirates',
  'desert',
  'winter',
  'candy',
  'industrial',
  'scifi',
  'spooky',
  'food',
  'racing',
  'animals',
  'abstract',
] as const;
export type ThemeId = (typeof THEME_IDS)[number];
export const ThemeIdSchema = z.enum(THEME_IDS);

/** How a pack is seen. `ui` never counts for compatibility. */
export const PACK_VIEWS = ['side', 'topdown', '3d', 'ui'] as const;
export type PackView = (typeof PACK_VIEWS)[number];

export const PACK_CONTENTS = [
  'characters',
  'enemies',
  'tiles',
  'items',
  'backgrounds',
  'effects',
  'vehicles',
  'props',
  'ui',
] as const;
export type PackContent = (typeof PACK_CONTENTS)[number];

/**
 * `theme`: a pack that can make a theme on its own. `support`: items / effects / backgrounds
 * that fit any theme of their style. `ui`, `audio`, `font`: never part of a theme.
 */
export const PACK_ROLES = ['theme', 'support', 'ui', 'audio', 'font'] as const;
export type PackRole = (typeof PACK_ROLES)[number];

export const PACK_RESOLUTIONS = ['tiny', 'small', 'medium', 'large'] as const;
export type PackResolution = (typeof PACK_RESOLUTIONS)[number];

export const PACK_KINDS = [
  'sprite',
  'tileset',
  'model',
  'sound',
  'music',
  'ui',
  'font',
  'mixed',
] as const;

const PackClassificationSchema = z.object({
  source: z.enum(['names', 'vision', 'override']),
  /** 0..1. */
  confidence: z.number().min(0).max(1),
  /** Flagged for review: the pack is not offered as a theme nor used for compatibility. */
  uncertain: z.boolean(),
  reasons: z.array(z.string()),
});
export type PackClassification = z.infer<typeof PackClassificationSchema>;

export const PackEntrySchema = z.object({
  /** Library folder = sources.json id. */
  id: z.string().min(1),
  name: z.string().min(1),
  author: z.string().optional(),
  page: z.string(),
  kind: z.enum(PACK_KINDS),
  /** Manifest entries of the pack. */
  entries: z.number().int().min(0),
  /** Animations found in the pack (`animations.json`, GB-022 step C). */
  animations: z.number().int().min(0).optional(),
  /** SHA-256 of the sorted source archive hashes: cache key of the vision pass. */
  checksum: z.string(),
  role: z.enum(PACK_ROLES),
  dimension: z.enum(['2d', '3d']).nullable(),
  styles: z.array(StyleIdSchema),
  /** Style variants living in one pack (e.g. PNG/Pixel and PNG/Vector). */
  variants: z.array(z.object({ style: StyleIdSchema, pathPrefix: z.string() })).optional(),
  themes: z.array(ThemeIdSchema).max(3),
  views: z.array(z.enum(PACK_VIEWS)),
  tileSize: z.number().int().positive().optional(),
  /**
   * Plain ground tiles picked by eye (sources.json `classify.groundTiles`), as paths relative to
   * the assets folder: for packs whose tiles are numbered, so no file name says which is ground.
   */
  groundTiles: z.array(z.string().min(1)).max(6).optional(),
  resolution: z.enum(PACK_RESOLUTIONS).nullable(),
  /** Folder to prefer when the pack ships Default / Retina / Double versions. */
  preferredPrefix: z.string().optional(),
  contents: z.array(z.enum(PACK_CONTENTS)),
  /** 3D: model formats found in the pack, e.g. ["glb"] or ["fbx"]. */
  formats: z.array(z.string()).optional(),
  /** False: nothing a game can load (e.g. FBX-only 3D). */
  usable: z.boolean(),
  classification: PackClassificationSchema,
  /** Other pack ids that mix well with this one (symmetric). */
  compatible: z.array(z.string()),
});
export type PackEntry = z.infer<typeof PackEntrySchema>;

export const ThemeEntrySchema = z.object({
  id: ThemeIdSchema,
  dimension: z.enum(['2d', '3d']),
  style: StyleIdSchema,
  views: z.array(z.enum(PACK_VIEWS)),
  /** Pack with the most theme content (characters / enemies / tiles). */
  mainPack: z.string(),
  /** Packs classified in this theme for this style. */
  packs: z.array(z.string()),
  /** Compatible packs outside the theme, support packs first. */
  compatiblePacks: z.array(z.string()),
});
export type ThemeEntry = z.infer<typeof ThemeEntrySchema>;

export const PackIndexSchema = z.object({
  version: z.literal(2),
  generatedAt: z.iso.datetime(),
  packs: z.array(PackEntrySchema),
  themes: z.array(ThemeEntrySchema),
});
export type PackIndex = z.infer<typeof PackIndexSchema>;

// ---------------------------------------------------------------------------------------------
// Theme choices of the wizard (GB-022 step E)
// ---------------------------------------------------------------------------------------------

/** Wizard-only theme id: the companion draws everything in code (no pack behind it). */
export const INVENTED_THEME_ID = 'invented';

const PreviewPathSchema = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith('/') && !p.split('/').includes('..'), 'unsafe path');

/** A rectangle of a sheet, in pixels (GB-064). */
const SpriteRectSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
});

/** A small animated (or still) sprite of a theme scene: pictures of the library, in play order. */
export const ThemeSpriteSchema = z.object({
  /** Paths relative to /assets/. One path = a still picture. */
  frames: z.array(PreviewPathSchema).min(1).max(32),
  /**
   * Rectangle of each frame when the frames are parts of a sheet (GB-064; same length as
   * `frames`, which then repeat the path of the sheet).
   */
  rects: z.array(SpriteRectSchema).max(32).optional(),
  /** Opaque background colour (`#rrggbb`) of the sheet, drawn transparent. */
  keyColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  fps: z.number().positive().max(60),
});
export type ThemeSprite = z.infer<typeof ThemeSpriteSchema>;

/**
 * What the live scene of a theme card draws (computed by the server from the theme packs).
 * 2D: a background, repeating ground tiles, the actor walking across, an enemy coming the other
 * way, items bobbing in the air and scenery standing on the ground (GB-048).
 * 3D: pictures of the packs (their preview renders) shown one after the other.
 */
export const THEME_LAYOUTS = ['side', 'topdown', 'arcade'] as const;

export type ThemeLayout = (typeof THEME_LAYOUTS)[number];

/** Genres seen from the side / from above (same lists as GENRE_VIEWS; this module stays a leaf). */
const SIDE_GENRES: ReadonlySet<string> = new Set(['platformer', 'side-race']);
const TOPDOWN_GENRES: ReadonlySet<string> = new Set([
  'topdown-adventure',
  'maze',
  'topdown-shooter',
]);

/**
 * Scene of a 2D theme card for a genre (GB-054): a platformer shows a side view, a top-down
 * adventure a floor seen from above, an arcade game a brick wall with a paddle. Without a genre
 * ("Autre idée", or a project that has not chosen yet) the first view the theme has is used.
 * A theme that lacks the view the genre needs falls back on its own first 2D view.
 */
export function themeLayoutFor(
  genre: string | undefined,
  views: readonly (typeof PACK_VIEWS)[number][],
  view?: 'side' | 'topdown' | '3d',
): ThemeLayout {
  if (genre === 'arcade') return 'arcade';
  const own: ThemeLayout[] = views.filter(
    (v): v is 'side' | 'topdown' => v === 'side' || v === 'topdown',
  );
  // The genre decides, then the view the child chose ("Autre idée", GB-110).
  const wanted: ThemeLayout | undefined =
    genre && SIDE_GENRES.has(genre)
      ? 'side'
      : genre && TOPDOWN_GENRES.has(genre)
        ? 'topdown'
        : view === 'side' || view === 'topdown'
          ? view
          : undefined;
  if (wanted && own.includes(wanted)) return wanted;
  if (own.includes('side')) return 'side';
  return own[0] ?? 'side';
}

export const ThemePreviewSchema = z.object({
  kind: z.enum(['2d', '3d']),
  /**
   * What the scene shows (2D): `side` (a strip of ground, a backdrop), `topdown` (the floor seen
   * from above) or `arcade` (bricks, ball and paddle). Absent: drawn from the theme `views`.
   */
  layout: z.enum(THEME_LAYOUTS).optional(),
  /** Draw without smoothing (tiny and small resolutions). */
  pixelated: z.boolean(),
  tileSize: z.number().int().positive().optional(),
  background: PreviewPathSchema.optional(),
  ground: z.array(PreviewPathSchema).max(6).default([]),
  actor: ThemeSpriteSchema.optional(),
  enemy: ThemeSpriteSchema.optional(),
  /** Collectibles (coin, gem), the first one is the main one. */
  items: z.array(ThemeSpriteSchema).max(2).default([]),
  /** Scenery standing on the ground (trees, crops, crates...). */
  decor: z.array(ThemeSpriteSchema).max(3).default([]),
  pictures: z.array(PreviewPathSchema).max(6).default([]),
});
export type ThemePreview = z.infer<typeof ThemePreviewSchema>;

/** One card of the theme step: a theme of the (dimension, style) of the project, with its scene. */
export const ThemeChoiceSchema = z.object({
  id: ThemeIdSchema,
  dimension: z.enum(['2d', '3d']),
  style: StyleIdSchema,
  views: z.array(z.enum(PACK_VIEWS)),
  mainPack: z.string(),
  packs: z.array(z.string()),
  preview: ThemePreviewSchema,
});
export type ThemeChoice = z.infer<typeof ThemeChoiceSchema>;

// ---------------------------------------------------------------------------------------------
// Compatibility and themes (pure)
// ---------------------------------------------------------------------------------------------

const GLTF_FORMATS = new Set(['glb', 'gltf']);

/** True when a pack may take part in themes and compatibility. */
function eligible(p: PackEntry): boolean {
  return p.usable && !p.classification.uncertain && (p.role === 'theme' || p.role === 'support');
}

function adjacent(a: PackResolution | null, b: PackResolution | null): boolean {
  if (a === null || b === null) return true;
  return Math.abs(PACK_RESOLUTIONS.indexOf(a) - PACK_RESOLUTIONS.indexOf(b)) <= 1;
}

/** Views that count for compatibility (`ui` never does). */
function playViews(p: PackEntry): PackView[] {
  return p.views.filter((v) => v !== 'ui');
}

/**
 * Pairwise rule (symmetric): both usable and not uncertain, same dimension, a common style, a
 * common view (a support pack without a view matches any view of its style), resolution buckets
 * equal or adjacent and, for 3D, both loadable as glTF.
 */
export function packsCompatible(a: PackEntry, b: PackEntry): boolean {
  if (a.id === b.id || !eligible(a) || !eligible(b)) return false;
  if (a.dimension === null || a.dimension !== b.dimension) return false;
  if (!a.styles.some((s) => b.styles.includes(s))) return false;
  const va = playViews(a);
  const vb = playViews(b);
  const open = (p: PackEntry, v: PackView[]) => p.role === 'support' && v.length === 0;
  if (!open(a, va) && !open(b, vb) && !va.some((v) => vb.includes(v))) return false;
  if (!adjacent(a.resolution, b.resolution)) return false;
  if (a.dimension === '3d') {
    const loadable = (p: PackEntry) => (p.formats ?? []).some((f) => GLTF_FORMATS.has(f));
    if (!loadable(a) || !loadable(b)) return false;
  }
  return true;
}

/** Fills `compatible` of every pack (sorted ids). Returns new entries; the input is untouched. */
export function computeCompatibility(packs: readonly PackEntry[]): PackEntry[] {
  return packs.map((p) => ({
    ...p,
    compatible: packs
      .filter((o) => packsCompatible(p, o))
      .map((o) => o.id)
      .sort(),
  }));
}

/** Amount of theme content (characters / enemies / tiles) of a pack: picks the main pack. */
function themeWeight(p: PackEntry): number {
  const core = p.contents.filter((c) => c === 'characters' || c === 'enemies' || c === 'tiles');
  return core.length * 1_000_000 + p.entries;
}

/**
 * Themes available for each (dimension, style, theme id): at least one usable, certain `theme`
 * pack carries it. `packs` must already have `compatible` filled (see computeCompatibility).
 * A cartoon 3D pack also carries its themes in `low-poly` (GB-131), after the native packs.
 */
export function buildThemes(packs: readonly PackEntry[]): ThemeEntry[] {
  const byId = new Map(packs.map((p) => [p.id, p]));
  const groups = new Map<
    string,
    { id: ThemeId; style: StyleId; packs: PackEntry[]; borrowed: Set<string> }
  >();
  const add = (style: StyleId, id: ThemeId, p: PackEntry, borrowed: boolean) => {
    const key = `${style}/${id}`;
    const g = groups.get(key) ?? { id, style, packs: [], borrowed: new Set<string>() };
    g.packs.push(p);
    if (borrowed) g.borrowed.add(p.id);
    groups.set(key, g);
  };
  for (const p of packs) {
    if (p.role !== 'theme' || !eligible(p) || p.dimension === null) continue;
    for (const style of p.styles) for (const id of p.themes) add(style, id, p, false);
    // GB-131: a cartoon 3D kit is low-poly too (its models are faceted, flat-coloured), so it
    // gives low-poly a world for every theme it covers; the native low-poly packs stay first.
    if (p.dimension === '3d' && p.styles.includes('cartoon-3d') && !p.styles.includes('low-poly'))
      for (const id of p.themes) add('low-poly', id, p, true);
  }
  const themes: ThemeEntry[] = [];
  for (const g of groups.values()) {
    const ranked = [...g.packs].sort(
      (a, b) =>
        Number(g.borrowed.has(a.id)) - Number(g.borrowed.has(b.id)) ||
        themeWeight(b) - themeWeight(a) ||
        a.id.localeCompare(b.id),
    );
    const inTheme = new Set(g.packs.map((p) => p.id));
    const compat = new Set<string>();
    for (const p of g.packs) for (const c of p.compatible) if (!inTheme.has(c)) compat.add(c);
    const compatiblePacks = [...compat].sort((a, b) => {
      const sa = byId.get(a)?.role === 'support' ? 0 : 1;
      const sb = byId.get(b)?.role === 'support' ? 0 : 1;
      return sa - sb || a.localeCompare(b);
    });
    const views = [...new Set(g.packs.flatMap(playViews))].sort(
      (a, b) => PACK_VIEWS.indexOf(a) - PACK_VIEWS.indexOf(b),
    );
    themes.push({
      id: g.id,
      dimension: styleDimension(g.style),
      style: g.style,
      views,
      mainPack: ranked[0]!.id,
      packs: ranked.map((p) => p.id),
      compatiblePacks,
    });
  }
  return themes.sort(
    (a, b) =>
      STYLE_IDS.indexOf(a.style) - STYLE_IDS.indexOf(b.style) ||
      THEME_IDS.indexOf(a.id) - THEME_IDS.indexOf(b.id),
  );
}

// ---------------------------------------------------------------------------------------------
// Vision pass (step B): what Claude saw on a sample sheet of the pack
// ---------------------------------------------------------------------------------------------

/** Confidence under which a vision answer is not trusted (the pack is flagged uncertain). */
export const VISION_MIN_CONFIDENCE = 0.6;

const keepKnown = <T extends string>(ids: readonly T[]) => {
  return (values: string[]): T[] => {
    const known = new Set<string>(ids);
    return [...new Set(values.map((v) => v.trim().toLowerCase()))].filter((v): v is T =>
      known.has(v),
    );
  };
};

/**
 * What the model answers about a pack. Lenient on purpose: unknown ids are dropped, the
 * confidence is clamped to 0..1, nothing else is trusted.
 */
export const PackVisionResultSchema = z.object({
  styles: z.array(z.string()).default([]).transform(keepKnown(STYLE_IDS)),
  themes: z.array(z.string()).default([]).transform(keepKnown(THEME_IDS)),
  views: z.array(z.string()).default([]).transform(keepKnown(PACK_VIEWS)),
  contents: z.array(z.string()).default([]).transform(keepKnown(PACK_CONTENTS)),
  resolution: z
    .string()
    .nullish()
    .transform((v) => PACK_RESOLUTIONS.find((r) => r === v?.trim().toLowerCase()) ?? null),
  confidence: z
    .number()
    .transform((n) => Math.min(1, Math.max(0, n)))
    .catch(0),
  notes: z
    .string()
    .optional()
    .transform((v) => v?.slice(0, 300)),
});
export type PackVisionResult = z.infer<typeof PackVisionResultSchema>;

/** Outcome of the vision pass for one pack. */
export type VisionOutcome =
  | { status: 'ok'; result: PackVisionResult }
  /** Nothing to show the model (no usable picture). */
  | { status: 'no-sample' }
  /** The model failed or answered garbage on every attempt. */
  | { status: 'failed' };

const overlaps = (a: readonly string[], b: readonly string[]) => a.some((x) => b.includes(x));
const playOnly = (views: readonly PackView[]) => views.filter((v) => v !== 'ui');

function addReason(reasons: readonly string[], reason: string): string[] {
  return reasons.includes(reason) ? [...reasons] : [...reasons, reason];
}

/**
 * Merges the vision answer into the names pass (pure). `override` entries (sources.json
 * `classify`) win over both and are returned unchanged. With a confident answer (>= 0.6) vision
 * replaces styles, themes (theme packs only), views and contents; it flags the pack uncertain when
 * it contradicts the names on the style or the view, or when it is not confident. A pack that
 * could not be looked at (`no-sample`) or analysed (`failed`) keeps its names classification and
 * only gets a reason. Compatibility and themes must be recomputed afterwards.
 */
export function mergeVision(names: PackEntry, outcome: VisionOutcome): PackEntry {
  const c = names.classification;
  if (c.source === 'override') return names;
  if (outcome.status !== 'ok') {
    const reason = outcome.status === 'failed' ? 'vision-failed' : 'no-sample';
    return { ...names, classification: { ...c, reasons: addReason(c.reasons, reason) } };
  }
  const v = outcome.result;
  const confident = v.confidence >= VISION_MIN_CONFIDENCE;
  // The names pass flags (no style / view / theme) are settled again from the vision answer.
  const stale = new Set(['no-style', 'no-view', 'no-theme']);
  let reasons = addReason(
    c.reasons.filter((r) => !r.startsWith('vision') && !stale.has(r)),
    'vision',
  );
  if (!confident) {
    return {
      ...names,
      classification: {
        source: 'vision',
        confidence: v.confidence,
        uncertain: true,
        reasons: addReason(
          addReason(
            c.reasons.filter((r) => !r.startsWith('vision')),
            'vision',
          ),
          'vision-low-confidence',
        ),
      },
    };
  }
  let uncertain = false;
  const dimension = names.dimension;
  const visionStyles = v.styles.filter(
    (s) => dimension === null || styleDimension(s) === dimension,
  );
  let styles = names.styles;
  if (visionStyles.length) {
    if (names.styles.length && !overlaps(names.styles, visionStyles)) {
      uncertain = true;
      reasons = addReason(reasons, 'style-mismatch');
    }
    // Style variants living in one pack (PNG/Pixel, PNG/Vector) are kept as the names saw them.
    if (!names.variants?.length) styles = visionStyles;
  }
  let views = names.views;
  if (v.views.length) {
    const before = playOnly(names.views);
    const after = playOnly(v.views);
    if (before.length && after.length && !overlaps(before, after)) {
      uncertain = true;
      reasons = addReason(reasons, 'view-mismatch');
    }
    views = v.views;
  }
  const themes = names.role === 'theme' && v.themes.length ? v.themes.slice(0, 3) : names.themes;
  if (!styles.length) {
    uncertain = true;
    reasons = addReason(reasons, 'no-style');
  }
  if (names.role === 'theme' && !themes.length) {
    uncertain = true;
    reasons = addReason(reasons, 'no-theme');
  }
  if (names.role === 'theme' && names.dimension !== null && !playOnly(views).length) {
    uncertain = true;
    reasons = addReason(reasons, 'no-view');
  }
  return {
    ...names,
    styles,
    themes,
    views,
    contents: v.contents.length ? v.contents : names.contents,
    resolution: names.resolution ?? v.resolution,
    classification: { source: 'vision', confidence: v.confidence, uncertain, reasons },
  };
}

/**
 * The names index refined by the vision outcomes (by pack id): `mergeVision` on every pack, then
 * compatibility and themes again. Packs without an outcome keep their names classification.
 */
export function mergePackVision(
  index: PackIndex,
  outcomes: ReadonlyMap<string, VisionOutcome>,
): PackIndex {
  const merged = index.packs.map((p) => {
    const outcome = outcomes.get(p.id);
    return outcome ? mergeVision(p, outcome) : p;
  });
  return buildPackIndex(merged, index.generatedAt);
}

/** Convenience: compatibility, then themes. */
export function buildPackIndex(packs: readonly PackEntry[], generatedAt: string): PackIndex {
  const filled = computeCompatibility(packs);
  return { version: 2, generatedAt, packs: filled, themes: buildThemes(filled) };
}

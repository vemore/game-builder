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
 */
export function buildThemes(packs: readonly PackEntry[]): ThemeEntry[] {
  const byId = new Map(packs.map((p) => [p.id, p]));
  const groups = new Map<string, { id: ThemeId; style: StyleId; packs: PackEntry[] }>();
  for (const p of packs) {
    if (p.role !== 'theme' || !eligible(p) || p.dimension === null) continue;
    for (const style of p.styles) {
      for (const id of p.themes) {
        const key = `${style}/${id}`;
        const g = groups.get(key) ?? { id, style, packs: [] };
        g.packs.push(p);
        groups.set(key, g);
      }
    }
  }
  const themes: ThemeEntry[] = [];
  for (const g of groups.values()) {
    const ranked = [...g.packs].sort(
      (a, b) => themeWeight(b) - themeWeight(a) || a.id.localeCompare(b.id),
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

/** Convenience: compatibility, then themes. */
export function buildPackIndex(packs: readonly PackEntry[], generatedAt: string): PackIndex {
  const filled = computeCompatibility(packs);
  return { version: 2, generatedAt, packs: filled, themes: buildThemes(filled) };
}

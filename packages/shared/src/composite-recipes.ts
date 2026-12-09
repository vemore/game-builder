import { z } from 'zod';
import type { CompositeElement, CompositePart } from './composites';

/**
 * Recipes for composed elements that are not cut out of a sheet (GB-136, GB-137): the pack gives
 * pieces to put together, a recipe says how.
 *
 *  - `character` (Shape Characters, Monster Builder): loose PNG files (a body, arms, legs, a face)
 *    pinned to each other by anchors. A recipe is written once with colour tokens and expanded for
 *    every colour variant, so the body, the limbs and the details of a character always share one
 *    colour family (colour coherence by construction, not by a model's judgment).
 *  - `building` (Tiny Town...): tiles of a sheet laid out in a grid by a template (roof rows with a
 *    left, middle and right tile, wall rows, a door, windows) for a list of widths and heights, in
 *    one or several styles (roof and wall colours that go together).
 *
 * Both expand to the elements the rest of the machinery already knows (`CompositeElement`,
 * section I.8): the indexer assembles them into `<pack>/_composed/<id>.png`, `composites.json`
 * lists them and the theme slots, the heroes and the search take them from there.
 *
 * LEAF MODULE: only `zod` and `import type` may be imported, because assets-tools loads this file
 * with plain Node. The enumerations below repeat the ones of `composites.ts`; a test checks they
 * stay equal.
 */

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SlugSchema = z.string().min(1).max(40).regex(SLUG);
const TagSchema = z
  .string()
  .max(32)
  .regex(/^[a-z][a-z0-9-]*$/);
const SafePathSchema = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith('/') && !p.split('/').includes('..'), 'unsafe path');
const NameSchema = z.object({ fr: z.string().min(1).max(60), en: z.string().min(1).max(60) });
/** A point of a picture as fractions of its width and height (0, 0 = top-left, 1, 1 = bottom-right). */
const FractionSchema = z.number().min(-2).max(3);

const COMPOSITE_ROLES = ['hero', 'enemy', 'coin', 'gem', 'decor'] as const;
const COMPOSITE_DIRECTIONS = ['right', 'left', 'front', 'back', 'top'] as const;
const COMPOSITE_VIEWS = ['side', 'topdown'] as const;
const COMPOSITE_MAX_PARTS = 64;

export const RECIPE_ENUMS = {
  roles: COMPOSITE_ROLES,
  directions: COMPOSITE_DIRECTIONS,
  views: COMPOSITE_VIEWS,
  maxParts: COMPOSITE_MAX_PARTS,
} as const;

const MAX_ID = 40;
const MAX_NAME = 40;

export const RECIPE_MAX_RECIPES = 40;
export const RECIPE_MAX_VARIANTS = 12;
export const RECIPE_MAX_LAYERS = 24;
/** Most elements one pack gets from its recipes. */
export const RECIPE_MAX_ELEMENTS = 120;

/** Number of elements a recipe expands to. */
export function countRecipeElements(
  r:
    | { kind: 'character'; variants: readonly unknown[] }
    | { kind: 'building'; styles: readonly unknown[]; sizes: readonly unknown[] },
): number {
  return r.kind === 'character' ? r.variants.length : r.styles.length * r.sizes.length;
}

const MetaSchema = {
  /** Prefix of the ids of the elements made from the recipe. */
  id: SlugSchema,
  roles: z.array(z.enum(COMPOSITE_ROLES)).min(1),
  tags: z.array(TagSchema).max(6),
  direction: z.enum(COMPOSITE_DIRECTIONS).optional(),
  views: z.array(z.enum(COMPOSITE_VIEWS)).optional(),
  ownTheme: z.boolean().optional(),
};

// --- Characters ---------------------------------------------------------------------------------

/**
 * One piece of a character. Its top-left corner is the point `at` of the layer `to` (or of the
 * canvas origin when `to` is absent), in fractions of that layer's size, plus (`dx`, `dy`) pixels,
 * minus the point `pin` of this piece (fractions of its own size). Pieces are drawn in the order of
 * the list (the first one is at the back) whatever the order of the references.
 */
export const CharacterLayerSchema = z.object({
  /** Needed to be the `to` of another layer. */
  name: SlugSchema.optional(),
  /** Path in the pack; `{token}` is replaced by the token of the colour variant. */
  file: SafePathSchema,
  pin: z.tuple([FractionSchema, FractionSchema]).optional(),
  at: z.object({ to: SlugSchema.optional(), x: FractionSchema, y: FractionSchema }).optional(),
  dx: z.number().int().min(-512).max(512).optional(),
  dy: z.number().int().min(-512).max(512).optional(),
  /** Mirror the piece (the second arm of a pair). */
  flipX: z.boolean().optional(),
});
export type CharacterLayer = z.infer<typeof CharacterLayerSchema>;

export const ColorVariantSchema = z.object({
  id: SlugSchema,
  /** Replaces `{color}` in the name of the recipe. */
  color: NameSchema,
  /** Values of the `{token}`s of the layers' files for this colour. */
  tokens: z.record(z.string().regex(/^[a-z][a-z0-9]*$/), z.string().regex(/^[A-Za-z0-9_.-]*$/)),
});
export type ColorVariant = z.infer<typeof ColorVariantSchema>;

export const CharacterRecipeSchema = z
  .object({
    kind: z.literal('character'),
    ...MetaSchema,
    /** `{color}` is replaced by the colour of the variant. */
    name: NameSchema,
    variants: z.array(ColorVariantSchema).min(1).max(RECIPE_MAX_VARIANTS),
    layers: z.array(CharacterLayerSchema).min(1).max(RECIPE_MAX_LAYERS),
  })
  .superRefine((r, ctx) => {
    const names = new Set<string>();
    for (const [i, l] of r.layers.entries()) {
      if (!l.name) continue;
      if (names.has(l.name)) ctx.addIssue({ code: 'custom', message: `layer ${i}: name reused` });
      names.add(l.name);
    }
    for (const [i, l] of r.layers.entries()) {
      if (l.at?.to && !names.has(l.at.to)) {
        ctx.addIssue({ code: 'custom', message: `layer ${i}: unknown target ${l.at.to}` });
      }
      if (l.at?.to && l.at.to === l.name) {
        ctx.addIssue({ code: 'custom', message: `layer ${i}: pinned to itself` });
      }
    }
    const tokens = new Set(r.layers.flatMap((l) => [...l.file.matchAll(/\{([a-z0-9]+)\}/g)]));
    const wanted = [...tokens].map((m) => m[1]!);
    const variantIds = new Set<string>();
    for (const v of r.variants) {
      if (variantIds.has(v.id)) ctx.addIssue({ code: 'custom', message: `variant ${v.id} twice` });
      variantIds.add(v.id);
      for (const t of wanted) {
        if (!(t in v.tokens)) {
          ctx.addIssue({ code: 'custom', message: `variant ${v.id} has no token ${t}` });
        }
      }
    }
  });
export type CharacterRecipe = z.infer<typeof CharacterRecipeSchema>;

// --- Buildings ----------------------------------------------------------------------------------

/** A tile of the sheet as `[column, row]`. */
const TileSchema = z.tuple([z.number().int().min(0), z.number().int().min(0)]);
export type TileRef = z.infer<typeof TileSchema>;
const EdgesSchema = z.object({ left: TileSchema, mid: TileSchema, right: TileSchema });

/**
 * The tiles of one style of building. A building of `w` x `h` tiles (`w` odd and >= 3, `h` >= 3) is, from
 * the top: two roof rows (`roofTop`, `roofBottom`: left, `w - 2` middles, right), then `h - 2` wall
 * rows. `gable` takes the middle column of `roofBottom` (and `chimney` the column of `roofTop`
 * named by `chimneyColumn`, counted from the left, 1 by default). The last wall row is the ground
 * floor: `door` at the middle column. In every wall row, `window` sits at the interior columns an
 * odd distance from the middle (so the windows are aligned from a floor to the next and the
 * building is symmetrical), `wall.mid` elsewhere.
 */
export const BuildingStyleSchema = z.object({
  id: SlugSchema,
  /** Replaces `{style}` in the name of the recipe (a colour or a material). */
  name: NameSchema,
  tags: z.array(TagSchema).max(4).optional(),
  roofTop: EdgesSchema,
  roofBottom: EdgesSchema,
  gable: TileSchema.optional(),
  chimney: TileSchema.optional(),
  chimneyColumn: z.number().int().min(1).max(8).optional(),
  wall: EdgesSchema,
  window: TileSchema.optional(),
  door: TileSchema,
});
export type BuildingStyle = z.infer<typeof BuildingStyleSchema>;

export const BuildingRecipeSchema = z.object({
  kind: z.literal('building'),
  ...MetaSchema,
  /** `{style}` is replaced by the name of the style. */
  name: NameSchema,
  sheet: z.object({
    path: SafePathSchema,
    cell: z.number().int().positive(),
    pitch: z.number().int().positive(),
    keyColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  styles: z.array(BuildingStyleSchema).min(1).max(RECIPE_MAX_VARIANTS),
  sizes: z
    .array(
      z
        .object({ w: z.number().int().min(3).max(11), h: z.number().int().min(3).max(8) })
        .refine((s) => s.w % 2 === 1, 'the width must be odd (a door in the middle)')
        .refine((s) => s.w * s.h <= COMPOSITE_MAX_PARTS, 'too many tiles'),
    )
    .min(1)
    .max(8),
});
export type BuildingRecipe = z.infer<typeof BuildingRecipeSchema>;

export const RecipeSchema = z.discriminatedUnion('kind', [
  CharacterRecipeSchema,
  BuildingRecipeSchema,
]);
export type Recipe = z.infer<typeof RecipeSchema>;

/** `assets-tools/recipes/<pack>.json`, committed. */
export const RecipeFileSchema = z
  .object({
    version: z.literal(1),
    pack: z.string().min(1),
    recipes: z.array(RecipeSchema).min(1).max(RECIPE_MAX_RECIPES),
    notes: z.string().optional(),
  })
  .superRefine((f, ctx) => {
    const ids = new Set<string>();
    for (const r of f.recipes) {
      if (ids.has(r.id)) ctx.addIssue({ code: 'custom', message: `recipe id ${r.id} twice` });
      ids.add(r.id);
    }
    const n = f.recipes.reduce((sum, r) => sum + countRecipeElements(r), 0);
    if (n > RECIPE_MAX_ELEMENTS) {
      ctx.addIssue({ code: 'custom', message: `${n} elements, at most ${RECIPE_MAX_ELEMENTS}` });
    }
    // What the recipes expand to must be valid elements: ids and names of the right length, no id twice.
    const seen = new Set<string>();
    for (const r of f.recipes) {
      const instances = r.kind === 'character' ? expandCharacter(r) : expandBuilding(r);
      for (const { element: m } of instances) {
        if (!SLUG.test(m.id) || m.id.length > MAX_ID) {
          ctx.addIssue({
            code: 'custom',
            message: `element id ${m.id} is not a slug of ${MAX_ID} characters or less`,
          });
        }
        if (m.name.fr.length > MAX_NAME || m.name.en.length > MAX_NAME) {
          ctx.addIssue({
            code: 'custom',
            message: `name of ${m.id} is longer than ${MAX_NAME} characters`,
          });
        }
        if (seen.has(m.id)) ctx.addIssue({ code: 'custom', message: `element id ${m.id} twice` });
        seen.add(m.id);
      }
    }
  });
export type RecipeFile = z.infer<typeof RecipeFileSchema>;

// --- Expansion ----------------------------------------------------------------------------------

/** What an element carries besides its parts (the same fields as a `CompositeElement`). */
export type CompositeElementMeta = Omit<CompositeElement, 'parts'>;

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{([a-z0-9]+)\}/g, (_m, k: string) => values[k] ?? '');

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function baseMeta(
  recipe: Pick<Recipe, 'roles' | 'tags' | 'direction' | 'views' | 'ownTheme'>,
  id: string,
  name: { fr: string; en: string },
  tags: readonly string[],
  group?: string,
): CompositeElementMeta {
  return {
    id,
    name: { fr: cap(name.fr), en: cap(name.en) },
    ...(group ? { group } : {}),
    roles: [...recipe.roles],
    tags: [...new Set(tags)].slice(0, 8),
    ...(recipe.direction ? { direction: recipe.direction } : {}),
    ...(recipe.views ? { views: [...recipe.views] } : {}),
    ...(recipe.ownTheme ? { ownTheme: true } : {}),
    origin: 'curated',
  };
}

export interface CharacterInstance {
  element: CompositeElementMeta;
  /** Files resolved for the colour of the variant, in drawing order. */
  layers: (Omit<CharacterLayer, 'file'> & { file: string })[];
}

/** One character per colour variant: `<recipe id>-<variant id>`, name with the colour filled in. */
export function expandCharacter(recipe: CharacterRecipe): CharacterInstance[] {
  return recipe.variants.map((v) => ({
    element: baseMeta(
      recipe,
      `${recipe.id}-${v.id}`,
      {
        fr: fill(recipe.name.fr, { color: v.color.fr }),
        en: fill(recipe.name.en, { color: v.color.en }),
      },
      [...recipe.tags, v.id],
    ),
    layers: recipe.layers.map((l) => ({ ...l, file: fill(l.file, v.tokens) })),
  }));
}

export interface PlacedLayer {
  file: string;
  /** Top-left corner, in pixels, relative to the origin of the recipe (may be negative). */
  x: number;
  y: number;
  flipX: boolean;
}

/**
 * Where every layer goes, in the order of `layers` (drawing order). `sizeOf(file)` gives the size
 * of a piece. A layer pinned to another one is placed after it (dependencies are resolved first).
 * Rounding is by `Math.round`, so the same recipe gives the same picture everywhere.
 */
export function placeLayers(
  layers: readonly {
    name?: string | undefined;
    file: string;
    pin?: readonly [number, number] | undefined;
    at?: { to?: string | undefined; x: number; y: number } | undefined;
    dx?: number | undefined;
    dy?: number | undefined;
    flipX?: boolean | undefined;
  }[],
  sizeOf: (file: string) => { width: number; height: number },
): PlacedLayer[] {
  const placed = new Map<number, PlacedLayer & { w: number; h: number }>();
  const byName = new Map<string, number>();
  layers.forEach((l, i) => {
    if (l.name) byName.set(l.name, i);
  });
  const resolving = new Set<number>();
  const place = (i: number): PlacedLayer & { w: number; h: number } => {
    const done = placed.get(i);
    if (done) return done;
    if (resolving.has(i)) throw new Error(`layers pinned in a circle at ${layers[i]!.file}`);
    resolving.add(i);
    const l = layers[i]!;
    const { width: w, height: h } = sizeOf(l.file);
    let ox = 0;
    let oy = 0;
    if (l.at) {
      if (l.at.to) {
        const ti = byName.get(l.at.to);
        if (ti === undefined) throw new Error(`unknown target ${l.at.to}`);
        const t = place(ti);
        ox = t.x + t.w * l.at.x;
        oy = t.y + t.h * l.at.y;
      } else {
        ox = l.at.x;
        oy = l.at.y;
      }
    }
    const pin = l.pin ?? [0, 0];
    const out = {
      file: l.file,
      x: Math.round(ox + (l.dx ?? 0) - pin[0] * w),
      y: Math.round(oy + (l.dy ?? 0) - pin[1] * h),
      flipX: l.flipX ?? false,
      w,
      h,
    };
    resolving.delete(i);
    placed.set(i, out);
    return out;
  };
  return layers.map((_l, i) => {
    const { file, x, y, flipX } = place(i);
    return { file, x, y, flipX };
  });
}

export interface BuildingInstance {
  element: CompositeElementMeta;
  /** Rectangles of the recipe's sheet, with their place in the assembled picture. */
  parts: CompositePart[];
}

/** The rows of tiles of a building of `w` x `h` for a style (see `BuildingStyleSchema`). */
export function buildingGrid(style: BuildingStyle, w: number, h: number): TileRef[][] {
  const mid = Math.floor(w / 2);
  const row = (edges: { left: TileRef; mid: TileRef; right: TileRef }): TileRef[] =>
    Array.from({ length: w }, (_, c) =>
      c === 0 ? edges.left : c === w - 1 ? edges.right : edges.mid,
    );
  const top = row(style.roofTop);
  if (style.chimney) top[Math.min(style.chimneyColumn ?? 1, w - 2)] = style.chimney;
  const bottom = row(style.roofBottom);
  if (style.gable) bottom[mid] = style.gable;
  const rows = [top, bottom];
  const wallRows = h - 2;
  for (let r = 0; r < wallRows; r++) {
    const ground = r === wallRows - 1;
    const line = row(style.wall);
    for (let c = 1; c < w - 1; c++) {
      if (ground && c === mid) line[c] = style.door;
      else if (style.window && Math.abs(c - mid) % 2 === 1) line[c] = style.window;
    }
    rows.push(line);
  }
  return rows;
}

/** One building per style and size: `<recipe id>-<style id>-<w>x<h>`. */
export function expandBuilding(recipe: BuildingRecipe): BuildingInstance[] {
  const { cell, pitch } = recipe.sheet;
  const out: BuildingInstance[] = [];
  for (const style of recipe.styles) {
    for (const { w, h } of recipe.sizes) {
      const rows = buildingGrid(style, w, h);
      const parts: CompositePart[] = [];
      rows.forEach((line, r) => {
        line.forEach(([col, row], c) => {
          parts.push({
            x: col * pitch,
            y: row * pitch,
            w: cell,
            h: cell,
            dx: c * cell,
            dy: r * cell,
          });
        });
      });
      const size = `${w}x${h}`;
      out.push({
        element: baseMeta(
          recipe,
          `${recipe.id}-${style.id}-${size}`,
          {
            fr: `${fill(recipe.name.fr, { style: style.name.fr })} ${size}`,
            en: `${fill(recipe.name.en, { style: style.name.en })} ${size}`,
          },
          [...recipe.tags, ...(style.tags ?? []), style.id, `w${w}`, `h${h}`],
          // The sizes of a style are variants of one building: the theme slots take the first.
          `${recipe.id}-${style.id}`,
        ),
        parts,
      });
    }
  }
  return out;
}

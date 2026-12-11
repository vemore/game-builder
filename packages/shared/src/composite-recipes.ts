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
 *  - `facade` (RPG Urban...): a building of a top-down city seen from the front, from a flat roof
 *    (a 9-slice of tiles) over a facade cut in horizontal bands of the sheet (top coping, floors,
 *    cornices, ground floor) with windows and a door laid over, for a list of widths and floors.
 *
 * All expand to the elements the rest of the machinery already knows (`CompositeElement`,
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
    | { kind: 'building' | 'facade'; styles: readonly unknown[]; sizes: readonly unknown[] },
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

/**
 * A pose of an animation (GB-164): how far some named layers move from their place in the standing
 * picture, in pixels. A layer other layers hang on takes them along (the body carries the face).
 */
export const PoseSchema = z.record(
  SlugSchema,
  z.object({
    dx: z.number().int().min(-64).max(64).optional(),
    dy: z.number().int().min(-64).max(64).optional(),
  }),
);
export type Pose = z.infer<typeof PoseSchema>;

/** Animations of a character: the standing picture is the idle one, `walk` lists the poses of the steps. */
export const CharacterPosesSchema = z.object({
  walk: z.array(PoseSchema).min(2).max(4).optional(),
});

export const CharacterRecipeSchema = z
  .object({
    kind: z.literal('character'),
    ...MetaSchema,
    /** `{color}` is replaced by the colour of the variant. */
    name: NameSchema,
    variants: z.array(ColorVariantSchema).min(1).max(RECIPE_MAX_VARIANTS),
    layers: z.array(CharacterLayerSchema).min(1).max(RECIPE_MAX_LAYERS),
    poses: CharacterPosesSchema.optional(),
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
    for (const [i, pose] of (r.poses?.walk ?? []).entries()) {
      for (const name of Object.keys(pose)) {
        if (!names.has(name)) {
          ctx.addIssue({ code: 'custom', message: `walk pose ${i}: unknown layer ${name}` });
        }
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
/** The sheet a recipe cuts its tiles from (void when the installed sheet has another sha256). */
const SheetSchema = z.object({
  path: SafePathSchema,
  cell: z.number().int().positive(),
  pitch: z.number().int().positive(),
  keyColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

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
  sheet: SheetSchema,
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

// --- Facades ------------------------------------------------------------------------------------

/**
 * A horizontal band of a facade, cut from the sheet: `h` pixel rows from the pixel row `y`, in
 * the tile columns `left`, `mid` (repeated) and `right`. A band is as wide as the building and
 * `h` tall: bands need not be a whole number of tiles (a cornice 9 px tall).
 */
export const FacadeBandSchema = z.object({
  y: z.number().int().min(0),
  h: z.number().int().min(1).max(64),
  left: z.number().int().min(0),
  mid: z.number().int().min(0),
  right: z.number().int().min(0),
});
export type FacadeBand = z.infer<typeof FacadeBandSchema>;

/**
 * The tiles of one style of facade. From the top of the picture: the flat roof (`roofRows` rows of
 * tiles: `roofTop`, `roofMiddle` for the extra rows, `roofBottom`), then the bands `top` (the
 * coping), `floors` x (`floor`, `cornice`), and `ground` (the ground floor, with its base). A
 * `window` tile is laid over every `floor` band, at the interior columns an odd distance from the
 * middle column (aligned from a floor to the next, symmetrical), `windowDy` pixels below the top
 * of the band (and over the `ground` band, `groundWindowDy` pixels below its top, when that is
 * set, so the door stands among windows); the `door` tiles (from top to bottom, one tile wide) go at the middle column of
 * `ground`, their bottom `doorLift` pixels above the bottom of the picture.
 */
export const FacadeStyleSchema = z.object({
  id: SlugSchema,
  /** Replaces `{style}` in the name of the recipe (a colour or a material). */
  name: NameSchema,
  tags: z.array(TagSchema).max(4).optional(),
  roofTop: EdgesSchema,
  roofMiddle: EdgesSchema,
  roofBottom: EdgesSchema,
  top: FacadeBandSchema,
  floor: FacadeBandSchema,
  cornice: FacadeBandSchema,
  ground: FacadeBandSchema,
  window: TileSchema.optional(),
  windowDy: z.number().int().min(-16).max(16).optional(),
  /** Windows on the ground floor too, this many pixels below the top of the `ground` band. */
  groundWindowDy: z.number().int().min(0).max(40).optional(),
  door: z.array(TileSchema).min(1).max(3),
  doorLift: z.number().int().min(-16).max(16).optional(),
});
export type FacadeStyle = z.infer<typeof FacadeStyleSchema>;

export const FacadeSizeSchema = z
  .object({
    /** Width in tiles: odd, the door is in the middle. */
    w: z.number().int().min(3).max(11),
    /** Number of floors above the ground floor. */
    floors: z.number().int().min(1).max(3),
    /** Rows of the flat roof, at least 2 (its top and bottom edges). */
    roofRows: z.number().int().min(2).max(4).optional(),
  })
  .refine((s) => s.w % 2 === 1, 'the width must be odd (a door in the middle)');
export type FacadeSize = z.infer<typeof FacadeSizeSchema>;

export const FacadeRecipeSchema = z
  .object({
    kind: z.literal('facade'),
    ...MetaSchema,
    /** `{style}` is replaced by the name of the style. */
    name: NameSchema,
    sheet: SheetSchema,
    styles: z.array(FacadeStyleSchema).min(1).max(RECIPE_MAX_VARIANTS),
    sizes: z.array(FacadeSizeSchema).min(1).max(8),
  })
  .superRefine((r, ctx) => {
    for (const style of r.styles) {
      for (const size of r.sizes) {
        const n = facadeParts(style, size, r.sheet).length;
        if (n > COMPOSITE_MAX_PARTS) {
          ctx.addIssue({
            code: 'custom',
            message: `${style.id} ${size.w}x${size.floors}: ${n} parts, at most ${COMPOSITE_MAX_PARTS}`,
          });
        }
      }
    }
  });
export type FacadeRecipe = z.infer<typeof FacadeRecipeSchema>;

export const RecipeSchema = z.discriminatedUnion('kind', [
  CharacterRecipeSchema,
  BuildingRecipeSchema,
  FacadeRecipeSchema,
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
      const instances =
        r.kind === 'character'
          ? expandCharacter(r)
          : r.kind === 'building'
            ? expandBuilding(r)
            : expandFacade(r);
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
  /** Poses of the walk (shifts of named layers), empty for a character that does not walk. */
  walk: Pose[];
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
    walk: recipe.poses?.walk ?? [],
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
  /** Extra offsets of named layers (a pose of an animation), in pixels. */
  shifts: Pose = {},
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
    const shift = (l.name && shifts[l.name]) || {};
    const out = {
      file: l.file,
      x: Math.round(ox + (l.dx ?? 0) + (shift.dx ?? 0) - pin[0] * w),
      y: Math.round(oy + (l.dy ?? 0) + (shift.dy ?? 0) - pin[1] * h),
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

/**
 * The parts of a facade of `size` in `style`, in drawing order (the windows and the door come after
 * the bands they sit on, so they cover them). Rectangles of the sheet with their place in the
 * assembled picture; `cell` is the width of a tile, `pitch` the distance between two tiles.
 */
export function facadeParts(
  style: FacadeStyle,
  size: FacadeSize,
  sheet: { cell: number; pitch: number },
): CompositePart[] {
  const { cell, pitch } = sheet;
  const { w, floors } = size;
  const roofRows = size.roofRows ?? 2;
  const mid = Math.floor(w / 2);
  const parts: CompositePart[] = [];
  const tile = ([col, row]: TileRef, dx: number, dy: number): CompositePart => ({
    x: col * pitch,
    y: row * pitch,
    w: cell,
    h: cell,
    dx,
    dy,
  });
  // The flat roof: a 9-slice of tiles.
  for (let r = 0; r < roofRows; r++) {
    const edges =
      r === 0 ? style.roofTop : r === roofRows - 1 ? style.roofBottom : style.roofMiddle;
    for (let c = 0; c < w; c++) {
      parts.push(
        tile(c === 0 ? edges.left : c === w - 1 ? edges.right : edges.mid, c * cell, r * cell),
      );
    }
  }
  let y = roofRows * cell;
  const band = (b: FacadeBand): number => {
    for (let c = 0; c < w; c++) {
      const col = c === 0 ? b.left : c === w - 1 ? b.right : b.mid;
      parts.push({ x: col * pitch, y: b.y, w: cell, h: b.h, dx: c * cell, dy: y });
    }
    const top = y;
    y += b.h;
    return top;
  };
  band(style.top);
  const floorTops: number[] = [];
  for (let f = 0; f < floors; f++) {
    floorTops.push(band(style.floor));
    band(style.cornice);
  }
  const groundTop = band(style.ground);
  const bottom = y;
  if (style.window) {
    const rows = floorTops.map((top) => top + (style.windowDy ?? 0));
    if (style.groundWindowDy !== undefined) rows.push(groundTop + style.groundWindowDy);
    for (const top of rows) {
      for (let c = 1; c < w - 1; c++) {
        if (Math.abs(c - mid) % 2 === 1) parts.push(tile(style.window, c * cell, top));
      }
    }
  }
  const doorTop = bottom - (style.doorLift ?? 0) - style.door.length * cell;
  style.door.forEach((t, i) => parts.push(tile(t, mid * cell, doorTop + i * cell)));
  return parts;
}

/** One building per style and size: `<recipe id>-<style id>-<w>x<floors>`. */
export function expandFacade(recipe: FacadeRecipe): BuildingInstance[] {
  const out: BuildingInstance[] = [];
  for (const style of recipe.styles) {
    for (const size of recipe.sizes) {
      const label = `${size.w}x${size.floors}`;
      out.push({
        element: baseMeta(
          recipe,
          `${recipe.id}-${style.id}-${label}`,
          {
            fr: `${fill(recipe.name.fr, { style: style.name.fr })} ${label}`,
            en: `${fill(recipe.name.en, { style: style.name.en })} ${label}`,
          },
          [...recipe.tags, ...(style.tags ?? []), style.id, `w${size.w}`, `f${size.floors}`],
          // The sizes of a style are variants of one building: the theme slots take the first.
          `${recipe.id}-${style.id}`,
        ),
        parts: facadeParts(style, size, recipe.sheet),
      });
    }
  }
  return out;
}

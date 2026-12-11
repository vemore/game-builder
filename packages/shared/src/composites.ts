import { z } from 'zod';
import type { PackRoleItem, ThemeRole } from './pack-roles';

/**
 * Composed elements of asset packs (GB-100): objects drawn over several tiles of a sheet (a car
 * of 3 x 2 tiles, a tree of 1 x 2 tiles). The tiles of such a sheet are separated by a margin, so
 * a single rectangle cannot cut them out: a description lists the rectangles of the sheet and
 * where each one goes in the assembled picture. The indexer (assets-tools) assembles every
 * element into one ordinary PNG, `<pack>/_composed/<id>.png`, so games never know the picture is
 * made of several parts.
 *
 * Two kinds of descriptions, same format (`CompositeFile`): `agent` files written by the
 * vision job of the server (`data/assets/_composites/<pack>.json`), and `curated` files reviewed
 * by a person and committed (`assets-tools/composites/<pack>.json`, they win).
 *
 * LEAF MODULE: only `zod` may be imported here (plus `import type`), because assets-tools loads
 * this file with plain Node. The enumerations below repeat the ones of `pack-roles.ts` and
 * `heroes.ts`; a test checks they stay equal.
 */

/** Roles of a composed element: a playable hero, or one of the theme roles (`ThemeRole`). */
export const COMPOSITE_ROLES = ['hero', 'enemy', 'coin', 'gem', 'decor'] as const;
export type CompositeRole = (typeof COMPOSITE_ROLES)[number];

/** Where the object looks: right / left (profile), front / back (facing the camera or away), top. */
export const COMPOSITE_DIRECTIONS = ['right', 'left', 'front', 'back', 'top'] as const;
export type CompositeDirection = (typeof COMPOSITE_DIRECTIONS)[number];

export const COMPOSITE_VIEWS = ['side', 'topdown'] as const;

/** Largest assembled picture (pixels, each side). */
export const COMPOSITE_MAX_SIDE = 1024;
export const COMPOSITE_MAX_ELEMENTS = 60;
export const COMPOSITE_MAX_PARTS = 64;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const IdSchema = z.string().max(40).regex(SLUG);
const TagSchema = z
  .string()
  .max(32)
  .regex(/^[a-z][a-z0-9-]*$/);
const SafePathSchema = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith('/') && !p.split('/').includes('..'), 'unsafe path');
const KeyColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** A rectangle of the sheet (pixels) and where it goes in the assembled picture. */
export const CompositePartSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  w: z.number().int().positive().max(256),
  h: z.number().int().positive().max(256),
  dx: z.number().int().min(0),
  dy: z.number().int().min(0),
});
export type CompositePart = z.infer<typeof CompositePartSchema>;

const ElementBaseSchema = z.object({
  id: IdSchema,
  name: z.object({ fr: z.string().min(1).max(40), en: z.string().min(1).max(40) }),
  /** Variants of one object (the four views of a car) share a group. */
  group: IdSchema.optional(),
  direction: z.enum(COMPOSITE_DIRECTIONS).optional(),
  roles: z.array(z.enum(COMPOSITE_ROLES)).min(1),
  tags: z.array(TagSchema).max(8),
  /** Views of a game the hero made of the element suits; absent: the play views of the pack, else `topdown` (heroes.mjs). */
  views: z.array(z.enum(COMPOSITE_VIEWS)).optional(),
  /** Only for a game of the theme of the pack (a pedestrian fits a city, not a desert). */
  ownTheme: z.boolean().optional(),
  /** Mirror the assembled picture (turns a left-facing object to the right). */
  flipX: z.boolean().optional(),
  confidence: z.number().min(0).max(1).optional(),
  /** `candidate`: a group of tiles found by the detector; `extra`: traced by the model; `curated`: by hand. */
  origin: z.enum(['candidate', 'extra', 'curated']),
});

const PartsSchema = z.array(CompositePartSchema).min(1).max(COMPOSITE_MAX_PARTS);

export const CompositeElementSchema = ElementBaseSchema.extend({ parts: PartsSchema }).superRefine(
  (el, ctx) => {
    const seen = new Set<string>();
    for (const [i, p] of el.parts.entries()) {
      if (p.dx + p.w > COMPOSITE_MAX_SIDE || p.dy + p.h > COMPOSITE_MAX_SIDE) {
        ctx.addIssue({ code: 'custom', message: `part ${i} is outside the assembled picture` });
      }
      const key = `${p.dx},${p.dy}`;
      // A curated element (a facade, GB-163) may lay a window over a wall: parts drawn in order.
      if (el.origin !== 'curated' && seen.has(key)) {
        ctx.addIssue({ code: 'custom', message: `part ${i} has the destination of another part` });
      }
      seen.add(key);
    }
  },
);
export type CompositeElement = z.infer<typeof CompositeElementSchema>;

export const CompositeSheetSchema = z.object({
  /** Path relative to the pack folder. */
  path: SafePathSchema,
  cell: z.number().int().positive(),
  pitch: z.number().int().positive(),
  keyColor: KeyColorSchema.optional(),
  /** SHA-256 of the sheet file the rectangles were drawn on (a reviewed file is void if it changes). */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

/** `assets-tools/composites/<pack>.json` (curated) and `data/assets/_composites/<pack>.json` (agent). */
export const CompositeFileSchema = z.object({
  version: z.literal(1),
  pack: z.string().min(1),
  source: z.enum(['agent', 'curated']),
  sheet: CompositeSheetSchema,
  /** Checksum of the pack the description was made for (agent files: void when the pack changes). */
  checksum: z.string().optional(),
  promptVersion: z.string().optional(),
  model: z.string().optional(),
  at: z.iso.datetime(),
  elements: z.array(CompositeElementSchema).max(COMPOSITE_MAX_ELEMENTS),
  notes: z.string().optional(),
});
export type CompositeFile = z.infer<typeof CompositeFileSchema>;

/** An element of `composites.json`: the description without its parts, plus the assembled picture. */
export const CompositeIndexElementSchema = ElementBaseSchema.extend({
  /** Relative to data/assets: `<pack>/_composed/<id>.png`. */
  path: SafePathSchema,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type CompositeIndexElement = z.infer<typeof CompositeIndexElementSchema>;

/** `data/assets/composites.json`, written by assets-tools. */
export const CompositeIndexSchema = z.object({
  version: z.literal(1),
  generatedAt: z.iso.datetime(),
  packs: z.record(
    z.string(),
    z.object({
      source: z.enum(['agent', 'curated']),
      elements: z.array(CompositeIndexElementSchema),
    }),
  ),
});
export type CompositeIndex = z.infer<typeof CompositeIndexSchema>;

/**
 * Parts for a block of `across` x `down` tiles of a grid sheet whose top-left tile is at
 * (`col`, `row`): one part per tile, placed `cell` apart in the assembled picture, so the drawing
 * is joined across the margin (`pitch - cell`) of the sheet. `skip`: tiles of the block left out,
 * as `"c,r"` offsets inside the block.
 */
export function gridParts(
  cell: number,
  pitch: number,
  col: number,
  row: number,
  across: number,
  down: number,
  skip?: ReadonlySet<string>,
): CompositePart[] {
  const parts: CompositePart[] = [];
  for (let r = 0; r < down; r++) {
    for (let c = 0; c < across; c++) {
      if (skip?.has(`${c},${r}`)) continue;
      parts.push({
        x: (col + c) * pitch,
        y: (row + r) * pitch,
        w: cell,
        h: cell,
        dx: c * cell,
        dy: r * cell,
      });
    }
  }
  return parts;
}

type FlipInput = { direction?: CompositeDirection | undefined; flipX?: boolean | undefined };

/** The direction the assembled picture looks to (`flipX` turns right into left and back). */
export function effectiveDirection(el: FlipInput): CompositeDirection | undefined {
  if (!el.flipX) return el.direction;
  if (el.direction === 'left') return 'right';
  if (el.direction === 'right') return 'left';
  return el.direction;
}

/**
 * How a game turns a composed hero: `right` is a profile (`side`: mirrored to walk left), `front`
 * faces the camera, `top` is seen from above (`rotate`). Pictures looking left or away cannot be
 * heroes (a game would draw them backwards). No direction counts as `front`.
 */
export function compositeHeroFacing(
  direction: CompositeDirection | undefined,
): 'side' | 'front' | 'rotate' | null {
  switch (direction ?? 'front') {
    case 'right':
      return 'side';
    case 'front':
      return 'front';
    case 'top':
      return 'rotate';
    default:
      return null;
  }
}

/** Best variant first: the one every game can use as it is. */
const DIRECTION_RANK: readonly (CompositeDirection | undefined)[] = [
  'right',
  'front',
  'top',
  undefined,
  'left',
  'back',
];
const rankOf = (d: CompositeDirection | undefined) => DIRECTION_RANK.indexOf(d);

/** The element of `elements` to use as a hero of its group, best variant first. */
export function compositeHeroes<
  T extends FlipInput & { roles: readonly string[]; group?: string; id: string },
>(elements: readonly T[]): T[] {
  const best = new Map<string, T>();
  const order: string[] = [];
  for (const el of elements) {
    if (!el.roles.includes('hero')) continue;
    if (compositeHeroFacing(effectiveDirection(el)) === null) continue;
    const key = el.group ?? el.id;
    const current = best.get(key);
    if (!current) order.push(key);
    if (!current || rankOf(effectiveDirection(el)) < rankOf(effectiveDirection(current))) {
      best.set(key, el);
    }
  }
  return order.map((k) => best.get(k)!);
}

/** What the theme slots read of a composed element (a `PackRoleItem` with its provenance). */
export type CompositeRoleItem = Pick<PackRoleItem, 'frames' | 'ownTheme'> & { composite: string };

/**
 * The elements of a pack as items of the theme roles (`enemy`, `coin`, `gem`, `decor`): one per
 * group and role, the best variant of the group first among its members, descriptions order kept
 * between groups. Heroes go to `heroes.json` instead. Pictures looking left are not enemies.
 * `frames` is relative to the pack folder.
 */
export function compositeRoleItems(
  packId: string,
  elements: readonly (FlipInput & {
    id: string;
    group?: string | undefined;
    roles: readonly CompositeRole[];
    ownTheme?: boolean | undefined;
    path: string;
  })[],
): Partial<Record<ThemeRole, CompositeRoleItem[]>> {
  const out: Partial<Record<ThemeRole, CompositeRoleItem[]>> = {};
  for (const role of COMPOSITE_ROLES) {
    if (role === 'hero') continue;
    const best = new Map<string, (typeof elements)[number]>();
    const order: string[] = [];
    for (const el of elements) {
      if (!el.roles.includes(role)) continue;
      const direction = effectiveDirection(el);
      if (role === 'enemy' && direction === 'left') continue;
      const key = el.group ?? el.id;
      const current = best.get(key);
      if (!current) order.push(key);
      if (!current || rankOf(direction) < rankOf(effectiveDirection(current))) best.set(key, el);
    }
    if (!order.length) continue;
    out[role] = order.map((k) => {
      const el = best.get(k)!;
      return {
        frames: [el.path.split('/').slice(1).join('/')],
        composite: `${packId}/${el.id}`,
        ...(el.ownTheme ? { ownTheme: true } : {}),
      };
    });
  }
  return out;
}

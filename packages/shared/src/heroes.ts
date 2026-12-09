import { z } from 'zod';

/**
 * Playable-character index (GB-002). One entry per character, grouping its animation frames
 * (2D) or its model (3D), plus the genres / views it suits. Written by assets-tools into
 * data/assets/heroes.json, completed at run time by heroes downloaded from the web
 * (data/assets/online-heroes.json). This file only imports zod: assets-tools loads it directly.
 */

/** How a hero is seen: from the side (platformer), from above (top-down), or in 3D. */
export const HERO_VIEWS = ['side', 'topdown', '3d'] as const;
export const HeroViewSchema = z.enum(HERO_VIEWS);
export type HeroView = z.infer<typeof HeroViewSchema>;

/**
 * How the picture is drawn, which tells a game how to turn it:
 *  - `side`: profile facing right (mirror it to walk left);
 *  - `rotate`: seen from above, facing right (turn it to the walking direction);
 *  - `rotate-up`: seen from above, nose pointing up (a ship of a vertical shooter; turn it a quarter
 *    turn further than `rotate`);
 *  - `front`: facing the camera (mirror and bounce it).
 */
export const HERO_FACINGS = ['side', 'rotate', 'rotate-up', 'front'] as const;
export const HeroFacingSchema = z.enum(HERO_FACINGS);
export type HeroFacing = z.infer<typeof HeroFacingSchema>;

export const HERO_ANIMATIONS = ['idle', 'walk', 'jump', 'hurt'] as const;
export type HeroAnimation = (typeof HERO_ANIMATIONS)[number];

const SafePathSchema = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith('/') && !p.split('/').includes('..'), 'unsafe path');

/**
 * A rectangle of a sheet in pixels (GB-064), like the x / y / w / h of an animation frame. Heroes of
 * packs that only ship sheets name their pictures by `sheet path + rectangle`.
 */
export const SheetRectSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
});

/** Rectangles of the frames of each animation (same lengths as `HeroFrames`). */
export const HeroFrameRectsSchema = z.object({
  idle: z.array(SheetRectSchema).optional(),
  walk: z.array(SheetRectSchema).optional(),
  jump: z.array(SheetRectSchema).optional(),
  hurt: z.array(SheetRectSchema).optional(),
});
export type HeroFrameRects = z.infer<typeof HeroFrameRectsSchema>;

/** `#rrggbb`: opaque background colour of a sheet, made transparent when the picture is used. */
export const KeyColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** Frames of each animation, as paths relative to data/assets/. A missing animation = none. */
export const HeroFramesSchema = z.object({
  idle: z.array(SafePathSchema).optional(),
  walk: z.array(SafePathSchema).optional(),
  jump: z.array(SafePathSchema).optional(),
  hurt: z.array(SafePathSchema).optional(),
});
export type HeroFrames = z.infer<typeof HeroFramesSchema>;

export const HeroEntrySchema = z
  .object({
    /** Stable unique id, "<library>/<character-slug>". */
    id: z.string().min(1),
    /** Library folder under data/assets/ ("online" for downloaded heroes). */
    library: z.string().min(1),
    origin: z.enum(['library', 'online']).default('library'),
    dimension: z.enum(['2d', '3d']),
    views: z.array(HeroViewSchema).min(1),
    /** Readable names, never file names. */
    name: z.object({ fr: z.string().min(1), en: z.string().min(1) }),
    /** Lowercase English search tags, translated for display (see heroTagLabel). */
    tags: z.array(z.string().min(1)),
    /** Picture used as the thumbnail and the "still" hero. */
    image: SafePathSchema,
    /** Rectangle of `image` when it is a sheet (GB-064); absent = the whole picture. */
    imageRect: SheetRectSchema.optional(),
    /** 2D: animation frames (every frame is also a manifest-style path). */
    frames: HeroFramesSchema.optional(),
    /**
     * Rectangle of each frame when the frames are parts of a sheet (GB-064): `frames` then repeats
     * the path of the sheet and `frameRects[anim][i]` says which part is frame i.
     */
    frameRects: HeroFrameRectsSchema.optional(),
    /** Opaque background colour of the sheet (made transparent when the hero is shown or played). */
    keyColor: KeyColorSchema.optional(),
    /** 3D: the glTF model (.glb / .gltf). */
    model: SafePathSchema.optional(),
    facing: HeroFacingSchema.default('side'),
    /** True for pixel art (scaled without smoothing). */
    pixelArt: z.boolean().optional(),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    /** `<pack>/<element id>` when the picture is a composed element assembled at indexing (GB-100). */
    composite: z.string().min(1).optional(),
    license: z.literal('CC0'),
    /** Page the hero comes from (credits). */
    source: z.url(),
    author: z.string().optional(),
  })
  .superRefine((hero, ctx) => {
    for (const anim of ['idle', 'walk', 'jump', 'hurt'] as const) {
      const rects = hero.frameRects?.[anim];
      if (rects && rects.length !== (hero.frames?.[anim]?.length ?? 0)) {
        ctx.addIssue({ code: 'custom', message: `frameRects.${anim} must match frames.${anim}` });
      }
    }
  });
export type HeroEntry = z.infer<typeof HeroEntrySchema>;

export const HeroIndexSchema = z.object({
  version: z.literal(1),
  generatedAt: z.iso.datetime(),
  heroes: z.array(HeroEntrySchema),
});
export type HeroIndex = z.infer<typeof HeroIndexSchema>;

/** Value stored in game/assets.json for the `hero` slot (see AssetSlotsFileSchema). */
export interface HeroSlotValue {
  url: string;
  assetId?: string;
  heroId: string;
  name: { fr: string; en: string };
  facing: HeroFacing;
  pixelArt?: boolean;
  /** Still picture for the studio (also the only picture of a 3D hero). */
  preview: string;
  /** Rectangle of `preview` when it is a sheet (GB-064). */
  previewRect?: z.infer<typeof SheetRectSchema>;
  /** Frames as absolute URLs (2D only). */
  frames?: Partial<Record<HeroAnimation, string[]>>;
  /** Rectangle of each frame when the frames are parts of a sheet (GB-064). */
  rects?: Partial<Record<HeroAnimation, z.infer<typeof SheetRectSchema>[]>>;
  /** Opaque background colour of the sheet, to make transparent (`#rrggbb`). */
  keyColor?: string;
  credit?: { source: string; author?: string };
}

/** Same escaping as `assetUrl` (this file only imports zod, so it cannot import assets.ts). */
const url = (path: string) => `/assets/${path.split('/').map(encodeURIComponent).join('/')}`;

/** Rectangles of the frames kept in `frames` (the idle fallback picture has the image rectangle). */
function heroRects(
  hero: HeroEntry,
  frames: Partial<Record<HeroAnimation, string[]>>,
): NonNullable<HeroSlotValue['rects']> {
  const rects: NonNullable<HeroSlotValue['rects']> = {};
  for (const anim of ['idle', 'walk', 'jump', 'hurt'] as const) {
    const list = hero.frameRects?.[anim];
    if (list?.length) rects[anim] = list;
    else if (anim === 'idle' && frames.idle && hero.imageRect) rects.idle = [hero.imageRect];
  }
  return rects;
}

/** What a game needs to know about the chosen hero: URLs of the frames or of the model. */
export function heroSlotValue(hero: HeroEntry): HeroSlotValue {
  const frames: Partial<Record<HeroAnimation, string[]>> = {};
  for (const anim of ['idle', 'walk', 'jump', 'hurt'] as const) {
    const list = hero.frames?.[anim];
    if (list?.length) frames[anim] = list.map(url);
  }
  if (!frames.idle) frames.idle = [url(hero.image)];
  return {
    url: url(hero.model ?? hero.frames?.idle?.[0] ?? hero.image),
    heroId: hero.id,
    name: hero.name,
    facing: hero.facing,
    preview: url(hero.image),
    ...(hero.pixelArt ? { pixelArt: true } : {}),
    ...(hero.model ? {} : { frames }),
    ...(hero.imageRect ? { previewRect: hero.imageRect } : {}),
    ...(hero.model || !hero.frameRects ? {} : { rects: heroRects(hero, frames) }),
    ...(hero.keyColor ? { keyColor: hero.keyColor } : {}),
    credit: { source: hero.source, ...(hero.author ? { author: hero.author } : {}) },
  };
}

import { z } from 'zod';
import { DimensionSchema } from './project';
import { GameConfigSchema, GameConfigValuesSchema, type GameConfigValues } from './game-config';
import { AssetKindSchema } from './assets';
import { answerIds, type WizardAnswers } from './wizard';
import { themePalette } from './theme-palettes';
import { themeMap2d, themeWorld3d } from './theme-worlds';
import { KeyColorSchema, SheetRectSchema } from './heroes';

/** Engine used by a template. Libraries are served locally by the server (no CDN). */
export const EngineSchema = z.enum(['phaser', 'three', 'canvas']);
export type Engine = z.infer<typeof EngineSchema>;

/**
 * Ids of the game templates shipped with the MVP (folder names under templates/).
 */
export const TEMPLATE_IDS = [
  'platformer-2d',
  'topdown-2d',
  'explore-3d',
  'race-3d',
  'arcade-canvas',
  // GB-127: new genres per view.
  'race-2d',
  'maze-2d',
  'shooter-2d',
] as const;
export const TemplateIdSchema = z.enum(TEMPLATE_IDS);
export type TemplateId = z.infer<typeof TemplateIdSchema>;

/**
 * Local URLs of the libraries a game may load. The server maps each one to node_modules.
 * Games MUST use these URLs and never a CDN.
 */
export const VENDOR_URLS = {
  /** UMD build, exposes the global `Phaser`. <- node_modules/phaser/dist/phaser.js */
  phaser: '/vendor/phaser.js',
  /** ES module. <- node_modules/three/build/three.module.js (imports ./three.core.js) */
  three: '/vendor/three.module.js',
  /** Sibling of three.module.js (required by it). <- node_modules/three/build/three.core.js */
  threeCore: '/vendor/three.core.js',
  /** Directory of three/examples/jsm (GLTFLoader, OrbitControls...). */
  threeAddons: '/vendor/three-addons/',
  /** Animations of the asset packs (Phaser and canvas). <- templates/_shared/gb-anim.js */
  anim: '/vendor/gb-anim.js',
  /** Rendering of each 2D visual style and text-free preview mode. <- templates/_shared/gb-style.js */
  style: '/vendor/gb-style.js',
} as const;

/** Import map every three.js game must put in its index.html, verbatim. */
export const THREE_IMPORT_MAP = {
  imports: {
    three: VENDOR_URLS.three,
    'three/addons/': VENDOR_URLS.threeAddons,
  },
} as const;

/** Content of templates/<id>/template.json. */
export const TemplateMetaSchema = z.object({
  schemaVersion: z.literal(1),
  /** Must equal the folder name. */
  id: TemplateIdSchema,
  engine: EngineSchema,
  dimension: DimensionSchema,
  /** Genre ids (wizard catalogue) this template serves. */
  genres: z.array(z.string()).min(1),
  /** i18n keys (namespace "templates"). */
  nameKey: z.string(),
  descriptionKey: z.string(),
  /** Preview image relative to the template folder (optional). */
  preview: z.string().optional(),
  /** Entry file relative to the template folder. Always "game/index.html". */
  entry: z.literal('game/index.html').default('game/index.html'),
  /**
   * Asset slots: where the template looks for the hero / world art. Used by the wizard "hero and
   * world" step to rewrite game/game.config.json or game/src/assets.js.
   */
  assetSlots: z
    .array(
      z.object({
        key: z.string(),
        labelKey: z.string(),
        kinds: z.array(AssetKindSchema),
      }),
    )
    .default([]),
  /**
   * Colour parameters the theme paints (GB-055, GB-057): the key of the `sky` and / or `ground`
   * colour parameter of the game. When the child chooses a theme, they take its palette
   * (`THEME_PALETTES`); a template without this field keeps its own colours.
   */
  themeColors: z.object({ sky: z.string().optional(), ground: z.string().optional() }).optional(),
  /**
   * 3D world shape the theme sets (GB-117): the key of the `select` parameter that takes the
   * `layout` of the theme (`THEME_WORLDS_3D`: island, streets, plain, walled). `map` is the same
   * for the map of a top-down 2D game (GB-145, `THEME_MAPS_2D`: meadow, streets, dunes, space,
   * islands, rooms, open).
   */
  themeWorld: z.object({ layout: z.string().optional(), map: z.string().optional() }).optional(),
  /**
   * How wizard answers translate into game.config.json values when the project is generated.
   * Rules whose `when` matches are merged in order (later wins); `otherwise` applies when the
   * rule does not match (e.g. rules:enemies not ticked -> enemies = false).
   */
  wizardMapping: z
    .array(
      z.object({
        when: z.object({ step: z.string(), choice: z.string() }),
        set: GameConfigValuesSchema,
        otherwise: GameConfigValuesSchema.optional(),
      }),
    )
    .default([]),
});
export type TemplateMeta = z.infer<typeof TemplateMetaSchema>;

/** Compute the config values a set of wizard answers asks for (see wizardMapping). */
export function computeWizardValues(
  meta: Pick<TemplateMeta, 'wizardMapping'>,
  answers: WizardAnswers,
): GameConfigValues {
  const values: GameConfigValues = {};
  for (const rule of meta.wizardMapping) {
    const answer = answers[rule.when.step as keyof WizardAnswers];
    const matches = answerIds(answer).includes(rule.when.choice);
    Object.assign(values, matches ? rule.set : (rule.otherwise ?? {}));
  }
  return values;
}

/** Config values that give a game the palette and the world shape of its theme (empty without theme or mapping). */
export function computeThemeValues(
  meta: Pick<TemplateMeta, 'themeColors'> & Partial<Pick<TemplateMeta, 'themeWorld'>>,
  themeId: string | undefined,
): GameConfigValues {
  const values: GameConfigValues = {};
  const palette = themePalette(themeId);
  const map = meta.themeColors;
  if (palette && map) {
    if (map.sky) values[map.sky] = palette.sky;
    if (map.ground) values[map.ground] = palette.ground;
  }
  const world = themeWorld3d(themeId);
  if (world && meta.themeWorld?.layout) values[meta.themeWorld.layout] = world.layout;
  const map2d = themeMap2d(themeId);
  if (map2d && meta.themeWorld?.map) values[meta.themeWorld.map] = map2d.layout;
  return values;
}

/**
 * Content of game/assets.json: which library asset (or upload) fills each asset slot declared
 * by template.json. Games read it at boot to know which files to load.
 */
export const AssetSlotsFileSchema = z.object({
  schemaVersion: z.literal(1),
  slots: z.record(
    z.string(),
    z.object({
      /** Absolute URL (/assets/...) or path relative to game/ (uploads/...). */
      url: z.string().min(1),
      /** Manifest id when the file comes from the shared library. */
      assetId: z.string().optional(),
      /** `hero` slot filled from the hero index (GB-002): everything a game needs about it. */
      heroId: z.string().optional(),
      name: z.object({ fr: z.string(), en: z.string() }).optional(),
      /** How the picture is drawn: `side` (profile, faces right), `rotate` (top view, faces right), `rotate-up` (top view, faces up), `front`. */
      facing: z.enum(['side', 'rotate', 'rotate-up', 'front']).optional(),
      pixelArt: z.boolean().optional(),
      /** Squashed picture of an enemy slot, shown when it is stomped or hit (GB-068). */
      hurtUrl: z.string().optional(),
      /** Still picture of the hero, for the studio (the model of a 3D hero has none). */
      preview: z.string().optional(),
      /** 3D scenery model (GB-117): target height in world units. */
      modelHeight: z.number().positive().max(40).optional(),
      /** 3D scenery model of the `island` layout: stands on the sea near the coast (boats). */
      water: z.boolean().optional(),
      /** 3D scenery model: how often the layouts draw it among the models of its role (default 1). */
      weight: z.number().positive().max(10).optional(),
      /**
       * 3D scenery assembled from several models (a windmill: tower, roof, sails). The first piece
       * is the `url` of the slot. `at`, `scale` are in the native units of the model files and the
       * whole assembly is scaled to `modelHeight`; `rotY` is in degrees; `spin` makes a piece turn
       * around its own origin (radians per second).
       */
      parts: z
        .array(
          z.object({
            url: z.string().min(1),
            at: z.tuple([z.number(), z.number(), z.number()]).optional(),
            rotY: z.number().optional(),
            scale: z.union([z.number(), z.tuple([z.number(), z.number(), z.number()])]).optional(),
            spin: z.object({ axis: z.enum(['x', 'y', 'z']), speed: z.number() }).optional(),
          }),
        )
        .min(1)
        .max(16)
        .optional(),
      /** Rectangle of `preview` when it is a sheet (GB-064). */
      previewRect: SheetRectSchema.optional(),
      /** 2D animation frames as URLs: `idle`, `walk`, `jump`, `hurt`. */
      frames: z.record(z.string(), z.array(z.string())).optional(),
      /** Rectangle of each frame when the frames are parts of a sheet (GB-064). */
      rects: z.record(z.string(), z.array(SheetRectSchema)).optional(),
      /** Opaque background colour of the sheet of the hero, made transparent (`#rrggbb`). */
      keyColor: KeyColorSchema.optional(),
      /**
       * Animation of the slot (GB-022 step E, theme slots): an entry of animations.json as played
       * by /vendor/gb-anim.js. `url` stays the still picture, so games that ignore it still work.
       */
      animation: z
        .object({
          id: z.string(),
          fps: z.number().positive(),
          loop: z.boolean(),
          width: z.number().int().positive(),
          height: z.number().int().positive(),
          /** Opaque background colour of the sheet the frames come from, made transparent. */
          keyColor: KeyColorSchema.optional(),
          frames: z
            .array(
              z.object({
                path: z.string(),
                x: z.number().int().optional(),
                y: z.number().int().optional(),
                w: z.number().int().optional(),
                h: z.number().int().optional(),
              }),
            )
            .min(1),
        })
        .optional(),
      /**
       * Written by the wizard from the theme (or the tags): a theme change may repaint it (GB-108).
       * A slot without it was chosen by the child or the companion and is never repainted.
       */
      from: z.literal('theme').optional(),
      /** Where the picture comes from (also written to game/credits.json). */
      credit: z.object({ source: z.string(), author: z.string().optional() }).optional(),
    }),
  ),
  /**
   * Theme the slots were filled from (GB-022): games with a theme use their slots only and skip
   * the global manifest lookup (which would pick a picture of any style).
   */
  theme: z.string().optional(),
});
export type AssetSlotsFile = z.infer<typeof AssetSlotsFileSchema>;

// ---------------------------------------------------------------------------------------------
// postMessage protocol between the studio (parent window) and the game (sandboxed iframe).
// ---------------------------------------------------------------------------------------------

/** studio -> game */
export const StudioToGameMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('config:update'), config: GameConfigValuesSchema }),
  z.object({ type: z.literal('restart') }),
  /** Ask the game for a picture of its canvas (home thumbnail, GB-001). Answered by `screenshot`. */
  z.object({ type: z.literal('screenshot:request'), maxWidth: z.number().int().min(64).max(1280) }),
]);
export type StudioToGameMessage = z.infer<typeof StudioToGameMessageSchema>;

/** game -> studio */
export const GameToStudioMessageSchema = z.discriminatedUnion('type', [
  /** Sent once the game has booted and is ready to receive config:update. */
  z.object({ type: z.literal('ready') }),
  /** Uncaught error or failed load. The studio can forward it to the AI as a repair request. */
  z.object({ type: z.literal('error'), message: z.string(), stack: z.string().optional() }),
  /** Free-form gameplay event, e.g. {name:'score', data:{value:12}}, 'win', 'lose', 'coin'. */
  z.object({ type: z.literal('event'), name: z.string(), data: z.unknown().optional() }),
  /** Answer to `screenshot:request`: a JPEG data URL of the canvas, or null when there is none. */
  z.object({ type: z.literal('screenshot'), dataUrl: z.string().nullable() }),
]);
export type GameToStudioMessage = z.infer<typeof GameToStudioMessageSchema>;

/** Events every template SHOULD emit (the studio may show them, e.g. score). */
export const STANDARD_GAME_EVENTS = ['score', 'lives', 'win', 'lose', 'restart'] as const;

/**
 * Copy of a ready-to-use game config; re-exported for convenience so templates tests can import
 * a single schema.
 */
export { GameConfigSchema };

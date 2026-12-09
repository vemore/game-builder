import { existsSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import {
  AssetKindSchema,
  PACK_VIEWS,
  STYLE_IDS,
  THEME_IDS,
  assetUrl,
  type AnimationEntry,
  type AssetKind,
  type PackEntry,
  type PackIndex,
} from '@game-builder/shared';
import type { AnimationIndex } from '../assets/animation-index';
import type { AssetIndex } from '../assets/asset-index';
import { isInside } from '../util/fs';
import { slugify } from '../util/names';
import { searchHeroes, setHero, type HeroToolDeps } from './hero-tools';
import { listThemes, setTheme, type ThemeToolDeps, type ThemeToolState } from './theme-tools';
import { INVENTED_THEME, type ThemeContext } from './theme-context';

export const ASSET_MCP_SERVER = 'assets';
export const SEARCH_ASSETS_TOOL = `mcp__${ASSET_MCP_SERVER}__search_assets`;
export const COPY_ASSET_TOOL = `mcp__${ASSET_MCP_SERVER}__copy_asset`;
export const GET_ANIMATION_TOOL = `mcp__${ASSET_MCP_SERVER}__get_animation`;
export const THEME_INFO_TOOL = `mcp__${ASSET_MCP_SERVER}__theme_info`;
export const SEARCH_HEROES_TOOL = `mcp__${ASSET_MCP_SERVER}__search_heroes`;
export const SET_HERO_TOOL = `mcp__${ASSET_MCP_SERVER}__set_hero`;
export const LIST_THEMES_TOOL = `mcp__${ASSET_MCP_SERVER}__list_themes`;
export const SET_THEME_TOOL = `mcp__${ASSET_MCP_SERVER}__set_theme`;

const text = (value: unknown) => ({
  content: [
    { type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value) },
  ],
});

/** Which packs a search may return (see {@link SearchArgs.scope}). */
export type SearchScope = 'theme' | 'compatible' | 'all';

/** Animations listed per search (details come from get_animation: token budget). */
const MAX_ANIMATIONS_LISTED = 12;
/** Sounds, music and fonts are out of themes (GB-022 decision 7): never hidden by the scope. */
const THEME_FREE_KINDS: ReadonlySet<AssetKind> = new Set(['sound', 'music', 'font']);

export interface AssetToolDeps {
  assets: AssetIndex;
  animations?: Pick<AnimationIndex, 'animatedPaths' | 'find' | 'forPath' | 'get'>;
  packs?: { index(): Promise<PackIndex> };
  gameDir: string;
  /** The project's theme; null = no theme: the search keeps its original behaviour. */
  themeContext?: ThemeContext | null;
  /**
   * The hero tools (GB-088: `search_heroes`, `set_hero`); absent = the server has no hero tools.
   * `gameDir` is shared with the other asset tools.
   */
  hero?: Omit<HeroToolDeps, 'gameDir'>;
  /**
   * The theme tools (GB-098: `list_themes`, `set_theme`); absent = the server has no theme
   * tools. Changing the theme updates the theme the search tools and the hero tools read.
   */
  theme?: ThemeToolDeps;
}

export interface SearchArgs {
  query?: string;
  kind?: AssetKind | 'animation';
  tags?: string[];
  library?: string;
  pack?: string;
  theme?: string;
  scope?: SearchScope;
  style?: string;
  view?: string;
  animated?: boolean;
  limit?: number;
}

function animationSummary(a: AnimationEntry, fit?: string) {
  const first = a.frames[0]!;
  return {
    id: a.id,
    pack: a.library,
    ...(fit && { fit }),
    subject: a.subject,
    action: a.action,
    frameCount: a.frames.length,
    fps: a.fps,
    loop: a.loop,
    image: assetUrl({ path: first.path }),
    ...(first.w && first.h && { rect: [first.x ?? 0, first.y ?? 0, first.w, first.h] }),
    width: a.width,
    height: a.height,
  };
}

/** Pack ids that satisfy the theme / style / view filters, or null when none was asked. */
function filteredPacks(args: SearchArgs, index: PackIndex | null): Set<string> | null {
  if (!index || (!args.theme && !args.style && !args.view)) return null;
  return new Set(
    index.packs
      .filter(
        (p) =>
          (!args.theme || (p.themes as string[]).includes(args.theme)) &&
          (!args.style || (p.styles as string[]).includes(args.style)) &&
          (!args.view || (p.views as string[]).includes(args.view)),
      )
      .map((p) => p.id),
  );
}

/**
 * search_assets: the shared library, narrowed to the theme. With a theme the default scope is
 * `compatible` (theme packs, then compatible packs); `all` has to be asked for. Results carry
 * their `pack` and `fit` (theme / compatible / other) and the animations of the pictures found.
 */
export async function searchAssets(deps: AssetToolDeps, args: SearchArgs) {
  const { assets, animations } = deps;
  const ctx = deps.themeContext ?? null;
  const index = deps.packs ? await deps.packs.index() : null;
  const explicitPack = args.pack ?? args.library;

  const themeSet = new Set(ctx?.themePacks ?? []);
  const compatibleSet = new Set(ctx?.compatiblePacks ?? []);
  const hasPacks = themeSet.size > 0 || ctx?.themeId === INVENTED_THEME;
  const scope: SearchScope = args.scope ?? (ctx && hasPacks ? 'compatible' : 'all');
  const scoped = ctx !== null && scope !== 'all';
  const inScope = (library: string) =>
    scope === 'theme' ? themeSet.has(library) : themeSet.has(library) || compatibleSet.has(library);
  const filtered = filteredPacks(args, index);
  const allowed = (library: string, kind: string) => {
    if (explicitPack) return library === explicitPack;
    if (THEME_FREE_KINDS.has(kind as AssetKind)) return !filtered || filtered.has(library);
    if (scoped && !inScope(library)) return false;
    return !filtered || filtered.has(library);
  };
  const tier = (library: string) =>
    !ctx ? 0 : themeSet.has(library) ? 0 : compatibleSet.has(library) ? 1 : 2;
  const fitOf = (library: string) =>
    !ctx
      ? undefined
      : themeSet.has(library)
        ? 'theme'
        : compatibleSet.has(library)
          ? 'compatible'
          : 'other';
  const limit = args.limit ?? 20;

  const notes: string[] = [];
  if (scoped && !explicitPack && !themeSet.size) {
    notes.push('This theme has no image pack: draw the images in code, in the chosen style.');
  }

  // Animations only (kind: animation).
  if (args.kind === 'animation') {
    if (!animations) return { total: 0, scope, animations: [] };
    const found = await animations.find({ q: args.query, tier, limit: 500 });
    const kept = found.animations.filter((a) => allowed(a.library, 'sprite'));
    return {
      total: kept.length,
      scope,
      ...(notes.length && { note: notes.join(' ') }),
      animations: kept.slice(0, limit).map((a) => animationSummary(a, fitOf(a.library))),
    };
  }

  const animatedPaths = args.animated && animations ? await animations.animatedPaths() : null;
  const result = await assets.search(
    {
      q: args.query,
      kind: args.kind,
      tag: args.tags,
      library: explicitPack,
      limit,
      offset: 0,
    },
    {
      tier,
      accept: (e) => allowed(e.library, e.kind) && (!animatedPaths || animatedPaths.has(e.path)),
    },
  );

  // Animations of the pictures found (deduplicated, in result order).
  const seen = new Set<string>();
  const found: AnimationEntry[] = [];
  if (animations) {
    for (const e of result.entries) {
      for (const a of await animations.forPath(e.path)) {
        if (seen.has(a.id)) continue;
        seen.add(a.id);
        found.push(a);
      }
    }
  }

  return {
    total: result.total,
    scope,
    ...(notes.length && { note: notes.join(' ') }),
    entries: result.entries.map((e) => ({
      id: e.id,
      pack: e.library,
      ...(ctx && { fit: fitOf(e.library) }),
      kind: e.kind,
      tags: e.tags,
      url: assetUrl(e),
      ...(e.width && { width: e.width }),
      ...(e.height && { height: e.height }),
      ...(e.durationSec && { durationSec: e.durationSec }),
    })),
    ...(found.length && {
      animations: found
        .slice(0, MAX_ANIMATIONS_LISTED)
        .map((a) => animationSummary(a, fitOf(a.library))),
    }),
  };
}

function constName(a: AnimationEntry): string {
  return `ANIM_${`${a.subject}_${a.action}`.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
}

/** get_animation: the whole animation and ready-to-use snippets for /vendor/gb-anim.js. */
export async function getAnimation(deps: AssetToolDeps, id: string) {
  const entry = await deps.animations?.get(id);
  if (!entry) return { error: `Unknown animation id: ${id}. Use search_assets to find one.` };
  const name = constName(entry);
  const key = slugify(`${entry.subject}-${entry.action}`, 48) || 'anim';
  const data = {
    id: entry.id,
    fps: entry.fps,
    loop: entry.loop,
    width: entry.width,
    height: entry.height,
    frames: entry.frames,
  };
  const phaser = [
    `import { loadAnimation, textureOf, firstFrame } from '/vendor/gb-anim.js';`,
    `import { ${name} } from './animations.js'; // paste "data" there: export const ${name} = {...};`,
    `// preload():  loadAnimation(this, ${name}, '${key}');`,
    `// create():   this.add.sprite(x, y, textureOf(${name}), firstFrame(${name})).setOrigin(0.5, 1).play('${key}');`,
    `// Pixel art: set pixelArt: true in the Phaser game config to keep the pixels sharp.`,
  ].join('\n');
  const canvas = [
    `import { loadAnimationFrames, drawAnimationFrame } from '/vendor/gb-anim.js';`,
    `import { ${name} } from './animations.js'; // paste "data" there: export const ${name} = {...};`,
    `const loaded = await loadAnimationFrames(${name}); // null when a picture is missing`,
    `// every frame: ctx.imageSmoothingEnabled = false (pixel art only);`,
    `//   if (loaded) drawAnimationFrame(ctx, loaded, performance.now(), x, y, w, h);`,
  ].join('\n');
  return {
    id: entry.id,
    pack: entry.library,
    subject: entry.subject,
    action: entry.action,
    fps: entry.fps,
    loop: entry.loop,
    width: entry.width,
    height: entry.height,
    frameCount: entry.frames.length,
    frameUrls: entry.frames.map((f) => assetUrl({ path: f.path })),
    frameRects: entry.frames.some((f) => f.w)
      ? entry.frames.map((f) => (f.w ? [f.x ?? 0, f.y ?? 0, f.w, f.h] : null))
      : undefined,
    data,
    snippets: { phaser, canvas },
    note:
      'Frames are drawn bottom-centred: use setOrigin(0.5, 1) / the bottom of the box. ' +
      'The frame rate (fps) can be changed in the data to make it faster or slower.',
  };
}

function packFacts(p: PackEntry) {
  return {
    id: p.id,
    name: p.name,
    role: p.role,
    views: p.views,
    contents: p.contents,
    ...(p.resolution && { resolution: p.resolution }),
    ...(p.tileSize && { tileSize: p.tileSize }),
    entries: p.entries,
    ...(p.animations && { animations: p.animations }),
  };
}

/** theme_info: the project's theme, its main pack and compatible packs. */
export async function themeInfo(deps: AssetToolDeps) {
  const ctx = deps.themeContext ?? null;
  if (!ctx) {
    return {
      theme: null,
      note: 'This game has no theme: search the library with the style tags of the game.',
    };
  }
  const theme = {
    id: ctx.themeId,
    name: ctx.label,
    ...(ctx.style && { style: ctx.style }),
    ...(ctx.views.length && { views: ctx.views }),
    ...(ctx.description && { description: ctx.description }),
  };
  if (ctx.themeId === INVENTED_THEME) {
    return {
      theme,
      themePacks: [],
      compatiblePacks: [],
      note: 'Invented theme: there is no image pack. Draw every image in code, in the chosen style.',
    };
  }
  const index = deps.packs ? await deps.packs.index() : null;
  const byId = new Map((index?.packs ?? []).map((p) => [p.id, p]));
  const facts = (ids: string[]) =>
    ids.map((id) => {
      const p = byId.get(id);
      return p ? packFacts(p) : { id };
    });
  return {
    theme,
    mainPack: ctx.mainPack,
    themePacks: facts(ctx.themePacks),
    compatiblePacks: facts(ctx.compatiblePacks),
    note: ctx.themePacks.length
      ? 'Order: theme packs first, then compatible packs, then draw in code in the style. ' +
        'Never use a picture of another pack: its style or size would not match.'
      : 'No image pack matches this theme: draw the images in code, in the chosen style.',
  };
}

/**
 * In-process MCP server exposing the shared CC0 library to the AI:
 *  - search_assets: search data/assets/manifest.json, narrowed to the project's theme packs and
 *    compatible packs, with the animations of the pictures found;
 *  - get_animation: the frames of one animation and how to play them (/vendor/gb-anim.js);
 *  - theme_info: the project's theme, its main pack and compatible packs;
 *  - copy_asset: copy one asset into game/assets/ when the game needs a local copy;
 *  - search_heroes / set_hero (GB-088): the playable characters of the hero index, and the
 *    replacement of the `hero` slot of assets.json;
 *  - list_themes / set_theme (GB-098): the themes the game can take, and the change of theme.
 * The AI never gets direct access to data/assets/.
 */
export function createAssetMcpServer(options: AssetToolDeps) {
  const { assets, gameDir } = options;
  // What a theme change (set_theme) updates for the tools called after it, in the same turn.
  const state: ThemeToolState | null = options.theme
    ? { project: options.theme.project, themeContext: options.themeContext ?? null }
    : null;
  const deps = (): AssetToolDeps =>
    state ? { ...options, themeContext: state.themeContext } : options;

  const search = tool(
    'search_assets',
    'Search the shared CC0 asset library (sprites, tilesets, 3D models, sounds, music, UI, fonts). ' +
      'Returns entries with their id, pack, kind, tags and the absolute URL ("url") the game can load ' +
      'directly (e.g. this.load.image(key, url)). Query with simple English words (hero, coin, tree...). ' +
      'With a theme, only the theme packs and their compatible packs are searched (scope "compatible", ' +
      'theme packs first; "fit" tells which); pass scope "all" only to look at other packs, whose ' +
      'pictures do not match the style. "animations" lists the animations of the pictures found ' +
      '(use get_animation for the frames); animated: true keeps only animated pictures; ' +
      'kind: "animation" returns animations only.',
    {
      query: z.string().max(200).optional().describe('English keywords, e.g. "knight pixel"'),
      kind: z.enum([...AssetKindSchema.options, 'animation']).optional(),
      tags: z.array(z.string()).max(8).optional().describe('All of these tags must match'),
      library: z.string().optional(),
      pack: z.string().optional().describe('Only this pack id (same as library)'),
      theme: z.enum(THEME_IDS).optional().describe('Only packs of this theme'),
      scope: z
        .enum(['theme', 'compatible', 'all'])
        .optional()
        .describe(
          'theme = theme packs only; compatible = + compatible packs (default); all = everything',
        ),
      style: z.enum(STYLE_IDS).optional().describe('Only packs of this visual style'),
      view: z.enum(PACK_VIEWS).optional().describe('Only packs seen from this side'),
      animated: z.boolean().optional().describe('Only pictures that are part of an animation'),
      limit: z.number().int().min(1).max(50).optional(),
    },
    async (args) => text(await searchAssets(deps(), args)),
    { annotations: { readOnlyHint: true } },
  );

  const animation = tool(
    'get_animation',
    'Get one animation (id from search_assets): its frames, frame rate and ready-to-use code for ' +
      '/vendor/gb-anim.js (Phaser and Canvas).',
    { id: z.string().min(1).describe('Animation id returned by search_assets') },
    async (args) => {
      const result = await getAnimation(deps(), args.id);
      return 'error' in result ? { ...text(result.error), isError: true } : text(result);
    },
    { annotations: { readOnlyHint: true } },
  );

  const info = tool(
    'theme_info',
    'The theme of this game: its name, style, main image pack and compatible packs with what they ' +
      'contain. Use it to plan which pictures the game can take from the library.',
    {},
    async () => text(await themeInfo(deps())),
    { annotations: { readOnlyHint: true } },
  );

  const copy = tool(
    'copy_asset',
    'Copy one asset of the shared library into the game folder (game/assets/<name>). Only use it ' +
      'when a local copy is really needed; referencing the asset URL from search_assets is preferred. ' +
      'Returns the relative path to use from the game code.',
    {
      assetId: z.string().min(1).describe('Asset id returned by search_assets'),
      name: z.string().max(60).optional().describe('Optional file base name, e.g. "hero"'),
    },
    async (args) => {
      const entry = await assets.get(args.assetId);
      if (!entry) return { ...text(`Unknown asset id: ${args.assetId}`), isError: true };
      const source = join(assets.assetsDir, entry.path);
      if (!isInside(assets.assetsDir, source) || !existsSync(source)) {
        return { ...text(`Asset file missing: ${args.assetId}`), isError: true };
      }
      const ext = extname(entry.path).toLowerCase();
      const base = slugify(args.name ?? basename(entry.path, ext), 48) || 'asset';
      const targetDir = join(gameDir, 'assets');
      await mkdir(targetDir, { recursive: true });
      let name = `${base}${ext}`;
      for (let i = 2; existsSync(join(targetDir, name)); i++) name = `${base}-${i}${ext}`;
      await copyFile(source, join(targetDir, name));
      return text({ path: `assets/${name}`, assetId: entry.id });
    },
  );

  // The hero tools read the project of the moment: a theme change updates it.
  const heroDeps = (): HeroToolDeps | null =>
    options.hero
      ? { ...options.hero, project: state?.project ?? options.hero.project, gameDir }
      : null;
  const heroTools = options.hero
    ? [
        tool(
          'search_heroes',
          'Search the playable characters (heroes) of the library, the same list as the hero step ' +
            'of the studio. Only heroes that suit this game (2D / 3D, view) are returned, those of ' +
            'the theme and of the game\'s style first ("fit": theme, compatible = same style, ' +
            'other = another style: never mix it in). "animated" tells whether the hero has a walk ' +
            'cycle. Query with simple words (knight, robot, cat...). animated: true keeps the ' +
            "walking heroes only; when none exists in the game's style, the answer says what to do. " +
            'currentHero is the hero now in the game. sheet: true = "image" is a whole sheet and ' +
            'the hero one rectangle of it: use set_hero, never that picture directly.',
          {
            query: z.string().max(200).optional().describe('Words in French or English'),
            animated: z.boolean().optional().describe('Only heroes with a walk animation'),
            scope: z
              .enum(['style', 'all'])
              .optional()
              .describe('style = the style of the game (default); all = every style, to look only'),
            limit: z.number().int().min(1).max(50).optional(),
          },
          async (args) => text(await searchHeroes(heroDeps()!, args)),
          { annotations: { readOnlyHint: true } },
        ),
        tool(
          'set_hero',
          'Make a hero of the library (id from search_heroes) the player character: it replaces ' +
            'the "hero" slot of assets.json exactly like the hero step of the studio (walk frames, ' +
            'facing, pixel art, credit). The child can undo it. Then check that the game code loads ' +
            'its hero from that slot, and tell the child what you changed.',
          { heroId: z.string().min(1).describe('Hero id returned by search_heroes') },
          async (args) => {
            const result = await setHero(heroDeps()!, args.heroId);
            return 'error' in result ? { ...text(result.error), isError: true } : text(result);
          },
        ),
      ]
    : [];

  const themeTools =
    options.theme && state
      ? [
          tool(
            'list_themes',
            'The themes this game can take: those of its visual style that have pictures in its view ' +
              '(side, top-down, 3D), with the current one. Use it when the child wants another ' +
              'theme, then call set_theme with an id of the list. "invented" (no image pack) is ' +
              'always possible: you then draw everything in code.',
            {},
            async () => text(await listThemes(options.theme!, state)),
            { annotations: { readOnlyHint: true } },
          ),
          tool(
            'set_theme',
            'Change the theme of the game (id from list_themes), exactly like the theme card of ' +
              'the studio: colours, ground, enemies, items and scenery follow the new theme, except ' +
              'what the child changed. Never edit the theme of assets.json by hand. The answer ' +
              'says what to do next (for a game you wrote yourself: replace its pictures). The ' +
              'child can undo it from the step history. Tell the child what you changed.',
            {
              themeId: z.string().min(1).describe('Theme id returned by list_themes'),
              description: z
                .string()
                .max(300)
                .optional()
                .describe('Only for the "invented" theme: what the scenery looks like'),
            },
            async (args) => {
              const result = await setTheme(options.theme!, state, args);
              return 'error' in result ? { ...text(result.error), isError: true } : text(result);
            },
          ),
        ]
      : [];

  return createSdkMcpServer({
    name: ASSET_MCP_SERVER,
    version: '1.3.0',
    tools: [search, animation, info, copy, ...heroTools, ...themeTools],
  });
}

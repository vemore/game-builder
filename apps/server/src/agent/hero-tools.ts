import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AssetSlotsFileSchema,
  HERO_ANIMATIONS,
  assetUrl,
  heroFitsProject,
  heroName,
  heroSlotValue,
  viewOf,
  type AssetSlotsFile,
  type HeroEntry,
  type HeroResult,
  type Locale,
  type PackIndex,
  type Project,
} from '@game-builder/shared';
import { heroFitFor } from '../assets/hero-fit';
import type { HeroIndex } from '../assets/hero-index';
import { readJson, writeJson } from '../util/fs';

/**
 * Hero tools of the companion (GB-088): the playable characters of the library (`heroes.json`,
 * the same index as the studio's hero step) and the replacement of the `hero` slot. Setting a
 * hero goes through `heroSlotValue`, the exact slot value the studio writes (walk frames,
 * facing, pixel art, credit...), so a hero chosen by the companion behaves like one chosen by
 * the child. The change is a file of the game folder: it is undone like any other AI turn.
 */

/** Which heroes a search may return. `style` keeps the heroes of the game's style (default). */
export type HeroScope = 'style' | 'all';

/** Heroes listed per search (token budget). */
const MAX_HEROES_LISTED = 20;

export interface HeroToolDeps {
  heroes: Pick<HeroIndex, 'search' | 'get'>;
  packs?: { index(): Promise<PackIndex> };
  gameDir: string;
  /** The project: its genre, dimension, style and theme decide which heroes suit the game. */
  project: Pick<Project, 'genre' | 'dimension' | 'style' | 'theme'> &
    Partial<Pick<Project, 'wizard'>>;
  locale: Locale;
  /** Kinds the template's `hero` slot accepts (`sprite`, `model`); empty = anything. */
  heroSlotKinds?: readonly string[];
}

export interface SearchHeroesArgs {
  query?: string;
  /** Only heroes with a walk animation (two frames or more, or a 3D model). */
  animated?: boolean;
  scope?: HeroScope;
  limit?: number;
}

const walkFrames = (hero: HeroEntry): number => hero.frames?.walk?.length ?? 0;
/** A walking hero: a 2D walk cycle, or a 3D model (its own clips). */
const isAnimated = (hero: HeroEntry): boolean => walkFrames(hero) >= 2 || Boolean(hero.model);

/** The pictures of the hero are rectangles of a sheet (GB-064): its urls show the whole sheet. */
const isSheetHero = (hero: HeroEntry): boolean => Boolean(hero.imageRect || hero.frameRects);

const SHEET_NOTE =
  'This hero is a rectangle of a sheet (slots.hero.rects, keyColor = background colour to make ' +
  'transparent): never load slots.hero.url or frames directly, use loadHeroTextures (Phaser) or ' +
  'loadHeroImages (canvas) of /vendor/gb-hero.js, which cut the poses out. ';

const ROTATE_UP_NOTE =
  'facing rotate-up = seen from above, nose up: a game that turns its hero adds a quarter turn ' +
  '(angle + Math.PI / 2); a shooter that always goes up leaves it as it is. ';

/** What to do about the walk: a ship seen from above is turned, not bounced. */
function walkNote(hero: HeroEntry): string {
  if (isAnimated(hero)) {
    return 'The walk frames are in the slot: the games swap them while the hero moves. ';
  }
  return hero.facing === 'rotate-up'
    ? 'This ship has no walk animation and needs none: it glides and turns. '
    : 'This hero has no walk animation: animate it in code (bounce, squash, tilt). ';
}

function heroSummary(hero: HeroResult, locale: Locale) {
  const animations = Object.fromEntries(
    HERO_ANIMATIONS.filter((a) => hero.frames?.[a]?.length).map((a) => [
      a,
      hero.frames![a]!.length,
    ]),
  );
  return {
    id: hero.id,
    name: heroName(hero, locale),
    pack: hero.library,
    fit: hero.fit ?? 'other',
    dimension: hero.dimension,
    views: hero.views,
    facing: hero.facing,
    ...(hero.pixelArt && { pixelArt: true }),
    animated: isAnimated(hero),
    ...(hero.model ? { model: true } : { animations }),
    tags: hero.tags.slice(0, 6),
    // GB-064: the picture is a whole sheet, the hero is only a rectangle of it.
    ...(isSheetHero(hero) && { sheet: true }),
    image: assetUrl({ path: hero.image }),
  };
}

async function readSlots(gameDir: string): Promise<AssetSlotsFile> {
  try {
    return AssetSlotsFileSchema.parse(await readJson(join(gameDir, 'assets.json')));
  } catch {
    return { schemaVersion: 1, slots: {} };
  }
}

/**
 * GB-095: does the game code read its hero from the slot? Looks for `readHero` or `slots.hero` in
 * src/ and index.html. Unreadable or missing code counts as "reads it" (nothing to warn about).
 */
export async function gameReadsHeroSlot(gameDir: string): Promise<boolean> {
  const pattern = /readHero|slots\??\.hero|slots\[['"]hero['"]\]/;
  const files: string[] = [join(gameDir, 'index.html')];
  const walk = async (dir: string, depth: number): Promise<void> => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (depth < 4) await walk(join(dir, e.name), depth + 1);
      } else if (/\.(m?js|html)$/.test(e.name)) files.push(join(dir, e.name));
    }
  };
  await walk(join(gameDir, 'src'), 0);
  let readAny = false;
  for (const f of files) {
    try {
      const code = await readFile(f, 'utf8');
      readAny = true;
      if (pattern.test(code)) return true;
    } catch {
      // missing file
    }
  }
  return !readAny;
}

const NO_HERO_SLOT_NOTE =
  'WARNING: nothing in src/ mentions readHero or slots.hero, so this game draws its hero itself ' +
  'and the change will not show on screen. Edit the code so the hero comes from slots.hero ' +
  '(readHero / loadHeroTextures of /vendor/gb-hero.js) before telling the child it is done. ';

const NO_ANIMATED_NOTE =
  'No animated hero in the style of this game. Do not take a hero of another style: keep the ' +
  'current hero or pick one of the right style (a still one is fine), animate its walk in code ' +
  '(small bounce, squash and stretch, tilt, mirrored steps) and tell the child.';

const NO_MATCH_ANIMATED_NOTE =
  'No animated hero matches these words, but animated heroes exist in the style of this game: ' +
  'try other words (a single simple one, or none at all) with animated: true. Do not animate in ' +
  'code yet.';

/**
 * search_heroes: the heroes of the library that suit the game (dimension, genre / view), the ones
 * of the theme and of the game's style first. Each result says its `fit` (theme / compatible /
 * other: `other` = another style), whether it `animated` (walk cycle) and its animation lengths.
 */
export async function searchHeroes(deps: HeroToolDeps, args: SearchHeroesArgs) {
  const { project, locale } = deps;
  const fit = deps.packs
    ? heroFitFor(await deps.packs.index(), { theme: project.theme, style: project.style })
    : undefined;
  // Without a known style nothing can be said about a "wrong" style: everything is searched.
  const scope: HeroScope = args.scope ?? (fit ? 'style' : 'all');
  const run = async (q: string | undefined) => {
    const res = await deps.heroes.search(
      {
        q,
        genre: project.genre ?? undefined,
        dimension: project.dimension ?? undefined,
        view: viewOf({ ...project.wizard, genre: project.genre, dimension: project.dimension }),
        lng: locale,
        limit: 200,
        offset: 0,
      },
      fit,
    );
    const scoped = res.heroes.filter((h) => scope === 'all' || !fit || h.fit);
    return { total: res.total, scoped, kept: args.animated ? scoped.filter(isAnimated) : scoped };
  };
  const { total: foundTotal, kept } = await run(args.query);
  // Words that match nothing must not read as "no animated hero in this style": check without them.
  let animatedNote: string | undefined;
  if (args.animated && !kept.length) {
    const anyAnimated = args.query?.trim() ? (await run(undefined)).kept.length > 0 : false;
    animatedNote = anyAnimated ? NO_MATCH_ANIMATED_NOTE : NO_ANIMATED_NOTE;
  }
  const current = (await readSlots(deps.gameDir)).slots.hero?.heroId;
  const limit = Math.min(args.limit ?? MAX_HEROES_LISTED, 50);
  return {
    total: kept.length,
    scope,
    ...(current && { currentHero: current }),
    ...(animatedNote && { note: animatedNote }),
    ...(!kept.length &&
      !args.animated &&
      foundTotal > 0 && {
        note: 'No hero of the style of this game matches: try other words, or scope "all" to look at the other styles (their pictures do not match the style).',
      }),
    heroes: kept.slice(0, limit).map((h) => heroSummary(h, locale)),
  };
}

/**
 * set_hero: replace the `hero` slot of game/assets.json with a hero of the index. Refuses a hero
 * that does not suit the game (3D for a 2D game, a side view in a top-down game) or that the
 * slot does not accept. Nothing else of assets.json changes.
 */
export async function setHero(deps: HeroToolDeps, heroId: string) {
  const hero = await deps.heroes.get(heroId);
  if (!hero) return { error: `Unknown hero id: ${heroId}. Use search_heroes to find one.` };
  const { project, locale } = deps;
  const view = viewOf({ ...project.wizard, genre: project.genre, dimension: project.dimension });
  if (!heroFitsProject(hero, project.genre ?? undefined, project.dimension ?? undefined, view)) {
    return {
      error: `Hero ${heroId} does not suit this game (${hero.dimension}, view ${hero.views.join('/')}): use search_heroes, which only lists heroes that fit.`,
    };
  }
  const kind = hero.dimension === '3d' ? 'model' : 'sprite';
  if (deps.heroSlotKinds?.length && !deps.heroSlotKinds.includes(kind)) {
    return { error: `This game's hero slot does not accept a ${kind} hero.` };
  }
  const slots = await readSlots(deps.gameDir);
  const previous = slots.slots.hero?.heroId;
  slots.slots.hero = heroSlotValue(hero) as AssetSlotsFile['slots'][string];
  await writeJson(join(deps.gameDir, 'assets.json'), AssetSlotsFileSchema.parse(slots));
  const fit = deps.packs
    ? heroFitFor(await deps.packs.index(), { theme: project.theme, style: project.style })
    : undefined;
  const fitOfHero = fit?.(hero.library);
  return {
    ok: true,
    hero: heroSummary({ ...hero, ...(fitOfHero && { fit: fitOfHero }) }, locale),
    ...(previous && previous !== hero.id && { previousHero: previous }),
    note:
      walkNote(hero) +
      (isSheetHero(hero) ? SHEET_NOTE : '') +
      (hero.facing === 'rotate-up' ? ROTATE_UP_NOTE : '') +
      (!(await gameReadsHeroSlot(deps.gameDir)) ? NO_HERO_SLOT_NOTE : '') +
      'assets.json is updated; check that the game code takes its hero from slots.hero ' +
      '(readHero of /vendor/gb-hero.js) and not from a picture or a drawing of its own. ' +
      'The child can undo this change from the step history.',
  };
}

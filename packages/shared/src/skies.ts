import type { ThemeId } from './themes';

/**
 * Sky pictures of the 3D games (GB-062): the CC0 Kenney skyboxes are equirectangular PNGs
 * (4096 x 2048, the horizon in the middle row) used as the background of `explore-3d`. They are
 * not manifest entries (a 3D pack indexes its models, not its textures): a theme names the file
 * it wants here and the server writes it into the `sky` slot of `game/assets.json`.
 */
export interface SkyChoice {
  /** Library pack folder (`data/assets/<pack>`). */
  pack: string;
  /** File name inside the pack's `Skyboxes/` folder. */
  file: string;
}

const DAY: SkyChoice = { pack: 'kenney-skyboxes-1', file: 'skybox-day.png' };
const MORNING: SkyChoice = { pack: 'kenney-skyboxes-1', file: 'skybox-morning.png' };
const NIGHT: SkyChoice = { pack: 'kenney-skyboxes-1', file: 'skybox-night.png' };
const ALIEN: SkyChoice = { pack: 'kenney-skyboxes-1', file: 'skybox-alien.png' };
/** The only sky of the starter profile that looks like space (the other ones are in the full one). */
const SPACE_PLAIN: SkyChoice = { pack: 'kenney-skyboxes-1', file: 'skybox-space.png' };
const space = (file: string): SkyChoice => ({ pack: 'kenney-skyboxes-space', file });

/**
 * Skies of each theme, best first: the first file that exists in the library is used (the space
 * pack is only in the full profile). A theme without a good match keeps the plain blue day sky.
 */
export const SKY_BY_THEME: Readonly<Record<ThemeId, readonly SkyChoice[]>> = {
  grassland: [DAY],
  forest: [DAY],
  dungeon: [NIGHT],
  castle: [DAY],
  town: [DAY],
  city: [DAY],
  farm: [MORNING, DAY],
  space: [space('skybox-space-galaxy.png'), SPACE_PLAIN, NIGHT],
  ocean: [DAY],
  pirates: [DAY],
  desert: [MORNING, DAY],
  winter: [DAY],
  candy: [ALIEN, MORNING, DAY],
  industrial: [DAY],
  scifi: [space('skybox-space-nebula.png'), SPACE_PLAIN, NIGHT],
  spooky: [NIGHT],
  food: [MORNING, DAY],
  racing: [DAY],
  animals: [DAY],
  abstract: [space('skybox-space-day.png'), ALIEN, DAY],
};

/** Skies of a theme id, best first; empty for an unknown id (the invented theme has none). */
export function skyChoices(themeId: string | undefined): readonly SkyChoice[] {
  return themeId && Object.hasOwn(SKY_BY_THEME, themeId) ? SKY_BY_THEME[themeId as ThemeId] : [];
}

/** Library path of a sky, relative to the assets folder. */
export function skyPath(choice: SkyChoice): string {
  return `${choice.pack}/Skyboxes/${choice.file}`;
}

/** URL a game loads a sky from (each segment escaped like `assetUrl`). */
export function skyUrl(choice: SkyChoice): string {
  return `/assets/${skyPath(choice).split('/').map(encodeURIComponent).join('/')}`;
}

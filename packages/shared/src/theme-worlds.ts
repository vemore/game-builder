import type { ThemeId } from './themes';

/**
 * Shape of the world of a 3D game (GB-117): the theme picks it, the child can pick another.
 * `island` is a hilly island in the sea, `streets` a grid of city blocks and roads, `plain` a wide
 * open field, `walled` an enclosure ringed by a border.
 *
 * LEAF MODULE: only imports a type.
 */
export const WORLD_LAYOUTS_3D = ['island', 'streets', 'plain', 'walled'] as const;
export type WorldLayout3d = (typeof WORLD_LAYOUTS_3D)[number];

export interface ThemeWorld3d {
  layout: WorldLayout3d;
}

/** World shape of every theme (the 2D-only themes are listed too, so the table is complete). */
export const THEME_WORLDS_3D: Readonly<Record<ThemeId, ThemeWorld3d>> = {
  grassland: { layout: 'island' },
  forest: { layout: 'island' },
  dungeon: { layout: 'walled' },
  castle: { layout: 'walled' },
  town: { layout: 'streets' },
  city: { layout: 'streets' },
  farm: { layout: 'island' },
  space: { layout: 'plain' },
  ocean: { layout: 'island' },
  pirates: { layout: 'island' },
  desert: { layout: 'plain' },
  winter: { layout: 'plain' },
  candy: { layout: 'plain' },
  industrial: { layout: 'streets' },
  scifi: { layout: 'plain' },
  spooky: { layout: 'walled' },
  food: { layout: 'plain' },
  racing: { layout: 'plain' },
  animals: { layout: 'island' },
  abstract: { layout: 'plain' },
};

/** World shape of a theme id, or undefined for an unknown id (the invented theme has none). */
export function themeWorld3d(themeId: string | undefined): ThemeWorld3d | undefined {
  return themeId && Object.hasOwn(THEME_WORLDS_3D, themeId)
    ? THEME_WORLDS_3D[themeId as ThemeId]
    : undefined;
}

/**
 * Shape of the map of a top-down 2D game (GB-145), the 2D counterpart of `WORLD_LAYOUTS_3D`:
 * `meadow` (border of trees, groves, rocks and ponds: natural themes), `streets` (roads and
 * blocks of buildings), `dunes` (sand dunes, rocks, cacti and an oasis), `space` (a starry plain
 * with asteroids and space stations), `islands` (islands in the sea joined by wooden pontoons),
 * `rooms` (rooms and corridors) and `open` (a plain ground with the theme's objects, no trees and
 * no water).
 */
export const MAP_LAYOUTS_2D = [
  'meadow',
  'streets',
  'dunes',
  'space',
  'islands',
  'rooms',
  'open',
] as const;
export type MapLayout2d = (typeof MAP_LAYOUTS_2D)[number];

export interface ThemeMap2d {
  layout: MapLayout2d;
}

/** Map shape of every theme in a top-down 2D game (trees and ponds only for natural themes). */
export const THEME_MAPS_2D: Readonly<Record<ThemeId, ThemeMap2d>> = {
  grassland: { layout: 'meadow' },
  forest: { layout: 'meadow' },
  dungeon: { layout: 'rooms' },
  castle: { layout: 'rooms' },
  town: { layout: 'streets' },
  city: { layout: 'streets' },
  farm: { layout: 'meadow' },
  space: { layout: 'space' },
  ocean: { layout: 'islands' },
  pirates: { layout: 'islands' },
  desert: { layout: 'dunes' },
  winter: { layout: 'meadow' },
  candy: { layout: 'open' },
  industrial: { layout: 'streets' },
  scifi: { layout: 'space' },
  spooky: { layout: 'rooms' },
  food: { layout: 'open' },
  racing: { layout: 'open' },
  animals: { layout: 'meadow' },
  abstract: { layout: 'open' },
};

/** Top-down map shape of a theme id, or undefined for an unknown id (the invented theme has none). */
export function themeMap2d(themeId: string | undefined): ThemeMap2d | undefined {
  return themeId && Object.hasOwn(THEME_MAPS_2D, themeId)
    ? THEME_MAPS_2D[themeId as ThemeId]
    : undefined;
}

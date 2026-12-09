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

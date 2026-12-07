import type { ThemeId } from './themes';

/**
 * Colours of each theme (GB-055, GB-057): the sky and the ground a 2D game of this theme takes
 * for its look, so a desert game is sandy and a space game is dark. A template maps these roles
 * to its own colour parameters (template.json `themeColors`). The colours are saturated enough
 * for the hills drawn between the two to stand out from the sky.
 */
export interface ThemePalette {
  sky: string;
  ground: string;
}

export const THEME_PALETTES: Readonly<Record<ThemeId, ThemePalette>> = {
  grassland: { sky: '#6fc3f2', ground: '#4fb04a' },
  forest: { sky: '#86c5b0', ground: '#2f8f4e' },
  dungeon: { sky: '#3b3656', ground: '#7a7490' },
  castle: { sky: '#8fa9d6', ground: '#8d8a99' },
  town: { sky: '#7fbdea', ground: '#b59a78' },
  city: { sky: '#9db0d0', ground: '#7d8594' },
  farm: { sky: '#8fd0ee', ground: '#8fbf4a' },
  space: { sky: '#1d1c44', ground: '#5d6388' },
  ocean: { sky: '#5cc8e6', ground: '#e0c98a' },
  pirates: { sky: '#74bde4', ground: '#c9a15f' },
  desert: { sky: '#f3bf7c', ground: '#dca24c' },
  winter: { sky: '#8fbfe8', ground: '#dcebf5' },
  candy: { sky: '#ffb3dc', ground: '#ff86bd' },
  industrial: { sky: '#8392a6', ground: '#6b707c' },
  scifi: { sky: '#2b3d75', ground: '#58626e' },
  spooky: { sky: '#4a3770', ground: '#6e4c82' },
  food: { sky: '#ffd88c', ground: '#e8a050' },
  racing: { sky: '#82c8f2', ground: '#6aa84f' },
  animals: { sky: '#8fd1ee', ground: '#7bc05a' },
  abstract: { sky: '#b2a8f2', ground: '#7a6be0' },
};

/** Palette of a theme id, or undefined for an unknown id (the invented theme has none). */
export function themePalette(themeId: string | undefined): ThemePalette | undefined {
  return themeId && Object.hasOwn(THEME_PALETTES, themeId)
    ? THEME_PALETTES[themeId as ThemeId]
    : undefined;
}

import { describe, expect, it } from 'vitest';
import { THEME_IDS } from './themes';
import {
  MAP_LAYOUTS_2D,
  THEME_MAPS_2D,
  THEME_WORLDS_3D,
  WORLD_LAYOUTS_3D,
  themeMap2d,
  themeWorld3d,
} from './theme-worlds';

describe('3D world shape of the themes (GB-117)', () => {
  it('gives every theme a valid shape', () => {
    for (const id of THEME_IDS) {
      expect(WORLD_LAYOUTS_3D, id).toContain(THEME_WORLDS_3D[id].layout);
    }
  });

  it('shapes the worlds after the theme', () => {
    expect(themeWorld3d('city')?.layout).toBe('streets');
    expect(themeWorld3d('forest')?.layout).toBe('island');
    expect(themeWorld3d('castle')?.layout).toBe('walled');
    expect(themeWorld3d('space')?.layout).toBe('plain');
  });

  it('has no shape for the invented theme, an unknown id or no theme', () => {
    expect(themeWorld3d('invented')).toBeUndefined();
    expect(themeWorld3d('toString')).toBeUndefined();
    expect(themeWorld3d(undefined)).toBeUndefined();
  });
});

describe('top-down 2D map shape of the themes (GB-145)', () => {
  it('gives every theme a valid shape', () => {
    for (const id of THEME_IDS) {
      expect(MAP_LAYOUTS_2D, id).toContain(THEME_MAPS_2D[id].layout);
    }
  });

  it('keeps the meadow (trees, ponds) for natural themes only', () => {
    const meadow = THEME_IDS.filter((id) => THEME_MAPS_2D[id].layout === 'meadow');
    expect(meadow.sort()).toEqual(['animals', 'farm', 'forest', 'grassland', 'winter']);
    expect(themeMap2d('city')?.layout).toBe('streets');
    expect(themeMap2d('desert')?.layout).toBe('dunes');
    expect(themeMap2d('space')?.layout).toBe('space');
    expect(themeMap2d('pirates')?.layout).toBe('islands');
    expect(themeMap2d('dungeon')?.layout).toBe('rooms');
    expect(themeMap2d('candy')?.layout).toBe('open');
  });

  it('has no shape for the invented theme, an unknown id or no theme', () => {
    expect(themeMap2d('invented')).toBeUndefined();
    expect(themeMap2d('toString')).toBeUndefined();
    expect(themeMap2d(undefined)).toBeUndefined();
  });
});

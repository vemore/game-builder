import { describe, expect, it } from 'vitest';
import { THEME_IDS } from './themes';
import { THEME_WORLDS_3D, WORLD_LAYOUTS_3D, themeWorld3d } from './theme-worlds';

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

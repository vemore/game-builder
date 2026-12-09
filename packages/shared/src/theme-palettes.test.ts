import { describe, expect, it } from 'vitest';
import { computeThemeValues } from './template';
import { THEME_IDS } from './themes';
import { THEME_PALETTES, themePalette } from './theme-palettes';

describe('theme palettes (GB-055, GB-057)', () => {
  it('has a sky and a ground colour for every theme', () => {
    for (const id of THEME_IDS) {
      expect(THEME_PALETTES[id].sky).toMatch(/^#[0-9a-f]{6}$/);
      expect(THEME_PALETTES[id].ground).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('gives a desert a sandy ground and a space game a dark sky', () => {
    expect(themePalette('desert')?.ground).toBe('#dca24c');
    expect(themePalette('space')?.sky).toBe('#1d1c44');
    expect(themePalette('invented')).toBeUndefined();
    expect(themePalette('toString')).toBeUndefined();
    expect(themePalette(undefined)).toBeUndefined();
  });

  it('maps the roles to the colour parameters of the template', () => {
    const meta = { themeColors: { sky: 'skyColor', ground: 'groundColor' } };
    expect(computeThemeValues(meta, 'desert')).toEqual({
      skyColor: THEME_PALETTES.desert.sky,
      groundColor: THEME_PALETTES.desert.ground,
    });
    expect(computeThemeValues({ themeColors: { ground: 'grassColor' } }, 'desert')).toEqual({
      grassColor: THEME_PALETTES.desert.ground,
    });
    expect(computeThemeValues({}, 'desert')).toEqual({});
    expect(computeThemeValues(meta, 'invented')).toEqual({});
  });

  it('also gives the 3D world shape of the theme (GB-117)', () => {
    const meta = {
      themeColors: { sky: 'skyColor', ground: 'groundColor' },
      themeWorld: { layout: 'worldLayout' },
    };
    expect(computeThemeValues(meta, 'city')).toEqual({
      skyColor: THEME_PALETTES.city.sky,
      groundColor: THEME_PALETTES.city.ground,
      worldLayout: 'streets',
    });
    expect(computeThemeValues(meta, 'invented')).toEqual({});
    // A template that maps no shape keeps its own.
    expect(computeThemeValues({ themeColors: meta.themeColors }, 'city')).not.toHaveProperty(
      'worldLayout',
    );
  });

  it('also gives the top-down 2D map shape of the theme (GB-145)', () => {
    const meta = { themeColors: { ground: 'grassColor' }, themeWorld: { map: 'mapLayout' } };
    expect(computeThemeValues(meta, 'city')).toEqual({
      grassColor: THEME_PALETTES.city.ground,
      mapLayout: 'streets',
    });
    expect(computeThemeValues(meta, 'forest')).toMatchObject({ mapLayout: 'meadow' });
    expect(computeThemeValues(meta, 'invented')).toEqual({});
  });
});

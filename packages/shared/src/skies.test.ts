import { describe, expect, it } from 'vitest';
import { SKY_BY_THEME, skyChoices, skyName, skyPath, skyUrl } from './skies';
import { THEME_IDS } from './themes';

describe('sky pictures of the 3D games (GB-062)', () => {
  it('has at least one sky for every theme, ending with a pack of the starter profile', () => {
    for (const id of THEME_IDS) {
      const list = SKY_BY_THEME[id];
      expect(list.length, id).toBeGreaterThan(0);
      expect(list[list.length - 1]?.pack, id).toBe('kenney-skyboxes-1');
    }
  });

  it('gives space-like themes a space sky and the other ones a daylight one', () => {
    expect(skyChoices('space')[0]?.file).toBe('skybox-space-galaxy.png');
    expect(skyChoices('scifi')[0]?.pack).toBe('kenney-skyboxes-space');
    expect(skyChoices('grassland')[0]?.file).toBe('skybox-day.png');
    expect(skyChoices('spooky')[0]?.file).toBe('skybox-night.png');
  });

  it('names every sky of every theme in both languages (credits list)', () => {
    for (const list of Object.values(SKY_BY_THEME)) {
      for (const choice of list) {
        const name = skyName(choice);
        expect(name.fr, choice.file).not.toBe('Ciel');
        expect(name.en, choice.file).not.toBe('Sky');
      }
    }
    expect(skyName({ pack: 'x', file: 'unknown.png' })).toEqual({ fr: 'Ciel', en: 'Sky' });
  });

  it('knows no sky for the invented theme or an unknown id', () => {
    expect(skyChoices('invented')).toEqual([]);
    expect(skyChoices('toString')).toEqual([]);
    expect(skyChoices(undefined)).toEqual([]);
  });

  it('builds the library path and the URL of a sky', () => {
    const choice = { pack: 'kenney-skyboxes-1', file: 'skybox-day.png' };
    expect(skyPath(choice)).toBe('kenney-skyboxes-1/Skyboxes/skybox-day.png');
    expect(skyUrl(choice)).toBe('/assets/kenney-skyboxes-1/Skyboxes/skybox-day.png');
  });
});

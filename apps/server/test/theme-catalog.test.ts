import { describe, expect, it } from 'vitest';
import {
  buildPackIndex,
  themeLayoutFor,
  type AnimationEntry,
  type AssetManifestEntry,
  type HeroEntry,
  type PackEntry,
} from '@game-builder/shared';
import { ThemeCatalog } from '../src/assets/theme-catalog';

const pack = (id: string, over: Partial<PackEntry> = {}): PackEntry => ({
  id,
  name: id,
  page: 'https://kenney.nl/',
  kind: 'sprite',
  entries: 10,
  checksum: 'c',
  role: 'theme',
  dimension: '2d',
  styles: ['cartoon'],
  themes: ['farm'],
  views: ['side', 'topdown'],
  resolution: 'medium',
  contents: ['characters', 'tiles'],
  usable: true,
  classification: { source: 'names', confidence: 0.9, uncertain: false, reasons: [] },
  compatible: [],
  ...over,
});

const sprite = (path: string, tags: string[]): AssetManifestEntry => ({
  id: path.replace(/\.png$/, ''),
  library: 'farm-pack',
  path: `farm-pack/${path}`,
  kind: 'sprite',
  tags,
  license: 'CC0',
  source: 'https://kenney.nl/',
  width: 64,
  height: 64,
});

const hero = (id: string, view: 'side' | 'topdown'): HeroEntry => ({
  id: `farm-pack/${id}`,
  library: 'farm-pack',
  origin: 'library',
  dimension: '2d',
  views: [view],
  name: { fr: id, en: id },
  tags: [],
  image: `farm-pack/${id}.png`,
  facing: 'side',
  license: 'CC0',
  source: 'https://kenney.nl/',
});

/** A farm theme that has both views, with a side hero and a top-down hero. */
function catalog() {
  const calls = { entries: 0 };
  const index = buildPackIndex([pack('farm-pack')], '2026-12-07T10:00:00.000Z');
  const deps = {
    packs: { index: async () => index },
    assets: {
      assetsDir: '/nonexistent',
      entries: async () => {
        calls.entries++;
        return [sprite('Tiles/grass.png', ['tiles'])];
      },
    },
    animations: { animations: async (): Promise<AnimationEntry[]> => [] },
    heroes: { heroes: async () => [hero('side-hero', 'side'), hero('top-hero', 'topdown')] },
  };
  return { catalog: new ThemeCatalog(deps as never), calls };
}

describe('ThemeCatalog scenes follow the view of the genre (GB-054)', () => {
  it('draws a theme with both views from the side for a platformer and from above for a top-down game', async () => {
    const { catalog: themes } = catalog();
    const query = { dimension: '2d', style: 'cartoon' } as const;
    const [side] = await themes.list({ ...query, genre: 'platformer' });
    const [top] = await themes.list({ ...query, genre: 'topdown-adventure' });
    const [arcade] = await themes.list({ ...query, genre: 'arcade' });
    expect(side!.id).toBe('farm');
    expect(side!.views).toEqual(['side', 'topdown']);
    expect(side!.preview.layout).toBe('side');
    expect(side!.preview.actor?.frames).toEqual(['farm-pack/side-hero.png']);
    expect(top!.preview.layout).toBe('topdown');
    expect(top!.preview.actor?.frames).toEqual(['farm-pack/top-hero.png']);
    expect(arcade!.preview.layout).toBe('arcade');
  });

  it('builds each (style, theme, layout) scene once and keeps it', async () => {
    const { catalog: themes, calls } = catalog();
    const query = { dimension: '2d', style: 'cartoon' } as const;
    const first = await themes.list({ ...query, genre: 'platformer' });
    expect(calls.entries).toBe(1);
    const again = await themes.list({ ...query, genre: 'platformer' });
    expect(again[0]).toBe(first[0]);
    expect(calls.entries).toBe(1);
    // Another genre view is another scene, and it does not replace the first one.
    const top = await themes.list({ ...query, genre: 'topdown-adventure' });
    expect(top[0]).not.toBe(first[0]);
    expect(calls.entries).toBe(2);
    expect((await themes.list({ ...query, genre: 'platformer' }))[0]).toBe(first[0]);
    // A custom idea and a platformer share the same side scene.
    const custom = await themes.list({ ...query, genre: 'custom' });
    expect(custom[0]).toBe(first[0]);
    expect(calls.entries).toBe(2);
  });
});

describe('themeLayoutFor', () => {
  it('picks the view of the genre when the theme has it, else its own first 2D view', () => {
    expect(themeLayoutFor('platformer', ['side', 'topdown'])).toBe('side');
    expect(themeLayoutFor('topdown-adventure', ['side', 'topdown'])).toBe('topdown');
    expect(themeLayoutFor('topdown-adventure', ['side'])).toBe('side');
    expect(themeLayoutFor('platformer', ['topdown'])).toBe('topdown');
    expect(themeLayoutFor('arcade', ['topdown'])).toBe('arcade');
    expect(themeLayoutFor('custom', ['topdown', 'side'])).toBe('side');
    expect(themeLayoutFor(undefined, [])).toBe('side');
  });
});
